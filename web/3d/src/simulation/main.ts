import "@fontsource-variable/plus-jakarta-sans";
import "../ui/base.css";
import "../ui/viewer.css";
import { DEFAULT_SPECS } from "../../../../simulator/src/experiment.ts";
import { SCENARIOS } from "../../../../simulator/src/scenarios.ts";
import { ARMS } from "../scene/layout.ts";
import { Stage } from "../scene/stage.ts";
import type { CameraPreset, VehicleRef } from "../scene/stage.ts";
import { THEMES } from "../scene/themes.ts";
import type { ThemeId } from "../scene/themes.ts";
import { Recorder } from "../sim/client.ts";
import type { Recording, RecordingRequest, Track } from "../sim/recording.ts";
import { cycleIndexAt, lightAt, planAt, queueAt, snapshotAt, totalQueueAt, waitAt } from "../sim/replay.ts";
import { PlanBar } from "../ui/plan-bar.ts";
import { Timeline, clock } from "./timeline.ts";
import type { TimelineMetric } from "./timeline.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`Elemen #${id} tidak ada`);
  return el as T;
};

const SCENARIO_LABEL: { [name: string]: string } = {
  normal: "Arus stabil", heavy: "Padat", uneven: "Satu arah dominan", surge: "Lonjakan dari utara", fluctuating: "Naik turun", shift: "Arus berpindah arah",
};
const CLASS_LABEL: { [id: string]: string } = { motorcycle: "Motor", car: "Mobil", heavy: "Kendaraan berat" };
/** Jalan masih kosong pada menit-menit pertama, jadi pemutaran dimulai sedikit setelahnya. */
const START_MS = 240_000;

const stageEl = $("stage");
const ui = {
  scenario: $<HTMLSelectElement>("scenario"),
  specs: [$<HTMLSelectElement>("spec-0"), $<HTMLSelectElement>("spec-1")] as const,
  perception: $<HTMLSelectElement>("perception"),
  seed: $<HTMLInputElement>("seed"),
  speed: $<HTMLSelectElement>("speed"),
  play: $<HTMLButtonElement>("play"),
  status: $("status"),
  verdict: $("verdict"),
  ticket: $("ticket"),
  follow: $<HTMLButtonElement>("follow"),
  about: $<HTMLDialogElement>("about"),
};

const recs: [Recording | null, Recording | null] = [null, null];
const wanted: [string, string] = ["", ""];
let time = START_MS;
let playing = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let selected: VehicleRef | null = null;
let metric: TimelineMetric = "queue";
let traffic = "";

const specLabel = (id: string) => DEFAULT_SPECS.find((s) => s.id === id)!.label;
const isEngine = (id: string) => DEFAULT_SPECS.find((s) => s.id === id)!.kind === "engine";
const ready = (): [Recording, Recording] | null => (recs[0] !== null && recs[1] !== null ? [recs[0], recs[1]] : null);

/** Nama pendek tiap sisi. Kedua sisi boleh memakai jenis lampu yang sama, jadi id dipakai bila namanya kembar. */
function sideNames(): [string, string] {
  const ids = [ui.specs[0].value, ui.specs[1].value] as const;
  const kind = ids.map((id) => (isEngine(id) ? "Lampu adaptif" : "Lampu tetap")) as [string, string];
  return kind[0] === kind[1] ? [`${kind[0]} ${ids[0]}`, `${kind[1]} ${ids[1]}`] : kind;
}

function options(select: HTMLSelectElement, items: [string, string][], value: string): void {
  select.replaceChildren(...items.map(([v, text]) => new Option(text, v, false, v === value)));
}

options(ui.scenario, SCENARIOS.map((s) => [s.name, SCENARIO_LABEL[s.name] ?? s.name]), "shift");
const specItems = DEFAULT_SPECS.map((s): [string, string] => [s.id, `${s.id} ${s.label}`]);
options(ui.specs[0], specItems, "B0b");
options(ui.specs[1], specItems, "A2");
options($<HTMLSelectElement>("light"), Object.entries(THEMES).map(([id, t]) => [id, t.label]), "dusk");

let stage: Stage | null = null;
try {
  const panes = [...stageEl.querySelectorAll<HTMLElement>(".pane")] as [HTMLElement, HTMLElement];
  stage = new Stage($<HTMLCanvasElement>("scene"), stageEl, panes);
  stage.setTheme("dusk");
} catch (err) {
  console.error(err);
}

