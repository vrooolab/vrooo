import type { Plan } from "../../engine/ts/src/index.ts";

/** Kelas kendaraan yang sebenarnya (kebenaran dasar simulator, bukan keyakinan engine). */
export interface TrueClass {
  id: string;
  /** Rata-rata headway pelepasan (ms) untuk satu kendaraan kelas ini. */
  headwayMs: number;
  /** Pangsa dari jumlah kendaraan (tidak harus dinormalisasi). */
  share: number;
}

export interface TrafficParams {
  classes: TrueClass[];
  /** Koefisien variasi headway (sigma lognormal). */
  headwayCv: number;
  /** Start-up lost time sebenarnya (ms). */
  startLostMs: number;
  /** Perpanjangan hijau efektif ke dalam kuning dan all-red (ms), padanan PR-26. */
  extensionMs: number;
  yellowMs: number;
  allRedMs: number;
  /** Waktu tempuh dari garis hulu Z1 ke ekor antrean (ms). */
  travelMs: number;
  /** Ambang menunggu minimal agar kendaraan dihitung berhenti (ms). */
  stopThresholdMs: number;
}

export interface Scenario {
  name: string;
  description: string;
  durationMs: number;
  warmupMs: number;
  /** Id kelompok permintaan. Tiap kelompok satu fase, urutan fase mengikuti urutan ini. */
  groups: string[];
  /** Laju kedatangan (ekv/jam) kelompok pada waktu t (ms). */
  rateEkvPerHour: (groupId: string, tMs: number) => number;
  /** Laju rata-rata sepanjang waktu (ekv/jam), dipakai untuk baseline Webster (PR-24). */
  meanEkvPerHour: { [groupId: string]: number };
}

export interface Vehicle {
  id: number;
  groupId: string;
  classId: string;
  /** Saat melewati garis hulu Z1 (ms). */
  arrivalMs: number;
  /** Saat tiba di ekor antrean (ms). */
  reachMs: number;
  /** Waktu pelepasan milik kendaraan ini (ms). Ditarik saat bangkit agar sama di semua kontroler. */
  headwayMs: number;
  departMs: number;
}

export interface TickInput {
  /** Waktu simulasi (ms). */
  simTimeMs: number;
  cycleIndex: number;
  cycleElapsedMs: number;
}

export interface PlanChoice {
  plan: Plan;
  /** true bila rencana berasal dari engine (bukan baseline atau fallback karena penolakan). */
  fromEngine: boolean;
}
