import {
  AdditiveBlending, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry,
} from "three";
import type { Track } from "../sim/recording.ts";
import { lightAt } from "../sim/replay.ts";
import { Builder } from "./builder.ts";
import { ARMS, LANE, ROAD_HALF, STOP } from "./layout.ts";
import { glowTexture } from "./textures.ts";
import type { Theme } from "./themes.ts";

const LAMP = { red: "#ff3b2b", yellow: "#ffb81f", green: "#22e07f" } as const;
const ORDER = ["red", "yellow", "green"] as const;
const OFF = { red: "#3a1512", yellow: "#3a2c10", green: "#0f3322" } as const;

const POLE_SIDE = ROAD_HALF + 0.75;
const HEAD_Y = 5.35;
/** Pusat dua kepala lampu per arah: di atas lajur dan di tiang. */
const HEADS = [{ side: LANE, y: HEAD_Y }, { side: POLE_SIDE, y: 3.1 }];

/**
 * Lampu dan pantulannya di aspal untuk satu persimpangan. Sengaja tanpa papan hitung mundur: rencana koreksi di tengah
 * hijau (ODV 6.4) akan membuat angkanya melompat, dan pengendara membacanya sebagai lampu rusak.
 */
export class Signals {
  readonly group = new Group();
  private bulbs: InstancedMesh;
  private glow: InstancedMesh;
  private glowMaterial: MeshBasicMaterial;
  private glowBoost = 1;
  private tmpMat = new Matrix4();
  private tmpScale = new Matrix4();
  private tmpColor = new Color();

  constructor() {
    const solid = new Builder();
    this.bulbs = new InstancedMesh(new SphereGeometry(0.19, 14, 10), new MeshBasicMaterial({ toneMapped: false }), ARMS.length * HEADS.length * 3);
    this.glowMaterial = new MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: AdditiveBlending });
    this.glow = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.glowMaterial, ARMS.length);
    this.bulbs.frustumCulled = false;
    this.glow.frustumCulled = false;

    const m = this.tmpMat;
    ARMS.forEach((a, i) => {
      // Kerangka lokal: +z searah kendaraan masuk, +x ke kiri pengemudi, titik asal di garis berhenti.
      const ox = -a.hx * STOP;
      const oz = -a.hz * STOP;
      solid.at(ox, oz, a.yaw);
      solid.box(0.2, 6, 0.2, POLE_SIDE, 3, 0.4, "#3f4a4e").box(0.5, 0.25, 0.5, POLE_SIDE, 0.25, 0.4, "#f0c12c");
      solid.box(POLE_SIDE - LANE + 0.5, 0.14, 0.14, (POLE_SIDE + LANE - 0.5) / 2, 5.95, 0.4, "#3f4a4e");
      for (const h of HEADS) solid.box(0.62, 1.72, 0.32, h.side, h.y, 0.4, "#15191b").box(0.74, 1.84, 0.04, h.side, h.y, 0.58, "#2b3134");

      const local = new Matrix4().makeRotationY(a.yaw).setPosition(ox, 0, oz);
      HEADS.forEach((h, j) =>
        ORDER.forEach((_, k) => this.bulbs.setMatrixAt((i * HEADS.length + j) * 3 + k, m.copy(local).multiply(new Matrix4().makeTranslation(h.side, h.y + 0.54 - k * 0.54, 0.24))))
      );
      this.glow.setMatrixAt(i, m.copy(local).multiply(this.tmpScale.makeScale(9, 1, 9)).setPosition(ox + a.lx * LANE, 0.07, oz + a.lz * LANE));
    });
    const poles = new Mesh(solid.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }));
    poles.castShadow = true;
    this.group.add(poles, this.bulbs, this.glow);
  }

  setTheme(theme: Theme): void {
    this.glowMaterial.opacity = Math.min(1, theme.signalGlow);
    this.glowBoost = theme.rain ? 1.32 : theme.lampsOn ? 1.12 : 1;
    const size = theme.rain ? 11.8 : theme.lampsOn ? 9.8 : 9;
    ARMS.forEach((a, i) => {
      const ox = -a.hx * STOP;
      const oz = -a.hz * STOP;
      this.tmpMat.makeRotationY(a.yaw).multiply(this.tmpScale.makeScale(size, 1, size)).setPosition(ox + a.lx * LANE, 0.07, oz + a.lz * LANE);
      this.glow.setMatrixAt(i, this.tmpMat);
    });
    this.glow.instanceMatrix.needsUpdate = true;
  }

  update(rec: Track, t: number): void {
    const c = this.tmpColor;
    ARMS.forEach((a, i) => {
      const light = lightAt(rec, a.id, t);
      HEADS.forEach((_, j) => ORDER.forEach((name, k) => this.bulbs.setColorAt((i * HEADS.length + j) * 3 + k, c.set(name === light ? LAMP[name] : OFF[name]))));
      c.set(LAMP[light]).multiplyScalar(this.glowBoost);
      this.glow.setColorAt(i, c);
    });
    this.bulbs.instanceColor!.needsUpdate = true;
    this.glow.instanceColor!.needsUpdate = true;
  }
}
