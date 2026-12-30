import type { Plan } from "../../../../engine/ts/src/index.ts";
import { EngineController, FixedController } from "../../../../simulator/src/controllers.ts";
import { LiveSimulation } from "../../../../simulator/src/live.ts";
import { hashSeed, lognormalMean1, makeRng } from "../../../../simulator/src/rng.ts";
import { DEFAULT_TRAFFIC } from "../../../../simulator/src/scenarios.ts";
import { buildSetup, RECOMMENDED } from "../../../../simulator/src/setup.ts";
import type { Setup } from "../../../../simulator/src/setup.ts";
import type { GroupSim } from "../../../../simulator/src/traffic.ts";
import type { Scenario, TrafficParams, Vehicle } from "../../../../simulator/src/types.ts";
import type { GroupRecording, Track } from "./recording.ts";
import { CRUISE, EXIT_M, SAMPLE_MS, SMOOTH, endMs, followOf, laneSide, motionOf, sample, sizeOf, smooth, spacing } from "./trajectory.ts";
import type { Path } from "./trajectory.ts";

/**
 * Dua persimpangan yang berjalan langsung dan menerima kendaraan kapan saja.
 *
 * Yang menentukan lampu dan waktu lepas tetap `LiveSimulation` dan engine, sama seperti halaman lain. Skenarionya kosong;
 * tiap kendaraan baru disalin ke kedua sisi, dengan jenis, waktu datang, dan headway yang sama.
 *
 * Simulator dijalankan sedikit di depan waktu yang tampil (`LEAD_MS`). Rencana hijau tetap sepanjang satu siklus dan antrean
 * FIFO, jadi waktu lepas di siklus berjalan bisa dihitung pasti. Hanya kendaraan yang belum kebagian giliran yang lintasannya
 * disusun ulang di awal siklus berikutnya, dan perubahannya selalu jatuh sesudah waktu yang tampil.
 */

/** Jangkauan jendela penghalus ditambah satu sampel, supaya lintasan yang sudah tampil tidak pernah berubah. */
export const LEAD_MS = (2 * SMOOTH + 1) * SAMPLE_MS;
/** Waktu tempuh dari titik masuk ke ekor antrean. Lebih pendek dari bawaan supaya kendaraan muncul di dekat simpang. */
export const TRAVEL_MS = 4000;
export const GREEN_LIMITS = { min: 8, max: 60 };
const TRAFFIC: TrafficParams = { ...DEFAULT_TRAFFIC, travelMs: TRAVEL_MS };
const DURATION_MS = 24 * 3_600_000;
const TRANSITION_MS = TRAFFIC.yellowMs + TRAFFIC.allRedMs;
/** Bila ujung jalan sedang terisi, kendaraan baru menunggu masuk paling lama selama ini. */
const MAX_ENTRY_WAIT_MS = 25_000;
/** Laju tertinggi saat mengejar jarak yang tertinggal (m per sampel). */
const MAX_STEP = (CRUISE * 1.4 * SAMPLE_MS) / 1000;

export type ClassId = "motorcycle" | "car" | "heavy";

export interface WorldOptions {
  arms: string[];
  /** Hijau lampu tetap tiap arah (detik), sejajar dengan `arms`. Panjang siklus kedua lampu mengikuti jumlahnya. */
  greensS: number[];
  /** Panjang jalan di hulu garis berhenti (m). Antrean yang sampai ke ujungnya menolak kendaraan baru. */
  roadM: number;
  seed?: number;
}

interface Planned {
  /** Lintasan sebelum dihaluskan. */
  raw: { startMs: number; x: number[] };
  leaders: number[];
  /** Waktu lepas, atau Infinity bila belum kebagian giliran. Sekali terisi tidak berubah lagi. */
  departMs: number;
}

