import {
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, Color, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry, Shape, SphereGeometry, Vector3,
} from "three";
import type { Material } from "three";
import { makeRng } from "../../../../simulator/src/rng.ts";
import { Builder } from "./builder.ts";
import { ARMS, CORNER, LANE, ROAD_END, ROAD_HALF, SIDEWALK, STOP } from "./layout.ts";
import type { Vec } from "./layout.ts";
import { asphaltPbrMaps, glowTexture, grassTexture, leafTextures, pavingPbrMaps } from "./textures.ts";
import type { PbrMaps } from "./textures.ts";
import type { Theme } from "./themes.ts";

const FACADES = ["#c9bda6", "#b1aca0", "#d6cab2", "#9d968b", "#bfa88f", "#8b9391", "#d9d2c3", "#a9806a"];
const SIGNS = ["#96352c", "#2c5575", "#b98630", "#35664b", "#a9592f", "#4d4a5c"];
const ROOFS = ["#8f4a30", "#9c5838", "#7a3f2b", "#84523a", "#5f564e"];
/** Bagian depan bangunan mulai dari jarak ini dari sumbu jalan. */
const FRONT = ROAD_HALF + SIDEWALK + 0.6;
const RUKO_DEPTH = 11;
const SHADOW_REACH = 90;

interface Layers {
  solid: Builder;
  glass: Builder;
  glassLit: Builder;
}

const GABLE = (() => {
  const s = new Shape();
  s.moveTo(-0.5, 0);
  s.lineTo(0.5, 0);
  s.lineTo(0, 1);
  s.closePath();
  return new ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
})();
const TRUNK = new CylinderGeometry(0.14, 0.2, 1, 6);
const TANK = new CylinderGeometry(0.55, 0.55, 1.2, 12);

function scaled(x: number, y: number, z: number, sx: number, sy: number, sz: number): Matrix4 {
  return new Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z);
}

/** Satu gerombol daun: kotak-kotak bertekstur daun yang arah normalnya dari pusat, supaya cahayanya membulat. */
interface Clump {
  y: number;
  /** Jari-jari mendatar dan tegak. */
  r: number;
  h: number;
  cards: number;
  size: number;
}

function foliage(c: Clump, rand: () => number): BufferGeometry {
  const [pos, nor, uv, col, idx]: [number[], number[], number[], number[], number[]] = [[], [], [], [], []];
  const [low, high, tint] = [new Color("#36561f"), new Color("#93b04c"), new Color()];
  const [n, u, v, p] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < c.cards; i++) {
    // Titik tersebar rata di permukaan bola, sedikit masuk ke dalam.
    const y = 1 - (2 * (i + 0.5)) / c.cards;
    const ring = Math.sqrt(1 - y * y);
    const turn = i * 2.39996 + rand() * 0.6;
    const depth = 0.62 + rand() * 0.34;
    n.set(Math.cos(turn) * ring, y, Math.sin(turn) * ring);
    p.set(n.x * c.r * depth, c.y + n.y * c.h * depth, n.z * c.r * depth);
    u.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(n).normalize();
    v.copy(n).cross(u).normalize();
    // Miring acak supaya tepinya tidak membentuk bola mulus.
    v.addScaledVector(n, (rand() - 0.5) * 1.3).normalize();
    const half = (c.size * (0.8 + rand() * 0.45)) / 2;
    tint.copy(low).lerp(high, Math.min(1, Math.max(0, 0.5 + n.y * 0.45 + (rand() - 0.5) * 0.35)));
    const first = pos.length / 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      pos.push(p.x + (u.x * sx + v.x * sy) * half, p.y + (u.y * sx + v.y * sy) * half, p.z + (u.z * sx + v.z * sy) * half);
      nor.push(n.x, Math.max(n.y, -0.2) + 0.35, n.z);
      uv.push((sx + 1) / 2, (sy + 1) / 2);
      col.push(tint.r, tint.g, tint.b);
    }
    idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Tanaman yang digambar dengan InstancedMesh. Yang jauh tidak membentuk bayangan. */
