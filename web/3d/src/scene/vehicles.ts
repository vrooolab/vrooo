import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, Vector3,
} from "three";
import type { Material } from "three";
import type { Vehicle } from "../../../../simulator/src/types.ts";
import type { Track } from "../sim/recording.ts";
import { SAMPLE_MS, laneSide, poseAt, sizeOf } from "../sim/trajectory.ts";
import { Builder, taper } from "./builder.ts";
import { BIKE_OFFSET, LANE, STOP, STOP_GAP, armOf } from "./layout.ts";
import { Routes, turnOf } from "./routes.ts";
import type { Pose } from "./routes.ts";
import { beamTexture, contactShadowTexture, glowTexture } from "./textures.ts";
import type { Theme } from "./themes.ts";

type Kind = "bike" | "mpv" | "sedan" | "truck" | "bus";

/** Bagian model. Semua menghadap +z dengan bumper depan di z = 0. */
interface Parts {
  /** Diwarnai per kendaraan. */
  paint: BufferGeometry;
  trim: BufferGeometry;
  tail: BufferGeometry;
  head: BufferGeometry;
  /** Jaket pengendara. */
  jacket?: BufferGeometry;
}

const WHITE = "#ffffff";
const DARK = "#1d2326";
const GLASS = "#22323b";

function wheel(b: Builder, r: number, w: number, x: number, z: number): void {
  const g = new CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2);
  b.shape(g, x, r, z, "#17191a");
  b.shape(new CylinderGeometry(r * 0.55, r * 0.55, w + 0.03, 10).rotateZ(Math.PI / 2), x, r, z, "#a9b0b3");
}

function lamps(w: number, y: number, z: number, x: number, h = 0.16): BufferGeometry {
  return new Builder().box(w, h, 0.06, -x, y, z, WHITE).box(w, h, 0.06, x, y, z, WHITE).build();
}

function carParts(L: number, H: number, hood: number, boot: number): Parts {
  const W = 1.76;
  const belt = 0.98;
  const paint = new Builder()
    .add(taper({ w: [W, W], front: [-0.02, 0], back: [-L + 0.05, -L], y: [0.28, 0.72] }), WHITE)
    .add(taper({ w: [W, W - 0.12], front: [0, -0.22], back: [-L, -L + 0.08], y: [0.72, belt] }), WHITE)
    .add(taper({ w: [1.42, 1.34], front: [-hood - 0.72, -hood - 0.86], back: [-L + boot + 0.26, -L + boot + 0.34], y: [H - 0.09, H] }), WHITE)
    .box(0.24, 0.14, 0.16, -W / 2 - 0.08, belt + 0.06, -hood - 0.35, WHITE)
    .box(0.24, 0.14, 0.16, W / 2 + 0.08, belt + 0.06, -hood - 0.35, WHITE);
  const trim = new Builder()
    .add(taper({ w: [W - 0.16, 1.42], front: [-hood, -hood - 0.72], back: [-L + boot, -L + boot + 0.26], y: [belt - 0.02, H - 0.08] }), GLASS)
    .box(W - 0.1, 0.16, 0.08, 0, 0.36, 0, DARK)
    .box(0.62, 0.15, 0.04, 0, 0.5, 0.02, "#e9e9e4")
    .box(0.62, 0.15, 0.04, 0, 0.62, -L - 0.01, "#e9e9e4");
  for (const x of [-W / 2 + 0.08, W / 2 - 0.08]) for (const z of [-0.85, -L + 0.85]) wheel(trim, 0.32, 0.22, x, z);
  return { paint: paint.build(), trim: trim.build(), tail: lamps(0.34, 0.84, -L, 0.66), head: lamps(0.38, 0.66, 0, 0.62) };
}