const timeline = new Timeline($("timeline"), (t) => {
  time = t;
  refresh();
});

const recorders = ([0, 1] as const).map(
  (i) =>
    new Recorder(
      (rec) => {
        recs[i] = rec;
        stage?.setRecording(i, rec);
        onRecordings();
      },
      (message) => {
        wanted[i] = "";
        ui.status.hidden = false;
        ui.status.textContent = `Simulasi gagal dihitung (${message}). Ganti skenario atau muat ulang halaman.`;
      },
    ),
);

/** Meminta rekaman baru hanya untuk sisi yang berubah. */
function requestRecordings(): void {
  const seed = Math.min(9999, Math.max(1, Math.round(Number(ui.seed.value)) || 1));
  ui.seed.value = String(seed);
  const nextTraffic = `${ui.scenario.value}|${seed}`;
  if (nextTraffic !== traffic) {
    // Kendaraannya berbeda, jadi mulai dari awal lagi dan lepaskan pilihan.
    traffic = nextTraffic;
    time = START_MS;
    selectVehicle(null);
  }
  ([0, 1] as const).forEach((i) => {
    const request: RecordingRequest = { scenario: ui.scenario.value, spec: ui.specs[i].value, seed, noisy: ui.perception.value === "noisy" };
    const key = JSON.stringify(request);
    if (key === wanted[i]) return;
    wanted[i] = key;
    recs[i] = null;
    recorders[i]!.request(request);
  });
  if (ready() === null) {
    ui.status.hidden = false;
    ui.status.textContent = "Menghitung lalu lintas satu jam.";
  }
}

function onRecordings(): void {
  const r = ready();
  if (r === null) return;
  const names = sideNames();
  names.forEach((name, i) => {
    $(`name-${i}`).textContent = name;
    $(`legend-${i}`).textContent = name;
    $(`spec-name-${i}`).textContent = specLabel(ui.specs[i]!.value);
  });
  timeline.setData(r, names, metric);
  stageEl.removeAttribute("aria-busy");
  ui.status.hidden = stage !== null;
  if (stage === null) ui.status.textContent = "Browser ini tidak bisa menampilkan 3D (WebGL 2). Angka dan grafik di bawah tetap berjalan.";
  refresh();
}

function setPlaying(on: boolean): void {
  const r = ready();
  if (on && r !== null && time >= r[0].durationMs) time = 0;
  playing = on;
  ui.play.textContent = on ? "Jeda" : "Putar";
}

const planBars = [new PlanBar($("plan-0")), new PlanBar($("plan-1"))];
function drawPlan(i: 0 | 1, rec: Recording): void {
  planBars[i]!.show(planAt(rec, time), rec.phaseGroups);
  planBars[i]!.play((time - cycleIndexAt(rec, time) * rec.cycleMs) / rec.cycleMs, (arm) => lightAt(rec, arm, time));
}

function drawVerdict(r: [Recording, Recording]): void {
  const [a, b] = [snapshotAt(r[0], time), snapshotAt(r[1], time)];
  const names = sideNames();
  if (a.departed < 30 || b.departed < 30 || a.meanWaitS === 0) {
    ui.verdict.textContent = "Belum cukup kendaraan yang lewat untuk dibandingkan.";
    return;
  }
  const pct = ((b.meanWaitS - a.meanWaitS) / a.meanWaitS) * 100;
  const text =
    Math.abs(pct) < 1
      ? "Sejauh ini rata-rata tunggu keduanya setara."
      : `Sejauh ini ${names[1].toLowerCase()} membuat kendaraan menunggu ${Math.abs(pct).toFixed(0)}% ${pct < 0 ? "lebih singkat" : "lebih lama"}.`;
  ui.verdict.replaceChildren(`${text} `, Object.assign(document.createElement("small"), { textContent: "Satu percobaan acak, coba juga seed lain." }));
}