class Plants {
  private near: Matrix4[] = [];
  private far: Matrix4[] = [];

  add(x: number, z: number, s: number, rand: () => number): void {
    const m = new Matrix4().makeRotationY(rand() * 6.28).scale(new Vector3(s, s * (0.9 + rand() * 0.25), s)).setPosition(x, 0.1, z);
    (Math.hypot(x, z) > SHADOW_REACH ? this.far : this.near).push(m);
  }

  meshes(geo: BufferGeometry, material: Material, rand: () => number, cast = false): InstancedMesh[] {
    const c = new Color();
    return [this.near, this.far].map((list, i) => {
      const mesh = new InstancedMesh(geo, material, list.length);
      list.forEach((m, k) => {
        mesh.setMatrixAt(k, m);
        mesh.setColorAt(k, c.setRGB(0.8 + rand() * 0.45, 0.85 + rand() * 0.3, 0.8 + rand() * 0.25));
      });
      mesh.castShadow = cast && i === 0;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      return mesh;
    });
  }
}

/** Ruko: muka menghadap +z lokal, titik asal di tengah muka bangunan. */
function ruko(l: Layers, w: number, floors: number, rand: () => number, corner = false): void {
  const { solid } = l;
  const h = 3.6 + (floors - 1) * 3.2;
  const any = (list: string[]) => list[Math.floor(rand() * list.length)]!;
  const wall = any(FACADES);
  const sign = any(SIGNS);
  solid.box(w, h, RUKO_DEPTH, 0, h / 2, -RUKO_DEPTH / 2, wall);
  solid.box(w + 0.06, 0.7, 0.25, 0, h + 0.2, -0.12, wall).box(w + 0.06, 0.7, 0.25, 0, h + 0.2, -RUKO_DEPTH + 0.12, wall);
  solid.box(w - 0.5, 2.5, 0.08, 0, 1.4, 0.02, rand() < 0.35 ? "#8e979a" : "#3b4245");
  solid.box(w - 0.1, 0.8, 0.22, 0, 3.15, 0.14, sign).box(w * 0.55, 0.26, 0.05, 0, 3.15, 0.28, "#f6f5ee");
  if (rand() < 0.7) solid.box(w - 0.3, 0.08, 1.5, 0, 2.66, 0.75, any(["#c9ccc6", sign, "#4f7f9b"]));
  const cols = Math.max(2, Math.round(w / 1.8));
  for (let f = 1; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const x = -w / 2 + ((c + 0.5) * w) / cols;
      (rand() < 0.4 ? l.glassLit : l.glass).box((w / cols) * 0.62, 1.5, 0.08, x, 3.6 + (f - 0.5) * 3.2 + 0.1, 0.03, "#ffffff");
    }
    if (corner)
      for (const x of [-1, 1])
        for (const z of [-2.2, -5.5, -8.8]) (rand() < 0.4 ? l.glassLit : l.glass).box(1.7, 1.5, 0.08, (x * w) / 2 + x * 0.02, 3.6 + (f - 0.5) * 3.2 + 0.1, z, "#ffffff", Math.PI / 2);
    solid.box(w, 0.16, 0.45, 0, 3.6 + (f - 1) * 3.2 + 0.08, 0.2, "#f3f1ea");
  }
  if (rand() < 0.65) solid.shape(TANK, (rand() - 0.5) * (w - 1.6), h + 1.5, -4 - rand() * 4, rand() < 0.6 ? "#d9772b" : "#3f78a8").box(1.2, 0.9, 1.2, 0, h + 0.45, -8.5, "#b9b7ae");
}

