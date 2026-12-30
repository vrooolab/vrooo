// Masukan rusak dan pemulihan: engine tidak boleh mengeluarkan rencana yang tidak sah,
// dan satu masukan buruk tidak boleh mematikan mode adaptif untuk seterusnya.
import { test } from "node:test";
import assert from "node:assert/strict";
import { step } from "../src/step.ts";
import type { Config, ErrorCode, State, StepOk, StepRequest } from "../src/types.ts";
import { clone, exampleRequest, expectOk, makeObservation, makeSignal, planProblems, tick } from "./helpers.ts";

const baseCfg = (): Config => clone(exampleRequest().config);
const greensOf = (res: StepOk) => res.plan.phases.map((p) => p.greenMs);
const BASELINE = [25000, 25000, 25000, 25000];

function expectRejected(req: StepRequest, code: ErrorCode, path?: string) {
  const res = step(req);
  assert.equal(res.status, "rejected", `diharapkan ditolak dengan ${code}`);
  if (res.status !== "rejected") return;
  assert.equal(res.error.code, code, res.error.message);
  if (path !== undefined) assert.equal(res.error.path, path);
}

/** Contoh yang hangat: panggilan kedua, di tengah siklus, dengan State dari panggilan pertama. */
function warmRequest(tune: (cfg: Config) => void): StepRequest {
  const r = clone(exampleRequest());
  tune(r.config);
  r.state = clone(expectOk(step(r)).state);
  r.observation = makeObservation(r.config, 61000);
  r.signal = makeSignal(r.config, r.signal.cycleIndex, 1000);
  return r;
}

type Obj = { [key: string]: unknown };

/** Mengganti nilai pada jalur seperti "config.phases[0].yellowMs". */
function setAt(root: unknown, path: string, value: unknown) {
  const keys = path.split(/[.[\]]+/).filter((k) => k !== "");
  const last = keys.pop()!;
  let at = root as Obj;
  for (const k of keys) at = at[k] as Obj;
  assert.ok(last in at, `jalur tidak ada pada contoh: ${path}`);
  at[last] = value;
}

/** Jalur semua angka di dalam nilai JSON. */
function numberPaths(value: unknown, path: string): string[] {
  if (typeof value === "number") return [path];
  if (Array.isArray(value)) return value.flatMap((v, i) => numberPaths(v, `${path}[${i}]`));
  if (value !== null && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => numberPaths(v, `${path}.${k}`));
  return [];
}

// ---- angka rusak ----

test("setiap angka pada masukan: NaN, Infinity, negatif, dan string ditolak di jalurnya", () => {
  const sample = warmRequest((cfg) => {
    cfg.demand.rhoMax = 0.9;
    cfg.fairness.minGreenFraction = 0.5;
    cfg.phases[0]!.pedestrianGreenMinMs = 7000;
  });
  sample.observation.groups[0]!.queue = { car: 3 };
  sample.observation.groups[0]!.arrivals.counts = { car: 1 };
  sample.signal.completedGreensMs = { P1: 25000 };
  sample.state!.groups.N!.lambdaHatEkvPerS = 0.5;
  expectOk(step(sample));

  const codes: Array<[keyof StepRequest, ErrorCode]> = [
    ["config", "CONFIG_INVALID"],
    ["observation", "OBSERVATION_INVALID"],
    ["signal", "SIGNAL_INVALID"],
    ["state", "STATE_INCOMPATIBLE"],
  ];
  let checked = 0;
  for (const [part, code] of codes) {
    for (const path of numberPaths(sample[part], part)) {
      // hybrid belum dipakai engine. plannedAtMs hanya diteruskan ke Plan.
      if (path.startsWith("config.hybrid") || path === "state.lastPlan.plannedAtMs") continue;
      for (const value of [NaN, Infinity, -1, "9"]) {
        const r = clone(sample);
        setAt(r, path, value);
        expectRejected(r, code, path);
        checked++;
      }
    }
  }
  assert.ok(checked > 200, `hanya ${checked} kasus`);
});

test("hitungan dan durasi pecahan ditolak, bobot pecahan diterima", () => {
  for (const path of ["observation.groups[0].queue.car", "config.phases[0].yellowMs", "signal.cycleIndex"]) {
    const r = clone(exampleRequest());
    setAt(r, path, 1.5);
    assert.equal(step(r).status, "rejected", path);
  }
  const r = clone(exampleRequest());
  r.config.classes[0]!.weight = 0.25;
  expectOk(step(r));
});

