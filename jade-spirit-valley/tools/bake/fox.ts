/** Builds the Nine-Tailed Fox Spirit: hanfu top, short layered skirt over leggings, rigged ears, hair, veils and nine tails. */
import { readFileSync } from 'node:fs';
import { Box3, CatmullRomCurve3, Quaternion, Vector3 } from 'three';
import sharp from 'sharp';
import { clamp, lerp, smoothstep } from '../../src/shared/noise.ts';
import { KHRMaterialsClearcoat, KHRMaterialsSpecular } from '@gltf-transform/extensions';
import { quantize, resample } from '@gltf-transform/functions';
import { createDocument, loadTexture, writeGLB } from './gltf.ts';
import { createHuman, DATA, type ExtraBone, type ExtraMotion, type Influence, type Part, type Sculpt } from './human.ts';
import { fitLikeness, type Fit, type Mark } from './likeness.ts';
import { groom, hairline } from './groom.ts';
import { faceMaps, irises, refine, strandSheet, vertexNormals } from './portrait.ts';

type RGB = [number, number, number];
const EYE = 1;
const TAILS = 9, TAIL_BONES = 6, HAIR_BONES = 4, VEIL_BONES = 4, TAU = Math.PI * 2, X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
let seed = 7;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const between = (a: number, b: number) => a + (b - a) * rand();
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// ---- Rig ------------------------------------------------------------------------------------------------------
const fan = (tail: number) => ((tail - (TAILS - 1) / 2) / ((TAILS - 1) / 2)) * 2.02;
/** Centre line of a tail relative to its root: out behind the hips, then fanned with the tip curling outwards. */
function tailCurve(tail: number, u: number): Vector3 {
  const a = fan(tail), side = tail === 4 ? 0.35 : Math.sign(a), v = 1 - u;
  const at = (reach: number, curl: number, z: number) =>
    new Vector3(Math.sin(a) * reach + Math.cos(a) * curl * side, Math.cos(a) * reach - Math.sin(a) * curl * side, z);
  const length = tail === 4 ? 1.05 : 0.98;
  return at(0.02, 0, 0).multiplyScalar(v ** 3).addScaledVector(at(0.3, -0.1, -0.3), 3 * u * v * v)
    .addScaledVector(at(length, -0.12, -0.42), 3 * u * u * v).addScaledVector(at(length, 0.34, -0.34), u ** 3);
}

const extra: Record<string, ExtraBone> = {};
for (const [s, side] of [['L', 1], ['R', -1]] as const) {
  extra[`ear.${s}`] = { parent: 'head', at: (j) => j('head').add(new Vector3(side * 0.05, 0.112, -0.002)) };
  for (let k = 0; k < VEIL_BONES; k++) {
    extra[`veil${k + 1}.${s}`] = { parent: k ? `veil${k}.${s}` : 'root', at: (j) => j('root').add(new Vector3(side * (0.15 + k * 0.02), 0.1 - k * 0.2, -0.07 - k * 0.03)) };
  }
}
for (let k = 0; k < HAIR_BONES; k++) extra[`hair${k + 1}`] = { parent: k ? `hair${k}` : 'head', at: (j) => j('head').add(new Vector3(0, 0.02 - k * 0.15, -0.08)) };
for (let i = 0; i < TAILS; i++) {
  for (let k = 0; k < TAIL_BONES; k++) {
    extra[`tail${i + 1}_${k + 1}`] = { parent: k ? `tail${i + 1}_${k}` : 'root', at: (j) => j('root').add(new Vector3(0, 0.05, -0.11)).add(tailCurve(i, k / TAIL_BONES)) };
  }
}

/** The character sheet in metres: its front view gives X and Y, its side view gives depth. */
const SHEET = { scale: 2385, side: 2218, eyes: 1.636, centre: 299.5 };
const across = (px: number) => px / SHEET.scale, height = (y: number) => SHEET.eyes - (y - 257) / SHEET.scale;
const depth = (px: number) => 0.143 - (px - 611) / SHEET.side, sideHeight = (y: number) => SHEET.eyes - (y - 258) / SHEET.side;
const profile = (y: number, z: number, px: number, py: number): Mark => ({ from: [0, y, z], to: [0, sideHeight(py), depth(px)] });
const pair = (x: number, y: number, px: number, py: number, z: number): Mark => ({ from: [x, y], to: [across(px), height(py), z > 0 ? z : undefined], push: z });
const contour = (y: number, px: number, py: number, rim: number): Mark => ({ from: [0, y], to: [across(px), height(py)], rim, loose: 0.05 });
const still = (x: number, y: number, z?: number): Mark => ({ from: [x, y, z], to: [x, y, z] });
const MARKS: Mark[] = [
  profile(1.7, 0.135, 633, 116), profile(1.675, 0.1415, 613, 171), profile(1.655, 0.143, 613, 216), profile(1.632, 0.1403, 625, 255), profile(1.615, 0.147, 607, 302),
  profile(1.598, 0.1575, 588, 340), profile(1.5875, 0.147, 616, 367), profile(1.582, 0.1462, 619, 380), profile(1.577, 0.15, 613, 391), profile(1.568, 0.144, 630, 410),
  profile(1.56, 0.1465, 624, 425), profile(1.555, 0.143, 631, 438), profile(1.55, 0.1397, 639, 446), profile(1.54, 0.1395, 637, 468), profile(1.532, 0.134, 645, 487), profile(1.527, 0.115, 668, 499), profile(1.5265, 0.092, 725, 483),
  pair(0.017, 1.6332, 45, 270, 0.1275), pair(0.0225, 1.6385, 59, 253, 0.1285), pair(0.03, 1.6408, 83, 244.5, 0.1285), pair(0.0375, 1.6395, 105, 249.5, 0.121), pair(0.0425, 1.6365, 117, 259, 0.1105),
  pair(0.022, 1.632, 59, 270, 0.127), pair(0.031, 1.6318, 83, 272, 0.1245), pair(0.0385, 1.633, 104, 268, 0.117), pair(0.03, 1.6455, 83, 234, 0.1305), pair(0.03, 1.66, 80, 200, 0.132), pair(0.056, 1.654, 147, 217, 0.106),
  pair(0.0145, 1.597, 38, 353, 0.1335), pair(0.011, 1.5905, 26.5, 371, -0.0055), pair(0.008, 1.615, 17, 305, -0.0028),
  pair(0.0215, 1.5675, 56.5, 416.5, 0.1205), pair(0.007, 1.577, 12, 399, -0.008), pair(0.013, 1.5735, 30, 406, 0.1345), pair(0.013, 1.5678, 30, 421, 0.1285), pair(0.013, 1.5565, 30, 446, 0.1295),
  pair(0.019, 1.5655, 50, 420, 0.1225),
  pair(0.042, 1.6, 100, 343, -0.008), pair(0.03, 1.575, 72, 400, -0.0115),
  contour(1.597, 157, 350, 0.055), contour(1.584, 148, 380, 0.05), contour(1.576, 139, 400, 0.05), contour(1.5677, 128, 420, 0.055), contour(1.5593, 118, 440, 0.06), contour(1.551, 100, 460, 0.068), contour(1.5425, 79, 480, 0.078), contour(1.534, 50, 499, 0.09),
  { from: [0.0725, 1.67, 0.05], to: [0.079, 1.67, 0.05] }, { from: [0.065, 1.7, 0.05], to: [0.0715, 1.7, 0.05] },
  
  profile(1.744, 0.0397, 840, 7), profile(1.737, 0.0127, 900, 16), profile(1.724, -0.01, 950, 42), profile(1.7072, -0.0285, 1000, 100), profile(1.66, -0.0425, 1019, 190), profile(1.626, -0.036, 1000, 280), profile(1.5945, -0.019, 960, 350), profile(1.572, -0.006, 948, 400), profile(1.5494, -0.004, 952, 450), profile(1.518, -0.0115, 965, 520),
  profile(1.518, 0.077, 778, 520), profile(1.5, 0.072, 786, 560), profile(1.5, -0.016, 972, 560), { from: [0.042, 1.525, 0.035], to: [0.0465, 1.525, 0.03] }, { from: [0.043, 1.505, 0.02], to: [0.044, 1.505, 0.018] }, still(0.062, 1.62, -0.018),
  { from: [0.0725, 1.62, 0.06], to: [0.0725, 1.62, 0.042] }, { from: [0.0885, 1.635, 0.04], to: [0.092, 1.638, 0.012] }, { from: [0.084, 1.6425, 0.049], to: [0.084, 1.647, 0.024] }, { from: [0.077, 1.594, 0.055], to: [0.0745, 1.594, 0.034] },
];
let likeness!: Fit;
const eyeCentre = new Vector3();
const sculptLikeness: Sculpt = (landmark, surface) => {
  likeness = fitLikeness(MARKS, surface, { x: SHEET.centre, y: 257, height: SHEET.eyes, scale: SHEET.scale }, 1.475);
  const eye = landmark('eye.L'), centre = eyeCentre.set(across(83.5), height(255), 0.1105);
  return (p, vertex) => {
    // Eyeballs move and grow as a whole so the irises stay round.
    if (vertex >= 14598 && vertex < 14742) { const s = Math.sign(p.x); p.set(s * (centre.x + (Math.abs(p.x) - eye.x) * EYE), centre.y + (p.y - eye.y) * EYE, centre.z + (p.z - eye.z) * EYE); } else likeness.warp(p);
  };
};
/** Narrow shoulders and a defined waist over the slim build. */
const sculptFigure: Sculpt = (landmark) => {
  const waist = landmark('root').y + 0.12, neck = landmark('neck01').y;
  return (p) => {
    const ax = Math.abs(p.x), s = Math.sign(p.x), torso = smoothstep(0.24, 0.19, ax);
    const nip = Math.exp(-(((p.y - waist) / 0.085) ** 2)) * torso, hip = Math.exp(-(((p.y - waist + 0.2) / 0.1) ** 2)) * torso;
    const shoulder = Math.max(smoothstep(0.19, 0.24, ax), smoothstep(0.05, 0.16, ax) * smoothstep(waist + 0.1, waist + 0.28, p.y)) * smoothstep(neck + 0.05, neck, p.y);
    p.x *= 1 - 0.13 * nip + 0.05 * hip;
    p.z *= 1 - 0.08 * nip;
    p.x -= s * 0.02 * shoulder;
  };
};
/** Slim adult build: average and slender macro shapes blended. */
const SLIM = 0.5, BUILD = 'female-young-averagemuscle';
const paired = (side: string): [string, number][] => [
  ['armslegs/_-hand-scale-decr', 0.35], ['armslegs/_-upperarm-shoulder-muscle-decr', 0.6], ['armslegs/_-upperarm-fat-decr', 0.4],
].map(([name, weight]) => [(name as string).replace('_', side), weight as number]);
const { J, slot, landmark, proxy, body, assemble } = createHuman([
  ...([['averageweight', 1 - SLIM], ['minweight', SLIM]] as const).flatMap(([mass, share]): [string, number][] => [
    [`macrodetails/universal-${BUILD}-${mass}`, share], [`macrodetails/proportions/${BUILD}-${mass}-idealproportions`, 0.9 * share], [`macrodetails/height/${BUILD}-${mass}-maxheight`, 0.3 * share],
  ]),
  ['macrodetails/asian-female-young', 1],
  ['nose/nose-scale-horiz-decr', 0.4], ['nose/nose-flaring-decr', 0.4], ['neck/neck-scale-horiz-decr', 0.35], ['neck/neck-scale-depth-decr', 0.25],
  ['torso/torso-scale-horiz-decr', 0.35], ['torso/torso-muscle-dorsi-decr', 0.5], ['neck/neck-scale-vert-incr', 0.25],
  ...paired('l'), ...paired('r'),
], extra, [sculptFigure, sculptLikeness]);