/** Config engine dengan pembagian lampu tetap pilihan pengguna sebagai rencana dasarnya. */
export function setupFor(arms: string[], greensS: number[]): { scenario: Scenario; setup: Setup } {
  const mean = Object.fromEntries(arms.map((a) => [a, 900 / arms.length]));
  const scenario: Scenario = { name: "playground", description: "", durationMs: DURATION_MS, warmupMs: 0, groups: arms, rateEkvPerHour: () => 0, meanEkvPerHour: mean };
  const setup = buildSetup(scenario, { traffic: TRAFFIC, ...RECOMMENDED });
  const cfg = setup.engineConfig;
  const greens = greensS.map((g) => Math.round(g) * 1000);
  const total = greens.reduce((a, b) => a + b, 0);
  cfg.cycleMs = total + arms.length * TRANSITION_MS;
  cfg.phases.forEach((p, i) => {
    p.baseGreenMs = greens[i]!;
    p.greenMaxMs = total - (arms.length - 1) * p.greenMinMs;
  });
  return { scenario, setup };
}

/** Sebelum lintasan pendahulu dimulai, anggap ia datang dengan laju jelajah. */
function leadAt(p: Path, t: number): number {
  return t < p.startMs ? p.x[0]! + (CRUISE * (p.startMs - t)) / 1000 : sample(p, t);
}

const GONE = -EXIT_M;

export class WorldSide {
  readonly track: Track;
  readonly sim: LiveSimulation;
  private planned: Planned[][];
  private plan: Plan | null = null;

  constructor(engine: boolean, o: WorldOptions) {
    const { scenario, setup } = setupFor(o.arms, o.greensS);
    const cfg = setup.engineConfig;
    this.sim = new LiveSimulation({
      scenario,
      traffic: TRAFFIC,
      setup,
      controller: engine ? new EngineController("Adaptif", cfg) : new FixedController("Tetap", cfg, cfg.phases.map((p) => p.baseGreenMs)),
      seed: 1,
    });
    this.planned = o.arms.map(() => []);
    this.track = {
      engine,
      cycleMs: cfg.cycleMs,
      phaseGroups: Object.fromEntries(cfg.phases.map((p) => [p.id, p.groups])),
      plans: [],
      groups: this.sim.groups.map((g): GroupRecording => ({ id: g.id, vehicles: g.vehicles, paths: [] })),
    };
  }

  /** Menjalankan simulator sampai melewati `untilMs`. */
  run(untilMs: number): void {
    while (this.sim.timeMs <= untilMs && !this.sim.finished) {
      const t = this.sim.timeMs;
      this.sim.step();
      if (this.sim.currentPlan === this.plan) continue;
      this.plan = this.sim.currentPlan;
      this.track.plans.push(this.plan!);
      this.track.groups.forEach((_, g) => this.replan(g, t));
    }
  }

  /** Akhir lintasan yang perlu disusun: siklus ini ditambah jangkauan sampai rencana berikutnya terbaca. */
  horizon(): number {
    return this.track.plans.length * this.track.cycleMs + 2 * LEAD_MS;
  }

  /** Waktu lepas di siklus berjalan, dengan aturan yang sama dengan `advanceGroup`. */
  private predict(gi: number): void {
    const g: GroupSim = this.sim.groups[gi]!;
    const pp = this.plan!.phases.find((p) => this.track.phaseGroups[p.phaseId]!.includes(g.id))!;
    const startMs = (this.track.plans.length - 1) * this.track.cycleMs + pp.startOffsetMs;
    const end = startMs + pp.greenMs + Math.min(TRAFFIC.extensionMs, pp.yellowMs + pp.allRedMs);
    let last = Math.max(g.lastDepartureMs, startMs + TRAFFIC.startLostMs);
    const list = this.planned[gi]!;
    for (let i = 0; i < list.length; i++) {
      const [p, v] = [list[i]!, g.vehicles[i]!];
      if (p.departMs === Infinity) {
        const ready = Math.max(v.reachMs, last + v.headwayMs);
        // Jendela yang sudah lewat tidak bisa dipakai lagi.
        if (ready > end || ready < this.sim.timeMs - this.sim.stepMs) return;
        p.departMs = ready;
      }
      last = Math.max(last, p.departMs);
    }
  }

  /** Menyusun ulang lintasan mulai waktu `from` untuk kendaraan yang waktu lepasnya belum pasti. */
  private replan(gi: number, from: number, first = 0): void {
    const list = this.planned[gi]!;
    const open = list.map((p, i) => i >= first && p.departMs === Infinity);
    this.predict(gi);
    open.forEach((is, i) => is && this.extend(gi, i, from));
  }