function drawTicket(r: [Recording, Recording]): void {
  ui.ticket.hidden = selected === null;
  if (selected === null) return;
  const names = sideNames();
  r.forEach((rec, i) => {
    const v = rec.groups.find((g) => g.id === selected!.groupId)!.vehicles[selected!.index]!;
    const w = waitAt(v, time);
    const s = Math.round(w.waitMs / 1000);
    $(`ticket-${i}`).textContent =
      `${names[i]}: ` + (w.state === "coming" ? "belum sampai" : w.state === "waiting" ? `sudah menunggu ${s} dtk` : s === 0 ? "lewat tanpa menunggu" : `lewat setelah ${s} dtk`);
  });
}

function drawTable(r: [Recording, Recording]): void {
  $("about-time").textContent = clock(time);
  const snaps = r.map((rec) => snapshotAt(rec, time));
  const s1 = (x: number) => `${x.toFixed(1).replace(".", ",")} dtk`;
  const rows: [string, string, string][] = [
    ["Rata-rata tunggu", s1(snaps[0]!.meanWaitS), s1(snaps[1]!.meanWaitS)],
    ["95% kendaraan menunggu kurang dari", s1(snaps[0]!.p95WaitS), s1(snaps[1]!.p95WaitS)],
    ["Tunggu terlama", s1(snaps[0]!.maxWaitS), s1(snaps[1]!.maxWaitS)],
    ["Selisih rata-rata tunggu antar arah", s1(snaps[0]!.deltaWaitS), s1(snaps[1]!.deltaWaitS)],
    ["Kendaraan sudah lewat", String(snaps[0]!.departed), String(snaps[1]!.departed)],
    ...ARMS.map((a): [string, string, string] => {
      const cell = (i: 0 | 1) => `${queueAt(r[i].groups.find((g) => g.id === a.id)!, time)} antre, ${s1(snaps[i]!.groupMeanWaitS[a.id] ?? 0)}`;
      return [a.name, cell(0), cell(1)];
    }),
  ];
  const line = (tag: "td" | "th", cells: string[]) => {
    const tr = document.createElement("tr");
    cells.forEach((text, i) => tr.append(Object.assign(document.createElement(i === 0 ? "th" : tag), { textContent: text })));
    return tr;
  };
  const head = document.createElement("thead");
  head.append(line("th", ["", ...sideNames()]));
  const body = document.createElement("tbody");
  body.append(...rows.map((row) => line("td", row)));
  $("table").replaceChildren(head, body);
}

let lastPanel = 0;
/** Memperbarui semua angka di luar adegan 3D. */
function refresh(): void {
  const r = ready();
  if (r === null) return;
  lastPanel = performance.now();
  timeline.setTime(time);
  $("clock").textContent = clock(time);
  r.forEach((rec, i) => {
    const mean = document.createElement("b");
    mean.textContent = String(Math.round(snapshotAt(rec, time).meanWaitS));
    const wide = Object.assign(document.createElement("span"), { className: "wide", textContent: " rata-rata tunggu" });
    $(`stat-${i}`).replaceChildren(mean, " dtk", wide, `, ${totalQueueAt(rec, time)} antre`);
    drawPlan(i as 0 | 1, rec);
  });
  drawVerdict(r);
  drawTicket(r);
  if (ui.about.open) drawTable(r);
}

function selectVehicle(ref: VehicleRef | null): void {
  selected = ref;
  stage?.select(ref);
  ui.follow.setAttribute("aria-pressed", "false");
  if (ref === null) ui.ticket.hidden = true;
  const r = ready();
  if (ref === null || r === null) return;
  const v = r[0].groups.find((g) => g.id === ref.groupId)!.vehicles[ref.index]!;
  $("ticket-name").textContent = `${CLASS_LABEL[v.classId] ?? v.classId} dari ${ARMS.find((a) => a.id === ref.groupId)!.name.toLowerCase()}`;
  refresh();
}

/** Memilih acak satu kendaraan yang sedang antre di kedua sisi, atau yang akan segera tiba. */
function randomVehicle(): void {
  const r = ready();
  if (r === null) return;
  const waiting: VehicleRef[] = [];
  const coming: VehicleRef[] = [];
  r[0].groups.forEach((g, gi) =>
    g.vehicles.forEach((v, index) => {
      const states = [waitAt(v, time).state, waitAt(r[1].groups[gi]!.vehicles[index]!, time).state];
      if (states.every((s) => s === "waiting") && r.every((rec) => rec.groups[gi]!.paths[index]!.startMs < time)) waiting.push({ groupId: g.id, index });
      else if (states[0] === "coming" && v.reachMs < time + 12_000) coming.push({ groupId: g.id, index });
    }),
  );
  const pool = waiting.length > 0 ? waiting : coming;
  if (pool.length > 0) selectVehicle(pool[Math.floor(Math.random() * pool.length)]!);
}