/** Smooth weights along a bone chain; `t` runs from 0 at the first joint to 1 at the end. */
function chain(names: string[], t: number, root?: string): Influence {
  const x = clamp(t, 0, 0.9999) * names.length - 0.5, i = Math.floor(x), f = x - i;
  const at = (k: number) => slot(k < 0 ? root ?? names[0] : names[Math.min(k, names.length - 1)]);
  const w: Influence = new Map([[at(i), 1 - f]]);
  w.set(at(i + 1), (w.get(at(i + 1)) ?? 0) + f);
  return w;
}
const only = (bone: string): Influence => new Map([[slot(bone), 1]]);

// ---- Mesh helpers ---------------------------------------------------------------------------------------------
class Mesh implements Part {
  positions: Vector3[] = []; skin: Influence[] = []; faces: number[][] = []; uvFaces = this.faces; uvs: number[] = []; colors: RGB[] = [];
  normals?: Vector3[];
  vertex(p: Vector3, uv: [number, number], color: RGB, skin: Influence, normal?: Vector3): number {
    this.positions.push(p); this.uvs.push(...uv); this.colors.push(color); this.skin.push(skin);
    if (normal) (this.normals ??= []).push(normal);
    return this.positions.length - 1;
  }
  /** Quad grid. `at` receives column and row as 0..1; faces point along d(col) x d(row). */
  grid(cols: number, rows: number, at: (u: number, v: number) => { p: Vector3; color: RGB; skin: Influence; uv?: [number, number]; n?: Vector3 }): this {
    const first = this.positions.length;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const u = c / cols, v = r / rows, x = at(u, v);
      this.vertex(x.p, x.uv ?? [u, v], x.color, x.skin, x.n);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = first + r * (cols + 1) + c;
      this.faces.push([a, a + 1, a + cols + 2, a + cols + 1]);
    }
    return this;
  }
  /** Surface of revolution around `axis`; profile is [radius, height] from bottom to top. */
  lathe(centre: Vector3, axis: Vector3, profile: [number, number][], color: RGB, skin: Influence, cols = 14): this {
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.clone().normalize());
    return this.grid(cols, profile.length - 1, (u, v) => {
      const [r, h] = profile[Math.round(v * (profile.length - 1))], a = -u * TAU;
      return { p: new Vector3(Math.cos(a) * r, h, Math.sin(a) * r).applyQuaternion(turn).add(centre), color, skin };
    });
  }
  ball(centre: Vector3, r: number, color: RGB, skin: Influence, squash = 1, axis = new Vector3(0, 1, 0)): this {
    return this.lathe(centre, axis, Array.from({ length: 7 }, (_, i) => [Math.max(1e-5, Math.sin((i / 6) * Math.PI)) * r, -Math.cos((i / 6) * Math.PI) * r * squash]), color, skin);
  }
  /** Closed tube along a loop or path. */
  tube(path: (t: number) => Vector3, r: number, segments: number, color: RGB, skin: (t: number) => Influence): this {
    return this.grid(6, segments, (u, v) => {
      const p = path(v), d = path(v + 0.002).sub(path(v - 0.002)).normalize();
      const n = new Vector3(0, 1, 0).addScaledVector(d, -d.y);
      if (n.lengthSq() < 0.02) n.copy(Z).addScaledVector(d, -d.z);
      n.normalize();
      const b = new Vector3().crossVectors(d, n), a = u * TAU;
      return { p: p.addScaledVector(n, Math.cos(a) * r).addScaledVector(b, Math.sin(a) * r), color, skin: skin(v) };
    });
  }
}

/** One tapered strand card; its normal follows the surface so clumps shade as a soft volume. */
function tuft(mesh: Mesh, root: Vector3, dir: Vector3, normal: Vector3, length: number, width: number, bend: Vector3, from: RGB, to: RGB, skin: (t: number) => Influence) {
  const across = new Vector3().crossVectors(dir, normal).normalize().applyAxisAngle(dir, between(-0.7, 0.7)), cell = Math.floor(rand() * 4) / 4;
  const row: number[][] = [];
  for (let k = 0; k <= 2; k++) {
    const t = k / 2, c = root.clone().addScaledVector(dir, length * t).addScaledVector(bend, length * t * t);
    row.push([-1, 1].map((s) => mesh.vertex(c.clone().addScaledVector(across, s * width * 0.5), [cell + (s + 1) / 8, 0.02 + t * 0.93], mix(from, to, t), skin(t), normal)));
  }
  for (let k = 0; k < 2; k++) mesh.faces.push([row[k][0], row[k][1], row[k + 1][1], row[k + 1][0]]);
}

