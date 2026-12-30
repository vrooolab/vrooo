import type { Recording } from "../sim/recording.ts";
import { SNAPSHOT_MS } from "../sim/recording.ts";

export type TimelineMetric = "queue" | "wait";

export interface TimelineMarker {
  startMs: number;
  endMs?: number;
  label: string;
  compactLabel: string;
  jumpMs: number;
  chipLabel: string;
}

const COLORS = ["#d9cbb0", "#25c26e"] as const; // sama dengan --fixed dan --adaptive
const INK = "#8f97a2";
const GRID = "rgba(255, 255, 255, 0.11)";
const PLAYHEAD = "#f0c22e";
const MARKER_LINE = "rgba(240, 194, 46, 0.52)";
const MARKER_BAND = "rgba(240, 194, 46, 0.10)";
const MARKER_TEXT = "#f6d768";
const PAD_T = 14;
const PAD_B = 18;

const UNIT: { [m in TimelineMetric]: string } = { queue: "kendaraan antre", wait: "dtk rata-rata tunggu" };

function niceCeil(x: number): number {
  const exp = 10 ** Math.floor(Math.log10(Math.max(1, x)));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * exp).find((k) => k >= x) ?? 10 * exp;
}

export const clock = (ms: number): string => `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/** Grafik satu jam yang sekaligus menjadi penggeser waktu. */
export class Timeline {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private tip: HTMLElement;
  private series: [number[], number[]] = [[], []];
  private names: [string, string] = ["", ""];
  private duration = 3_600_000;
  private time = 0;
  private hover: number | null = null;
  private metric: TimelineMetric = "queue";
  private marker: TimelineMarker | null = null;
  private markerBox: { x: number; y: number; w: number; h: number } | null = null;
  private onSeek: (t: number) => void;

  constructor(root: HTMLElement, onSeek: (t: number) => void) {
    this.root = root;
    this.onSeek = onSeek;
    this.canvas = root.querySelector("canvas")!;
    this.tip = root.querySelector(".tip")!;
    new ResizeObserver(() => this.draw()).observe(root);

    const timeOf = (e: PointerEvent) => {
      const r = this.root.getBoundingClientRect();
      return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * this.duration;
    };
    const isInMarker = (e: PointerEvent): boolean => {
      if (this.marker === null || this.markerBox === null) return false;
      const r = this.root.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const b = this.markerBox;
      return x >= b.x - 4 && x <= b.x + b.w + 4 && y >= b.y - 4 && y <= b.y + b.h + 4;
    };
    root.addEventListener("pointerdown", (e) => {
      if (this.marker !== null && isInMarker(e)) {
        this.hover = null;
        this.onSeek(this.marker.jumpMs);
        return;
      }
      root.setPointerCapture(e.pointerId);
      this.onSeek(timeOf(e));
    });
    root.addEventListener("pointermove", (e) => {
      if (isInMarker(e) && !root.hasPointerCapture(e.pointerId)) {
        this.hover = null;
        this.root.style.cursor = "pointer";
        this.draw();
        return;
      }
      this.root.style.cursor = "";
      this.hover = timeOf(e);
      if (root.hasPointerCapture(e.pointerId)) this.onSeek(this.hover);
      this.draw();
    });
    root.addEventListener("pointerleave", () => {
      this.root.style.cursor = "";
      this.hover = null;
      this.draw();
    });
    root.addEventListener("keydown", (e) => {
      const step: { [key: string]: number } = { ArrowRight: 5000, ArrowUp: 5000, ArrowLeft: -5000, ArrowDown: -5000, PageUp: 60_000, PageDown: -60_000 };
      const to = e.key === "Home" ? 0 : e.key === "End" ? this.duration : e.key in step ? this.time + step[e.key]! : null;
      if (to === null) return;
      e.preventDefault();
      this.onSeek(Math.min(this.duration, Math.max(0, to)));
    });
  }

  setData(recs: [Recording, Recording], names: [string, string], metric: TimelineMetric, marker: TimelineMarker | null = null): void {
    this.metric = metric;
    this.names = names;
    this.marker = marker;
    this.duration = recs[0].durationMs;
    this.series = recs.map((r) => r.snapshots.map((s) => (metric === "queue" ? s.queueNow : s.meanWaitS))) as [number[], number[]];
    this.root.setAttribute("aria-valuemax", String(this.duration / 1000));
    this.draw();
  }

  setTime(t: number): void {
    if (t === this.time) return;
    this.time = t;
    this.root.setAttribute("aria-valuenow", String(Math.round(t / 1000)));
    this.root.setAttribute("aria-valuetext", `Menit ${clock(t)}`);
    this.draw();
  }

  private draw(): void {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    const ctx = this.canvas.getContext("2d")!;
    const dpr = Math.min(window.devicePixelRatio, 2);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const max = niceCeil(Math.max(1, ...this.series[0], ...this.series[1]));
    const ih = h - PAD_T - PAD_B;
    const X = (t: number) => (t / this.duration) * w;
    const Y = (v: number) => PAD_T + ih * (1 - v / max);

    ctx.font = '12px "Plus Jakarta Sans Variable", sans-serif';
    ctx.fillStyle = INK;
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    for (const f of [0, 0.5, 1]) {
      const y = Math.round(Y(max * f)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Penanda momen kritis khusus skenario (shift / surge) di belakang kurva.
    if (this.marker !== null) {
      const m = this.marker;
      const x1 = X(m.startMs);
      ctx.save();
      if (m.endMs !== undefined) {
        const x2 = X(m.endMs);
        ctx.fillStyle = MARKER_BAND;
        ctx.fillRect(x1, PAD_T, x2 - x1, ih);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x1, PAD_T, x2 - x1, ih);
        ctx.clip();
        ctx.strokeStyle = "rgba(240, 194, 46, 0.16)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let hx = x1 - ih; hx < x2 + ih; hx += 10) {
          ctx.moveTo(hx, PAD_T + ih);
          ctx.lineTo(hx + ih, PAD_T);
        }
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = MARKER_LINE;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(Math.round(x1) + 0.5, PAD_T);
        ctx.lineTo(Math.round(x1) + 0.5, PAD_T + ih);
        ctx.moveTo(Math.round(x2) + 0.5, PAD_T);
        ctx.lineTo(Math.round(x2) + 0.5, PAD_T + ih);
        ctx.stroke();
      } else {
        ctx.strokeStyle = MARKER_LINE;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(Math.round(x1) + 0.5, PAD_T);
        ctx.lineTo(Math.round(x1) + 0.5, PAD_T + ih);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.textBaseline = "alphabetic";
    for (let m = 0; m <= 60; m += w < 480 ? 20 : 10) {
      ctx.textAlign = m === 0 ? "left" : m === 60 ? "right" : "center";
      ctx.fillText(m === 0 ? "0" : `${m} mnt`, X(m * 60_000), h - 4);
    }

    const px = X(this.time);
    for (const past of [false, true]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(past ? 0 : px, 0, past ? px : w - px, h);
      ctx.clip();
      ctx.globalAlpha = past ? 1 : 0.4;
      this.series.forEach((s, i) => {
        ctx.strokeStyle = COLORS[i]!;
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.beginPath();
        s.forEach((v, k) => ctx.lineTo(X(k * SNAPSHOT_MS), Y(v)));
        ctx.stroke();
      });
      ctx.restore();
    }

    // Keterangan sumbu pindah ke sisi yang jauh dari penanda waktu.
    const near = px < w / 2;
    ctx.textAlign = near ? "right" : "left";
    ctx.fillStyle = INK;
    ctx.fillText(`${max} ${UNIT[this.metric]}`, near ? w : 0, PAD_T - 3);

    ctx.fillStyle = PLAYHEAD;
    ctx.fillRect(Math.min(w - 2, Math.max(0, px - 1)), 4, 2, h - PAD_B - 4);
    ctx.beginPath();
    ctx.arc(Math.min(w - 5, Math.max(5, px)), 6, 5, 0, Math.PI * 2);
    ctx.fill();

    // Label penanda digambar di atas kurva dan garis playhead dengan latar solid gelap agar selalu terbaca.
    if (this.marker !== null) {
      const m = this.marker;
      const anchorX = m.endMs !== undefined ? X((m.startMs + m.endMs) / 2) : X(m.startMs);
      const label = w < 520 ? m.compactLabel : m.label;
      ctx.font = '500 11px "Plus Jakarta Sans Variable", sans-serif';
      const tw = ctx.measureText(label).width;
      const boxW = tw + 10;
      const boxH = 16;
      const boxX = Math.min(w - boxW - 4, Math.max(4, m.endMs !== undefined ? anchorX - boxW / 2 : anchorX + 6));
      const boxY = PAD_T + 4;
      this.markerBox = { x: boxX, y: boxY, w: boxW, h: boxH };
      ctx.fillStyle = "rgba(18, 21, 24, 0.94)";
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(240, 194, 46, 0.48)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = MARKER_TEXT;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, boxX + 5, boxY + boxH / 2 + 0.5);
      ctx.font = '12px "Plus Jakarta Sans Variable", sans-serif';
      ctx.textBaseline = "alphabetic";
    } else {
      this.markerBox = null;
    }

    if (this.hover === null || this.series[0].length === 0) {
      this.tip.hidden = true;
      return;
    }
    const k = Math.min(this.series[0].length - 1, Math.round(this.hover / SNAPSHOT_MS));
    const hx = X(k * SNAPSHOT_MS);
    ctx.fillStyle = INK;
    ctx.fillRect(hx, PAD_T, 1, ih);
    this.series.forEach((s, i) => {
      ctx.fillStyle = "#121518";
      ctx.beginPath();
      ctx.arc(hx, Y(s[k]!), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = COLORS[i]!;
      ctx.beginPath();
      ctx.arc(hx, Y(s[k]!), 4, 0, Math.PI * 2);
      ctx.fill();
    });
    this.tip.hidden = false;
    this.tip.replaceChildren(
      Object.assign(document.createElement("b"), { textContent: clock(k * SNAPSHOT_MS) }),
      ...this.series.map((s, i) => {
        const row = document.createElement("span");
        row.className = `key key-${i}`;
        row.textContent = `${this.names[i]} ${Math.round(s[k]!)}`;
        return row;
      }),
    );
    this.tip.style.left = `${Math.min(w - this.tip.offsetWidth / 2 - 4, Math.max(this.tip.offsetWidth / 2 + 4, hx))}px`;
  }
}
