import { test } from "node:test";
import assert from "node:assert/strict";
import { hashSeed, makeRng, pickIndex, exponential, lognormalMean1 } from "../src/rng.ts";
import { generateVehicles, meanEkvPerVehicle, trueWeights } from "../src/demand.ts";
import { advanceGroup, makeGroupSim } from "../src/traffic.ts";
import { DEFAULT_TRAFFIC, SCENARIOS } from "../src/scenarios.ts";
import { equalGreens, websterPlan } from "../src/webster.ts";
import { ci95, mean, sd } from "../src/stats.ts";
import type { Scenario, Vehicle } from "../src/types.ts";

// ---- rng ----
test("rng: deterministik, di [0,1), dan seed berbeda memberi urutan berbeda", () => {
  const a = makeRng(42);
  const b = makeRng(42);
  const c = makeRng(43);
  const xs = Array.from({ length: 1000 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 1000 }, () => b()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  assert.notDeepEqual(xs.slice(0, 5), Array.from({ length: 5 }, () => c()));
});

test("rng: exponential dan pickIndex mendekati harapan", () => {
  const r = makeRng(7);
  const n = 20000;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += exponential(r, 0.5);
  assert.ok(Math.abs(sum / n - 2) < 0.1, `rata-rata ${sum / n}`);
  const counts = [0, 0, 0];
  for (let i = 0; i < n; i++) counts[pickIndex(r, [1, 2, 7])]!++;
  assert.ok(Math.abs(counts[2]! / n - 0.7) < 0.02);
  assert.notEqual(hashSeed(1, 2), hashSeed(2, 1));
});

test("rng: lognormalMean1 bermean 1 dan dipotong di floor", () => {
  const r = makeRng(9);
  const n = 20000;
  let sum = 0;
  let min = Infinity;
  for (let i = 0; i < n; i++) {
    const v = lognormalMean1(r, 0.25, 0.4);
    sum += v;
    min = Math.min(min, v);
  }
  assert.ok(Math.abs(sum / n - 1) < 0.02);
  assert.ok(min >= 0.4);
});

// ---- demand ----
const flat = (ekvPerHour: number): Scenario => ({
  name: "flat",
  description: "",
  durationMs: 3_600_000,
  warmupMs: 0,
  groups: ["N", "S"],
  rateEkvPerHour: () => ekvPerHour,
  meanEkvPerHour: { N: ekvPerHour, S: ekvPerHour },
});

test("bobot ekv sebenarnya: motor 0,3 dan berat 1,3", () => {
  const w = trueWeights(DEFAULT_TRAFFIC);
  assert.equal(w.motorcycle, 0.3);
  assert.equal(w.car, 1);
  assert.equal(w.heavy, 1.3);
  assert.ok(Math.abs(meanEkvPerVehicle(DEFAULT_TRAFFIC) - 0.601) < 1e-9);
});

test("demand: deterministik per seed, terurut, dan jumlah sesuai laju", () => {
  const a = generateVehicles(flat(600), DEFAULT_TRAFFIC, 1);
  const b = generateVehicles(flat(600), DEFAULT_TRAFFIC, 1);
  const c = generateVehicles(flat(600), DEFAULT_TRAFFIC, 2);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a[0]!.slice(0, 3), c[0]!.slice(0, 3));
  for (const list of a) {
    for (let i = 1; i < list.length; i++) assert.ok(list[i]!.arrivalMs >= list[i - 1]!.arrivalMs);
    const expected = 600 / 0.601;
    assert.ok(Math.abs(list.length - expected) < 4 * Math.sqrt(expected), `${list.length} vs ${expected}`);
    assert.ok(list.every((v) => v.reachMs === v.arrivalMs + DEFAULT_TRAFFIC.travelMs));
    assert.ok(list.every((v) => v.headwayMs > 0));
  }
  const motor = a[0]!.filter((v) => v.classId === "motorcycle").length / a[0]!.length;
  assert.ok(Math.abs(motor - 0.6) < 0.08);
});