// ---- Tails and ears -------------------------------------------------------------------------------------------
const FUR: RGB = [0.93, 0.87, 0.84], SHADE: RGB = [0.6, 0.5, 0.49], PINK: RGB = [0.9, 0.42, 0.52];
const furColor = (u: number) => mix(FUR, PINK, smoothstep(0.7, 1, u) * 0.85);
const tailRadius = (u: number) => 0.028 * (1 - u) + 0.122 * Math.sin(Math.PI * Math.min(1, u) ** 1.2) ** 0.85;

function buildTail(tail: number): Mesh {
  const mesh = new Mesh(), origin = J('root').clone().add(new Vector3(0, 0.05, -0.11));
  const names = Array.from({ length: TAIL_BONES }, (_, k) => `tail${tail + 1}_${k + 1}`), weights = (u: number) => chain(names, u, 'root');
  const across = new Vector3(Math.cos(fan(tail)), -Math.sin(fan(tail)), 0);
  const frame = (u: number) => {
    const p = tailCurve(tail, u), t = tailCurve(tail, Math.min(1, u + 0.01)).sub(tailCurve(tail, Math.max(0, u - 0.01))).normalize();
    const n = across.clone().addScaledVector(t, -across.dot(t)).normalize();
    return { p: p.add(origin), t, n, b: new Vector3().crossVectors(t, n) };
  };
  mesh.grid(14, 26, (a, u) => {
    const f = frame(u), n = f.n.clone().multiplyScalar(Math.cos(a * TAU)).addScaledVector(f.b, Math.sin(a * TAU));
    return { p: f.p.addScaledVector(n, tailRadius(u) * 0.8), n, uv: [0.125, 0.98], color: mix(furColor(u), SHADE, 0.3), skin: weights(u) };
  });
  for (let k = 0; k < 820; k++) {
    const u = 0.02 + 0.96 * Math.pow((k + rand()) / 820, 0.85), a = rand() * TAU, f = frame(u), r = tailRadius(u);
    const n = f.n.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.b, Math.sin(a));
    const dir = f.t.clone().multiplyScalar(0.86).addScaledVector(n, between(0.3, 0.62) * (1 - 0.5 * u)).normalize(), length = between(0.8, 1.25) * (0.05 + r * 0.95);
    const tip = furColor(u + length * 0.7), tone = between(0.9, 1.04);
    tuft(mesh, f.p.addScaledVector(n, r * 0.52), dir, n, length, 0.02 + r * 0.32, f.t.clone().multiplyScalar(0.12).addScaledVector(n, -0.12),
      mix(furColor(u), SHADE, 0.42), [tip[0] * tone, tip[1] * tone, tip[2] * tone], (t) => weights(u + length * t * 0.75));
  }
  return mesh;
}

function buildEars(): { ears: Mesh; tufts: Mesh } {
  const ears = new Mesh(), tufts = new Mesh();
  for (const [s, side] of [['L', 1], ['R', -1]] as const) {
    const base = J(`ear.${s}`), skin = only(`ear.${s}`), height = 0.13;
    const place = (x: number, h: number, inner: number) => {
      const w = 0.043 * (1 - h ** 1.9) * (1 + 0.25 * Math.sin(h * Math.PI)), cup = (1 - x * x) * (1 - h * 0.85);
      const p = new Vector3(x * w, h * height, -0.034 * cup + 0.012 * inner + 0.012 * h);
      return p.applyAxisAngle(new Vector3(0, 1, 0), side * 0.32).applyAxisAngle(Z, -side * 0.24).add(base);
    };
    ears.grid(12, 12, (u, v) => ({ p: place(1 - u * 2, v * 0.995, 0), color: mix(mix([0.5, 0.33, 0.24], FUR, smoothstep(0, 0.45, v)), [0.45, 0.3, 0.25], smoothstep(0.86, 1, v) * 0.6), skin }));
    ears.grid(12, 12, (u, v) => ({ p: place((u * 2 - 1) * 0.86, v * 0.93, 0.35), color: mix([0.78, 0.4, 0.4], FUR, smoothstep(0.55, 1, Math.abs(u * 2 - 1))), skin }));
    for (let k = 0; k < 520; k++) {
      const rim = k % 5 < 3, h = rim ? rand() * 0.96 : rand() * 0.25, x = rim ? (rand() < 0.5 ? -1 : 1) * between(0.9, 1) : between(-0.85, 0.85);
      const p = place(x, h, rim ? 0.2 : 0.5), up = place(x * 0.7, Math.min(1, h + 0.1), 0.4).sub(p).normalize();
      const out = place(x, h, 1).sub(place(x, h, 0)).normalize();
      tuft(tufts, p, up.addScaledVector(out, rim ? 0.25 : 0.5).normalize(), out, rim ? between(0.016, 0.034) : between(0.035, 0.065), 0.011, new Vector3(), FUR, FUR, () => skin);
    }
  }
  return { ears, tufts };
}

// ---- Clothing -------------------------------------------------------------------------------------------------
const WAIST = J('root').y + 0.1, KNEE = J('lowerleg01.L').y, HEM = KNEE + 0.1, NECK = J('neck01').y;
const RED: RGB = [0.36, 0.012, 0.02], WINE: RGB = [0.055, 0.008, 0.014], GOLD: RGB = [0.95, 0.62, 0.24], IVORY: RGB = [0.8, 0.7, 0.62];
const armSlots = new Set(['L', 'R'].flatMap((s) => ['upperarm01', 'lowerarm01', 'wrist'].map((b) => slot(`${b}.${s}`))));
const armShare = (w: Influence) => { let sum = 0, arm = 0; for (const [b, v] of w) { sum += v; if (armSlots.has(b)) arm += v; } return arm / (sum || 1); };

const full = body(new Set());
const smooth = full.positions.map(() => new Vector3());
for (const f of full.faces) {
  const n = new Vector3().crossVectors(full.positions[f[1]].clone().sub(full.positions[f[0]]), full.positions[f[2]].clone().sub(full.positions[f[0]]));
  for (const v of f) smooth[v].add(n);
}
smooth.forEach((n) => n.normalize());

/** Pulls a region of the body out along its normals to act as a fitted, fully opaque garment. */
function fitted(offset: (p: Vector3) => number, color: (p: Vector3) => RGB, keep: (p: Vector3, v: number) => boolean): Part {
  const index = full.faces.map((f, i) => (f.every((v) => keep(full.positions[v], v)) ? i : -1)).filter((i) => i >= 0);
  return {
    ...full, faces: index.map((i) => full.faces[i]), uvFaces: index.map((i) => full.uvFaces[i]),
    positions: full.positions.map((p, v) => p.clone().addScaledVector(smooth[v], offset(p))), colors: full.positions.map(color),
  };
}

/** Widest radius of some points around the vertical axis at a given height and angle. */
function outline(points: Vector3[]) {
  return (y: number, angle: number) => {
    let r = 0;
    const dx = Math.sin(angle), dz = Math.cos(angle);
    for (const p of points) if (Math.abs(p.y - y) < 0.022) { const d = p.x * dx + p.z * dz; if (d > r) r = d; }
    return r;
  };
}

const kimono = proxy('outfit_mindfront_kimono');
const sleeve = kimono.positions.map((_, i) => armShare(kimono.skin[i]) > 0.3);
const trimmed = kimono.faces.map((f, i) => (f.some((v) => sleeve[v]) || f.every((v) => kimono.positions[v].y > WAIST + 0.05) ? i : -1)).filter((i) => i >= 0);
const robe: Part = { ...kimono, faces: trimmed.map((i) => kimono.faces[i]), uvFaces: trimmed.map((i) => kimono.uvFaces[i]) };

