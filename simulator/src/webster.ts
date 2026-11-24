import { roundLargestRemainder, solveProportional } from "../../engine/ts/src/index.ts";

export interface WebsterPhase {
  /** Arus kritis fase (ekv/jam), PR-24. */
  criticalEkvPerHour: number;
  /** Arus jenuh fase (ekv/jam), PR-25. */
  saturationEkvPerHour: number;
  yellowMs: number;
  allRedMs: number;
}

export interface WebsterOptions {
  startLostMs: number;
  /** Perpanjangan hijau efektif ke dalam antar-hijau, PR-26. */
  extensionMs: number;
  quantumMs: number;
  minGreenMs: number;
  /** Batas atas hijau per fase. Bila tidak diisi: anggaran dikurangi hijau minimum fase lain. */
  maxGreenMs?: number;
  minCycleMs: number;
  maxCycleMs: number;
}

export interface WebsterResult {
  cycleMs: number;
  /** Hijau tampilan per fase (ms), jumlahnya G_total. */
  greensMs: number[];
  /** Hijau efektif per fase (ms), sebelum penyesuaian batas dan pembulatan. */
  effectiveGreensMs: number[];
  /** Jumlah rasio arus kritis. */
  flowRatioSum: number;
  /** Total waktu hilang per siklus (ms). */
  lostMs: number;
  /** true bila siklus dibatasi minCycleMs atau maxCycleMs. */
  capped: boolean;
  note: string;
}

/**
 * Metode Webster (ODV bagian 15):
 *  y_p = q_p / s_p,  Y = sum y_p,  l_p = L_start + Y_p + AR_p - e,  L = sum l_p
 *  C = (1,5 L + 5) / (1 - Y)  (L dalam detik),  g_e,p = (C - L) y_p / Y
 *  hijau tampilan g_p = g_e,p + L_start - e
 * Bila Y mendekati atau melebihi 1, siklus dibatasi maxCycleMs. Hijau dipaksa dalam batas lewat
 * solveProportional lalu dibulatkan ke kuantum dengan largest remainder.
 */
export function websterPlan(phases: WebsterPhase[], opts: WebsterOptions): WebsterResult {
  const n = phases.length;
  const y = phases.map((p) => p.criticalEkvPerHour / p.saturationEkvPerHour);
  const Y = y.reduce((a, b) => a + b, 0);
  const lostMs = phases.reduce((a, p) => a + (opts.startLostMs + p.yellowMs + p.allRedMs - opts.extensionMs), 0);
  const transMs = phases.reduce((a, p) => a + p.yellowMs + p.allRedMs, 0);

  let capped = false;
  let note = "";
  let cycleMs: number;
  if (Y >= 0.95) {
    cycleMs = opts.maxCycleMs;
    capped = true;
    note = `Y = ${Y.toFixed(3)} mendekati atau melebihi 1: rumus Webster tidak berlaku, siklus dibatasi maxCycleMs`;
  } else {
    const c0 = ((1.5 * (lostMs / 1000) + 5) / (1 - Y)) * 1000;
    cycleMs = Math.round(c0 / opts.quantumMs) * opts.quantumMs;
    if (cycleMs > opts.maxCycleMs) {
      cycleMs = opts.maxCycleMs;
      capped = true;
      note = "Siklus Webster melebihi maxCycleMs dan dibatasi";
    }
  }
  // Siklus harus memuat hijau minimum semua fase ditambah transisi, dan tidak kurang dari minCycleMs.
  const feasibleMin = Math.ceil((n * opts.minGreenMs + transMs) / opts.quantumMs) * opts.quantumMs;
  const floorMs = Math.max(opts.minCycleMs, feasibleMin);
  if (cycleMs < floorMs) {
    cycleMs = floorMs;
    capped = true;
    note = "Siklus Webster di bawah batas minimum yang layak dan dinaikkan";
  }

  const total = cycleMs - transMs;
  const effective = y.map((yp) => (Y > 0 ? ((cycleMs - lostMs) * yp) / Y : (cycleMs - lostMs) / n));
  const displayed = effective.map((g) => g + opts.startLostMs - opts.extensionMs);

  const lo = new Array<number>(n).fill(opts.minGreenMs);
  const maxGreen = opts.maxGreenMs ?? Math.floor((total - (n - 1) * opts.minGreenMs) / opts.quantumMs) * opts.quantumMs;
  const hi = new Array<number>(n).fill(maxGreen);
  const sol = solveProportional(lo, hi, displayed, total);
  if (sol === null) throw new Error(`Webster: batas hijau tidak layak terhadap anggaran ${total} ms`);
  const greensMs = roundLargestRemainder(sol.g, lo, hi, total, opts.quantumMs);
  return { cycleMs, greensMs, effectiveGreensMs: effective, flowRatioSum: Y, lostMs, capped, note };
}

/** Pembagian hijau sama rata (B0a). */
export function equalGreens(n: number, totalMs: number, opts: { minGreenMs: number; quantumMs: number }): number[] {
  const lo = new Array<number>(n).fill(opts.minGreenMs);
  const hi = new Array<number>(n).fill(totalMs);
  const sol = solveProportional(lo, hi, new Array<number>(n).fill(1000), totalMs);
  if (sol === null) throw new Error("Pembagian sama rata tidak layak");
  return roundLargestRemainder(sol.g, lo, hi, totalMs, opts.quantumMs);
}
