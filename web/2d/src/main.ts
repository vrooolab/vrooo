import type { Plan } from "../../../engine/ts/src/index.ts";
import { DEFAULT_SPECS, makeController } from "../../../simulator/src/experiment.ts";
import type { ControllerSpec } from "../../../simulator/src/experiment.ts";
import { LiveSimulation } from "../../../simulator/src/live.ts";
import { PERFECT_PERCEPTION } from "../../../simulator/src/perception.ts";
import type { PerceptionOptions } from "../../../simulator/src/perception.ts";
import { DEFAULT_TRAFFIC, SCENARIOS } from "../../../simulator/src/scenarios.ts";
import { buildSetup } from "../../../simulator/src/setup.ts";
import { drawChart } from "./chart.ts";
import { DARK, GROUP_COLOR, GROUP_LABEL, GROUP_NAME, LIGHT, drawScene } from "./render.ts";

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`Elemen #${id} tidak ada`);
  return el as T;
};

const NOISY: PerceptionOptions = {
  ...PERFECT_PERCEPTION,
  missProb: 0.15,
  classConfusion: [{ from: "heavy", to: "car", prob: 0.3 }],
  groupDropoutProb: 0.02,
};

interface Side {
  key: "left" | "right";
  spec: ControllerSpec;
  sim: LiveSimulation;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  title: HTMLElement;
  planEl: HTMLElement;
  infoEl: HTMLElement;
  metricsEl: HTMLElement;
  smooth: Map<number, number>;
  planKey: string;
  color: string;
}

interface History {
  times: number[];
  wait: [number[], number[]];
  queue: [number[], number[]];
  lastSampleMs: number;
}

const el = {
  scenario: $<HTMLSelectElement>("scenario"),
  left: $<HTMLSelectElement>("left"),
  right: $<HTMLSelectElement>("right"),
  perception: $<HTMLSelectElement>("perception"),
  seed: $<HTMLInputElement>("seed"),
  speed: $<HTMLSelectElement>("speed"),
  play: $<HTMLButtonElement>("play"),
  restart: $<HTMLButtonElement>("restart"),
  desc: $("scenario-desc"),
  clock: $("clock"),
  banner: $("banner"),
  legend: $("legend"),
  vehicleLegend: $("vehicle-legend"),
  chartWait: $<HTMLCanvasElement>("chart-wait"),
  chartQueue: $<HTMLCanvasElement>("chart-queue"),
};

// Warna deret grafik sengaja berbeda dari warna kendaraan (oranye, biru, ungu) dan warna arah.
const COLOR_LEFT = "#9aa6b0";
const COLOR_RIGHT = "#e879f9";

let sides: Side[] = [];
let history: History = emptyHistory();
let clockMs = 0;
let playing = true;
let lastFrame = performance.now();
let lastDomUpdate = 0;
const dark = window.matchMedia("(prefers-color-scheme: dark)");

function emptyHistory(): History {
  return { times: [], wait: [[], []], queue: [[], []], lastSampleMs: -Infinity };
}

function fillSelect(select: HTMLSelectElement, items: { value: string; label: string }[], selected: string): void {
  select.innerHTML = "";
  for (const it of items) {
    const o = document.createElement("option");
    o.value = it.value;
    o.textContent = it.label;
    if (it.value === selected) o.selected = true;
    select.appendChild(o);
  }
}

fillSelect(
  el.scenario,
  SCENARIOS.map((s) => ({ value: s.name, label: s.name })),
  "shift",
);
fillSelect(
  el.left,
  DEFAULT_SPECS.filter((s) => s.kind !== "engine").map((s) => ({ value: s.id, label: `${s.id} ${s.label}` })),
  "B0b",
);
fillSelect(
  el.right,
  DEFAULT_SPECS.filter((s) => s.kind === "engine").map((s) => ({ value: s.id, label: `${s.id} ${s.label}` })),
  "A2",
);