// Slimmer sleeves, scaled towards the arm they hang on.
for (const [n, side] of [['L', 1], ['R', -1]] as const) {
  const bones = ['upperarm01', 'lowerarm01', 'wrist'].map((b) => J(`${b}.${n}`));
  kimono.positions.forEach((p, i) => {
    if (p.x * side <= 0) return;
    const k = smoothstep(0.35, 0.95, armShare(kimono.skin[i]));
    if (!k) return;
    let axis = bones[0], best = Infinity;
    for (const [a, b] of [[bones[0], bones[1]], [bones[1], bones[2].clone().lerp(bones[1], -0.4)]]) { const q = a.clone().lerp(b, clamp(p.clone().sub(a).dot(b.clone().sub(a)) / b.distanceToSquared(a), 0, 1)), d = q.distanceTo(p); if (d < best) { best = d; axis = q; } }
    p.lerp(axis, k * 0.2 * smoothstep(0.034, 0.055, best));
  });
}

const trunk = outline(full.positions.filter((_, i) => armShare(full.skin[i]) < 0.05));
const waistline = (y: number, angle: number) => trunk(y, angle) + 0.007;
// Gather the robe under the sash.
kimono.positions.forEach((p, i) => {
  const loose = smoothstep(WAIST + 0.09, WAIST + 0.2, p.y), reach = Math.hypot(p.x, p.z), cap = waistline(Math.max(p.y, WAIST), Math.atan2(p.x, p.z));
  if (sleeve[i] || p.y < WAIST || loose === 1 || reach <= cap) return;
  p.x *= lerp(cap / reach, 1, loose); p.z *= lerp(cap / reach, 1, loose);
});
const sampled = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

function buildSkirt(hem: number, gap: number, flare: number, pleats: number, tint: RGB): Mesh {
  const cols = 144, rows = 14, radius: number[][] = [];
  for (let r = 0; r <= rows; r++) radius.push(sampled(cols, (c) => {
    const y = lerp(WAIST + 0.03, hem, r / rows), body = trunk(y, (c / cols) * TAU);
    // Cloth hangs from the widest point above it.
    return Math.max(body, r ? radius[r - 1][c] - 0.002 : 0);
  }));
  return new Mesh().grid(cols, rows, (u, v) => {
    const c = Math.round(u * cols) % cols, r = Math.round(v * rows), a = (c / cols) * TAU, fold = Math.abs(((c * pleats) / cols) % 1 - 0.5) * 2;
    const reach = radius[r][c] + gap + flare * v ** 1.25 + (fold - 0.5) * 0.03 * smoothstep(0.05, 0.7, v);
    const p = new Vector3(Math.sin(a) * reach, lerp(WAIST + 0.03, hem, v) + 0.012 * Math.sin(a * 5) * v, Math.cos(a) * reach);
    const down = smoothstep(0.02, 0.6, v) * 0.9, left = smoothstep(-0.09, 0.09, p.x), shade = lerp(0.62, 1, fold);
    return {
      p, uv: [u * 6, 1 - v], color: [tint[0] * shade, tint[1] * shade, tint[2] * shade],
      skin: new Map([[slot('root'), 1 - down], [slot('upperleg01.L'), down * left], [slot('upperleg01.R'), down * (1 - left)]]),
    };
  });
}

function buildVeils(): Mesh {
  const mesh = new Mesh();
  for (const [s, side] of [['L', 1], ['R', -1]] as const) for (let layer = 0; layer < 2; layer++) {
    const names = sampled(VEIL_BONES, (k) => `veil${k + 1}.${s}`), length = 0.82 - layer * 0.14;
    mesh.grid(12, 24, (u, v) => {
      const a = side * lerp(1.25, 2.7, (u - 0.5) * (0.55 + v * 0.45) + 0.5) + layer * side * 0.1, wave = Math.sin(u * 17 + layer * 2 + v * 2.4) * 0.022 * v;
      const y = WAIST + 0.02 - v * length + 0.05 * v * Math.sin(u * Math.PI), reach = trunk(Math.max(HEM, Math.min(y, WAIST)), a) * 0.6 + 0.09 + v * 0.17 + wave + layer * 0.012;
      return { p: new Vector3(Math.sin(a) * reach, y, Math.cos(a) * reach), color: [1, 1, 1], skin: chain(names, v, 'root') };
    });
  }
  return mesh;
}

const LEATHER: RGB = [0.13, 0.01, 0.017];
const metal = new Mesh(), jewel = new Mesh();
/** Boot shafts wrapped around the measured calf, folded over into the shoes at the ankle. */
function buildBoots(): Mesh {
  const mesh = new Mesh(), top = KNEE - 0.055, low = 0.075;
  for (const [s, side] of [['L', 1], ['R', -1]] as const) {
    const calf = J(`lowerleg01.${s}`), ankle = J(`foot.${s}`), points = full.positions.filter((p, i) => p.x * side > 0.01 && p.y < KNEE + 0.05 && armShare(full.skin[i]) < 0.02);
    const surface = (u: number, y: number, gap: number) => {
      const a = u * TAU, dx = Math.sin(a), dz = Math.cos(a), c = calf.clone().lerp(ankle, clamp((calf.y - y) / (calf.y - ankle.y), 0, 1));
      const reach = y < 0.12 ? 0.05 : Math.max(0.03, ...points.filter((p) => Math.abs(p.y - y) < 0.03 && (p.x - c.x) * dx + (p.z - c.z) * dz > 0).map((p) => (p.x - c.x) * dx + (p.z - c.z) * dz));
      return new Vector3(c.x + dx * (Math.min(reach, 0.09) + gap), y, c.z + dz * (Math.min(reach, 0.09) + gap));
    };
    const skin = (y: number): Influence => new Map([[slot(`lowerleg01.${s}`), smoothstep(0.05, 0.13, y)], [slot(`foot.${s}`), 1 - smoothstep(0.05, 0.13, y)]]);
    const peak = (u: number) => 0.035 * Math.max(0, Math.cos(u * TAU)) ** 3;
    mesh.grid(24, 16, (u, v) => { const y = lerp(low, top, v); return { p: surface(u, y, 0.008 + 0.006 * smoothstep(0.7, 1, v)).add(new Vector3(0, peak(u) * v ** 6, 0)), color: LEATHER, skin: skin(y) }; });
    metal.tube((t) => surface(t % 1, top, 0.015).add(new Vector3(0, peak(t), 0)), 0.0048, 36, GOLD, () => skin(top));
    metal.tube((t) => surface(t % 1, 0.14, 0.012), 0.0036, 28, GOLD, () => skin(0.14));
  }
  return mesh;
}
const gem: RGB = [0.5, 0.01, 0.02], pearl: RGB = [0.85, 0.75, 0.68];
const DOWN = new Vector3(0, -1, 0);

function tassel(top: Vector3, scale: number, skin: Influence, gilt = false) {
  const at = (d: number) => top.clone().addScaledVector(DOWN, d * scale);
  metal.tube((t) => at(t * 0.05), 0.0014 * scale, 1, GOLD, () => skin);
  jewel.ball(at(0.022), 0.006 * scale, gem, skin).ball(at(0.038), 0.005 * scale, pearl, skin);
  metal.ball(at(0.054), 0.0075 * scale, GOLD, skin, 1.2);
  (gilt ? metal : jewel).lathe(at(0.056), DOWN, [[0.005, 0], [0.008, 0.012], [0.0095, 0.05], [0.012, 0.085], [0.001, 0.086]].map(([r, h]) => [r * scale * (gilt ? 0.6 : 1), h * scale] as [number, number]), gilt ? GOLD : gem, skin);
}

function flower(centre: Vector3, facing: Vector3, size: number, skin: Influence) {
  const turn = new Quaternion().setFromUnitVectors(Z, facing.clone().normalize());
  for (const [count, reach, lift] of [[6, 1, 0.1], [5, 0.66, 0.34]] as const) for (let i = 0; i < count; i++) {
    const spin = new Quaternion().setFromAxisAngle(Z, (i / count) * TAU + reach);
    jewel.grid(4, 5, (u, v) => {
      const x = (u * 2 - 1) * Math.sin(Math.PI * Math.min(0.96, 0.12 + v * 0.84)) * 0.42;
      return { p: new Vector3(x, v * reach, lift * v + 0.22 * x * x + 0.12 * v * v).multiplyScalar(size).applyQuaternion(spin).applyQuaternion(turn).add(centre), color: mix([0.22, 0.004, 0.012], [0.62, 0.03, 0.05], v), skin };
    });
  }
  metal.ball(centre.clone().addScaledVector(facing.clone().normalize(), size * 0.16), size * 0.17, GOLD, skin);
}

