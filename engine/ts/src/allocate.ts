import type { AllocationRule } from "./types.ts";
import { clamp } from "./num.ts";

/** Kebutuhan efektif minimum (ms). Hanya untuk menghindari pembagian nol (ODV 6.3 langkah 3). */
export const NEED_EPSILON_MS = 1;

export interface Solution {
  g: number[];
  s: number;
}

export interface Allocation {
  greens: number[];
  /** Pengali s bila aturan proportionalToNeed (atau bentuk baseline), selain itu null. */
  scale: number | null;
  /** true bila hasil memakai bentuk baseline (tidak ada informasi pembeda). */
  baselineShape: boolean;
}

/**
 * ODV 6.3 langkah 4 dan 5: cari s sehingga sum(clamp(s * r_i, lo_i, hi_i)) = total.
 * Fungsi naik monoton dan linear sepotong-sepotong, maka s dicari eksak lewat titik patah.
 * Mengembalikan null bila total di luar [sum(lo), sum(hi)].
 */
export function solveProportional(lo: number[], hi: number[], req: number[], total: number): Solution | null {
  const n = lo.length;
  let sumLo = 0;
  let sumHi = 0;
  for (let i = 0; i < n; i++) {
    sumLo += lo[i]!;
    sumHi += hi[i]!;
  }
  if (total < sumLo || total > sumHi) return null;

  const r = req.map((x) => Math.max(x, NEED_EPSILON_MS));
  const f = (s: number): number => {
    let t = 0;
    for (let i = 0; i < n; i++) t += clamp(s * r[i]!, lo[i]!, hi[i]!);
    return t;
  };

  const pts: number[] = [0];
  for (let i = 0; i < n; i++) {
    pts.push(lo[i]! / r[i]!, hi[i]! / r[i]!);
  }
  pts.sort((a, b) => a - b);

  let prev = 0;
  let fPrev = f(0);
  let s = pts[pts.length - 1]!;
  for (const b of pts) {
    if (b <= prev) continue;
    const fb = f(b);
    if (fb >= total) {
      s = fb === fPrev ? b : prev + ((total - fPrev) * (b - prev)) / (fb - fPrev);
      break;
    }
    prev = b;
    fPrev = fb;
  }
  const g = r.map((x, i) => clamp(s * x, lo[i]!, hi[i]!));
  return { g, s };
}

/**
 * ODV 6.3 langkah 6: pembulatan ke kelipatan q dengan largest remainder.
 * Seri diputus berdasarkan indeks (urutan `order`).
 */
export function roundLargestRemainder(g: number[], lo: number[], hi: number[], total: number, q: number): number[] {
  const n = g.length;
  const fl = g.map((x) => Math.floor((x + 1e-6) / q) * q);
  let sumFl = 0;
  for (const v of fl) sumFl += v;
  let units = Math.round((total - sumFl) / q);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) idx.push(i);

  if (units > 0) {
    idx.sort((a, b) => g[b]! - fl[b]! - (g[a]! - fl[a]!) || a - b);
    for (const i of idx) {
      if (units <= 0) break;
      if (fl[i]! + q <= hi[i]!) {
        fl[i] = fl[i]! + q;
        units--;
      }
    }
  } else if (units < 0) {
    idx.sort((a, b) => g[a]! - fl[a]! - (g[b]! - fl[b]!) || a - b);
    for (const i of idx) {
      if (units >= 0) break;
      if (fl[i]! - q >= lo[i]!) {
        fl[i] = fl[i]! - q;
        units++;
      }
    }
  }
  return fl;
}

/**
 * Aturan pembanding excessOverMinimum: g_i = lo_i + S * e_i / sum(e), e_i = max(0, req_i - lo_i),
 * dengan iterasi water-filling untuk fase yang melewati hi_i.
 * Mengembalikan null bila sum(e) = 0 pada suatu tahap (pemanggil memakai bentuk baseline).
 */
export function allocateExcess(lo: number[], hi: number[], req: number[], total: number): number[] | null {
  const n = lo.length;
  const g: number[] = new Array(n).fill(0);
  let free: number[] = [];
  for (let i = 0; i < n; i++) free.push(i);
  let budget = total;
  while (free.length > 0) {
    let sumLoFree = 0;
    for (const i of free) sumLoFree += lo[i]!;
    const spare = budget - sumLoFree;
    const e = free.map((i) => Math.max(0, req[i]! - lo[i]!));
    let se = 0;
    for (const v of e) se += v;
    if (se <= 0) return null;
    const cand = free.map((i, k) => lo[i]! + (spare * e[k]!) / se);
    const over = free.filter((i, k) => cand[k]! > hi[i]! + 1e-9);
    if (over.length === 0) {
      free.forEach((i, k) => {
        g[i] = cand[k]!;
      });
      break;
    }
    for (const i of over) {
      g[i] = hi[i]!;
      budget -= hi[i]!;
    }
    free = free.filter((i) => !over.includes(i));
  }
  return g;
}

/**
 * Alokasi hijau penuh (ODV 6.3). `base` dipakai bila tidak ada informasi pembeda.
 * Mengembalikan null bila total di luar [sum(lo), sum(hi)].
 */
export function allocateGreens(
  rule: AllocationRule,
  lo: number[],
  hi: number[],
  req: number[],
  base: number[],
  total: number,
  q: number,
): Allocation | null {
  const baseline = (): Allocation | null => {
    const sol = solveProportional(lo, hi, base, total);
    if (sol === null) return null;
    return { greens: roundLargestRemainder(sol.g, lo, hi, total, q), scale: sol.s, baselineShape: true };
  };

  if (rule === "proportionalToNeed") {
    if (req.every((r, i) => r <= lo[i]!)) return baseline();
    const sol = solveProportional(lo, hi, req, total);
    if (sol === null) return null;
    return { greens: roundLargestRemainder(sol.g, lo, hi, total, q), scale: sol.s, baselineShape: false };
  }

  const g = allocateExcess(lo, hi, req, total);
  if (g === null) return baseline();
  return { greens: roundLargestRemainder(g, lo, hi, total, q), scale: null, baselineShape: false };
}