test("demand: laju nol tidak membangkitkan kendaraan", () => {
  const out = generateVehicles(flat(0), DEFAULT_TRAFFIC, 1);
  assert.deepEqual(out.map((l) => l.length), [0, 0]);
});

test("demand: laju yang berubah menurut waktu dihormati (thinning)", () => {
  const s: Scenario = { ...flat(0), rateEkvPerHour: (_g, t) => (t < 1_800_000 ? 1200 : 0), meanEkvPerHour: { N: 600, S: 600 } };
  const list = generateVehicles(s, DEFAULT_TRAFFIC, 3)[0]!;
  assert.ok(list.length > 0);
  assert.ok(list.every((v) => v.arrivalMs < 1_800_000));
});

// ---- model antrean ----
function car(id: number, reachMs: number, headwayMs = 2000): Vehicle {
  return { id, groupId: "N", classId: "car", arrivalMs: reachMs - 8000, reachMs, headwayMs, departMs: -1 };
}

test("traffic: pelepasan mengikuti start-up lost time dan headway", () => {
  const vs = Array.from({ length: 10 }, (_, i) => car(i, 1000 + i * 100));
  const g = makeGroupSim("N", vs);
  const departed: Vehicle[] = [];
  // merah sampai 10000; jendela 10000 sampai 40000; start-up lost 2000
  for (let t = 0; t <= 40000; t += 100) {
    const w = t - 1 >= 10000 && t - 1 < 40000 ? { startMs: 10000, endMs: 40000 } : null;
    advanceGroup(g, t, w, 2000, (v) => departed.push(v));
  }
  assert.equal(departed.length, 10);
  assert.deepEqual(departed.map((v) => v.departMs), [14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000]);
  assert.equal(departed[0]!.departMs - departed[0]!.reachMs, 14000 - 1000);
});

test("traffic: kendaraan yang tiba saat hijau dan antrean kosong lewat tanpa menunggu", () => {
  const vs = [car(0, 50000), car(1, 50100)];
  const g = makeGroupSim("N", vs);
  const departed: Vehicle[] = [];
  for (let t = 0; t <= 60000; t += 100) {
    const w = t - 1 >= 40000 && t - 1 < 70000 ? { startMs: 40000, endMs: 70000 } : null;
    advanceGroup(g, t, w, 2000, (v) => departed.push(v));
  }
  assert.equal(departed[0]!.departMs, 50000);
  assert.equal(departed[0]!.departMs - departed[0]!.reachMs, 0);
  // yang kedua tetap dibatasi headway kendaraan di depannya
  assert.equal(departed[1]!.departMs, 52000);
});

test("traffic: jendela yang menutup menahan sisa antrean", () => {
  const vs = Array.from({ length: 10 }, (_, i) => car(i, 1000));
  const g = makeGroupSim("N", vs);
  const departed: Vehicle[] = [];
  for (let t = 0; t <= 30000; t += 100) {
    const w = t - 1 >= 10000 && t - 1 < 20000 ? { startMs: 10000, endMs: 20000 } : null;
    advanceGroup(g, t, w, 2000, (v) => departed.push(v));
  }
  assert.equal(departed.length, 4); // 14000, 16000, 18000, 20000
  assert.equal(g.queue.length, 6);
});

test("traffic: tidak ada pelepasan tanpa jendela", () => {
  const g = makeGroupSim("N", [car(0, 1000)]);
  let n = 0;
  for (let t = 0; t <= 20000; t += 100) advanceGroup(g, t, null, 2000, () => n++);
  assert.equal(n, 0);
  assert.equal(g.queue.length, 1);
});