function buildOrnaments() {
  const root = only('root'), head = only('head'), bands = [0, 0.03, 0.06, 0.09].map((h) => sampled(73, (i) => waistline(WAIST + h, (i / 72) * TAU) + 0.004));
  const ringAt = (t: number, h: number) => { const row = clamp(h / 0.03, 0, 2.999), r = Math.floor(row); let sum = 0; for (let k = -3; k <= 3; k++) { const c = (Math.round(t * 72) + k + 144) % 72; sum += lerp(bands[r][c], bands[r + 1][c], row - r); } return sum / 7; };
  const loop = (y: number, gap: number) => (t: number) => { const f = ((t % 1) + 1) % 1, i = f * 72, a = lerp(ringAt(Math.floor(i) / 72, y - WAIST), ringAt(Math.ceil(i) / 72, y - WAIST), i % 1) + gap; return new Vector3(Math.sin(f * TAU) * a, y, Math.cos(f * TAU) * a); };
  const waistSkin: Influence = new Map([[slot('root'), 0.6], [slot('spine05'), 0.4]]);
  const sash = new Mesh().grid(72, 6, (u, v) => ({ p: loop(WAIST + v * 0.09, 0.012 + 0.005 * Math.sin(v * Math.PI))(u), uv: [u * 6, 0.5], color: mix(WINE, [0.12, 0.01, 0.02], Math.sin(v * Math.PI)), skin: waistSkin }));
  for (const y of [0, 0.09]) metal.tube(loop(WAIST + y, 0.015), 0.0055, 72, GOLD, () => waistSkin);

  const front = loop(WAIST + 0.045, 0.024)(0);
  metal.ball(front, 0.036, GOLD, waistSkin, 0.35, Z);
  jewel.ball(front.clone().add(new Vector3(0, 0, 0.009)), 0.019, [0.03, 0.12, 0.42], waistSkin, 0.6, Z);
  tassel(front.clone().add(new Vector3(0, -0.03, 0.004)), 1.5, root);
  for (const side of [-1, 1]) {
    const hip = loop(WAIST + 0.03, 0.026)(0.5 + side * 0.3);
    flower(hip, new Vector3(hip.x, 0, hip.z), 0.042, waistSkin);
    for (const k of [-1, 1]) tassel(hip.clone().add(new Vector3(0, -0.02, 0.016 * k)), 1.25, root);
  }

  const throat = outline(full.positions.filter((p, i) => armShare(full.skin[i]) < 0.02 && p.y > NECK - 0.05));
  for (const [y, r, color] of [[0.022, 0.0035, GOLD], [0.013, 0.0045, WINE]] as const) (color === GOLD ? metal : jewel)
    .tube((t) => { const a = t * TAU, d = throat(NECK + y + 0.012 * Math.cos(a) * -1, a) + 0.006; return new Vector3(Math.sin(a) * d, NECK + y - 0.012 * Math.cos(a), Math.cos(a) * d); }, r, 40, color, () => new Map([[slot('neck01'), 0.6], [slot('spine01'), 0.4]]));

  // Drop earrings hang from the lobes.
  const eyeY = landmark('eye.L').y;
  for (const side of [-1, 1]) {
    const lobe = full.positions.filter((p, i) => p.x * side > 0 && armShare(full.skin[i]) < 0.02 && p.y > eyeY - 0.05 && p.y < eyeY - 0.034).reduce((a, b) => (Math.abs(b.x) > Math.abs(a.x) ? b : a)).clone();
    lobe.x += side * 0.016; lobe.z += 0.04;
    metal.tube((t) => lobe.clone().add(new Vector3(0, -0.007 + 0.007 * Math.cos(t * TAU), 0.006 * Math.sin(t * TAU))), 0.0011, 18, GOLD, () => head);
    const drop = lobe.clone().add(new Vector3(0, -0.022, 0));
    metal.tube((t) => drop.clone().add(new Vector3(side * 0.001, 0.009 * Math.cos(t * TAU), 0.0075 * Math.sin(t * TAU))), 0.0011, 18, GOLD, () => head);
    jewel.ball(drop, 0.0052, gem, head);
    tassel(drop.clone().add(new Vector3(0, -0.009, 0)), 0.75, head, true);
  }

  // Forehead ornament: a lattice bud between two rising wings, with hanging beads.
  const brow = (x: number, y: number) => { const p = new Vector3(x, eyeY + 0.043 + y, 0), d = p.clone().sub(style.centre); d.z = Math.sqrt(Math.max(1e-6, 0.0092 - d.x * d.x - d.y * d.y)); return style.onHead(d.normalize(), 0.0012); };
  const wire = (points: [number, number][], r: number) => { const curve = new CatmullRomCurve3(points.map(([x, y]) => new Vector3(x, y, 0))); metal.tube((t) => { const q = curve.getPoint(clamp(t, 0, 1)); return brow(q.x, q.y); }, r, 16, GOLD, () => head); };
  for (const side of [-1, 1]) {
    wire([[0, -0.0035], [side * 0.006, -0.004], [side * 0.0115, 0], [side * 0.0155, 0.0055]], 0.00075);
    wire([[0, -0.0015], [side * 0.006, -0.0015], [side * 0.011, 0.002], [side * 0.0135, 0.0015]], 0.0006);
    wire([[0, -0.004], [side * 0.0048, 0.002], [side * 0.0042, 0.007], [0, 0.0105]], 0.0006);
    for (const h of [0, 0.003]) wire([[side * 0.0043, h + 0.0005], [0, h + 0.0045]], 0.00035);
  }
  jewel.ball(brow(0, 0.0015), 0.0016, gem, head);
  for (const [x, y, r] of [[0, -0.0075, 0.0011], [-0.0035, -0.0068, 0.0009], [0.0035, -0.0068, 0.0009], [0, -0.0125, 0.0015]] as const) metal.ball(brow(x, y), r, GOLD, head);

  // Hair ornaments sit in front of the fox ears, heavier on one side as in the reference.
  const crown = J('head').clone().add(new Vector3(0, 0.055, 0.042));
  for (const [side, scale] of [[-1, 1], [1, 0.72]] as const) {
    const at = crown.clone().add(new Vector3(side * 0.098, 0.036, 0.004));
    flower(at, new Vector3(side, 0.25, 0.45), 0.036 * scale, head);
    flower(at.clone().add(new Vector3(-side * 0.014, 0.04, 0.012)), new Vector3(side, 0.7, 0.5), 0.022 * scale, head);
    for (let k = 0; k < 5; k++) {
      const a = 0.5 + k * 0.5, tip = new Vector3(side * 0.028, Math.cos(a) * 0.055, -Math.sin(a) * 0.05).multiplyScalar(scale);
      metal.tube((t) => at.clone().addScaledVector(tip, t).add(new Vector3(0, 0.012 * Math.sin(t * 3), 0)), 0.0013, 5, GOLD, () => head);
      jewel.ball(at.clone().add(tip).add(new Vector3(0, 0.002, 0)), 0.0042, k % 2 ? gem : pearl, head);
    }
    for (let k = 0; k < 3; k++) tassel(at.clone().add(new Vector3(side * 0.008, -0.022, -0.02 + k * 0.012)), 0.62 * scale, head, true);
  }
  return sash;
}

