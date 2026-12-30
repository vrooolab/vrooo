import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineController, FixedController, ScheduledController } from "../src/controllers.ts";
import { generateVehicles } from "../src/demand.ts";
import { DEFAULT_SPECS, renderReport, runExperiment } from "../src/experiment.ts";
import { PERFECT_PERCEPTION, PerceptionEmulator } from "../src/perception.ts";
import { makeRng } from "../src/rng.ts";
import { DEFAULT_TRAFFIC, SCENARIOS } from "../src/scenarios.ts";
import { buildSetup } from "../src/setup.ts";
import { SignalExecutor } from "../src/signal.ts";
import { runSimulation } from "../src/sim.ts";
import { makeGroupSim } from "../src/traffic.ts";
import { planFromGreens } from "../src/controllers.ts";
import type { Scenario } from "../src/types.ts";

const short = (s: Scenario): Scenario => ({ ...s, durationMs: 900_000, warmupMs: 120_000 });
const normal = short(SCENARIOS[0]!);

function run(controllerKind: "equal" | "webster" | "engine", seed: number, scenario: Scenario = normal, perception = PERFECT_PERCEPTION) {
  const setup = buildSetup(scenario, { traffic: DEFAULT_TRAFFIC });
  const controller =
    controllerKind === "engine"
      ? new EngineController("A2", setup.engineConfig)
      : new FixedController(controllerKind, setup.engineConfig, controllerKind === "equal" ? setup.equalGreensMs : setup.websterGreensMs);
  return { setup, metrics: runSimulation({ scenario, traffic: DEFAULT_TRAFFIC, setup, controller, seed, perception }) };
}

test("setup: Config engine valid dan siklus sama dengan Webster", () => {
  for (const s of SCENARIOS) {
    const setup = buildSetup(s, { traffic: DEFAULT_TRAFFIC });
    const cfg = setup.engineConfig;
    assert.equal(cfg.cycleMs, setup.webster.cycleMs);
    assert.equal(cfg.phases.reduce((a, p) => a + p.baseGreenMs, 0), cfg.cycleMs - 4 * 5000);
    assert.equal(setup.equalGreensMs.reduce((a, b) => a + b, 0), cfg.cycleMs - 4 * 5000);
  }
});

test("setup: galat bobot dan bobot seragam hanya mengubah keyakinan engine", () => {
  const a = buildSetup(normal, { traffic: DEFAULT_TRAFFIC, engineWeightError: { motorcycle: 0.2, car: 0.5 } });
  assert.equal(a.engineConfig.classes.find((c) => c.id === "motorcycle")!.weight, 0.3 * 1.2);
  assert.equal(a.engineConfig.classes.find((c) => c.id === "car")!.weight, 1);
  const u = buildSetup(normal, { traffic: DEFAULT_TRAFFIC, uniformWeights: true });
  assert.ok(u.engineConfig.classes.every((c) => c.weight === 1));
  assert.equal(u.engineConfig.cycleMs, a.engineConfig.cycleMs);
});

test("signal: jendela, perpanjangan ke kuning, dan Signal", () => {
  const setup = buildSetup(normal, { traffic: DEFAULT_TRAFFIC });
  const cfg = setup.engineConfig;
  const exec = new SignalExecutor(cfg, 2000);
  const plan = planFromGreens(cfg, 0, 1000, setup.websterGreensMs, false);
  exec.adopt(0, plan);
  const g0 = setup.websterGreensMs[0]!;
  const w = exec.windowAt("N", 0)!;
  assert.deepEqual(w, { startMs: 0, endMs: g0 + 2000 });
  assert.equal(exec.windowAt("N", g0 + 2000), null);
  assert.equal(exec.greenEndAt("N", 0), g0);
  // fase kedua mulai setelah hijau + kuning + all-red fase pertama
  assert.equal(exec.windowAt("S", g0 + 5000)!.startMs, g0 + 5000);

  const s = exec.signalAt(g0 + 1000);
  assert.equal(s.activePhaseId, "P1");
  assert.equal(s.stage, "yellow");
  assert.equal(s.stageElapsedMs, 1000);
  assert.deepEqual(s.completedGreensMs, { P1: g0 });
  const s2 = exec.signalAt(g0 + 4000);
  assert.equal(s2.stage, "allRed");
  const s3 = exec.signalAt(g0 + 5000 + 1000);
  assert.equal(s3.activePhaseId, "P2");
  assert.equal(s3.stage, "green");
  // sebelum rencana diadopsi: awal hijau fase pertama
  const fresh = new SignalExecutor(cfg, 2000).signalAt(cfg.cycleMs * 2);
  assert.equal(fresh.cycleIndex, 2);
  assert.equal(fresh.activePhaseId, "P1");
  assert.equal(fresh.cycleElapsedMs, 0);
});

