import type { Plan, PlanPhase } from "../../../../engine/ts/src/index.ts";
import type { LiveSnapshot } from "../../../../simulator/src/metrics.ts";
import type { Vehicle } from "../../../../simulator/src/types.ts";
import { SNAPSHOT_MS } from "./recording.ts";
import type { GroupRecording, Recording, Track } from "./recording.ts";

export type Light = "green" | "yellow" | "red";

export function cycleIndexAt(rec: Track, t: number): number {
  return Math.min(rec.plans.length - 1, Math.max(0, Math.floor(t / rec.cycleMs)));
}

export function planAt(rec: Track, t: number): Plan {
  return rec.plans[cycleIndexAt(rec, t)]!;
}

export function phaseOf(rec: Track, plan: Plan, groupId: string): PlanPhase {
  return plan.phases.find((p) => rec.phaseGroups[p.phaseId]!.includes(groupId))!;
}

export function lightAt(rec: Track, groupId: string, t: number): Light {
  const c = cycleIndexAt(rec, t);
  const p = phaseOf(rec, rec.plans[c]!, groupId);
  const e = t - c * rec.cycleMs - p.startOffsetMs;
  if (e < 0 || e >= p.greenMs + p.yellowMs) return "red";
  return e < p.greenMs ? "green" : "yellow";
}

/**
 * Sisa waktu lampu yang sedang menyala (ms), atau null bila memang belum bisa diketahui.
 * Rencana adaptif baru ditetapkan di awal siklus. Jadi arah yang hijaunya sudah lewat baru tahu gilirannya setelah
 * siklus berikut dimulai, kecuali fase pertama yang selalu mulai di awal siklus. Rekaman sebenarnya tahu jawabannya,
 * tetapi lampu di jalan tidak, jadi tidak ditampilkan.
 */
export function remainingAt(rec: Track, groupId: string, t: number): number | null {
  const c = cycleIndexAt(rec, t);
  const p = phaseOf(rec, rec.plans[c]!, groupId);
  const e = t - c * rec.cycleMs - p.startOffsetMs;
  if (e < 0) return -e;
  if (e < p.greenMs) return p.greenMs - e;
  if (e < p.greenMs + p.yellowMs) return p.greenMs + p.yellowMs - e;
  if (rec.engine && p.startOffsetMs > 0) return null;
  return rec.cycleMs - e;
}

/** Banyaknya elemen awal dengan key <= t pada daftar yang terurut menaik. */
function countUntil(vehicles: Vehicle[], key: (v: Vehicle) => number, t: number): number {
  let lo = 0;
  let hi = vehicles.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (key(vehicles[mid]!) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export const departOf = (v: Vehicle): number => (v.departMs >= 0 ? v.departMs : Infinity);

/** Kendaraan yang sudah tiba tetapi belum lepas pada satu arah. */
export function queueAt(g: GroupRecording, t: number): number {
  return countUntil(g.vehicles, (v) => v.reachMs, t) - countUntil(g.vehicles, departOf, t);
}

export function totalQueueAt(rec: Track, t: number): number {
  return rec.groups.reduce((sum, g) => sum + queueAt(g, t), 0);
}

export function snapshotAt(rec: Recording, t: number): LiveSnapshot {
  return rec.snapshots[Math.min(rec.snapshots.length - 1, Math.max(0, Math.floor(t / SNAPSHOT_MS)))]!;
}

/** Waktu tunggu satu kendaraan sampai saat t (ms). */
export function waitAt(v: Vehicle, t: number): { state: "coming" | "waiting" | "gone"; waitMs: number } {
  if (t < v.reachMs) return { state: "coming", waitMs: 0 };
  const depart = departOf(v);
  return t < depart ? { state: "waiting", waitMs: t - v.reachMs } : { state: "gone", waitMs: depart - v.reachMs };
}
