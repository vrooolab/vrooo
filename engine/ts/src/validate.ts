import type { Config, ErrorCode, Mode, Observation, Rejection, Signal, State } from "./types.ts";
import { greenBudget, phaseBounds } from "./bounds.ts";
import { checkConfigNumbers, checkObservationNumbers, checkSignalNumbers, checkStateNumbers } from "./numbers.ts";
import { SUPPORTED_MAJOR, SUPPORTED_MINOR } from "./version.ts";

function err(code: ErrorCode, message: string, path?: string): Rejection {
  return path === undefined ? { code, message } : { code, message, path };
}

function firstDup(ids: string[]): string | undefined {
  return ids.find((id, i) => ids.indexOf(id) !== i);
}

/** Mayor harus sama, minor tidak boleh lebih baru dari yang didukung engine. */
export function checkVersion(version: string, path: string): Rejection | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (m === null) return err("CONTRACT_VERSION_UNSUPPORTED", `Format versi tidak valid: ${version}`, path);
  const major = Number(m[1]);
  const minor = Number(m[2]);
  if (major !== SUPPORTED_MAJOR || minor > SUPPORTED_MINOR) {
    return err(
      "CONTRACT_VERSION_UNSUPPORTED",
      `Versi ${version} tidak didukung (engine mendukung ${SUPPORTED_MAJOR}.0 sampai ${SUPPORTED_MAJOR}.${SUPPORTED_MINOR})`,
      path,
    );
  }
  return null;
}

/** Fitur yang ada di kontrak tetapi belum diimplementasikan engine ini. */
export function checkSupportedFeatures(cfg: Config): Rejection | null {
  if (cfg.hybrid.enabled) {
    return err("FEATURE_NOT_IMPLEMENTED", "hybrid (titik keputusan di tengah fase) belum diimplementasikan", "config.hybrid.enabled");
  }
  if (cfg.hybrid.gapOut.enabled) {
    return err("FEATURE_NOT_IMPLEMENTED", "gap-out belum diimplementasikan", "config.hybrid.gapOut.enabled");
  }
  return null;
}

