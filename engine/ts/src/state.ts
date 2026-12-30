import type { Config, GroupState, Observation, Signal, State } from "./types.ts";
import { emaAlpha, toEkv } from "./demand.ts";
import { median, round6 } from "./num.ts";
import { clockWasReset } from "./validate.ts";
import { CONTRACT_VERSION, ENGINE_VERSION } from "./version.ts";

const MAX_QUEUE_SAMPLES = 120;

export function initState(cfg: Config, sig: Signal): State {
  const groups: { [id: string]: GroupState } = {};
  for (const g of cfg.groups) {
    groups[g.id] = {
      lambdaHatEkvPerS: null,
      arrivalWindowStartMs: null,
      arrivalWindowEkv: 0,
      queueSamples: [],
      validSinceMs: null,
      invalidSinceMs: null,
    };
  }
  return {
    contractVersion: CONTRACT_VERSION,
    engineVersion: ENGINE_VERSION,
    cycleIndex: sig.cycleIndex,
    lastTimeMs: null,
    mode: "normal",
    fallback: { active: false, sinceMs: null, recoveringSinceMs: null },
    groups,
    lastGreensMs: {},
    lastPlan: null,
  };
}

export interface IngestResult {
  state: State;
  dataGap: boolean;
  clockReset: boolean;
  invalidGroups: string[];
}

/**
 * Menyerap satu Observation ke State (tidak mengubah masukan).
 * - Sampel antrean untuk median (K2), pangkas ke medianWindowMs.
 * - Jendela kedatangan dan EMA lambda-hat (DV-03, DV-04).
 * - Kualitas data dan fallback (ODV 8): grup tidak valid, lonjakan (QC-03), celah data (QC-01).
 * - Jam yang disetel ulang diperlakukan seperti celah data, dan waktu lama di State dibuang.
 */
export function ingest(cfg: Config, prev: State, obs: Observation): IngestResult {
  const st = structuredClone(prev);
  const t = obs.timeMs;
  const clockReset = clockWasReset(cfg, prev, obs);
  const dataGap = st.lastTimeMs !== null && t - st.lastTimeMs > cfg.dataQuality.staleAfterMs;
  const byId = new Map(obs.groups.map((g) => [g.groupId, g] as const));
  const invalidGroups: string[] = [];

  for (const g of cfg.groups) {
    const og = byId.get(g.id)!;
    const gs = st.groups[g.id]!;

    if (dataGap || clockReset) {
      gs.queueSamples = [];
      gs.arrivalWindowStartMs = null;
      gs.arrivalWindowEkv = 0;
    }
    if (clockReset) {
      gs.validSinceMs = null;
      gs.invalidSinceMs = null;
    }
    const cutoff = t - cfg.queue.medianWindowMs;
    gs.queueSamples = gs.queueSamples.filter((s) => s.timeMs >= cutoff);

    const qEkv = toEkv(cfg, og.queue);
    const last = gs.queueSamples.length > 0 ? gs.queueSamples[gs.queueSamples.length - 1]! : undefined;
    const jump = og.valid && last !== undefined && Math.abs(qEkv - last.ekv) > cfg.dataQuality.maxQueueJumpEkv;
    const ok = og.valid && !jump;

    if (!ok) {
      invalidGroups.push(g.id);
      gs.invalidSinceMs = gs.invalidSinceMs ?? t;
      gs.validSinceMs = null;
      gs.arrivalWindowStartMs = null;
      gs.arrivalWindowEkv = 0;
      continue;
    }

    gs.validSinceMs = gs.validSinceMs ?? t;
    gs.invalidSinceMs = null;
    gs.queueSamples.push({ timeMs: t, ekv: qEkv });
    if (gs.queueSamples.length > MAX_QUEUE_SAMPLES) gs.queueSamples.shift();

    const aEkv = toEkv(cfg, og.arrivals.counts);
    if (gs.arrivalWindowStartMs === null) {
      gs.arrivalWindowStartMs = og.arrivals.fromMs;
      gs.arrivalWindowEkv = aEkv;
    } else {
      gs.arrivalWindowEkv = round6(gs.arrivalWindowEkv + aEkv);
    }
    const dt = og.arrivals.toMs - gs.arrivalWindowStartMs;
    if (dt >= cfg.arrival.windowMs) {
      const lam = gs.arrivalWindowEkv / (dt / 1000);
      if (gs.lambdaHatEkvPerS === null) {
        gs.lambdaHatEkvPerS = round6(lam);
      } else {
        const alpha = emaAlpha(dt, cfg.arrival.tauMs);
        gs.lambdaHatEkvPerS = round6(alpha * lam + (1 - alpha) * gs.lambdaHatEkvPerS);
      }
      gs.arrivalWindowStartMs = og.arrivals.toMs;
      gs.arrivalWindowEkv = 0;
    }
  }

  // Fallback (ODV 8): aktif bila ada grup tidak valid, celah data, atau jam disetel ulang. Keluar setelah recoverMs data valid.
  const anyInvalid = invalidGroups.length > 0 || dataGap || clockReset;
  const fb = st.fallback;
  if (anyInvalid) {
    if (!fb.active || clockReset) fb.sinceMs = t;
    fb.active = true;
    fb.recoveringSinceMs = null;
  } else if (fb.active) {
    fb.recoveringSinceMs = fb.recoveringSinceMs ?? t;
    if (t - fb.recoveringSinceMs >= cfg.dataQuality.recoverMs) {
      fb.active = false;
      fb.sinceMs = null;
      fb.recoveringSinceMs = null;
    }
  }

  st.lastTimeMs = t;
  return { state: st, dataGap, clockReset, invalidGroups };
}

/** N_i: median sampel antrean dalam jendela (K2). 0 bila belum ada sampel. */
export function groupQueueEkv(st: State, groupId: string): number {
  return round6(median(st.groups[groupId]!.queueSamples.map((s) => s.ekv)));
}
