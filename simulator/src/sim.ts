import { LiveSimulation } from "./live.ts";
import type { SimOptions } from "./live.ts";
import type { RunMetrics } from "./metrics.ts";

export type { SimOptions } from "./live.ts";

/**
 * Menjalankan satu simulasi headless sampai selesai dan mengembalikan metrik.
 * Deterministik terhadap (scenario, traffic, setup, controller, seed, perception).
 */
export function runSimulation(o: SimOptions): RunMetrics {
  const sim = new LiveSimulation(o);
  while (!sim.finished) sim.step();
  return sim.result();
}
