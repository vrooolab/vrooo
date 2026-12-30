import type { ClassCounts, Config, ErrorCode, Observation, Rejection, Signal, State } from "./types.ts";

// Pemeriksaan angka pada masukan, mengikuti batas di contracts/vrooo.contract.schema.json.
// Struktur (bidang wajib, bidang asing) tetap tugas pemanggil. Angka diperiksa juga di sini karena NaN lolos dari
// semua perbandingan di engine dan akan sampai ke durasi hijau tanpa kesalahan.

const RULES = {
  int0: { ok: (v: number) => Number.isSafeInteger(v) && v >= 0, want: "bilangan bulat >= 0" },
  int1: { ok: (v: number) => Number.isSafeInteger(v) && v >= 1, want: "bilangan bulat >= 1" },
  num0: { ok: (v: number) => Number.isFinite(v) && v >= 0, want: "bilangan >= 0" },
  positive: { ok: (v: number) => Number.isFinite(v) && v > 0, want: "bilangan > 0" },
  fraction: { ok: (v: number) => v >= 0 && v <= 1, want: "bilangan 0 sampai 1" },
  openFraction: { ok: (v: number) => v > 0 && v < 1, want: "bilangan di antara 0 dan 1" },
} as const;

type Rule = keyof typeof RULES;
type Fields = { readonly [key: string]: Rule };
/** Nilai kosong yang boleh: bidang opsional (undefined) atau bidang yang memang bisa null. */
type Empty = "none" | "undefined" | "null";

const PHASE: Fields = { greenMinMs: "int0", greenMaxMs: "int0", baseGreenMs: "int0", yellowMs: "int0", allRedMs: "int0" };
const PHASE_OPTIONAL: Fields = { greenMinDensityMs: "int0", greenMaxDensityMs: "int0", pedestrianGreenMinMs: "int0" };
const GROUP_STATE_NULLABLE: Fields = { lambdaHatEkvPerS: "num0", arrivalWindowStartMs: "int0", validSinceMs: "int0", invalidSinceMs: "int0" };

function checkFields(code: ErrorCode, obj: object, path: string, fields: Fields, empty: Empty = "none"): Rejection | null {
  for (const key of Object.keys(fields)) {
    const v = (obj as { [k: string]: unknown })[key];
    if ((v === undefined && empty === "undefined") || (v === null && empty === "null")) continue;
    const bad = checkValue(code, v, `${path}.${key}`, fields[key]!);
    if (bad !== null) return bad;
  }
  return null;
}

function checkValue(code: ErrorCode, v: unknown, path: string, rule: Rule): Rejection | null {
  if (typeof v === "number" && RULES[rule].ok(v)) return null;
  const shown = typeof v === "string" ? JSON.stringify(v) : String(v);
  return { code, message: `Nilai ${path} tidak sah: ${shown} (harus ${RULES[rule].want})`, path };
}

/** Semua nilai pada peta id ke bilangan bulat tak negatif (hitungan per kelas, durasi per fase). */
function checkMap(code: ErrorCode, map: ClassCounts, path: string): Rejection | null {
  for (const key of Object.keys(map)) {
    const bad = checkValue(code, map[key], `${path}.${key}`, "int0");
    if (bad !== null) return bad;
  }
  return null;
}

function firstBad<T>(items: readonly T[], check: (item: T, i: number) => Rejection | null): Rejection | null {
  for (let i = 0; i < items.length; i++) {
    const bad = check(items[i]!, i);
    if (bad !== null) return bad;
  }
  return null;
}

export function checkConfigNumbers(cfg: Config): Rejection | null {
  const code = "CONFIG_INVALID";
  return (
    checkFields(code, cfg, "config", { cycleMs: "int1", quantumMs: "int1" }) ??
    firstBad(cfg.classes, (c, i) => checkFields(code, c, `config.classes[${i}]`, { weight: "positive" })) ??
    firstBad(
      cfg.phases,
      (p, i) =>
        checkFields(code, p, `config.phases[${i}]`, PHASE) ??
        checkFields(code, p, `config.phases[${i}]`, PHASE_OPTIONAL, "undefined"),
    ) ??
    checkFields(code, cfg.saturation, "config.saturation", { headwayMs: "int1", startLostMs: "int0" }) ??
    checkFields(code, cfg.demand, "config.demand", { rhoMax: "openFraction" }, "undefined") ??
    checkFields(code, cfg.arrival, "config.arrival", { windowMs: "int1", tauMs: "int1" }) ??
    checkFields(code, cfg.queue, "config.queue", { medianWindowMs: "int1" }) ??
    checkFields(code, cfg.density, "config.density", { enterEkv: "num0", exitEkv: "num0" }) ??
    checkFields(code, cfg.fairness, "config.fairness", { kappa: "num0" }) ??
    checkFields(code, cfg.fairness, "config.fairness", { minGreenFraction: "fraction" }, "undefined") ??
    checkFields(code, cfg.dataQuality, "config.dataQuality", { staleAfterMs: "int1", recoverMs: "int1", maxQueueJumpEkv: "positive" })
  );
}

export function checkObservationNumbers(obs: Observation): Rejection | null {
  const code = "OBSERVATION_INVALID";
  return (
    checkFields(code, obs, "observation", { timeMs: "int0" }) ??
    firstBad(obs.groups, (g, i) => {
      const path = `observation.groups[${i}]`;
      return (
        checkMap(code, g.queue, `${path}.queue`) ??
        checkFields(code, g.arrivals, `${path}.arrivals`, { fromMs: "int0", toMs: "int0" }) ??
        checkMap(code, g.arrivals.counts, `${path}.arrivals.counts`)
      );
    })
  );
}

export function checkSignalNumbers(sig: Signal): Rejection | null {
  const code = "SIGNAL_INVALID";
  return (
    checkFields(code, sig, "signal", { cycleIndex: "int0", cycleElapsedMs: "int0", stageElapsedMs: "int0" }) ??
    checkMap(code, sig.completedGreensMs, "signal.completedGreensMs")
  );
}

export function checkStateNumbers(state: State): Rejection | null {
  const code = "STATE_INCOMPATIBLE";
  return (
    checkFields(code, state, "state", { cycleIndex: "int0" }) ??
    checkFields(code, state, "state", { lastTimeMs: "int0" }, "null") ??
    checkFields(code, state.fallback, "state.fallback", { sinceMs: "int0", recoveringSinceMs: "int0" }, "null") ??
    checkMap(code, state.lastGreensMs, "state.lastGreensMs") ??
    firstBad(Object.keys(state.groups), (id) => {
      const g = state.groups[id]!;
      const path = `state.groups.${id}`;
      return (
        checkFields(code, g, path, GROUP_STATE_NULLABLE, "null") ??
        checkFields(code, g, path, { arrivalWindowEkv: "num0" }) ??
        firstBad(g.queueSamples, (s, i) => checkFields(code, s, `${path}.queueSamples[${i}]`, { timeMs: "int0", ekv: "num0" }))
      );
    })
  );
}
