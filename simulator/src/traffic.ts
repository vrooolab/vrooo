import type { Vehicle } from "./types.ts";

/** Jendela layanan: selang waktu ketika antrean boleh dilepas (hijau ditambah perpanjangan). */
export interface Window {
  startMs: number;
  endMs: number;
}

/** Keadaan satu kelompok permintaan: model antrean dengan pelepasan menurut headway. */
export interface GroupSim {
  id: string;
  vehicles: Vehicle[];
  nextIdx: number;
  /** Sudah melewati Z1, belum tiba di ekor antrean. */
  approaching: Vehicle[];
  /** FIFO di garis berhenti: menunggu atau sedang dilepas. */
  queue: Vehicle[];
  /** Kedatangan sejak observasi terakhir (dikonsumsi emulator persepsi). */
  recentArrivals: Vehicle[];
  lastDepartureMs: number;
  windowStartMs: number | null;
}

export function makeGroupSim(id: string, vehicles: Vehicle[]): GroupSim {
  return {
    id,
    vehicles,
    nextIdx: 0,
    approaching: [],
    queue: [],
    recentArrivals: [],
    lastDepartureMs: -Infinity,
    windowStartMs: null,
  };
}

/**
 * Memajukan satu kelompok sampai waktu t.
 * Kendaraan ke-k dilepas pada: max(saat bergabung, pelepasan sebelumnya + headway miliknya),
 * dan pelepasan pertama pada suatu jendela dihitung dari (awal jendela + start-up lost time).
 * Kendaraan yang tiba saat antrean kosong dan jendela terbuka lewat tanpa menunggu.
 * `window` adalah jendela yang mencakup (t - 1), supaya pelepasan tepat sebelum penutupan tidak terlewat.
 */
export function advanceGroup(
  g: GroupSim,
  t: number,
  window: Window | null,
  startLostMs: number,
  onDepart: (v: Vehicle) => void,
): void {
  while (g.nextIdx < g.vehicles.length && g.vehicles[g.nextIdx]!.arrivalMs <= t) {
    const v = g.vehicles[g.nextIdx]!;
    g.approaching.push(v);
    g.recentArrivals.push(v);
    g.nextIdx++;
  }
  while (g.approaching.length > 0 && g.approaching[0]!.reachMs <= t) {
    g.queue.push(g.approaching.shift()!);
  }
  if (window === null) return;

  if (g.windowStartMs !== window.startMs) {
    g.windowStartMs = window.startMs;
    g.lastDepartureMs = Math.max(g.lastDepartureMs, window.startMs + startLostMs);
  }
  const limit = Math.min(t, window.endMs);
  while (g.queue.length > 0) {
    const front = g.queue[0]!;
    const ready = Math.max(front.reachMs, g.lastDepartureMs + front.headwayMs);
    if (ready > limit) break;
    front.departMs = ready;
    g.queue.shift();
    g.lastDepartureMs = ready;
    onDepart(front);
  }
}
