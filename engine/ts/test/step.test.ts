import { test } from "node:test";
import assert from "node:assert/strict";
import { step } from "../src/step.ts";
import type { Config, State, StepOk } from "../src/types.ts";
import { clone, deepFreeze, exampleRequest, expectOk, makeObservation, makeSignal, planProblems, tick } from "./helpers.ts";

const baseCfg = (): Config => clone(exampleRequest().config);
const greensOf = (res: StepOk) => res.plan.phases.map((p) => p.greenMs);

test("cold start (contoh): hijau 45/32/13/10 dan merah per grup", () => {
  const res = expectOk(step(exampleRequest()));
  assert.deepEqual(greensOf(res), [45000, 32000, 13000, 10000]);
  assert.deepEqual(res.plan.groupRedMs, { N: 72000, S: 85000, E: 104000, W: 107000 });
  assert.equal(res.plan.reason, "cycleStart");
  assert.equal(res.plan.mode, "normal");
  assert.equal(res.plan.fallback, false);
  assert.deepEqual(planProblems(exampleRequest().config, res.plan), []);
});

test("murni: masukan beku tidak diubah, dan hasil sama pada panggilan berulang", () => {
  const req = deepFreeze(clone(exampleRequest()));
  const a = step(req);
  const b = step(req);
  assert.equal(a.status, "ok");
  assert.deepEqual(a, b);
});

test("lambda-hat: jendela pertama memberi laju mentah, jendela berikutnya memakai EMA", () => {
  const cfg = baseCfg();
  let state: State | null = null;
  const arrivals = (k: number) => (k < 10 ? { car: 1 } : { car: 2 });
  for (let k = 0; k < 20; k++) {
    const t = 60000 + 1000 * k;
    const res = tick(cfg, state, makeObservation(cfg, t, { N: { queue: { car: 5 }, arrivals: arrivals(k) } }), makeSignal(cfg, 0, 1000 * k));
    state = res.state;
    const lam = state.groups.N!.lambdaHatEkvPerS;
    if (k < 9) assert.equal(lam, null, `k=${k}`);
    if (k === 9) {
      assert.equal(lam, 1);
      assert.equal(state.groups.N!.arrivalWindowStartMs, 69000);
      assert.equal(state.groups.N!.arrivalWindowEkv, 0);
    }
    if (k === 19) {
      const alpha = 1 - Math.exp(-10000 / 30000);
      assert.equal(lam, Math.round((alpha * 2 + (1 - alpha) * 1) * 1e6) / 1e6);
    }
  }
});

test("median antrean: lonjakan sesaat tidak menggeser N_i", () => {
  const cfg = baseCfg();
  cfg.dataQuality.maxQueueJumpEkv = 1000;
  let state: State | null = null;
  let last: StepOk | null = null;
  for (const [k, cars] of [10, 50, 10].entries()) {
    last = tick(cfg, state, makeObservation(cfg, 60000 + 1000 * k, { N: { queue: { car: cars } } }), makeSignal(cfg, 0, 1000 * k));
    state = last.state;
  }
  assert.equal(last!.diagnostics.groups.find((g) => g.groupId === "N")!.queueEkv, 10);
});

test("sampel antrean dipangkas ke jendela median", () => {
  const cfg = baseCfg();
  cfg.dataQuality.maxQueueJumpEkv = 1000;
  let state: State | null = null;
  for (let k = 0; k < 10; k++) {
    state = tick(cfg, state, makeObservation(cfg, 60000 + 1000 * k, { N: { queue: { car: k } } }), makeSignal(cfg, 0, 1000 * k)).state;
  }
  // jendela 3000 ms: sampel pada t >= 69000 - 3000 = 66000
  assert.deepEqual(
    state!.groups.N!.queueSamples.map((s) => s.timeMs),
    [66000, 67000, 68000, 69000],
  );
});

test("tick di tengah siklus mengembalikan rencana yang sama walau observasi berubah", () => {
  const cfg = baseCfg();
  cfg.dataQuality.maxQueueJumpEkv = 1000;
  const first = tick(cfg, null, makeObservation(cfg, 60000, { N: { queue: { car: 20 } }, S: { queue: { car: 3 } } }), makeSignal(cfg, 0, 0));
  const second = tick(cfg, first.state, makeObservation(cfg, 61000, { N: { queue: { car: 2 } }, S: { queue: { car: 40 } } }), makeSignal(cfg, 0, 1000));
  assert.deepEqual(second.plan, first.plan);
  assert.deepEqual(second.diagnostics.phases, []);
});

