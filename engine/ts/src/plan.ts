import type { Config, MsById, Plan, PlanPhase, State } from "./types.ts";
import { CONTRACT_VERSION } from "./version.ts";

/** Menyusun Plan dari State (lastGreensMs dan lastPlan). Dipakai pada tick perencanaan maupun tick di tengah siklus. */
export function buildPlan(cfg: Config, st: State): Plan {
  const meta = st.lastPlan;
  if (meta === null) throw new Error("buildPlan dipanggil tanpa lastPlan");
  const byId = new Map(cfg.phases.map((p) => [p.id, p] as const));
  const phases: PlanPhase[] = [];
  const groupRedMs: MsById = {};
  let offset = 0;
  for (const pid of cfg.order) {
    const p = byId.get(pid)!;
    const green = st.lastGreensMs[pid];
    if (green === undefined) throw new Error(`lastGreensMs tidak memuat fase ${pid}`);
    phases.push({
      phaseId: pid,
      greenMs: green,
      yellowMs: p.yellowMs,
      allRedMs: p.allRedMs,
      startOffsetMs: offset,
      deltaFromBaseMs: green - p.baseGreenMs,
    });
    offset += green + p.yellowMs + p.allRedMs;
    for (const gid of p.groups) groupRedMs[gid] = cfg.cycleMs - green - p.yellowMs;
  }
  return {
    contractVersion: CONTRACT_VERSION,
    cycleIndex: st.cycleIndex,
    plannedAtMs: meta.plannedAtMs,
    reason: meta.reason,
    mode: meta.mode,
    fallback: meta.fallback,
    phases,
    groupRedMs,
  };
}