test("kelas yang tidak disebut dihitung nol, sama dengan nilai 0 yang eksplisit", () => {
  const cfg = baseCfg();
  const zero = Object.fromEntries(cfg.classes.map((c) => [c.id, 0]));
  const implicit = tick(cfg, null, makeObservation(cfg, 60000, { N: { queue: { car: 9 } }, S: { queue: {} } }), makeSignal(cfg, 0, 0));
  const explicit = tick(cfg, null, makeObservation(cfg, 60000, { N: { queue: { ...zero, car: 9 } }, S: { queue: zero } }), makeSignal(cfg, 0, 0));
  assert.deepEqual(implicit, explicit);
});

// ---- config yang tidak aman ----

test("SR-05: minimum pejalan kaki di atas baseline ditolak, tepat di baseline diterima dan dipatuhi saat fallback", () => {
  const r = clone(exampleRequest());
  r.config.phases[2]!.pedestrianGreenMinMs = 25001;
  expectRejected(r, "CONFIG_INVALID", "config.phases[2].pedestrianGreenMinMs");

  r.config.phases[2]!.pedestrianGreenMinMs = 25000;
  assert.ok(greensOf(expectOk(step(r)))[2]! >= 25000);
  r.observation.groups[0]!.valid = false;
  const res = expectOk(step(r));
  assert.equal(res.plan.fallback, true);
  assert.deepEqual(planProblems(r.config, res.plan), []);
});

test("SR-05: kuning 0 ditolak, all-red 0 tetap diterima", () => {
  const change = (field: "yellowMs" | "allRedMs") => {
    const r = clone(exampleRequest());
    for (const p of r.config.phases) {
      r.config.cycleMs -= p[field];
      p[field] = 0;
    }
    return r;
  };
  expectRejected(change("yellowMs"), "CONFIG_INVALID", "config.phases[0].yellowMs");
  expectOk(step(change("allRedMs")));
});

test("config berganti di tengah siklus ditolak, dan diterima lagi di batas siklus", () => {
  const cfg = baseCfg();
  const first = tick(cfg, null, makeObservation(cfg, 60000, { N: { queue: { car: 20 } } }), makeSignal(cfg, 0, 0));
  const next = clone(cfg);
  next.cycleMs += 20000;
  next.phases[0]!.baseGreenMs += 20000;
  next.phases[0]!.greenMaxMs += 20000;
  const call = (config: Config, cycleIndex: number, elapsed: number): StepRequest => ({
    contractVersion: "1.0.0",
    config,
    state: first.state,
    observation: makeObservation(config, 61000, { N: { queue: { car: 20 } } }),
    signal: makeSignal(config, cycleIndex, elapsed),
  });
  expectRejected(call(next, 0, 1000), "STATE_INCOMPATIBLE", "state.lastGreensMs");
  const accepted = expectOk(step(call(next, 1, 0)));
  assert.deepEqual(planProblems(next, accepted.plan), []);
  // perubahan yang tidak membuat rencana berjalan melanggar batas tetap boleh
  const tuned = clone(cfg);
  tuned.arrival.tauMs = 60000;
  expectOk(step(call(tuned, 0, 1000)));
});

// ---- pemulihan ----

/** Menjalankan tick 1 Hz normal dan mengembalikan detik pertama saat rencana adaptif lagi. */
function secondsUntilAdaptive(cfg: Config, start: State, fromMs: number, cycleOf: (s: number) => [number, number], limit: number): number {
  let state = start;
  for (let s = 0; s < limit; s++) {
    const [cycle, elapsed] = cycleOf(s);
    const res = step({
      contractVersion: "1.0.0",
      config: cfg,
      state,
      observation: makeObservation(cfg, fromMs + s * 1000, { N: { queue: { car: 20 } }, S: { queue: { car: 3 } } }),
      signal: makeSignal(cfg, cycle, elapsed),
    });
    if (res.status !== "ok") continue; // pemanggil mempertahankan State lama
    assert.deepEqual(planProblems(cfg, res.plan), [], `detik ${s}`);
    state = res.state;
    if (!res.plan.fallback && greensOf(res)[0] !== 25000) return s;
  }
  return Infinity;
}

