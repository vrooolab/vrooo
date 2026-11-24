import { test } from "node:test";
import assert from "node:assert/strict";
import { allocateExcess, allocateGreens, roundLargestRemainder, solveProportional } from "../src/allocate.ts";
import { ceilTo, median, round6 } from "../src/num.ts";

const LO = [10000, 10000, 10000, 10000];
const HI = [45000, 45000, 45000, 45000];
const REQ = [33000, 19400, 7800, 5200];
const BASE = [25000, 25000, 25000, 25000];
const TOTAL = 100000;

function near(actual: number, expected: number, tol: number, label: string) {
  assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} bukan ${expected} (toleransi ${tol})`);
}

test("solveProportional: contoh ODV 6.3", () => {
  const sol = solveProportional(LO, HI, REQ, TOTAL)!;
  near(sol.s, 1.654412, 1e-5, "s");
  near(sol.g[0]!, 45000, 1e-6, "g1");
  near(sol.g[1]!, 32095.6, 0.1, "g2");
  near(sol.g[2]!, 12904.4, 0.1, "g3");
  near(sol.g[3]!, 10000, 1e-6, "g4");
  near(sol.g.reduce((a, b) => a + b, 0), TOTAL, 1e-6, "jumlah");
});

test("allocateGreens proportionalToNeed: contoh dibulatkan 45/32/13/10", () => {
  const a = allocateGreens("proportionalToNeed", LO, HI, REQ, BASE, TOTAL, 1000)!;
  assert.deepEqual(a.greens, [45000, 32000, 13000, 10000]);
  assert.equal(a.baselineShape, false);
});

test("allocateGreens excessOverMinimum: aturan lama memberi 45/35/10/10", () => {
  const a = allocateGreens("excessOverMinimum", LO, HI, REQ, BASE, TOTAL, 1000)!;
  assert.deepEqual(a.greens, [45000, 35000, 10000, 10000]);
});

test("tanpa informasi pembeda: memakai bentuk baseline", () => {
  const a = allocateGreens("proportionalToNeed", LO, HI, [3000, 2000, 1000, 0], BASE, TOTAL, 1000)!;
  assert.deepEqual(a.greens, BASE);
  assert.equal(a.baselineShape, true);
});

test("bentuk baseline dinormalisasi bila baseline tidak pas dengan batas", () => {
  const lo = [30000, 10000, 10000, 10000];
  const a = allocateGreens("proportionalToNeed", lo, HI, [0, 0, 0, 0], BASE, TOTAL, 1000)!;
  assert.equal(a.greens.reduce((x, y) => x + y, 0), TOTAL);
  assert.ok(a.greens[0]! >= 30000);
});

test("anggaran di luar jangkauan batas: null", () => {
  assert.equal(allocateGreens("proportionalToNeed", LO, HI, REQ, BASE, 30000, 1000), null);
  assert.equal(allocateGreens("proportionalToNeed", LO, HI, REQ, BASE, 200000, 1000), null);
});

test("sisa yang tidak tertampung dibagi rata ke fase tanpa kebutuhan", () => {
  const sol = solveProportional(LO, HI, [12000, 0, 0, 0], TOTAL)!;
  near(sol.g[0]!, 45000, 1e-6, "g1");
  for (const i of [1, 2, 3]) near(sol.g[i]!, 18333.333, 0.01, `g${i + 1}`);
});

test("roundLargestRemainder: seri diputus berdasarkan indeks", () => {
  const out = roundLargestRemainder([1500, 1500], [0, 0], [5000, 5000], 3000, 1000);
  assert.deepEqual(out, [2000, 1000]);
});

test("allocateExcess mengembalikan null bila tidak ada kelebihan", () => {
  assert.equal(allocateExcess(LO, HI, [1, 2, 3, 4], TOTAL), null);
});

// PRNG deterministik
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

function randomCase(rand: () => number) {
  const n = 2 + Math.floor(rand() * 5);
  const q = 1000;
  const lo: number[] = [];
  const hi: number[] = [];
  const req: number[] = [];
  const base: number[] = [];
  for (let i = 0; i < n; i++) {
    const l = (5 + Math.floor(rand() * 10)) * q;
    const h = l + (5 + Math.floor(rand() * 40)) * q;
    lo.push(l);
    hi.push(h);
    req.push(rand() < 0.15 ? 0 : rand() * 90000);
    base.push(l + Math.floor(rand() * ((h - l) / q + 1)) * q);
  }
  const sumLo = lo.reduce((a, b) => a + b, 0);
  const sumHi = hi.reduce((a, b) => a + b, 0);
  const total = sumLo + Math.floor(rand() * ((sumHi - sumLo) / q + 1)) * q;
  return { n, q, lo, hi, req, base, total };
}

test("properti acak: jumlah, batas, kuantum (kedua aturan)", () => {
  const rand = mulberry32(12345);
  for (let trial = 0; trial < 600; trial++) {
    const c = randomCase(rand);
    for (const rule of ["proportionalToNeed", "excessOverMinimum"] as const) {
      const a = allocateGreens(rule, c.lo, c.hi, c.req, c.base, c.total, c.q);
      assert.ok(a !== null, `trial ${trial}: tidak ada alokasi`);
      const sum = a.greens.reduce((x, y) => x + y, 0);
      assert.equal(sum, c.total, `trial ${trial} ${rule}: jumlah ${sum} != ${c.total}`);
      a.greens.forEach((g, i) => {
        assert.ok(g >= c.lo[i]! && g <= c.hi[i]!, `trial ${trial} ${rule}: g[${i}]=${g} di luar [${c.lo[i]}, ${c.hi[i]}]`);
        assert.equal(g % c.q, 0, `trial ${trial} ${rule}: bukan kelipatan kuantum`);
      });
    }
  }
});

test("properti acak: monoton terhadap kebutuhan (kontinu)", () => {
  const rand = mulberry32(777);
  for (let trial = 0; trial < 400; trial++) {
    const c = randomCase(rand);
    const req = c.req.map((r) => Math.max(r, 1000));
    const a = solveProportional(c.lo, c.hi, req, c.total)!;
    const i = Math.floor(rand() * c.n);
    const bumped = req.slice();
    bumped[i] = bumped[i]! * (1 + rand());
    const b = solveProportional(c.lo, c.hi, bumped, c.total)!;
    assert.ok(b.g[i]! >= a.g[i]! - 1e-6, `trial ${trial}: g[${i}] turun`);
    for (let j = 0; j < c.n; j++) {
      if (j !== i) assert.ok(b.g[j]! <= a.g[j]! + 1e-6, `trial ${trial}: g[${j}] naik saat kebutuhan ${i} naik`);
    }
  }
});

test("properti acak: invarian skala kebutuhan (kontinu)", () => {
  const rand = mulberry32(2024);
  for (let trial = 0; trial < 400; trial++) {
    const c = randomCase(rand);
    const req = c.req.map((r) => Math.max(r, 1000));
    const a = solveProportional(c.lo, c.hi, req, c.total)!;
    const b = solveProportional(c.lo, c.hi, req.map((r) => r * 3), c.total)!;
    a.g.forEach((g, i) => assert.ok(Math.abs(g - b.g[i]!) < 1e-5, `trial ${trial}: g[${i}] berubah karena skala`));
  }
});

test("num: median, ceilTo, round6", () => {
  assert.equal(median([]), 0);
  assert.equal(median([5]), 5);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(ceilTo(1500, 1000), 2000);
  assert.equal(ceilTo(2000, 1000), 2000);
  assert.equal(Object.is(ceilTo(0, 1000), 0), true);
  assert.equal(Object.is(ceilTo(-0.5, 1000), 0), true);
  assert.equal(ceilTo(-21000, 1000), -21000);
  assert.equal(round6(15.499999999999998), 15.5);
});