// ---- Webster ----
test("webster: contoh ODV bagian 15 (l = 4 s, Y = 0,778, C sekitar 130 s)", () => {
  const phases = [600, 450, 200, 150].map((q) => ({ criticalEkvPerHour: q, saturationEkvPerHour: 1800, yellowMs: 3000, allRedMs: 2000 }));
  const r = websterPlan(phases, { startLostMs: 2000, extensionMs: 3000, quantumMs: 1000, minGreenMs: 8000, minCycleMs: 40000, maxCycleMs: 180000 });
  assert.ok(Math.abs(r.flowRatioSum - 0.7778) < 1e-3);
  assert.equal(r.lostMs, 16000);
  assert.equal(r.cycleMs, 131000); // 130,5 s dibulatkan ke kuantum
  assert.equal(r.greensMs.reduce((a, b) => a + b, 0), 131000 - 20000);
  // hijau efektif sekitar 49, 37, 16, 12 s; hijau tampilan = efektif + L_start - e = efektif - 1 s
  const expected = [48.3, 36.0, 15.4, 11.3];
  r.greensMs.forEach((g, i) => assert.ok(Math.abs(g / 1000 - expected[i]!) <= 1, `fase ${i + 1}: ${g}`));
  assert.equal(r.capped, false);
});

test("webster: jenuh (Y >= 0,95) membatasi siklus dan tetap menghasilkan rencana yang pas", () => {
  const phases = [900, 700, 600, 500].map((q) => ({ criticalEkvPerHour: q, saturationEkvPerHour: 1800, yellowMs: 3000, allRedMs: 2000 }));
  const r = websterPlan(phases, { startLostMs: 2000, extensionMs: 2000, quantumMs: 1000, minGreenMs: 8000, minCycleMs: 40000, maxCycleMs: 180000 });
  assert.equal(r.capped, true);
  assert.equal(r.cycleMs, 180000);
  assert.equal(r.greensMs.reduce((a, b) => a + b, 0), 180000 - 20000);
  assert.ok(r.greensMs.every((g) => g >= 8000));
});

test("webster: hijau minimum dihormati dan arus nol tidak merusak", () => {
  const phases = [800, 5, 5, 5].map((q) => ({ criticalEkvPerHour: q, saturationEkvPerHour: 1800, yellowMs: 3000, allRedMs: 2000 }));
  const r = websterPlan(phases, { startLostMs: 2000, extensionMs: 2000, quantumMs: 1000, minGreenMs: 8000, minCycleMs: 40000, maxCycleMs: 180000 });
  assert.ok(r.greensMs.every((g) => g >= 8000));
  assert.equal(r.greensMs.reduce((a, b) => a + b, 0), r.cycleMs - 20000);
  const zero = websterPlan(phases.map((p) => ({ ...p, criticalEkvPerHour: 0 })), { startLostMs: 2000, extensionMs: 2000, quantumMs: 1000, minGreenMs: 8000, minCycleMs: 40000, maxCycleMs: 180000 });
  assert.equal(zero.greensMs.reduce((a, b) => a + b, 0), zero.cycleMs - 20000);
});

test("equalGreens: jumlah pas dan selisih paling banyak satu kuantum", () => {
  const g = equalGreens(4, 137000, { minGreenMs: 8000, quantumMs: 1000 });
  assert.equal(g.reduce((a, b) => a + b, 0), 137000);
  assert.ok(Math.max(...g) - Math.min(...g) <= 1000);
});

// ---- skenario dan statistik ----
test("skenario: rata-rata meanEkvPerHour sesuai laju dan nilai wajar", () => {
  assert.equal(SCENARIOS.length, 6);
  for (const s of SCENARIOS) {
    for (const g of s.groups) {
      let sum = 0;
      for (let t = 0; t < s.durationMs; t += 1000) sum += s.rateEkvPerHour(g, t);
      assert.ok(Math.abs(sum / (s.durationMs / 1000) - s.meanEkvPerHour[g]!) < 1e-6);
      assert.ok(s.meanEkvPerHour[g]! > 0);
    }
    const Y = Object.values(s.meanEkvPerHour).reduce((a, b) => a + b, 0) / 1800;
    assert.ok(Y < 1, `${s.name}: Y = ${Y}`);
  }
});

test("stats: mean, sd, ci95", () => {
  assert.equal(mean([1, 2, 3]), 2);
  assert.equal(sd([2, 4, 4, 4, 5, 5, 7, 9]), Math.sqrt(32 / 7));
  assert.equal(ci95([5]), 0);
  // n = 3: t(2) = 4,303
  assert.ok(Math.abs(ci95([1, 2, 3]) - (4.303 * 1) / Math.sqrt(3)) < 1e-9);
});
