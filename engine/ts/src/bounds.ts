import type { Config, Mode, Phase } from "./types.ts";
import { ceilTo } from "./num.ts";

export interface Bounds {
  lo: number;
  hi: number;
}

/** Anggaran hijau satu siklus: G_total = C - sum(Y + AR) (ODV 6.1). */
export function greenBudget(cfg: Config): number {
  let trans = 0;
  for (const p of cfg.phases) trans += p.yellowMs + p.allRedMs;
  return cfg.cycleMs - trans;
}

/**
 * Batas hijau efektif satu fase (ODV 4.1):
 * lo = ceil_q( max(g_min, C - Y - R_max, f * g_base, g_ped) ), hi = g_max.
 * Min dan max mengikuti mode (normal atau kepadatan tinggi).
 */
export function phaseBounds(cfg: Config, p: Phase, mode: Mode): Bounds {
  const min = mode === "highDensity" ? (p.greenMinDensityMs ?? p.greenMinMs) : p.greenMinMs;
  const max = mode === "highDensity" ? (p.greenMaxDensityMs ?? p.greenMaxMs) : p.greenMaxMs;
  const rBase = cfg.cycleMs - p.baseGreenMs - p.yellowMs;
  const fairnessLo = cfg.cycleMs - p.yellowMs - cfg.fairness.kappa * rBase;
  const fracLo = ceilTo((cfg.fairness.minGreenFraction ?? 0) * p.baseGreenMs, cfg.quantumMs);
  const ped = p.pedestrianGreenMinMs ?? 0;
  return { lo: ceilTo(Math.max(min, fairnessLo, fracLo, ped), cfg.quantumMs), hi: max };
}