// ---- Motion ---------------------------------------------------------------------------------------------------
interface Flow { sweep: number; droop: number; sway: number; ripple: number; trail: number; ear: number }
function flow(clip: string, t: number): Flow {
  const pulse = Math.sin(Math.PI * t) ** 2, bounce = Math.cos(t * TAU * 2);
  switch (clip) {
    case 'walk': return { sweep: 0.2, droop: 0.05, sway: 0.09, ripple: 0.09, trail: 0.12 + 0.03 * bounce, ear: 0.04 };
    case 'run': return { sweep: 0.62 + 0.04 * bounce, droop: 0.12, sway: 0.1, ripple: 0.12, trail: 0.42 + 0.06 * bounce, ear: 0.3 };
    case 'jump': return { sweep: 0.5 * smoothstep(0, 0.6, t), droop: 0.25 * smoothstep(0, 0.6, t), sway: 0.05, ripple: 0.05, trail: 0.1, ear: 0.25 };
    case 'fall': return { sweep: 0.2, droop: -0.2, sway: 0.09, ripple: 0.1, trail: 0.5, ear: 0.2 };
    case 'cast': return { sweep: -0.28 * pulse, droop: -0.12 * pulse, sway: 0.08, ripple: 0.05 + 0.12 * pulse, trail: 0.25 * pulse, ear: 0.2 * pulse };
    default: return { sweep: 0, droop: 0, sway: 0.075, ripple: 0.07, trail: 0.02, ear: 0.03 };
  }
}
const motion: ExtraMotion = (clip, t) => {
  const out = new Map<string, Quaternion>(), f = flow(clip, t), w = t * TAU;
  for (let i = 0; i < TAILS; i++) {
    const a = fan(i), radial = new Vector3(Math.sin(a), Math.cos(a), 0), axis = new Vector3().crossVectors(radial, Z).negate(), phase = i * 2.4;
    for (let k = 0; k < TAIL_BONES; k++) {
      const wave = Math.sin(w - k * 0.75 + phase), q = new Quaternion().setFromAxisAngle(Z, f.sway * (0.35 + k * 0.17) * wave - (k ? 0 : Math.sin(a) * f.droop));
      q.multiply(new Quaternion().setFromAxisAngle(axis, f.ripple * (0.3 + k * 0.16) * Math.sin(w - k * 0.6 + phase * 1.7) + (k < 2 ? f.sweep * 0.5 : 0)));
      out.set(`tail${i + 1}_${k + 1}`, q);
    }
  }
  for (let k = 0; k < HAIR_BONES; k++) {
    out.set(`hair${k + 1}`, new Quaternion().setFromAxisAngle(X, f.trail * (k ? 0.5 : 0.25) + 0.03 * Math.sin(w - k * 0.8)).multiply(new Quaternion().setFromAxisAngle(Z, 0.02 * Math.sin(w - k * 0.7 + 1))));
  }
  for (const [s, side] of [['L', 1], ['R', -1]] as const) {
    for (let k = 0; k < VEIL_BONES; k++) {
      out.set(`veil${k + 1}.${s}`, new Quaternion().setFromAxisAngle(X, f.trail * 0.65 + 0.05 * Math.sin(w - k + side)).multiply(new Quaternion().setFromAxisAngle(Z, side * 0.04 * Math.sin(w - k * 0.9))));
    }
    const twitch = clip === 'idle' ? 0.22 * Math.exp(-(((t - (side > 0 ? 0.3 : 0.72)) / 0.025) ** 2)) : 0;
    out.set(`ear.${s}`, new Quaternion().setFromAxisAngle(X, -f.ear - twitch).multiply(new Quaternion().setFromAxisAngle(Z, -side * twitch)));
  }
  return out;
};

// ---- Head -----------------------------------------------------------------------------------------------------
const handShare = (v: number) => ['L', 'R'].reduce((s, x) => s + (full.skin[v].get(slot(`wrist.${x}`)) ?? 0), 0);
const select = (test: (f: number[]) => boolean): Part => {
  const kept = full.faces.map((f, i) => (test(f) ? i : -1)).filter((i) => i >= 0);
  return { ...full, faces: kept.map((i) => full.faces[i]), uvFaces: kept.map((i) => full.uvFaces[i]) };
};
const isHead = (f: number[]) => f.some((v) => full.positions[v].y > NECK - 0.03 && armShare(full.skin[v]) < 0.02);
const headPart = select(isHead), headFine = refine(refine(headPart)), headNormals = vertexNormals(headFine);
/** Smoothed as one surface and divided afterwards, so face and neck meet without a seam. */
const fine = (test: (f: number[]) => boolean): Part => {
  const kept = headFine.faces.map((_, i) => i).filter((i) => test(headPart.faces[i >> 4]));
  return { ...headFine, normals: headNormals, faces: kept.map((i) => headFine.faces[i]), uvFaces: kept.map((i) => headFine.uvFaces[i]) };
};
// The visible face gets its own texture square; ears, scalp and neck keep the shared body map.
const FACE_BACK = J('head').z + 0.012;
/** Outer face only: the UV island holding the nose tip, without gums, teeth and eye sockets. */
const island = (() => {
  const parent = new Map<number, number>(), find = (t: number): number => { let r = t; while ((parent.get(r) ?? r) !== r) r = parent.get(r)!; parent.set(t, r); return r; };
  for (const f of full.uvFaces) for (const t of f) parent.set(find(t), find(f[0]));
  let tip = 0;
  full.faces.forEach((f, i) => { if (isHead(f) && full.positions[f[0]].z > full.positions[full.faces[tip][0]].z || !isHead(full.faces[tip])) tip = i; });
  const target = find(full.uvFaces[tip][0]);
  return new Set(full.faces.filter((_, i) => find(full.uvFaces[i][0]) === target));
})();
const isFace = (f: number[]) => island.has(f) && isHead(f) && f.every((v) => full.positions[v].z > FACE_BACK && full.positions[v].y > landmark('eye.L').y - 0.13);
const SKIN_TINT: RGB = [1.08, 1.2, 1.42];
const ROOTS: RGB = [0.035, 0.007, 0.007], AUBURN: RGB = [0.29, 0.036, 0.028], ROSE: RGB = [0.6, 0.2, 0.17];
const hands = select((f) => f.some((v) => handShare(v) > 0.35));

const hairBones = sampled(HAIR_BONES, (k) => `hair${k + 1}`), hairTop = J('hair1').y, CHIN = J('head').y - 0.09;
const hairSkin = (y: number): Influence => (y < hairTop ? chain(hairBones, (hairTop - y) / (HAIR_BONES * 0.15), 'head') : only('head'));
/** Nearest cloth in front of (or behind) a point, for hair to lie on. */
function drape(p: Vector3, front: boolean): number {
  let z = front ? -1 : 1;
  for (const q of robe.positions) if (Math.abs(q.x - p.x) < 0.022 && Math.abs(q.y - p.y) < 0.022) z = front ? Math.max(z, q.z) : Math.min(z, q.z);
  return Math.abs(z) === 1 ? p.z : z;
}

const eyeball = landmark('eye.L'), lashes = proxy('eyelashes_eyelashes02');
// Lower lashes are only hinted at in the skin map.
const upper = lashes.faces.map((f, i) => (f.some((v) => lashes.positions[v].y > eyeball.y + 0.001) ? i : -1)).filter((i) => i >= 0);
lashes.faces = upper.map((i) => lashes.faces[i]); lashes.uvFaces = upper.map((i) => lashes.uvFaces[i]);
for (const p of lashes.positions) { p.z += 0.0022; p.y += 0.0004; }
const eyes = proxy('eyes_high-poly');
// The transparent cornea shell is replaced by a clearcoat; lids cast a soft shadow on the eyeball.
const solid = eyes.uvFaces.map((f, i) => (f.every((t) => eyes.uvs[t * 2] > 0.84 && eyes.uvs[t * 2 + 1] < 0.16) ? -1 : i)).filter((i) => i >= 0);
eyes.faces = solid.map((i) => eyes.faces[i]); eyes.uvFaces = solid.map((i) => eyes.uvFaces[i]);
// Each eye becomes a shallow shell that follows the lids around the face, so the white reaches both corners and the iris catches one crisp light.
for (const side of [-1, 1]) for (const p of eyes.positions) if (p.x * side > 0) {
  const x = p.x * side - eyeCentre.x, y = p.y - eyeCentre.y, wide = 1 + 0.35 * smoothstep(0.0085, 0.0145, Math.hypot(x, y)), dx = x * wide, dy = y * wide, r = Math.hypot(dx, dy);
  if (p.z < eyeCentre.z) continue;
  p.set((eyeCentre.x + dx) * side, eyeCentre.y + dy, 0.125 - dy ** 2 / 0.034 - (dx > 0 ? 0.0148 * (dx / 0.014) ** 1.8 : 0) + 0.0007 * smoothstep(0.0075, 0, r));
}
eyes.colors = eyes.positions.map((p) => { const k = lerp(1, 0.45, smoothstep(0.002, 0.0066, p.y - eyeCentre.y)) * lerp(1, 0.65, smoothstep(0.009, 0.017, Math.abs(Math.abs(p.x) - eyeCentre.x))); return [k, k * 0.97, k * 0.96]; });

