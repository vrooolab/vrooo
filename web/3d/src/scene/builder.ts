import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Matrix4, Quaternion, Vector3 } from "three";

const BOX = new BoxGeometry(1, 1, 1);
const UP = new Vector3(0, 1, 0);

/** Menggabungkan banyak bentuk berwarna menjadi satu geometri, supaya satu kota cukup digambar dengan beberapa draw call. */
export class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private base = new Matrix4();
  /** Menggelapkan bagian yang dekat tanah, pengganti murah untuk ambient occlusion. */
  contact = false;


  /** Semua bentuk sesudah ini ditempatkan relatif terhadap titik dan rotasi y ini. */
  at(x: number, z: number, yaw = 0): this {
    this.base.compose(new Vector3(x, 0, z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3(1, 1, 1));
    return this;
  }

  add(geo: BufferGeometry, color: string, local?: Matrix4): this {
    const m = local === undefined ? this.base : this.base.clone().multiply(local);
    const start = this.pos.length / 3;
    const p = geo.getAttribute("position");
    const n = geo.getAttribute("normal");
    const c = new Color(color);
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      const k = this.contact ? 0.66 + 0.34 * Math.min(1, Math.max(0, v.y) / 5) : 1;
      v.fromBufferAttribute(n, i).transformDirection(m);
      this.nor.push(v.x, v.y, v.z);
      this.col.push(c.r * k, c.g * k, c.b * k);
    }
    if (geo.index !== null) for (let i = 0; i < geo.index.count; i++) this.idx.push(start + geo.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(start + i);
    return this;
  }

  /** Kotak dengan pusat (x, y, z). */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, yaw = 0): this {
    return this.add(BOX, color, new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3(w, h, d)));
  }

  shape(geo: BufferGeometry, x: number, y: number, z: number, color: string, scale: [number, number, number] = [1, 1, 1]): this {
    return this.add(geo, color, new Matrix4().compose(new Vector3(x, y, z), new Quaternion(), new Vector3(...scale)));
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(this.col), 3));
    g.setIndex(this.idx);
    return g;
  }
}

export interface TaperSpec {
  /** Lebar bawah dan atas. */
  w: [number, number];
  /** Posisi z ujung depan (bawah, atas) dan belakang (bawah, atas). */
  front: [number, number];
  back: [number, number];
  y: [number, number];
}

/** Kotak yang menyempit ke atas, untuk bodi dan kaca kendaraan. */
export function taper(s: TaperSpec): BufferGeometry {
  const [wb, wt] = [s.w[0] / 2, s.w[1] / 2];
  const [y0, y1] = s.y;
  const v: [number, number, number][] = [
    [-wb, y0, s.back[0]], [wb, y0, s.back[0]], [wb, y0, s.front[0]], [-wb, y0, s.front[0]],
    [-wt, y1, s.back[1]], [wt, y1, s.back[1]], [wt, y1, s.front[1]], [-wt, y1, s.front[1]],
  ];
  const faces = [[3, 2, 6, 7], [1, 0, 4, 5], [2, 1, 5, 6], [0, 3, 7, 4], [7, 6, 5, 4], [0, 1, 2, 3]];
  const pos: number[] = [];
  const idx: number[] = [];
  faces.forEach((f, i) => {
    for (const k of f) pos.push(...v[k]!);
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
