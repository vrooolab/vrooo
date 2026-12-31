import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { makeRng } from "../../../../simulator/src/rng.ts";

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

let cachedGlow: CanvasTexture | null = null;
/** Bercak cahaya bulat, putih di tengah. */
export function glowTexture(): CanvasTexture {
  if (cachedGlow !== null) return cachedGlow;
  const [c, ctx] = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  cachedGlow = new CanvasTexture(c);
  return cachedGlow;
}

let cachedBeam: CanvasTexture | null = null;
/** Sorot lampu depan: sempit di bawah gambar, melebar dan memudar ke atas. */
export function beamTexture(): CanvasTexture {
  if (cachedBeam !== null) return cachedBeam;
  const [c, ctx] = canvas(64, 128);
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, "rgba(255,255,255,.75)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.filter = "blur(4px)";
  ctx.beginPath();
  ctx.moveTo(22, 124);
  ctx.lineTo(42, 124);
  ctx.lineTo(58, 6);
  ctx.lineTo(6, 6);
  ctx.fill();
  cachedBeam = new CanvasTexture(c);
  return cachedBeam;
}

function tiled(c: HTMLCanvasElement, colorSpace: typeof SRGBColorSpace | "" = SRGBColorSpace): CanvasTexture {
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  if (colorSpace !== "") t.colorSpace = colorSpace;
  t.anisotropy = 4;
  return t;
}

let cachedShadow: CanvasTexture | null = null;
/** Bayangan kontak elips lembut untuk kolong kendaraan. */
export function contactShadowTexture(): CanvasTexture {
  if (cachedShadow !== null) return cachedShadow;
  const [c, ctx] = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, "rgba(8,12,16,0.56)");
  g.addColorStop(0.55, "rgba(8,12,16,0.34)");
  g.addColorStop(1, "rgba(8,12,16,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  cachedShadow = new CanvasTexture(c);
  return cachedShadow;
}

export interface PbrMaps {
  map: CanvasTexture;
  roughnessMap: CanvasTexture;
  bumpMap: CanvasTexture;
}

/** Peta PBR prosedural aspal: warna sRGB, serta roughnessMap dan bumpMap linear (NoColorSpace). */
export function asphaltPbrMaps(options: { tracks?: boolean } = {}): PbrMaps {
  const tracks = options.tracks ?? true;
  const [c, ctx] = canvas(256, 256);
  const [rc, rctx] = canvas(256, 256);
  const [bc, bctx] = canvas(256, 256);
  const rand = makeRng(7);

  ctx.fillStyle = "#565c63";
  ctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = "rgb(228,228,228)";
  rctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = "rgb(128,128,128)";
  bctx.fillRect(0, 0, 256, 256);

  // Agregat mikro butiran aspal digambar lebih dulu supaya variasi genangan lembap tidak terhapus.
  for (let i = 0; i < 9000; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 1 + rand() * 2;
    const h = 1 + rand() * 2;
    const light = rand() < 0.5;
    ctx.fillStyle = light ? "rgba(255,240,215,.055)" : "rgba(0,0,0,.11)";
    ctx.fillRect(x, y, w, h);
    const rv = Math.round(light ? 230 + rand() * 15 : 196 + rand() * 24);
    rctx.fillStyle = `rgba(${rv},${rv},${rv},0.48)`;
    rctx.fillRect(x, y, w, h);
    const bv = Math.round(light ? 142 + rand() * 34 : 84 + rand() * 34);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, w, h);
  }

  // Jejak ban tipis sejajar sumbu V di tengah tiap lajur (u=0.25 & 0.75 saat repeatX=1).
  if (tracks) {
    for (const laneX of [64, 192]) {
      for (const offset of [-22, 22]) {
        const x = laneX + offset;
        const wg = ctx.createLinearGradient(x - 14, 0, x + 14, 0);
        wg.addColorStop(0, "rgba(0,0,0,0)");
        wg.addColorStop(0.5, "rgba(0,0,0,0.055)");
        wg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = wg;
        ctx.fillRect(x - 14, 0, 28, 256);

        const rg = rctx.createLinearGradient(x - 16, 0, x + 16, 0);
        rg.addColorStop(0, "rgba(186,186,186,0)");
        rg.addColorStop(0.5, "rgba(186,186,186,0.62)");
        rg.addColorStop(1, "rgba(186,186,186,0)");
        rctx.fillStyle = rg;
        rctx.fillRect(x - 16, 0, 32, 256);
      }
    }
  }

  // Bercak lembap/genangan samar berulang mulus di tepi kanvas (rentang linear ~170-200).
  for (let i = 0; i < 14; i++) {
    const px = rand() * 256;
    const py = rand() * 256;
    const rx = 18 + rand() * 34;
    const ry = 22 + rand() * 44;
    const tone = Math.round(170 + rand() * 26);
    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        const cx = px + ox;
        const cy = py + oy;
        if (cx + rx < 0 || cx - rx > 256 || cy + ry < 0 || cy - ry > 256) continue;
        rctx.save();
        rctx.translate(cx, cy);
        rctx.scale(1, ry / rx);
        const pg = rctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        pg.addColorStop(0, `rgba(${tone},${tone},${tone},0.55)`);
        pg.addColorStop(1, `rgba(${tone},${tone},${tone},0)`);
        rctx.fillStyle = pg;
        rctx.beginPath();
        rctx.arc(0, 0, rx, 0, Math.PI * 2);
        rctx.fill();
        rctx.restore();
      }
    }
  }

  return {
    map: tiled(c, SRGBColorSpace),
    roughnessMap: tiled(rc, ""),
    bumpMap: tiled(bc, ""),
  };
}

