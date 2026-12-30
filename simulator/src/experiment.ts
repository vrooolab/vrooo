import { EngineController, FixedController, ScheduledController } from "./controllers.ts";
import type { Controller } from "./controllers.ts";
import type { RunMetrics } from "./metrics.ts";
import type { PerceptionOptions } from "./perception.ts";
import { runSimulation } from "./sim.ts";
import { buildSetup, RECOMMENDED } from "./setup.ts";
import type { SetupOptions } from "./setup.ts";
import { ci95, mean, summarize } from "./stats.ts";
import type { Summary } from "./stats.ts";
import type { Scenario, TrafficParams } from "./types.ts";

export interface ControllerSpec {
  id: string;
  label: string;
  kind: "fixed-equal" | "fixed-webster" | "fixed-schedule" | "engine";
  setupOptions?: Partial<SetupOptions>;
  /** Keterlambatan pergantian jadwal pada fixed-schedule. */
  lagMs?: number;
}

const HALF_HOUR_MS = 1_800_000;

/** Konfigurasi pembanding dan ablation (ODV 9.4). */
export const DEFAULT_SPECS: ControllerSpec[] = [
  { id: "B0a", label: "Fixed, hijau sama rata", kind: "fixed-equal" },
  { id: "B0b", label: "Fixed, Webster", kind: "fixed-webster" },
  { id: "B0d", label: "Fixed, Webster dua jadwal", kind: "fixed-schedule", setupOptions: { schedulePeriodMs: HALF_HOUR_MS } },
  { id: "B0e", label: "Fixed, dua jadwal telat 10 menit", kind: "fixed-schedule", setupOptions: { schedulePeriodMs: HALF_HOUR_MS }, lagMs: 600_000 },
  { id: "A1", label: "Engine, hanya antrean", kind: "engine", setupOptions: { demandModel: "queueOnly" } },
  { id: "A2", label: "Engine, antrean + kedatangan (V1)", kind: "engine", setupOptions: { demandModel: "queueArrivalV1" } },
  { id: "A3", label: "Engine, V2 (dengan utilisasi)", kind: "engine", setupOptions: { demandModel: "queueArrivalV2", rhoMax: 0.9 } },
  { id: "A7", label: "A2 tanpa bobot kelas", kind: "engine", setupOptions: { uniformWeights: true } },
  { id: "A8", label: "A2 aturan excessOverMinimum", kind: "engine", setupOptions: { allocationRule: "excessOverMinimum" } },
  { id: "A9", label: "Engine V1, hijau minimum 25 persen", kind: "engine", setupOptions: { fairness: RECOMMENDED.fairness! } },
  { id: "A10", label: "Engine V2, hijau minimum 25 persen", kind: "engine", setupOptions: RECOMMENDED },
];

export interface ExperimentOptions {
  scenarios: Scenario[];
  specs: ControllerSpec[];
  seeds: number[];
  traffic: TrafficParams;
  baseSetup?: Partial<SetupOptions>;
  perception?: PerceptionOptions;
}

export interface MetricSummaries {
  meanWaitS: Summary;
  p95WaitS: Summary;
  maxWaitS: Summary;
  stopsPerVehicle: Summary;
  throughputPerHour: Summary;
  meanQueueVeh: Summary;
  deltaWaitS: Summary;
  jain: Summary;
  maxRedS: Summary;
  unserved: Summary;
  fallbackPlans: Summary;
  engineRejections: Summary;
  safetyRejections: Summary;
}

export interface Paired {
  /** Selisih rata-rata tunggu (detik) terhadap pembanding: negatif berarti lebih baik. */
  meanDiffS: number;
  ci95S: number;
  /** Perubahan relatif terhadap rata-rata pembanding. */
  relativeChange: number;
  /** true bila selang kepercayaan 95 persen tidak memuat nol. */
  significant: boolean;
}

