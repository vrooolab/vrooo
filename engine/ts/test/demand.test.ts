import { test } from "node:test";
import assert from "node:assert/strict";
import { emaAlpha, requiredGreenMs, selectMode, toEkv } from "../src/demand.ts";
import { clone, exampleRequest } from "./helpers.ts";

const cfg = exampleRequest().config;

test("toEkv: motor 0,3 + mobil 1 + berat 1,3 (contoh antrean utara = 15,5)", () => {
  assert.equal(toEkv(cfg, { motorcycle: 12, car: 8, heavy: 3 }), 15.5);
  assert.equal(toEkv(cfg, {}), 0);
});

test("toEkv: urutan kunci masukan tidak memengaruhi hasil", () => {
  assert.equal(toEkv(cfg, { heavy: 3, motorcycle: 12, car: 8 }), toEkv(cfg, { motorcycle: 12, car: 8, heavy: 3 }));
});

test("requiredGreenMs: queueOnly mengabaikan lambda", () => {
  const c = clone(cfg);
  c.demand.model = "queueOnly";
  const g = requiredGreenMs(c, { queueEkv: [10], lambdaHat: [0.2], toGreenMs: 30000, upperMs: 45000 });
  assert.equal(g, 2000 + 2000 * 10);
});

test("requiredGreenMs: V1 menambah lambda * T_p", () => {
  const c = clone(cfg);
  c.demand.model = "queueArrivalV1";
  const g = requiredGreenMs(c, { queueEkv: [10], lambdaHat: [0.2], toGreenMs: 30000, upperMs: 45000 });
  assert.equal(g, 2000 + 2000 * (10 + 0.2 * 30));
});

test("requiredGreenMs: V1 memakai kelompok kritis (maks) dalam fase", () => {
  const g = requiredGreenMs(cfg, { queueEkv: [4, 9], lambdaHat: [0, 0], toGreenMs: 0, upperMs: 45000 });
  assert.equal(g, 2000 + 2000 * 9);
});

test("requiredGreenMs: V2 membagi dengan (1 - rho), dan jenuh memberi batas atas", () => {
  const c = clone(cfg);
  c.demand.model = "queueArrivalV2";
  c.demand.rhoMax = 0.9;
  // rho = 0,2 * 2 s = 0,4
  const g = requiredGreenMs(c, { queueEkv: [10], lambdaHat: [0.2], toGreenMs: 30000, upperMs: 45000 });
  assert.ok(Math.abs(g - (2000 + (2000 * 16) / 0.6)) < 1e-9);
  // rho = 0,5 * 2 = 1,0 >= rhoMax
  const sat = requiredGreenMs(c, { queueEkv: [10], lambdaHat: [0.5], toGreenMs: 30000, upperMs: 45000 });
  assert.equal(sat, 45000);
});

test("selectMode: histeresis antara enterEkv dan exitEkv", () => {
  assert.equal(selectMode(cfg, "normal", 39.9), "normal");
  assert.equal(selectMode(cfg, "normal", 40), "highDensity");
  assert.equal(selectMode(cfg, "highDensity", 30), "highDensity");
  assert.equal(selectMode(cfg, "highDensity", 25), "normal");
});

test("emaAlpha: 1 - exp(-dt/tau)", () => {
  assert.ok(Math.abs(emaAlpha(10000, 30000) - (1 - Math.exp(-1 / 3))) < 1e-15);
  assert.equal(emaAlpha(0, 30000), 0);
});
