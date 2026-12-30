import type { LiveSimulation } from "../../../simulator/src/live.ts";
import type { Vehicle } from "../../../simulator/src/types.ts";

// Geometri dalam meter. Pusat persimpangan di (0, 0), sumbu y ke bawah, utara di atas. Lalu lintas kiri (Indonesia).
const EXT = 85; // panjang lengan yang tampak (m)
const SL = 6; // jarak garis berhenti dari pusat (m)
const LW = 4; // lebar lajur (m)
const VIEW = 92; // setengah lebar pandangan (m)
const CROSS_MS = 5000; // lama animasi kendaraan melewati persimpangan
const EXIT_M = 50; // jarak keluar setelah persimpangan (m)

interface ArmGeom {
  /** Arah gerak kendaraan. */
  hx: number;
  hy: number;
  /** Arah samping menuju lajur masuk (sisi kiri pengemudi). */
  px: number;
  py: number;
}

const ARMS: { [groupId: string]: ArmGeom } = {
  N: { hx: 0, hy: 1, px: 1, py: 0 }, // dari utara menuju selatan, lajur di sisi timur
  S: { hx: 0, hy: -1, px: -1, py: 0 },
  E: { hx: -1, hy: 0, px: 0, py: 1 },
  W: { hx: 1, hy: 0, px: 0, py: -1 },
};

export const GROUP_LABEL: { [groupId: string]: string } = { N: "U", S: "S", E: "T", W: "B" };
export const GROUP_NAME: { [groupId: string]: string } = { N: "Utara", S: "Selatan", E: "Timur", W: "Barat" };
export const GROUP_COLOR: { [groupId: string]: string } = { N: "#2a9d8f", S: "#e9a23b", E: "#6c63c7", W: "#d1495b" };

const SIZE: { [classId: string]: { len: number; wid: number; gap: number } } = {
  motorcycle: { len: 1.9, wid: 1.3, gap: 0.9 },
  car: { len: 4.5, wid: 2.2, gap: 1.4 },
  heavy: { len: 8.5, wid: 2.7, gap: 1.6 },
};
const DEFAULT_SIZE = { len: 4.5, wid: 2.2, gap: 1.4 };

export interface Palette {
  bg: string;
  road: string;
  marking: string;
  text: string;
  textMuted: string;
  pill: string;
  vehicle: { [classId: string]: string };
  lamp: { green: string; yellow: string; red: string };
}

export const LIGHT: Palette = {
  bg: "#e9ecee",
  road: "#5d646b",
  marking: "#f1f3f4",
  text: "#1b2329",
  textMuted: "#55616b",
  pill: "rgba(255,255,255,0.88)",
  vehicle: { motorcycle: "#e8890c", car: "#2f7dd1", heavy: "#7a5cc7" },
  lamp: { green: "#1fa855", yellow: "#e6b800", red: "#e03a3a" },
};

export const DARK: Palette = {
  bg: "#12161a",
  road: "#2d343b",
  marking: "#c9d1d7",
  text: "#e6eaee",
  textMuted: "#9aa6b0",
  pill: "rgba(18,22,26,0.88)",
  vehicle: { motorcycle: "#f6a23a", car: "#59a6f0", heavy: "#a58af0" },
  lamp: { green: "#34d27a", yellow: "#f5cd2e", red: "#f0584f" },
};

export interface RenderModel {
  sim: LiveSimulation;
  /** Waktu simulasi yang ditampilkan (ms). */
  visT: number;
  /** Selisih waktu simulasi sejak frame lalu (ms), untuk penghalusan. */
  dtSimMs: number;
  /** Jarak tampilan kendaraan antar frame (diisi dan diganti oleh drawScene). */
  smooth: Map<number, number>;
  palette: Palette;
}

interface Placed {
  v: Vehicle;
  front: number;
  alpha: number;
}

function sizeOf(classId: string) {
  return SIZE[classId] ?? DEFAULT_SIZE;
}

/** Menentukan kendaraan yang tampak pada satu arah beserta jarak bumper depannya dari garis berhenti. */
function layoutGroup(
  m: RenderModel,
  groupId: string,
  nextSmooth: Map<number, number>,
): { placed: Placed[]; hidden: number; waiting: number } {
  const sim = m.sim;
  const g = sim.groups.find((x) => x.id === groupId)!;
  const t = m.visT;
  const travel = sim.traffic.travelMs;
  const k = 1 - Math.exp(-Math.min(m.dtSimMs, 3000) / 160);

  const seen = new Set<number>();
  const all: Vehicle[] = [];
  for (const v of [...g.queue, ...g.approaching, ...sim.recentDepartures]) {
    if (v.groupId !== groupId || seen.has(v.id)) continue;
    seen.add(v.id);
    all.push(v);
  }

  const line: Vehicle[] = [];
  const placed: Placed[] = [];
  for (const v of all) {
    if (v.arrivalMs > t) continue;
    if (v.departMs >= 0 && v.departMs <= t) {
      const p = (t - v.departMs) / CROSS_MS;
      if (p >= 1) continue;
      placed.push({ v, front: -(p * p) * (2 * SL + EXIT_M), alpha: 1 - Math.max(0, (p - 0.8) / 0.2) });
      continue;
    }
    line.push(v);
  }
  line.sort((a, b) => a.reachMs - b.reachMs || a.id - b.id);

  let slot = 0;
  let hidden = 0;
  let waiting = 0;
  for (const v of line) {
    if (v.reachMs <= t) waiting++;
    const s = sizeOf(v.classId);
    let target = slot;
    if (v.reachMs > t) {
      const progress = Math.min(1, Math.max(0, (t - v.arrivalMs) / travel));
      target = Math.max(slot, EXT * (1 - progress));
    }
    slot += s.len + s.gap;
    const prev = m.smooth.get(v.id);
    const front = prev === undefined ? target : prev + (target - prev) * k;
    nextSmooth.set(v.id, front);
    if (front + s.len > EXT) {
      // hanya kendaraan yang sudah menunggu yang dihitung "di luar layar"; yang baru masuk dari tepi tidak
      if (v.reachMs <= t) hidden++;
      continue;
    }
    placed.push({ v, front, alpha: 1 });
  }
  return { placed, hidden, waiting };
}

