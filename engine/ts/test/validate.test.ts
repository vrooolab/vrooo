import { test } from "node:test";
import assert from "node:assert/strict";
import { step } from "../src/step.ts";
import type { ErrorCode, StepRequest } from "../src/types.ts";
import { clone, exampleRequest, expectOk } from "./helpers.ts";

function expectRejected(req: StepRequest, code: ErrorCode, messageIncludes?: string) {
  const res = step(req);
  assert.equal(res.status, "rejected", `diharapkan ditolak dengan ${code}`);
  if (res.status === "rejected") {
    assert.equal(res.error.code, code, `${res.error.code}: ${res.error.message}`);
    assert.equal(res.safeAction, "useBasePlan");
    if (messageIncludes !== undefined) assert.ok(res.error.message.includes(messageIncludes), res.error.message);
  }
}

function mutated(fn: (r: StepRequest) => void): StepRequest {
  const r = clone(exampleRequest());
  fn(r);
  return r;
}

test("contoh asli diterima", () => {
  expectOk(step(exampleRequest()));
});

// ---- versi ----
test("versi: mayor 2 dan minor lebih baru ditolak; patch lebih baru diterima", () => {
  expectRejected(mutated((r) => (r.contractVersion = "2.0.0")), "CONTRACT_VERSION_UNSUPPORTED");
  expectRejected(mutated((r) => (r.contractVersion = "1.1.0")), "CONTRACT_VERSION_UNSUPPORTED");
  expectRejected(mutated((r) => (r.config.contractVersion = "x")), "CONTRACT_VERSION_UNSUPPORTED");
  expectRejected(mutated((r) => (r.observation.contractVersion = "0.9.0")), "CONTRACT_VERSION_UNSUPPORTED");
  expectOk(step(mutated((r) => (r.contractVersion = "1.0.7"))));
});

// ---- Config ----
test("SR-01: id ganda", () => {
  expectRejected(mutated((r) => (r.config.classes[1]!.id = "motorcycle")), "CONFIG_INVALID", "SR-01");
  expectRejected(mutated((r) => (r.config.groups[1]!.id = "N")), "CONFIG_INVALID", "SR-01");
  expectRejected(mutated((r) => (r.config.phases[1]!.id = "P1")), "CONFIG_INVALID", "SR-01");
  expectRejected(mutated((r) => (r.config.groups[0]!.lanes[1]!.id = "N1")), "CONFIG_INVALID", "SR-01");
});

test("SR-02: grup tak dikenal, grup tanpa fase, grup di dua fase", () => {
  expectRejected(mutated((r) => (r.config.phases[0]!.groups = ["X"])), "CONFIG_INVALID", "SR-02");
  expectRejected(mutated((r) => (r.config.phases[1]!.groups = ["N"])), "CONFIG_INVALID", "SR-02");
  expectRejected(mutated((r) => r.config.phases[0]!.groups.push("S")), "CONFIG_INVALID", "SR-02");
});

test("SR-03: order bukan permutasi", () => {
  expectRejected(mutated((r) => (r.config.order = ["P1", "P2", "P3"])), "CONFIG_INVALID", "SR-03");
  expectRejected(mutated((r) => (r.config.order = ["P1", "P1", "P3", "P4"])), "CONFIG_INVALID", "SR-03");
  expectRejected(mutated((r) => (r.config.order = ["P1", "P2", "P3", "PX"])), "CONFIG_INVALID", "SR-03");
});

test("SR-04: transisi melebihi siklus, siklus bukan kelipatan kuantum", () => {
  expectRejected(
    mutated((r) => r.config.phases.forEach((p) => (p.yellowMs = 30000))),
    "CONFIG_INVALID",
    "SR-04",
  );
  expectRejected(mutated((r) => (r.config.cycleMs = 120500)), "CONFIG_INVALID", "SR-04");
});

test("SR-05: baseline di luar batas, bukan kelipatan kuantum, batas kepadatan terbalik", () => {
  expectRejected(mutated((r) => (r.config.phases[0]!.baseGreenMs = 5000)), "CONFIG_INVALID", "SR-05");
  expectRejected(mutated((r) => (r.config.phases[0]!.greenMaxMs = 44500)), "CONFIG_INVALID", "SR-05");
  expectRejected(
    mutated((r) => {
      r.config.phases[0]!.greenMinDensityMs = 40000;
      r.config.phases[0]!.greenMaxDensityMs = 20000;
    }),
    "CONFIG_INVALID",
    "SR-05",
  );
});