/** Angka yang sah, lalu aturan semantik SR-01 sampai SR-10 (contracts/README.md). */
export function validateConfig(cfg: Config): Rejection | null {
  const bad = checkConfigNumbers(cfg);
  if (bad !== null) return bad;

  const C = cfg.cycleMs;
  const q = cfg.quantumMs;

  // SR-01
  let d = firstDup(cfg.classes.map((c) => c.id));
  if (d !== undefined) return err("CONFIG_INVALID", `SR-01: id kelas ganda: ${d}`, "config.classes");
  d = firstDup(cfg.groups.map((g) => g.id));
  if (d !== undefined) return err("CONFIG_INVALID", `SR-01: id grup ganda: ${d}`, "config.groups");
  d = firstDup(cfg.phases.map((p) => p.id));
  if (d !== undefined) return err("CONFIG_INVALID", `SR-01: id fase ganda: ${d}`, "config.phases");
  for (let gi = 0; gi < cfg.groups.length; gi++) {
    d = firstDup(cfg.groups[gi]!.lanes.map((l) => l.id));
    if (d !== undefined) return err("CONFIG_INVALID", `SR-01: id lajur ganda: ${d}`, `config.groups[${gi}].lanes`);
  }

  // SR-02
  const groupIds = new Set(cfg.groups.map((g) => g.id));
  const served = new Map<string, number>();
  for (let pi = 0; pi < cfg.phases.length; pi++) {
    for (const gid of cfg.phases[pi]!.groups) {
      if (!groupIds.has(gid)) return err("CONFIG_INVALID", `SR-02: fase merujuk grup tak dikenal: ${gid}`, `config.phases[${pi}].groups`);
      served.set(gid, (served.get(gid) ?? 0) + 1);
    }
  }
  for (const g of cfg.groups) {
    const n = served.get(g.id) ?? 0;
    if (n !== 1) {
      return err("CONFIG_INVALID", `SR-02: v1 mensyaratkan tiap grup dilayani tepat satu fase; ${g.id} dilayani ${n}`, "config.phases");
    }
  }

  // SR-03
  const phaseIds = new Set(cfg.phases.map((p) => p.id));
  if (
    cfg.order.length !== cfg.phases.length ||
    new Set(cfg.order).size !== cfg.order.length ||
    cfg.order.some((id) => !phaseIds.has(id))
  ) {
    return err("CONFIG_INVALID", "SR-03: order bukan permutasi dari seluruh id fase", "config.order");
  }

  // SR-04
  const total = greenBudget(cfg);
  if (total <= 0) return err("CONFIG_INVALID", "SR-04: kuning dan all-red melebihi siklus", "config.cycleMs");
  if (C % q !== 0) return err("CONFIG_INVALID", "SR-04: cycleMs bukan kelipatan quantumMs", "config.cycleMs");

  // SR-05
  for (let pi = 0; pi < cfg.phases.length; pi++) {
    const p = cfg.phases[pi]!;
    const base = `config.phases[${pi}]`;
    if (!(p.greenMinMs <= p.baseGreenMs && p.baseGreenMs <= p.greenMaxMs)) {
      return err("CONFIG_INVALID", `SR-05: ${p.id}: baseGreenMs di luar [greenMinMs, greenMaxMs]`, `${base}.baseGreenMs`);
    }
    // Baseline adalah rencana fallback dan safeAction, jadi harus memenuhi minimum pejalan kaki dengan sendirinya.
    const ped = p.pedestrianGreenMinMs ?? 0;
    if (ped > p.baseGreenMs) {
      return err("CONFIG_INVALID", `SR-05: ${p.id}: pedestrianGreenMinMs ${ped} melebihi baseGreenMs ${p.baseGreenMs}`, `${base}.pedestrianGreenMinMs`);
    }
    if (p.yellowMs === 0) return err("CONFIG_INVALID", `SR-05: ${p.id}: yellowMs tidak boleh 0`, `${base}.yellowMs`);
    const multiples: Array<[string, number | undefined]> = [
      ["greenMinMs", p.greenMinMs],
      ["greenMaxMs", p.greenMaxMs],
      ["baseGreenMs", p.baseGreenMs],
      ["greenMinDensityMs", p.greenMinDensityMs],
      ["greenMaxDensityMs", p.greenMaxDensityMs],
    ];
    for (const [name, v] of multiples) {
      if (v !== undefined && v % q !== 0) return err("CONFIG_INVALID", `SR-05: ${p.id}.${name} bukan kelipatan quantumMs`, `${base}.${name}`);
    }
    const minD = p.greenMinDensityMs ?? p.greenMinMs;
    const maxD = p.greenMaxDensityMs ?? p.greenMaxMs;
    if (minD > maxD) return err("CONFIG_INVALID", `SR-05: ${p.id}: batas kepadatan min > max`, base);
  }

  // SR-07
  let sumBase = 0;
  for (const p of cfg.phases) sumBase += p.baseGreenMs;
  if (sumBase !== total) return err("CONFIG_INVALID", `SR-07: jumlah baseGreenMs (${sumBase}) bukan G_total (${total})`, "config.phases");

  // SR-08
  if (!(cfg.density.enterEkv > cfg.density.exitEkv)) {
    return err("CONFIG_INVALID", "SR-08: density.enterEkv harus lebih besar dari exitEkv", "config.density");
  }

  // SR-09
  if (cfg.demand.model === "queueArrivalV2" && cfg.demand.rhoMax === undefined) {
    return err("CONFIG_INVALID", "SR-09: model queueArrivalV2 membutuhkan demand.rhoMax", "config.demand.rhoMax");
  }

  // SR-06 dan SR-10: kelayakan batas efektif pada kedua mode
  const modes: Mode[] = ["normal", "highDensity"];
  for (const mode of modes) {
    let sumLo = 0;
    let sumHi = 0;
    for (let pi = 0; pi < cfg.phases.length; pi++) {
      const p = cfg.phases[pi]!;
      const b = phaseBounds(cfg, p, mode);
      if (b.lo > b.hi) {
        return err("CONFIG_INFEASIBLE", `SR-10: mode ${mode}, ${p.id}: batas bawah efektif ${b.lo} > batas atas ${b.hi}`, `config.phases[${pi}]`);
      }
      sumLo += b.lo;
      sumHi += b.hi;
    }
    if (sumLo > total) return err("CONFIG_INFEASIBLE", `SR-10: mode ${mode}: jumlah batas bawah ${sumLo} > G_total ${total}`, "config.phases");
    if (sumHi < total) return err("CONFIG_INFEASIBLE", `SR-06: mode ${mode}: jumlah batas atas ${sumHi} < G_total ${total}`, "config.phases");
  }
  return null;
}

