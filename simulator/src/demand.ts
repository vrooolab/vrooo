import type { Scenario, TrafficParams, Vehicle } from "./types.ts";
import { exponential, hashSeed, lognormalMean1, makeRng, pickIndex } from "./rng.ts";

/** Ekuivalen kendaraan sebenarnya: headway kelas dibagi headway mobil. Mobil adalah kelas dengan id "car". */
export function trueWeights(traffic: TrafficParams): { [classId: string]: number } {
  const car = traffic.classes.find((c) => c.id === "car");
  if (car === undefined) throw new Error("TrafficParams.classes harus memuat kelas 'car' sebagai acuan 1 ekv");
  const w: { [classId: string]: number } = {};
  for (const c of traffic.classes) w[c.id] = c.headwayMs / car.headwayMs;
  return w;
}

/** Rata-rata ekv per kendaraan menurut pangsa kelas. */
export function meanEkvPerVehicle(traffic: TrafficParams): number {
  const w = trueWeights(traffic);
  let shares = 0;
  let ekv = 0;
  for (const c of traffic.classes) {
    shares += c.share;
    ekv += c.share * w[c.id]!;
  }
  return ekv / shares;
}

/**
 * Membangkitkan seluruh kendaraan sebelum simulasi dimulai (proses Poisson tak homogen dengan thinning).
 * Karena dibangkitkan di muka dari seed, semua kontroler melihat kendaraan yang identik
 * (common random numbers), termasuk headway pelepasan tiap kendaraan.
 * Hasil: satu daftar per kelompok, terurut menurut arrivalMs.
 */
export function generateVehicles(scenario: Scenario, traffic: TrafficParams, seed: number): Vehicle[][] {
  const meanW = meanEkvPerVehicle(traffic);
  const shares = traffic.classes.map((c) => c.share);
  let nextId = 0;
  return scenario.groups.map((groupId, gi) => {
    const rand = makeRng(hashSeed(seed, gi + 1, 7919));

    // batas atas laju untuk thinning (veh/ms)
    let maxEkvPerHour = 0;
    for (let t = 0; t <= scenario.durationMs; t += 1000) {
      maxEkvPerHour = Math.max(maxEkvPerHour, scenario.rateEkvPerHour(groupId, t));
    }
    const maxPerMs = maxEkvPerHour / meanW / 3_600_000;
    const out: Vehicle[] = [];
    if (maxPerMs <= 0) return out;

    let t = 0;
    for (;;) {
      t += exponential(rand, maxPerMs);
      if (t >= scenario.durationMs) break;
      const rate = scenario.rateEkvPerHour(groupId, Math.floor(t)) / meanW / 3_600_000;
      if (rand() * maxPerMs >= rate) continue;
      const cls = traffic.classes[pickIndex(rand, shares)]!;
      const arrivalMs = Math.floor(t);
      out.push({
        id: nextId++,
        groupId,
        classId: cls.id,
        arrivalMs,
        reachMs: arrivalMs + traffic.travelMs,
        headwayMs: Math.round(cls.headwayMs * lognormalMean1(rand, traffic.headwayCv, 0.4)),
        departMs: -1,
      });
    }
    return out;
  });
}
