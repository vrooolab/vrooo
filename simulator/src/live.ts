import { planProblems } from "../../engine/ts/src/index.ts";
import type { Plan } from "../../engine/ts/src/index.ts";
import { planFromGreens } from "./controllers.ts";
import type { Controller } from "./controllers.ts";
import { generateVehicles } from "./demand.ts";
import { MetricsCollector } from "./metrics.ts";
import type { LiveSnapshot, RunMetrics } from "./metrics.ts";
import { PERFECT_PERCEPTION, PerceptionEmulator } from "./perception.ts";
import type { PerceptionOptions } from "./perception.ts";
import { hashSeed, makeRng } from "./rng.ts";
import type { Setup } from "./setup.ts";
import { SignalExecutor } from "./signal.ts";
import { advanceGroup, makeGroupSim } from "./traffic.ts";
import type { GroupSim } from "./traffic.ts";
import type { Scenario, TrafficParams, Vehicle } from "./types.ts";

export interface SimOptions {
  scenario: Scenario;
  traffic: TrafficParams;
  setup: Setup;
  controller: Controller;
  seed: number;
  perception?: PerceptionOptions;
  /** Langkah waktu internal (ms). Bawaan 100. Harus membagi 1000. */
  stepMs?: number;
  /** Berapa lama kendaraan yang baru dilepas disimpan untuk tampilan (ms). Bawaan 6000. */
  keepDeparturesMs?: number;
}

const TICK_MS = 1000;

/**
 * Simulasi yang dapat dilangkahkan sedikit demi sedikit. Dipakai oleh runner headless (`runSimulation`)
 * dan oleh tampilan 2D. Deterministik terhadap (scenario, traffic, setup, controller, seed, perception).
 *
 * Alur tiap tick 1 Hz: Perception menghasilkan Observation, Controller memberi rencana,
 * dan pada awal siklus rencana itu diperiksa Safety (invarian PL) lalu diadopsi untuk siklus tersebut.
 */
export class LiveSimulation {
  scenario: Scenario;
  traffic: TrafficParams;
  setup: Setup;
  controller: Controller;
  seed: number;
  stepMs: number;
  keepDeparturesMs: number;
  groups: GroupSim[];
  exec: SignalExecutor;
  metrics: MetricsCollector;
  perception: PerceptionEmulator;
  /** Waktu simulasi yang akan diproses pada panggilan `step` berikutnya (ms). */
  timeMs = 0;
  done = false;
  /** Kendaraan yang dilepas dalam `keepDeparturesMs` terakhir, untuk tampilan. */
  recentDepartures: Vehicle[] = [];
  /** Rencana terakhir yang diadopsi. */
  currentPlan: Plan | null = null;
  private groupsOfPhase: Map<string, string[]>;
  private baseGreens: number[];

  constructor(o: SimOptions) {
    this.scenario = o.scenario;
    this.traffic = o.traffic;
    this.setup = o.setup;
    this.controller = o.controller;
    this.seed = o.seed;
    this.stepMs = o.stepMs ?? 100;
    this.keepDeparturesMs = o.keepDeparturesMs ?? 6000;
    if (TICK_MS % this.stepMs !== 0) throw new Error("stepMs harus membagi 1000");

    const cfg = o.setup.engineConfig;
    const vehicles = generateVehicles(o.scenario, o.traffic, o.seed);
    this.groups = o.scenario.groups.map((g, i) => makeGroupSim(g, vehicles[i]!));
    this.exec = new SignalExecutor(cfg, o.traffic.extensionMs);
    this.perception = new PerceptionEmulator(cfg, o.perception ?? PERFECT_PERCEPTION, makeRng(hashSeed(o.seed, 424242)), TICK_MS);
    this.metrics = new MetricsCollector(o.scenario.groups, o.scenario.warmupMs, o.traffic.stopThresholdMs);
    this.groupsOfPhase = new Map(cfg.phases.map((p) => [p.id, p.groups] as const));
    this.baseGreens = cfg.order.map((pid) => cfg.phases.find((p) => p.id === pid)!.baseGreenMs);
  }

  get finished(): boolean {
    return this.done;
  }

  /** Memproses satu langkah waktu (stepMs). */
  step(): void {
    if (this.done) return;
    const t = this.timeMs;
    const cfg = this.setup.engineConfig;

    for (const g of this.groups) {
      const w = this.exec.windowAt(g.id, t - 1);
      advanceGroup(g, t, w, this.traffic.startLostMs, (v) => {
        this.metrics.onDepart(v);
        this.recentDepartures.push(v);
      });
      if (w !== null && this.exec.windowAt(g.id, t) === null) this.metrics.onWindowClose(g.id, t, g.queue.length);
    }

    if (t % TICK_MS === 0) {
      const cutoff = t - this.keepDeparturesMs;
      this.recentDepartures = this.recentDepartures.filter((v) => v.departMs >= cutoff);
      this.metrics.sampleQueues(t, this.groups);
      if (t >= this.scenario.durationMs) {
        this.done = true;
        return;
      }

      const observation = this.perception.observe(this.groups, t, TICK_MS);
      const signal = this.exec.signalAt(t);
      const out = this.controller.onTick(observation, signal);

      if (signal.cycleElapsedMs === 0) {
        let plan = out.plan;
        if (out.fromEngine && planProblems(cfg, plan).length > 0) {
          this.metrics.safetyRejections++;
          plan = planFromGreens(cfg, signal.cycleIndex, observation.timeMs, this.baseGreens, true);
        }
        this.exec.adopt(signal.cycleIndex, plan);
        this.currentPlan = plan;
        this.metrics.onPlan(t, plan, this.groupsOfPhase);
      }
    }

    this.timeMs = t + this.stepMs;
    if (this.timeMs > this.scenario.durationMs) this.done = true;
  }

  /** Metrik akhir (atau sementara bila belum selesai). */
  result(): RunMetrics {
    return this.metrics.finish(this.scenario.name, this.controller.name, this.seed, this.scenario.durationMs, this.groups, this.controller.stats());
  }

  /** Ringkasan sementara untuk tampilan langsung. */
  snapshot(): LiveSnapshot {
    return this.metrics.snapshot(this.groups);
  }
}
