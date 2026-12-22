import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adaptivePlan, fixedPlan, leftBehind } from "../src/landing/demo.ts";
import { RESULTS } from "../src/landing/results.ts";

const file = new URL("../../../research/results/baseline-vs-adaptive.json", import.meta.url);
const { cells } = JSON.parse(readFileSync(file, "utf8"));
const cell = (scenario: string, controller: string) => cells.find((c: { scenario: string; controller: string }) => c.scenario === scenario && c.controller === controller);
const round1 = (x: number) => Math.round(x * 10) / 10;

test("angka hasil di halaman depan sama dengan laporan riset", () => {
  const scenarios = new Set(cells.map((c: { scenario: string }) => c.scenario));
  assert.deepEqual(new Set(RESULTS.map((r) => r.id)), scenarios);
  for (const r of RESULTS) {
    const [b, a] = [cell(r.id, "B0b"), cell(r.id, "A2")];
    assert.equal(r.fixedS, round1(b.summaries.meanWaitS.mean), r.id);
    assert.equal(r.adaptiveS, round1(a.summaries.meanWaitS.mean), r.id);
    assert.equal(r.changePct, round1(a.versusB0b.relativeChange * 100), r.id);
    assert.equal(r.significant, a.versusB0b.significant, r.id);
  }
});

test("klaim keadilan di halaman depan didukung laporan riset", () => {
  for (const r of RESULTS) assert.ok(cell(r.id, "A2").summaries.deltaWaitS.mean < cell(r.id, "B0b").summaries.deltaWaitS.mean, r.id);
  assert.equal(Math.round(cell("normal", "B0b").summaries.deltaWaitS.mean), 45);
  assert.equal(Math.round(cell("normal", "A2").summaries.deltaWaitS.mean), 14);
});

test("demo: panjang siklus tetap dan hijau pindah ke arah yang antre", () => {
  const total = (p: typeof fixedPlan) => p.phases.reduce((s, x) => s + x.greenMs + x.yellowMs + x.allRedMs, 0);
  const plan = adaptivePlan({ N: 36, S: 8, E: 6, W: 4 });
  assert.equal(plan.fallback, false);
  assert.equal(total(plan), total(fixedPlan));
  assert.ok(plan.phases[0]!.greenMs > fixedPlan.phases[0]!.greenMs);
  assert.ok(leftBehind(plan, "N", 36) < leftBehind(fixedPlan, "N", 36));
});
