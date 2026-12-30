import assert from "node:assert/strict";
import { test } from "node:test";
import { createSimulation, record, SNAPSHOT_MS } from "../src/sim/recording.ts";
import { lightAt, queueAt, snapshotAt } from "../src/sim/replay.ts";

const req = { scenario: "surge", spec: "A2", seed: 3, noisy: true };
const rec = record(req);

test("rekaman sama dengan simulasi langsung: lampu, antrean, dan metrik", () => {
  const sim = createSimulation(req);
  while (!sim.finished) {
    const t = sim.timeMs;
    sim.step();
    if (t % 700 === 0)
      for (const g of sim.groups) assert.equal(lightAt(rec, g.id, t), sim.exec.lightAt(g.id, t), `${g.id} pada ${t}`);
    if (t % SNAPSHOT_MS === 0) {
      const snap = sim.snapshot();
      assert.deepEqual(snapshotAt(rec, t), snap);
      for (const g of rec.groups) assert.equal(queueAt(g, t), snap.groupQueueNow[g.id], `antrean ${g.id} pada ${t}`);
    }
  }
});

test("lalu lintas kedua sisi identik", () => {
  const other = record({ ...req, spec: "B0b" });
  const key = (r: typeof rec) => r.groups.map((g) => g.vehicles.map((v) => [v.id, v.classId, v.reachMs, v.headwayMs]));
  assert.deepEqual(key(rec), key(other));
});
