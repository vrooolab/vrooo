import type { Config, Plan } from "./types.ts";
import { greenBudget, phaseBounds } from "./bounds.ts";

/**
 * Invarian rencana PL-01 sampai PL-09 (contracts/README.md).
 * Controller + Safety wajib memeriksanya pada setiap Plan sebelum dipakai.
 * Mengembalikan daftar pelanggaran; kosong bila semua terpenuhi.
 */
export function planProblems(cfg: Config, plan: Plan): string[] {
  const problems: string[] = [];
  const q = cfg.quantumMs;
  const byId = new Map(cfg.phases.map((p) => [p.id, p] as const));
  if (plan.phases.map((p) => p.phaseId).join("|") !== cfg.order.join("|")) problems.push("PL-01 urutan fase");
  let total = 0;
  let offset = 0;
  let deltaSum = 0;
  for (const pp of plan.phases) {
    const p = byId.get(pp.phaseId);
    if (p === undefined) {
      problems.push(`PL-01 fase tak dikenal ${pp.phaseId}`);
      continue;
    }
    total += pp.greenMs + pp.yellowMs + pp.allRedMs;
    if (pp.startOffsetMs !== offset) problems.push(`PL-03 offset ${pp.phaseId}`);
    offset += pp.greenMs + pp.yellowMs + pp.allRedMs;
    const b = phaseBounds(cfg, p, plan.mode);
    if (pp.greenMs < b.lo || pp.greenMs > b.hi) problems.push(`PL-04 batas ${pp.phaseId}: ${pp.greenMs} di luar [${b.lo}, ${b.hi}]`);
    if (pp.greenMs % q !== 0) problems.push(`PL-05 kuantum ${pp.phaseId}`);
    if (pp.deltaFromBaseMs !== pp.greenMs - p.baseGreenMs) problems.push(`PL-06 delta ${pp.phaseId}`);
    if (pp.yellowMs !== p.yellowMs || pp.allRedMs !== p.allRedMs) problems.push(`PL-07 transisi ${pp.phaseId}`);
    deltaSum += pp.deltaFromBaseMs;
    for (const gid of p.groups) {
      if (plan.groupRedMs[gid] !== cfg.cycleMs - pp.greenMs - p.yellowMs) problems.push(`PL-09 merah ${gid}`);
    }
  }
  if (total !== cfg.cycleMs) problems.push(`PL-02 jumlah ${total} != ${cfg.cycleMs}`);
  if (deltaSum !== 0) problems.push(`PL-08 jumlah delta ${deltaSum}`);
  const greenSum = plan.phases.reduce((a, p) => a + p.greenMs, 0);
  if (greenSum !== greenBudget(cfg)) problems.push("jumlah hijau bukan G_total");
  return problems;
}
