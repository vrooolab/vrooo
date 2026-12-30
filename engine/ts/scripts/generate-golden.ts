// Membangkitkan golden test vectors di contracts/golden dan memperbarui
// contracts/examples/step-response.example.json dari keluaran engine TypeScript referensi.
//
// Pemakaian (dari engine/ts):  node scripts/generate-golden.ts
//
// Golden vectors adalah pasangan <nama>.request.json dan <nama>.response.json.
// Implementasi lain (mis. Rust) harus menghasilkan response yang sama untuk request yang sama:
// bilangan bulat persis sama, bilangan pecahan dengan toleransi relatif 1e-9.
import { mkdirSync, writeFileSync } from "node:fs";
import { step } from "../src/step.ts";
import type { State, StepRequest } from "../src/types.ts";
import { CONTRACTS_DIR, clone, exampleRequest, makeObservation, makeSignal } from "../test/helpers.ts";

const GOLDEN_DIR = CONTRACTS_DIR + "golden/";
mkdirSync(GOLDEN_DIR, { recursive: true });

function write(path: string, value: unknown) {
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n", "utf8");
}

const cases: Array<{ name: string; request: StepRequest }> = [];

// ---- urutan tick deterministik untuk kasus warm start ----
const cfg = clone(exampleRequest().config);
let state: State | null = null;
const saved = new Map<number, StepRequest>();
for (let k = 0; k <= 120; k++) {
  const t = 60000 + 1000 * k;
  const observation = makeObservation(cfg, t, {
    N: { queue: { motorcycle: 12 + (k % 7), car: 8, heavy: 3 }, arrivals: { motorcycle: 1, car: k % 2 } },
    S: { queue: { motorcycle: 8 + (k % 5), car: 5, heavy: 1 }, arrivals: { motorcycle: k % 2 } },
    E: { queue: { motorcycle: 3, car: 2 }, arrivals: k % 3 === 0 ? { car: 1 } : {} },
    W: { queue: { motorcycle: 2, car: 1 }, arrivals: k % 5 === 0 ? { motorcycle: 1 } : {} },
  });
  const request: StepRequest = {
    contractVersion: "1.0.0",
    config: cfg,
    state: state === null ? null : clone(state),
    observation,
    signal: makeSignal(cfg, Math.floor(k / 120), (k % 120) * 1000),
  };
  if (k === 30 || k === 120) saved.set(k, clone(request));
  const res = step(request);
  if (res.status !== "ok") throw new Error(`urutan tick gagal pada k=${k}: ${res.error.message}`);
  state = res.state;
}

const cycleStart = saved.get(120)!;
const midCycle = saved.get(30)!;

cases.push({ name: "warm-start-next-cycle", request: clone(cycleStart) });
cases.push({ name: "mid-cycle-committed-plan", request: clone(midCycle) });

{
  const r = clone(cycleStart);
  const s = r.observation.groups.find((g) => g.groupId === "S")!;
  s.valid = false;
  s.invalidReasons = ["noDetection"];
  cases.push({ name: "fallback-group-invalid", request: r });
}
{
  const r = clone(cycleStart);
  r.config.demand.model = "queueArrivalV2";
  r.config.demand.rhoMax = 0.9;
  cases.push({ name: "model-v2-saturated", request: r });
}
{
  const r = clone(midCycle);
  const lastTime = r.state!.lastTimeMs!;
  r.observation = makeObservation(r.config, lastTime, {});
  cases.push({ name: "rejected-time-not-monotonic", request: r });
}

// ---- kasus cold start berbasis contoh ----
{
  const r = clone(exampleRequest());
  r.observation.groups.find((g) => g.groupId === "N")!.queue = { motorcycle: 60, car: 30, heavy: 6 };
  r.observation.groups.find((g) => g.groupId === "S")!.queue = { motorcycle: 20, car: 10, heavy: 2 };
  cases.push({ name: "cold-start-high-density", request: r });
}
{
  const r = clone(exampleRequest());
  r.config.phases.forEach((p) => (p.greenMinDensityMs = 30000));
  cases.push({ name: "rejected-config-infeasible", request: r });
}
{
  const r = clone(exampleRequest());
  r.config.demand.allocationRule = "excessOverMinimum";
  cases.push({ name: "rule-excess-over-minimum", request: r });
}
{
  const r = clone(exampleRequest());
  r.signal = makeSignal(r.config, 3, 30000);
  cases.push({ name: "cold-start-mid-cycle", request: r });
}


// ---- pemulihan dan penolakan masukan rusak ----
{
  // Jam pemanggil disetel ulang di tengah siklus: rencana berjalan tetap, fallback aktif, waktu lama dibuang.
  const r = clone(midCycle);
  r.observation = makeObservation(r.config, 5000, { N: { queue: { car: 6 } }, S: { queue: { car: 4 } } });
  cases.push({ name: "clock-reset-mid-cycle", request: r });
}
{
  // Controller mulai ulang (cycleIndex kembali ke 0) dengan State yang dipulihkan.
  const r = clone(cycleStart);
  r.state!.cycleIndex = 500;
  r.signal = makeSignal(r.config, 0, 30000);
  cases.push({ name: "controller-restart-mid-cycle", request: r });
}
{
  const r = clone(midCycle);
  r.config.cycleMs += 20000;
  r.config.phases[0]!.baseGreenMs += 20000;
  r.config.phases[0]!.greenMaxMs += 20000;
  cases.push({ name: "rejected-config-changed-mid-cycle", request: r });
}
{
  const r = clone(exampleRequest());
  r.config.phases[0]!.pedestrianGreenMinMs = 30000;
  cases.push({ name: "rejected-pedestrian-over-baseline", request: r });
}

for (const c of cases) {
  write(`${GOLDEN_DIR}${c.name}.request.json`, c.request);
  write(`${GOLDEN_DIR}${c.name}.response.json`, step(c.request));
}

// Contoh cold start di contracts/examples adalah golden vector juga.
write(CONTRACTS_DIR + "examples/step-response.example.json", step(exampleRequest()));

console.log(`Menulis ${cases.length} kasus golden ke ${GOLDEN_DIR} dan memperbarui examples/step-response.example.json`);