function specById(id: string): ControllerSpec {
  const s = DEFAULT_SPECS.find((x) => x.id === id);
  if (s === undefined) throw new Error(`Spesifikasi tidak dikenal: ${id}`);
  return s;
}

function makeSide(key: "left" | "right", spec: ControllerSpec): Side {
  const scenario = { ...SCENARIOS.find((s) => s.name === el.scenario.value)!, warmupMs: 0 };
  const setup = buildSetup(scenario, { traffic: DEFAULT_TRAFFIC, ...spec.setupOptions });
  const sim = new LiveSimulation({
    scenario,
    traffic: DEFAULT_TRAFFIC,
    setup,
    controller: makeController(spec, setup),
    seed: Number(el.seed.value) || 1,
    perception: el.perception.value === "noisy" ? NOISY : PERFECT_PERCEPTION,
  });
  const canvas = $<HTMLCanvasElement>(`canvas-${key}`);
  return {
    key,
    spec,
    sim,
    canvas,
    ctx: canvas.getContext("2d")!,
    title: $(`title-${key}`),
    planEl: $(`plan-${key}`),
    infoEl: $(`info-${key}`),
    metricsEl: $(`metrics-${key}`),
    smooth: new Map(),
    planKey: "",
    color: key === "left" ? COLOR_LEFT : COLOR_RIGHT,
  };
}

function rebuild(): void {
  sides = [makeSide("left", specById(el.left.value)), makeSide("right", specById(el.right.value))];
  history = emptyHistory();
  clockMs = 0;
  const scenario = SCENARIOS.find((s) => s.name === el.scenario.value)!;
  el.desc.textContent = scenario.description;
  for (const s of sides) {
    s.title.innerHTML = `${s.key === "left" ? "Kiri" : "Kanan"}: ${s.spec.id} <small>${s.spec.label}</small>`;
    s.planEl.innerHTML = "";
    s.metricsEl.innerHTML = "";
  }
  el.legend.innerHTML =
    `<span class="chip"><b style="background:${COLOR_LEFT}"></b>${sides[0]!.spec.id} (kiri)</span>` +
    `<span class="chip"><b style="background:${COLOR_RIGHT}"></b>${sides[1]!.spec.id} (kanan)</span>`;
  el.vehicleLegend.innerHTML =
    `<span class="chip"><b style="background:#e8890c"></b>motor</span>` +
    `<span class="chip"><b style="background:#2f7dd1"></b>mobil</span>` +
    `<span class="chip"><b style="background:#7a5cc7"></b>kendaraan berat</span>` +
    `<span class="chip">Arah: U utara, S selatan, T timur, B barat</span>`;
  setPlaying(true);
}

function setPlaying(p: boolean): void {
  playing = p;
  const finished = sides.every((s) => s.sim.finished);
  el.play.textContent = finished ? "Selesai" : p ? "Jeda" : "Lanjut";
}

function fitCanvas(c: HTMLCanvasElement, ctx: CanvasRenderingContext2D): { w: number; h: number } {
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (w === 0 || h === 0) return { w, h };
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h };
}

const fmt = (x: number, d = 1) => x.toFixed(d);
const mmss = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

function renderPlan(side: Side, plan: Plan): void {
  const cfg = side.sim.setup.engineConfig;
  const key = `${plan.cycleIndex}|${plan.plannedAtMs}|${plan.phases.map((p) => p.greenMs).join(",")}`;
  if (key === side.planKey) return;
  side.planKey = key;
  const C = cfg.cycleMs;
  let html = "";
  for (const pp of plan.phases) {
    const phase = cfg.phases.find((p) => p.id === pp.phaseId)!;
    const gid = phase.groups[0]!;
    const delta = Math.round(pp.deltaFromBaseMs / 1000);
    const deltaText = delta === 0 ? "" : `<i>${delta > 0 ? "+" : "−"}${Math.abs(delta)}</i>`;
    html += `<div class="seg" data-group="${gid}" title="${GROUP_NAME[gid] ?? gid}: hijau ${Math.round(pp.greenMs / 1000)} s" style="flex:${pp.greenMs} 1 0;background:${GROUP_COLOR[gid] ?? "#888"}"><span>${GROUP_LABEL[gid] ?? gid} ${Math.round(pp.greenMs / 1000)}s</span>${deltaText}</div>`;
    html += `<div class="trans" style="flex:${pp.yellowMs + pp.allRedMs} 1 0"></div>`;
  }
  html += `<div class="cursor"></div>`;
  side.planEl.innerHTML = html;
  void C;
}

