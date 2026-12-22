import "@fontsource-variable/plus-jakarta-sans";
import "../ui/base.css";
import "../ui/viewer.css";
import "./playground.css";
import { DEFAULT_TRAFFIC } from "../../../../simulator/src/scenarios.ts";
import { meanEkvPerVehicle } from "../../../../simulator/src/demand.ts";
import { ARMS, ROAD_END, STOP, armOf } from "../scene/layout.ts";
import { Stage } from "../scene/stage.ts";
import type { CameraPreset } from "../scene/stage.ts";
import { THEMES } from "../scene/themes.ts";
import type { ThemeId } from "../scene/themes.ts";
import { GREEN_LIMITS, LiveWorld } from "../sim/live-world.ts";
import type { ClassId } from "../sim/live-world.ts";
import type { Track } from "../sim/recording.ts";
import { cycleIndexAt, lightAt, planAt, queueAt } from "../sim/replay.ts";
import { PlanBar } from "../ui/plan-bar.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`Elemen #${id} tidak ada`);
  return el as T;
};

const DEFAULT_GREEN_S = 20;

/** Satu pilihan aktif dalam satu grup tombol. */
function choice(id: string, onPick: (value: string) => void): void {
  const buttons = [...$(id).querySelectorAll<HTMLButtonElement>("button")];
  for (const b of buttons)
    b.addEventListener("click", () => {
      for (const x of buttons) x.setAttribute("aria-pressed", String(x === b));
      onPick(b.dataset.value!);
    });
}

function small(text: string): HTMLElement {
  return Object.assign(document.createElement("small"), { textContent: text });
}

const arms = ARMS.map((a) => a.id);
const stageEl = $("stage");
let greens = arms.map(() => DEFAULT_GREEN_S);
let kind: ClassId | "mix" = "car";
let count = 1;
let playing = true;
let world: LiveWorld;

let stage: Stage | null = null;
try {
  const panes = [...stageEl.querySelectorAll<HTMLElement>(".pane")];
  stage = new Stage($<HTMLCanvasElement>("scene"), stageEl, panes, { interactive: true, turns: true, zoom: 1.1 });
  stage.setTheme("dusk");
} catch (err) {
  console.error(err);
  $("failed").hidden = false;
}
const bars = [new PlanBar($("plan-0")), new PlanBar($("plan-1"))];

/** Kapasitas satu arah pada lampu tetap yang sama rata, dipakai sebagai patokan "sepi" sampai "padat". */
const applyFlow = () => {
  const t = DEFAULT_TRAFFIC;
  const share = DEFAULT_GREEN_S / (arms.length * (DEFAULT_GREEN_S + (t.yellowMs + t.allRedMs) / 1000));
  const perHour = (3_600_000 / t.classes.find((c) => c.id === "car")!.headwayMs) * share;
  world.setFlow((perHour * Number($<HTMLSelectElement>("flow").value)) / meanEkvPerVehicle(t));
};

function restart(): void {
  world = new LiveWorld({ arms, greensS: greens, roadM: ROAD_END - STOP - 8 });
  applyFlow();
  world.sides.forEach((s, i) => stage?.setRecording(i as 0 | 1, s.track));
  $("spec-0").textContent = greens.every((g) => g === greens[0]) ? `Hijau ${greens[0]} detik untuk semua arah` : `Hijau ${greens.join(", ")} detik`;
  refresh();
}

let toastTimer = 0;
function toast(text: string): void {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => ($("toast").hidden = true), 4500);
}

function drop(arm: string): void {
  let entered = 0;
  while (entered < count && world.spawn(arm, kind === "mix" ? world.randomClass() : kind)) entered++;
  if (entered < count) {
    const road = `Antrean di ${armOf(arm).name.toLowerCase()} sudah sampai ujung jalan`;
    toast(entered === 0 ? `${road}. Tunggu sampai terurai.` : `${road}, jadi hanya ${entered} dari ${count} yang masuk.`);
  }
  if (!playing) setPlaying(true);
}

function setPlaying(on: boolean): void {
  playing = on;
  $("play").textContent = on ? "Jeda" : "Putar";
}

function drawVerdict(): void {
  const [a, b] = [world.waits(0), world.waits(1)];
  const el = $("verdict");
  if (a.vehicles < 5) {
    el.replaceChildren("Klik jalan di gambar untuk memasukkan kendaraan. ", small("Kendaraan yang sama masuk ke kedua simpang."));
    return;
  }
  if (Math.abs(a.meanS - b.meanS) < 0.05 && a.passed === b.passed) {
    const left = Math.ceil((world.cycleMs - (world.now % world.cycleMs)) / 1000);
    el.replaceChildren("Sejauh ini kedua lampu sama. ", small(`Lampu adaptif membagi ulang hijaunya di awal siklus berikutnya, ${left} detik lagi.`));
    return;
  }
  const pct = a.meanS < 0.5 ? 0 : ((b.meanS - a.meanS) / a.meanS) * 100;
  const text =
    Math.abs(pct) < 1
      ? "Sejauh ini rata-rata tunggu di kedua lampu setara."
      : `Sejauh ini lampu adaptif membuat kendaraan menunggu ${Math.abs(pct).toFixed(0)}% ${pct < 0 ? "lebih singkat" : "lebih lama"}.`;
  el.replaceChildren(`${text} `, small(`Dari ${a.vehicles} kendaraan, ${a.passed} sudah lewat di lampu tetap dan ${b.passed} di lampu adaptif.`));
}

