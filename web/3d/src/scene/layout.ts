// Geometri dalam meter. Pusat persimpangan di (0, 0), x ke timur, z ke selatan, y ke atas. Lalu lintas kiri.

/** Setengah lebar jalan (satu lajur per arah ditambah bahu). */
export const ROAD_HALF = 4.8;
/** Jarak tengah lajur dari marka tengah. */
export const LANE = 2.35;
/** Jarak garis berhenti dari pusat. */
export const STOP = 12.5;
/** Ujung jalan yang digambar. */
export const ROAD_END = 140;
export const CORNER = 3.5;
export const SIDEWALK = 3.2;
/** Jarak berhenti bumper depan dari garis. */
export const STOP_GAP = 0.6;
/** Geseran motor ke kiri atau kanan di dalam lajur. */
export const BIKE_OFFSET = 0.85;

export type Vec = [x: number, z: number];

export interface Arm {
  id: string;
  name: string;
  /** Arah gerak kendaraan yang masuk. */
  hx: number;
  hz: number;
  /** Arah ke sisi kiri pengemudi, tempat lajur masuk berada. */
  lx: number;
  lz: number;
  /** Rotasi y untuk model yang menghadap +z. */
  yaw: number;
}

function arm(id: string, name: string, hx: number, hz: number): Arm {
  return { id, name, hx, hz, lx: hz, lz: -hx, yaw: Math.atan2(hx, hz) };
}

export const ARMS: Arm[] = [arm("N", "Utara", 0, 1), arm("S", "Selatan", 0, -1), arm("E", "Timur", -1, 0), arm("W", "Barat", 1, 0)];

export function armOf(groupId: string): Arm {
  const a = ARMS.find((x) => x.id === groupId);
  if (a === undefined) throw new Error(`Arah tidak dikenal: ${groupId}`);
  return a;
}

/** Titik pada lengan: `along` dari pusat ke hulu, `side` ke kiri pengemudi. */
export function armPoint(a: Arm, along: number, side: number): Vec {
  return [-a.hx * along + a.lx * side, -a.hz * along + a.lz * side];
}
