/** Pembulatan 6 desimal untuk besaran ekv, agar derau floating point tidak bocor ke keluaran. */
export function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

/** Pembulatan ke atas ke kelipatan q. Ditambah 0 agar -0 menjadi 0. */
export function ceilTo(x: number, q: number): number {
  return Math.ceil(x / q - 1e-12) * q + 0;
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(Math.max(x, lo), hi);
}

export function sum(values: number[]): number {
  let t = 0;
  for (const v of values) t += v;
  return t;
}

/** Median. Panjang genap: rata-rata dua nilai tengah. Kosong: 0. */
export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