export function drawScene(ctx: CanvasRenderingContext2D, cssW: number, cssH: number, m: RenderModel): void {
  const pal = m.palette;
  const scale = Math.min(cssW, cssH) / (2 * VIEW);
  const cx = cssW / 2;
  const cy = cssH / 2;
  const toX = (x: number) => cx + x * scale;
  const toY = (y: number) => cy + y * scale;

  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, cssW, cssH);

  // jalan
  const arm = EXT + SL + 6;
  ctx.fillStyle = pal.road;
  ctx.fillRect(toX(-LW), toY(-arm), 2 * LW * scale, 2 * arm * scale);
  ctx.fillRect(toX(-arm), toY(-LW), 2 * arm * scale, 2 * LW * scale);

  // marka tengah (putus-putus) dan tepi, hanya di lengan
  ctx.strokeStyle = pal.marking;
  ctx.lineWidth = Math.max(1, 0.25 * scale);
  ctx.setLineDash([3 * scale, 3 * scale]);
  ctx.beginPath();
  for (const [hx, hy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    ctx.moveTo(toX(hx * (SL + 1)), toY(hy * (SL + 1)));
    ctx.lineTo(toX(hx * arm), toY(hy * arm));
  }
  ctx.stroke();
  ctx.setLineDash([]);

  const nextSmooth = new Map<number, number>();
  const hiddenBy: { [g: string]: number } = {};
  const waitingBy: { [g: string]: number } = {};

  for (const gid of m.sim.scenario.groups) {
    const a = ARMS[gid];
    if (a === undefined) continue;
    const pt = (along: number, perp: number): [number, number] => [toX(a.hx * along + a.px * perp), toY(a.hy * along + a.py * perp)];

    // garis berhenti pada lajur masuk
    ctx.strokeStyle = pal.marking;
    ctx.lineWidth = Math.max(2, 0.7 * scale);
    ctx.beginPath();
    ctx.moveTo(...pt(-SL, 0));
    ctx.lineTo(...pt(-SL, LW));
    ctx.stroke();

    // kendaraan
    const { placed, hidden, waiting } = layoutGroup(m, gid, nextSmooth);
    hiddenBy[gid] = hidden;
    waitingBy[gid] = waiting;
    const angle = Math.atan2(a.hy, a.hx);
    for (const p of placed) {
      const s = sizeOf(p.v.classId);
      const along = -(SL + p.front) - s.len / 2;
      const [x, y] = pt(along, LW / 2);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = pal.vehicle[p.v.classId] ?? pal.vehicle.car!;
      ctx.fillRect((-s.len / 2) * scale, (-s.wid / 2) * scale, s.len * scale, s.wid * scale);
      // penanda bagian depan
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect((s.len / 2 - Math.min(0.9, s.len * 0.25)) * scale, (-s.wid / 2) * scale, Math.min(0.9, s.len * 0.25) * scale, s.wid * scale);
      ctx.restore();
    }

    // lampu lalu lintas di sisi kiri pengemudi, sebelum garis berhenti
    const light = m.sim.exec.lightAt(gid, m.visT);
    const [lx, ly] = pt(-SL - 2, LW + 2.2);
    const r = Math.max(4, 1.9 * scale);
    ctx.fillStyle = "#0e1114";
    ctx.beginPath();
    ctx.arc(lx, ly, r + 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.lamp[light];
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
  }

  m.smooth.clear();
  for (const [id, v] of nextSmooth) m.smooth.set(id, v);

  // label arah: huruf, jumlah antre, dan kendaraan yang tidak tampak
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  for (const gid of m.sim.scenario.groups) {
    const a = ARMS[gid];
    if (a === undefined) continue;
    const q = waitingBy[gid] ?? 0;
    const hidden = hiddenBy[gid] ?? 0;
    const along = -(EXT - 22);
    const perp = LW + 12;
    const x = toX(a.hx * along + a.px * perp);
    const y = toY(a.hy * along + a.py * perp);
    const text = `${GROUP_LABEL[gid]}  ${q} antre${hidden > 0 ? `  (+${hidden} di luar layar)` : ""}`;
    ctx.font = `600 ${Math.max(11, 4.4 * scale)}px system-ui, sans-serif`;
    const w = ctx.measureText(text).width + 14;
    const h = Math.max(20, 7 * scale);
    ctx.fillStyle = pal.pill;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = GROUP_COLOR[gid] ?? pal.text;
    ctx.fillRect(x - w / 2 + 6, y - 3, 6, 6);
    ctx.fillStyle = pal.text;
    ctx.textAlign = "left";
    ctx.fillText(text, x - w / 2 + 16, y + 0.5);
    ctx.textAlign = "center";
  }
}
