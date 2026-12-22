import type { Plan } from "../../../../engine/ts/src/index.ts";
import { DEFAULT_SPECS, makeController } from "../../../../simulator/src/experiment.ts";
import { LiveSimulation } from "../../../../simulator/src/live.ts";
import type { LiveSnapshot } from "../../../../simulator/src/metrics.ts";
import { PERFECT_PERCEPTION } from "../../../../simulator/src/perception.ts";
import type { PerceptionOptions } from "../../../../simulator/src/perception.ts";
import { DEFAULT_TRAFFIC, scenarioByName } from "../../../../simulator/src/scenarios.ts";
import { buildSetup } from "../../../../simulator/src/setup.ts";
import type { Vehicle } from "../../../../simulator/src/types.ts";
import { buildPaths } from "./trajectory.ts";
import type { Path } from "./trajectory.ts";

export interface RecordingRequest {
  scenario: string;
  spec: string;
  seed: number;
  noisy: boolean;
}

export interface GroupRecording {
  id: string;
  vehicles: Vehicle[];
  paths: (Path | null)[];
}

/** Yang dibutuhkan untuk menggambar satu persimpangan pada waktu t. Rekaman dan playground sama-sama memenuhinya. */
export interface Track {
  engine: boolean;
  cycleMs: number;
  /** Urutan fase; tiap fase melayani satu arah pada model ini. */
  phaseGroups: { [phaseId: string]: string[] };
  /** Rencana yang benar-benar dijalankan, indeks = nomor siklus. */
  plans: Plan[];
  groups: GroupRecording[];
}

/** Satu simulasi yang sudah selesai, siap diputar ulang dari titik waktu mana pun. */
export interface Recording extends Track {
  request: RecordingRequest;
  durationMs: number;
  /** Ringkasan dari simulator tiap SNAPSHOT_MS. */
  snapshots: LiveSnapshot[];
}

export const SNAPSHOT_MS = 5000;

/** Sama dengan pilihan "berderau" di tampilan 2D. */
const NOISY: PerceptionOptions = {
  ...PERFECT_PERCEPTION,
  missProb: 0.15,
  classConfusion: [{ from: "heavy", to: "car", prob: 0.3 }],
  groupDropoutProb: 0.02,
};

export function createSimulation(req: RecordingRequest): LiveSimulation {
  const spec = DEFAULT_SPECS.find((s) => s.id === req.spec);
  if (spec === undefined) throw new Error(`Spesifikasi tidak dikenal: ${req.spec}`);
  // Tanpa pemanasan: semua yang tampak di layar ikut dihitung, seperti di tampilan 2D.
  const scenario = { ...scenarioByName(req.scenario), warmupMs: 0 };
  const setup = buildSetup(scenario, { traffic: DEFAULT_TRAFFIC, ...spec.setupOptions });
  return new LiveSimulation({
    scenario,
    traffic: DEFAULT_TRAFFIC,
    setup,
    controller: makeController(spec, setup),
    seed: req.seed,
    perception: req.noisy ? NOISY : PERFECT_PERCEPTION,
  });
}

/** Menjalankan simulator sampai selesai dan menyimpan yang dibutuhkan untuk pemutaran. */
export function record(req: RecordingRequest): Recording {
  const sim = createSimulation(req);
  const cfg = sim.setup.engineConfig;
  const plans: Plan[] = [];
  const snapshots: LiveSnapshot[] = [];
  while (!sim.finished) {
    const t = sim.timeMs;
    sim.step();
    if (sim.currentPlan !== null && plans.at(-1) !== sim.currentPlan) plans.push(sim.currentPlan);
    if (t % SNAPSHOT_MS === 0) snapshots.push(sim.snapshot());
  }
  const durationMs = sim.scenario.durationMs;
  return {
    request: req,
    engine: DEFAULT_SPECS.find((s) => s.id === req.spec)!.kind === "engine",
    durationMs,
    cycleMs: cfg.cycleMs,
    phaseGroups: Object.fromEntries(cfg.phases.map((p) => [p.id, p.groups])),
    plans,
    groups: sim.groups.map((g) => ({ id: g.id, vehicles: g.vehicles, paths: buildPaths(g.vehicles, cfg.cycleMs, durationMs) })),
    snapshots,
  };
}