function office(l: Layers, w: number, d: number, floors: number, wall: string, rand: () => number): void {
  const h = floors * 3.4;
  l.solid.box(w, h, d, 0, h / 2, 0, wall).box(w * 0.4, 2.2, d * 0.4, 0, h + 1.1, 0, "#aeb3b1");
  for (let f = 0; f < floors; f++) {
    const y = f * 3.4 + 2;
    for (const [span, yaw, off] of [[w, 0, d], [w, Math.PI, d], [d, Math.PI / 2, w], [d, -Math.PI / 2, w]] as const) {
      const n = Math.floor(span / 2.6);
      for (let c = 0; c < n; c++) {
        const u = -span / 2 + ((c + 0.5) * span) / n;
        const layer = rand() < 0.3 ? l.glassLit : l.glass;
        layer.box((span / n) * 0.8, 2, 0.08, Math.cos(yaw) * u + Math.sin(yaw) * (off / 2 + 0.02), y, -Math.sin(yaw) * u + Math.cos(yaw) * (off / 2 + 0.02), "#ffffff", yaw);
      }
    }
  }
}

function house(b: Builder, rand: () => number): void {
  const w = 6 + rand() * 3;
  const d = 7 + rand() * 3;
  const h = rand() < 0.25 ? 6 : 3.1;
  b.box(w, h, d, 0, h / 2, 0, FACADES[Math.floor(rand() * FACADES.length)]!);
  b.add(GABLE, ROOFS[Math.floor(rand() * ROOFS.length)]!, scaled(0, h, 0, w + 1.2, 2.1, d + 1));
}

/** Masjid kecil dengan kubah hijau dan menara. */
function mosque(l: Layers): void {
  const b = l.solid;
  b.box(26, 0.3, 26, 0, 0.15, 0, "#b8b3a5").box(16, 6, 16, 0, 3.2, -1, "#f3f2ec").box(17, 0.5, 17, 0, 6.4, -1, "#356f55");
  b.box(8, 1.6, 8, 0, 7.4, -1, "#f3f2ec").add(new SphereGeometry(3.7, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), "#347a5b", scaled(0, 8.2, -1, 1, 1.12, 1));
  b.add(new CylinderGeometry(0.08, 0.08, 1.8, 6), "#e2bd3f", scaled(0, 13, -1, 1, 1, 1));
  for (let i = -2; i <= 2; i++) {
    l.glassLit.box(1.6, 3.4, 0.1, i * 3, 2.6, 7.05, "#ffffff").box(1.6, 3.4, 0.1, -8.05, 2.6, i * 3 - 1, "#ffffff", Math.PI / 2);
  }
  b.add(new CylinderGeometry(0.95, 1.25, 19, 10), "#f3f2ec", scaled(-10.5, 9.5, 9.5, 1, 1, 1));
  b.add(new CylinderGeometry(1.7, 1.4, 0.7, 10), "#356f55", scaled(-10.5, 15.4, 9.5, 1, 1, 1));
  b.add(new ConeGeometry(1.25, 3.2, 10), "#347a5b", scaled(-10.5, 20.6, 9.5, 1, 1, 1));
}

/** Pom bensin: kanopi rendah, supaya tidak menutupi pandangan bawaan. */
function fuelStation(l: Layers): void {
  const b = l.solid;
  b.box(26, 0.1, 24, 0, 0.14, 0, "#8f8f8a").box(17, 0.9, 11, 0, 5.4, 2, "#f4f4ef").box(17.1, 0.4, 11.1, 0, 5.2, 2, "#a83a30");
  for (const x of [-6, 0, 6]) {
    b.box(0.4, 5, 0.4, x, 2.6, 2, "#e4e4de").box(0.8, 1.7, 0.55, x, 1.1, 4, "#a83a30").box(0.8, 1.7, 0.55, x, 1.1, 0, "#a83a30").box(1.6, 0.25, 6, x, 0.25, 2, "#e6c433");
  }
  b.box(13, 3.6, 5, 0, 1.9, -9, "#f0efe8").box(13.1, 0.7, 5.1, 0, 3.5, -9, "#2f5f8a");
  l.glassLit.box(11, 2, 0.1, 0, 1.6, -6.46, "#ffffff");
}