test("cold start di tengah siklus: rencana baseline sampai siklus berikutnya", () => {
  const cfg = baseCfg();
  const res = tick(cfg, null, makeObservation(cfg, 60000, { N: { queue: { car: 30 } } }), makeSignal(cfg, 3, 30000));
  assert.deepEqual(greensOf(res), [25000, 25000, 25000, 25000]);
  assert.equal(res.plan.fallback, false);
  assert.equal(res.plan.reason, "cycleStart");
  assert.equal(res.plan.cycleIndex, 3);
  // siklus berikutnya sudah adaptif
  const next = tick(cfg, res.state, makeObservation(cfg, 61000, { N: { queue: { car: 30 } } }), makeSignal(cfg, 4, 0));
  assert.notDeepEqual(greensOf(next), [25000, 25000, 25000, 25000]);
});

test("fallback: grup tidak valid memaksa baseline, pulih setelah recoverMs data valid", () => {
  const cfg = baseCfg();
  let r = tick(cfg, null, makeObservation(cfg, 60000, { N: { queue: { car: 10 } } }), makeSignal(cfg, 0, 0));
  assert.equal(r.plan.fallback, false);

  r = tick(cfg, r.state, makeObservation(cfg, 61000, { N: { queue: { car: 10 } }, S: { valid: false } }), makeSignal(cfg, 0, 1000));
  assert.equal(r.state.fallback.active, true);
  assert.equal(r.state.fallback.sinceMs, 61000);
  assert.equal(r.plan.fallback, false, "rencana yang sedang berjalan tidak berubah di tengah siklus");

  // siklus 1 dimulai saat data sudah valid lagi tetapi masih dalam masa pemulihan
  r = tick(cfg, r.state, makeObservation(cfg, 62000, { N: { queue: { car: 10 } } }), makeSignal(cfg, 1, 0));
  assert.equal(r.state.fallback.active, true);
  assert.equal(r.state.fallback.recoveringSinceMs, 62000);
  assert.equal(r.plan.fallback, true);
  assert.equal(r.plan.reason, "fallback");
  assert.deepEqual(greensOf(r), [25000, 25000, 25000, 25000]);
  assert.equal(r.plan.mode, "normal");

  for (let t = 63000; t <= 71000; t += 1000) {
    r = tick(cfg, r.state, makeObservation(cfg, t, { N: { queue: { car: 10 } } }), makeSignal(cfg, 1, t - 62000));
    assert.equal(r.state.fallback.active, true, `t=${t}`);
  }
  // 72000 - 62000 = 10000 = recoverMs: keluar dari fallback, dan siklus 2 adaptif
  r = tick(cfg, r.state, makeObservation(cfg, 72000, { N: { queue: { car: 10 } } }), makeSignal(cfg, 2, 0));
  assert.equal(r.state.fallback.active, false);
  assert.equal(r.plan.fallback, false);
  assert.equal(r.plan.reason, "cycleStart");
});

test("celah data lebih dari staleAfterMs memicu fallback dan mengosongkan sampel", () => {
  const cfg = baseCfg();
  let r = tick(cfg, null, makeObservation(cfg, 60000, { N: { queue: { car: 10 } } }), makeSignal(cfg, 0, 0));
  r = tick(cfg, r.state, makeObservation(cfg, 65000, { N: { queue: { car: 10 } } }), makeSignal(cfg, 1, 0));
  assert.equal(r.state.fallback.active, true);
  assert.equal(r.plan.fallback, true);
  assert.ok(r.diagnostics.notes!.some((n) => n.includes("Celah data")));
  assert.deepEqual(
    r.state.groups.N!.queueSamples.map((s) => s.timeMs),
    [65000],
  );
});

test("lonjakan antrean tidak masuk akal (QC-03) menandai grup tidak valid", () => {
  const cfg = baseCfg();
  let r = tick(cfg, null, makeObservation(cfg, 60000, { N: { queue: { car: 5 } } }), makeSignal(cfg, 0, 0));
  r = tick(cfg, r.state, makeObservation(cfg, 61000, { N: { queue: { car: 5 + 16 } } }), makeSignal(cfg, 0, 1000));
  assert.equal(r.state.fallback.active, true);
  assert.equal(r.state.groups.N!.validSinceMs, null);
  assert.equal(r.state.groups.N!.invalidSinceMs, 61000);
  assert.ok(r.diagnostics.notes!.some((n) => n.includes("tidak valid")));
});