function updatePlanBar(side: Side, visT: number): void {
  const exec = side.sim.exec;
  const cfg = side.sim.setup.engineConfig;
  const plan = exec.planAt(visT);
  if (plan === undefined) return;
  renderPlan(side, plan);
  const elapsed = visT - exec.cycleIndexAt(visT) * cfg.cycleMs;
  const cursor = side.planEl.querySelector<HTMLElement>(".cursor");
  if (cursor !== null) cursor.style.left = `${(elapsed / cfg.cycleMs) * 100}%`;
  side.planEl.querySelectorAll<HTMLElement>(".seg").forEach((seg) => {
    const gid = seg.dataset.group!;
    seg.classList.toggle("on", exec.lightAt(gid, visT) !== "red");
  });
}

function updateDom(visT: number): void {
  for (const s of sides) {
    const sim = s.sim;
    const cfg = sim.setup.engineConfig;
    const snap = sim.snapshot();
    const plan = sim.exec.planAt(visT);
    const cycle = sim.exec.cycleIndexAt(visT);
    const elapsed = visT - cycle * cfg.cycleMs;
    let mode = "";
    if (plan !== undefined && s.spec.kind === "engine") {
      mode = plan.fallback ? " · rencana fallback (baseline)" : plan.mode === "highDensity" ? " · mode padat" : " · adaptif";
    }
    s.infoEl.textContent = `Siklus ${cycle + 1} · ${Math.floor(elapsed / 1000)} / ${Math.round(cfg.cycleMs / 1000)} s${mode}`;
    updatePlanBar(s, visT);

    const chips = sim.scenario.groups
      .map((g) => `<span class="chip"><b style="background:${GROUP_COLOR[g] ?? "#888"}"></b>${GROUP_LABEL[g]} ${fmt(snap.groupMeanWaitS[g] ?? 0, 0)} s</span>`)
      .join("");
    s.metricsEl.innerHTML =
      `<div><dt>Tunggu rata-rata</dt><dd>${fmt(snap.meanWaitS)} s</dd></div>` +
      `<div><dt>P95</dt><dd>${fmt(snap.p95WaitS)} s</dd></div>` +
      `<div><dt>Terlama</dt><dd>${fmt(snap.maxWaitS)} s</dd></div>` +
      `<div><dt>Antre sekarang</dt><dd>${snap.queueNow}</dd></div>` +
      `<div><dt>Sudah lewat</dt><dd>${snap.departed}</dd></div>` +
      `<div><dt>Selisih antar arah</dt><dd>${fmt(snap.deltaWaitS)} s</dd></div>` +
      `<div class="wide"><dt>Rata-rata tunggu per arah</dt><dd>${chips}</dd></div>`;
  }

  const a = sides[0]!.sim.snapshot();
  const b = sides[1]!.sim.snapshot();
  if (a.departed >= 30 && b.departed >= 30 && a.meanWaitS > 0) {
    const pct = ((b.meanWaitS - a.meanWaitS) / a.meanWaitS) * 100;
    const p95 = a.p95WaitS > 0 ? ((b.p95WaitS - a.p95WaitS) / a.p95WaitS) * 100 : 0;
    const cls = (x: number) => (x < -1 ? "good" : x > 1 ? "bad" : "");
    const sign = (x: number) => `${x > 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}%`;
    el.banner.innerHTML =
      `Kanan terhadap kiri: rata-rata tunggu <span class="${cls(pct)}">${sign(pct)}</span>, ` +
      `P95 <span class="${cls(p95)}">${sign(p95)}</span>, ` +
      `selisih antar arah ${fmt(b.deltaWaitS)} s dibanding ${fmt(a.deltaWaitS)} s. ` +
      `<small>Satu proses acak, belum tentu mewakili. Coba seed lain.</small>`;
  } else {
    el.banner.textContent = "Menunggu cukup banyak kendaraan lewat untuk dibandingkan.";
  }
}