test("persepsi: tanpa derau sama dengan kebenaran, dan Observation lolos engine", () => {
  const setup = buildSetup(normal, { traffic: DEFAULT_TRAFFIC });
  const cfg = setup.engineConfig;
  const vehicles = generateVehicles(normal, DEFAULT_TRAFFIC, 1);
  const groups = normal.groups.map((g, i) => makeGroupSim(g, vehicles[i]!));
  const em = new PerceptionEmulator(cfg, PERFECT_PERCEPTION, makeRng(1), 1000);
  // satu antrean fiktif pada grup N: 3 kendaraan sudah menunggu lama
  const n = groups[0]!;
  n.queue = [
    { id: 1, groupId: "N", classId: "car", arrivalMs: 0, reachMs: 0, headwayMs: 2000, departMs: -1 },
    { id: 2, groupId: "N", classId: "motorcycle", arrivalMs: 0, reachMs: 0, headwayMs: 600, departMs: -1 },
    { id: 3, groupId: "N", classId: "motorcycle", arrivalMs: 0, reachMs: 9500, headwayMs: 600, departMs: -1 },
  ];
  n.recentArrivals = [{ id: 9, groupId: "N", classId: "heavy", arrivalMs: 9800, reachMs: 17800, headwayMs: 2600, departMs: -1 }];
  const obs = em.observe(groups, 10000, 1000);
  const og = obs.groups.find((g) => g.groupId === "N")!;
  assert.deepEqual(og.queue, { motorcycle: 1, car: 1, heavy: 0 }); // kendaraan ke-3 baru 500 ms (< 2000)
  assert.deepEqual(og.arrivals.counts, { motorcycle: 0, car: 0, heavy: 1 });
  assert.equal(og.arrivals.fromMs, 10000);
  assert.equal(og.arrivals.toMs, 11000);
  assert.equal(obs.timeMs, 11000);
  assert.equal(og.valid, true);
  assert.equal(n.recentArrivals.length, 0, "kedatangan dikonsumsi");
});

test("persepsi: missProb 1 menghilangkan semua, dropout 1 menandai tidak valid, confusion menggeser kelas", () => {
  const cfg = buildSetup(normal, { traffic: DEFAULT_TRAFFIC }).engineConfig;
  const mk = () => {
    const g = makeGroupSim("N", []);
    g.queue = Array.from({ length: 20 }, (_, i) => ({ id: i, groupId: "N", classId: "motorcycle", arrivalMs: 0, reachMs: 0, headwayMs: 600, departMs: -1 }));
    return [g, makeGroupSim("S", []), makeGroupSim("E", []), makeGroupSim("W", [])];
  };
  const miss = new PerceptionEmulator(cfg, { ...PERFECT_PERCEPTION, missProb: 1 }, makeRng(1), 1000).observe(mk(), 10000, 1000);
  assert.deepEqual(miss.groups[0]!.queue, { motorcycle: 0, car: 0, heavy: 0 });
  const drop = new PerceptionEmulator(cfg, { ...PERFECT_PERCEPTION, groupDropoutProb: 1 }, makeRng(1), 1000).observe(mk(), 10000, 1000);
  assert.ok(drop.groups.every((g) => g.valid === false && g.invalidReasons !== undefined));
  const conf = new PerceptionEmulator(cfg, { ...PERFECT_PERCEPTION, classConfusion: [{ from: "motorcycle", to: "car", prob: 1 }] }, makeRng(1), 1000).observe(mk(), 10000, 1000);
  assert.deepEqual(conf.groups[0]!.queue, { motorcycle: 0, car: 20, heavy: 0 });
});

