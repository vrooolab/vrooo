export type Random = () => number;

/** PRNG deterministik mulberry32. Keluaran di [0, 1). */
export function makeRng(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Menggabungkan beberapa bilangan bulat menjadi satu seed (varian FNV-1a). */
export function hashSeed(...values: number[]): number {
  let h = 0x811c9dc5;
  for (const v of values) {
    h ^= v >>> 0;
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/** Normal baku (Box-Muller). */
export function normal(rand: Random): number {
  let u = rand();
  while (u === 0) u = rand();
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Waktu antar kejadian proses Poisson dengan laju `rate` (per satuan waktu). */
export function exponential(rand: Random, rate: number): number {
  let u = rand();
  while (u === 0) u = rand();
  return -Math.log(u) / rate;
}

/** Indeks terpilih menurut bobot (tidak harus dinormalisasi). */
export function pickIndex(rand: Random, weights: number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  let x = rand() * total;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i]!;
    if (x < 0) return i;
  }
  return weights.length - 1;
}

/** Pengali lognormal bermean 1 dengan sigma tertentu (dipotong bawah di `floor`). */
export function lognormalMean1(rand: Random, sigma: number, floor: number): number {
  const m = Math.exp(sigma * normal(rand) - (sigma * sigma) / 2);
  return Math.max(floor, m);
}
