import type { Vehicle } from "../../../../simulator/src/types.ts";

/**
 * Lintasan kendaraan untuk tampilan, diturunkan dari waktu yang sudah ditetapkan simulator.
 *
 * Model antrean hanya tahu kapan kendaraan tiba (`reachMs`) dan kapan ia terlayani (`departMs`). Di sini waktu itu
 * dibaca sebagai saat bumper BELAKANG melewati garis berhenti, lalu gerak di antaranya disusun dengan aturan
 * pengikut Newell: kendaraan meniru lintasan kendaraan di depannya, digeser waktu `tau` dan jarak satu slot.
 * `tau` dipilih per kendaraan supaya waktu lepasnya tepat sama dengan model. Tidak ada keputusan lalu lintas di sini.
 *
 * Jarak `x` dalam meter: bumper depan terhadap garis berhenti, positif di hulu dan mengecil saat maju.
 */

/** Selang antar sampel lintasan (ms). */
export const SAMPLE_MS = 200;
/** Lintasan mulai disimpan dari jarak ini ke hulu. Harus melebihi ujung jalan yang tampak. */
export const FAR_M = 170;
/** Lintasan berakhir setelah melewati jarak ini ke hilir. */
export const EXIT_M = 190;
/** Laju bebas (m/s), sekitar 40 km/jam. */
export const CRUISE = 11;
/** Percepatan saat berangkat dari garis berhenti (m/s2). */
const ACCEL = 2;
const DEFAULT_TAU_MS = 700;
const MIN_TAU_MS = 200;
/** Setengah lebar jendela penghalus (sampel), diterapkan dua kali. */
export const SMOOTH = 3;

export interface ClassSize {
  length: number;
  gap: number;
}

export const CLASS_SIZE: { [classId: string]: ClassSize } = {
  motorcycle: { length: 1.9, gap: 0.8 },
  car: { length: 4.4, gap: 1.5 },
  heavy: { length: 8.4, gap: 1.8 },
};

export function sizeOf(classId: string): ClassSize {
  return CLASS_SIZE[classId] ?? CLASS_SIZE.car!;
}

export interface Path {
  /** Waktu sampel pertama (ms), kelipatan SAMPLE_MS. */
  startMs: number;
  x: Float32Array;
}

/** Sisi lajur motor: -1 atau 1. Kendaraan lain memakai lebar lajur penuh (0). */
export function laneSide(v: Vehicle): -1 | 0 | 1 {
  if (v.classId !== "motorcycle") return 0;
  return v.id % 2 === 0 ? -1 : 1;
}

/** Jarak pada waktu t. Sebelum lintasan dimulai tak hingga (masih jauh), sesudahnya melaju terus dengan laju jelajah. */
export function sample(p: Path, t: number): number {
  const i = (t - p.startMs) / SAMPLE_MS;
  if (i < 0) return Infinity;
  const k = Math.floor(i);
  const end = p.x.length - 1;
  if (k >= end) return p.x[end]! - (CRUISE * (i - end) * SAMPLE_MS) / 1000;
  const a = p.x[k]!;
  return a + (p.x[k + 1]! - a) * (i - k);
}

/** Waktu pertama lintasan mencapai jarak `target` (ms). */
function timeAt(p: Path, target: number): number {
  let lo = 0;
  let hi = p.x.length - 1;
  if (p.x[lo]! <= target) return p.startMs;
  if (p.x[hi]! > target) return Infinity;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (p.x[mid]! <= target) hi = mid;
    else lo = mid;
  }
  const a = p.x[lo]!;
  const b = p.x[hi]!;
  return p.startMs + (lo + (a - target) / (a - b)) * SAMPLE_MS;
}

/** Rata-rata bergerak dua kali. Urutan dan jarak aman antar kendaraan tetap terjaga karena semua memakai jendela yang sama. */
export function smooth(src: Float32Array, slope0: number): Float32Array {
  let cur = src;
  for (let pass = 0; pass < 2; pass++) {
    const n = cur.length;
    const out = new Float32Array(n);
    const last = cur[n - 1]!;
    const tail = n > 1 ? last - cur[n - 2]! : 0;
    const at = (i: number) => (i < 0 ? cur[0]! - slope0 * i : i >= n ? last + tail * (i - n + 1) : cur[i]!);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = -SMOOTH; j <= SMOOTH; j++) sum += at(i + j);
      out[i] = sum / (2 * SMOOTH + 1);
    }
    cur = out;
  }
  return cur;
}

/** Satu kendaraan di depan yang diikuti: lintasannya, geseran waktu, dan geseran jarak. */
export interface Follow {
  path: Path;
  tau: number;
  space: number;
  /** Bila diisi, geseran waktunya bertambah pelan dari bawaan sampai `tau` mulai waktu ini, supaya rombongan muncul rapat. */
  fromMs?: number;
}

/** Lama merenggang dari jarak rapat ke jarak lepas (ms). */
const SPREAD_MS = 3500;

function tauAt(f: Follow, t: number): number {
  if (f.fromMs === undefined || f.tau <= DEFAULT_TAU_MS) return f.tau;
  const rate = Math.min(0.9, Math.max(0.5, (f.tau - DEFAULT_TAU_MS) / SPREAD_MS));
  return Math.min(f.tau, DEFAULT_TAU_MS + Math.max(0, t - f.fromMs) * rate);
}