  private extend(gi: number, i: number, from: number): void {
    const { vehicles, paths } = this.track.groups[gi]!;
    const list = this.planned[gi]!;
    const [p, v] = [list[i]!, vehicles[i]!];
    const { raw } = p;
    const follow = p.leaders
      .filter((k) => list[k]!.raw.x.length > 0)
      .map((k) => ({ ...followOf(v, p.departMs, vehicles[k]!, list[k]!.departMs, list[k]!.raw as unknown as Path, this.track.cycleMs), fromMs: raw.startMs }));
    const xAt = motionOf(v, p.departMs, follow, leadAt);
    raw.x.length = Math.min(raw.x.length, Math.max(0, Math.ceil((from - raw.startMs) / SAMPLE_MS)));
    const horizon = this.horizon();
    for (let t = raw.startMs + raw.x.length * SAMPLE_MS; t <= horizon; t += SAMPLE_MS) {
      const before = raw.x.at(-1);
      const x = xAt(t);
      raw.x.push(before === undefined ? x : Math.max(before - MAX_STEP, Math.min(before, x)));
      if (raw.x.at(-1)! < GONE) break;
    }
    paths[i] = { startMs: raw.startMs, x: smooth(Float32Array.from(raw.x), (CRUISE * SAMPLE_MS) / 1000) };
  }

  /** Kendaraan terakhir di sisi lajur yang dipakai `v`. */
  private leadersOf(gi: number, v: Vehicle): number[] {
    const { vehicles } = this.track.groups[gi]!;
    const side = laneSide(v);
    const found = new Set<number>();
    for (const want of side === 0 ? [-1, 1] : [side]) {
      for (let i = vehicles.length - 1; i >= 0; i--) {
        const s = laneSide(vehicles[i]!);
        if (s !== 0 && s !== want) continue;
        found.add(i);
        break;
      }
    }
    return [...found];
  }

  /** Jarak ekor antrean dari garis berhenti saat `v` akan muncul (m). */
  tailFor(gi: number, v: Vehicle): number {
    const { vehicles } = this.track.groups[gi]!;
    let tail = 0;
    for (const i of this.leadersOf(gi, v)) tail = Math.max(tail, leadAt(this.planned[gi]![i]!.raw as unknown as Path, v.arrivalMs - LEAD_MS) + spacing(vehicles[i]!, v));
    return tail;
  }

  add(gi: number, v: Vehicle): void {
    const group = this.track.groups[gi]!;
    const leaders = this.leadersOf(gi, v);
    // Array ini juga milik simulator, jadi kendaraannya ikut terbaca di langkah berikutnya.
    group.vehicles.push(v);
    group.paths.push(null);
    const startMs = Math.ceil((v.arrivalMs - LEAD_MS) / SAMPLE_MS) * SAMPLE_MS;
    this.planned[gi]!.push({ raw: { startMs, x: [] }, leaders, departMs: Infinity });
    this.replan(gi, startMs, group.vehicles.length - 1);
  }

  /** Melepas lintasan kendaraan yang sudah keluar, supaya memori tidak terus bertambah. */
  prune(t: number): void {
    this.track.groups.forEach((g, gi) =>
      g.paths.forEach((p, i) => {
        if (p === null || endMs(p) > t || this.planned[gi]![i]!.raw.x.at(-1)! >= GONE) return;
        g.paths[i] = null;
        const { raw } = this.planned[gi]![i]!;
        // Sampel terakhir cukup: pengikutnya hanya perlu tahu pendahulunya sudah jauh.
        raw.startMs += (raw.x.length - 1) * SAMPLE_MS;
        raw.x = [raw.x.at(-1)!];
      }),
    );
  }
}

/** Rata-rata dan jumlah tunggu semua kendaraan yang sudah sampai di antrean, termasuk yang masih menunggu. */
export interface WaitSummary {
  vehicles: number;
  passed: number;
  waiting: number;
  meanS: number;
  maxS: number;
}

export class LiveWorld {
  readonly arms: string[];
  /** [lampu tetap, lampu adaptif] */
  readonly sides: [WorldSide, WorldSide];
  readonly cycleMs: number;
  /** Waktu yang sedang tampil (ms). */
  now = 0;
  private roadM: number;
  private rand: () => number;
  private nextId = 0;
  private nextFlow: number[];
  /** Laju arus otomatis tiap arah (kendaraan per jam). */
  private flow = 0;
  private prunedAt = 0;

