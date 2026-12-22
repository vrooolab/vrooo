import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { makeRng } from "../../../../simulator/src/rng.ts";

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** Bercak cahaya bulat, putih di tengah. */
export function glowTexture(): CanvasTexture {
  const [c, ctx] = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/** Sorot lampu depan: sempit di bawah gambar, melebar dan memudar ke atas. */
export function beamTexture(): CanvasTexture {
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
  return new CanvasTexture(c);
}

function tiled(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function asphaltTexture(): CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  const rand = makeRng(7);
  ctx.fillStyle = "#565c63";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = rand() < 0.5 ? "rgba(255,240,215,.05)" : "rgba(0,0,0,.1)";
    ctx.fillRect(rand() * 256, rand() * 256, 1 + rand() * 2, 1 + rand() * 2);
  }
  return tiled(c);
}

/** Ubin trotoar. Satu gambar mewakili 4 m. */
export function pavingTexture(): CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  const rand = makeRng(11);
  const n = 8;
  const s = 256 / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const v = 150 + rand() * 22;
      ctx.fillStyle = `rgb(${v + 8},${v + 2},${v - 10})`;
      ctx.fillRect(i * s, j * s, s, s);
      ctx.strokeStyle = "rgba(60,54,44,.28)";
      ctx.strokeRect(i * s, j * s, s, s);
    }
  const t = tiled(c);
  t.repeat.set(0.25, 0.25);
  return t;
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
  ctx.fillStyle = "#757653";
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

const SEGMENTS = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"];

/** Papan hitung mundur tujuh segmen. `null` digambar sebagai dua strip. */
export class CountdownFace {
  readonly texture: CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private shown = "";

  constructor() {
    const [c, ctx] = canvas(128, 96);
    this.ctx = ctx;
    this.texture = new CanvasTexture(c);
    this.texture.colorSpace = SRGBColorSpace;
  }

  draw(seconds: number | null, color: string): void {
    const text = seconds === null ? "--" : String(Math.min(199, seconds));
    if (this.shown === text + color) return;
    this.shown = text + color;
    const { ctx } = this;
    ctx.fillStyle = "#0b0e0f";
    ctx.fillRect(0, 0, 128, 96);
    const w = text.length > 2 ? 26 : 38;
    const step = w + 14;
    let x = 64 - (step * text.length - 14) / 2;
    for (const ch of text) {
      this.digit(x, 14, w, 68, ch === "-" ? "g" : SEGMENTS[Number(ch)]!, color);
      x += step;
    }
    this.texture.needsUpdate = true;
  }

  private digit(x: number, y: number, w: number, h: number, on: string, color: string): void {
    const k = 8;
    const m = h / 2;
    const bars: { [s: string]: [number, number, number, number] } = {
      a: [x, y, w, k], b: [x + w - k, y, k, m], c: [x + w - k, y + m, k, m], d: [x, y + h - k, w, k],
      e: [x, y + m, k, m], f: [x, y, k, m], g: [x, y + m - k / 2, w, k],
    };
    this.ctx.fillStyle = color;
    for (const s of on) this.ctx.fillRect(...bars[s]!);
  }
}
