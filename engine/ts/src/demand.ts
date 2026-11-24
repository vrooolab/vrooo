import type { ClassCounts, Config, Mode } from "./types.ts";
import { round6 } from "./num.ts";

/** Hitungan per kelas menjadi ekuivalen kendaraan (ekv). Dijumlah menurut urutan config.classes. */
export function toEkv(cfg: Config, counts: ClassCounts): number {
  let total = 0;
  for (const c of cfg.classes) {
    if (Object.hasOwn(counts, c.id)) total += c.weight * counts[c.id]!;
  }
  return round6(total);
}

/** Histeresis mode kepadatan (PR-08). Dievaluasi saat perencanaan. */
export function selectMode(cfg: Config, previous: Mode, nTotalEkv: number): Mode {
  if (previous === "normal") return nTotalEkv >= cfg.density.enterEkv ? "highDensity" : "normal";
  return nTotalEkv <= cfg.density.exitEkv ? "normal" : "highDensity";
}

/** Faktor EMA dari konstanta waktu: alpha = 1 - exp(-dt / tau). */
export function emaAlpha(dtMs: number, tauMs: number): number {
  return 1 - Math.exp(-dtMs / tauMs);
}

export interface PhaseDemandInput {
  /** N_i (ekv) tiap kelompok dalam fase. */
  queueEkv: number[];
  /** lambda-hat (ekv/detik) tiap kelompok dalam fase. null sudah diganti 0 oleh pemanggil. */
  lambdaHat: number[];
  /** T_p: waktu menuju hijau fase ini (ms). */
  toGreenMs: number;
  /** Batas atas hijau fase (ms), dipakai pada kondisi jenuh model V2. */
  upperMs: number;
}

/**
 * Kebutuhan hijau g_req (ms), ODV 6.2.
 *  queueOnly:      L + h * N
 *  queueArrivalV1: L + h * N_hat,  N_hat = max_i (N_i + lambda_i * T_p)
 *  queueArrivalV2: L + h * N_hat / (1 - rho), rho = max_i lambda_i * h. Jenuh (rho >= rhoMax): upperMs.
 * Satuan: h dalam ms/ekv, L dalam ms, lambda dalam ekv/detik, T_p dalam ms.
 */
export function requiredGreenMs(cfg: Config, input: PhaseDemandInput): number {
  const h = cfg.saturation.headwayMs;
  const startLost = cfg.saturation.startLostMs;
  const model = cfg.demand.model;

  let nHat = 0;
  for (let i = 0; i < input.queueEkv.length; i++) {
    const n =
      model === "queueOnly"
        ? input.queueEkv[i]!
        : input.queueEkv[i]! + (input.lambdaHat[i]! * input.toGreenMs) / 1000;
    nHat = Math.max(nHat, n);
  }
  if (model !== "queueArrivalV2") return startLost + h * nHat;

  let rho = 0;
  for (const lam of input.lambdaHat) rho = Math.max(rho, (lam * h) / 1000);
  const rhoMax = cfg.demand.rhoMax as number;
  if (rho >= rhoMax) return input.upperMs;
  return startLost + (h * nHat) / (1 - rho);
}
