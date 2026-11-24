import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { step } from "../src/step.ts";
import type { StepRequest, StepResponse } from "../src/types.ts";
import { CONTRACTS_DIR, diffApprox, loadJson, planProblems } from "./helpers.ts";

function compare(label: string, request: StepRequest, expected: StepResponse) {
  const actual = step(request);
  const diff = diffApprox(actual, expected);
  assert.equal(diff, null, `${label}: ${diff}`);
  if (actual.status === "ok") {
    assert.deepEqual(planProblems(request.config, actual.plan), [], label);
  }
}

test("contoh cold start di contracts/examples sama dengan keluaran engine", () => {
  compare(
    "examples/step",
    loadJson<StepRequest>("examples/step-request.example.json"),
    loadJson<StepResponse>("examples/step-response.example.json"),
  );
});

const names = readdirSync(CONTRACTS_DIR + "golden")
  .filter((f) => f.endsWith(".request.json"))
  .map((f) => f.replace(/\.request\.json$/, ""))
  .sort();

test("ada golden vectors", () => {
  assert.ok(names.length >= 9, `hanya ${names.length} kasus golden`);
});

for (const name of names) {
  test(`golden: ${name}`, () => {
    compare(
      name,
      loadJson<StepRequest>(`golden/${name}.request.json`),
      loadJson<StepResponse>(`golden/${name}.response.json`),
    );
  });
}

test("golden: status yang diharapkan per kasus", () => {
  const status = (n: string) => loadJson<StepResponse>(`golden/${n}.response.json`);
  assert.equal(status("warm-start-next-cycle").status, "ok");
  const fb = status("fallback-group-invalid");
  assert.ok(fb.status === "ok" && fb.plan.fallback && fb.plan.reason === "fallback");
  const hd = status("cold-start-high-density");
  assert.ok(hd.status === "ok" && hd.plan.mode === "highDensity");
  const infeasible = status("rejected-config-infeasible");
  assert.ok(infeasible.status === "rejected" && infeasible.error.code === "CONFIG_INFEASIBLE");
  const time = status("rejected-time-not-monotonic");
  assert.ok(time.status === "rejected" && time.error.code === "TIME_NOT_MONOTONIC");
  const mid = status("mid-cycle-committed-plan");
  assert.ok(mid.status === "ok" && mid.diagnostics.phases.length === 0);
});
