import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Euler, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3, mulberry32 } from '../shared/noise.ts';

/** Old stonework for the temple gate and the summit. Red vertex colour is occlusion, as on every rock. */
class Mason {
  private parts: BufferGeometry[] = [];
  readonly rnd = mulberry32(77);

  add(g: BufferGeometry, at: [number, number, number], turn: [number, number, number] = [0, 0, 0], shade = 1): this {
    const flat = g.index ? g.toNonIndexed() : g, count = flat.getAttribute('position').count;
    flat.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1)));
    flat.deleteAttribute('uv');
    flat.setAttribute('color', new BufferAttribute(new Float32Array(count * 3).fill(shade), 3));
    this.parts.push(flat);
    return this;
  }
  /** A block with worn, slightly uneven sides. */
  block(w: number, h: number, d: number, at: [number, number, number], turn: [number, number, number] = [0, 0, 0], wear = 0.05): this {
    const g = new BoxGeometry(w, h, d), p = g.getAttribute('position'), r = this.rnd, moved = new Map<string, number[]>();
    for (let i = 0; i < p.count; i++) {
      const key = `${Math.sign(p.getX(i))}${Math.sign(p.getY(i))}${Math.sign(p.getZ(i))}`, by = moved.get(key) ?? [r() - 0.5, r() - 0.5, r() - 0.5].map((v) => v * wear * 2);
      moved.set(key, by);
      p.setXYZ(i, p.getX(i) + by[0], p.getY(i) + by[1], p.getZ(i) + by[2]);
    }
    g.computeVertexNormals();
    return this.add(g, at, turn, 0.72 + r() * 0.28);
  }
  /** A fluted shaft on a base; a broken one ends in a slant. */
  column(radius: number, height: number, at: [number, number, number], broken = false, lean: [number, number, number] = [0, 0, 0]): this {
    const g = new CylinderGeometry(radius * 0.86, radius, height, 14, 7), p = g.getAttribute('position'), v = new Vector3(), tilt = new Quaternion().setFromEuler(new Euler(...lean));
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), dent = 1 + fbm3(x * 1.3 + at[0], y * 0.7, z * 1.3 + at[2], 3) * 0.13;
      p.setXYZ(i, x * dent, broken && y > height / 2 - 0.01 ? y - (x / radius + 1) * 0.8 : y, z * dent);
    }
    g.computeVertexNormals();
    const put = (y: number): [number, number, number] => v.set(0, y, 0).applyQuaternion(tilt).add(new Vector3(...at)).toArray();
    this.add(g, put(height / 2 + 0.5), lean, 0.9);
    this.block(radius * 2.7, 0.6, radius * 2.7, put(0.2), lean);
    if (!broken) { this.block(radius * 2.3, 0.45, radius * 2.3, put(height + 0.7), lean); this.block(radius * 2.9, 0.5, radius * 2.9, put(height + 1.15), lean); }
    return this;
  }
  finish(): BufferGeometry { const g = mergeGeometries(this.parts); g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i)); return g; }
}

export const PORTAL = { half: 3.1, spring: 6.4, floor: 1.6 };