function buildFace() {
  const low = landmark('oris01'), high = landmark('oris05'), mid = full.positions.filter((p) => Math.abs(p.x) < 0.006 && p.y < eyeball.y - 0.01 && p.y > high.y + 0.008);
  const nose = mid.reduce((a, b) => (b.z > a.z ? b : a));
  return faceMaps(fine(isFace), DATA + 'textures/skin_young_asian_female.jpg', SKIN_TINT, { eye: eyeball, mouth: low.add(high).multiplyScalar(0.5), nose, lashes: lashes.positions, seam: height(421), back: FACE_BACK, nostril: new Vector3(across(18.5), height(364), 0), hair: cap.faces.flat().map((v) => cap.positions[v]) }, [{
    file: new URL('./reference/fox-face.png', import.meta.url).pathname, zoom: 2, corner: [100, 0], fit: likeness, feather: 26,
    clear: [[345, 30], [300, 28], [225, 40], [170, 75], [135, 130], [124, 200], [127, 290], [138, 340], [152, 388], [178, 435], [212, 474], [255, 500], [300, 510], [345, 502]],
    features: [[215, 255, 66, 38], [210, 212, 66, 24], [300, 426, 70, 36], [300, 366, 42, 13]],
  }, {
    file: new URL('./reference/fox-side.png', import.meta.url).pathname, zoom: 1, corner: [600, 60], feather: 22, features: [],
    fit: { toEye: new Vector3(1, 0, 0), project: (p) => ({ x: 611 + (0.143 - p.z) * SHEET.side, y: 258 - (p.y - SHEET.eyes) * SHEET.side }) },
    clear: [[700, 90], [712, 160], [718, 215], [712, 280], [690, 310], [668, 340], [672, 400], [684, 440], [690, 474], [735, 462], [775, 435], [796, 390], [800, 340], [800, 230], [800, 90]],
  }]);
}

const style = groom({ head: headPart.faces.flat().map((v) => full.positions[v]), eye: eyeball, chin: CHIN, waist: WAIST, drape });
/** Scalp in hair colour under the roots. */
const cap: Part = (() => {
  const part = refine(refine(select((f) => isHead(f) && f.every((v) => full.positions[v].y > eyeball.y - 0.08)))), normal = vertexNormals(part);
  const under = part.positions.map((p) => p.y - eyeball.y > hairline(Math.atan2(p.x, p.z - style.centre.z)) && Math.abs(p.x) < (p.y > height(224) ? 0.082 : 0.0715));
  const kept = part.faces.map((f, i) => (f.every((v) => under[v]) ? i : -1)).filter((i) => i >= 0);
  return { ...part, faces: kept.map((i) => part.faces[i]), uvFaces: kept.map((i) => part.uvFaces[i]), positions: part.positions.map((p, i) => p.clone().addScaledVector(normal[i], 0.0012)), colors: part.positions.map((): RGB => [0.05, 0.008, 0.007]) };
})();

/** Strand cards along every lock, burgundy at the root and rose at the ends. */
function buildStrands(): Mesh {
  const mesh = new Mesh();
  for (const lock of style.locks) {
    const cell = lock.density / 4, first = mesh.positions.length, last = lock.path.length - 1, flip = rand() < 0.5 ? 1 : 0, from = last > 30 ? 0.07 : 0.03, warm = between(0, 0.1);
    let before: Vector3 | undefined;
    lock.path.forEach((p, k) => {
      const t = k / last, d = lock.path[Math.min(last, k + 1)].clone().sub(lock.path[Math.max(0, k - 1)]).normalize(), across = new Vector3().crossVectors(d, lock.normals[k]).normalize(), w = lock.width * 0.5 * [0.25, 0.7, 0.95, 1][Math.min(k, 3)] * lerp(1, 0.6, t ** 3) * lerp(1.4, 1, smoothstep(CHIN - 0.08, eyeball.y + 0.03, p.y));
      if (before && across.dot(before) > 0) across.lerp(before, 0.5).normalize();
      before = across;
      const fade = smoothstep(eyeball.y + 0.02, WAIST + 0.12, p.y), color = mix(mix(ROOTS, AUBURN, clamp(smoothstep(0, 0.09, p.distanceTo(lock.path[0])) + warm, 0, 1)), ROSE, clamp(fade * 0.95 + lock.tint * smoothstep(0.3, 1, t), 0, 1)).map((c) => c * lock.tone) as RGB;
      for (const s of [0, 1]) mesh.vertex(p.clone().addScaledVector(across, (s * 2 - 1) * w), [cell + 0.004 + (s === flip ? 0 : 0.242), lerp(from, 0.993, t)], color, hairSkin(p.y), lock.normals[k].clone().addScaledVector(across, (s * 2 - 1) * 0.45).normalize());
    });
    for (let k = 0; k < last; k++) mesh.faces.push([first + k * 2, first + k * 2 + 1, first + k * 2 + 3, first + k * 2 + 2]);
  }
  return mesh;
}

// ---- Textures -------------------------------------------------------------------------------------------------
async function dyedRobe(): Promise<sharp.Sharp> {
  const { data, info } = await sharp(DATA + 'textures/outfit_mindfront_kimono_dye.jpg').removeAlpha().toColourspace('srgb').resize(1024, 1024).raw().toBuffer({ resolveWithObject: true });
  const panel = [158, 20, 28], trim = [206, 158, 82];
  for (let i = 0; i < data.length; i += info.channels) {
    const l = data[i] / 255, t = 1 - smoothstep(0.96, 0.985, l);
    for (let c = 0; c < 3; c++) data[i + c] = clamp(lerp(trim[c], panel[c], t), 0, 255);
  }
  // Scattered blossoms woven into the panels, kept off the trim.
  const motif = await sharp(blossoms()).raw().ensureAlpha().toBuffer();
  for (let i = 0, m = 0; i < data.length; i += info.channels, m += 4) if (data[i + 1] < 60) for (let c = 0; c < 3; c++) data[i + c] = lerp(data[i + c], motif[m + c], motif[m + 3] / 255);
  return sharp(data, { raw: info });
}
const strands = async (): Promise<sharp.Sharp> => {
  let blades = '';
  for (let cell = 0; cell < 4; cell++) for (let k = 0; k < 26; k++) {
    const x = cell * 128 + between(20, 108), lean = between(-26, 26), top = between(20, 160), w = between(3, 8), end = clamp(x + lean + (cell * 128 + 64 - x) * 0.4, cell * 128 + 4, cell * 128 + 124);
    blades += `<path d="M${x - w} 512 Q${x} 260 ${end} ${top} Q${x + w * 0.6} 260 ${x + w} 512Z" fill="rgb(${sampled(3, () => Math.round(between(222, 255))).join()})"/>`;
  }
  const { data, info } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${blades}</svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  // Opaque colour under the cut-out stops dark fringes when mipmapped.
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 250) { data[i] = data[i + 1] = data[i + 2] = 238; data[i + 3] = Math.max(2, data[i + 3]); }
  return sharp(data, { raw: info });
};
const bloom = (x: number, y: number, r: number) => sampled(6, (i) => `<ellipse cx="${x}" cy="${y - r * 0.6}" rx="${r * 0.26}" ry="${r * 0.45}" transform="rotate(${i * 60} ${x} ${y})"/>`).join('') + `<circle cx="${x}" cy="${y}" r="${r * 0.14}"/>`;
const blossoms = () => {
  const at = sampled(90, (i) => bloom((i % 10) * 102 + (Math.floor(i / 10) % 2) * 51 + between(-14, 14), Math.floor(i / 10) * 114 + between(-14, 14), between(11, 21)));
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><g fill="#d49a48" opacity=".8">${at.filter((_, i) => i % 3 === 0).join('')}</g><g fill="#c8323a" opacity=".7">${at.filter((_, i) => i % 3).join('')}</g></svg>`);
};
const brocade = () => {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#ececec"/>
    <g fill="#fff" opacity=".8">${bloom(128, 120, 46)}${bloom(384, 210, 46)}</g>
    <g fill="#ffc45e">${bloom(64, 408, 34)}${bloom(320, 408, 34)}${bloom(192, 424, 20)}${bloom(448, 424, 20)}<rect y="462" width="512" height="8"/><rect y="480" width="512" height="32"/></g></svg>`);
};

