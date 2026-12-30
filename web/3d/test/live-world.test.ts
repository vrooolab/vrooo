import assert from "node:assert/strict";
import { test } from "node:test";
import { makeRng } from "../../../simulator/src/rng.ts";
import { LEAD_MS, LiveWorld } from "../src/sim/live-world.ts";
import type { ClassId } from "../src/sim/live-world.ts";
import { lightAt } from "../src/sim/replay.ts";
import { laneSide, poseAt, sizeOf } from "../src/sim/trajectory.ts";

const CLASSES: ClassId[] = ["motorcycle", "car", "heavy"];
const FRAME = 100;

/** Pengguna yang mengklik sembarangan: rombongan, arah acak, dan arus otomatis di tengah jalan. */
function play(arms: string[], greensS: number[], minutes: number, seed: number) {
  const world = new LiveWorld({ arms, greensS, roadM: 125 });
  const rand = makeRng(seed);
  /** Posisi yang pernah tampil: [sisi, arah, kendaraan] -> x. */
  const shown = new Map<string, number>();
  const problems: string[] = [];
  for (let t = 0; t < minutes * 60_000; t += FRAME) {
    if (rand() < 0.02) {
      const arm = arms[Math.floor(rand() * rand() * arms.length)]!;
      const n = [1, 5, 10][Math.floor(rand() * 3)]!;
      for (let i = 0; i < n; i++) world.spawn(arm, CLASSES[Math.floor(rand() * 3)]!);
    }
    if (t === 240_000) world.setFlow(300);
    world.advance(FRAME);
    world.sides.forEach((s, si) => {
      for (const g of s.track.groups) {
        const last: [number, number] = [-1, -1];
        g.vehicles.forEach((v, i) => {
          const p = g.paths[i];
          const pose = p ? poseAt(p, world.now) : null;
          const lane = laneSide(v);
          if (pose !== null) {
            const key = `${si}${g.id}${i}`;
            const before = shown.get(key);
            shown.set(key, pose.x);
            if (before !== undefined) {
              const step = before - pose.x;
              if (step < -0.02) problems.push(`${key} mundur ${step} m pada ${world.now}`);
              if (step > (16 * FRAME) / 1000) problems.push(`${key} melompat ${step} m pada ${world.now}`);
              if (before > -0.5 && pose.x <= -0.5 && lightAt(s.track, g.id, world.now) === "red") problems.push(`${key} menerobos merah pada ${world.now}`);
            }
            for (const k of lane === 0 ? last : [last[lane < 0 ? 0 : 1]!]) {
              const q = k >= 0 ? g.paths[k] : null;
              const lead = q ? poseAt(q, world.now) : null;
              if (lead !== null && pose.x - lead.x - sizeOf(g.vehicles[k]!.classId).length < 0.3) problems.push(`${key} menabrak ${k} pada ${world.now}`);
            }
          }
          if (lane <= 0) last[0] = i;
          if (lane >= 0) last[1] = i;
        });
      }
    });
  }
  return { world, problems };
}

const ARMS = ["N", "S", "E", "W"];
const CASES: [string, number[], number][] = [
  ["bawaan", [20, 20, 20, 20], 100],
  ["hijau timpang", [8, 60, 12, 31], 101],
  ["siklus pendek", [8, 8, 8, 8], 102],
  ["siklus panjang", [60, 60, 60, 60], 103],
];

for (const [name, greens, seed] of CASES) {
  const { world, problems } = play(ARMS, greens, 14, seed);

  test(`${name}: gerak yang tampil mulus, tidak bertumpuk, dan tidak menerobos merah`, () => {
    assert.deepEqual(problems.slice(0, 5), [], `${problems.length} masalah`);
    assert.ok(world.sides[0].track.groups.some((g) => g.vehicles.length > 40));
  });

  test(`${name}: waktu lepas yang diperkirakan sama dengan simulator`, () => {
    for (const s of world.sides) {
      const planned = (s as unknown as { planned: { departMs: number }[][] }).planned;
      let passed = 0;
      s.track.groups.forEach((g, gi) =>
        g.vehicles.forEach((v, i) => {
          if (v.departMs >= 0) {
            passed++;
            assert.equal(planned[gi]![i]!.departMs, v.departMs, `${g.id}#${i}`);
          } else assert.ok(planned[gi]![i]!.departMs > s.sim.timeMs - 200, `${g.id}#${i} seharusnya sudah lepas`);
        }),
      );
      assert.ok(passed > 100);
    }
  });

  test(`${name}: kedua sisi menerima kendaraan yang sama dan engine tidak pernah ditolak`, () => {
    const key = (i: 0 | 1) => world.sides[i].track.groups.map((g) => g.vehicles.map((v) => [v.id, v.classId, v.arrivalMs, v.headwayMs]));
    assert.deepEqual(key(0), key(1));
    const stats = world.sides[1].sim.controller.stats();
    assert.ok(stats.engineCalls > 100);
    assert.equal(stats.engineRejections, 0);
    assert.equal(world.sides[1].sim.metrics.safetyRejections, 0);
  });
}

