import "@fontsource-variable/plus-jakarta-sans";
import "../ui/base.css";
import "./landing.css";
import { ARMS, armOf } from "../scene/layout.ts";
import { Stage } from "../scene/stage.ts";
import type { Shot } from "../scene/stage.ts";
import type { ThemeId } from "../scene/themes.ts";
import { Recorder } from "../sim/client.ts";
import type { Recording, Track } from "../sim/recording.ts";
import { cycleIndexAt, lightAt, planAt, queueAt } from "../sim/replay.ts";
import { PlanBar } from "../ui/plan-bar.ts";
import { attachSlidingPill } from "../ui/segmented.ts";
import { adaptivePlan, fixedPlan, leftBehind, phaseGroups } from "./demo.ts";
import { RESULTS } from "./results.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Batas tata letak lebar, sama dengan media query di landing.css. */
const WIDE_PX = 900;
const wide = () => window.innerWidth > WIDE_PX;

// Navbar: tanpa latar saat di puncak halaman, berubah menjadi pill dengan garis progres saat digulir.
const topShell = $("top-shell");
const syncNav = () => {
  topShell.classList.toggle("scrolled", window.scrollY > 24);
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  topShell.style.setProperty("--scroll", String(Math.min(1, Math.max(0, window.scrollY / max))));
};
window.addEventListener("scroll", syncNav, { passive: true });
window.addEventListener("resize", syncNav, { passive: true });
syncNav();

// Tombol, klik di luar, dan Esc sudah ditangani browser lewat popover. Memilih tautan juga menutup menu.
const menu = $("menu");
menu.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("a") !== null) menu.hidePopover();
});
window.matchMedia(`(min-width: ${WIDE_PX + 1}px)`).addEventListener("change", (e) => {
  if (e.matches) menu.hidePopover();
});

// ---- Kota di belakang halaman: simulasi yang sedang berjalan, dilihat dari kamera yang mengikuti gulir ----

const START_MS = 240_000;
/** Satu pemberhentian kamera untuk tiap bagian yang memperlihatkan kota. */
const STOPS: { id: string; wide: Shot; tall: Shot }[] = [
  {
    id: "hero",
    wide: { pos: [92, 84, 114], target: [0, 0, 0], fov: 21, shift: [0, -0.08] },
    // Mobile hero memakai split dengan jendela 3D di bagian atas layar.
    tall: { pos: [98, 92, 122], target: [0, 0, 0], fov: 22, shift: [0, -0.15] },
  },
  {
    id: "step-count",
    wide: { pos: [16, 58, 58], target: [-2, 0, 27], fov: 32, shift: [0.22, 0] },
    tall: { pos: [16, 58, 58], target: [-2, 0, 24], fov: 30, shift: [0, -0.18] },
  },
  {
    id: "step-share",
    wide: { pos: [54, 54, 62], target: [0, 0, 0], fov: 32, shift: [0.22, 0] },
    tall: { pos: [54, 60, 62], target: [0, 0, 0], fov: 32, shift: [0, -0.2] },
  },
  {
    id: "step-check",
    wide: { pos: [3, 7.6, 33], target: [-3.6, 4.7, 12], fov: 26, shift: [0.22, 0] },
    tall: { pos: [3, 7.6, 33], target: [-3.6, 4.7, 12], fov: 30, shift: [0, -0.16] },
  },
  {
    id: "end",
    wide: { pos: [70, 54, 96], target: [-6, 0, 2], fov: 26, shift: [0.18, 0] },
    tall: { pos: [80, 74, 104], target: [0, 0, 0], fov: 22, shift: [0, -0.14] },
  },
];
/** Siang menjadi sore di antara dua pemberhentian terakhir, saat kota tertutup bagian hasil. */
const SUNSET = STOPS.length - 1.5;

const city = $("city");
const stops = STOPS.map((s) => $(s.id));
const cyclePlan = new PlanBar($("cycle-plan"));
const still = window.matchMedia("(prefers-reduced-motion: reduce)");
let rec: Recording | null = null;
let time = START_MS;
let theme: ThemeId = "day";

cyclePlan.show(fixedPlan, phaseGroups);

let stage: Stage | null = null;
try {
  stage = new Stage($<HTMLCanvasElement>("city-scene"), city, [$("city-view")], {
    interactive: false,
    labelsFrom: () => (!wide() || city.dataset.at === "hero" ? 44 : Math.min(window.innerWidth * 0.4, 520) + 48),
  });
  stage.setTheme(theme);
} catch (err) {
  // Tanpa WebGL halaman tetap utuh, hanya tanpa gambar kota.
  console.error(err);
}

new Recorder(
  (r) => {
    rec = r;
    stage?.setRecording(0, r);
  },
  (message) => console.error(message),
).request({ scenario: "shift", spec: "A10", seed: 1, noisy: false });

/** Letak gulir dalam satuan pemberhentian: 1 berarti pemberhentian kedua tepat di tengah layar, 1.5 di antaranya. */
function scrolledTo(): number {
  const middle = window.innerHeight / 2;
  const centers = stops.map((el) => {
    const r = el.getBoundingClientRect();
    return r.top + r.height / 2;
  });
  const next = centers.findIndex((c) => c > middle);
  if (next === 0) return 0;
  if (next < 0) return stops.length - 1;
  return next - 1 + (middle - centers[next - 1]!) / (centers[next]! - centers[next - 1]!);
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mixAll = <T extends number[]>(a: T, b: T, k: number) => a.map((x, i) => mix(x, b[i]!, k)) as T;

/** Kamera diam sebentar di tiap pemberhentian, lalu berpindah dengan awal dan akhir yang pelan. */
function shotAt(at: number): Shot {
  const layoutKey = wide() ? "wide" : "tall";
  const i = Math.min(STOPS.length - 2, Math.floor(at));
  const [a, b] = [STOPS[i]![layoutKey], STOPS[i + 1]![layoutKey]];
  const u = Math.min(1, Math.max(0, (at - i - 0.12) / 0.76));
  const k = u * u * (3 - 2 * u);
  return { pos: mixAll(a.pos, b.pos, k), target: mixAll(a.target, b.target, k), fov: mix(a.fov, b.fov, k), shift: mixAll(a.shift!, b.shift!, k) };
}

const windows = new Set<Element>();
const watcher = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) windows.add(e.target);
    else windows.delete(e.target);
  }
});
for (const id of ["hero", "steps", "end"]) watcher.observe($(id));

