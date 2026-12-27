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
  const normal = vertexNormals(part), positions = [...part.positions], skin = [...part.skin], uvs = Array.from(part.uvs), morphs = part.morphs?.map((m) => [...m]);
  const faces: number[][] = [], uvFaces: number[][] = [], edges = new Map<string, number>(), uvEdges = new Map<string, number>();
  const blend = (ids: number[]) => {
    const p = new Vector3(), w: Influence = new Map(), curved = new Vector3();
    for (const v of ids) { p.addScaledVector(part.positions[v], 1 / ids.length); part.skin[v].forEach((x, b) => w.set(b, (w.get(b) ?? 0) + x / ids.length)); }
    for (const v of ids) curved.addScaledVector(p, 1 / ids.length).addScaledVector(normal[v], -p.clone().sub(part.positions[v]).dot(normal[v]) / ids.length);
    skin.push(w);
    morphs?.forEach((m) => m.push(ids.reduce((sum, v) => sum.addScaledVector(m[v], 1 / ids.length), new Vector3())));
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
  return { positions, skin, faces, uvFaces, uvs, morphs };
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

export interface Landmarks { eye: Vector3; mouth: Vector3; /** Height of the closed lips. */ seam: number; /** Depth where the face map ends and the body map takes over. */ back: number; nostril: Vector3; nose: Vector3; lashes: Vector3[]; hair: Vector3[] }
type Ellipse = [x: number, y: number, rx: number, ry: number];
/** Portrait crop and where its corner sits in the marked picture. `clear` outlines skin free of hair, `features` everything that is not plain skin; only the character's right half is read and mirrored. */
export interface Reference { file: string; /** Picture pixels per marked pixel. */ zoom: number; corner: [number, number]; clear: [number, number][]; features: Ellipse[]; feather: number; fit: Pick<Fit, 'project' | 'toEye'> }
export interface FaceMaps { color: sharp.Sharp; normal: sharp.Sharp; surface: sharp.Sharp; part: Part }

/** Soft mask of the usable skin in the picture. */
function outlineOf({ clear: c, feather }: Reference) {
  return (x: number, y: number) => {
    let d = Infinity, inn = false;
    for (let k = 0, j = c.length - 1; k < c.length; j = k++) {
      const [ax, ay] = c[j], [bx, by] = c[k], t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1);
      d = Math.min(d, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inn = !inn;
    }
    return inn ? smoothstep(0, feather, d) : 0;
  };
}

/** Divides the picture's own shadows and sunlight out, leaving complexion and make-up. */
async function evenLight(reference: Reference, target?: number[]) {
  const portrait = await sharp(reference.file).removeAlpha().raw().toBuffer({ resolveWithObject: true }), { width, height, channels } = portrait.info, inside = outlineOf({ ...reference, feather: 4 });
  const middle = reference.fit.project(new Vector3(0, 0, 0)).x, light = new Float32Array(width * height * 3), weight = new Float32Array(width * height), sigma = 34 * reference.zoom, reach = sigma * 2;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const X = x / reference.zoom + reference.corner[0], Y = y / reference.zoom + reference.corner[1], i = y * width + x;
    let w = X < middle + 4 || target ? inside(X, Y) : 0;
    for (const [cx, cy, rx, ry] of reference.features) w *= smoothstep(0.95, 1.1, Math.hypot((X - cx) / rx, (Y - cy) / ry));
    weight[i] = w;
    for (let k = 0; k < 3; k++) light[i * 3 + k] = portrait.data[i * channels + k] * w;
  }
  const kernel = Array.from({ length: reach * 2 + 1 }, (_, k) => Math.exp(-(((k - reach) / sigma) ** 2) / 2));
  const spread = (a: Float32Array, n: number, dx: number, dy: number) => {
    const out = new Float32Array(a.length);
    for (let k = 0; k <= reach * 2; k++) {
      const sx = dx * (k - reach), sy = dy * (k - reach), w = kernel[k], step = (sy * width + sx) * n;
      for (let y = Math.max(0, -sy); y < Math.min(height, height - sy); y++) {
        for (let i = (y * width + Math.max(0, -sx)) * n, end = (y * width + Math.min(width, width - sx)) * n; i < end; i++) out[i] += a[i + step] * w;
      }
    }
    return out;
  };
  const glow = spread(spread(light, 3, 1, 0), 3, 0, 1), total = spread(spread(weight, 1, 1, 0), 1, 0, 1), sum = [0, 0, 0];
  let share = 0;
  for (let i = 0; i < width * height; i++) { share += weight[i]; for (let k = 0; k < 3; k++) sum[k] += light[i * 3 + k]; }
  // Part of the soft studio shading stays; it models the nose and lids.
  for (let i = 0; i < width * height; i++) {
    const even = ((sum[0] + sum[1] + sum[2]) / share / Math.max(36, (glow[i * 3] + glow[i * 3 + 1] + glow[i * 3 + 2]) / Math.max(total[i], 1e-3))) ** (target ? 1 : 0.7);
    for (let k = 0; k < 3; k++) portrait.data[i * channels + k] = clamp(portrait.data[i * channels + k] * even * (target ? (target[k] * share) / sum[k] : 1), 0, 255);
  }
  return { ...portrait, mean: sum.map((v) => v / share) };
}