/** Front of a temple cut into the cliff, looking along +Z: arch, courses of worn blocks, half columns, a crumbling crown and a flight of steps. */
export function gateFront(): BufferGeometry {
  const m = new Mason(), { rnd } = m, { half, spring, floor } = PORTAL, W = 14;
  m.block(W * 2 + 3, floor, 9, [0, floor / 2, -1.2], [0, 0, 0], 0.03);
  for (let i = 0; i < 8; i++) m.block(9 + i * 0.12, 0.21, 0.62, [0, floor - 0.1 - i * 0.2, 3.5 + i * 0.5], [0, 0, 0], 0.02);
  for (const s of [-1, 1]) m.block(1.1, 1.5, 4.6, [s * 5.3, 0.9, 5.4], [0.12, 0, 0], 0.05);
  const crown = (x: number) => 15.4 - Math.abs(x) * 0.22 + Math.sin(x * 1.3) * 1.1 + Math.sin(x * 0.47 + 2) * 1.6;
  let y = floor;
  for (let row = 0; y < 18; row++) {
    const h = 0.85 + rnd() * 0.5;
    for (let x = -W + (row % 2) * -0.6; x < W;) {
      const w = 1.3 + rnd() * 1.3, cx = x + w / 2, cy = y + h / 2;
      x += w;
      const hole = Math.abs(cx) < half + 0.6 && cy < spring ? true : Math.hypot(cx, cy - spring) < half + 1.5 && cy >= spring - 0.4;
      if (hole || cy > crown(cx) || (cy > crown(cx) - 1.8 && rnd() < 0.4)) continue;
      m.block(w - 0.03, h - 0.03, 3.4 + rnd() * 0.35, [cx, cy, -2.2], [0, 0, 0], 0.045);
    }
    y += h;
  }
  // Jambs and the ring of the arch.
  for (const s of [-1, 1]) for (let j = 0; j < 5; j++) m.block(1.15, 0.94, 4, [s * (half + 0.55), floor + 0.5 + j * 0.96, -1.95], [0, 0, 0], 0.04);
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI, r = half + 0.62; m.block(0.98, 1.22, 4.1, [Math.cos(a) * r, spring + Math.sin(a) * r, -1.9], [0, 0, a - Math.PI / 2], 0.05); }
  m.block(1.2, 1.7, 4.5, [0, spring + half + 1, -1.75], [0, 0, 0], 0.05);
  // Belts, half columns and blind windows.
  for (const s of [-1, 1]) {
    for (const [yy, d] of [[8.1, 0.55], [12.3, 0.7]] as const) for (let k = 0; k < 4; k++) if (!(yy > 10 && k === 3)) m.block(2.45, 0.5, 4 + d, [s * (5.4 + k * 2.48), yy, -2.1], [0, 0, (rnd() - 0.5) * 0.03], 0.05);
    for (const x of [6.1, 9, 12.2]) m.column(0.62, 5.2, [s * x, floor, -0.35]);
    m.block(1.5, 2.6, 0.3, [s * 7.55, 10.2, -0.42], [0, 0, 0], 0.02);
  }
  // Tower stumps above the shoulders.
  for (const s of [-1, 1]) for (let j = 0; j < 4; j++) m.block(3.6 - j * 0.35, 1.05, 3.4 - j * 0.3, [s * 11.3 + (rnd() - 0.5) * 0.2, 13.4 + j * 1.02, -2.8], [0, (rnd() - 0.5) * 0.1, 0], 0.09);
  // What has fallen.
  for (let i = 0; i < 26; i++) { const s = rnd() < 0.5 ? -1 : 1, size = 0.5 + rnd() * 1.1; m.block(size * 1.3, size, size, [s * (6 + rnd() * 10), size * 0.32, 2.4 + rnd() * 7], [rnd() * 0.8, rnd() * 6, rnd() * 0.6], 0.1); }
  return m.finish();
}

/** A standing column by itself, base at the origin. */
export const standing = (radius: number, height: number, broken = false, lean: [number, number, number] = [0, 0, 0]): BufferGeometry => new Mason().column(radius, height, [0, -0.6, 0], broken, lean).finish();

/** A rounded field stone of unit radius. */
export function pebble(detail = 1): BufferGeometry {
  const g = mergeVertices(new IcosahedronGeometry(1, detail).deleteAttribute('uv').deleteAttribute('normal')), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = 1 + fbm3(x * 1.4, y * 1.4, z * 1.4, 2) * 0.5; p.setXYZ(i, x * r * 1.12, y * r * 0.74, z * r); }
  g.computeVertexNormals();
  g.setAttribute('color', new BufferAttribute(new Float32Array(p.count * 3).fill(0.92), 3));
  return g;
}

/** A tuft of upright blades: rice when short, reeds with brown heads when tall. */
export function tuft(blades: number, height: number, width: number, spread: number, heads = 0): BufferGeometry {
  const rnd = mulberry32(blades * 7 + heads), pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], index: number[] = [];
  for (let b = 0; b < blades + heads; b++) {
    const head = b >= blades, a = rnd() * 6.283, r = Math.sqrt(rnd()) * spread, yaw = rnd() * 6.283, h = height * (head ? 1.02 : 0.65 + rnd() * 0.45), lean = head ? 0.05 * h : h * (0.1 + rnd() * 0.3), sx = Math.cos(yaw), sz = Math.sin(yaw), base = pos.length / 3;
    const rows: [t: number, w: number, c: number[]][] = head ? [[0, 0.3, [0.2, 0.24, 0.07]], [0.8, 0.3, [0.3, 0.32, 0.1]], [0.801, 1.5, [0.16, 0.075, 0.03]], [1, 1.3, [0.18, 0.085, 0.035]]] : [[0, 1, [0.09, 0.15, 0.03]], [0.5, 0.85, [0.2, 0.33, 0.06]], [1, 0.08, [0.42, 0.5, 0.13]]];
    rows.forEach(([t, w, c], row) => {
      for (const s of [-1, 1]) { pos.push(Math.cos(a) * r + sx * s * w * width * 0.5 - sz * lean * t * t, h * t, Math.sin(a) * r + sz * s * w * width * 0.5 + sx * lean * t * t); nor.push(sx * 0.3 * s, 1, sz * 0.3 * s); col.push(...c); uv.push(0.5, 0.5); }
      if (row) { const k = base + row * 2; index.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
  }
  const g = new BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', uv, 2]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
  return g.setIndex(index);
}