export function asphaltTexture(): CanvasTexture {
  return asphaltPbrMaps().map;
}

/** Ubin trotoar PBR: warna sRGB dan bumpMap linear (NoColorSpace) dengan nat lebih gelap. Satu gambar mewakili 4 m. */
export function pavingPbrMaps(): { map: CanvasTexture; bumpMap: CanvasTexture } {
  const [c, ctx] = canvas(256, 256);
  const [bc, bctx] = canvas(256, 256);
  const rand = makeRng(11);
  const n = 8;
  const s = 256 / n;
  bctx.fillStyle = "rgb(62,62,62)";
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const v = 150 + rand() * 22;
      ctx.fillStyle = `rgb(${v + 8},${v + 2},${v - 10})`;
      ctx.fillRect(i * s, j * s, s, s);
      ctx.strokeStyle = "rgba(60,54,44,.28)";
      ctx.strokeRect(i * s, j * s, s, s);

      const bv = Math.round(186 + rand() * 22);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3);
      bctx.strokeStyle = "rgb(52,52,52)";
      bctx.lineWidth = 2;
      bctx.strokeRect(i * s + 1, j * s + 1, s - 2, s - 2);
    }
  for (let i = 0; i < 1600; i++) {
    const bv = Math.round(168 + rand() * 44);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  const map = tiled(c, SRGBColorSpace);
  const bumpMap = tiled(bc, "");
  map.repeat.set(0.25, 0.25);
  bumpMap.repeat.set(0.25, 0.25);
  return { map, bumpMap };
}

/** Ubin trotoar. Satu gambar mewakili 4 m. */
export function pavingTexture(): CanvasTexture {
  return pavingPbrMaps().map;
}

/** Segerombol daun. Bentuknya di `alphaMap` terpisah, supaya warna latar tidak merembes jadi garis hitam di tepi. */
export function leafTextures(): { map: CanvasTexture; alphaMap: CanvasTexture } {
  const [c, color] = canvas(128, 128);
  const [m, mask] = canvas(128, 128);
  const rand = makeRng(17);
  color.fillStyle = "#c4c4b4";
  color.fillRect(0, 0, 128, 128);
  mask.fillStyle = "#000";
  mask.fillRect(0, 0, 128, 128);
  mask.fillStyle = "#fff";
  for (let i = 0; i < 150; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * 52;
    const v = 150 + rand() * 105;
    const leaf = [64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 5 + rand() * 4, 2.6 + rand() * 1.6, rand() * Math.PI, 0, Math.PI * 2] as const;
    color.fillStyle = `rgb(${v},${v},${v * 0.92})`;
    for (const ctx of [color, mask]) {
      ctx.beginPath();
      ctx.ellipse(...leaf);
      ctx.fill();
    }
  }
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  return { map, alphaMap: new CanvasTexture(m) };
}

export function grassTexture(): CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  const rand = makeRng(13);
  ctx.fillStyle = "#87994f";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = rand() < 0.5 ? "rgba(70,92,44,.16)" : "rgba(150,136,98,.14)";
    ctx.beginPath();
    ctx.arc(rand() * 256, rand() * 256, 3 + rand() * 14, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = tiled(c);
  t.repeat.set(24, 24);
  return t;
}
