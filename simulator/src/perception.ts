import type { ClassCounts, Config, Observation } from "../../engine/ts/src/index.ts";
import type { Random } from "./rng.ts";
import type { GroupSim } from "./traffic.ts";

export interface ClassConfusion {
  from: string;
  to: string;
  prob: number;
}

export interface PerceptionOptions {
  /** Peluang sebuah kendaraan tidak terdeteksi (per kendaraan per observasi). */
  missProb: number;
  /** Salah klasifikasi: kendaraan kelas `from` dibaca sebagai `to` dengan peluang `prob`. */
  classConfusion: ClassConfusion[];
  /** Peluang sebuah kelompok melaporkan valid = false pada suatu tick. */
  groupDropoutProb: number;
  /** Kendaraan dihitung antre setelah menunggu sedikitnya selama ini (ms). Padanan t_q pada DV-01. */
  queueDetectAfterMs: number;
}

export const PERFECT_PERCEPTION: PerceptionOptions = {
  missProb: 0,
  classConfusion: [],
  groupDropoutProb: 0,
  queueDetectAfterMs: 2000,
};

/**
 * Emulator persepsi: mengubah keadaan sebenarnya menjadi Observation menurut kontrak,
 * dengan derau yang dapat diatur. Simulator tidak menguji rantai kamera dan YOLO yang sebenarnya.
 * Waktu observasi digeser `offsetMs` agar arrivals.fromMs tidak negatif (SR-11).
 */
export class PerceptionEmulator {
  opts: PerceptionOptions;
  cfg: Config;
  rand: Random;
  offsetMs: number;

  constructor(cfg: Config, opts: PerceptionOptions, rand: Random, offsetMs: number) {
    this.cfg = cfg;
    this.opts = opts;
    this.rand = rand;
    this.offsetMs = offsetMs;
  }

  private perceivedClass(classId: string): string {
    for (const c of this.opts.classConfusion) {
      if (c.from === classId && this.rand() < c.prob) return c.to;
    }
    return classId;
  }

  private count(vehicles: { classId: string }[]): ClassCounts {
    const counts: ClassCounts = {};
    for (const c of this.cfg.classes) counts[c.id] = 0;
    for (const v of vehicles) {
      if (this.rand() < this.opts.missProb) continue;
      const cls = this.perceivedClass(v.classId);
      if (Object.hasOwn(counts, cls)) counts[cls] = counts[cls]! + 1;
    }
    return counts;
  }

  /** Observasi pada waktu simulasi t. Mengonsumsi `recentArrivals` setiap kelompok. */
  observe(groups: GroupSim[], simTimeMs: number, tickMs: number): Observation {
    const t = simTimeMs;
    return {
      contractVersion: "1.0.0",
      timeMs: t + this.offsetMs,
      source: "simulator",
      groups: this.cfg.groups.map((cg) => {
        const g = groups.find((x) => x.id === cg.id)!;
        const waiting = g.queue.filter((v) => t - v.reachMs >= this.opts.queueDetectAfterMs);
        const arrivals = g.recentArrivals;
        g.recentArrivals = [];
        const valid = !(this.rand() < this.opts.groupDropoutProb);
        return {
          groupId: cg.id,
          queue: this.count(waiting),
          arrivals: {
            fromMs: Math.max(0, t - tickMs + this.offsetMs),
            toMs: t + this.offsetMs,
            counts: this.count(arrivals),
          },
          valid,
          ...(valid ? {} : { invalidReasons: ["noDetection"] }),
        };
      }),
    };
  }
}