function sampleHistory(): void {
  const t = sides[0]!.sim.timeMs;
  if (t - history.lastSampleMs < 5000) return;
  history.lastSampleMs = t;
  history.times.push(t / 1000);
  sides.forEach((s, i) => {
    const snap = s.sim.snapshot();
    history.wait[i]!.push(snap.meanWaitS);
    history.queue[i]!.push(snap.queueNow);
  });
}

function drawCharts(): void {
  const textColor = dark.matches ? "#9aa6b0" : "#55616b";
  const gridColor = dark.matches ? "#2a323a" : "#e3e7ea";
  const xMax = sides[0]!.sim.scenario.durationMs / 1000;
  for (const [canvas, data, label] of [
    [el.chartWait, history.wait, "detik"],
    [el.chartQueue, history.queue, "kendaraan"],
  ] as const) {
    const ctx = canvas.getContext("2d")!;
    const { w, h } = fitCanvas(canvas, ctx);
    if (w === 0) continue;
    drawChart(ctx, w, h, {
      times: history.times,
      xMax,
      textColor,
      gridColor,
      yLabel: label,
      series: [
        { label: sides[0]!.spec.id, color: COLOR_LEFT, values: data[0] },
        { label: sides[1]!.spec.id, color: COLOR_RIGHT, values: data[1] },
      ],
    });
  }
}

function frame(now: number): void {
  const dtReal = Math.min(100, now - lastFrame);
  lastFrame = now;
  const finished = sides.every((s) => s.sim.finished);
  const duration = sides[0]!.sim.scenario.durationMs;
  let dtSim = 0;
  if (playing && !finished) {
    dtSim = dtReal * Number(el.speed.value);
    clockMs = Math.min(duration, clockMs + dtSim);
  }
  for (const s of sides) {
    while (!s.sim.finished && s.sim.timeMs <= clockMs + 200) s.sim.step();
  }
  if (playing && clockMs >= duration) setPlaying(false);
  sampleHistory();

  const palette = dark.matches ? DARK : LIGHT;
  for (const s of sides) {
    const { w, h } = fitCanvas(s.canvas, s.ctx);
    if (w > 0) drawScene(s.ctx, w, h, { sim: s.sim, visT: clockMs, dtSimMs: dtSim, smooth: s.smooth, palette });
  }

  el.clock.textContent = `Waktu simulasi ${mmss(clockMs)} / ${mmss(duration)}`;
  if (now - lastDomUpdate > 250) {
    lastDomUpdate = now;
    updateDom(clockMs);
    drawCharts();
  }
  requestAnimationFrame(frame);
}

for (const c of [el.scenario, el.left, el.right, el.perception, el.seed]) c.addEventListener("change", rebuild);
el.restart.addEventListener("click", rebuild);
el.play.addEventListener("click", () => {
  if (sides.every((s) => s.sim.finished)) return;
  setPlaying(!playing);
});
window.addEventListener("keydown", (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (e.code === "Space" && tag !== "INPUT" && tag !== "SELECT" && tag !== "BUTTON") {
    e.preventDefault();
    if (!sides.every((s) => s.sim.finished)) setPlaying(!playing);
  }
});

rebuild();
requestAnimationFrame(frame);