const doc = createDocument();
const texture = async (name: string, image: sharp.Sharp) => doc.createTexture(name).setMimeType('image/webp').setImage(new Uint8Array(await image.webp({ quality: 88, alphaQuality: 95 }).toBuffer()));
const tex = (name: string, size = 1024) => loadTexture(doc, name, `${DATA}textures/${name}`, size);
const catalog = JSON.parse(readFileSync(DATA + 'catalog.json', 'utf8'));
const diffuse = (group: string, id: string) => catalog[group].find((x: { id: string }) => x.id === id).material.diffuse as string;
const cloth = (name: string, roughness: number) => doc.createMaterial(name).setRoughnessFactor(roughness).setMetallicFactor(0);
const cutout = (name: string, cutoff: number) => doc.createMaterial(name).setMetallicFactor(0).setDoubleSided(true).setAlphaMode('MASK').setAlphaCutoff(cutoff);

const gloss = doc.createExtension(KHRMaterialsSpecular).createSpecular().setSpecularFactor(0.35).setSpecularColorFactor([1, 0.62, 0.5]);
const cornea = doc.createExtension(KHRMaterialsClearcoat).createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(0.06);
const face = await buildFace(), hairSheet = await strandSheet();
const materials = {
  skin: cloth('skin', 0.5).setBaseColorTexture(await loadTexture(doc, 'skin_color', DATA + 'textures/skin_young_asian_female.jpg', 1024, (s) => s.linear(SKIN_TINT, [0, 0, 0]))),
  face: cloth('skin_face', 1).setBaseColorTexture(await texture('face_color', face.color)).setNormalTexture(await texture('face_normal', face.normal)).setNormalScale(0.55)
    .setMetallicRoughnessTexture(await texture('face_surface', face.surface)),
  robe: cloth('robe', 0.55).setDoubleSided(true).setNormalTexture(await tex('outfit_mindfront_kimono_normal.jpg')).setNormalScale(1.2).setBaseColorTexture(await texture('robe_color', await dyedRobe())),
  skirt: cloth('skirt', 0.5).setDoubleSided(true).setBaseColorTexture(await texture('brocade', sharp(brocade()))),
  fitted: cloth('fitted', 0.75),
  boots: cloth('boots', 0.42),
  veil: cloth('veil', 0.5).setDoubleSided(true).setAlphaMode('BLEND').setBaseColorFactor([0.62, 0.02, 0.035, 0.6]),
  fur: cutout('fur', 0.4).setEmissiveFactor([0.08, 0.06, 0.06]).setRoughnessFactor(0.9).setBaseColorTexture(await texture('fur_strands', await strands())),
  ear: cloth('ear', 0.9).setDoubleSided(true),
  strands: cutout('hair_strands', 0.35).setRoughnessFactor(0.55).setBaseColorTexture(await texture('hair_strands', hairSheet.color)).setNormalTexture(await texture('hair_strands_normal', hairSheet.normal)).setNormalScale(0.9).setExtension('KHR_materials_specular', gloss),
  hair: cloth('hair', 1),
  eyes: cloth('eyes', 0.6).setBaseColorTexture(await texture('eyes', await irises(`${DATA}textures/${diffuse('eyes', 'brown')}`))).setExtension('KHR_materials_clearcoat', cornea),
  lashes: cutout('lashes', 0.6).setRoughnessFactor(0.8).setBaseColorTexture(await tex(diffuse('eyelashes', 'eyelashes02'), 1024)).setBaseColorFactor([0.045, 0.014, 0.011, 1]),
  gold: doc.createMaterial('gold').setRoughnessFactor(0.3).setMetallicFactor(0.85),
  jewel: cloth('jewel', 0.35).setDoubleSided(true),
};

// ---- Assembly -------------------------------------------------------------------------------------------------
const shoes = proxy('shoes_shoes03');
// Only the part framed by the collar sits proud of the skin; the rest tucks under the robe.
const collar = (p: Vector3) => 0.022 + 0.07 * clamp((p.y - WAIST - 0.15) / (NECK - WAIST - 0.15), 0, 1);
const undershirt = fitted((p) => lerp(0.004 + 0.007 * smoothstep(NECK - 0.07, NECK - 0.02, p.y), -0.012, smoothstep(0, 0.03, Math.abs(p.x) - collar(p))), () => IVORY, (p, v) => p.y > WAIST - 0.08 && p.y < NECK + 0.006 && (!kimono.deleted.includes(v) || p.y > NECK - 0.05) && armShare(full.skin[v]) < 0.2);
const leggings = fitted(() => 0.004, () => WINE, (p, v) => p.y < WAIST + 0.04 && p.y > KNEE - 0.2 && armShare(full.skin[v]) < 0.02);
shoes.colors = shoes.positions.map(() => LEATHER);

const scalp = (v: number) => { const p = full.positions[v]; return p.y - eyeball.y > hairline(Math.atan2(p.x, p.z - style.centre.z)) + 0.012 && Math.abs(p.x) < 0.062; };
const neck = fine((f) => !isFace(f) && !f.every(scalp));
// Inside of the mouth, nostrils and eye sockets.

neck.colors = neck.positions.map((p): RGB => ((p.y > height(300) ? p.z > FACE_BACK + 0.01 && Math.abs(p.x) < 0.055 : p.z > 0.03 && p.y > height(450) && Math.abs(p.x) < 0.035) ? (p.y > height(300) ? [0.5, 0.4, 0.42] : [0.16, 0.03, 0.03]) : [1, 1, 1]));
const sash = buildOrnaments(), { ears, tufts } = buildEars();
assemble('fox', doc, [
  ['face', face.part, materials.face], ['neck', neck, materials.skin], ['hands', hands, materials.skin], ['hair_strands', buildStrands(), materials.strands], ['undershirt', undershirt, materials.fitted], ['leggings', leggings, materials.fitted], ['robe', robe, materials.robe],
  ['skirt', buildSkirt(HEM + 0.035, 0.013, 0.07, 24, RED), materials.skirt], ['underskirt', buildSkirt(HEM, 0.005, 0.062, 24, IVORY), materials.skirt],
  ['sash', sash, materials.fitted], ['boots', buildBoots(), materials.boots], ['shoes', shoes, materials.boots], ['veils', buildVeils(), materials.veil],
  ['hair_cap', cap, materials.hair], ['eyes', eyes, materials.eyes], ['lashes', lashes, materials.lashes],
  ['ears', ears, materials.ear], ['ear_tufts', tufts, materials.fur], ['ornaments', metal, materials.gold], ['jewels', jewel, materials.jewel],
  ...sampled(TAILS, (i) => [`tail_${i + 1}`, buildTail(i), materials.fur] as [string, Part, typeof materials.fur]),
], motion);
await doc.transform(resample({ tolerance: 3e-4 }), quantize({ pattern: /^(NORMAL|TEXCOORD|COLOR|WEIGHTS)/, quantizeTexcoord: 14 }));
await writeGLB(doc, 'fox.glb', false);