test("simulasi: kekekalan kendaraan (dilepas + belum terlayani = dibangkitkan)", () => {
  const generated = generateVehicles(normal, DEFAULT_TRAFFIC, 5).flat().filter((v) => v.arrivalMs >= normal.warmupMs).length;
  for (const kind of ["equal", "webster", "engine"] as const) {
    const { metrics } = run(kind, 5);
    assert.equal(metrics.overall.vehicles + metrics.overall.unserved, generated, kind);
  }
});

test("simulasi: deterministik, dan demand identik antar kontroler (CRN)", () => {
  const a = run("engine", 3).metrics;
  const b = run("engine", 3).metrics;
  assert.deepEqual(a, b);
  const c = run("webster", 3).metrics;
  assert.equal(a.overall.vehicles + a.overall.unserved, c.overall.vehicles + c.overall.unserved);
  assert.notDeepEqual(run("engine", 4).metrics.overall, a.overall);
});

test("simulasi: engine tanpa derau tidak ditolak, tidak fallback, lolos Safety", () => {
  const { metrics } = run("engine", 2);
  assert.equal(metrics.control.engineCalls, 900);
  assert.equal(metrics.control.engineRejections, 0);
  assert.equal(metrics.control.safetyRejections, 0);
  assert.equal(metrics.control.fallbackPlans, 0);
  assert.equal(metrics.control.cycles, Math.ceil(900_000 / buildSetup(normal, { traffic: DEFAULT_TRAFFIC }).engineConfig.cycleMs));
});

test("simulasi: kontroler fixed menerapkan hijau Webster dan tidak memanggil engine", () => {
  const { metrics, setup } = run("webster", 2);
  assert.equal(metrics.control.engineCalls, 0);
  normal.groups.forEach((g, i) => assert.equal(metrics.groups[g]!.meanGreenMs, setup.websterGreensMs[i]));
  assert.equal(metrics.fairness.maxRedMs, setup.engineConfig.cycleMs - Math.min(...setup.websterGreensMs) - 3000);
});

test("simulasi: arus tidak melebihi permintaan, dan sepi tidak menumpuk", () => {
  const sparse: Scenario = { ...normal, rateEkvPerHour: () => 40, meanEkvPerHour: { N: 40, S: 40, E: 40, W: 40 } };
  const { metrics } = run("webster", 1, sparse);
  assert.ok(metrics.overall.unserved <= 10);
  assert.ok(metrics.overall.meanWaitMs < 100_000);
});

test("simulasi: tanpa kendaraan berjalan tanpa kesalahan", () => {
  const empty: Scenario = { ...normal, rateEkvPerHour: () => 0, meanEkvPerHour: { N: 1, S: 1, E: 1, W: 1 } };
  const { metrics } = run("engine", 1, empty);
  assert.equal(metrics.overall.vehicles, 0);
  assert.equal(metrics.control.engineRejections, 0);
});

test("EngineController: State yang tidak cocok dibuang, penolakan lain mempertahankan State", () => {
  const cfg = buildSetup(SCENARIOS[0]!, { traffic: DEFAULT_TRAFFIC }).engineConfig;
  const c = new EngineController("A2", cfg);
  const tick = (timeMs: number, elapsed: number, car = 0) =>
    c.onTick(
      {
        contractVersion: "1.0.0",
        timeMs,
        source: "simulator",
        groups: cfg.groups.map((g) => ({ groupId: g.id, queue: { car }, arrivals: { fromMs: timeMs - 1000, toMs: timeMs, counts: {} }, valid: true })),
      },
      { contractVersion: "1.0.0", cycleIndex: 0, cycleElapsedMs: elapsed, activePhaseId: cfg.order[0]!, stage: "green", stageElapsedMs: elapsed, completedGreensMs: {} },
    );
  assert.equal(tick(1000, 0).fromEngine, true);
  const kept = c.state;
  assert.equal(tick(2000, 1000, NaN).fromEngine, false);
  assert.equal(c.state, kept);
  c.state = { ...kept!, lastTimeMs: NaN };
  assert.equal(tick(3000, 2000).fromEngine, false);
  assert.equal(c.state, null);
  assert.equal(tick(4000, 3000).fromEngine, true);
  assert.deepEqual(c.stats().rejectionCodes, { OBSERVATION_INVALID: 1, STATE_INCOMPATIBLE: 1 });
});

