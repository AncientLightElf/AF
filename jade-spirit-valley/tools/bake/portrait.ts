/** Close-up detail for a character head: smoother geometry, 2K skin maps, irises and hair strands. */
import sharp from 'sharp';
import { Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../src/shared/noise.ts';
import type { Fit } from './likeness.ts';
import type { Influence, Part } from './human.ts';

export type RGB = [number, number, number];
let seed = 90210;
export const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = smoothstep(0, 1, x - i), v = smoothstep(0, 1, y - j);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}

export function vertexNormals(part: Pick<Part, 'positions' | 'faces'>): Vector3[] {
  const out = part.positions.map(() => new Vector3()), a = new Vector3(), b = new Vector3();
  for (const f of part.faces) for (let k = 1; k < f.length - 1; k++) {
    const n = a.subVectors(part.positions[f[k]], part.positions[f[0]]).cross(b.subVectors(part.positions[f[k + 1]], part.positions[f[0]]));
    for (const v of [f[0], f[k], f[k + 1]]) out[v].add(n);
  }
  return out.map((n) => n.normalize());
}

/** Splits every quad in four along a curved surface, leaving original vertices in place so lids still meet the eyes. */
export function refine(part: Part): Part {
  const normal = vertexNormals(part), positions = [...part.positions], skin = [...part.skin], uvs = Array.from(part.uvs);
  const faces: number[][] = [], uvFaces: number[][] = [], edges = new Map<string, number>(), uvEdges = new Map<string, number>();
  const blend = (ids: number[]) => {
    const p = new Vector3(), w: Influence = new Map(), curved = new Vector3();
    for (const v of ids) { p.addScaledVector(part.positions[v], 1 / ids.length); part.skin[v].forEach((x, b) => w.set(b, (w.get(b) ?? 0) + x / ids.length)); }
    for (const v of ids) curved.addScaledVector(p, 1 / ids.length).addScaledVector(normal[v], -p.clone().sub(part.positions[v]).dot(normal[v]) / ids.length);
    skin.push(w);
    return positions.push(p.lerp(curved, 0.8)) - 1;
  };
  const uv = (ids: number[]) => uvs.push(...[0, 1].map((c) => ids.reduce((s, t) => s + part.uvs[t * 2 + c], 0) / ids.length)) / 2 - 1;
  const cached = (map: Map<string, number>, a: number, b: number, make: (ids: number[]) => number) => {
    const key = a < b ? `${a}/${b}` : `${b}/${a}`;
    if (!map.has(key)) map.set(key, make([a, b]));
    return map.get(key)!;
  };
  part.faces.forEach((f, q) => {
    const t = part.uvFaces[q], n = f.length, centre = blend(f), centreUV = uv(t);
    for (let k = 0; k < n; k++) {
      const next = (k + 1) % n, last = (k + n - 1) % n;
      faces.push([f[k], cached(edges, f[k], f[next], blend), centre, cached(edges, f[last], f[k], blend)]);
      uvFaces.push([t[k], cached(uvEdges, t[k], t[next], uv), centreUV, cached(uvEdges, t[last], t[k], uv)]);
    }
  });
  return { positions, skin, faces, uvFaces, uvs };
}

/** Distance to the closest of many points, exact up to `reach`. */
function nearest(points: Vector3[], reach: number) {
  const cells = new Map<string, Vector3[]>(), key = (x: number, y: number, z: number) => `${x},${y},${z}`, c = (v: number) => Math.floor(v / reach);
  for (const p of points) { const k = key(c(p.x), c(p.y), c(p.z)); (cells.get(k) ?? cells.set(k, []).get(k)!).push(p); }
  return (p: Vector3) => {
    let best = reach;
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const q of cells.get(key(c(p.x) + x, c(p.y) + y, c(p.z) + z)) ?? []) best = Math.min(best, q.distanceTo(p));
    return best;
  };
}