/** Re-packs the head's UVs into their own square and paints colour, pores and roughness there. */
export async function faceMaps(part: Part, source: string, tint: RGB, marks: Landmarks, references: Reference[], size = 2048): Promise<FaceMaps> {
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
  const front = await evenLight(references[0]), views = [{ reference: references[0], portrait: front, inside: outlineOf(references[0]) }];
  for (const reference of references.slice(1)) views.push({ reference, portrait: await evenLight(reference, front.mean), inside: outlineOf(reference) });
  const seen = new Float32Array(size * size * 4), sum = [0, 0, 0, 0], folds = new Float32Array(size * size);
  const paint = (i: number, c: RGB, k: number) => { for (let n = 0; n < 3; n++) data[i + n] = clamp(lerp(data[i + n], c[n], k), 0, 255); };
  /** Looks a skin point up in the portrait, on whichever side of the face shows it best. */
  const recall = (id: number, p: Vector3, n: Vector3) => {
    let total = 0, best = 0;
    const c = [0, 0, 0];
    for (const { reference, portrait, inside } of views) {
      const { width, height: rows, channels } = portrait.info, { toEye } = reference.fit, s = p.x * (toEye.x || -1) > 0 ? 1 : -1;
      const facing = n.x * s * toEye.x + n.y * toEye.y + n.z * toEye.z, at = reference.fit.project(new Vector3(p.x * s, p.y, p.z)), open = inside(at.x, at.y);
      const x = clamp((at.x - reference.corner[0]) * reference.zoom - 0.5, 0, width - 1.01), y = clamp((at.y - reference.corner[1]) * reference.zoom - 0.5, 0, rows - 1.01), ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      if (facing < 0.1 || !open) continue;
      const read = (k: number) => { const q = (a: number, b: number) => portrait.data[((iy + b) * width + ix + a) * channels + k]; return lerp(lerp(q(0, 0), q(1, 0), fx), lerp(q(0, 1), q(1, 1), fx), fy); };
      const rgb = [read(0), read(1), read(2)], glare = smoothstep(254, 240, (rgb[0] + rgb[1] + rgb[2]) / 3);
      const w = open * glare * smoothstep(0.2, 0.6, facing), rank = w * facing ** 5;
      for (let k = 0; k < 3; k++) c[k] += rgb[k] * rank;
      total += rank; best += w;
    }
    if (total < 1e-6) return;
    best = Math.min(1, best * 1.6) * smoothstep(marks.back, marks.back + 0.016, p.z);
    // The upper lip faces the ground and needs a little of the studio's bounce light painted in.
    const lift = 1 + 0.1 * smoothstep(1, 0.7, Math.hypot(p.x / 0.025, (p.y - marks.seam - 0.0045) / 0.0055));
    for (let k = 0; k < 3; k++) c[k] *= lift;
    for (let k = 0; k < 3; k++) { seen[id * 4 + k] = c[k] / total; if (p.y < marks.eye.y - 0.008 || p.y > marks.eye.y + 0.03) sum[k] += (c[k] / total) * best; }
    if (p.y < marks.eye.y - 0.008 || p.y > marks.eye.y + 0.03) sum[3] += best;
    seen[id * 4 + 3] = best;
  };
  /** Folds the front view cannot see: the inside of the lips and nostrils. */
  const hidden = (p: Vector3, n: Vector3) => {
    const lips = smoothstep(0.005, 0.0025, Math.abs(p.y - marks.seam)) * smoothstep(0.0255, 0.0235, Math.abs(p.x)) * smoothstep(0.02, 0.014, mouth.z - p.z) * smoothstep(0.75, 0.4, n.z);
    const nostril = smoothstep(0.0062, 0.0044, Math.hypot(Math.abs(p.x) - marks.nostril.x, p.y - marks.nostril.y)) * smoothstep(0.35, 0.1, n.z);
    return Math.max(lips, nostril);
  };
  const texel = (x: number, y: number, p: Vector3, n: Vector3) => {
    const id = y * size + x, i = id * 3;
    if (done[id]) return;
    done[id] = 1;
    recall(id, p, n);
    folds[id] = hidden(p, n);
    const ax = Math.abs(p.x), dx = ax - eye.x, dy = p.y - eye.y, front = smoothstep(0.03, 0.07, p.z), d = Math.hypot(dx, dy * 1.25);
    const redness = (data[i] - data[i + 1]) / (data[i] + 1);

    // Living skin: broken-up blood and melanin tone instead of one flat colour.
    const flush = noise(p.x * 160 + 40, p.y * 160) * 0.6 + noise(p.x * 620 + 90, p.y * 620) * 0.4 - 0.5, grain = hash(x, y) - 0.5;
    data[i] = clamp(data[i] * tint[0] + flush * 2 * front + grain, 0, 255);
    data[i + 1] = clamp(data[i + 1] * tint[1] - flush * 2 * front + grain, 0, 255);
    data[i + 2] = clamp(data[i + 2] * tint[2] - flush * 1.6 * front + grain, 0, 255);
    const cheek = smoothstep(0.036, 0.002, Math.hypot(ax - eye.x * 1.45, (dy + 0.031) * 1.15));
    paint(i, [236, 118, 124], 0.15 * cheek * front);
    paint(i, [214, 120, 110], 0.12 * smoothstep(0.014, 0.002, p.distanceTo(nose)));

    // Lift the baked shadow along the nose.
    paint(i, [238, 208, 196], 0.5 * smoothstep(0.004, 0.009, ax) * smoothstep(0.022, 0.014, ax) * smoothstep(0.004, -0.008, dy) * smoothstep(nose.y - 0.002, nose.y + 0.008, p.y) * front);
    const under = Math.hypot(ax - 0.0055, p.y - nose.y + 0.0075);
    paint(i, [230, 180, 166], 0.6 * smoothstep(0.022, 0.012, Math.hypot(p.x, p.y - nose.y + 0.005)) * smoothstep(0.0028, 0.0048, under) * front);
    const lid = smoothstep(0.028, 0.011, d) * smoothstep(-0.009, 0.005, dy + dx * 0.45) * front;
    paint(i, [172, 66, 72], lid * lerp(0.3, 0.72, smoothstep(-0.008, 0.018, dx)));
    paint(i, [176, 88, 82], 0.4 * smoothstep(0.021, 0.012, d) * smoothstep(-0.006, 0.012, dx) * (1 - smoothstep(-0.01, -0.002, dy)) * front);
    if (d < 0.03 && front > 0.5) {
      const liner = smoothstep(0.0031, 0.0011, lashAt(p) + (dy < -0.001 ? 0.0011 : 0));
      paint(i, [38, 18, 18], liner * 0.5);
    }

    const oval = Math.hypot(p.x / 0.0255, (p.y - mouth.y) / (0.0125 - 0.17 * ax)), lips = smoothstep(1.12, 0.88, oval) * smoothstep(0.02, 0.012, mouth.z - p.z) * smoothstep(0.17, 0.27, redness) * smoothstep(0.0245, 0.0212, ax);
    const crease = noise(p.x * 2600 + noise(x * 0.02, y * 0.02) * 2, p.y * 260);
    const tone = lerp(0.86, 1.06, crease) * lerp(0.9, 1.04, smoothstep(0, 0.0065, Math.abs(p.y - mouth.y)));
    paint(i, [196 * tone, 54 * tone, 68 * tone], lips * lerp(0.5, 0.8, smoothstep(0.9, 0.2, oval)));

    // Hairline: scalp shadow broken into fine hairs.
    if (p.y > eye.y + 0.015) {
      const edge = hairAt(p), fuzz = noise(x * 0.32, y * 0.028) * 0.007;
      paint(i, [44, 30, 28], smoothstep(0.008, 0.001, edge + fuzz) * 0.7);
    }

    const zone = smoothstep(0.03, 0.006, Math.hypot(p.x * 1.4, dy + 0.018)) * front, cx = x / grid, cy = y / grid;
    let pore = 0;
    for (let gx = -1; gx < 2; gx++) for (let gy = -1; gy < 2; gy++) {
      const qx = Math.floor(cx) + gx, qy = Math.floor(cy) + gy, far = Math.hypot(qx + hash(qx, qy) - cx, qy + hash(qy + 7, qx) - cy);
      pore = Math.max(pore, smoothstep(0.42, 0.05, far) * hash(qx + 3, qy + 5));
    }
    const calm = (1 - lips) * (1 - 0.75 * lid);
    height[id] = (-pore * lerp(0.7, 1.15, zone + 0.5 * cheek) + (noise(x * 0.21, y * 0.21) - 0.5) * 0.8) * calm + (crease - 0.5) * 1.5 * lips;
    rough[id] = lerp(lerp(0.54, 0.42, zone), 0.27, lips) + (noise(x * 0.06, y * 0.06) - 0.5) * 0.1 + pore * 0.03 * calm - lid * 0.08;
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
  const gain = own.map((t, k) => clamp(((t / weight) * 1) / (sum[k] / sum[3]), 0.8, 1.45));
  console.log('portrait gain', gain.map((g) => g.toFixed(2)).join(' '));
  for (let id = 0; id < size * size; id++) {
    const w = seen[id * 4 + 3] * 0.94;
    if (w <= 0) continue;
    const c = [0, 1, 2].map((k) => seen[id * 4 + k] * gain[k]);
    for (let k = 0; k < 3; k++) { const i = id * 3 + k; data[i] = clamp(lerp(data[i], c[k] + (data[i] - broad[i]) * 0.12, w), 0, 255); }
  }

  for (let id = 0; id < size * size; id++) if (folds[id]) paint(id * 3, [104, 34, 38], folds[id] * 0.9);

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
  const data = await sharp(source).flatten({ background: '#e4dcd8' }).resize(size, size).raw().toBuffer(), R = 0.132;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 3;
    for (let c = 0; c < 3; c++) data[i + c] = clamp(data[i + c] * [1.22, 1.18, 1.19][c], 0, 238);
    for (const [cx, cy] of [[0.2875, 0.7067], [0.7055, 0.297]]) {
      const dx = x / size - cx, dy = y / size - cy, r = Math.hypot(dx, dy) / R, a = Math.atan2(dy, dx);
      if (r > 1.12) continue;
      const fibre = noise(a * 26 + 90, r * 3) * 0.6 + noise(a * 61 + 300, r * 6) * 0.4, ruff = smoothstep(0.62, 0.42, r + (fibre - 0.5) * 0.16);
      const amber = lerp(0.42, 1.2, fibre) * lerp(1, 1.3, ruff), rim = smoothstep(0.76, 1, r), pupil = smoothstep(0.34, 0.27, r);
      const soft = lerp(0.85, amber, 0.3), base: RGB = [72 * soft, 52 * soft, 46 * soft];
      const k = smoothstep(1.1, 0.95, r);
      for (let c = 0; c < 3; c++) data[i + c] = clamp(lerp(data[i + c], lerp(lerp(base[c], [34, 22, 20][c], rim * 0.7), 4, pupil), k), 0, 255);
    }
  }
  return sharp(data, { raw: { width: size, height: size, channels: 3 } });
}