function bikeParts(): Parts {
  const paint = new Builder()
    .add(taper({ w: [0.3, 0.22], front: [-0.4, -0.52], back: [-0.62, -0.62], y: [0.45, 0.98] }), WHITE)
    .add(taper({ w: [0.3, 0.32], front: [-0.95, -0.9], back: [-1.7, -1.86], y: [0.42, 0.72] }), WHITE)
    .box(0.16, 0.07, 0.5, 0, 0.6, -0.3, WHITE);
  const trim = new Builder().box(0.3, 0.1, 0.78, 0, 0.77, -1.36, DARK).box(0.62, 0.05, 0.06, 0, 1.04, -0.55, DARK).box(0.26, 0.1, 0.6, 0, 0.38, -0.85, DARK);
  wheel(trim, 0.28, 0.1, 0, -0.3);
  wheel(trim, 0.28, 0.12, 0, -1.56);
  for (const s of [-1, 1]) {
    trim.add(taper({ w: [0.12, 0.15], front: [-0.72, -0.82], back: [-0.88, -1.2], y: [0.4, 0.9] }), "#2c3540", new Matrix4().makeTranslation(s * 0.18, 0, 0));
  }
  trim.shape(new SphereGeometry(0.16, 12, 9), 0, 1.6, -1.1, "#eceeec").box(0.2, 0.09, 0.05, 0, 1.6, -0.96, DARK);
  const jacket = new Builder().add(taper({ w: [0.34, 0.42], front: [-0.98, -0.94], back: [-1.24, -1.22], y: [0.82, 1.44] }), WHITE);
  for (const s of [-1, 1]) jacket.add(taper({ w: [0.09, 0.11], front: [-0.55, -0.98], back: [-0.64, -1.14], y: [1.04, 1.36] }), WHITE, new Matrix4().makeTranslation(s * 0.25, 0, 0));
  return {
    paint: paint.build(), trim: trim.build(), jacket: jacket.build(),
    tail: new Builder().box(0.18, 0.1, 0.05, 0, 0.68, -1.88, WHITE).build(),
    head: new Builder().box(0.2, 0.13, 0.05, 0, 0.86, -0.42, WHITE).build(),
  };
}

function truckParts(L: number): Parts {
  const W = 2.35;
  const paint = new Builder().add(taper({ w: [W, W], front: [0, -0.08], back: [-1.9, -1.9], y: [0.55, 1.45] }), WHITE).add(taper({ w: [W, W - 0.2], front: [-0.62, -0.7], back: [-1.9, -1.9], y: [2.2, 2.45] }), WHITE);
  const trim = new Builder()
    .add(taper({ w: [W - 0.06, W - 0.16], front: [-0.1, -0.6], back: [-1.88, -1.88], y: [1.45, 2.2] }), GLASS)
    .box(W - 0.5, 0.3, L - 0.6, 0, 0.72, -L / 2 - 0.2, DARK)
    .box(W + 0.05, 2.35, L - 2.15, 0, 2.1, -(L + 2.15) / 2, "#dfe2de")
    .box(W + 0.09, 0.14, L - 2.15, 0, 0.98, -(L + 2.15) / 2, "#8f979a")
    .box(W + 0.09, 0.1, L - 2.15, 0, 3.24, -(L + 2.15) / 2, "#8f979a")
    .box(W, 0.26, 0.1, 0, 0.55, 0.02, DARK);
  for (const x of [-W / 2 + 0.16, W / 2 - 0.16]) for (const z of [-1.15, -L + 1.6, -L + 2.65]) wheel(trim, 0.48, 0.3, x, z);
  return { paint: paint.build(), trim: trim.build(), tail: lamps(0.3, 0.8, -L - 0.02, 0.95), head: lamps(0.36, 0.86, 0.02, 0.88) };
}