function toggleGroup(id: string, onPick: (value: string) => void): void {
  const buttons = [...$(id).querySelectorAll<HTMLButtonElement>("button")];
  for (const b of buttons)
    b.addEventListener("click", () => {
      for (const x of buttons) x.setAttribute("aria-pressed", String(x === b));
      onPick(b.dataset.value!);
    });
}

for (const c of [ui.scenario, ...ui.specs, ui.perception, ui.seed]) c.addEventListener("change", requestRecordings);
$("settings").addEventListener("submit", (e) => e.preventDefault());
$("settings-toggle").addEventListener("click", (e) => {
  const open = $("settings").classList.toggle("open");
  (e.currentTarget as HTMLElement).setAttribute("aria-expanded", String(open));
});
ui.play.addEventListener("click", () => setPlaying(!playing));
toggleGroup("views", (v) => {
  stageEl.dataset.view = v;
  stage?.resize();
});
toggleGroup("metric", (v) => {
  metric = v as TimelineMetric;
  const r = ready();
  if (r !== null) timeline.setData(r, sideNames(), metric);
});
$<HTMLSelectElement>("camera").addEventListener("change", (e) => {
  stage?.setFollowing(false);
  ui.follow.setAttribute("aria-pressed", "false");
  stage?.setPreset((e.target as HTMLSelectElement).value as CameraPreset);
});
$<HTMLSelectElement>("light").addEventListener("change", (e) => stage?.setTheme((e.target as HTMLSelectElement).value as ThemeId));
$("random-vehicle").addEventListener("click", randomVehicle);
$("unselect").addEventListener("click", () => selectVehicle(null));
ui.follow.addEventListener("click", () => {
  const on = ui.follow.getAttribute("aria-pressed") !== "true";
  ui.follow.setAttribute("aria-pressed", String(on));
  stage?.setFollowing(on);
});
$("about-open").addEventListener("click", () => {
  ui.about.showModal();
  refresh();
});

// Klik memilih kendaraan, sedangkan seret memutar kamera.
let down: { x: number; y: number } | null = null;
stageEl.addEventListener("pointerdown", (e) => {
  down = e.target === stageEl || (e.target as HTMLElement).id === "scene" ? { x: e.clientX, y: e.clientY } : null;
});
stageEl.addEventListener("pointerup", (e) => {
  if (down === null || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
  const box = stageEl.getBoundingClientRect();
  const hit = stage?.pick(e.clientX - box.left, e.clientY - box.top) ?? null;
  if (hit !== null) selectVehicle(hit);
});
for (const panel of [ui.ticket, stageEl.querySelector<HTMLElement>(".look")!]) {
  for (const type of ["pointerdown", "wheel"]) panel.addEventListener(type, (e) => e.stopPropagation());
}

window.addEventListener("keydown", (e) => {
  if (e.code !== "Space" || ui.about.open || (e.target as HTMLElement).closest("button, input, select, a") !== null) return;
  e.preventDefault();
  setPlaying(!playing);
});

const labelOf = (rec: Track, armId: string) => ({
  text: `${ARMS.find((a) => a.id === armId)!.name} ${queueAt(rec.groups.find((g) => g.id === armId)!, time)}`,
  light: lightAt(rec, armId, time),
});

let lastFrame = performance.now();
function frame(now: number): void {
  const dt = Math.min(100, now - lastFrame);
  lastFrame = now;
  const r = ready();
  if (r !== null) {
    if (playing && !document.hidden) {
      time = Math.min(r[0].durationMs, time + dt * Number(ui.speed.value));
      if (time >= r[0].durationMs) setPlaying(false);
    }
    stage?.render(time, labelOf);
    if (now - lastPanel > 200 && $("clock").textContent !== clock(time)) refresh();
  }
  requestAnimationFrame(frame);
}

setPlaying(playing);
requestRecordings();
requestAnimationFrame(frame);