const labelOf = (r: Track, arm: string) => ({
  text: `${armOf(arm).name} ${queueAt(r.groups.find((g) => g.id === arm)!, time)}${wide() ? " antre" : ""}`,
  light: lightAt(r, arm, time),
});

let at = -1;
let framed = "";
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(100, now - last);
  last = now;
  requestAnimationFrame(frame);
  if (windows.size === 0) {
    at = -1;
    return;
  }

  const goal = still.matches ? Math.round(scrolledTo()) : scrolledTo();
  at = at < 0 || still.matches || Math.abs(goal - at) < 0.0005 ? goal : at + (goal - at) * (1 - Math.exp(-dt / 110));
  const key = `${at.toFixed(4)}|${wide()}`;
  if (key !== framed) {
    framed = key;
    stage?.setShot(shotAt(at));
  }
  const nearest = STOPS[Math.round(goal)]!.id;
  if (city.dataset.at !== nearest) $("signal").dataset.at = city.dataset.at = nearest;
  const wanted: ThemeId = goal > SUNSET ? "dusk" : "day";
  if (wanted !== theme) stage?.setTheme((theme = wanted));

  if (rec !== null && !still.matches) time = time + dt >= rec.durationMs ? START_MS : time + dt;
  stage?.render(time, labelOf);
  if (rec !== null) {
    const r = rec;
    cyclePlan.show(planAt(r, time), r.phaseGroups);
    cyclePlan.play((time - cycleIndexAt(r, time) * r.cycleMs) / r.cycleMs, (arm) => lightAt(r, arm, time));
  }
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
const LANE_CELL = '<td><div class="lane"><div class="cars"><i class="passed"></i><i class="stuck"></i></div><span class="left"></span></div></td>';
const rows = ARMS.map((a) => {
  const row = document.createElement("tr");
  row.innerHTML = `<th scope="row"><div class="queue"><label for="queue-${a.id}">${a.name}</label><input id="queue-${a.id}" type="range" min="0" max="40"><output for="queue-${a.id}"></output></div></th>${LANE_CELL}${LANE_CELL}`;
  $("demo-rows").append(row);
  const input = row.querySelector("input")!;
  input.addEventListener("input", () => updateDemo(null));
  return { id: a.id, input, out: row.querySelector("output")!, lanes: [row.cells[1]!, row.cells[2]!] as const };
});

function drawLane(cell: HTMLElement, cars: number, left: number): void {
  cell.querySelector<HTMLElement>(".passed")!.style.setProperty("--n", String(cars - left));
  cell.querySelector<HTMLElement>(".stuck")!.style.setProperty("--n", String(left));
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
  const adaptiveTotal = $("demo-total-adaptive");
  adaptiveTotal.textContent = String(b);
  adaptiveTotal.dataset.better = String(b < a);
  adaptiveTotal.dataset.worse = String(b > a);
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
attachSlidingPill($("demo-presets"));
updateDemo("north");

// ---- Hasil ----

const SCALE = { min: -80, max: 12 };
const TICKS = [-80, -60, -40, -20, 0] as const;
const place = (pct: number) => ((pct - SCALE.min) / (SCALE.max - SCALE.min)) * 100;
const at0 = place(0);
const num = (x: number) => x.toFixed(0);
const tickLabels = TICKS.map((t) => `<span class="tick-label" style="left:${place(t)}%">${t === 0 ? "0%" : `${t}%`}</span>`).join("");
const gridLines = TICKS.filter((t) => t !== 0 && t !== -80).map((t) => `<div class="gridline" style="left:${place(t)}%"></div>`).join("");
$("result-scale").insertAdjacentHTML(
  "beforeend",
  `<span class="shorter" style="right:${100 - at0}%">lebih singkat dari lampu tetap</span>${tickLabels}`,
);

for (const r of RESULTS) {
  const kind = !r.significant ? "same" : r.changePct < 0 ? "better" : "worse";
  const verdict = kind === "same" ? "Tidak berbeda nyata" : `${Math.abs(r.changePct).toFixed(0)}% ${kind === "better" ? "lebih singkat" : "lebih lama"}`;
  const [from, to] = [Math.min(at0, place(r.changePct)), Math.max(at0, place(r.changePct))];
  const row = document.createElement("tr");
  row.innerHTML =
    `<th scope="row"><b>${r.title}</b><span>${r.detail}</span></th>` +
    `<td class="track"><div class="rail"></div>${gridLines}<div class="axis" style="left:${at0}%"></div><div class="mark ${kind}" style="left:${from}%;width:${to - from}%"></div></td>` +
    `<td class="verdict" data-kind="${kind}"><b>${verdict}</b><span>${num(r.fixedS)} menjadi ${num(r.adaptiveS)} detik</span><a class="result-link" href="simulation/?scenario=${r.id}">Lihat di 3D</a></td>`;
  $("result-rows").append(row);
}