function busParts(L: number): Parts {
  const W = 2.45;
  const paint = new Builder()
    .add(taper({ w: [W, W], front: [0, -0.02], back: [-L, -L], y: [0.35, 1.45] }), WHITE)
    .add(taper({ w: [W, W - 0.16], front: [-0.14, -0.3], back: [-L, -L + 0.1], y: [2.55, 2.95] }), WHITE);
  const trim = new Builder()
    .add(taper({ w: [W - 0.05, W - 0.05], front: [-0.03, -0.14], back: [-L + 0.03, -L + 0.03], y: [1.45, 2.55] }), GLASS)
    .box(1.7, 0.24, 2.2, 0, 3.05, -L * 0.6, "#d5dad9")
    .box(W + 0.02, 0.1, L - 0.1, 0, 1.12, -L / 2, "#f1f2ec")
    .box(W, 0.2, 0.08, 0, 0.42, 0.02, DARK);
  for (const x of [-W / 2 + 0.14, W / 2 - 0.14]) for (const z of [-1.9, -L + 2]) wheel(trim, 0.46, 0.28, x, z);
  return { paint: paint.build(), trim: trim.build(), tail: lamps(0.24, 1, -L - 0.01, 1.02, 0.36), head: lamps(0.36, 0.72, 0.01, 0.92) };
}

const CAR_PAINT = ["#f1f2ef", "#f1f2ef", "#1f2427", "#1f2427", "#b4babd", "#b4babd", "#6b7478", "#a22b26", "#2c4b73", "#7a6a55"];
const BIKE_PAINT = ["#b3231f", "#1f2427", "#e8eae6", "#2456a0", "#54606a"];
const TRUCK_PAINT = ["#e0b32a", "#2f6d4f", "#c8453a", "#e9ebe6"];
const BUS_PAINT = ["#2c7fb8", "#c9432f", "#e9ebe6"];
/** Hijau untuk pengemudi ojek daring, yang memang banyak di jalan. */
const JACKETS = ["#18a34a", "#18a34a", "#2d3740", "#39465a", "#7b2f33", "#8d8c80", "#27313c"];

const pick = (list: string[], id: number) => list[((id * 2654435761) >>> 0) % list.length]!;

function kindOf(v: Vehicle): Kind {
  if (v.classId === "motorcycle") return "bike";
  if (v.classId === "heavy") return v.id % 3 === 0 ? "bus" : "truck";
  return v.id % 3 === 0 ? "sedan" : "mpv";
}

function paintOf(kind: Kind, id: number): string {
  return pick(kind === "bike" ? BIKE_PAINT : kind === "truck" ? TRUCK_PAINT : kind === "bus" ? BUS_PAINT : CAR_PAINT, id);
}

const CAPACITY: { [k in Kind]: number } = { bike: 900, mpv: 260, sedan: 160, truck: 90, bus: 60 };
const TOTAL_CAPACITY = 1500;
const BEAM_CAPACITY = 1200;
const BLINKER_CAPACITY = 320;
const SHADOW_SIZE: { [k: string]: [w: number, l: number] } = {
  motorcycle: [1.1, 2.3],
  car: [2.25, 5.0],
  heavy: [3.0, 9.2],
};
const HALO_SCALE: { [k: string]: [w: number, l: number] } = {
  motorcycle: [0.55, 0.72],
  car: [1.0, 1.0],
  heavy: [1.25, 1.15],
};
const PITCH_SCALE: { [k: string]: number } = {
  motorcycle: 0.75,
  car: 1.0,
  heavy: 0.45,
};
const BLINKER_SPEC: { [k: string]: { sideX: number; frontY: number; rearY: number; frontZ: number; scale: number } } = {
  motorcycle: { sideX: 0.28, frontY: 0.86, rearY: 0.68, frontZ: -0.44, scale: 0.65 },
  car: { sideX: 0.86, frontY: 0.66, rearY: 0.84, frontZ: -0.02, scale: 1.0 },
  heavy: { sideX: 1.24, frontY: 0.86, rearY: 0.88, frontZ: -0.02, scale: 1.25 },
};

let shared: { [k in Kind]: Parts } | null = null;
function models(): { [k in Kind]: Parts } {
  const car = sizeOf("car").length;
  const heavy = sizeOf("heavy").length;
  shared ??= { bike: bikeParts(), mpv: carParts(car, 1.72, 0.85, 0.02), sedan: carParts(car, 1.42, 1.05, 0.62), truck: truckParts(heavy), bus: busParts(heavy) };
  return shared;
}

