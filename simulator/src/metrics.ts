import type { Plan } from "../../engine/ts/src/index.ts";
import type { ControllerStats } from "./controllers.ts";
import type { GroupSim } from "./traffic.ts";
import type { Vehicle } from "./types.ts";

export interface GroupMetrics {
  /** Kendaraan yang tiba setelah pemanasan dan sudah dilepas. */
  vehicles: number;
  meanWaitMs: number;
  p95WaitMs: number;
  maxWaitMs: number;
  stopsPerVehicle: number;
  meanQueueVeh: number;
  maxQueueVeh: number;
  meanResidualVeh: number;
  /** Jumlah siklus berturut-turut terpanjang dengan sisa antrean setelah hijau (indikator starvation, EV-15). */
  maxConsecutiveResidualCycles: number;
  meanGreenMs: number;
  /** Merah terpanjang yang diterapkan pada kelompok (EV-13). */
  maxRedMs: number;
  /** Kendaraan yang tiba setelah pemanasan dan belum dilepas saat simulasi berakhir. */
  unserved: number;
}

export interface RunMetrics {
  scenario: string;
  controller: string;
  seed: number;
  groups: { [groupId: string]: GroupMetrics };
  overall: {
    vehicles: number;
    meanWaitMs: number;
    p95WaitMs: number;
    maxWaitMs: number;
    stopsPerVehicle: number;
    /** Kendaraan yang dilepas per jam setelah pemanasan. */
    throughputPerHour: number;
    meanQueueVeh: number;
    maxQueueVeh: number;
    unserved: number;
  };
  fairness: {
    /** max_i rata-rata tunggu - min_i rata-rata tunggu (EV-10). */
    deltaWaitMs: number;
    /** max / min rata-rata tunggu (EV-11), null bila min = 0. */
    waitRatio: number | null;
    /** Indeks Jain atas rata-rata tunggu per kelompok (EV-12). */
    jain: number;
    maxRedMs: number;
  };
  control: {
    cycles: number;
    engineCalls: number;
    engineRejections: number;
    rejectionCodes: { [code: string]: number };
    fallbackPlans: number;
    highDensityPlans: number;
    safetyRejections: number;
  };
}

/** Ringkasan sementara untuk tampilan langsung. Waktu dalam detik. */
export interface LiveSnapshot {
  /** Kendaraan yang sudah dilepas dan dihitung (tiba setelah pemanasan). */
  departed: number;
  meanWaitS: number;
  p95WaitS: number;
  maxWaitS: number;
  /** Kendaraan yang sedang menunggu di garis berhenti, jumlah semua arah. */
  queueNow: number;
  /** Rata-rata tunggu per arah dari kendaraan yang sudah dilepas. */
  groupMeanWaitS: { [groupId: string]: number };
  groupQueueNow: { [groupId: string]: number };
  /** Selisih rata-rata tunggu terbesar dan terkecil antar arah. */
  deltaWaitS: number;
  /** Indeks Jain atas rata-rata tunggu antar arah. */
  jain: number;
}

function mean(xs: number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[Math.max(0, idx)]!;
}

interface Acc {
  waits: number[];
  stops: number;
  queueSamples: number[];
  residuals: number[];
  consecutive: number;
  maxConsecutive: number;
  greens: number[];
  maxRed: number;
}

export class MetricsCollector {
  groupIds: string[];
  warmupMs: number;
  stopThresholdMs: number;
  acc: Map<string, Acc> = new Map();
  departuresAfterWarmup = 0;
  fallbackPlans = 0;
  highDensityPlans = 0;
  safetyRejections = 0;
  cycles = 0;

  constructor(groupIds: string[], warmupMs: number, stopThresholdMs: number) {
    this.groupIds = groupIds;
    this.warmupMs = warmupMs;
    this.stopThresholdMs = stopThresholdMs;
    for (const id of groupIds) {
      this.acc.set(id, { waits: [], stops: 0, queueSamples: [], residuals: [], consecutive: 0, maxConsecutive: 0, greens: [], maxRed: 0 });
    }
  }

  onDepart(v: Vehicle): void {
    if (v.departMs >= this.warmupMs) this.departuresAfterWarmup++;
    if (v.arrivalMs < this.warmupMs) return;
    const a = this.acc.get(v.groupId)!;
    const wait = v.departMs - v.reachMs;
    a.waits.push(wait);
    if (wait >= this.stopThresholdMs) a.stops++;
  }

  sampleQueues(t: number, groups: GroupSim[]): void {
    if (t < this.warmupMs) return;
    for (const g of groups) this.acc.get(g.id)!.queueSamples.push(g.queue.length);
  }

  onWindowClose(groupId: string, t: number, residualVeh: number): void {
    if (t < this.warmupMs) return;
    const a = this.acc.get(groupId)!;
    a.residuals.push(residualVeh);
    a.consecutive = residualVeh > 0 ? a.consecutive + 1 : 0;
    a.maxConsecutive = Math.max(a.maxConsecutive, a.consecutive);
  }