/** Angka yang sah dan SR-11. */
export function validateObservation(cfg: Config, obs: Observation): Rejection | null {
  const bad = checkObservationNumbers(obs);
  if (bad !== null) return bad;
  const groupIds = new Set(cfg.groups.map((g) => g.id));
  const classIds = new Set(cfg.classes.map((c) => c.id));
  const seen = new Set<string>();
  for (let i = 0; i < obs.groups.length; i++) {
    const g = obs.groups[i]!;
    const base = `observation.groups[${i}]`;
    if (!groupIds.has(g.groupId)) return err("OBSERVATION_INVALID", `SR-11: grup tak dikenal: ${g.groupId}`, `${base}.groupId`);
    if (seen.has(g.groupId)) return err("OBSERVATION_INVALID", `SR-11: grup ganda: ${g.groupId}`, `${base}.groupId`);
    seen.add(g.groupId);
    for (const key of Object.keys(g.queue)) {
      if (!classIds.has(key)) return err("OBSERVATION_INVALID", `SR-11: kelas tak dikenal pada queue: ${key}`, `${base}.queue`);
    }
    for (const key of Object.keys(g.arrivals.counts)) {
      if (!classIds.has(key)) return err("OBSERVATION_INVALID", `SR-11: kelas tak dikenal pada arrivals: ${key}`, `${base}.arrivals.counts`);
    }
    if (!(g.arrivals.toMs > g.arrivals.fromMs)) return err("OBSERVATION_INVALID", "SR-11: arrivals.toMs harus lebih besar dari fromMs", `${base}.arrivals`);
    if (g.arrivals.toMs > obs.timeMs) return err("OBSERVATION_INVALID", "SR-11: arrivals.toMs melewati timeMs", `${base}.arrivals.toMs`);
  }
  if (seen.size !== groupIds.size) return err("OBSERVATION_INVALID", "SR-11: daftar grup observation tidak sama dengan config", "observation.groups");
  return null;
}

/** Angka yang sah dan SR-12. */
export function validateSignal(cfg: Config, sig: Signal): Rejection | null {
  const bad = checkSignalNumbers(sig);
  if (bad !== null) return bad;
  const phaseIds = new Set(cfg.phases.map((p) => p.id));
  if (!phaseIds.has(sig.activePhaseId)) return err("SIGNAL_INVALID", `SR-12: activePhaseId tak dikenal: ${sig.activePhaseId}`, "signal.activePhaseId");
  for (const key of Object.keys(sig.completedGreensMs)) {
    if (!phaseIds.has(key)) return err("SIGNAL_INVALID", `SR-12: completedGreensMs memuat fase tak dikenal: ${key}`, "signal.completedGreensMs");
  }
  return null;
}

/**
 * Kecocokan State dengan Config, Observation, dan Signal.
 *
 * Waktu atau cycleIndex yang mundur sedikit adalah pesan terlambat: ditolak, dan pulih sendiri begitu pesan
 * berikutnya datang. Yang mundur jauh berarti jam disetel ulang atau controller mulai ulang. Itu tidak ditolak,
 * karena pemanggil menyimpan State lama saat ditolak sehingga penolakannya akan berulang selamanya.
 * Penanganannya ada di ingest (jam) dan step (cycleIndex).
 */
export function validateState(cfg: Config, state: State, obs: Observation, sig: Signal): Rejection | null {
  const v = checkVersion(state.contractVersion, "state.contractVersion");
  if (v !== null) return err("STATE_INCOMPATIBLE", v.message, v.path);
  const bad = checkStateNumbers(state);
  if (bad !== null) return bad;
  const groupIds = cfg.groups.map((g) => g.id).sort();
  const stateIds = Object.keys(state.groups).sort();
  if (groupIds.length !== stateIds.length || groupIds.some((id, i) => id !== stateIds[i])) {
    return err("STATE_INCOMPATIBLE", "Grup pada state tidak sama dengan config", "state.groups");
  }
  const phaseIds = new Set(cfg.phases.map((p) => p.id));
  for (const key of Object.keys(state.lastGreensMs)) {
    if (!phaseIds.has(key)) return err("STATE_INCOMPATIBLE", `lastGreensMs memuat fase tak dikenal: ${key}`, "state.lastGreensMs");
  }
  if (state.lastPlan !== null) {
    for (const pid of cfg.order) {
      if (state.lastGreensMs[pid] === undefined) return err("STATE_INCOMPATIBLE", `lastGreensMs tidak memuat fase ${pid}`, "state.lastGreensMs");
    }
  }
  if (state.lastTimeMs !== null && obs.timeMs <= state.lastTimeMs && !clockWasReset(cfg, state, obs)) {
    return err("TIME_NOT_MONOTONIC", `timeMs ${obs.timeMs} tidak lebih besar dari panggilan sebelumnya ${state.lastTimeMs}`, "observation.timeMs");
  }
  if (sig.cycleIndex < state.cycleIndex && !controllerRestarted(state, sig)) {
    return err("SIGNAL_INVALID", `cycleIndex ${sig.cycleIndex} lebih kecil dari state ${state.cycleIndex}`, "signal.cycleIndex");
  }
  return null;
}

/** Jam pemanggil mundur melebihi staleAfterMs: bukan pesan terlambat, melainkan jam yang disetel ulang. */
export function clockWasReset(cfg: Config, state: State, obs: Observation): boolean {
  return state.lastTimeMs !== null && state.lastTimeMs - obs.timeMs > cfg.dataQuality.staleAfterMs;
}

/** cycleIndex mundur lebih dari satu siklus: bukan pesan terlambat, melainkan controller yang mulai ulang. */
export function controllerRestarted(state: State, sig: Signal): boolean {
  return state.cycleIndex - sig.cycleIndex > 1;
}
