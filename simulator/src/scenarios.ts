import type { Scenario, TrafficParams } from "./types.ts";

/**
 * Parameter lalu lintas bawaan. Semua angka adalah asumsi simulator, bukan hasil pengukuran.
 * Bobot ekv sebenarnya: motor 0,3, mobil 1, kendaraan berat 1,3 (headway kelas / headway mobil).
 */
export const DEFAULT_TRAFFIC: TrafficParams = {
  classes: [
    { id: "motorcycle", headwayMs: 600, share: 0.6 },
    { id: "car", headwayMs: 2000, share: 0.33 },
    { id: "heavy", headwayMs: 2600, share: 0.07 },
  ],
  headwayCv: 0.25,
  startLostMs: 2000,
  extensionMs: 2000,
  yellowMs: 3000,
  allRedMs: 2000,
  travelMs: 8000,
  stopThresholdMs: 1000,
};

const GROUPS = ["N", "S", "E", "W"];
const HOUR_MS = 3_600_000;
const DURATION_MS = HOUR_MS;
const WARMUP_MS = 300_000;

function constant(rates: number[]): (g: string, t: number) => number {
  return (g) => rates[GROUPS.indexOf(g)]!;
}

function scenario(name: string, description: string, rate: (g: string, t: number) => number): Scenario {
  const mean: { [g: string]: number } = {};
  for (const g of GROUPS) {
    let sum = 0;
    let n = 0;
    for (let t = 0; t < DURATION_MS; t += 1000) {
      sum += rate(g, t);
      n++;
    }
    mean[g] = sum / n;
  }
  return { name, description, durationMs: DURATION_MS, warmupMs: WARMUP_MS, groups: GROUPS, rateEkvPerHour: rate, meanEkvPerHour: mean };
}

const BASE = [500, 400, 300, 200];

export const SCENARIOS: Scenario[] = [
  scenario("normal", "Arus stabil: 500, 400, 300, 200 ekv/jam (Y sekitar 0,78)", constant(BASE)),
  scenario("heavy", "Arus stabil dan padat: 12 persen di atas normal (Y sekitar 0,87)", constant(BASE.map((x) => x * 1.12))),
  scenario("uneven", "Satu arah jauh lebih padat: 800, 250, 150, 100 ekv/jam", constant([800, 250, 150, 100])),
  scenario("surge", "Normal, dengan lonjakan arah N 1,8 kali selama menit ke-20 sampai ke-30", (g, t) => {
    const base = BASE[GROUPS.indexOf(g)]!;
    return g === "N" && t >= 1_200_000 && t < 1_800_000 ? base * 1.8 : base;
  }),
  scenario("fluctuating", "Tiap arah berosilasi sekitar rata-rata normal (amplitudo 50 persen, periode 6 sampai 10 menit)", (g, t) => {
    const i = GROUPS.indexOf(g);
    const period = [420_000, 540_000, 360_000, 600_000][i]!;
    const phase = [0, 1.7, 3.4, 5.1][i]!;
    return BASE[i]! * (1 + 0.5 * Math.sin((2 * Math.PI * t) / period + phase));
  }),
  scenario("shift", "Dominasi berpindah: N/S padat pada setengah jam pertama, E/W padat pada setengah jam kedua", (g, t) => {
    const first = [700, 600, 150, 100];
    const second = [150, 100, 600, 700];
    const i = GROUPS.indexOf(g);
    return t < 1_800_000 ? first[i]! : second[i]!;
  }),
];

export function scenarioByName(name: string): Scenario {
  const s = SCENARIOS.find((x) => x.name === name);
  if (s === undefined) throw new Error(`Skenario tidak dikenal: ${name}`);
  return s;
}
