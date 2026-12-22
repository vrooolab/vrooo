import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_TRAFFIC, SCENARIOS } from "../../../simulator/src/scenarios.ts";
import { record } from "../src/sim/recording.ts";
import type { Recording } from "../src/sim/recording.ts";
import { lightAt } from "../src/sim/replay.ts";
import { FAR_M, SAMPLE_MS, laneSide, poseAt, sizeOf } from "../src/sim/trajectory.ts";

// Tiap berkas tes berjalan di prosesnya sendiri, jadi rekaman dipakai bersama hanya di dalam berkas ini.
const cases: Recording[] = [
  ...SCENARIOS.map((s) => record({ scenario: s.name, spec: "A2", seed: 1, noisy: false })),
  record({ scenario: "shift", spec: "B0b", seed: 2, noisy: false }),
];
const name = (r: Recording) => `${r.request.scenario}/${r.request.spec}`;

for (const rec of cases) {
  test(`${name(rec)}: tidak pernah mundur atau melebihi laju wajar`, () => {
    for (const g of rec.groups)
      for (const p of g.paths) {
        if (p === null) continue;
        for (let i = 1; i < p.x.length; i++) {
          const speed = ((p.x[i - 1]! - p.x[i]!) * 1000) / SAMPLE_MS;
          assert.ok(speed >= -0.01 && speed <= 16, `laju ${speed} m/s`);
        }
      }
  });

  test(`${name(rec)}: kendaraan di jalur yang sama tidak bertumpuk`, () => {
    for (const g of rec.groups) {
      const last: [number, number] = [-1, -1];
      g.vehicles.forEach((v, n) => {
        const side = laneSide(v);
        const leaders = side === 0 ? last : [last[side < 0 ? 0 : 1]!];
        const p = g.paths[n];
        for (const i of leaders) {
          const q = i >= 0 ? g.paths[i] : null;
          if (!p || !q) continue;
          const len = sizeOf(g.vehicles[i]!.classId).length;
          for (let k = 0; k < p.x.length; k++) {
            const lead = poseAt(q, p.startMs + k * SAMPLE_MS);
            if (lead !== null) assert.ok(p.x[k]! - (lead.x + len) > 0.3, `celah ${p.x[k]! - lead.x - len} m di ${g.id}`);
          }
        }
        if (side <= 0) last[0] = n;
        if (side >= 0) last[1] = n;
      });
    }
  });

  test(`${name(rec)}: waktu lepas di layar sesuai model`, () => {
    let checked = 0;
    let far = 0;
    for (const g of rec.groups)
      g.vehicles.forEach((v, n) => {
        const p = g.paths[n];
        if (!p || v.departMs < 0 || v.departMs > rec.durationMs - 5000) return;
        const at = poseAt(p, v.departMs);
        assert.ok(at !== null, "kendaraan harus ada saat dilepas");
        checked++;
        // Bumper belakang di garis berhenti pada departMs.
        if (Math.abs(at.x + sizeOf(v.classId).length) > 4) far++;
      });
    assert.ok(checked > 1000);
    assert.ok(far / checked < 0.02, `${far} dari ${checked} meleset lebih dari 4 m`);
  });

  test(`${name(rec)}: tidak ada yang memasuki persimpangan saat merah`, () => {
    for (const g of rec.groups)
      g.vehicles.forEach((v, n) => {
        const p = g.paths[n];
        if (!p) return;
        let k = 0;
        while (k < p.x.length && p.x[k]! > -0.5) k++;
        if (k === 0 || k === p.x.length) return;
        const t = p.startMs + k * SAMPLE_MS;
        if (t < rec.durationMs) assert.notEqual(lightAt(rec, g.id, t), "red", `${g.id}#${v.id} pada ${t} ms`);
      });
  });
}

test("arus bebas: kendaraan tanpa antrean lewat dengan laju jelajah", () => {
  const rec = cases[0]!;
  const g = rec.groups[0]!;
  const n = g.vehicles.findIndex((v, i) => v.departMs === v.reachMs && g.paths[i] !== null && i > 5);
  assert.ok(n > 0);
  const p = g.paths[n]!;
  assert.ok(p.x[0]! <= FAR_M);
  assert.ok(poseAt(p, g.vehicles[n]!.departMs)!.speed > 5);
  assert.equal(DEFAULT_TRAFFIC.travelMs, 8000);
});