export interface Landmarks { eye: Vector3; mouth: Vector3; nose: Vector3; lashes: Vector3[]; hair: Vector3[] }
/** Portrait crop and where its corner sits in the marked picture; `clear` outlines skin free of hair. */
export interface Reference { file: string; corner: [number, number]; clear: [number, number][]; fit: Fit }
export interface FaceMaps { color: sharp.Sharp; normal: sharp.Sharp; surface: sharp.Sharp; part: Part }

/** Re-packs the head's UVs into their own square and paints colour, pores and roughness there. */
export async function faceMaps(part: Part, source: string, tint: RGB, marks: Landmarks, reference: Reference, size = 2048): Promise<FaceMaps> {
  let [u0, v0, u1, v1] = [1, 1, 0, 0];
  for (const f of part.uvFaces) for (const t of f) { const u = part.uvs[t * 2], v = 1 - part.uvs[t * 2 + 1]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const span = Math.max(u1 - u0, v1 - v0) * 1.01;
  console.log('face uv', u0.toFixed(3), v0.toFixed(3), u1.toFixed(3), v1.toFixed(3));
  const meta = await sharp(source).metadata(), px = meta.width!, crop = { left: Math.floor(u0 * px), top: Math.floor(v0 * px), width: Math.min(px - Math.floor(u0 * px), Math.ceil(span * px)), height: Math.min(px - Math.floor(v0 * px), Math.ceil(span * px)) };
  const data = await sharp(source).extract(crop).resize(size, size, { kernel: 'lanczos3', fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer();
  const U = (u: number) => (u * px - crop.left) / crop.width, V = (v: number) => (v * px - crop.top) / crop.height;
  const uvs = Array.from(part.uvs, (x, i) => (i % 2 ? 1 - V(1 - x) : U(x)));

  // Texels per metre keeps pores the same real size whatever the packing.
  const [f0, t0] = [part.faces[0], part.uvFaces[0]], density = Math.hypot(uvs[t0[0] * 2] - uvs[t0[2] * 2], uvs[t0[0] * 2 + 1] - uvs[t0[2] * 2 + 1]) * size / part.positions[f0[0]].distanceTo(part.positions[f0[2]]), grid = 0.00062 * density;
  console.log('face texels per mm', (density / 1000).toFixed(1));
  const height = new Float32Array(size * size), rough = new Float32Array(size * size).fill(0.5), done = new Uint8Array(size * size);
  const { eye, mouth, nose } = marks, lashAt = nearest(marks.lashes, 0.006), hairAt = nearest(marks.hair, 0.014);
  const portrait = await sharp(reference.file).removeAlpha().raw().toBuffer({ resolveWithObject: true }), seen = new Float32Array(size * size * 4), sum = [0, 0, 0, 0];
  const paint = (i: number, c: RGB, k: number) => { for (let n = 0; n < 3; n++) data[i + n] = clamp(lerp(data[i + n], c[n], k), 0, 255); };
  const inside = (x: number, y: number) => {
    let d = Infinity, inn = false;
    const c = reference.clear;
    for (let k = 0, j = c.length - 1; k < c.length; j = k++) {
      const [ax, ay] = c[j], [bx, by] = c[k], t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1);
      d = Math.min(d, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inn = !inn;
    }
    return inn ? smoothstep(0, 13, d) : 0;
  };
  /** Looks a skin point up in the portrait, on whichever side of the face shows it best. */
  const recall = (id: number, p: Vector3, n: Vector3) => {
    const { width, height: rows, channels } = portrait.info, { toEye } = reference.fit;
    let total = 0, best = 0;
    const c = [0, 0, 0];
    for (const s of [1, -1]) {
      const facing = n.x * s * toEye.x + n.y * toEye.y + n.z * toEye.z, at = reference.fit.project(new Vector3(p.x * s, p.y, p.z)), open = inside(at.x, at.y);
      const x = clamp(at.x - reference.corner[0] - 0.5, 0, width - 1.01), y = clamp(at.y - reference.corner[1] - 0.5, 0, rows - 1.01), ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      if (facing < 0.1 || !open) continue;
      const read = (k: number) => { const q = (a: number, b: number) => portrait.data[((iy + b) * width + ix + a) * channels + k]; return lerp(lerp(q(0, 0), q(1, 0), fx), lerp(q(0, 1), q(1, 1), fx), fy); };
      const rgb = [read(0), read(1), read(2)], glare = smoothstep(238, 205, (rgb[0] + rgb[1] + rgb[2]) / 3);
      const w = open * glare * smoothstep(0.1, 0.45, facing), rank = w * facing ** 8;
      for (let k = 0; k < 3; k++) c[k] += rgb[k] * rank;
      total += rank; best = Math.max(best, w);
    }
    // Nostrils are modelled, so their painted shadow would only smear.
    best *= 1 - 0.85 * smoothstep(0.013, 0.007, Math.hypot(p.x * 0.8, p.y - marks.nose.y + 0.006));
    if (total < 1e-6) return;
    for (let k = 0; k < 3; k++) { seen[id * 4 + k] = c[k] / total; if (p.y < marks.eye.y - 0.008 || p.y > marks.eye.y + 0.03) sum[k] += (c[k] / total) * best; }
    if (p.y < marks.eye.y - 0.008 || p.y > marks.eye.y + 0.03) sum[3] += best;
    seen[id * 4 + 3] = best;
  };
  const texel = (x: number, y: number, p: Vector3, n: Vector3) => {
    const id = y * size + x, i = id * 3;
    if (done[id]) return;
    done[id] = 1;
    recall(id, p, n);
    const ax = Math.abs(p.x), dx = ax - eye.x, dy = p.y - eye.y, front = smoothstep(0.03, 0.07, p.z), d = Math.hypot(dx, dy * 1.25);
    const redness = (data[i] - data[i + 1]) / (data[i] + 1);

    // Living skin: broken-up blood and melanin tone instead of one flat colour.
    const flush = noise(p.x * 160 + 40, p.y * 160) * 0.6 + noise(p.x * 620 + 90, p.y * 620) * 0.4 - 0.5, grain = hash(x, y) - 0.5;
    data[i] = clamp(data[i] * tint[0] + flush * 5 * front + grain * 3, 0, 255);
    data[i + 1] = clamp(data[i + 1] * tint[1] - flush * 5 * front + grain * 3, 0, 255);
    data[i + 2] = clamp(data[i + 2] * tint[2] - flush * 4 * front + grain * 3, 0, 255);
    const cheek = smoothstep(0.036, 0.002, Math.hypot(ax - eye.x * 1.45, (dy + 0.031) * 1.15));
    paint(i, [236, 118, 124], 0.4 * cheek * front);
    paint(i, [214, 120, 110], 0.12 * smoothstep(0.014, 0.002, p.distanceTo(nose)));

    // Lift the baked shadow along the nose.
    paint(i, [238, 208, 196], 0.5 * smoothstep(0.004, 0.009, ax) * smoothstep(0.022, 0.014, ax) * smoothstep(0.004, -0.008, dy) * smoothstep(nose.y - 0.002, nose.y + 0.008, p.y) * front);
    const lid = smoothstep(0.028, 0.011, d) * smoothstep(-0.009, 0.005, dy + dx * 0.45) * front;
    paint(i, [172, 66, 72], lid * lerp(0.3, 0.72, smoothstep(-0.008, 0.018, dx)));
    paint(i, [176, 88, 82], 0.4 * smoothstep(0.021, 0.012, d) * smoothstep(-0.006, 0.012, dx) * (1 - smoothstep(-0.01, -0.002, dy)) * front);
    if (d < 0.03 && front > 0.5) {
      const liner = smoothstep(0.0031, 0.0011, lashAt(p) + (dy < -0.001 ? 0.0011 : 0));
      paint(i, [38, 18, 18], liner * 0.88);
    }

    const oval = Math.hypot(p.x / 0.0255, (p.y - mouth.y) / (0.0125 - 0.17 * ax)), lips = smoothstep(1.12, 0.88, oval) * smoothstep(0.02, 0.012, mouth.z - p.z) * smoothstep(0.17, 0.27, redness) * smoothstep(0.0245, 0.0212, ax);
    const crease = noise(p.x * 2600 + noise(x * 0.02, y * 0.02) * 2, p.y * 260);
    const tone = lerp(0.86, 1.06, crease) * lerp(0.9, 1.04, smoothstep(0, 0.0065, Math.abs(p.y - mouth.y)));
    paint(i, [196 * tone, 54 * tone, 68 * tone], lips * lerp(0.5, 0.8, smoothstep(0.9, 0.2, oval)));

    // Hairline: scalp shadow broken into fine hairs.
    if (p.y > eye.y + 0.015) {
      const edge = hairAt(p), fuzz = noise(x * 0.32, y * 0.028) * 0.007;
      paint(i, [44, 30, 28], smoothstep(0.012, 0.001, edge + fuzz) * 0.78);
    }

    const zone = smoothstep(0.03, 0.006, Math.hypot(p.x * 1.4, dy + 0.018)) * front, cx = x / grid, cy = y / grid;
    let pore = 0;
    for (let gx = -1; gx < 2; gx++) for (let gy = -1; gy < 2; gy++) {
      const qx = Math.floor(cx) + gx, qy = Math.floor(cy) + gy, far = Math.hypot(qx + hash(qx, qy) - cx, qy + hash(qy + 7, qx) - cy);
      pore = Math.max(pore, smoothstep(0.42, 0.05, far) * hash(qx + 3, qy + 5));
    }
    const calm = (1 - lips) * (1 - 0.75 * lid);
    height[id] = (-pore * lerp(0.7, 1.15, zone + 0.5 * cheek) + (noise(x * 0.21, y * 0.21) - 0.5) * 0.8) * calm + (crease - 0.5) * 3.2 * lips;
    rough[id] = lerp(lerp(0.54, 0.42, zone), 0.27, lips) + (noise(x * 0.06, y * 0.06) - 0.5) * 0.1 + pore * 0.09 * calm - lid * 0.08;
  };
  const bend = vertexNormals(part);
  part.faces.forEach((f, q) => {
    const T = part.uvFaces[q].map((t) => [uvs[t * 2] * size, (1 - uvs[t * 2 + 1]) * size]);
    for (let k = 1; k < f.length - 1; k++) {
      const [a, b, c] = [T[0], T[k], T[k + 1]], P = [f[0], f[k], f[k + 1]].map((v) => part.positions[v]), N = [f[0], f[k], f[k + 1]].map((v) => bend[v]), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (!area) continue;
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(size - 1, Math.max(a[1], b[1], c[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(size - 1, Math.max(a[0], b[0], c[0])); x++) {
        const w1 = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area, w2 = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
        if (w1 < -0.02 || w2 < -0.02 || w1 + w2 > 1.02) continue;
        texel(x, y, P[0].clone().multiplyScalar(1 - w1 - w2).addScaledVector(P[1], w1).addScaledVector(P[2], w2), N[0].clone().multiplyScalar(1 - w1 - w2).addScaledVector(N[1], w1).addScaledVector(N[2], w2));
      }
    }
  });

  // Portrait supplies colour and make-up; pores, creases and liner stay from the detailed map.
  const broad = await sharp(data, { raw: { width: size, height: size, channels: 3 } }).blur(9).raw().toBuffer(), own = [0, 0, 0];
  let weight = 0;
  for (let id = 0; id < size * size; id += 7) { const w = seen[id * 4 + 3]; weight += w; for (let k = 0; k < 3; k++) own[k] += data[id * 3 + k] * w; }
  // Match the average to the rest of the body so the face does not look like a mask.
  const gain = own.map((t, k) => clamp(((t / weight) * [1, 0.965, 0.985][k]) / (sum[k] / sum[3]), 0.8, 1.45));
  console.log('portrait gain', gain.map((g) => g.toFixed(2)).join(' '));
  for (let id = 0; id < size * size; id++) {
    const w = seen[id * 4 + 3] * 0.94;
    if (w <= 0) continue;
    // Deepen make-up a little: darker, redder texels keep more contrast than plain skin.
    const c = [0, 1, 2].map((k) => seen[id * 4 + k] * gain[k]), depth = 0.1 * smoothstep(175, 90, (c[1] + c[2]) / 2);
    for (let k = 0; k < 3; k++) { const i = id * 3 + k; data[i] = clamp(lerp(data[i], c[k] * (1 - depth) + (data[i] - broad[i]) * 0.45, w), 0, 255); }
  }

  const normal = Buffer.alloc(size * size * 3), surface = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const id = y * size + x, at = (dx: number, dy: number) => { const n = clamp(y + dy, 0, size - 1) * size + clamp(x + dx, 0, size - 1); return done[n] ? height[n] : height[id]; };
    const nx = (at(-1, 0) - at(1, 0)) * 0.34, ny = (at(0, 1) - at(0, -1)) * 0.34, l = Math.hypot(nx, ny, 1);
    normal.set([(nx / l) * 127 + 128, (ny / l) * 127 + 128, (1 / l) * 127 + 128].map(Math.round), id * 3);
    surface.set([255, Math.round(clamp(rough[id], 0.05, 1) * 255), 0], id * 3);
  }
  const raw = { raw: { width: size, height: size, channels: 3 as const } };
  return { color: sharp(data, raw), normal: sharp(normal, raw), surface: sharp(surface, raw).resize(1024, 1024), part: { ...part, uvs } };
}

/** Repaints both irises of the MakeHuman eye sheet with fibres, limbal ring and a soft pupil. */
export async function irises(source: string, size = 1024): Promise<sharp.Sharp> {
  const data = await sharp(source).flatten({ background: '#e4dcd8' }).resize(size, size).raw().toBuffer(), R = 0.148;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 3;
    for (let c = 0; c < 3; c++) data[i + c] = clamp(data[i + c] * [0.9, 0.86, 0.88][c], 0, 206);
    for (const [cx, cy] of [[0.2875, 0.7067], [0.7055, 0.297]]) {
      const dx = x / size - cx, dy = y / size - cy, r = Math.hypot(dx, dy) / R, a = Math.atan2(dy, dx);
      if (r > 1.12) continue;
      const fibre = noise(a * 26 + 90, r * 3) * 0.6 + noise(a * 61 + 300, r * 6) * 0.4, ruff = smoothstep(0.62, 0.42, r + (fibre - 0.5) * 0.16);
      const amber = lerp(0.42, 1.2, fibre) * lerp(1, 1.3, ruff), rim = smoothstep(0.76, 1, r), pupil = smoothstep(0.42, 0.36, r);
      const base: RGB = [72 * amber, 60 * amber, 56 * amber];
      const k = smoothstep(1.1, 0.95, r);
      for (let c = 0; c < 3; c++) data[i + c] = clamp(lerp(data[i + c], lerp(lerp(base[c], [30, 14, 10][c], rim * 0.9), 4, pupil), k), 0, 255);
    }
  }
  return sharp(data, { raw: { width: size, height: size, channels: 3 } });
}

/** Four cells of fine hairs, root at the bottom, thinning to separate tips. */
export async function strandSheet(): Promise<sharp.Sharp> {
  let paths = '';
  for (let cell = 0; cell < 4; cell++) for (let k = 0; k < 17; k++) {
    const x = cell * 128 + 12 + (k / 16) * 104 + (rand() - 0.5) * 6, sway = (rand() - 0.5) * 16, end = clamp(x + (rand() - 0.5) * 26, cell * 128 + 6, cell * 128 + 122), top = 30 + rand() ** 1.5 * 520, tone = Math.round(205 + rand() * 50), w = 2.6 + rand() * 2.6;
    paths += `<path d="M${x - w} 1024C${x + sway} 700 ${x - sway} 400 ${end} ${top}C${x - sway + w * 1.6} 400 ${x + sway + w * 1.6} 700 ${x + w} 1024Z" fill="rgb(${tone},${tone},${tone})"/>`;
  }
  const { data, info } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="1024">${paths}</svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 250) { data[i] = data[i + 1] = data[i + 2] = 200; data[i + 3] = Math.max(2, data[i + 3]); }
  return sharp(data, { raw: info });
}

/** Follows the hair sheet's own flow: constant U, root to tip in V, one path per connected layer. */
export function hairGuides(hair: Part, count: number): { path: Vector3[]; normals: Vector3[]; skin: Influence[] }[] {
  const group = hair.positions.map((_, i) => i), root = (i: number): number => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
  for (const f of hair.faces) for (const v of f) group[root(v)] = root(f[0]);
  const layers = new Map<number, number[]>();
  hair.faces.forEach((f, q) => { const r = root(f[0]); (layers.get(r) ?? layers.set(r, []).get(r)!).push(q); });
  const normal = vertexNormals(hair), out: ReturnType<typeof hairGuides> = [], total = hair.faces.length;
  for (const faces of layers.values()) {
    const tris = faces.flatMap((q) => hair.faces[q].slice(2).map((_, k) => [0, k + 1, k + 2].map((c) => ({ v: hair.faces[q][c], u: hair.uvs[hair.uvFaces[q][c] * 2], w: hair.uvs[hair.uvFaces[q][c] * 2 + 1] }))));
    const us = tris.flat().map((c) => c.u), ws = tris.flat().map((c) => c.w), [ua, ub, wa, wb] = [Math.min(...us), Math.max(...us), Math.min(...ws), Math.max(...ws)];
    for (let n = Math.round((count * faces.length) / total); n > 0; n--) {
      const u = lerp(ua, ub, rand()), column = tris.filter((t) => Math.min(...t.map((c) => c.u)) <= u && Math.max(...t.map((c) => c.u)) >= u);
      const guide = { path: [] as Vector3[], normals: [] as Vector3[], skin: [] as Influence[] };
      for (let s = 0; s <= 22; s++) {
        const w = lerp(wb, wa, s / 22);
        for (const [a, b, c] of column) {
          const area = (b.u - a.u) * (c.w - a.w) - (b.w - a.w) * (c.u - a.u), x = ((u - a.u) * (c.w - a.w) - (w - a.w) * (c.u - a.u)) / area, y = ((b.u - a.u) * (w - a.w) - (b.w - a.w) * (u - a.u)) / area;
          if (!(x >= 0 && y >= 0 && x + y <= 1)) continue;
          const mix = (l: Vector3[]) => l[a.v].clone().multiplyScalar(1 - x - y).addScaledVector(l[b.v], x).addScaledVector(l[c.v], y);
          guide.path.push(mix(hair.positions)); guide.normals.push(mix(normal).normalize()); guide.skin.push(hair.skin[a.v]);
          break;
        }
      }
      if (guide.path.length < 8) continue;
      // Relax the traced line so it flows rather than following every polygon.
      for (let pass = 0; pass < 6; pass++) guide.path = guide.path.map((p, k, all) => (k && k < all.length - 1 ? p.clone().multiplyScalar(0.5).addScaledVector(all[k - 1], 0.25).addScaledVector(all[k + 1], 0.25) : p));
      out.push(guide);
    }
  }
  return out;
}
