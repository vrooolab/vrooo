import "@fontsource-variable/plus-jakarta-sans";
import "../ui/base.css";
import "./landing.css";
import { ARMS } from "../scene/layout.ts";
import { Stage } from "../scene/stage.ts";
import type { Shot } from "../scene/stage.ts";
import type { ThemeId } from "../scene/themes.ts";
import { Recorder } from "../sim/client.ts";
import type { Recording } from "../sim/recording.ts";
import { cycleIndexAt, lightAt, planAt } from "../sim/replay.ts";
import { PlanBar } from "../ui/plan-bar.ts";
import { adaptivePlan, fixedPlan, leftBehind, phaseGroups } from "./demo.ts";
import { RESULTS } from "./results.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

// ---- Hero: simulasi yang sedang berjalan ----

const START_MS = 240_000;
const HERO: { [layout in "wide" | "tall"]: Shot } = {
  wide: { pos: [92, 84, 114], target: [0, 0, 0], fov: 21, shift: [0.17, 0] },
  tall: { pos: [98, 92, 122], target: [0, 0, 0], fov: 20, shift: [0, 0.2] },
};
/** Gambar diam dari kota yang sama, diambil sekali setelah simulasi siap. */
const SHOTS: { id: string; shot: Shot; theme: ThemeId; t: number }[] = [
  { id: "shot-count", shot: { pos: [16, 58, 58], target: [-2, 0, 27], fov: 28 }, theme: "dusk", t: 246_000 },
  { id: "shot-share", shot: { pos: [44, 44, 52], target: [0, 0, 1], fov: 30 }, theme: "dusk", t: 262_000 },
  { id: "shot-check", shot: { pos: [3, 4, 32], target: [-3.6, 4.6, 12], fov: 24 }, theme: "dusk", t: 300_000 },
  { id: "shot-evening", shot: { pos: [70, 54, 96], target: [-16, 0, 6], fov: 26 }, theme: "night", t: 420_000 },
];
const hero = $("hero");
const heroPlan = new PlanBar($("hero-plan"));
const still = window.matchMedia("(prefers-reduced-motion: reduce)");
let rec: Recording | null = null;
let time = START_MS;
let visible = true;

heroPlan.show(fixedPlan, phaseGroups);

let stage: Stage | null = null;
try {
  stage = new Stage($<HTMLCanvasElement>("hero-scene"), $("hero-stage"), [$("hero-pane")], { interactive: false });
  stage.setTheme("dusk");
  const frameHero = () => stage!.setShot(window.innerWidth > 900 ? HERO.wide : HERO.tall);
  window.addEventListener("resize", frameHero);
  frameHero();
} catch (err) {
  // Tanpa WebGL halaman tetap utuh, hanya tanpa gambar kota.
  console.error(err);
}

new Recorder(
  (r) => {
    rec = r;
    stage?.setRecording(0, r);
    takeShots([...SHOTS]);
  },
  (message) => console.error(message),
).request({ scenario: "shift", spec: "A2", seed: 1, noisy: false });

/** Satu gambar per jeda, supaya hero tidak tersendat. */
function takeShots(left: typeof SHOTS): void {
  const next = left.shift();
  if (next === undefined || stage === null) return;
  setTimeout(() => {
    stage!.snapshot($<HTMLCanvasElement>(next.id), next.shot, next.theme, next.t);
    takeShots(left);
  }, 250);
}