/** Pedagang kaki lima: tenda biru, meja, dan bangku. */
function stall(b: Builder, color: string): void {
  for (const x of [-1.6, 1.6]) for (const z of [-1.2, 1.2]) b.box(0.08, 2.3, 0.08, x, 1.3, z, "#777d7f");
  b.add(GABLE, color, new Matrix4().makeRotationY(Math.PI / 2).scale({ x: 3.2, y: 0.7, z: 4 } as never).setPosition(0, 2.4, 0));
  b.box(2.8, 0.8, 0.7, 0, 0.55, -0.7, "#d5d9d6").box(2.2, 0.08, 0.7, 0, 0.85, 0.7, "#8a6a47").box(2.2, 0.4, 0.25, 0, 0.35, 1.3, "#b1372c");
}

function sidewalk(): ExtrudeGeometry {
  const a = ROAD_HALF;
  const w = a + SIDEWALK;
  const s = new Shape();
  s.moveTo(a, ROAD_END);
  s.lineTo(a, a + CORNER);
  s.absarc(a + CORNER, a + CORNER, CORNER, Math.PI, Math.PI * 1.5, false);
  s.lineTo(ROAD_END, a);
  s.lineTo(ROAD_END, w);
  s.lineTo(w, w);
  s.lineTo(w, ROAD_END);
  s.closePath();
  return new ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false, curveSegments: 10 }).rotateX(Math.PI / 2).translate(0, 0.16, 0);
}

function roads(b: Builder): void {
  const paint = "#dedbd0";
  const flat = (w: number, d: number, x: number, z: number, color = paint) => b.box(w, 0.02, d, x, 0.045, z, color);
  for (const a of ARMS) {
    b.at(0, 0, a.yaw + Math.PI); // +z menjauhi pusat, -x sisi lajur masuk
    for (let z = STOP + 16; z < ROAD_END; z += 6) flat(0.16, 3, 0, z + 1.5);
    flat(0.16, 15, 0, STOP + 7.5);
    for (const x of [-1, 1]) flat(0.14, ROAD_END - STOP, x * (ROAD_HALF - 0.45), (ROAD_END + STOP) / 2);
    flat(ROAD_HALF - 0.2, 0.5, -ROAD_HALF / 2, STOP);
    for (let x = -ROAD_HALF + 0.55; x < ROAD_HALF; x += 0.93) flat(0.5, 2.9, x, STOP - 2.6);
    for (const z of [STOP + 9, STOP + 28]) {
      flat(0.18, 2.4, -LANE, z);
      b.add(new ConeGeometry(0.5, 1.1, 3).rotateX(-Math.PI / 2).scale(1, 0.02, 1), paint, scaled(-LANE, 0.05, z - 1.6, 1, 1, 1));
    }
    // Kereb hitam putih dan ubin pemandu kuning.
    for (const x of [-1, 1]) {
      for (let i = 0, z = ROAD_HALF + CORNER; z < ROAD_END; i++, z += 1.2) b.box(0.22, 0.2, 1.2, x * (ROAD_HALF + 0.06), 0.1, z + 0.6, i % 2 === 0 ? "#cfccc2" : "#45484a");
      b.box(0.4, 0.03, ROAD_END - ROAD_HALF - 3, x * (ROAD_HALF + 1.7), 0.175, (ROAD_END + ROAD_HALF + 3) / 2, "#b9933a");
    }
  }
}

/** Isi keempat sudut kota. `rowsFrom`: jarak dari simpang tempat deretan ruko dimulai, supaya bangunan sudut punya tempat. */
const BLOCKS = [
  { sx: -1, sz: -1, block: "office", rowsFrom: 12 },
  { sx: -1, sz: 1, block: "fuel", rowsFrom: 42 },
  { sx: 1, sz: -1, block: "mosque", rowsFrom: 42 },
  { sx: 1, sz: 1, block: "park", rowsFrom: 74 },
] as const;

const RAIN_COUNT = 480;
const RAIN_SPAN = 136;
const RAIN_HEIGHT = 44;