interface Batch {
  paint: InstancedMesh;
  trim: InstancedMesh;
  tail: InstancedMesh;
  head: InstancedMesh;
  jacket: InstancedMesh | null;
  count: number;
}

/** Semua kendaraan satu persimpangan, digambar dengan InstancedMesh. */
export class Fleet {
  readonly group = new Group();
  private batches = new Map<Kind, Batch>();
  private beams: InstancedMesh;
  private shadows: InstancedMesh;
  private shadowMaterial: MeshBasicMaterial;
  private blinkers: InstancedMesh;
  private brakeHalos: InstancedMesh;
  private brakeHaloMaterial: MeshBasicMaterial;
  private headMaterial = new MeshBasicMaterial();
  private night = false;
  private brakeGlow = 0;
  private routes = new Routes();
  private turns: boolean;
  private tmpMat = new Matrix4();
  private tmpSubMat = new Matrix4();
  private tmpRotX = new Matrix4();
  private tmpPivot = new Matrix4();
  private tmpPivotInv = new Matrix4();
  private tmpScale = new Vector3();
  private tmpColor = new Color();
  private brakeColor = new Color(1, 0.09, 0.05);
  private idleNight = new Color(0.5, 0.03, 0.02);
  private idleDay = new Color(0.2, 0.012, 0.01);