test("simulasi: dropout persepsi memicu fallback, engine tidak crash, dan Safety tidak menolak", () => {
  const { metrics } = run("engine", 2, normal, { ...PERFECT_PERCEPTION, groupDropoutProb: 0.03 });
  assert.ok(metrics.control.fallbackPlans > 0, "diharapkan ada rencana fallback");
  assert.equal(metrics.control.engineRejections, 0);
  assert.equal(metrics.control.safetyRejections, 0);
});

test("simulasi: derau persepsi (miss dan salah kelas) tetap menghasilkan rencana valid", () => {
  const { metrics } = run("engine", 2, normal, {
    ...PERFECT_PERCEPTION,
    missProb: 0.15,
    classConfusion: [{ from: "heavy", to: "car", prob: 0.3 }],
  });
  assert.equal(metrics.control.engineRejections, 0);
  assert.equal(metrics.control.safetyRejections, 0);
  assert.ok(metrics.overall.vehicles > 100);
});

test("eksperimen: bentuk hasil, B0b sebagai acuan, dan laporan", () => {
  const specs = DEFAULT_SPECS.filter((s) => ["B0a", "B0b", "A2"].includes(s.id));
  const res = runExperiment({ scenarios: [normal], specs, seeds: [1, 2, 3], traffic: DEFAULT_TRAFFIC });
  assert.equal(res.cells.length, 3);
  assert.equal(res.cells.find((c) => c.controller === "B0b")!.versusB0b, null);
  assert.notEqual(res.cells.find((c) => c.controller === "A2")!.versusB0b, null);
  assert.equal(res.cells[0]!.meanWaitPerSeedS.length, 3);
  // pembagian sama rata harus jauh lebih buruk daripada Webster pada arus tidak merata
  const eq = res.cells.find((c) => c.controller === "B0a")!;
  const wb = res.cells.find((c) => c.controller === "B0b")!;
  assert.ok(eq.summaries.meanWaitS.mean > wb.summaries.meanWaitS.mean);
  const md = renderReport("Uji", ["intro"], res, [normal]);
  assert.ok(md.includes("| B0b Fixed, Webster |"));
  assert.ok(md.includes("normal"));
});

test("jadwal Webster: satu rencana per periode pada siklus yang sama, berganti menurut jam dan keterlambatannya", () => {
  const shift = SCENARIOS.find((s) => s.name === "shift")!;
  const setup = buildSetup(shift, { traffic: DEFAULT_TRAFFIC, schedulePeriodMs: 1_800_000 });
  const cfg = setup.engineConfig;
  const total = (g: number[]) => g.reduce((a, b) => a + b, 0);
  assert.equal(setup.scheduleGreensMs.length, 2);
  const [first, second] = [setup.scheduleGreensMs[0]!, setup.scheduleGreensMs[1]!];
  assert.equal(total(first), total(setup.websterGreensMs));
  assert.equal(total(second), total(setup.websterGreensMs));
  assert.ok(first[0]! > second[0]! && first[3]! < second[3]!, "utara dulu, lalu barat");

  const greensAt = (timeMs: number, lagMs: number) => {
    const c = new ScheduledController("B0d", cfg, setup.scheduleGreensMs, 1_800_000, lagMs);
    const obs = { contractVersion: "1.0.0", timeMs, source: "simulator" as const, groups: [] };
    const sig = { contractVersion: "1.0.0", cycleIndex: 0, cycleElapsedMs: 0, activePhaseId: "P1", stage: "green" as const, stageElapsedMs: 0, completedGreensMs: {} };
    return c.onTick(obs, sig).plan.phases.map((p) => p.greenMs);
  };
  assert.deepEqual(greensAt(1_799_999, 0), first);
  assert.deepEqual(greensAt(1_800_000, 0), second);
  assert.deepEqual(greensAt(0, 600_000), first);
  assert.deepEqual(greensAt(2_399_999, 600_000), first);
  assert.deepEqual(greensAt(9_000_000, 600_000), second);

  // Tanpa perubahan arus, jadwalnya sama dengan satu rencana.
  const normal = buildSetup(SCENARIOS.find((s) => s.name === "normal")!, { traffic: DEFAULT_TRAFFIC, schedulePeriodMs: 1_800_000 });
  assert.deepEqual(normal.scheduleGreensMs, [normal.websterGreensMs, normal.websterGreensMs]);
  assert.deepEqual(buildSetup(shift, { traffic: DEFAULT_TRAFFIC }).scheduleGreensMs, []);
});
