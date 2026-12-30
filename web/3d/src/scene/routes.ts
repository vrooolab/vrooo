import { ARMS, ROAD_END, STOP, armPoint } from "./layout.ts";
import type { Arm, Vec } from "./layout.ts";

export interface Pose {
  x: number;
  z: number;
  yaw: number;
  /** Sisa jarak ke ujung jalan yang digambar. */
  room: number;
}

const STEPS = 28;
/** Lengkung dimulai dan berakhir pada jarak ini dari pusat. */
const MOUTH = STOP - 4;

/** Arah belok dari lengan masuk ke lengan keluar (lalu lintas kiri): -1 kiri, 0 lurus, 1 kanan. */
export function turnOf(from: Arm, to: Arm | null): -1 | 0 | 1 {
  if (to === null || (to.hx === -from.hx && to.hz === -from.hz)) return 0;
  if (to.hx === -from.lx && to.hz === -from.lz) return -1;
  if (to.hx === from.lx && to.hz === from.lz) return 1;
  return 0;
}

interface Curve {
  points: Vec[];
  /** Panjang kumulatif tiap titik. */
  at: number[];
  length: number;
}

/**
 * Jalur kendaraan melewati simpang. Tiap arah punya fase sendiri, jadi belokan ke lengan mana pun tidak berpapasan
 * dengan arus lain. Tujuan hanya urusan tampilan: model antrean tidak membedakannya.
 */
export class Routes {
  private curves = new Map<string, Curve>();

  /** Lengan keluar untuk satu kendaraan, selalu sama untuk id yang sama. Truk dan bus menghindari belok kiri yang sempit. */
  exitOf(from: Arm, id: number, heavy: boolean): Arm {
    const options = ARMS.filter((a) => a !== from).map((a) => {
      const straight = a.hx === -from.hx && a.hz === -from.hz;
      const left = a.hx === -from.lx && a.hz === -from.lz;
      return { a, weight: straight ? 3 : heavy && left ? 0 : 1 };
    });
    let r = ((Math.imul(id + 1, 0x9e3779b1) >>> 0) / 2 ** 32) * options.reduce((s, o) => s + o.weight, 0);
    for (const o of options) if ((r -= o.weight) < 0) return o.a;
    return options.at(-1)!.a;
  }

  private curve(from: Arm, to: Arm, side: number): Curve {
    const key = `${from.id}>${to.id}:${side}`;
    const known = this.curves.get(key);
    if (known !== undefined) return known;
    const a = armPoint(from, MOUTH, side);
    // Lajur keluar ada di sisi kiri arah keluar, yaitu sisi kanan pengemudi yang masuk dari lengan itu.
    const d = armPoint(to, MOUTH, -side);
    const turn = Math.acos(Math.max(-1, Math.min(1, -(from.hx * to.hx + from.hz * to.hz))));
    // Pegangan kurva Bezier yang mendekati busur lingkaran.
    const reach = Math.hypot(d[0] - a[0], d[1] - a[1]) * (turn < 0.01 ? 1 / 3 : ((2 / 3) * Math.tan(turn / 4)) / Math.sin(turn / 2));
    const b: Vec = [a[0] + from.hx * reach, a[1] + from.hz * reach];
    const c: Vec = [d[0] + to.hx * reach, d[1] + to.hz * reach];
    const points: Vec[] = [];
    const at: number[] = [];
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const s = 1 - t;
      const p = ([0, 1] as const).map((k) => s ** 3 * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t ** 3 * d[k]) as Vec;
      const last = points.at(-1);
      at.push(last === undefined ? 0 : at.at(-1)! + Math.hypot(p[0] - last[0], p[1] - last[1]));
      points.push(p);
    }
    const made = { points, at, length: at.at(-1)! };
    this.curves.set(key, made);
    return made;
  }

  private point(from: Arm, to: Arm, side: number, along: number): { p: Vec; room: number } {
    if (along >= MOUTH) return { p: armPoint(from, along, side), room: ROAD_END - along };
    const c = this.curve(from, to, side);
    const gone = MOUTH - along;
    if (gone >= c.length) {
      const d = MOUTH + gone - c.length;
      return { p: armPoint(to, d, -side), room: ROAD_END - d };
    }
    let i = 1;
    while (c.at[i]! < gone) i++;
    const k = (gone - c.at[i - 1]!) / (c.at[i]! - c.at[i - 1]!);
    const [p, q] = [c.points[i - 1]!, c.points[i]!];
    return { p: [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k], room: ROAD_END };
  }

  /** Posisi bumper depan. `along` adalah jaraknya dari pusat, negatif sesudah lewat. Badan mengikuti garis depan ke belakang. */
  pose(from: Arm, to: Arm | null, side: number, along: number, length: number): Pose {
    if (to === null) {
      const [x, z] = armPoint(from, along, side);
      return { x, z, yaw: from.yaw, room: ROAD_END - Math.abs(along) };
    }
    const front = this.point(from, to, side, along);
    const rear = this.point(from, to, side, along + length);
    return { x: front.p[0], z: front.p[1], yaw: Math.atan2(front.p[0] - rear.p[0], front.p[1] - rear.p[1]), room: front.room };
  }
}