function setRepeat(maps: PbrMaps, rx: number, ry: number): PbrMaps {
  maps.map.repeat.set(rx, ry);
  maps.roughnessMap.repeat.set(rx, ry);
  maps.bumpMap.repeat.set(rx, ry);
  return maps;
}

function rainStreakGeometry(): BufferGeometry {
  const hw = 0.024;
  const hh = 1.4;
  const pos = new Float32Array([
    -hw, -hh, 0, hw, -hh, 0, hw, hh, 0, -hw, hh, 0,
    0, -hh, -hw, 0, -hh, hw, 0, hh, hw, 0, hh, -hw,
  ]);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}

export class City {
  readonly group = new Group();
  private glass = new MeshStandardMaterial({ roughness: 0.2, metalness: 0.5 });
  private glassLit = new MeshStandardMaterial({ roughness: 0.4 });
  private bulbs = new MeshBasicMaterial();
  private roadMats: MeshStandardMaterial[] = [];
  private pavementMat: MeshStandardMaterial;
  private poolMat: MeshBasicMaterial;
  private pools: InstancedMesh;
  private windTime = { value: 0 };
  private windAmp = { value: 0.11 };
  private isRain = false;
  private rain: InstancedMesh;
  private rainX = new Float32Array(RAIN_COUNT);
  private rainY = new Float32Array(RAIN_COUNT);
  private rainZ = new Float32Array(RAIN_COUNT);
  private rainSpeed = new Float32Array(RAIN_COUNT);
  private rainMat = new Matrix4();
  private rainTilt = new Matrix4().makeRotationZ(0.14);
  private lastRainTime = -1;

