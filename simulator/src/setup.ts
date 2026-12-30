import type { AllocationRule, Config, DemandModel } from "../../engine/ts/src/index.ts";
import { trueWeights } from "./demand.ts";
import type { Scenario, TrafficParams } from "./types.ts";
import { equalGreens, websterPlan } from "./webster.ts";
import type { WebsterResult } from "./webster.ts";

export interface SetupOptions {
  traffic: TrafficParams;
  quantumMs?: number;
  minGreenMs?: number;
  minCycleMs?: number;
  maxCycleMs?: number;
  /** Galat relatif bobot kelas yang diyakini engine terhadap bobot sebenarnya (mis. {motorcycle: 0.2}). Mobil tidak dapat diubah. */
  engineWeightError?: { [classId: string]: number };
  /** true: engine memakai bobot 1 untuk semua kelas (ablation A7). */
  uniformWeights?: boolean;
  demandModel?: DemandModel;
  rhoMax?: number;
  allocationRule?: AllocationRule;
  fairness?: { kappa: number; minGreenFraction?: number };
  arrival?: { windowMs: number; tauMs: number };
  queueMedianWindowMs?: number;
  /** Bila diisi, `scheduleGreensMs` memuat satu rencana Webster untuk tiap periode sepanjang ini. */
  schedulePeriodMs?: number;
}

/** Parameter engine yang disarankan menurut research/results, dipakai halaman web. */
export const RECOMMENDED: Partial<SetupOptions> = { demandModel: "queueArrivalV2", rhoMax: 0.9, fairness: { kappa: 1.5, minGreenFraction: 0.25 } };

export interface Setup {
  /** Config engine. Rencana baseline di dalamnya adalah rencana Webster (juga rencana fallback). */
  engineConfig: Config;
  websterGreensMs: number[];
  /** Rencana Webster per periode pada siklus yang sama. Kosong bila schedulePeriodMs tidak diisi. */
  scheduleGreensMs: number[][];
  equalGreensMs: number[];
  webster: WebsterResult;
}

/**
 * Menyusun baseline dan Config engine untuk suatu skenario (ODV K7):
 * siklus C dan hijau baseline dari Webster pada arus rata-rata skenario, dan siklus yang sama
 * dipakai oleh semua kontroler. Tiap kelompok mendapat satu fase dan satu lajur ekuivalen.
 */
export function buildSetup(scenario: Scenario, opts: SetupOptions): Setup {
  const t = opts.traffic;
  const q = opts.quantumMs ?? 1000;
  const minGreenMs = opts.minGreenMs ?? 8000;
  const n = scenario.groups.length;
  const car = t.classes.find((c) => c.id === "car")!;
  const satPerHour = 3_600_000 / car.headwayMs;

  const websterAt = (ekvPerHour: (g: string) => number, minCycleMs: number, maxCycleMs: number) =>
    websterPlan(
      scenario.groups.map((g) => ({ criticalEkvPerHour: ekvPerHour(g), saturationEkvPerHour: satPerHour, yellowMs: t.yellowMs, allRedMs: t.allRedMs })),
      { startLostMs: t.startLostMs, extensionMs: t.extensionMs, quantumMs: q, minGreenMs, minCycleMs, maxCycleMs },
    );
  const webster = websterAt((g) => scenario.meanEkvPerHour[g]!, opts.minCycleMs ?? 40000, opts.maxCycleMs ?? 180000);

  const cycleMs = webster.cycleMs;
  const scheduleGreensMs: number[][] = [];
  const period = opts.schedulePeriodMs;
  if (period !== undefined) {
    for (let from = 0; from < scenario.durationMs; from += period) {
      const to = Math.min(from + period, scenario.durationMs);
      scheduleGreensMs.push(websterAt((g) => meanRate(scenario, g, from, to), cycleMs, cycleMs).greensMs);
    }
  }
  const total = cycleMs - n * (t.yellowMs + t.allRedMs);
  const maxGreenMs = Math.floor((total - (n - 1) * minGreenMs) / q) * q;
  const equal = equalGreens(n, total, { minGreenMs, quantumMs: q });

  const w = trueWeights(t);
  const engineClasses = t.classes.map((c) => {
    let weight = w[c.id]!;
    if (opts.uniformWeights === true) weight = 1;
    else if (c.id !== "car" && opts.engineWeightError?.[c.id] !== undefined) weight = weight * (1 + opts.engineWeightError[c.id]!);
    return { id: c.id, weight };
  });

  const engineConfig: Config = {
    contractVersion: "1.0.0",
    configId: `sim-${scenario.name}`,
    intersectionId: "SIM",
    cycleMs,
    quantumMs: q,
    classes: engineClasses,
    groups: scenario.groups.map((g) => ({ id: g, lanes: [{ id: `${g}1` }] })),
    phases: scenario.groups.map((g, i) => ({
      id: `P${i + 1}`,
      groups: [g],
      greenMinMs: minGreenMs,
      greenMaxMs: maxGreenMs,
      baseGreenMs: webster.greensMs[i]!,
      yellowMs: t.yellowMs,
      allRedMs: t.allRedMs,
    })),
    order: scenario.groups.map((_, i) => `P${i + 1}`),
    saturation: { headwayMs: car.headwayMs, startLostMs: t.startLostMs },
    demand: {
      model: opts.demandModel ?? "queueArrivalV1",
      ...(opts.rhoMax !== undefined ? { rhoMax: opts.rhoMax } : {}),
      allocationRule: opts.allocationRule ?? "proportionalToNeed",
    },
    arrival: opts.arrival ?? { windowMs: 10000, tauMs: 60000 },
    queue: { medianWindowMs: opts.queueMedianWindowMs ?? 3000 },
    density: { enterEkv: 60, exitEkv: 40 },
    fairness: opts.fairness ?? { kappa: 1.5, minGreenFraction: 0.5 },
    hybrid: { enabled: false, decisionIntervalMs: 5000, maxStepMs: 5000, hysteresisMs: 1000, gapOut: { enabled: false, gapMs: 3000 } },
    dataQuality: { staleAfterMs: 3000, recoverMs: 10000, maxQueueJumpEkv: 25 },
  };

  return { engineConfig, websterGreensMs: webster.greensMs, scheduleGreensMs, equalGreensMs: equal, webster };
}

/** Rata-rata arus satu arah pada [fromMs, toMs), dicuplik tiap detik. */
function meanRate(scenario: Scenario, groupId: string, fromMs: number, toMs: number): number {
  let sum = 0;
  let n = 0;
  for (let t = fromMs; t < toMs; t += 1000) {
    sum += scenario.rateEkvPerHour(groupId, t);
    n++;
  }
  return sum / n;
}
