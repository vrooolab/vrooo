// Tipe ini mencerminkan ../../../contracts/vrooo.contract.schema.json.
// Ditulis tangan untuk sementara. Saat kontrak berubah, perbarui keduanya.
// Hanya sintaks yang bisa dihapus (erasable): tanpa enum, namespace, atau parameter property.

export type ClassCounts = { [classId: string]: number };
export type MsById = { [id: string]: number };

export type Mode = "normal" | "highDensity";
export type Stage = "green" | "yellow" | "allRed";
export type PlanReason = "cycleStart" | "decisionPoint" | "gapOut" | "fallback";
export type DemandModel = "queueOnly" | "queueArrivalV1" | "queueArrivalV2";
export type AllocationRule = "proportionalToNeed" | "excessOverMinimum";
export type ErrorCode =
  | "CONTRACT_VERSION_UNSUPPORTED"
  | "CONFIG_INVALID"
  | "CONFIG_INFEASIBLE"
  | "OBSERVATION_INVALID"
  | "SIGNAL_INVALID"
  | "STATE_INCOMPATIBLE"
  | "TIME_NOT_MONOTONIC"
  | "FEATURE_NOT_IMPLEMENTED"
  | "INTERNAL_ERROR";

export interface Rejection {
  code: ErrorCode;
  message: string;
  path?: string;
}

// ---- Config ----

export interface VehicleClass {
  id: string;
  weight: number;
}

export interface Lane {
  id: string;
  signalFree?: boolean;
}

export interface Group {
  id: string;
  lanes: Lane[];
}

export interface Phase {
  id: string;
  groups: string[];
  greenMinMs: number;
  greenMaxMs: number;
  greenMinDensityMs?: number;
  greenMaxDensityMs?: number;
  baseGreenMs: number;
  yellowMs: number;
  allRedMs: number;
  pedestrianGreenMinMs?: number;
}

export interface Config {
  contractVersion: string;
  configId: string;
  intersectionId: string;
  cycleMs: number;
  quantumMs: number;
  classes: VehicleClass[];
  groups: Group[];
  phases: Phase[];
  order: string[];
  saturation: { headwayMs: number; startLostMs: number };
  demand: { model: DemandModel; rhoMax?: number; allocationRule: AllocationRule };
  arrival: { windowMs: number; tauMs: number };
  queue: { medianWindowMs: number };
  density: { enterEkv: number; exitEkv: number };
  fairness: { kappa: number; minGreenFraction?: number };
  hybrid: {
    enabled: boolean;
    decisionIntervalMs: number;
    maxStepMs: number;
    hysteresisMs: number;
    gapOut: { enabled: boolean; gapMs: number };
  };
  dataQuality: { staleAfterMs: number; recoverMs: number; maxQueueJumpEkv: number };
}

// ---- Observation dan Signal ----

export interface ObservationGroup {
  groupId: string;
  queue: ClassCounts;
  arrivals: { fromMs: number; toMs: number; counts: ClassCounts };
  valid: boolean;
  invalidReasons?: string[];
}

export interface Observation {
  contractVersion: string;
  timeMs: number;
  source: "camera" | "simulator" | "replay";
  groups: ObservationGroup[];
}

export interface Signal {
  contractVersion: string;
  cycleIndex: number;
  cycleElapsedMs: number;
  activePhaseId: string;
  stage: Stage;
  stageElapsedMs: number;
  completedGreensMs: MsById;
}

// ---- State ----

export interface QueueSample {
  timeMs: number;
  ekv: number;
}

export interface GroupState {
  lambdaHatEkvPerS: number | null;
  arrivalWindowStartMs: number | null;
  arrivalWindowEkv: number;
  queueSamples: QueueSample[];
  validSinceMs: number | null;
  invalidSinceMs: number | null;
}

export interface FallbackState {
  active: boolean;
  sinceMs: number | null;
  recoveringSinceMs: number | null;
}

export interface LastPlanMeta {
  plannedAtMs: number;
  reason: PlanReason;
  mode: Mode;
  fallback: boolean;
}

export interface State {
  contractVersion: string;
  engineVersion: string;
  cycleIndex: number;
  lastTimeMs: number | null;
  mode: Mode;
  fallback: FallbackState;
  groups: { [groupId: string]: GroupState };
  lastGreensMs: MsById;
  lastPlan: LastPlanMeta | null;
}

// ---- Plan, Diagnostics, Step ----

export interface PlanPhase {
  phaseId: string;
  greenMs: number;
  yellowMs: number;
  allRedMs: number;
  startOffsetMs: number;
  deltaFromBaseMs: number;
}

export interface Plan {
  contractVersion: string;
  cycleIndex: number;
  plannedAtMs: number;
  reason: PlanReason;
  mode: Mode;
  fallback: boolean;
  phases: PlanPhase[];
  groupRedMs: MsById;
}

export interface Diagnostics {
  groups: { groupId: string; queueEkv: number; arrivalRateHatEkvPerS: number }[];
  phases: { phaseId: string; requiredGreenMs: number; lowerBoundMs: number; upperBoundMs: number }[];
  notes?: string[];
}

export interface StepRequest {
  contractVersion: string;
  config: Config;
  state: State | null;
  observation: Observation;
  signal: Signal;
}

export interface StepOk {
  status: "ok";
  contractVersion: string;
  engineVersion: string;
  plan: Plan;
  state: State;
  diagnostics: Diagnostics;
}

export interface StepRejected {
  status: "rejected";
  contractVersion: string;
  engineVersion: string;
  error: Rejection;
  safeAction: "useBasePlan";
}

export type StepResponse = StepOk | StepRejected;
