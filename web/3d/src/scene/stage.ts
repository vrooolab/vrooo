import {
  ACESFilmicToneMapping, Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera,
  PMREMGenerator, PlaneGeometry, Raycaster, RingGeometry, Scene, Vector3, WebGLRenderer, ConeGeometry, Plane, Vector2,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Track } from "../sim/recording.ts";
import { sizeOf } from "../sim/trajectory.ts";
import { City } from "./city.ts";
import { ARMS, ROAD_END, ROAD_HALF, STOP, armPoint } from "./layout.ts";
import { Signals } from "./signals.ts";
import { THEMES } from "./themes.ts";
import type { ThemeId } from "./themes.ts";
import { Fleet } from "./vehicles.ts";

export type CameraPreset = "aerial" | "top" | "street";

export interface StageOptions {
  /** false: tanpa kontrol kamera dan label, jadi sentuhan tetap menggulir halaman. */
  interactive: boolean;
  /** Kendaraan boleh berbelok. */
  turns?: boolean;
  /** Pengali jarak kamera bawaan. */
  zoom?: number;
}

/** Sudut pengambilan gambar tetap. */
export interface Shot {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
  /** Menggeser gambar, dalam pecahan lebar dan tinggi. Positif berarti isi bergeser ke kanan dan ke bawah. */
  shift?: [number, number];
}

const PRESETS: { [id in CameraPreset]: { pos: [number, number, number]; target: [number, number, number] } } = {
  aerial: { pos: [58, 66, 78], target: [0, 0, 2] },
  top: { pos: [0, 128, 0.1], target: [0, 0, 0] },
  street: { pos: [3.4, 5.2, 46], target: [-1.2, 2.2, 0] },
};

/** Sudut pandang mendatar minimum, supaya simpang tetap muat di panel yang sempit. */
const FOV = 36;
const MIN_RATIO = 0.8;

/** Kendaraan yang sama ada di kedua sisi, jadi cukup diingat arah dan urutannya. */
export interface VehicleRef {
  groupId: string;
  index: number;
}

interface Side {
  pane: HTMLElement;
  group: Group;
  fleet: Fleet;
  signals: Signals;
  marker: Group;
  rec: Track | null;
  camera: PerspectiveCamera;
  labels: HTMLElement[];
  focus: Vector3;
}