test("satu timeMs yang melompat jauh tidak mematikan mode adaptif", () => {
  const cfg = baseCfg();
  const first = tick(cfg, null, makeObservation(cfg, 60000, { N: { queue: { car: 20 } } }), makeSignal(cfg, 0, 0));
  const jumped = tick(cfg, first.state, makeObservation(cfg, 9e14), makeSignal(cfg, 1, 0));
  assert.equal(jumped.plan.fallback, true);
  const s = secondsUntilAdaptive(cfg, jumped.state, 61000, (k) => [1 + Math.floor((k + 1) / 120), ((k + 1) % 120) * 1000], 600);
  assert.equal(s, 119, "adaptif lagi pada awal siklus berikutnya");
});

test("jam mundur: rencana berjalan tetap, waktu lama dibuang, pulih setelah recoverMs", () => {
  const cfg = baseCfg();
  const seed = { N: { queue: { car: 20 }, arrivals: { car: 1 } } };
  let r = tick(cfg, null, makeObservation(cfg, 1_000_000, seed), makeSignal(cfg, 0, 0));
  const running = greensOf(r);
  r = tick(cfg, r.state, makeObservation(cfg, 1_001_000, { ...seed, S: { valid: false } }), makeSignal(cfg, 0, 1000));
  r = tick(cfg, r.state, makeObservation(cfg, 5000, seed), makeSignal(cfg, 0, 2000));
  assert.deepEqual(greensOf(r), running);
  assert.ok(r.diagnostics.notes!.some((n) => n.includes("Jam mundur")));
  assert.deepEqual(r.state.fallback, { active: true, sinceMs: 5000, recoveringSinceMs: null });
  assert.equal(r.state.lastTimeMs, 5000);
  for (const g of Object.values(r.state.groups)) {
    assert.equal(g.validSinceMs, 5000);
    assert.equal(g.invalidSinceMs, null);
    assert.deepEqual(g.queueSamples.map((x) => x.timeMs), [5000]);
    assert.equal(g.arrivalWindowStartMs, 4000);
  }
  for (let t = 6000; t <= 16000; t += 1000) {
    assert.equal(r.state.fallback.active, true, `t=${t}`);
    r = tick(cfg, r.state, makeObservation(cfg, t, seed), makeSignal(cfg, 0, t - 3000));
  }
  assert.equal(r.state.fallback.active, false);
});

test("pesan terlambat tetap ditolak: waktu mundur sampai staleAfterMs, cycleIndex mundur satu", () => {
  const cfg = baseCfg();
  const state = tick(cfg, null, makeObservation(cfg, 60000), makeSignal(cfg, 5, 0)).state;
  const call = (timeMs: number, cycleIndex: number): StepRequest => ({
    contractVersion: "1.0.0",
    config: cfg,
    state,
    observation: makeObservation(cfg, timeMs),
    signal: makeSignal(cfg, cycleIndex, 0),
  });
  expectRejected(call(60000, 5), "TIME_NOT_MONOTONIC", "observation.timeMs");
  expectRejected(call(60000 - cfg.dataQuality.staleAfterMs, 5), "TIME_NOT_MONOTONIC", "observation.timeMs");
  expectOk(step(call(60000 - cfg.dataQuality.staleAfterMs - 1, 5)));
  expectRejected(call(61000, 4), "SIGNAL_INVALID", "signal.cycleIndex");
  expectOk(step(call(61000, 3)));
});

test("controller mulai ulang: baseline di tengah siklus, lalu adaptif lagi", () => {
  const cfg = baseCfg();
  const before = tick(cfg, null, makeObservation(cfg, 60000, { N: { queue: { car: 20 } } }), makeSignal(cfg, 500, 0));
  const r = tick(cfg, before.state, makeObservation(cfg, 61000, { N: { queue: { car: 20 } } }), makeSignal(cfg, 0, 30000));
  assert.deepEqual(greensOf(r), BASELINE);
  assert.equal(r.state.cycleIndex, 0);
  assert.ok(r.diagnostics.notes!.some((n) => n.includes("mulai ulang")));
  const s = secondsUntilAdaptive(cfg, r.state, 62000, (k) => [Math.floor((k + 31) / 120), ((k + 31) % 120) * 1000], 600);
  assert.equal(s, 89, "adaptif pada awal siklus 1");
});
