import type {
  Config,
  Diagnostics,
  Mode,
  MsById,
  PlanReason,
  Rejection,
  Signal,
  State,
  StepRejected,
  StepRequest,
  StepResponse,
} from "./types.ts";
import { allocateGreens } from "./allocate.ts";
import { greenBudget, phaseBounds } from "./bounds.ts";
import { requiredGreenMs, selectMode } from "./demand.ts";
import { planProblems } from "./invariants.ts";
import { round6, sum } from "./num.ts";
import { buildPlan } from "./plan.ts";
import { groupQueueEkv, ingest, initState } from "./state.ts";
import {
  checkSupportedFeatures,
  checkVersion,
  controllerRestarted,
  validateConfig,
  validateObservation,
  validateSignal,
  validateState,
} from "./validate.ts";
import { CONTRACT_VERSION, ENGINE_VERSION } from "./version.ts";

function rejected(error: Rejection): StepRejected {
  return { status: "rejected", contractVersion: CONTRACT_VERSION, engineVersion: ENGINE_VERSION, error, safeAction: "useBasePlan" };
}

function isRejection(x: Decision | Rejection): x is Rejection {
  return "code" in x;
}

interface Decision {
  greens: MsById;
  reason: PlanReason;
  fallback: boolean;
  mode: Mode;
  /** true bila keputusan adaptif, sehingga mode histeresis di State ikut diperbarui. */
  adaptive: boolean;
  phasesDiag: Diagnostics["phases"];
  notes: string[];
}

/**
 * Satu panggilan engine. Fungsi murni: tidak membaca jam, berkas, atau jaringan,
 * dan tidak pernah melempar. Kesalahan dikembalikan sebagai StepRejected.
 * Struktur masukan dianggap sudah divalidasi terhadap JSON Schema oleh pemanggil. Angkanya diperiksa ulang di sini
 * (numbers.ts), dan rencana yang melanggar invarian PL-01 sampai PL-09 tidak pernah dikembalikan.
 */
export function step(req: StepRequest): StepResponse {
  try {
    return run(req);
  } catch (e) {
    return rejected({ code: "INTERNAL_ERROR", message: e instanceof Error ? e.message : String(e) });
  }
}

function run(req: StepRequest): StepResponse {
  const cfg = req.config;
  const obs = req.observation;
  const sig = req.signal;
  const prev = req.state;

  const versions: Array<[string, string]> = [
    [req.contractVersion, "contractVersion"],
    [cfg.contractVersion, "config.contractVersion"],
    [obs.contractVersion, "observation.contractVersion"],
    [sig.contractVersion, "signal.contractVersion"],
  ];
  for (const [v, path] of versions) {
    const r = checkVersion(v, path);
    if (r !== null) return rejected(r);
  }

  const problem =
    validateConfig(cfg) ??
    checkSupportedFeatures(cfg) ??
    validateObservation(cfg, obs) ??
    validateSignal(cfg, sig) ??
    (prev !== null ? validateState(cfg, prev, obs, sig) : null);
  if (problem !== null) return rejected(problem);

  const ing = ingest(cfg, prev ?? initState(cfg, sig), obs);
  const st = ing.state;
  const notes: string[] = [];
  if (ing.dataGap) notes.push("Celah data: jarak antar observasi melebihi dataQuality.staleAfterMs.");
  if (ing.clockReset) notes.push(`Jam mundur dari ${prev!.lastTimeMs} ke ${obs.timeMs}: dianggap disetel ulang, sampel lama dibuang.`);
  if (ing.invalidGroups.length > 0) notes.push(`Grup tidak valid pada tick ini: ${ing.invalidGroups.join(", ")}.`);

  if (prev !== null && controllerRestarted(prev, sig)) {
    // Rencana lama milik siklus sebelum controller mulai ulang. Lanjut seperti cold start.
    st.lastPlan = null;
    st.lastGreensMs = {};
    notes.push(`cycleIndex mundur dari ${prev.cycleIndex} ke ${sig.cycleIndex}: controller dianggap mulai ulang.`);
  }

  const needsPlan = st.lastPlan === null || sig.cycleIndex !== st.cycleIndex;
  let phasesDiag: Diagnostics["phases"] = [];
  if (needsPlan) {
    const d = decide(cfg, st, sig);
    if (isRejection(d)) return rejected(d);
    st.cycleIndex = sig.cycleIndex;
    st.lastGreensMs = d.greens;
    if (d.adaptive) st.mode = d.mode;
    st.lastPlan = { plannedAtMs: obs.timeMs, reason: d.reason, mode: d.mode, fallback: d.fallback };
    phasesDiag = d.phasesDiag;
    notes.push(...d.notes);
  } else {
    notes.push("Tidak ada perencanaan pada tick ini. Rencana yang sudah diputuskan dikembalikan.");
  }
  st.contractVersion = CONTRACT_VERSION;
  st.engineVersion = ENGINE_VERSION;

  const plan = buildPlan(cfg, st);
  const broken = planProblems(cfg, plan);
  if (broken.length > 0) {
    const detail = broken.join("; ");
    if (needsPlan) return rejected({ code: "INTERNAL_ERROR", message: `Rencana baru melanggar invarian: ${detail}` });
    return rejected({
      code: "STATE_INCOMPATIBLE",
      message: `Rencana siklus berjalan tidak cocok dengan config. Config hanya boleh berganti di batas siklus: ${detail}`,
      path: "state.lastGreensMs",
    });
  }

  const diagnostics: Diagnostics = {
    groups: cfg.groups.map((g) => ({
      groupId: g.id,
      queueEkv: groupQueueEkv(st, g.id),
      arrivalRateHatEkvPerS: round6(st.groups[g.id]!.lambdaHatEkvPerS ?? 0),
    })),
    phases: phasesDiag,
  };
  if (notes.length > 0) diagnostics.notes = notes;

  return {
    status: "ok",
    contractVersion: CONTRACT_VERSION,
    engineVersion: ENGINE_VERSION,
    plan,
    state: st,
    diagnostics,
  };
}