test("mode kepadatan: histeresis antar siklus dan batas kepadatan dipakai", () => {
  const cfg = baseCfg();
  cfg.dataQuality.staleAfterMs = 1_000_000;
  cfg.dataQuality.maxQueueJumpEkv = 1000;
  cfg.queue.medianWindowMs = 1000;
  const obsAt = (t: number, n: number[]) =>
    makeObservation(cfg, t, { N: { queue: { car: n[0]! } }, S: { queue: { car: n[1]! } }, E: { queue: { car: n[2]! } }, W: { queue: { car: n[3]! } } });

  let r = tick(cfg, null, obsAt(60000, [10, 8, 6, 4]), makeSignal(cfg, 0, 0)); // 28
  assert.equal(r.plan.mode, "normal");

  r = tick(cfg, r.state, obsAt(70000, [20, 15, 6, 4]), makeSignal(cfg, 1, 0)); // 45 >= 40
  assert.equal(r.plan.mode, "highDensity");
  assert.deepEqual(planProblems(cfg, r.plan), []);
  assert.ok(r.plan.phases.every((p) => p.greenMs >= 15000 && p.greenMs <= 50000));

  r = tick(cfg, r.state, obsAt(80000, [12, 10, 5, 3]), makeSignal(cfg, 2, 0)); // 30, di antara 25 dan 40
  assert.equal(r.plan.mode, "highDensity");

  r = tick(cfg, r.state, obsAt(90000, [8, 6, 4, 2]), makeSignal(cfg, 3, 0)); // 20 <= 25
  assert.equal(r.plan.mode, "normal");
  assert.deepEqual(planProblems(cfg, r.plan), []);
});

test("aturan alokasi excessOverMinimum dapat dipilih lewat Config", () => {
  const req = clone(exampleRequest());
  req.config.demand.allocationRule = "excessOverMinimum";
  assert.deepEqual(greensOf(expectOk(step(req))), [45000, 35000, 10000, 10000]);
});

test("kelompok kosong semua: bentuk baseline dan catatan di diagnostics", () => {
  const cfg = baseCfg();
  const r = tick(cfg, null, makeObservation(cfg, 60000), makeSignal(cfg, 0, 0));
  assert.deepEqual(greensOf(r), [25000, 25000, 25000, 25000]);
  assert.ok(r.diagnostics.notes!.some((n) => n.includes("bentuk baseline")));
});

// ---- simulasi acak: invarian rencana dan serialisasi state ----

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

for (const [model, rule] of [
  ["queueOnly", "proportionalToNeed"],
  ["queueArrivalV1", "proportionalToNeed"],
  ["queueArrivalV2", "proportionalToNeed"],
  ["queueArrivalV1", "excessOverMinimum"],
] as const) {
  test(`simulasi acak ${model}/${rule}: invarian PL dan round-trip state JSON`, () => {
    const cfg = baseCfg();
    cfg.demand.model = model;
    cfg.demand.allocationRule = rule;
    if (model === "queueArrivalV2") cfg.demand.rhoMax = 0.9;
    const rand = mulberry32(model.length * 1000 + rule.length);

    let state: State | null = null;
    let t = 60000;
    const queue: { [g: string]: number } = { N: 12, S: 9, E: 4, W: 3 };
    let plans = 0;
    for (let k = 0; k < 1200; k++) {
      t += rand() < 0.005 ? 5000 : 1000;
      const per: { [g: string]: { queue: { motorcycle: number; car: number; heavy: number }; arrivals: { car: number; motorcycle: number }; valid: boolean } } = {};
      for (const g of cfg.groups) {
        queue[g.id] = Math.max(0, Math.min(60, queue[g.id]! + Math.round((rand() - 0.5) * 4)));
        per[g.id] = {
          queue: { motorcycle: Math.floor(queue[g.id]! * 0.5), car: Math.floor(queue[g.id]! * 0.4), heavy: Math.floor(queue[g.id]! * 0.1) },
          arrivals: { car: Math.floor(rand() * 3), motorcycle: Math.floor(rand() * 4) },
          valid: rand() > 0.02,
        };
      }
      const res = tick(cfg, state, makeObservation(cfg, t, per), makeSignal(cfg, Math.floor(k / 120), (k % 120) * 1000));
      assert.deepEqual(planProblems(cfg, res.plan), [], `k=${k}`);
      if (res.diagnostics.phases.length > 0) plans++;
      const roundTrip = JSON.parse(JSON.stringify(res.state)) as State;
      assert.deepEqual(roundTrip, res.state, `k=${k}: state tidak stabil terhadap JSON`);
      state = roundTrip;
    }
    assert.ok(plans >= 9, `hanya ${plans} perencanaan`);
  });
}
