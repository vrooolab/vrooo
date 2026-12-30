import assert from "node:assert/strict";
import { test } from "node:test";
import { ARMS, LANE, ROAD_END, ROAD_HALF, armOf } from "../src/scene/layout.ts";
import { Routes } from "../src/scene/routes.ts";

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