test("arah yang penuh menolak kendaraan, dan kendaraan lain tetap bisa masuk", () => {
  const world = new LiveWorld({ arms: ARMS, greensS: [20, 20, 20, 20], roadM: 125 });
  world.advance(30_000);
  let n = 0;
  while (world.spawn("N", "car") && n < 200) n++;
  assert.ok(n > 18 && n < 45, `${n} mobil`);
  assert.equal(world.spawn("N", "car"), false);
  assert.equal(world.spawn("S", "car"), true);
});

test("kendaraan langsung tampak begitu di-spawn", () => {
  const world = new LiveWorld({ arms: ARMS, greensS: [20, 20, 20, 20], roadM: 125 });
  world.advance(5000);
  world.spawn("E", "car");
  world.advance(250);
  assert.ok(poseAt(world.sides[0].track.groups[2]!.paths[0]!, world.now) !== null);
  assert.ok(LEAD_MS < 2000);
});

test("preset Utara macet + lompat siklus pertama menjaga semua invarian gerak dan keselamatan", () => {
  const world = new LiveWorld({ arms: ARMS, greensS: [20, 20, 20, 20], roadM: 119.5 });
  world.advance(5000);
  const burst: [string, number][] = [
    ["N", 26],
    ["S", 2],
    ["E", 2],
    ["W", 2],
  ];
  for (const [arm, n] of burst) {
    for (let i = 0; i < n; i++) assert.equal(world.spawn(arm, world.randomClass()), true);
  }
  const target = world.cycleMs + 500;
  const shown = new Map<string, number>();
  const problems: string[] = [];
  while (world.now < target) {
    const step = Math.min(250, target - world.now);
    world.advance(step);
    world.sides.forEach((s, si) => {
      for (const g of s.track.groups) {
        const last: [number, number] = [-1, -1];
        g.vehicles.forEach((v, i) => {
          const p = g.paths[i];
          const pose = p ? poseAt(p, world.now) : null;
          const lane = laneSide(v);
          if (pose !== null) {
            const key = `${si}${g.id}${i}`;
            const before = shown.get(key);
            shown.set(key, pose.x);
            if (before !== undefined) {
              const delta = before - pose.x;
              if (delta < -0.02) problems.push(`${key} mundur ${delta} m pada ${world.now}`);
              if (delta > (16 * step) / 1000) problems.push(`${key} melompat ${delta} m pada ${world.now}`);
              if (before > -0.5 && pose.x <= -0.5 && lightAt(s.track, g.id, world.now) === "red") problems.push(`${key} menerobos merah pada ${world.now}`);
            }
            for (const k of lane === 0 ? last : [last[lane < 0 ? 0 : 1]!]) {
              const q = k >= 0 ? g.paths[k] : null;
              const lead = q ? poseAt(q, world.now) : null;
              if (lead !== null && pose.x - lead.x - sizeOf(g.vehicles[k]!.classId).length < 0.3) problems.push(`${key} menabrak ${k} pada ${world.now}`);
            }
          }
          if (lane <= 0) last[0] = i;
          if (lane >= 0) last[1] = i;
        });
      }
    });
  }
  assert.deepEqual(problems, []);
  assert.ok(world.now >= world.cycleMs);
  assert.ok(world.sides[1].track.plans.length >= 2);
  assert.ok(world.sides[1].track.plans[1]!.phases[0]!.greenMs > world.sides[1].track.plans[0]!.phases[0]!.greenMs);
  assert.equal(world.sides[1].sim.controller.stats().engineRejections, 0);
  assert.equal(world.sides[1].sim.metrics.safetyRejections, 0);
});