export interface CellResult {
  scenario: string;
  controller: string;
  label: string;
  summaries: MetricSummaries;
  /** Perbandingan berpasangan terhadap B0b (per seed). Null untuk B0b sendiri. */
  versusB0b: Paired | null;
  /** Sama, terhadap B0d. Null bila B0d tidak dijalankan. */
  versusB0d: Paired | null;
  /** Rata-rata tunggu per seed (detik), untuk analisis lanjutan. */
  meanWaitPerSeedS: number[];
}

export interface ExperimentResult {
  seeds: number[];
  cells: CellResult[];
  webster: { [scenario: string]: { cycleMs: number; greensMs: number[]; flowRatioSum: number; capped: boolean; note: string } };
}

/** Membuat kontroler sesuai spesifikasi. Dipakai runner eksperimen dan tampilan 2D. */
export function makeController(spec: ControllerSpec, setup: ReturnType<typeof buildSetup>): Controller {
  if (spec.kind === "fixed-equal") return new FixedController(spec.id, setup.engineConfig, setup.equalGreensMs);
  if (spec.kind === "fixed-webster") return new FixedController(spec.id, setup.engineConfig, setup.websterGreensMs);
  if (spec.kind === "fixed-schedule") {
    return new ScheduledController(spec.id, setup.engineConfig, setup.scheduleGreensMs, spec.setupOptions!.schedulePeriodMs!, spec.lagMs ?? 0);
  }
  return new EngineController(spec.id, setup.engineConfig);
}

function pick(runs: RunMetrics[], f: (r: RunMetrics) => number): Summary {
  return summarize(runs.map(f));
}

/** Selisih rata-rata tunggu per seed terhadap pembanding. */
function paired(runs: RunMetrics[], base: RunMetrics[]): Paired {
  const diffs = runs.map((r, i) => (r.overall.meanWaitMs - base[i]!.overall.meanWaitMs) / 1000);
  const m = mean(diffs);
  const half = ci95(diffs);
  const baseMean = mean(base.map((r) => r.overall.meanWaitMs / 1000));
  return { meanDiffS: m, ci95S: half, relativeChange: baseMean > 0 ? m / baseMean : 0, significant: runs.length > 1 && Math.abs(m) > half };
}

/** Menjalankan seluruh kombinasi skenario, kontroler, dan seed. Demand identik antar kontroler pada seed yang sama. */
export function runExperiment(o: ExperimentOptions): ExperimentResult {
  const cells: CellResult[] = [];
  const webster: ExperimentResult["webster"] = {};

  for (const scenario of o.scenarios) {
    const runsBySpec = new Map<string, RunMetrics[]>();
    for (const spec of o.specs) {
      const setup = buildSetup(scenario, { traffic: o.traffic, ...o.baseSetup, ...spec.setupOptions });
      webster[scenario.name] = {
        cycleMs: setup.webster.cycleMs,
        greensMs: setup.webster.greensMs,
        flowRatioSum: setup.webster.flowRatioSum,
        capped: setup.webster.capped,
        note: setup.webster.note,
      };
      const runs: RunMetrics[] = [];
      for (const seed of o.seeds) {
        runs.push(
          runSimulation({
            scenario,
            traffic: o.traffic,
            setup,
            controller: makeController(spec, setup),
            seed,
            ...(o.perception !== undefined ? { perception: o.perception } : {}),
          }),
        );
      }
      runsBySpec.set(spec.id, runs);
    }

    const versus = (id: string, runs: RunMetrics[], baseId: string) => {
      const base = runsBySpec.get(baseId);
      return base === undefined || id === baseId ? null : paired(runs, base);
    };
    for (const spec of o.specs) {
      const runs = runsBySpec.get(spec.id)!;
      cells.push({
        scenario: scenario.name,
        controller: spec.id,
        label: spec.label,
        versusB0b: versus(spec.id, runs, "B0b"),
        versusB0d: versus(spec.id, runs, "B0d"),
        meanWaitPerSeedS: runs.map((r) => r.overall.meanWaitMs / 1000),
        summaries: {
          meanWaitS: pick(runs, (r) => r.overall.meanWaitMs / 1000),
          p95WaitS: pick(runs, (r) => r.overall.p95WaitMs / 1000),
          maxWaitS: pick(runs, (r) => r.overall.maxWaitMs / 1000),
          stopsPerVehicle: pick(runs, (r) => r.overall.stopsPerVehicle),
          throughputPerHour: pick(runs, (r) => r.overall.throughputPerHour),
          meanQueueVeh: pick(runs, (r) => r.overall.meanQueueVeh),
          deltaWaitS: pick(runs, (r) => r.fairness.deltaWaitMs / 1000),
          jain: pick(runs, (r) => r.fairness.jain),
          maxRedS: pick(runs, (r) => r.fairness.maxRedMs / 1000),
          unserved: pick(runs, (r) => r.overall.unserved),
          fallbackPlans: pick(runs, (r) => r.control.fallbackPlans),
          engineRejections: pick(runs, (r) => r.control.engineRejections),
          safetyRejections: pick(runs, (r) => r.control.safetyRejections),
        },
      });
    }
  }
  return { seeds: o.seeds, cells, webster };
}