  constructor() {
    const rand = makeRng(20);
    const layers: Layers = { solid: new Builder(), glass: new Builder(), glassLit: new Builder() };
    const { solid } = layers;
    const bulbs = new Builder();
    const trees = new Plants();
    const shrubs = new Plants();
    const each = (fn: (l: Builder) => void) => [layers.solid, layers.glass, layers.glassLit].forEach(fn);
    // Bayangan hanya dihitung di sekitar simpang, jadi bangunan jauh dipisah agar tidak ikut digambar ke peta bayangan.
    const far = new Builder();
    const place = (x: number, z: number, yaw: number) => {
      layers.solid = Math.hypot(x, z) > SHADOW_REACH ? far : solid;
      each((l) => l.at(x, z, yaw));
    };

    roads(solid);
    solid.contact = far.contact = true;

    for (const { sx, sz, block, rowsFrom } of BLOCKS) {
      const at = (x: number, z: number): Vec => [sx * x, sz * z];
      /** Menghadap jalan timur-barat (x) atau utara-selatan (z). */
      const face = { x: sz > 0 ? Math.PI : 0, z: sx > 0 ? -Math.PI / 2 : Math.PI / 2 };

      // Deretan ruko di kedua sisi tiap lengan. Dekat simpang disisakan untuk bangunan sudut.
      for (const axis of ["x", "z"] as const) {
        let along: number = axis === "z" ? Math.max(rowsFrom, FRONT + RUKO_DEPTH + 2) : rowsFrom;
        let first = true;
        while (along < ROAD_END - 8) {
          const w = 4.6 + rand() * 2.2;
          if (rand() < 0.1) {
            along += 5;
            continue;
          }
          const mid = along + w / 2;
          place(...(axis === "x" ? at(mid, FRONT) : at(FRONT, mid)), face[axis]);
          ruko(layers, w, 2 + Math.floor(rand() * 2.6), rand, first);
          first = false;
          along += w + 0.05;
        }
      }
      // Permukiman beratap genteng di belakang ruko.
      for (let x = 34; x < 150; x += 12.5)
        for (let z = 34; z < 150; z += 13) {
          if (Math.hypot(x, z) < rowsFrom + 16 || rand() < 0.16) continue;
          const [hx, hz] = at(x + rand() * 2, z + rand() * 2);
          const b = Math.hypot(hx, hz) > SHADOW_REACH ? far : solid;
          b.at(hx, hz, rand() < 0.5 ? face.x : face.z);
          if (rand() < 0.3) {
            trees.add(...at(x, z), 1.5, rand);
            trees.add(...at(x + 5, z + 3), 1.2, rand);
          } else house(b, rand);
        }

      const plant = (list: [number, number][], size: number, spread: number) => list.forEach(([p, q]) => trees.add(...at(p, q), size + rand() * spread, rand));
      if (block === "office") {
        place(...at(38, 37), face.x);
        office(layers, 20, 16, 9, "#8e999c", rand);
        place(...at(66, 40), face.x);
        office(layers, 15, 15, 6, "#b7a890", rand);
      } else if (block === "mosque") {
        place(...at(25, 25), face.x);
        mosque(layers);
        plant([[13.5, 13.5], [38, 13], [13, 38], [40, 39]], 1.2, 0.4);
      } else if (block === "fuel") {
        place(...at(25, 25), face.x);
        fuelStation(layers);
        plant([[13, 39], [39, 39], [41, 14]], 1.2, 0.4);
      } else {
        // Taman, selalu di sisi yang paling dekat dengan kamera bawaan.
        solid.at(24, 24).box(29, 0.12, 29, 0, 0.1, 0, "#769a44");
        solid.at(24, 24, Math.PI / 4).box(2.4, 0.05, 36, 0, 0.19, 0, "#b5a88f").box(36, 0.05, 2.4, 0, 0.19, 0, "#b5a88f");
        solid.at(...at(24, 24)).add(new CylinderGeometry(4.2, 4.2, 0.4, 28), "#b5a88f", scaled(0, 0.25, 0, 1, 1, 1)).add(new CylinderGeometry(0.5, 1.1, 4.6, 6), "#e9e7dd", scaled(0, 2.6, 0, 1, 1, 1));
        plant([[14, 31], [34, 15], [36, 27], [27, 36], [15, 22], [22, 14]], 1.1, 0.3);
        solid.at(...at(12.5, 35.5), face.z);
        stall(solid, "#356a94");
        solid.at(...at(35.5, 12.5), face.x);
        stall(solid, "#b9742f");
        // Rumah satu lantai di antara taman dan deretan ruko, supaya lajur di dekat kamera tidak tertutup.
        for (const [p, q] of [[47, 17], [60, 17], [17, 47], [17, 60]] as const) {
          solid.at(...at(p, q), p > q ? face.x : face.z);
          house(solid, () => 0.5 + rand() * 0.45);
        }
        for (let k = 13; k < 38; k += 1.3) {
          shrubs.add(...at(k, 10.6), 0.75, rand);
          shrubs.add(...at(10.6, k), 0.75, rand);
        }
      }
    }
    // Pohon, palem, dan lampu jalan di trotoar.
    const poolAt: Matrix4[] = [];
    for (const a of ARMS)
      for (const side of [-1, 1]) {
        for (let d = 24; d < ROAD_END; d += 13) {
          const x = -a.hx * d + a.lx * side * (ROAD_HALF + 2.6);
          const z = -a.hz * d + a.lz * side * (ROAD_HALF + 2.6);
          trees.add(x, z, 0.95 + rand() * 0.3, rand);
        }
        // Bak tanaman di antara pohon.
        for (let d = 30.5; d < ROAD_END; d += 13) {
          const [x, z] = [-a.hx * d + a.lx * side * (ROAD_HALF + 2.5), -a.hz * d + a.lz * side * (ROAD_HALF + 2.5)];
          (d > SHADOW_REACH ? far : solid).at(x, z, a.yaw).box(1.1, 0.42, 6, 0, 0.35, 0, "#8d887d");
          for (let k = -2; k <= 2; k++) shrubs.add(x + a.hx * k * 1.15, z + a.hz * k * 1.15, 0.7 + rand() * 0.2, rand);
        }
        for (let d = 18 + (side > 0 ? 0 : 13); d < ROAD_END; d += 26) {
          const yaw = a.yaw + (side > 0 ? 0 : Math.PI);
          const x = -a.hx * d + a.lx * side * (ROAD_HALF + 0.7);
          const z = -a.hz * d + a.lz * side * (ROAD_HALF + 0.7);
          solid.at(x, z, yaw).box(0.16, 8, 0.16, 0, 4, 0, "#69757a").box(2.6, 0.12, 0.12, -1.25, 8, 0, "#69757a").box(1, 0.16, 0.34, -2.5, 7.95, 0, "#59656a");
          bulbs.at(x, z, yaw).box(0.8, 0.05, 0.26, -2.5, 7.85, 0, "#ffffff");
          poolAt.push(new Matrix4().makeScale(15, 1, 15).setPosition(x - a.lx * side * 2.5, 0.08, z - a.lz * side * 2.5));
        }
      }

    const leaves = new MeshLambertMaterial({ ...leafTextures(), alphaTest: 0.5, vertexColors: true, side: DoubleSide });
    leaves.customProgramCacheKey = () => "vrooo-foliage-wind";
    leaves.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.windTime;
      shader.uniforms.uWindAmp = this.windAmp;
      shader.vertexShader = "uniform float uWindTime;\nuniform float uWindAmp;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float windMask = smoothstep(0.4, 3.2, position.y);
        float windPhase = 0.0;
        #ifdef USE_INSTANCING
          windPhase = instanceMatrix[3].x * 0.17 + instanceMatrix[3].z * 0.23;
        #endif
        float gust = sin(uWindTime * 1.45 + windPhase + position.y * 0.35);
        float flutter = cos(uWindTime * 2.1 + windPhase * 1.3 + position.x * 0.7) * 0.45;
        transformed.x += (gust + flutter) * uWindAmp * windMask;
        transformed.z += sin(uWindTime * 1.15 + windPhase * 0.9 + position.z * 0.5) * uWindAmp * 0.65 * windMask;`,
      );
    };
    const bark = new MeshLambertMaterial({ vertexColors: true });
    const trunk = new Builder().add(TRUNK, "#5b4a38", scaled(0, 1.6, 0, 1, 3.4, 1)).build();
    this.group.add(
      ...trees.meshes(foliage({ y: 3.9, r: 2, h: 1.75, cards: 46, size: 1.95 }, rand), leaves, rand),
      ...trees.meshes(trunk, bark, rand, true),
      // Bayangan tajuk memakai bola sederhana yang tidak terlihat. Menggambar tiap helai daun ke peta bayangan terlalu mahal.
      ...trees.meshes(new IcosahedronGeometry(1, 1).scale(1.9, 1.6, 1.9).translate(0, 3.9, 0), new MeshBasicMaterial({ colorWrite: false, depthWrite: false }), rand, true).slice(0, 1),
      ...shrubs.meshes(foliage({ y: 0.75, r: 0.75, h: 0.55, cards: 10, size: 1.1 }, rand), leaves, rand),
    );

    const lit = new MeshLambertMaterial({ vertexColors: true });
    const add = (m: Mesh, cast: boolean) => {
      m.castShadow = cast;
      m.receiveShadow = true;
      this.group.add(m);
    };
    add(new Mesh(solid.build(), lit), true);
    add(new Mesh(far.build(), lit), false);
    add(new Mesh(layers.glass.build(), this.glass), false);
    add(new Mesh(layers.glassLit.build(), this.glassLit), false);
    this.group.add(new Mesh(bulbs.build(), this.bulbs));

    add(new Mesh(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2).translate(0, -0.02, 0), new MeshLambertMaterial({ map: grassTexture() })), false);
    const pavingMaps = pavingPbrMaps();
    this.pavementMat = new MeshStandardMaterial({ ...pavingMaps, bumpScale: 0.025, roughness: 0.88, metalness: 0.02 });
    for (const yaw of [0, 1, 2, 3]) {
      const m = new Mesh(sidewalk(), this.pavementMat);
      m.rotation.y = (yaw * Math.PI) / 2;
      add(m, false);
    }
    const straightMaps = setRepeat(asphaltPbrMaps({ tracks: true }), 1, 30);
    const straightMat = new MeshStandardMaterial({ ...straightMaps, bumpScale: 0.035, metalness: 0.04, roughness: 0.88 });
    const centerMaps = setRepeat(asphaltPbrMaps({ tracks: false }), 2, 2);
    const centerMat = new MeshStandardMaterial({ ...centerMaps, bumpScale: 0.035, metalness: 0.04, roughness: 0.88 });
    this.roadMats = [straightMat, centerMat];
    for (const turned of [false, true]) {
      const road = new Mesh(new PlaneGeometry((ROAD_HALF + 0.1) * 2, ROAD_END * 2).rotateX(-Math.PI / 2), straightMat);
      road.position.y = turned ? 0.02 : 0.015;
      if (turned) road.rotation.y = Math.PI / 2;
      add(road, false);
    }
    // Aspal di lengkung sudut.
    const box = new Mesh(new PlaneGeometry(2 * (ROAD_HALF + CORNER), 2 * (ROAD_HALF + CORNER)).rotateX(-Math.PI / 2), centerMat);
    box.position.y = 0.025;
    add(box, false);

    this.poolMat = new MeshBasicMaterial({ map: glowTexture(), color: "#ffcf87", transparent: true, opacity: 0.34, depthWrite: false, blending: AdditiveBlending });
    this.pools = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.poolMat, poolAt.length);
    poolAt.forEach((m, i) => this.pools.setMatrixAt(i, m));
    this.pools.frustumCulled = false;
    this.group.add(this.pools);

    const rainRand = makeRng(31);
    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainX[i] = (rainRand() - 0.5) * RAIN_SPAN;
      this.rainY[i] = rainRand() * RAIN_HEIGHT;
      this.rainZ[i] = (rainRand() - 0.5) * RAIN_SPAN;
      this.rainSpeed[i] = 26 + rainRand() * 14;
    }
    this.rain = new InstancedMesh(
      rainStreakGeometry(),
      new MeshBasicMaterial({ color: "#d4e4f4", transparent: true, opacity: 0.44, depthWrite: false, side: DoubleSide, forceSinglePass: true }),
      RAIN_COUNT,
    );
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.group.add(this.rain);
  }

  setTheme(theme: Theme): void {
    this.glass.color.set(theme.glass);
    this.glassLit.color.set(theme.glassLit);
    this.glassLit.emissive.set(theme.lampsOn ? theme.glassLit : "#000000");
    this.glassLit.emissiveIntensity = 0.75;
    this.bulbs.color.set(theme.lampsOn ? "#fff0c8" : "#cfd4d2");
    this.poolMat.opacity = theme.rain ? 0.44 : 0.34;
    this.pools.visible = theme.lampsOn;
    for (const mat of this.roadMats) {
      mat.color.set(theme.asphaltColor);
      mat.roughness = theme.asphaltRoughness;
      mat.envMapIntensity = theme.asphaltEnv;
    }
    this.pavementMat.roughness = theme.pavingRoughness;
    this.isRain = theme.rain;
    this.lastRainTime = -1;
  }

  update(nowSec: number, reducedMotion: boolean): void {
    if (reducedMotion) {
      this.windTime.value = 0;
      this.windAmp.value = 0;
      this.rain.visible = false;
      return;
    }
    this.windTime.value = nowSec;
    this.windAmp.value = this.isRain ? 0.18 : 0.11;
    this.rain.visible = this.isRain;
    if (!this.isRain || nowSec === this.lastRainTime) return;
    this.lastRainTime = nowSec;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const y = (((this.rainY[i]! - nowSec * this.rainSpeed[i]!) % RAIN_HEIGHT) + RAIN_HEIGHT) % RAIN_HEIGHT;
      this.rainMat.copy(this.rainTilt).setPosition(this.rainX[i]!, y, this.rainZ[i]!);
      this.rain.setMatrixAt(i, this.rainMat);
    }
    this.rain.instanceMatrix.needsUpdate = true;
  }
}