  /** `turns`: true bila kendaraan boleh berbelok. Halaman simulasi menggambar semuanya lurus, sesuai modelnya. */
  constructor(turns: boolean) {
    this.turns = turns;
    const body = new MeshStandardMaterial({ roughness: 0.34, metalness: 0.25 });
    const trim = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.1, vertexColors: true });
    const cloth = new MeshStandardMaterial({ roughness: 0.95 });
    const tail = new MeshBasicMaterial();
    for (const kind of Object.keys(CAPACITY) as Kind[]) {
      const parts = models()[kind];
      const n = CAPACITY[kind];
      this.batches.set(kind, {
        paint: this.mesh(parts.paint, body, n, true),
        trim: this.mesh(parts.trim, trim, n, true),
        tail: this.mesh(parts.tail, tail, n, false),
        head: this.mesh(parts.head, this.headMaterial, n, false),
        jacket: parts.jacket === undefined ? null : this.mesh(parts.jacket, cloth, n, true),
        count: 0,
      });
    }
    this.shadowMaterial = new MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, opacity: 0.62, depthWrite: false });
    this.shadows = this.mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.shadowMaterial, TOTAL_CAPACITY, false);
    this.shadows.renderOrder = 1;
    const plane = new PlaneGeometry(4.4, 11).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.06, 5.7);
    this.beams = this.mesh(plane, new MeshBasicMaterial({ map: beamTexture(), color: "#ffeec2", transparent: true, opacity: 0.32, depthWrite: false, blending: AdditiveBlending }), BEAM_CAPACITY, false);
    this.blinkers = this.mesh(new BoxGeometry(0.22, 0.16, 0.22), new MeshBasicMaterial({ color: "#ffb01a", toneMapped: false }), BLINKER_CAPACITY, false);
    this.brakeHaloMaterial = new MeshBasicMaterial({ map: glowTexture(), color: "#ff3222", transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
    this.brakeHalos = this.mesh(new PlaneGeometry(2.6, 2.2).rotateX(-Math.PI / 2), this.brakeHaloMaterial, TOTAL_CAPACITY, false);
    this.brakeHalos.visible = false;
  }

  private mesh(geo: BufferGeometry, mat: Material, n: number, shadow: boolean): InstancedMesh {
    const m = new InstancedMesh(geo, mat, n);
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    m.count = 0;
    this.group.add(m);
    return m;
  }

  setTheme(theme: Theme): void {
    this.night = theme.lampsOn;
    this.brakeGlow = theme.brakeGlow;
    this.headMaterial.color.set(theme.headlight);
    this.beams.visible = theme.lampsOn;
    this.shadowMaterial.opacity = theme.contactShadow;
    this.brakeHaloMaterial.opacity = theme.brakeGlow;
    this.brakeHalos.visible = theme.brakeGlow > 0;
  }

  private pose(armId: string, v: Vehicle, x: number): Pose {
    const from = armOf(armId);
    const to = this.turns ? this.routes.exitOf(from, v.id, v.classId === "heavy") : null;
    return this.routes.pose(from, to, LANE + laneSide(v) * BIKE_OFFSET, STOP + STOP_GAP + x, sizeOf(v.classId).length);
  }

  /** Posisi bumper depan kendaraan di dunia, atau null bila sedang tidak tampak. */
  place(rec: Track, groupId: string, index: number, t: number): Pose | null {
    const g = rec.groups.find((x) => x.id === groupId);
    const path = g?.paths[index];
    const at = path ? poseAt(path, t) : null;
    if (g === undefined || at === null) return null;
    const p = this.pose(groupId, g.vehicles[index]!, at.x);
    return p.room > 0 ? p : null;
  }

  update(rec: Track, t: number): void {
    for (const b of this.batches.values()) b.count = 0;
    let beams = 0;
    let shadowCount = 0;
    let blinkCount = 0;
    let brakeCount = 0;
    const m = this.tmpMat;
    const sub = this.tmpSubMat;
    const c = this.tmpColor;
    const idle = this.night ? this.idleNight : this.idleDay;
    const showHalo = this.brakeGlow > 0;

    for (const g of rec.groups) {
      const from = armOf(g.id);
      for (let i = 0; i < g.vehicles.length; i++) {
        const path = g.paths[i];
        if (!path || t < path.startMs) continue;
        const pose = poseAt(path, t);
        if (pose === null) continue;
        const v = g.vehicles[i]!;
        const to = this.turns ? this.routes.exitOf(from, v.id, v.classId === "heavy") : null;
        const len = sizeOf(v.classId).length;
        const halfLen = len / 2;
        const at = this.routes.pose(from, to, LANE + laneSide(v) * BIKE_OFFSET, STOP + STOP_GAP + pose.x, len);
        if (at.room <= 0) continue;
        const kind = kindOf(v);
        const b = this.batches.get(kind)!;
        if (b.count >= CAPACITY[kind]) continue;
        const n = b.count++;
        // Membesar cepat saat baru muncul, dan mengecil di ujung jalan.
        const grow = Math.min(1, at.room / 8, 0.2 + (t - path.startMs) / 350);
        const sinY = Math.sin(at.yaw);
        const cosY = Math.cos(at.yaw);

        const prev = poseAt(path, t - SAMPLE_MS);
        const next = poseAt(path, t + SAMPLE_MS);
        // Model menghadap +z: rotasi +x menukikkan hidung ke bawah saat rem (dv < 0), mengangkat saat berangkat (dv > 0).
        let pitch = 0;
        if (prev !== null && next !== null) {
          const dv = (next.speed - prev.speed) / ((2 * SAMPLE_MS) / 1000);
          pitch = Math.max(-0.018, Math.min(0.024, -dv * 0.0045)) * (PITCH_SCALE[v.classId] ?? 1);
        }

        m.makeRotationY(at.yaw);
        if (grow < 1) {
          this.tmpScale.set(grow, grow, grow);
          m.scale(this.tmpScale);
        }
        m.setPosition(at.x, 0.02, at.z);

        // Sorot lampu depan tetap rata dengan aspal (tanpa pitch bodi).
        if (this.night && beams < BEAM_CAPACITY) this.beams.setMatrixAt(beams++, m);

        // Terapkan micro-pitch mengelilingi pusat kendaraan supaya roda belakang tidak terangkat/tenggelam jauh.
        if (Math.abs(pitch) > 0.0005) {
          this.tmpPivot.makeTranslation(0, 0, -halfLen);
          this.tmpRotX.makeRotationX(pitch);
          this.tmpPivotInv.makeTranslation(0, 0, halfLen);
          m.multiply(this.tmpPivot).multiply(this.tmpRotX).multiply(this.tmpPivotInv);
        }

        b.paint.setMatrixAt(n, m);
        b.trim.setMatrixAt(n, m);
        b.tail.setMatrixAt(n, m);
        b.head.setMatrixAt(n, m);
        if (b.jacket !== null) b.jacket.setMatrixAt(n, m);
        b.paint.setColorAt(n, c.set(paintOf(kind, v.id)));
        b.jacket?.setColorAt(n, c.set(pick(JACKETS, v.id + 11)));

        const lookAhead = poseAt(path, t + SAMPLE_MS * 2);
        const braking = pose.speed < 0.2 || (lookAhead !== null && lookAhead.speed < pose.speed - 0.35);
        b.tail.setColorAt(n, braking ? this.brakeColor : idle);

        if (shadowCount < TOTAL_CAPACITY) {
          const ss = SHADOW_SIZE[v.classId] ?? SHADOW_SIZE.car!;
          const centerOffset = halfLen * grow;
          sub.makeRotationY(at.yaw);
          this.tmpScale.set(ss[0] * grow, 1, ss[1] * grow);
          sub.scale(this.tmpScale);
          // Di atas marka jalan/panah (puncak 0.06) agar tidak Z-fighting, di bawah glow sinyal (0.07) & pelek roda (0.146).
          sub.setPosition(at.x - sinY * centerOffset, 0.061, at.z - cosY * centerOffset);
          this.shadows.setMatrixAt(shadowCount++, sub);
        }

        if (showHalo && braking && brakeCount < TOTAL_CAPACITY) {
          const hs = HALO_SCALE[v.classId] ?? HALO_SCALE.car!;
          const rearOffset = (len + 0.45) * grow;
          sub.makeRotationY(at.yaw);
          this.tmpScale.set(hs[0] * grow, 1, hs[1] * grow);
          sub.scale(this.tmpScale);
          // Di atas marka & contact shadow (0.061), di bawah glow sinyal (0.07) & sorot lampu (0.08).
          sub.setPosition(at.x - sinY * rearOffset, 0.065, at.z - cosY * rearOffset);
          this.brakeHalos.setMatrixAt(brakeCount++, sub);
        }

        if (this.turns && to !== null && pose.x < 34 && pose.x > -18 && Math.floor((t + v.id * 173) / 360) % 2 === 0) {
          const dir = turnOf(from, to);
          if (dir !== 0 && blinkCount < BLINKER_CAPACITY) {
            const spec = BLINKER_SPEC[v.classId] ?? BLINKER_SPEC.car!;
            // Kerangka lokal +z ke depan: +x adalah sisi kiri pengemudi (dir = -1), -x kanan (dir = 1).
            const bx = -dir * spec.sideX;
            this.tmpScale.set(spec.scale, spec.scale, spec.scale);
            sub.copy(m).multiply(this.tmpPivot.makeTranslation(bx, spec.frontY, spec.frontZ)).scale(this.tmpScale);
            this.blinkers.setMatrixAt(blinkCount++, sub);
            if (blinkCount < BLINKER_CAPACITY) {
              sub.copy(m).multiply(this.tmpPivot.makeTranslation(bx, spec.rearY, -len + 0.04)).scale(this.tmpScale);
              this.blinkers.setMatrixAt(blinkCount++, sub);
            }
          }
        }
      }
    }
    for (const b of this.batches.values()) {
      for (const part of [b.paint, b.trim, b.tail, b.head, b.jacket]) {
        if (part === null) continue;
        part.count = b.count;
        part.instanceMatrix.needsUpdate = true;
        if (part.instanceColor !== null) part.instanceColor.needsUpdate = true;
      }
    }
    this.beams.count = beams;
    this.beams.instanceMatrix.needsUpdate = true;
    this.shadows.count = shadowCount;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.blinkers.count = blinkCount;
    this.blinkers.instanceMatrix.needsUpdate = true;
    this.brakeHalos.count = brakeCount;
    this.brakeHalos.instanceMatrix.needsUpdate = true;
  }
}
