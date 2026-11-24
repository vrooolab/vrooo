import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineController, FixedController } from "../src/controllers.ts";
import { makeController, DEFAULT_SPECS } from "../src/experiment.ts";
import { LiveSimulation } from "../src/live.ts";
import { runSimulation } from "../src/sim.ts";
import { DEFAULT_TRAFFIC, SCENARIOS } from "../src/scenarios.ts";
import { buildSetup } from "../src/setup.ts";
import type { Scenario } from "../src/types.ts";

const scenario: Scenario = { ...SCENARIOS[0]!, durationMs: 600_000, warmupMs: 0 };

function make(seed = 1, kind: "webster" | "engine" = "engine") {
  const setup = buildSetup(scenario, { traffic: DEFAULT_TRAFFIC });
  const controller =
    kind === "engine" ? new EngineController("A2", setup.engineConfig) : new FixedController("B0b", setup.engineConfig, setup.websterGreensMs);
  return new LiveSimulation({ scenario, traffic: DEFAULT_TRAFFIC, setup, controller, seed });
}

test("live: melangkah sedikit demi sedikit sama dengan menjalankan sekaligus", () => {
  const setup = buildSetup(scenario, { traffic: DEFAULT_TRAFFIC });
  const whole = runSimulation({ scenario, traffic: DEFAULT_TRAFFIC, setup, controller: new EngineController("A2", setup.engineConfig), seed: 4 });
  const sim = make(4);
  let steps = 0;
  while (!sim.finished) {
    sim.step();
    steps++;
  }
  assert.equal(steps, 6001); // t = 0, 100, ..., 600000
  assert.deepEqual(sim.result(), whole);
  sim.step(); // aman dipanggil setelah selesai
  assert.deepEqual(sim.result(), whole);
});

test("live: lampu, rencana, dan kendaraan yang baru dilepas tersedia untuk tampilan", () => {
  const sim = make(2, "webster");
  assert.equal(sim.exec.lightAt("N", 0), "red", "sebelum rencana diadopsi");
  while (sim.timeMs <= 30_000) sim.step();
  assert.ok(sim.currentPlan !== null);
  const cfg = sim.setup.engineConfig;
  const g0 = sim.setup.websterGreensMs[0]!;
  assert.equal(sim.exec.lightAt("N", 1000), "green");
  assert.equal(sim.exec.lightAt("N", g0 - 1), "green");
  assert.equal(sim.exec.lightAt("N", g0), "yellow");
  assert.equal(sim.exec.lightAt("N", g0 + 3000), "red");
  assert.equal(sim.exec.lightAt("S", 1000), "red");
  assert.equal(sim.exec.planAt(1000)!.cycleIndex, 0);
  assert.equal(sim.exec.cycleIndexAt(cfg.cycleMs + 1), 1);
  assert.ok(sim.recentDepartures.length > 0);
  assert.ok(sim.recentDepartures.every((v) => v.departMs >= sim.timeMs - 1 - sim.keepDeparturesMs - 100));
});

test("live: pada saat hijau tepat satu arah menyala (fase tidak tumpang tindih)", () => {
  const sim = make(1, "webster");
  while (sim.timeMs <= 20_000) sim.step();
  for (let t = 0; t < sim.setup.engineConfig.cycleMs; t += 500) {
    const greens = sim.scenario.groups.filter((g) => sim.exec.lightAt(g, t) === "green").length;
    assert.ok(greens <= 1, `t=${t}: ${greens} arah hijau bersamaan`);
  }
});

test("live: snapshot konsisten dengan hasil akhir", () => {
  const sim = make(3);
  while (!sim.finished) sim.step();
  const snap = sim.snapshot();
  const res = sim.result();
  assert.ok(Math.abs(snap.meanWaitS - res.overall.meanWaitMs / 1000) < 1e-9);
  assert.equal(snap.departed, res.overall.vehicles);
  assert.ok(Math.abs(snap.p95WaitS - res.overall.p95WaitMs / 1000) < 1e-9);
  assert.ok(Math.abs(snap.deltaWaitS - res.fairness.deltaWaitMs / 1000) < 1e-9);
  assert.ok(Math.abs(snap.jain - res.fairness.jain) < 1e-9);
});

test("live: makeController membuat kontroler sesuai spesifikasi", () => {
  const setup = buildSetup(scenario, { traffic: DEFAULT_TRAFFIC });
  for (const spec of DEFAULT_SPECS) {
    const c = makeController(spec, buildSetup(scenario, { traffic: DEFAULT_TRAFFIC, ...spec.setupOptions }));
    assert.equal(c.name, spec.id);
  }
  assert.ok(setup.engineConfig.cycleMs > 0);
});