  constructor(o: WorldOptions) {
    this.arms = o.arms;
    this.roadM = o.roadM;
    this.rand = makeRng(hashSeed(o.seed ?? 1, 5, 7919));
    this.sides = [new WorldSide(false, o), new WorldSide(true, o)];
    this.cycleMs = this.sides[0].track.cycleMs;
    this.nextFlow = o.arms.map(() => Infinity);
    this.run();
  }

  private run(): void {
    for (const s of this.sides) s.run(this.now + LEAD_MS);
  }

  advance(ms: number): void {
    this.now += ms;
    this.arms.forEach((arm, i) => {
      while (this.nextFlow[i]! <= this.now) {
        this.spawn(arm, this.randomClass());
        this.nextFlow[i]! += this.gap();
      }
    });
    this.run();
    if (this.now - this.prunedAt > 10_000) {
      this.prunedAt = this.now;
      for (const s of this.sides) s.prune(this.now);
    }
  }

  private gap(): number {
    return (-Math.log(1 - this.rand()) * 3_600_000) / this.flow;
  }

  /** Kendaraan acak yang datang sendiri, sama rata di semua arah. 0 mematikan. */
  setFlow(perHour: number): void {
    this.flow = perHour;
    this.nextFlow = this.arms.map(() => (perHour > 0 ? this.now + this.gap() : Infinity));
  }

  randomClass(): ClassId {
    const total = TRAFFIC.classes.reduce((a, c) => a + c.share, 0);
    let r = this.rand() * total;
    for (const c of TRAFFIC.classes) if ((r -= c.share) < 0) return c.id as ClassId;
    return "car";
  }

  /** Memasukkan satu kendaraan ke kedua sisi. Mengembalikan false bila antrean di salah satu sisi sudah sampai ujung jalan. */
  spawn(arm: string, classId: ClassId): boolean {
    const gi = this.arms.indexOf(arm);
    const cls = TRAFFIC.classes.find((c) => c.id === classId)!;
    const before = this.sides[0].track.groups[gi]!.vehicles.at(-1);
    // Kendaraan yang di-spawn bersamaan masuk beriringan, bukan bertumpuk di satu titik.
    const room = before === undefined ? 0 : (spacing(before, { classId } as Vehicle) / CRUISE / (classId === "motorcycle" && before.classId === classId ? 2 : 1)) * 1000;
    const arrivalMs = Math.max(this.sides[0].sim.timeMs, Math.ceil((before?.arrivalMs ?? -Infinity) + room));
    const v: Vehicle = {
      id: this.nextId,
      groupId: arm,
      classId,
      arrivalMs,
      reachMs: arrivalMs + TRAVEL_MS,
      headwayMs: Math.round(cls.headwayMs * lognormalMean1(this.rand, TRAFFIC.headwayCv, 0.4)),
      departMs: -1,
    };
    const limit = Math.min(arrivalMs + MAX_ENTRY_WAIT_MS, this.sides[0].horizon());
    while (this.sides.some((s) => s.tailFor(gi, v) + sizeOf(classId).length > this.roadM)) {
      v.arrivalMs += SAMPLE_MS;
      if (v.arrivalMs > limit) return false;
    }
    v.reachMs = v.arrivalMs + TRAVEL_MS;
    this.nextId++;
    for (const s of this.sides) s.add(gi, { ...v });
    return true;
  }

  waits(side: 0 | 1): WaitSummary {
    const t = this.now;
    const out: WaitSummary = { vehicles: 0, passed: 0, waiting: 0, meanS: 0, maxS: 0 };
    let sum = 0;
    for (const g of this.sides[side].track.groups)
      for (const v of g.vehicles) {
        if (v.reachMs > t) break;
        const left = v.departMs >= 0 && v.departMs <= t;
        const wait = (left ? v.departMs : t) - v.reachMs;
        out.vehicles++;
        if (left) out.passed++;
        else out.waiting++;
        sum += wait;
        out.maxS = Math.max(out.maxS, wait / 1000);
      }
    out.meanS = out.vehicles === 0 ? 0 : sum / out.vehicles / 1000;
    return out;
  }
}
