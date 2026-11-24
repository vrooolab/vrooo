import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type {
  ClassCounts,
  Config,
  Observation,
  Signal,
  State,
  StepOk,
  StepRequest,
  StepResponse,
} from "../src/types.ts";
import { step } from "../src/step.ts";

export const CONTRACTS_DIR = fileURLToPath(new URL("../../../contracts/", import.meta.url));

export function loadJson<T>(relativePath: string): T {
  return JSON.parse(readFileSync(CONTRACTS_DIR + relativePath, "utf8")) as T;
}

export function exampleRequest(): StepRequest {
  return loadJson<StepRequest>("examples/step-request.example.json");
}

export function clone<T>(x: T): T {
  return structuredClone(x);
}

/** Membekukan objek secara rekursif, untuk menguji bahwa engine tidak mengubah masukan. */
export function deepFreeze<T>(x: T): T {
  if (x !== null && typeof x === "object" && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x as Record<string, unknown>)) deepFreeze(v);
  }
  return x;
}

/** Bandingkan dua nilai JSON. Bilangan bulat harus sama persis, pecahan dengan toleransi relatif. */
export function diffApprox(a: unknown, b: unknown, path = "$", tol = 1e-9): string | null {
  if (typeof a === "number" && typeof b === "number") {
    if (Number.isInteger(a) && Number.isInteger(b)) return a === b ? null : `${path}: ${a} != ${b}`;
    const scale = Math.max(1, Math.abs(a), Math.abs(b));
    return Math.abs(a - b) <= tol * scale ? null : `${path}: ${a} != ${b}`;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return `${path}: panjang ${a.length} != ${b.length}`;
    for (let i = 0; i < a.length; i++) {
      const d = diffApprox(a[i], b[i], `${path}[${i}]`, tol);
      if (d !== null) return d;
    }
    return null;
  }
  if (a !== null && b !== null && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a as object).sort();
    const kb = Object.keys(b as object).sort();
    if (ka.join("|") !== kb.join("|")) return `${path}: kunci ${ka.join(",")} != ${kb.join(",")}`;
    for (const k of ka) {
      const d = diffApprox((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`, tol);
      if (d !== null) return d;
    }
    return null;
  }
  return a === b ? null : `${path}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`;
}

export { planProblems } from "../src/invariants.ts";

export interface GroupInput {
  queue?: ClassCounts;
  arrivals?: ClassCounts;
  valid?: boolean;
}

/** Observation pada timeMs dengan kedatangan di jendela [timeMs - 1000, timeMs). Grup yang tidak disebut: kosong dan valid. */
export function makeObservation(cfg: Config, timeMs: number, perGroup: { [groupId: string]: GroupInput } = {}): Observation {
  return {
    contractVersion: "1.0.0",
    timeMs,
    source: "simulator",
    groups: cfg.groups.map((g) => {
      const input = perGroup[g.id] ?? {};
      return {
        groupId: g.id,
        queue: input.queue ?? {},
        arrivals: { fromMs: timeMs - 1000, toMs: timeMs, counts: input.arrivals ?? {} },
        valid: input.valid ?? true,
        ...(input.valid === false ? { invalidReasons: ["noDetection"] } : {}),
      };
    }),
  };
}

export function makeSignal(cfg: Config, cycleIndex: number, cycleElapsedMs: number): Signal {
  return {
    contractVersion: "1.0.0",
    cycleIndex,
    cycleElapsedMs,
    activePhaseId: cfg.order[0]!,
    stage: "green",
    stageElapsedMs: cycleElapsedMs,
    completedGreensMs: {},
  };
}

export function expectOk(res: StepResponse): StepOk {
  if (res.status !== "ok") throw new Error(`diharapkan ok, dapat rejected: ${res.error.code} ${res.error.message}`);
  return res;
}

/** Satu tick dengan state yang diteruskan. */
export function tick(cfg: Config, state: State | null, obs: Observation, sig: Signal): StepOk {
  return expectOk(step({ contractVersion: "1.0.0", config: cfg, state, observation: obs, signal: sig }));
}
