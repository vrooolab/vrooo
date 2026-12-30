import { step } from "../../../../engine/ts/src/index.ts";
import type { Plan } from "../../../../engine/ts/src/index.ts";
import { planFromGreens } from "../../../../simulator/src/controllers.ts";
import { DEFAULT_TRAFFIC, scenarioByName } from "../../../../simulator/src/scenarios.ts";
import { buildSetup, RECOMMENDED } from "../../../../simulator/src/setup.ts";

/** Hanya antrean yang diatur pengunjung. Taksiran kedatangannya nol, karena engine baru dipanggil sekali. */
const setup = buildSetup(scenarioByName("normal"), { traffic: DEFAULT_TRAFFIC, ...RECOMMENDED });
export const DEMO_CONFIG = setup.engineConfig;

export const phaseGroups = Object.fromEntries(DEMO_CONFIG.phases.map((p) => [p.id, p.groups]));
export const fixedPlan: Plan = planFromGreens(DEMO_CONFIG, 0, 0, setup.websterGreensMs, false);

/** Rencana dari engine yang sesungguhnya untuk antrean mobil per arah. */
export function adaptivePlan(cars: { [groupId: string]: number }): Plan {
  const res = step({
    contractVersion: "1.0.0",
    config: DEMO_CONFIG,
    state: null,
    observation: {
      contractVersion: "1.0.0",
      timeMs: 1000,
      source: "simulator",
      groups: DEMO_CONFIG.groups.map((g) => ({
        groupId: g.id,
        queue: { motorcycle: 0, car: cars[g.id] ?? 0, heavy: 0 },
        arrivals: { fromMs: 0, toMs: 1000, counts: { motorcycle: 0, car: 0, heavy: 0 } },
        valid: true,
      })),
    },
    signal: { contractVersion: "1.0.0", cycleIndex: 0, cycleElapsedMs: 0, activePhaseId: DEMO_CONFIG.order[0]!, stage: "green", stageElapsedMs: 0, completedGreensMs: {} },
  });
  if (res.status !== "ok") throw new Error(res.error.code);
  return res.plan;
}

/** Mobil yang masih tertinggal setelah hijau arahnya habis, memakai jarak lepas rata-rata simulator. */
export function leftBehind(plan: Plan, groupId: string, cars: number): number {
  const green = plan.phases.find((p) => phaseGroups[p.phaseId]!.includes(groupId))!.greenMs;
  const { extensionMs, startLostMs } = DEFAULT_TRAFFIC;
  return Math.max(0, cars - Math.floor((green + extensionMs - startLostMs) / DEMO_CONFIG.saturation.headwayMs));
}