new IntersectionObserver(([entry]) => (visible = entry!.isIntersecting)).observe(hero);

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(100, now - last);
  last = now;
  if (visible) {
    if (rec !== null && !still.matches) time = time + dt >= rec.durationMs ? START_MS : time + dt;
    stage?.render(time);
    if (rec !== null) {
      const r = rec;
      heroPlan.show(planAt(r, time), r.phaseGroups);
      heroPlan.play((time - cycleIndexAt(r, time) * r.cycleMs) / r.cycleMs, (arm) => lightAt(r, arm, time));
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- Demo: atur antrean, engine membagi hijaunya ----

const PRESETS: { [id: string]: [number, number, number, number] } = {
  north: [36, 8, 6, 4],
  west: [6, 8, 5, 32],
  usual: [22, 18, 13, 9],
  full: [40, 40, 40, 40],
};
const bars = { fixed: new PlanBar($("demo-fixed")), adaptive: new PlanBar($("demo-adaptive")) };
const LANE_CELL = '<td><div class="lane"><div class="cars"><i class="go"></i><i class="wait"></i></div><span class="left"></span></div></td>';
const rows = ARMS.map((a) => {
  const row = document.createElement("tr");
  row.innerHTML = `<th scope="row"><div class="queue"><label for="queue-${a.id}">${a.name}</label><input id="queue-${a.id}" type="range" min="0" max="40"><output for="queue-${a.id}"></output></div></th>${LANE_CELL}${LANE_CELL}`;
  $("demo-rows").append(row);
  const input = row.querySelector("input")!;
  input.addEventListener("input", () => updateDemo(null));
  return { id: a.id, input, out: row.querySelector("output")!, lanes: [row.cells[1]!, row.cells[2]!] as const };
});

function drawLane(cell: HTMLElement, cars: number, left: number): void {
  cell.querySelector<HTMLElement>(".go")!.style.setProperty("--n", String(cars - left));
  cell.querySelector<HTMLElement>(".wait")!.style.setProperty("--n", String(left));
  const count = cell.querySelector<HTMLElement>(".left")!;
  count.textContent = String(left);
  count.dataset.some = String(left > 0);
}

function updateDemo(preset: string | null): void {
  if (preset !== null) rows.forEach((r, i) => (r.input.value = String(PRESETS[preset]![i])));
  for (const b of $("demo-presets").querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.preset === preset));
  const cars = Object.fromEntries(rows.map((r) => [r.id, Number(r.input.value)]));
  const plan = adaptivePlan(cars);
  bars.fixed.show(fixedPlan, phaseGroups);
  bars.adaptive.show(plan, phaseGroups);
  let a = 0;
  let b = 0;
  for (const r of rows) {
    const n = cars[r.id]!;
    const [f, d] = [leftBehind(fixedPlan, r.id, n), leftBehind(plan, r.id, n)];
    a += f;
    b += d;
    r.out.textContent = String(n);
    r.input.style.setProperty("--at", `${(n / 40) * 100}%`);
    r.input.setAttribute("aria-valuetext", `${n} mobil`);
    drawLane(r.lanes[0], n, f);
    drawLane(r.lanes[1], n, d);
  }
  $("demo-total-fixed").textContent = String(a);
  $("demo-total-adaptive").textContent = String(b);
  $("demo-note").textContent =
    a === 0 && b === 0
      ? "Semua antrean habis di kedua lampu, jadi pembagian ulang tidak menambah apa-apa."
      : b < a
        ? `Dengan panjang siklus yang sama, lampu adaptif meloloskan ${a - b} mobil lebih banyak.`
        : b === a
          ? "Jumlah yang lolos sama. Pembagian ulang baru berguna kalau ada arah yang jatah hijaunya berlebih."
          : `Kali ini lampu adaptif meloloskan ${b - a} mobil lebih sedikit.`;
}
for (const b of $("demo-presets").querySelectorAll<HTMLButtonElement>("button")) b.addEventListener("click", () => updateDemo(b.dataset.preset!));
updateDemo("north");

// ---- Hasil ----

const SCALE = { min: -65, max: 12 };
const at = (pct: number) => ((pct - SCALE.min) / (SCALE.max - SCALE.min)) * 100;
const num = (x: number) => x.toFixed(0);

for (const r of RESULTS) {
  const kind = !r.significant ? "same" : r.changePct < 0 ? "better" : "worse";
  const verdict = kind === "same" ? "Tidak berbeda nyata" : `${Math.abs(r.changePct).toFixed(0)}% ${kind === "better" ? "lebih singkat" : "lebih lama"}`;
  const [from, to] = [Math.min(at(0), at(r.changePct)), Math.max(at(0), at(r.changePct))];
  const row = document.createElement("tr");
  row.innerHTML =
    `<th scope="row"><b>${r.title}</b><span>${r.detail}</span></th>` +
    `<td class="track"><div class="axis" style="left:${at(0)}%"></div><div class="mark ${kind}" style="left:${from}%;width:${to - from}%"></div></td>` +
    `<td class="verdict"><b>${verdict}</b><span>${num(r.fixedS)} menjadi ${num(r.adaptiveS)} detik</span></td>`;
  $("result-rows").append(row);
}
