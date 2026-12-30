import type { Config, Observation, Plan, Signal, State } from "../../engine/ts/src/index.ts";
import { step } from "../../engine/ts/src/index.ts";

/** Menyusun Plan dari daftar hijau (sejajar dengan cfg.order). Selisih terhadap baseline mengikuti cfg. */
export function planFromGreens(
  cfg: Config,
  cycleIndex: number,
  plannedAtMs: number,
  greensMs: number[],
  fallback: boolean,
): Plan {
  const byId = new Map(cfg.phases.map((p) => [p.id, p] as const));
  let offset = 0;
  const groupRedMs: { [id: string]: number } = {};
  const phases = cfg.order.map((pid, i) => {
    const p = byId.get(pid)!;
    const green = greensMs[i]!;
    const row = {
      phaseId: pid,
      greenMs: green,
      yellowMs: p.yellowMs,
      allRedMs: p.allRedMs,
      startOffsetMs: offset,
      deltaFromBaseMs: green - p.baseGreenMs,
    };
    offset += green + p.yellowMs + p.allRedMs;
    for (const gid of p.groups) groupRedMs[gid] = cfg.cycleMs - green - p.yellowMs;
    return row;
  });
  return {
    contractVersion: "1.0.0",
    cycleIndex,
    plannedAtMs,
    reason: fallback ? "fallback" : "cycleStart",
    mode: "normal",
    fallback,
    phases,
    groupRedMs,
  };
}

export interface ControllerStats {
  engineCalls: number;
  engineRejections: number;
  rejectionCodes: { [code: string]: number };
}

export interface ControllerOutput {
  plan: Plan;
  /** true bila rencana berasal dari engine, sehingga Controller + Safety wajib memeriksanya. */
  fromEngine: boolean;
}

export interface Controller {
  name: string;
  /** Dipanggil tiap tick 1 Hz. Mengembalikan rencana yang diusulkan untuk siklus berjalan. */
  onTick(observation: Observation, signal: Signal): ControllerOutput;
  stats(): ControllerStats;
}

/** Fixed-time: rencana tetap sepanjang waktu (B0a dan B0b). */
export class FixedController implements Controller {
  name: string;
  cfg: Config;
  greensMs: number[];

  constructor(name: string, cfg: Config, greensMs: number[]) {
    this.name = name;
    this.cfg = cfg;
    this.greensMs = greensMs;
  }

  onTick(observation: Observation, signal: Signal): ControllerOutput {
    return { plan: planFromGreens(this.cfg, signal.cycleIndex, observation.timeMs, this.greensMs, false), fromEngine: false };
  }

  stats(): ControllerStats {
    return { engineCalls: 0, engineRejections: 0, rejectionCodes: {} };
  }
}

/**
 * Fixed-time berjadwal (time-of-day): satu rencana untuk tiap periode, berganti menurut jam.
 * `lagMs` menunda pergantiannya, untuk jadwal yang tidak lagi pas dengan perilaku lalu lintas.
 * Rencana baru dipakai pada awal siklus berikutnya, seperti semua kontroler lain.
 */
export class ScheduledController implements Controller {
  name: string;
  cfg: Config;
  greensMs: number[][];
  periodMs: number;
  lagMs: number;

  constructor(name: string, cfg: Config, greensMs: number[][], periodMs: number, lagMs: number) {
    this.name = name;
    this.cfg = cfg;
    this.greensMs = greensMs;
    this.periodMs = periodMs;
    this.lagMs = lagMs;
  }

  onTick(observation: Observation, signal: Signal): ControllerOutput {
    const period = Math.floor((observation.timeMs - this.lagMs) / this.periodMs);
    const greens = this.greensMs[Math.min(this.greensMs.length - 1, Math.max(0, period))]!;
    return { plan: planFromGreens(this.cfg, signal.cycleIndex, observation.timeMs, greens, false), fromEngine: false };
  }

  stats(): ControllerStats {
    return { engineCalls: 0, engineRejections: 0, rejectionCodes: {} };
  }
}

/**
 * Adaptif: memanggil engine tiap tick. Bila ditolak, memakai baseline sesuai safeAction dan mempertahankan State.
 * Kecuali STATE_INCOMPATIBLE: State itu tidak akan pernah diterima lagi, jadi dibuang dan mulai dari cold start.
 */
export class EngineController implements Controller {
  name: string;
  cfg: Config;
  state: State | null = null;
  calls = 0;
  rejections = 0;
  codes: { [code: string]: number } = {};

  constructor(name: string, cfg: Config) {
    this.name = name;
    this.cfg = cfg;
  }

  onTick(observation: Observation, signal: Signal): ControllerOutput {
    this.calls++;
    const res = step({ contractVersion: "1.0.0", config: this.cfg, state: this.state, observation, signal });
    if (res.status === "ok") {
      this.state = res.state;
      return { plan: res.plan, fromEngine: true };
    }
    this.rejections++;
    this.codes[res.error.code] = (this.codes[res.error.code] ?? 0) + 1;
    if (res.error.code === "STATE_INCOMPATIBLE") this.state = null;
    const base = this.cfg.order.map((pid) => this.cfg.phases.find((p) => p.id === pid)!.baseGreenMs);
    return { plan: planFromGreens(this.cfg, signal.cycleIndex, observation.timeMs, base, true), fromEngine: false };
  }

  stats(): ControllerStats {
    return { engineCalls: this.calls, engineRejections: this.rejections, rejectionCodes: { ...this.codes } };
  }
}