const f1 = (x: number) => x.toFixed(1);
const f2 = (x: number) => x.toFixed(2);

function changeCell(p: Paired | null): string {
  if (p === null) return "acuan";
  // Rencana yang kebetulan sama persis dengan acuan.
  if (p.meanDiffS === 0 && p.ci95S === 0) return "sama";
  return `${p.relativeChange > 0 ? "+" : ""}${(p.relativeChange * 100).toFixed(1)}%${p.significant ? "" : " (tidak signifikan)"}`;
}

/** Laporan markdown dari hasil eksperimen. */
export function renderReport(title: string, intro: string[], result: ExperimentResult, scenarios: Scenario[]): string {
  const lines: string[] = [`# ${title}`, "", ...intro, ""];
  lines.push(`Seed: ${result.seeds.length} (${result.seeds[0]} sampai ${result.seeds[result.seeds.length - 1]}). Tanda ± adalah setengah lebar selang kepercayaan 95 persen antar seed.`);
  lines.push("");
  for (const sc of scenarios) {
    const w = result.webster[sc.name];
    lines.push(`## ${sc.name}`, "", sc.description, "");
    if (w !== undefined) {
      lines.push(
        `Webster: siklus ${(w.cycleMs / 1000).toFixed(0)} s, hijau ${w.greensMs.map((g) => (g / 1000).toFixed(0)).join(" / ")} s, Y = ${w.flowRatioSum.toFixed(3)}${w.capped ? ` (${w.note})` : ""}.`,
        "",
      );
    }
    const cells = result.cells.filter((x) => x.scenario === sc.name);
    const scheduled = cells.some((c) => c.versusB0d !== null);
    lines.push(`| Kontroler | Tunggu rata-rata (s) | vs B0b |${scheduled ? " vs B0d |" : ""} P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |`);
    lines.push(`|---|---|---|---|---|---|---|---|---|---|---|${scheduled ? "---|" : ""}`);
    for (const c of cells) {
      const s = c.summaries;
      lines.push(
        `| ${c.controller} ${c.label} | ${f1(s.meanWaitS.mean)} ± ${f1(s.meanWaitS.ci95)} | ${changeCell(c.versusB0b)} |${scheduled ? ` ${changeCell(c.versusB0d)} |` : ""} ${f1(s.p95WaitS.mean)} | ${f1(s.maxWaitS.mean)} | ${f2(s.stopsPerVehicle.mean)} | ${s.throughputPerHour.mean.toFixed(0)} | ${f1(s.deltaWaitS.mean)} | ${f2(s.jain.mean)} | ${f1(s.maxRedS.mean)} | ${f1(s.unserved.mean)} |`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}
