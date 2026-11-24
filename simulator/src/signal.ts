import type { Config, Plan, Signal } from "../../engine/ts/src/index.ts";
import type { Window } from "./traffic.ts";

interface AdoptedCycle {
  startMs: number;
  plan: Plan;
}

/**
 * Eksekutor sinyal (bagian dari prototipe Controller): menjalankan rencana yang diadopsi pada awal tiap siklus,
 * menurunkan jendela layanan tiap kelompok, dan menyusun Signal untuk engine.
 * Waktu di sini adalah waktu simulasi; siklus ke-c dimulai pada c * cycleMs.
 */
export class SignalExecutor {
  cfg: Config;
  extensionMs: number;
  cycles: Map<number, AdoptedCycle> = new Map();
  phaseByGroup: Map<string, string> = new Map();

  constructor(cfg: Config, extensionMs: number) {
    this.cfg = cfg;
    this.extensionMs = extensionMs;
    for (const p of cfg.phases) for (const g of p.groups) this.phaseByGroup.set(g, p.id);
  }

  cycleIndexAt(t: number): number {
    return Math.floor(t / this.cfg.cycleMs);
  }

  adopt(cycleIndex: number, plan: Plan): void {
    this.cycles.set(cycleIndex, { startMs: cycleIndex * this.cfg.cycleMs, plan });
    for (const k of [...this.cycles.keys()]) if (k < cycleIndex - 2) this.cycles.delete(k);
  }

  /** Jendela layanan kelompok pada siklus yang mencakup t, bila t berada di dalamnya. */
  windowAt(groupId: string, t: number): Window | null {
    const entry = this.cycles.get(this.cycleIndexAt(t));
    if (entry === undefined) return null;
    const pid = this.phaseByGroup.get(groupId);
    const pp = entry.plan.phases.find((p) => p.phaseId === pid);
    if (pp === undefined) return null;
    const startMs = entry.startMs + pp.startOffsetMs;
    const endMs = startMs + pp.greenMs + Math.min(this.extensionMs, pp.yellowMs + pp.allRedMs);
    return t >= startMs && t < endMs ? { startMs, endMs } : null;
  }

  /** Rencana siklus yang mencakup t, bila sudah diadopsi. */
  planAt(t: number): Plan | undefined {
    return this.cycles.get(this.cycleIndexAt(t))?.plan;
  }

  /** Lampu kelompok pada waktu t: hijau, kuning, atau merah (all-red dihitung merah). Merah bila rencana belum diadopsi. */
  lightAt(groupId: string, t: number): "green" | "yellow" | "red" {
    const entry = this.cycles.get(this.cycleIndexAt(t));
    if (entry === undefined) return "red";
    const pid = this.phaseByGroup.get(groupId);
    const pp = entry.plan.phases.find((p) => p.phaseId === pid);
    if (pp === undefined) return "red";
    const el = t - entry.startMs;
    if (el >= pp.startOffsetMs && el < pp.startOffsetMs + pp.greenMs) return "green";
    if (el >= pp.startOffsetMs + pp.greenMs && el < pp.startOffsetMs + pp.greenMs + pp.yellowMs) return "yellow";
    return "red";
  }

  /** Akhir hijau (tanpa perpanjangan) kelompok pada siklus yang mencakup t, atau null. */
  greenEndAt(groupId: string, t: number): number | null {
    const entry = this.cycles.get(this.cycleIndexAt(t));
    if (entry === undefined) return null;
    const pid = this.phaseByGroup.get(groupId);
    const pp = entry.plan.phases.find((p) => p.phaseId === pid);
    return pp === undefined ? null : entry.startMs + pp.startOffsetMs + pp.greenMs;
  }

  /** Signal pada waktu t. Sebelum rencana siklus diadopsi, dianggap awal hijau fase pertama. */
  signalAt(t: number): Signal {
    const c = this.cycleIndexAt(t);
    const elapsed = t - c * this.cfg.cycleMs;
    const entry = this.cycles.get(c);
    const first = this.cfg.order[0]!;
    if (entry === undefined) {
      return {
        contractVersion: "1.0.0",
        cycleIndex: c,
        cycleElapsedMs: elapsed,
        activePhaseId: first,
        stage: "green",
        stageElapsedMs: elapsed,
        completedGreensMs: {},
      };
    }
    const completed: { [id: string]: number } = {};
    let activePhaseId = first;
    let stage: Signal["stage"] = "green";
    let stageElapsed = elapsed;
    for (const pp of entry.plan.phases) {
      const gEnd = pp.startOffsetMs + pp.greenMs;
      const yEnd = gEnd + pp.yellowMs;
      const aEnd = yEnd + pp.allRedMs;
      if (elapsed >= gEnd) completed[pp.phaseId] = pp.greenMs;
      if (elapsed >= pp.startOffsetMs && elapsed < aEnd) {
        activePhaseId = pp.phaseId;
        if (elapsed < gEnd) {
          stage = "green";
          stageElapsed = elapsed - pp.startOffsetMs;
        } else if (elapsed < yEnd) {
          stage = "yellow";
          stageElapsed = elapsed - gEnd;
        } else {
          stage = "allRed";
          stageElapsed = elapsed - yEnd;
        }
      }
    }
    return {
      contractVersion: "1.0.0",
      cycleIndex: c,
      cycleElapsedMs: elapsed,
      activePhaseId,
      stage,
      stageElapsedMs: stageElapsed,
      completedGreensMs: completed,
    };
  }
}