test("SR-07: jumlah baseline bukan G_total", () => {
  expectRejected(mutated((r) => (r.config.phases[0]!.baseGreenMs = 30000)), "CONFIG_INVALID", "SR-07");
});

test("SR-08 dan SR-09", () => {
  expectRejected(mutated((r) => (r.config.density.exitEkv = 40)), "CONFIG_INVALID", "SR-08");
  expectRejected(mutated((r) => (r.config.demand.model = "queueArrivalV2")), "CONFIG_INVALID", "SR-09");
});

test("SR-06 dan SR-10: batas tidak layak pada mode kepadatan", () => {
  expectRejected(
    mutated((r) => r.config.phases.forEach((p) => (p.greenMinDensityMs = 30000))),
    "CONFIG_INFEASIBLE",
    "SR-10",
  );
  expectRejected(
    mutated((r) =>
      r.config.phases.forEach((p) => {
        p.greenMinDensityMs = 10000;
        p.greenMaxDensityMs = 20000;
      }),
    ),
    "CONFIG_INFEASIBLE",
    "SR-06",
  );
});

test("SR-10: batas fairness (kappa) membuat batas bawah melewati batas atas", () => {
  // kappa 0 berarti merah tidak boleh melebihi 0, jadi hijau minimum = C - Y = 117000 > greenMax
  expectRejected(mutated((r) => (r.config.fairness.kappa = 0)), "CONFIG_INFEASIBLE", "SR-10");
});

test("fitur belum diimplementasikan: hybrid dan gap-out", () => {
  expectRejected(mutated((r) => (r.config.hybrid.enabled = true)), "FEATURE_NOT_IMPLEMENTED");
  expectRejected(mutated((r) => (r.config.hybrid.gapOut.enabled = true)), "FEATURE_NOT_IMPLEMENTED");
});

// ---- Observation dan Signal ----
test("SR-11: grup dan kelas tak dikenal, interval kedatangan", () => {
  expectRejected(mutated((r) => (r.observation.groups[0]!.groupId = "X")), "OBSERVATION_INVALID", "SR-11");
  expectRejected(mutated((r) => r.observation.groups.pop()), "OBSERVATION_INVALID", "SR-11");
  expectRejected(mutated((r) => (r.observation.groups[1]!.groupId = "N")), "OBSERVATION_INVALID", "SR-11");
  expectRejected(mutated((r) => (r.observation.groups[0]!.queue.truck = 1)), "OBSERVATION_INVALID", "SR-11");
  expectRejected(mutated((r) => (r.observation.groups[0]!.arrivals.counts.bus = 1)), "OBSERVATION_INVALID", "SR-11");
  expectRejected(mutated((r) => (r.observation.groups[0]!.arrivals.toMs = 59000)), "OBSERVATION_INVALID", "SR-11");
  expectRejected(mutated((r) => (r.observation.groups[0]!.arrivals.toMs = 61000)), "OBSERVATION_INVALID", "SR-11");
});

test("SR-12: fase aktif tak dikenal", () => {
  expectRejected(mutated((r) => (r.signal.activePhaseId = "PX")), "SIGNAL_INVALID", "SR-12");
  expectRejected(mutated((r) => (r.signal.completedGreensMs = { PX: 1000 })), "SIGNAL_INVALID", "SR-12");
});

// ---- State ----
test("state: tidak cocok dengan config", () => {
  const warm = expectOk(step(exampleRequest()));
  const base = (): StepRequest => {
    const r = clone(exampleRequest());
    r.state = clone(warm.state);
    r.observation.timeMs = 61000;
    r.observation.groups.forEach((g) => {
      g.arrivals.fromMs = 60000;
      g.arrivals.toMs = 61000;
    });
    return r;
  };
  expectOk(step(base()));

  const missingGroup = base();
  delete missingGroup.state!.groups.W;
  expectRejected(missingGroup, "STATE_INCOMPATIBLE");

  const badVersion = base();
  badVersion.state!.contractVersion = "2.0.0";
  expectRejected(badVersion, "STATE_INCOMPATIBLE");

  const badPhase = base();
  badPhase.state!.lastGreensMs.PX = 1000;
  expectRejected(badPhase, "STATE_INCOMPATIBLE");

  const sameTime = base();
  sameTime.observation.timeMs = 60000;
  sameTime.observation.groups.forEach((g) => {
    g.arrivals.fromMs = 59000;
    g.arrivals.toMs = 60000;
  });
  expectRejected(sameTime, "TIME_NOT_MONOTONIC");

  const backwards = base();
  backwards.state!.cycleIndex = 5;
  backwards.signal.cycleIndex = 4;
  expectRejected(backwards, "SIGNAL_INVALID");
});