let lastPanel = 0;
function refresh(): void {
  lastPanel = performance.now();
  world.sides.forEach((s, i) => {
    const w = world.waits(i as 0 | 1);
    const mean = Object.assign(document.createElement("b"), { textContent: String(Math.round(w.meanS)) });
    const wide = Object.assign(document.createElement("span"), { className: "wide", textContent: " rata-rata tunggu" });
    $(`stat-${i}`).replaceChildren(mean, " dtk", wide, `, ${w.waiting} antre`);
    const { track } = s;
    bars[i]!.show(planAt(track, world.now), track.phaseGroups);
    bars[i]!.play((world.now - cycleIndexAt(track, world.now) * track.cycleMs) / track.cycleMs, (arm) => lightAt(track, arm, world.now));
  });
  drawVerdict();
}

// ---- Memasukkan kendaraan ----
$("arms").append(
  ...ARMS.map((a) => {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: a.name });
    b.addEventListener("click", () => drop(a.id));
    for (const [type, id] of [["pointerenter", a.id], ["pointerleave", null], ["focus", a.id], ["blur", null]] as const) b.addEventListener(type, () => stage?.highlight(id));
    return b;
  }),
);
choice("kind", (v) => (kind = v as ClassId | "mix"));
choice("count", (v) => (count = Number(v)));

const armUnder = (e: PointerEvent) => {
  if (e.target !== stageEl && (e.target as HTMLElement).id !== "scene") return null;
  const box = stageEl.getBoundingClientRect();
  return stage?.pickArm(e.clientX - box.left, e.clientY - box.top) ?? null;
};
// Klik memasukkan kendaraan, sedangkan seret memutar kamera.
let down: { x: number; y: number } | null = null;
stageEl.addEventListener("pointerdown", (e) => (down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null));
stageEl.addEventListener("pointerup", (e) => {
  const from = down;
  down = null;
  if (from === null || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 5) return;
  const arm = armUnder(e);
  if (arm !== null) drop(arm);
});
stageEl.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || e.buttons !== 0) return;
  const arm = armUnder(e);
  stage?.highlight(arm);
  stageEl.classList.toggle("aim", arm !== null);
});
stageEl.addEventListener("pointerleave", () => stage?.highlight(null));
const look = stageEl.querySelector<HTMLElement>(".look")!;
for (const type of ["pointerdown", "pointerup", "wheel"]) look.addEventListener(type, (e) => e.stopPropagation());

// ---- Tampilan ----
$<HTMLSelectElement>("light").replaceChildren(...Object.entries(THEMES).map(([id, t]) => new Option(t.label, id, false, id === "dusk")));
$<HTMLSelectElement>("light").addEventListener("change", (e) => stage?.setTheme((e.target as HTMLSelectElement).value as ThemeId));
$<HTMLSelectElement>("camera").addEventListener("change", (e) => stage?.setPreset((e.target as HTMLSelectElement).value as CameraPreset));
choice("views", (v) => {
  stageEl.dataset.view = v;
  stage?.resize();
});

// ---- Jalannya waktu ----
$("flow").addEventListener("change", applyFlow);
$("clear").addEventListener("click", restart);
$("play").addEventListener("click", () => setPlaying(!playing));
window.addEventListener("keydown", (e) => {
  if (e.code !== "Space" || dialog.open || (e.target as HTMLElement).closest("button, input, select, a") !== null) return;
  e.preventDefault();
  setPlaying(!playing);
});

// ---- Durasi lampu tetap ----
const dialog = $<HTMLDialogElement>("greens");
const inputs = ARMS.map((a) => {
  const row = document.createElement("div");
  row.innerHTML = `<label for="green-${a.id}">${a.name}</label><input id="green-${a.id}" type="range" min="${GREEN_LIMITS.min}" max="${GREEN_LIMITS.max}"><output for="green-${a.id}"></output>`;
  $("greens-rows").append(row);
  const input = row.querySelector("input")!;
  input.addEventListener("input", showGreens);
  return { input, out: row.querySelector("output")! };
});
function showGreens(): void {
  for (const { input, out } of inputs) out.textContent = `${input.value} dtk`;
  const total = inputs.reduce((s, { input }) => s + Number(input.value), 0);
  $("greens-cycle").textContent = `Satu siklus ${total + (arms.length * (DEFAULT_TRAFFIC.yellowMs + DEFAULT_TRAFFIC.allRedMs)) / 1000} detik, termasuk kuning dan jeda merah.`;
}
$("greens-open").addEventListener("click", () => {
  inputs.forEach(({ input }, i) => (input.value = String(greens[i])));
  showGreens();
  dialog.showModal();
});
$("greens-close").addEventListener("click", () => dialog.close());
$("greens-form").addEventListener("submit", (e) => {
  e.preventDefault();
  greens = inputs.map(({ input }) => Number(input.value));
  dialog.close();
  restart();
});

const labelOf = (track: Track, arm: string) => ({
  text: `${armOf(arm).name} ${queueAt(track.groups.find((g) => g.id === arm)!, world.now)}`,
  light: lightAt(track, arm, world.now),
});
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(100, now - last);
  last = now;
  if (playing && !document.hidden && !dialog.open) world.advance(dt * Number($<HTMLSelectElement>("speed").value));
  stage?.render(world.now, labelOf);
  if (now - lastPanel > 200) refresh();
  requestAnimationFrame(frame);
}
restart();
requestAnimationFrame(frame);