export interface PaneRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Satu kota dan satu kamera, digambar dua kali: sekali untuk tiap sisi, masing-masing dengan kendaraan dan lampunya. */
export class Stage {
  readonly sides: Side[];
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 1, 700);
  private controls: OrbitControls | null = null;
  private city = new City();
  private zoom: number;
  private zone: Mesh;
  private theme: ThemeId = "dusk";
  private fov = FOV;
  private shift: [number, number] = [0, 0];
  private hemi = new HemisphereLight();
  private sun = new DirectionalLight();
  private container: HTMLElement;
  private dirty = true;
  private lastT = -1;
  private selected: VehicleRef | null = null;
  private following = false;
  private preset: CameraPreset = "aerial";
  private ratio = Math.min(window.devicePixelRatio, 1.75);
  private lastFrame = 0;
  private frames = 0;
  private drew = false;
  private stalls = 0;
  private slow = { frames: 0, ms: 0 };

  constructor(canvas: HTMLCanvasElement, container: HTMLElement, panes: HTMLElement[], options: StageOptions = { interactive: true }) {
    this.container = container;
    this.zoom = options.zoom ?? 1;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.setScissorTest(true);
    // Satu panel cukup memperbarui bayangan tiap dua frame. Dua panel berbagi satu peta, jadi harus tiap gambar.
    this.renderer.shadowMap.autoUpdate = panes.length > 1;

    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.fog = new Fog("#ffffff", 150, 330);
    this.scene.background = new Color();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.bias = -0.0004;
    Object.assign(this.sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 1, far: 280 });
    // Jalur masuk yang sedang ditunjuk. Tampil di kedua sisi, karena kendaraannya juga masuk ke kedua sisi.
    const long = ROAD_END - STOP;
    this.zone = new Mesh(
      new PlaneGeometry(ROAD_HALF - 0.6, long).rotateX(-Math.PI / 2).translate(ROAD_HALF / 2 - 0.1, 0.09, -long / 2 - STOP),
      new MeshBasicMaterial({ color: "#f4cf77", transparent: true, opacity: 0.34, depthWrite: false }),
    );
    this.zone.visible = false;
    this.scene.add(this.hemi, this.sun, this.city.group, this.zone);

    this.sides = panes.map((pane) => this.makeSide(pane, options));
    if (options.interactive) {
      this.controls = new OrbitControls(this.camera, container);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.1;
      this.controls.minDistance = 14;
      this.controls.maxDistance = 190;
      this.controls.maxPolarAngle = Math.PI * 0.47;
      this.controls.addEventListener("change", () => (this.dirty = true));
      this.setPreset("aerial");
    }
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
  }

  private makeSide(pane: HTMLElement, options: StageOptions): Side {
    const group = new Group();
    const fleet = new Fleet(options.turns ?? false);
    const signals = new Signals();
    const marker = new Group();
    const yellow = new MeshBasicMaterial({ color: "#ffb000", toneMapped: false, depthTest: false, transparent: true });
    const ring = new Mesh(new RingGeometry(1.7, 2.15, 40).rotateX(-Math.PI / 2), yellow);
    ring.position.y = 0.15;
    const arrow = new Mesh(new ConeGeometry(0.8, 1.7, 4).rotateX(Math.PI), yellow);
    arrow.position.y = 5.6;
    ring.renderOrder = arrow.renderOrder = 10;
    marker.add(ring, arrow);
    marker.visible = false;
    group.add(fleet.group, signals.group, marker);
    this.scene.add(group);
    const labels = (options.interactive ? ARMS : []).map((a) => {
      const el = document.createElement("div");
      el.className = "arm-label";
      el.dataset.arm = a.id;
      pane.append(el);
      return el;
    });
    return { pane, group, fleet, signals, marker, rec: null, camera: new PerspectiveCamera(), labels, focus: new Vector3() };
  }

  setRecording(side: 0 | 1, rec: Track): void {
    this.sides[side]!.rec = rec;
    this.lastT = -1;
  }

  setTheme(id: ThemeId): void {
    const t = THEMES[id];
    this.theme = id;
    (this.scene.background as Color).set(t.sky);
    (this.scene.fog as Fog).color.set(t.sky);
    this.hemi.color.set(t.hemiSky);
    this.hemi.groundColor.set(t.hemiGround);
    this.hemi.intensity = t.hemi;
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunPower;
    this.sun.position.set(...t.sunPos);
    this.scene.environmentIntensity = t.env;
    this.city.setTheme(t);
    for (const s of this.sides) {
      s.fleet.setTheme(t);
      s.signals.setTheme(t);
    }
    this.lastT = -1;
  }

  setPreset(id: CameraPreset): void {
    this.preset = id;
    const p = PRESETS[id];
    if (this.controls === null) return;
    this.camera.position.set(...p.pos);
    if (id !== "street") this.camera.position.multiplyScalar(this.zoom);
    this.controls.target.set(...p.target);
    this.controls.update();
    this.dirty = true;
  }

  select(ref: VehicleRef | null): void {
    this.selected = ref;
    if (ref === null) this.setFollowing(false);
    this.lastT = -1;
  }

  setShot(shot: Shot): void {
    this.camera.position.set(...shot.pos);
    this.camera.lookAt(...shot.target);
    this.fov = shot.fov;
    this.shift = shot.shift ?? [0, 0];
    this.dirty = true;
  }

  /** Mengambil satu gambar diam sisi pertama ke kanvas lain, lalu mengembalikan panggung seperti semula. */
  snapshot(out: HTMLCanvasElement, shot: Shot, theme: ThemeId, t: number): void {
    const s = this.sides[0]!;
    if (s.rec === null) return;
    const before = this.theme;
    this.setTheme(theme);
    s.fleet.update(s.rec, t);
    s.signals.update(s.rec, t);
    const cam = new PerspectiveCamera(shot.fov, out.width / out.height, 1, 700);
    cam.position.set(...shot.pos);
    cam.lookAt(...shot.target);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(out.width, out.height, false);
    this.renderer.setViewport(0, 0, out.width, out.height);
    this.renderer.setScissor(0, 0, out.width, out.height);
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, cam);
    out.getContext("2d")!.drawImage(this.renderer.domElement, 0, 0);
    this.setTheme(before);
    this.renderer.setPixelRatio(this.ratio);
    this.frames = 0;
    // Jeda karena pengambilan gambar jangan dianggap perangkat lambat.
    this.slow = { frames: 0, ms: 0 };
    this.drew = false;
    this.resize();
  }

  setFollowing(on: boolean): void {
    if (this.controls === null) return;
    if (on && !this.following) {
      const dir = this.camera.position.clone().sub(this.controls.target).setLength(48);
      this.controls.target.set(0, 0, 0);
      this.camera.position.copy(dir);
    } else if (!on && this.following) this.setPreset(this.preset);
    this.following = on;
    this.controls.enablePan = !on;
    this.dirty = true;
  }

  resize(): void {
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight, false);
    this.dirty = true;
  }

  /**
   * Menurunkan resolusi 3D bila perangkat tidak sanggup sekitar 40 fps. Tidak pernah naik lagi, supaya tidak berkedip bolak-balik.
   * Dipanggil tiap frame, juga saat tidak ada yang digambar, supaya gambar yang sedang diam tidak dikira lambat.
   */
  private adaptResolution(): void {
    const now = performance.now();
    const ms = now - this.lastFrame;
    this.lastFrame = now;
    if (!this.drew) return;
    // Satu jeda panjang berarti tab baru aktif lagi. Jeda panjang beruntun berarti perangkatnya memang lambat.
    this.stalls = ms > 250 ? this.stalls + 1 : 0;
    if (this.stalls === 1) return;
    this.slow.frames++;
    this.slow.ms += Math.min(ms, 1000);
    if (this.slow.frames < 40 && this.slow.ms < 1500) return;
    const mean = this.slow.ms / this.slow.frames;
    this.slow = { frames: 0, ms: 0 };
    if (mean < 25 || this.ratio <= MIN_RATIO) return;
    this.ratio = Math.max(MIN_RATIO, this.ratio * Math.max(0.6, Math.min(0.88, Math.sqrt(20 / mean))));
    this.renderer.setPixelRatio(this.ratio);
    this.resize();
  }

  private rectOf(pane: HTMLElement): PaneRect {
    return { x: pane.offsetLeft, y: pane.offsetTop, w: pane.offsetWidth, h: pane.offsetHeight };
  }

  /** Lengan jalan di bawah titik layar, atau null. */
  pickArm(px: number, py: number): string | null {
    for (const s of this.sides) {
      const r = this.rectOf(s.pane);
      if (r.w === 0 || px < r.x || px > r.x + r.w || py < r.y || py > r.y + r.h) continue;
      const ray = new Raycaster();
      ray.setFromCamera(new Vector2(((px - r.x) / r.w) * 2 - 1, 1 - ((py - r.y) / r.h) * 2), s.camera);
      const p = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3());
      if (p === null) return null;
      for (const a of ARMS) {
        const along = -(p.x * a.hx + p.z * a.hz);
        if (along > STOP - 4 && along < ROAD_END && Math.abs(p.x * a.lx + p.z * a.lz) < ROAD_HALF + 1.5) return a.id;
      }
      return null;
    }
    return null;
  }

  highlight(armId: string | null): void {
    const a = ARMS.find((x) => x.id === armId);
    if (this.zone.visible === (a !== undefined) && (a === undefined || this.zone.rotation.y === a.yaw)) return;
    this.zone.visible = a !== undefined;
    if (a !== undefined) this.zone.rotation.y = a.yaw;
    this.dirty = true;
  }

  /** Mencari kendaraan terdekat dengan titik klik (koordinat relatif terhadap panggung). */
  pick(px: number, py: number): VehicleRef | null {
    const v = new Vector3();
    for (const s of this.sides) {
      const r = this.rectOf(s.pane);
      if (s.rec === null || r.w === 0 || px < r.x || px > r.x + r.w || py < r.y || py > r.y + r.h) continue;
      let best: VehicleRef | null = null;
      let bestD = 26;
      for (const g of s.rec.groups)
        for (let i = 0; i < g.vehicles.length; i++) {
          const p = s.fleet.place(s.rec, g.id, i, this.lastT);
          if (p === null) continue;
          const len = g.vehicles[i]!.classId === "motorcycle" ? 1 : 2.2;
          v.set(p.x - Math.sin(p.yaw) * len, 0.9, p.z - Math.cos(p.yaw) * len).project(s.camera);
          if (v.z > 1) continue;
          const d = Math.hypot(r.x + ((v.x + 1) / 2) * r.w - px, r.y + ((1 - v.y) / 2) * r.h - py);
          if (d < bestD) {
            bestD = d;
            best = { groupId: g.id, index: i };
          }
        }
      return best;
    }
    return null;
  }

  /** `labelOf` mengisi label tiap arah. Mengembalikan false bila tidak ada yang perlu digambar ulang. */
  render(t: number, labelOf?: (rec: Track, armId: string) => { text: string; light: string }): boolean {
    this.controls?.update();
    this.adaptResolution();
    const moved = t !== this.lastT;
    this.drew = moved || this.dirty;
    if (!this.drew) return false;
    this.dirty = false;
    this.lastT = t;
    if (this.frames++ % 2 === 0) this.renderer.shadowMap.needsUpdate = true;
    const H = this.container.clientHeight;
    const v = new Vector3();

    for (const s of this.sides) {
      const r = this.rectOf(s.pane);
      if (r.w === 0 || r.h === 0) continue;
      if (moved && s.rec !== null) {
        s.fleet.update(s.rec, t);
        s.signals.update(s.rec, t);
      }
      const at = this.selected === null || s.rec === null ? null : s.fleet.place(s.rec, this.selected.groupId, this.selected.index, t);
      s.marker.visible = at !== null;
      if (at !== null) {
        const half = sizeOf(s.rec!.groups.find((g) => g.id === this.selected!.groupId)!.vehicles[this.selected!.index]!.classId).length / 2;
        s.marker.position.set(at.x - Math.sin(at.yaw) * half, 0, at.z - Math.cos(at.yaw) * half);
        s.marker.scale.setScalar(half < 1.5 ? 1 : half < 3 ? 1.5 : 2.3);
        s.focus.copy(s.marker.position);
      }

      const cam = s.camera;
      cam.copy(this.camera, false);
      if (this.following) cam.position.add(s.focus);
      cam.aspect = r.w / r.h;
      cam.fov = cam.aspect >= 1 ? this.fov : (Math.atan(Math.tan((this.fov * Math.PI) / 360) / cam.aspect) * 360) / Math.PI;
      if (this.shift[0] !== 0 || this.shift[1] !== 0) cam.setViewOffset(r.w, r.h, -this.shift[0] * r.w, -this.shift[1] * r.h, r.w, r.h);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();

      for (const other of this.sides) other.group.visible = other === s;
      this.renderer.setViewport(r.x, H - r.y - r.h, r.w, r.h);
      this.renderer.setScissor(r.x, H - r.y - r.h, r.w, r.h);
      this.renderer.render(this.scene, cam);

      if (s.rec === null || labelOf === undefined) continue;
      ARMS.forEach((a, i) => {
        const el = s.labels[i];
        if (el === undefined) return;
        const [x, z] = armPoint(a, STOP + 13.5, ROAD_HALF + 4);
        v.set(x, 7, z).project(cam);
        const visible = v.z < 1 && Math.abs(v.x) < 0.92 && Math.abs(v.y) < 0.86;
        el.hidden = !visible;
        if (!visible) return;
        const l = labelOf(s.rec!, a.id);
        if (el.textContent !== l.text) el.textContent = l.text;
        el.dataset.light = l.light;
        el.style.transform = `translate(-50%, -50%) translate(${(((v.x + 1) / 2) * r.w).toFixed(1)}px, ${(((1 - v.y) / 2) * r.h).toFixed(1)}px)`;
      });
    }
    return true;
  }
}
