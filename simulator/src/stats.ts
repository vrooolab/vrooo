const T_975 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093,
  2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];

export function mean(xs: number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Simpangan baku sampel. */
export function sd(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) * (b - m), 0) / (xs.length - 1));
}

/** Setengah lebar selang kepercayaan 95 persen untuk rata-rata (distribusi t). Nol bila kurang dari 2 data. */
export function ci95(xs: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const t = n - 1 <= T_975.length ? T_975[n - 2]! : 1.96;
  return (t * sd(xs)) / Math.sqrt(n);
}

export interface Summary {
  mean: number;
  sd: number;
  ci95: number;
  n: number;
}

export function summarize(xs: number[]): Summary {
  return { mean: mean(xs), sd: sd(xs), ci95: ci95(xs), n: xs.length };
}