/** Jarak bumper depan ke bumper depan saat `v` berhenti tepat di belakang `lead`. */
export function spacing(lead: Vehicle, v: Vehicle): number {
  return sizeOf(lead.classId).length + sizeOf(v.classId).gap;
}

/**
 * Aturan mengikuti satu kendaraan di depan. `T` dan `leadT` adalah waktu lepas (Infinity bila belum diketahui).
 * Bila keduanya lepas pada siklus yang sama, `tau` dipilih supaya bumper belakang `v` melewati garis tepat pada `T`.
 */
export function followOf(v: Vehicle, T: number, lead: Vehicle, leadT: number, path: Path, cycleMs: number): Follow & { inWave: boolean } {
  const space = spacing(lead, v);
  const inWave = T > v.reachMs + 1 && T !== Infinity && Math.floor(leadT / cycleMs) === Math.floor(T / cycleMs);
  const tau = inWave ? Math.max(MIN_TAU_MS, T - timeAt(path, -(space + sizeOf(v.classId).length))) : DEFAULT_TAU_MS;
  return { path, tau, space, inWave };
}

/** Jarak yang dituju pada waktu t: tidak lebih maju dari arus bebas, garis berhenti, dan kendaraan di depan. */
export function motionOf(v: Vehicle, T: number, follow: (Follow & { inWave: boolean })[], leadAt = sample): (t: number) => number {
  const { length } = sizeOf(v.classId);
  // Berangkat dari diam di garis berhenti, sehingga bumper belakang lewat tepat pada T.
  const holds = T > v.reachMs + 1 && !follow.some((f) => f.inWave);
  const goMs = T - Math.sqrt((2 * length) / ACCEL) * 1000;
  const topMs = (CRUISE / ACCEL) * 1000;
  const hold = (t: number): number => {
    if (!holds) return -Infinity;
    if (t <= goMs) return 0;
    const s = (t - goMs) / 1000;
    return t - goMs < topMs ? -0.5 * ACCEL * s * s : -0.5 * CRUISE * (topMs / 1000) - CRUISE * (s - topMs / 1000);
  };
  return (t) => {
    let x = Math.max((CRUISE * (v.reachMs - t)) / 1000 - length, hold(t));
    for (const f of follow) x = Math.max(x, leadAt(f.path, t - tauAt(f, t)) + f.space);
    return x;
  };
}

/**
 * Menyusun lintasan satu arah. `vehicles` harus terurut menurut kedatangan (FIFO).
 * `horizonMs` adalah akhir rekaman; kendaraan yang belum lepas saat itu tetap menunggu.
 */
export function buildPaths(vehicles: Vehicle[], cycleMs: number, horizonMs: number): (Path | null)[] {
  const raw: (Path | null)[] = [];
  /** Kendaraan terakhir di tiap sisi lajur: [kiri, kanan]. */
  const last: [number, number] = [-1, -1];
  const departOf = (v: Vehicle) => (v.departMs >= 0 ? v.departMs : Infinity);

  vehicles.forEach((v, n) => {
    const T = departOf(v);
    const side = laneSide(v);
    const leaders = [...new Set(side === 0 ? last : [last[side < 0 ? 0 : 1]])].filter((i) => i >= 0);
    if (side <= 0) last[0] = n;
    if (side >= 0) last[1] = n;

    // Pendahulu yang tidak pernah terlihat selama rekaman berarti kendaraan ini juga tidak.
    if (leaders.some((i) => !raw[i])) {
      raw.push(null);
      return;
    }
    const follow = leaders.map((i) => followOf(v, T, vehicles[i]!, departOf(vehicles[i]!), raw[i]!, cycleMs));
    const xAt = motionOf(v, T, follow);

    let t = Math.ceil((v.reachMs - ((FAR_M + sizeOf(v.classId).length) / CRUISE) * 1000) / SAMPLE_MS) * SAMPLE_MS;
    for (const f of follow) t = Math.max(t, Math.ceil((f.path.startMs + f.tau) / SAMPLE_MS) * SAMPLE_MS);
    let x = xAt(t);
    while (x > FAR_M && t <= horizonMs) {
      t += SAMPLE_MS;
      x = xAt(t);
    }
    if (t > horizonMs) {
      raw.push(null);
      return;
    }
    const startMs = t;
    const xs: number[] = [];
    while (t <= horizonMs + 2000) {
      xs.push(x);
      if (x < -EXIT_M) break;
      t += SAMPLE_MS;
      x = Math.min(x, xAt(t));
    }
    raw.push({ startMs, x: Float32Array.from(xs) });
  });

  const cruiseStep = (CRUISE * SAMPLE_MS) / 1000;
  return raw.map((p) => (p === null ? null : { startMs: p.startMs, x: smooth(p.x, cruiseStep) }));
}

/** Jarak dan laju (m/s) pada waktu t, atau null bila kendaraan sedang tidak ada di sekitar persimpangan. */
export function poseAt(p: Path, t: number): { x: number; speed: number } | null {
  const i = (t - p.startMs) / SAMPLE_MS;
  const k = Math.floor(i);
  if (k < 0 || k >= p.x.length - 1) return null;
  const a = p.x[k]!;
  const d = p.x[k + 1]! - a;
  return { x: a + d * (i - k), speed: (-d * 1000) / SAMPLE_MS };
}

/** Akhir lintasan (ms). */
export function endMs(p: Path): number {
  return p.startMs + (p.x.length - 1) * SAMPLE_MS;
}