/** Four cells of hair, root at the bottom: full, medium, sparse and single strands. */
export async function strandSheet(): Promise<{ color: sharp.Sharp; normal: sharp.Sharp }> {
  const W = 256, H = 2048;
  let paths = '';
  [230, 120, 48, 8].forEach((count, cell) => {
    const left = cell * W, hold = (x: number) => clamp(x, left + 6, left + W - 6);
    const strands = Array.from({ length: count }, (_, k) => ({ k, depth: rand() })).sort((a, b) => a.depth - b.depth);
    for (const { k, depth } of strands) {
      // Hairs gather into a few clumps towards the tip; deeper ones are darker.
      const x = left + 10 + ((k + rand()) / count) * (W - 20), clump = left + W * (0.14 + 0.18 * Math.round(((x - left) / W) * 4)), pull = 0.35 + rand() * 0.45, sway = (rand() - 0.5) * 22, end = hold(lerp(x, clump, pull) + sway * 0.5);
      const top = 20 + rand() ** 1.3 * 1000, base = H - rand() ** 2.2 * 170, w = 1.4 + rand() * (cell === 3 ? 1.6 : 2.2), tone = Math.round(lerp(142, 226, depth) + (rand() - 0.5) * 18), c1 = hold(x + sway), c2 = hold(lerp(x, end, 0.6) - sway);
      paths += `<path d="M${x} ${base}C${c1 - w * 1.5} 1400 ${c2 - w * 1.5} 900 ${end} ${top}C${c2 + w * 1.5} 900 ${c1 + w * 1.5} 1400 ${x} ${base}Z" fill="rgb(${tone},${tone},${tone})"/>`;
    }
  });
  const { data, info } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W * 4}" height="${H}">${paths}</svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 40) { data[i] = data[i + 1] = data[i + 2] = 165; data[i + 3] = Math.max(2, data[i + 3]); }
  // Rounded relief per strand breaks the highlight up into single hairs.
  const width = W * 4, normal = Buffer.alloc(width * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < width; x++) {
    const at = (d: number) => data[(y * width + clamp(x + d, 0, width - 1)) * 4], nx = clamp((at(-1) - at(1)) / 90, -0.85, 0.85);
    normal.set([Math.round(nx * 127 + 128), 128, Math.round(Math.sqrt(1 - nx * nx) * 127 + 128)], (y * width + x) * 3);
  }
  return { color: sharp(data, { raw: info }), normal: sharp(normal, { raw: { width, height: H, channels: 3 } }) };
}