  onPlan(t: number, plan: Plan, groupOfPhase: Map<string, string[]>): void {
    this.cycles++;
    if (plan.fallback) this.fallbackPlans++;
    if (plan.mode === "highDensity") this.highDensityPlans++;
    if (t < this.warmupMs) return;
    for (const pp of plan.phases) {
      for (const gid of groupOfPhase.get(pp.phaseId) ?? []) {
        const a = this.acc.get(gid)!;
        a.greens.push(pp.greenMs);
        a.maxRed = Math.max(a.maxRed, plan.groupRedMs[gid] ?? 0);
      }
    }
  }

  snapshot(groups: GroupSim[]): LiveSnapshot {
    const all: number[] = [];
    const groupMeanWaitS: { [id: string]: number } = {};
    const groupQueueNow: { [id: string]: number } = {};
    const means: number[] = [];
    let queueNow = 0;
    for (const g of groups) {
      const a = this.acc.get(g.id)!;
      all.push(...a.waits);
      const m = mean(a.waits) / 1000;
      groupMeanWaitS[g.id] = m;
      groupQueueNow[g.id] = g.queue.length;
      queueNow += g.queue.length;
      if (a.waits.length > 0) means.push(m);
    }
    const sorted = [...all].sort((x, y) => x - y);
    const sum = means.reduce((x, y) => x + y, 0);
    const sumSq = means.reduce((x, y) => x + y * y, 0);
    return {
      departed: all.length,
      meanWaitS: mean(all) / 1000,
      p95WaitS: percentile(sorted, 0.95) / 1000,
      maxWaitS: sorted.length > 0 ? sorted[sorted.length - 1]! / 1000 : 0,
      queueNow,
      groupMeanWaitS,
      groupQueueNow,
      deltaWaitS: means.length > 0 ? Math.max(...means) - Math.min(...means) : 0,
      jain: sumSq > 0 ? (sum * sum) / (means.length * sumSq) : 1,
    };
  }

  finish(scenario: string, controller: string, seed: number, durationMs: number, groups: GroupSim[], stats: ControllerStats): RunMetrics {
    const groupsOut: { [id: string]: GroupMetrics } = {};
    const allWaits: number[] = [];
    let allStops = 0;
    let totalUnserved = 0;
    const meanWaits: number[] = [];
    let queueMeanSum = 0;
    let queueMaxSum = 0;
    let maxRed = 0;

    for (const g of groups) {
      const a = this.acc.get(g.id)!;
      const sorted = [...a.waits].sort((x, y) => x - y);
      const unserved = [...g.queue, ...g.approaching].filter((v) => v.arrivalMs >= this.warmupMs).length;
      totalUnserved += unserved;
      allWaits.push(...a.waits);
      allStops += a.stops;
      const m = mean(a.waits);
      if (a.waits.length > 0) meanWaits.push(m);
      queueMeanSum += mean(a.queueSamples);
      queueMaxSum += a.queueSamples.reduce((x, y) => Math.max(x, y), 0);
      maxRed = Math.max(maxRed, a.maxRed);
      groupsOut[g.id] = {
        vehicles: a.waits.length,
        meanWaitMs: m,
        p95WaitMs: percentile(sorted, 0.95),
        maxWaitMs: sorted.length > 0 ? sorted[sorted.length - 1]! : 0,
        stopsPerVehicle: a.waits.length > 0 ? a.stops / a.waits.length : 0,
        meanQueueVeh: mean(a.queueSamples),
        maxQueueVeh: a.queueSamples.reduce((x, y) => Math.max(x, y), 0),
        meanResidualVeh: mean(a.residuals),
        maxConsecutiveResidualCycles: a.maxConsecutive,
        meanGreenMs: mean(a.greens),
        maxRedMs: a.maxRed,
        unserved,
      };
    }

    const sortedAll = [...allWaits].sort((x, y) => x - y);
    const measuredHours = (durationMs - this.warmupMs) / 3_600_000;
    const maxMean = meanWaits.length > 0 ? Math.max(...meanWaits) : 0;
    const minMean = meanWaits.length > 0 ? Math.min(...meanWaits) : 0;
    const sumMean = meanWaits.reduce((x, y) => x + y, 0);
    const sumSq = meanWaits.reduce((x, y) => x + y * y, 0);

    return {
      scenario,
      controller,
      seed,
      groups: groupsOut,
      overall: {
        vehicles: allWaits.length,
        meanWaitMs: mean(allWaits),
        p95WaitMs: percentile(sortedAll, 0.95),
        maxWaitMs: sortedAll.length > 0 ? sortedAll[sortedAll.length - 1]! : 0,
        stopsPerVehicle: allWaits.length > 0 ? allStops / allWaits.length : 0,
        throughputPerHour: this.departuresAfterWarmup / measuredHours,
        meanQueueVeh: queueMeanSum,
        maxQueueVeh: queueMaxSum,
        unserved: totalUnserved,
      },
      fairness: {
        deltaWaitMs: maxMean - minMean,
        waitRatio: minMean > 0 ? maxMean / minMean : null,
        jain: sumSq > 0 ? (sumMean * sumMean) / (meanWaits.length * sumSq) : 1,
        maxRedMs: maxRed,
      },
      control: {
        cycles: this.cycles,
        engineCalls: stats.engineCalls,
        engineRejections: stats.engineRejections,
        rejectionCodes: stats.rejectionCodes,
        fallbackPlans: this.fallbackPlans,
        highDensityPlans: this.highDensityPlans,
        safetyRejections: this.safetyRejections,
      },
    };
  }
}