/** Keputusan perencanaan untuk siklus baru. */
function decide(cfg: Config, st: State, sig: Signal): Decision | Rejection {
  // Cold start di tengah siklus: engine tidak tahu apa yang sudah berjalan. Pakai baseline sampai siklus berikutnya.
  if (st.lastPlan === null && sig.cycleElapsedMs > 0) {
    return baselineDecision(cfg, "cycleStart", false, [
      "Cold start di tengah siklus: rencana baseline sampai siklus berikutnya. Controller mengabaikan fase yang sudah selesai.",
    ]);
  }
  if (st.fallback.active) {
    return baselineDecision(cfg, "fallback", true, ["Fallback aktif: memakai baseGreenMs."]);
  }
  return adaptiveDecision(cfg, st);
}

function baselineDecision(cfg: Config, reason: PlanReason, fallback: boolean, notes: string[]): Decision {
  const greens: MsById = {};
  const phasesDiag: Diagnostics["phases"] = [];
  const byId = new Map(cfg.phases.map((p) => [p.id, p] as const));
  for (const pid of cfg.order) {
    const p = byId.get(pid)!;
    const b = phaseBounds(cfg, p, "normal");
    greens[pid] = p.baseGreenMs;
    phasesDiag.push({ phaseId: pid, requiredGreenMs: p.baseGreenMs, lowerBoundMs: b.lo, upperBoundMs: b.hi });
  }
  return { greens, reason, fallback, mode: "normal", adaptive: false, phasesDiag, notes };
}

function adaptiveDecision(cfg: Config, st: State): Decision | Rejection {
  const byId = new Map(cfg.phases.map((p) => [p.id, p] as const));

  const nByGroup = new Map<string, number>();
  let nTotal = 0;
  for (const g of cfg.groups) {
    const n = groupQueueEkv(st, g.id);
    nByGroup.set(g.id, n);
    nTotal += n;
  }
  const mode = selectMode(cfg, st.mode, round6(nTotal));

  // T_p: perkiraan waktu menuju hijau memakai rencana baseline (menghindari ketergantungan melingkar).
  const toGreen = new Map<string, number>();
  let acc = 0;
  for (const pid of cfg.order) {
    const p = byId.get(pid)!;
    toGreen.set(pid, acc);
    acc += p.baseGreenMs + p.yellowMs + p.allRedMs;
  }

  const lo: number[] = [];
  const hi: number[] = [];
  const req: number[] = [];
  const base: number[] = [];
  const phasesDiag: Diagnostics["phases"] = [];
  for (const pid of cfg.order) {
    const p = byId.get(pid)!;
    const b = phaseBounds(cfg, p, mode);
    const r = requiredGreenMs(cfg, {
      queueEkv: p.groups.map((gid) => nByGroup.get(gid)!),
      lambdaHat: p.groups.map((gid) => st.groups[gid]!.lambdaHatEkvPerS ?? 0),
      toGreenMs: toGreen.get(pid)!,
      upperMs: b.hi,
    });
    lo.push(b.lo);
    hi.push(b.hi);
    req.push(r);
    base.push(p.baseGreenMs);
    phasesDiag.push({ phaseId: pid, requiredGreenMs: round6(r), lowerBoundMs: b.lo, upperBoundMs: b.hi });
  }

  const total = greenBudget(cfg);
  if (sum(lo) > total || sum(hi) < total) {
    return { code: "CONFIG_INFEASIBLE", message: `Batas mode ${mode} tidak layak terhadap G_total ${total}`, path: "config.phases" };
  }
  const alloc = allocateGreens(cfg.demand.allocationRule, lo, hi, req, base, total, cfg.quantumMs);
  if (alloc === null) {
    return { code: "CONFIG_INFEASIBLE", message: "Tidak ada alokasi yang memenuhi semua batas", path: "config.phases" };
  }

  const greens: MsById = {};
  cfg.order.forEach((pid, i) => {
    greens[pid] = alloc.greens[i]!;
  });

  const notes: string[] = [];
  const noLambda = cfg.groups.filter((g) => st.groups[g.id]!.lambdaHatEkvPerS === null).map((g) => g.id);
  if (noLambda.length > 0) notes.push(`lambdaHat belum tersedia untuk ${noLambda.join(", ")}; diperlakukan 0.`);
  if (alloc.baselineShape) {
    notes.push("Tidak ada fase yang membutuhkan lebih dari minimumnya; memakai bentuk baseline.");
  } else if (alloc.scale !== null) {
    notes.push(`Aturan proportionalToNeed, pengali s = ${round6(alloc.scale)}.`);
  } else {
    notes.push(`Aturan ${cfg.demand.allocationRule}.`);
  }
  if (mode === "highDensity") notes.push("Mode kepadatan tinggi aktif.");

  return { greens, reason: "cycleStart", fallback: false, mode, adaptive: true, phasesDiag, notes };
}
