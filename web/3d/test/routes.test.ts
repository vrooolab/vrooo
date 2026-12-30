import assert from "node:assert/strict";
import { test } from "node:test";
import { ARMS, LANE, ROAD_END, ROAD_HALF, armOf } from "../src/scene/layout.ts";
import { Routes, turnOf } from "../src/scene/routes.ts";

const routes = new Routes();

test("jalur dari dan ke semua arah mulus, dan berakhir di lajur keluar sebelah kiri", () => {
  for (const from of ARMS)
    for (const to of ARMS) {
      if (from === to) continue;
      let before = routes.pose(from, to, LANE, 60, 4.4);
      for (let along = 59.8; along > -80; along -= 0.2) {
        const p = routes.pose(from, to, LANE, along, 4.4);
        const step = Math.hypot(p.x - before.x, p.z - before.z);
        const turn = Math.abs(Math.atan2(Math.sin(p.yaw - before.yaw), Math.cos(p.yaw - before.yaw)));
        assert.ok(step > 0.15 && step < 0.25, `${from.id} ke ${to.id}: langkah ${step} m`);
        assert.ok(turn < 0.06, `${from.id} ke ${to.id}: berputar ${turn} rad`);
        before = p;
      }
      const side = before.x * -to.lx + before.z * -to.lz;
      assert.ok(Math.abs(side - LANE) < 0.01 && side < ROAD_HALF, `${from.id} ke ${to.id}: di sisi ${side}`);
      assert.ok(before.room > 0 && before.room < ROAD_END - 50);
    }
});

test("lurus sama dengan halaman simulasi, dan truk tidak belok kiri", () => {
  const n = armOf("N");
  const exits = Array.from({ length: 400 }, (_, id) => routes.exitOf(n, id, true).id);
  assert.ok(!exits.includes("E") && exits.includes("S") && exits.includes("W"));
  for (const along of [40, 5, -5, -40]) {
    const [a, b] = [routes.pose(n, armOf("S"), LANE, along, 4.4), routes.pose(n, null, LANE, along, 4.4)];
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-6);
  }
});

test("turnOf mengenali kiri (-1), lurus (0), dan kanan (1) pada semua lengan lalu lintas kiri", () => {
  const expected: { [from: string]: { left: string; straight: string; right: string } } = {
    N: { left: "E", straight: "S", right: "W" },
    S: { left: "W", straight: "N", right: "E" },
    E: { left: "S", straight: "W", right: "N" },
    W: { left: "N", straight: "E", right: "S" },
  };
  for (const from of ARMS) {
    const e = expected[from.id]!;
    assert.equal(turnOf(from, null), 0, `${from.id} null`);
    assert.equal(turnOf(from, armOf(e.left)), -1, `${from.id} -> ${e.left} kiri`);
    assert.equal(turnOf(from, armOf(e.straight)), 0, `${from.id} -> ${e.straight} lurus`);
    assert.equal(turnOf(from, armOf(e.right)), 1, `${from.id} -> ${e.right} kanan`);
    // Konsisten dengan larangan truk belok kiri pada exitOf.
    for (let id = 0; id < 200; id++) {
      assert.notEqual(turnOf(from, routes.exitOf(from, id, true)), -1, `truk ${from.id}#${id} tidak belok kiri`);
    }
  }
});
