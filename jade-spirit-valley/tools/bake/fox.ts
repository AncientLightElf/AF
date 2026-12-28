/** Builds the Nine-Tailed Fox Spirit: white and red silk with a black halter, crossed lapels, obi, wide sleeves, shorts, stockings and long side cloths, rigged ears, hair, veils and nine tails. */
import { readFileSync } from 'node:fs';
import { Euler, Quaternion, Vector3 } from 'three';
import sharp from 'sharp';
import { clamp, lerp, smoothstep } from '../../src/shared/noise.ts';
import { KHRMaterialsClearcoat, KHRMaterialsSpecular } from '@gltf-transform/extensions';
import { quantize, resample, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { createDocument, loadTexture, writeGLB } from './gltf.ts';
import { createHuman, DATA, FINGERS, type ExtraBone, type ExtraMotion, type Influence, type Part, type Sculpt } from './human.ts';
import { fitLikeness, type Fit, type Mark } from './likeness.ts';
import { groom, hairline } from './groom.ts';
import { LOUNGE_HIPS } from './moves.ts';
import { faceMaps, irises, refine, strandSheet, vertexNormals } from './portrait.ts';

type RGB = [number, number, number];
const EYE = 1;
/** `LITE=1` bakes the phone version: fewer strand cards and simpler meshes; the face keeps its full detail. */
const LITE = !!process.env.LITE;
const TAILS = 9, TAIL_BONES = 6, HAIR_BONES = 4, VEIL_BONES = 4, TAU = Math.PI * 2, X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
/** Seed the ear fur was approved with. */
const EARS = 2463864437;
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
  pair(0.017, 1.6332, 41.4, 272, 0.1275), pair(0.0225, 1.6385, 50, 251.6, 0.1285), pair(0.03, 1.6408, 76, 242, 0.1285), pair(0.0375, 1.6395, 95, 245.5, 0.121), pair(0.0425, 1.6365, 110, 257.5, 0.1105),
  pair(0.022, 1.632, 50, 273, 0.127), pair(0.031, 1.6318, 76, 274.5, 0.1245), pair(0.0385, 1.633, 98, 267, 0.117), pair(0.03, 1.6455, 76, 232, 0.1305), pair(0.03, 1.66, 76, 200, 0.132), pair(0.056, 1.654, 143, 217, 0.106),
  pair(0.0145, 1.597, 36, 355, 0.1335), pair(0.011, 1.5905, 25, 372, -0.0055), pair(0.008, 1.615, 17, 305, -0.0028),
  pair(0.0215, 1.5675, 54, 417, 0.1205), pair(0.007, 1.577, 11, 395.5, -0.008), pair(0.013, 1.5735, 30, 403.7, 0.1345), pair(0.013, 1.5678, 30, 418.6, 0.1285), pair(0.013, 1.5565, 30, 446.5, 0.1295),
  pair(0.019, 1.5655, 48, 418, 0.1225),
  pair(0.042, 1.6, 96, 343, -0.008), pair(0.03, 1.575, 69, 400, -0.0115),
  contour(1.597, 150, 350, 0.055), contour(1.584, 139, 380.6, 0.05), contour(1.576, 131, 400, 0.05), contour(1.5677, 121, 420, 0.055), contour(1.5593, 108, 440, 0.06), contour(1.551, 93, 460, 0.068), contour(1.5425, 73, 480, 0.078), contour(1.534, 46, 499, 0.09),
  { from: [0.0725, 1.67, 0.05], to: [0.079, 1.67, 0.05] }, { from: [0.065, 1.7, 0.05], to: [0.0715, 1.7, 0.05] },
  
  profile(1.744, 0.0397, 840, 7), profile(1.737, 0.0127, 900, 16), profile(1.724, -0.01, 950, 42), profile(1.7072, -0.0285, 1000, 100), profile(1.66, -0.0425, 1019, 190), profile(1.626, -0.036, 1000, 280), profile(1.5945, -0.019, 960, 350), profile(1.572, -0.006, 948, 400), profile(1.5494, -0.004, 952, 450), profile(1.518, -0.0115, 965, 520),
  profile(1.518, 0.077, 778, 520), profile(1.5, 0.072, 786, 560), profile(1.5, -0.016, 972, 560), { from: [0.042, 1.525, 0.035], to: [0.0465, 1.525, 0.03] }, { from: [0.043, 1.505, 0.02], to: [0.044, 1.505, 0.018] }, still(0.062, 1.62, -0.018),
  { from: [0.0725, 1.62, 0.06], to: [0.0725, 1.62, 0.042] }, { from: [0.0885, 1.635, 0.04], to: [0.092, 1.638, 0.012] }, { from: [0.084, 1.6425, 0.049], to: [0.084, 1.647, 0.024] }, { from: [0.077, 1.594, 0.055], to: [0.0745, 1.594, 0.034] },
];
let likeness!: Fit;
const eyeCentre = new Vector3();
const sculptLikeness: Sculpt = (landmark, surface) => {
  likeness = fitLikeness(MARKS, surface, { x: SHEET.centre, y: 257, height: SHEET.eyes, scale: SHEET.scale }, 1.475);
  const eye = landmark('eye.L'), centre = eyeCentre.set(across(76), height(256), 0.1105);
  return (p, vertex) => {
    // Eyeballs move and grow as a whole so the irises stay round.
    if (vertex >= 14598 && vertex < 14742) { const s = Math.sign(p.x); p.set(s * (centre.x + (Math.abs(p.x) - eye.x) * EYE), centre.y + (p.y - eye.y) * EYE, centre.z + (p.z - eye.z) * EYE); } else likeness.warp(p);
  };
};
/** Soft shoulders, a defined waist and fuller hips over the slim build; nothing above the neck moves. */
const HIP = 0.86, LEG = 1.14, FLOOR = HIP * (1 - LEG), HEEL = 0.03;
const arch = (z: number) => HEEL * smoothstep(0.02, 0.125, z);
const sculptFigure: Sculpt = (landmark) => {
  const waist = landmark('root').y + 0.12, neck = landmark('neck01').y;
  return (p) => {
    const ax = Math.abs(p.x), s = Math.sign(p.x), torso = smoothstep(0.24, 0.19, ax);
    const at = (y: number, spread: number) => Math.exp(-(((p.y - waist - y) / spread) ** 2)) * torso * smoothstep(neck, neck - 0.05, p.y);
    const nip = at(0, 0.082), hip = at(-0.17, 0.1), thigh = at(-0.33, 0.12);
    const shoulder = Math.max(smoothstep(0.19, 0.24, ax), smoothstep(0.05, 0.16, ax) * smoothstep(waist + 0.1, waist + 0.28, p.y)) * smoothstep(neck + 0.05, neck, p.y);
    p.x *= 1 - 0.24 * nip + 0.12 * hip + 0.1 * thigh;
    p.z *= 1 - 0.15 * nip + (p.z < 0 ? 0.1 : 0.02) * hip;
    p.x += s * 0.008 * shoulder;
    // Long legs: everything below the hips stretches.
    if (p.y < HIP) p.y = HIP - (HIP - p.y) * LEG;
    // Raised heels: the front of the foot points down.
    p.y -= arch(p.z) * smoothstep(FLOOR + 0.13, FLOOR + 0.05, p.y);
    // Fuller, rounder chest.
    p.z += 0.032 * Math.exp(-(((p.y - waist - 0.2) / 0.062) ** 2) - ((ax - 0.07) / 0.055) ** 2) * smoothstep(0.02, 0.07, p.z);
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
], extra, [sculptFigure, sculptLikeness], { stance: 0.42, rise: HEEL - FLOOR - 0.012, scale: 0.915, spread: 0.13, expressions: {
  smile: [['mouth-corner-puller', 0.62], ['eye-left-slit', 0.25], ['eye-right-slit', 0.25]].map(([name, weight]) => [`expression/units/asian/${name}`, weight as number]),
  laugh: [['mouth-corner-puller', 0.75], ['mouth-open', 0.12], ['eye-left-closure', 0.16], ['eye-right-closure', 0.16], ['eye-left-slit', 0.6], ['eye-right-slit', 0.6], ['eyebrows-left-up', 0.25], ['eyebrows-right-up', 0.25]].map(([name, weight]) => [`expression/units/asian/${name}`, weight as number]),
  blink: [['eye-left-closure', 1], ['eye-right-closure', 1]].map(([name, weight]) => [`expression/units/asian/${name}`, weight as number]),
} });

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
  const tufts = LITE ? 440 : 820;
  for (let k = 0; k < tufts; k++) {
    const u = 0.02 + 0.96 * Math.pow((k + rand()) / tufts, 0.85), a = rand() * TAU, f = frame(u), r = tailRadius(u);
    const n = f.n.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.b, Math.sin(a));
    const dir = f.t.clone().multiplyScalar(0.86).addScaledVector(n, between(0.3, 0.62) * (1 - 0.5 * u)).normalize(), length = between(0.8, 1.25) * (0.05 + r * 0.95);
    const tip = furColor(u + length * 0.7), tone = between(0.9, 1.04);
    tuft(mesh, f.p.addScaledVector(n, r * 0.52), dir, n, length, (0.02 + r * 0.32) * (LITE ? 1.25 : 1), f.t.clone().multiplyScalar(0.12).addScaledVector(n, -0.12),
      mix(furColor(u), SHADE, 0.42), [tip[0] * tone, tip[1] * tone, tip[2] * tone], (t) => weights(u + length * t * 0.75));
  }
  return mesh;
}

function buildEars(): { ears: Mesh; tufts: Mesh } {
  const ears = new Mesh(), tufts = new Mesh();
  for (const [s, side] of [['L', 1], ['R', -1]] as const) {
    const base = J(`ear.${s}`), skin = only(`ear.${s}`), height = 0.118;
    const place = (x: number, h: number, inner: number) => {
      const w = 0.043 * (1 - h ** 1.9) * (1 + 0.25 * Math.sin(h * Math.PI)), cup = (1 - x * x) * (1 - h * 0.85);
      const p = new Vector3(x * w, h * height, -0.034 * cup + 0.012 * inner + 0.012 * h);
      return p.applyAxisAngle(new Vector3(0, 1, 0), side * 0.32).applyAxisAngle(Z, -side * 0.24).add(base).add(new Vector3(0, 0.02, 0));
    };
    ears.grid(12, 12, (u, v) => ({ p: place(1 - u * 2, v * 0.995, 0), color: mix(mix([0.12, 0.07, 0.06], FUR, smoothstep(0, 0.3, v)), CORAL, smoothstep(0.15, 0.7, v)), skin }));
    ears.grid(12, 12, (u, v) => ({ p: place((u * 2 - 1) * 0.86, v * 0.93, 0.35), color: mix(FUR, mix(CORAL, [0.62, 0.09, 0.09], smoothstep(0.4, 1, v)), smoothstep(0.02, 0.35, v)), skin }));
    for (let k = 0; k < 700; k++) {
      const rim = k % 5 < 2, h = rim ? rand() * 0.96 : rand() * 0.34, x = rim ? (rand() < 0.5 ? -1 : 1) * between(0.9, 1) : between(-0.85, 0.85);
      const p = place(x, h, rim ? 0.2 : 0.5), up = place(x * 0.7, Math.min(1, h + 0.1), 0.4).sub(p).normalize();
      const out = place(x, h, 1).sub(place(x, h, 0)).normalize();
      tuft(tufts, p, up.addScaledVector(out, rim ? 0.15 : 0.5).normalize(), out, rim ? between(0.012, 0.022) : between(0.045, 0.08), rim ? 0.007 : 0.011, new Vector3(), mix(FUR, CORAL, rim ? smoothstep(0.05, 0.4, h) : 0), mix(FUR, mix(CORAL, [0.62, 0.09, 0.09], smoothstep(0.5, 1, h)), rim ? smoothstep(0, 0.35, h) : 0), () => skin);
    }
  }
  return { ears, tufts };
}

// ---- Clothing -------------------------------------------------------------------------------------------------
const WAIST = J('root').y + 0.1, KNEE = J('lowerleg01.L').y, HEM = KNEE + 0.1, NECK = J('neck01').y;
const RED: RGB = [0.42, 0.014, 0.02], WHITE: RGB = [0.86, 0.82, 0.82], IVORY: RGB = [0.7, 0.6, 0.53], PEARL: RGB = [0.82, 0.76, 0.74], NUDE: RGB = [0.74, 0.5, 0.42], CORAL: RGB = [0.8, 0.26, 0.24], GOLD: RGB = [0.95, 0.62, 0.24];
const armSlots = new Set(['L', 'R'].flatMap((s) => ['upperarm01', 'lowerarm01', 'wrist', ...FINGERS].map((b) => slot(`${b}.${s}`))));
const armShare = (w: Influence) => { let sum = 0, arm = 0; for (const [b, v] of w) { sum += v; if (armSlots.has(b)) arm += v; } return arm / (sum || 1); };

const full = body(new Set());
// The front of the torso becomes a plain, even surface for clothing to drape over: depth averaged by area, not by vertex.
{
  const area = full.positions.map(() => 0), front = (p: Vector3) => p.z > 0 && Math.abs(p.x) < 0.17 && p.y > WAIST + 0.02 && p.y < WAIST + 0.36;
  for (const f of full.faces) { const [a, b, c] = f.map((v) => full.positions[v]), size = b.clone().sub(a).cross(c.clone().sub(a)).length(); for (const v of f) area[v] += size; }
  const torso = full.positions.flatMap((p, v) => (front(p) && armShare(full.skin[v]) < 0.4 ? [v] : [])), was = torso.map((v) => full.positions[v].clone());
  torso.forEach((v, k) => {
    const p = was[k], amount = smoothstep(0.16, 0.13, Math.abs(p.x)) * smoothstep(WAIST + 0.03, WAIST + 0.09, p.y) * smoothstep(WAIST + 0.35, WAIST + 0.29, p.y);
    let sum = 0, total = 0;
    was.forEach((q, i) => { const w = area[torso[i]] * Math.exp(-((q.x - p.x) ** 2 + (q.y - p.y) ** 2) / (2 * 0.017 ** 2)); sum += q.z * w; total += w; });
    full.positions[v].z = lerp(p.z, sum / total, amount) + 0.036 * Math.exp(-(((p.y - WAIST - 0.195) / 0.062) ** 2) - ((Math.abs(p.x) - 0.072) / 0.05) ** 2) * amount;
  });
}
const smooth = full.positions.map(() => new Vector3());
for (const f of full.faces) {
  const n = new Vector3().crossVectors(full.positions[f[1]].clone().sub(full.positions[f[0]]), full.positions[f[2]].clone().sub(full.positions[f[0]]));
  for (const v of f) smooth[v].add(n);
}
smooth.forEach((n) => n.normalize());

const select = (test: (f: number[]) => boolean): Part => {
  const kept = full.faces.map((f, i) => (test(f) ? i : -1)).filter((i) => i >= 0);
  return { ...full, faces: kept.map((i) => full.faces[i]), uvFaces: kept.map((i) => full.uvFaces[i]) };
};
const isHead = (f: number[]) => f.some((v) => full.positions[v].y > NECK - 0.03 && armShare(full.skin[v]) < 0.02);

/** Widest radius of some points around the vertical axis at a given height and angle. */
function outline(points: Vector3[]) {
  return (y: number, angle: number) => {
    let r = 0;
    const dx = Math.sin(angle), dz = Math.cos(angle);
    for (const p of points) if (Math.abs(p.y - y) < 0.022) { const d = p.x * dx + p.z * dz; if (d > r) r = d; }
    return r;
  };
}

const trunk = outline(full.positions.filter((_, i) => armShare(full.skin[i]) < 0.05));
const waistline = (y: number, angle: number) => trunk(y, angle) + 0.007;
const sampled = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

/** Silhouette the train hangs from: never narrower than the hips above. */
const drapeRadius = (() => {
  const rows = 24, table: number[][] = [];
  for (let r = 0; r <= rows; r++) table.push(sampled(73, (c) => Math.max(trunk(lerp(WAIST, HEM - 0.05, r / rows), (c / 72) * TAU), r ? table[r - 1][c] - 0.001 : 0)));
  return (y: number, a: number) => { const r = clamp((WAIST - y) / (WAIST - HEM + 0.05), 0, 1) * rows, c = (((a / TAU) % 1) + 1) % 1 * 72, i = Math.min(rows - 1, Math.floor(r)), j = Math.floor(c); return lerp(lerp(table[i][j], table[i][j + 1], c - j), lerp(table[i + 1][j], table[i + 1][j + 1], c - j), r - i); };
})();

/** Two sashes hanging from the obi in front, red under white. */
function buildPanel(): Mesh {
  const mesh = new Mesh();
  for (const [middle, wide, long, lift, tint] of [[-0.03, 0.085, 0.43, 0.02, [0.36, 0.018, 0.026]], [0.022, 0.1, 0.5, 0.03, WHITE]] as [number, number, number, number, RGB][]) mesh.grid(10, 22, (u, v) => {
    const x = middle * (1 + 0.35 * v) + (u - 0.5) * wide * lerp(0.75, 1.1, v), y = WAIST + 0.01 - v * (long + 0.05 * (u - 0.5) * Math.sign(middle)), a = Math.atan2(x, 0.14), d = drapeRadius(y, a) + lift + 0.03 * v + 0.005 * Math.cos(u * 13 + middle * 90) * smoothstep(0.05, 0.5, v), down = smoothstep(0.02, 0.6, v) * 0.9;
    return { p: new Vector3(x, y, Math.cos(a) * d), uv: [u, 1 - v], color: tint, skin: new Map([[slot('root'), 1 - down], [slot('upperleg01.L'), down / 2], [slot('upperleg01.R'), down / 2]]) };
  });
  return mesh;
}

/** Tails of the wrap below the obi: open in front, long enough at the back to cover the seat. */
function buildPeplum(layer: number): Mesh {
  const mesh = new Mesh();
  for (const [s, side] of [['L', 1], ['R', -1]] as const) mesh.grid(56, 14, (u, v) => {
    const a = side * lerp(0.6 + layer * 0.06, Math.PI + 0.04, u), length = lerp(0.12, 0.38, smoothstep(0.05, 0.75, u)) - layer * 0.035 + 0.012 * Math.cos(u * 26), y = WAIST + 0.03 - v * length;
    const d = drapeRadius(y, a) + 0.003 + layer * 0.004 + (0.055 + layer * 0.02) * v * length / 0.3 + Math.cos(Math.abs(a) * 11) * 0.009 * v, sway = smoothstep(0.15, 1, v) * smoothstep(0, 0.4, u) * 0.5;
    return { p: new Vector3(Math.sin(a) * d, y, Math.cos(a) * d), uv: [u * 0.98, 1 - v], color: [1, 1, 1], skin: new Map([[slot('root'), 1 - sway], [slot(`upperleg01.${s}`), sway]]) };
  });
  return mesh;
}

/** Long cloths falling beside the legs to a point, a red layer (0) inside a white one (1), each with a hem band. */
function buildVeils(layer: number): Mesh {
  const mesh = new Mesh(), full = WAIST - FLOOR - 0.25 + layer * 0.03;
  for (const [s, side] of [['L', 1], ['R', -1]] as const) {
    const names = sampled(VEIL_BONES, (k) => `veil${k + 1}.${s}`), point = (u: number) => (layer ? 1 - Math.abs(u * 2 - 1.25) * 0.42 : 1 - Math.abs(u * 2 - 0.55) * 0.4);
    const at = (u: number, v: number, gap: number) => {
      const a = side * (1.62 + layer * 0.06 + (u - 0.5) * 1.15 * lerp(0.35, 1, smoothstep(0, 0.5, v))), y = WAIST - 0.02 - v * full * point(u);
      const d = drapeRadius(Math.max(y, WAIST - 0.3), a) + 0.026 + layer * (0.02 + 0.035 * v) + 0.06 * v + Math.cos(a * 15) * 0.018 * smoothstep(0.05, 0.5, v) + gap;
      return new Vector3(Math.sin(a) * d, y, Math.cos(a) * d - 0.02 * v + 0.012 * Math.sin(v * 9 + u * 3));
    };
    mesh.grid(30, 34, (u, v) => ({ p: at(u, v, 0), uv: [u, 1 - v * point(u)], color: [1, 1, 1], skin: chain(names, v, 'root') }));
    for (const gap of [0.0022, -0.0022]) jewel.grid(40, 2, (u, v) => { const t = lerp(0.966, 1, v); return { p: at(u, t, gap), color: RED, skin: chain(names, t, 'root') }; });
    const tip = layer ? 0.625 : 0.275;
    bell(at(tip, 0.99, 0), layer ? 1 : 1.2, chain(names, 1, 'root'), 0.012);
    metal.tube((t) => at(clamp(t, 0, 1), 0.966, 0.002), 0.0012, 40, GOLD, () => chain(names, 0.966, 'root'));
  }
  return mesh;
}

/** Wide sleeves worn off the shoulder over the black layer: a turned-down red band, a tied puff and a bell. */
function buildSleeves(): Mesh {
  const mesh = new Mesh();
  for (const s of ['L', 'R'] as const) {
    const { bend, total, ring, skin } = armFrame(s), from = bend * 0.34;
    mesh.grid(44, 34, (u, v) => {
      const a = u * TAU + 3.9, d = lerp(from, total + 0.045, v), tie = Math.exp(-(((d - bend * 0.52) / 0.028) ** 2)), bell = smoothstep(bend + 0.02, total + 0.03, d);
      const r = 0.062 - 0.008 * tie + 0.012 * smoothstep(bend * 0.6, bend, d) + 0.045 * bell ** 1.3 + (0.003 + 0.011 * bell) * Math.cos(a * 9) * smoothstep(0, 0.3, v);
      return { p: ring(d + 0.15 * bell ** 1.5 * (0.5 - 0.5 * Math.cos(a - 0.6)) ** 1.6, a, r), uv: [u * 0.98, 1 - v], color: [1, 1, 1], skin: skin(d) };
    });
    for (const [near, far, r0, r1, gap] of [[from - 0.035, from + 0.03, 0.083, 0.064, 0], [from + 0.03, from + 0.031, 0.064, 0.06, 0]] as const) jewel.grid(40, 6, (u, v) => { const a = u * TAU, d = lerp(near - 0.02 * Math.max(0, Math.cos(a - 0.9)) ** 3 * (1 - v), far, v); return { p: ring(d, a, lerp(r0, r1, v ** 0.7) + gap), color: RED, skin: skin(d) }; });
    metal.tube((t) => { const a = t * TAU; return ring(from - 0.035 - 0.02 * Math.max(0, Math.cos(a - 0.9)) ** 3, a, 0.083); }, 0.0018, 44, GOLD, () => skin(from));
  }
  return mesh;
}

/** Positions around an arm at a distance from the shoulder. */
function armFrame(s: 'L' | 'R') {
  const side = s === 'L' ? 1 : -1, [shoulder, elbow, wrist] = ['upperarm01', 'lowerarm01', 'wrist'].map((b) => J(`${b}.${s}`)), bend = shoulder.distanceTo(elbow), total = bend + elbow.distanceTo(wrist);
  const at = (d: number) => (d < bend ? shoulder.clone().lerp(elbow, d / bend) : elbow.clone().addScaledVector(wrist.clone().sub(elbow).normalize(), d - bend));
  const skin = (d: number): Influence => { const w = smoothstep(bend - 0.05, bend + 0.05, d); return new Map([[slot(`upperarm01.${s}`), 1 - w], [slot(`lowerarm01.${s}`), w]]); };
  const frame = (d: number) => { const t = at(d + 0.06).sub(at(d - 0.06)).normalize(), n = Z.clone().addScaledVector(t, -t.z).normalize(); return { c: at(d), n, b: new Vector3().crossVectors(t, n).multiplyScalar(side) }; };
  const ring = (d: number, a: number, r: number) => { const { c, n, b } = frame(d); return c.addScaledVector(n, Math.cos(a) * r).addScaledVector(b, Math.sin(a) * r); };
  return { side, bend, total, at, skin, frame, ring };
}
/** White blossom on a gilt one, the clasp used throughout the costume. */
function blossom(centre: Vector3, facing: Vector3, size: number, skin: Influence): void {
  flower(centre, facing, size * 1.14, skin, GILT, metal);
  flower(centre.clone().addScaledVector(facing.clone().normalize(), size * 0.07), facing, size, skin, [[0.75, 0.42, 0.3], [0.88, 0.8, 0.76]]);
}
/** Layered silk flower: pointed red petals with gilt edges around a white heart. */
function kanzashi(centre: Vector3, facing: Vector3, size: number, skin: Influence): void {
  const turn = new Quaternion().setFromUnitVectors(Z, facing.clone().normalize());
  for (const [count, reach, lift, shift] of [[9, 1, 0.02, 0], [8, 0.78, 0.2, 0.35]] as const) for (let i = 0; i < count; i++) {
    const spin = new Quaternion().setFromAxisAngle(Z, (i / count) * TAU + shift);
    const petal = (s: number, v: number, up: number) => new Vector3(s * 0.27 * Math.sin(Math.PI * Math.min(0.985, 0.08 + 0.9 * v ** 0.85)) ** 0.8, v * reach, lift + 0.12 * Math.sin(v * 2.6) + 0.13 * (1 - s * s) * Math.sin(Math.PI * v) + up).multiplyScalar(size).applyQuaternion(spin).applyQuaternion(turn).add(centre);
    jewel.grid(6, 8, (u, v) => ({ p: petal(u * 2 - 1, v, 0), color: mix([0.2, 0.004, 0.01], [0.55, 0.02, 0.03], v), skin }));
    metal.tube((t) => { const q = clamp(t, 0, 1) * 2 - 1; return petal(Math.sign(q), 1 - Math.abs(q) * 0.92, 0.01); }, size * 0.018, 12, GOLD, () => skin);
  }
  flower(centre.clone().addScaledVector(facing.clone().normalize(), size * 0.34), facing, size * 0.46, skin, [[0.75, 0.42, 0.3], [0.88, 0.8, 0.76]]);
}
/** Ribbon and blossom tied around each sleeve. */
function tieArms(): void {
  for (const s of ['L', 'R'] as const) {
    const { side, bend, at, skin, frame, ring } = armFrame(s), start = bend * 0.52;
    for (const [shift, r] of [[-0.012, 0.0014], [0.012, 0.0014]] as const) metal.tube((t) => ring(start + shift, t * TAU, 0.06), r, 30, GOLD, () => skin(start));
    jewel.grid(30, 2, (u, v) => ({ p: ring(start + lerp(-0.012, 0.012, v), u * TAU, 0.06), color: RED, skin: skin(start) }));
    const { n, b } = frame(start), out = n.clone().multiplyScalar(0.55).addScaledVector(b, 0.8);
    if (out.x * side < 0) out.addScaledVector(b, -1.6);
    out.normalize();
    const knot = at(start).addScaledVector(out, 0.066);
    bow(knot, out, 0.045, 0.07, skin(start));
    blossom(knot.clone().addScaledVector(out, 0.01), out, 0.026, skin(start));
    const along = at(start + 0.05).sub(at(start)).normalize();
    for (const k of [-1, 1]) {
      const lean = along.clone().addScaledVector(new Vector3().crossVectors(along, out), k * 0.35).normalize();
      metal.tube((t) => knot.clone().addScaledVector(lean, t * 0.05), 0.0011, 1, GOLD, () => skin(start));
      jewel.ball(knot.clone().addScaledVector(lean, 0.052), 0.0048, gem, skin(start)).lathe(knot.clone().addScaledVector(lean, 0.056), lean, [[0.003, 0], [0.005, 0.01], [0.0065, 0.05], [0.0005, 0.051]], gem, skin(start));
    }
  }
}

/** Relaxes a garment so it bridges the body underneath instead of copying it. */
function relax(part: Part, passes: number): Part {
  const n = part.positions.length, sets = part.positions.map(() => new Set<number>());
  for (const f of part.faces) f.forEach((v, k) => { const w = f[(k + 1) % f.length]; sets[v].add(w); sets[w].add(v); });
  const start = new Uint32Array(n + 1);
  sets.forEach((q, v) => { start[v + 1] = start[v] + q.size; });
  const near = Uint32Array.from(sets.flatMap((q) => [...q]));
  let from = Float64Array.from(part.positions.flatMap((p) => [p.x, p.y, p.z])), to = from.slice();
  for (let k = 0; k < passes; k++) {
    for (let v = 0; v < n; v++) {
      const a = start[v], b = start[v + 1];
      if (b - a < 3) continue;
      for (let c = 0; c < 3; c++) { let sum = 0; for (let q = a; q < b; q++) sum += from[near[q] * 3 + c]; to[v * 3 + c] = (sum / (b - a)) * 0.65 + from[v * 3 + c] * 0.35; }
    }
    [from, to] = [to, from];
  }
  return { ...part, positions: part.positions.map((_, v) => new Vector3().fromArray(from, v * 3)) };
}
/** Cuts a part where `field` turns negative, leaving a clean edge; returns that edge as ordered loops of vertices. */
function clip(part: Part, field: (p: Vector3, skin: Influence) => number): { part: Part; loops: number[][] } {
  const positions = [...part.positions], skin = [...part.skin], value = positions.map((p, v) => field(p, skin[v])), cuts = new Map<string, number>(), next = new Map<number, number>(), faces: number[][] = [];
  const cutAt = (a: number, b: number) => {
    const key = a < b ? `${a}/${b}` : `${b}/${a}`;
    if (!cuts.has(key)) {
      const t = value[a] / (value[a] - value[b]), w: Influence = new Map();
      skin[a].forEach((x, k) => w.set(k, x * (1 - t))); skin[b].forEach((x, k) => w.set(k, (w.get(k) ?? 0) + x * t));
      skin.push(w); cuts.set(key, positions.push(positions[a].clone().lerp(positions[b], t)) - 1);
    }
    return cuts.get(key)!;
  };
  for (const quad of part.faces) for (let k = 2; k < quad.length; k++) {
    const f = [quad[0], quad[k - 1], quad[k]], out: number[] = [];
    let from = -1, to = -1;
    f.forEach((a, i) => { const b = f[(i + 1) % 3]; if (value[a] >= 0) out.push(a); if (value[a] >= 0 !== value[b] >= 0) { const c = cutAt(a, b); out.push(c); if (value[a] >= 0) from = c; else to = c; } });
    if (out.length > 2) faces.push(out);
    if (from >= 0) next.set(from, to);
  }
  const loops: number[][] = [], seen = new Set<number>(), inner = new Set(next.values());
  for (const start of [...[...next.keys()].filter((v) => !inner.has(v)), ...next.keys()]) {
    const loop: number[] = [];
    for (let v: number | undefined = start; v !== undefined && !seen.has(v); v = next.get(v)) { seen.add(v); loop.push(v); }
    if (loop.length > 8) { if (next.get(loop[loop.length - 1]) === loop[0]) loop.push(loop[0]); loops.push(loop); }
  }
  return { part: { ...part, positions, skin, faces }, loops };
}
const wristAt = (p: Vector3) => { const s = p.x > 0 ? 'L' : 'R', w = J(`wrist.${s}`), d = J(`lowerarm01.${s}`).clone().sub(w).normalize(); return p.clone().sub(w).dot(d); };
/** Skin-tight in cut but thick in cloth: the body bridged and smoothed, then pushed out. */
function garment(keep: (p: Vector3, v: number) => boolean, still: (p: Vector3, skin: Influence) => number, field: (p: Vector3, skin: Influence) => number, thick: (p: Vector3, skin: Influence) => number, tint: RGB = [1, 1, 1], detail = 2) {
  let base = select((f) => f.every((v) => keep(full.positions[v], v)));
  for (let k = 0; k < detail; k++) base = refine(base);
  const light = relax(base, 2 * 4 ** (detail - 1)).positions, heavy = relax(base, 80 * 4 ** (detail - 1)).positions;
  const cut = clip({ ...base, positions: light.map((p, v) => p.clone().lerp(heavy[v], 1 - still(base.positions[v], base.skin[v]))) }, field), n = vertexNormals(cut.part);
  const positions = cut.part.positions.map((p, v) => p.clone().addScaledVector(n[v], thick(p, cut.part.skin[v])));
  return { ...cut.part, loops: cut.loops, positions, uvFaces: cut.part.faces, uvs: positions.flatMap((p, v) => [p.x * 3.2 + (n[v].z < 0 ? 0.5 : 0), (p.y - Math.sign(n[v].z) * p.z) * 3.2]), colors: positions.map(() => tint) };
}
/** Half width of the halter: narrow at the collar, reaching the armpits at the top of the wrap. */
const ARMPIT = WAIST + 0.243;
const halterWidth = (y: number) => (y > ARMPIT ? lerp(0.134, 0.046, clamp((y - ARMPIT) / (NECK - 0.026 - ARMPIT), 0, 1) ** 1.25) : 0.134 + 1.4 * (ARMPIT - y));
const bodice = garment(
  (p, v) => p.y > WAIST - 0.07 && p.y < NECK + 0.05 && armShare(full.skin[v]) < 0.9,
  (p, w) => Math.max(smoothstep(0.1, 0.4, armShare(w)), smoothstep(WAIST + 0.12, WAIST + 0.06, p.y), smoothstep(NECK - 0.09, NECK - 0.04, p.y), smoothstep(-0.045, -0.01, Math.abs(p.x) - halterWidth(p.y))),
  (p, w) => Math.min(NECK + 0.018 - 0.014 * (p.z / Math.hypot(p.x, p.z)) - p.y, p.y - WAIST + 0.012, halterWidth(p.y) - Math.abs(p.x), (0.45 - armShare(w)) * 0.1),
  (p) => lerp(0.011, 0.005, smoothstep(-0.02, 0, Math.abs(p.x) - halterWidth(p.y))), PEARL,
);
// Knife pleats fan out from the blossom at the collar, so the plain cloth reads as a tailored top.
{
  const n = vertexNormals(bodice);
  bodice.positions.forEach((p, v) => {
    const fan = Math.atan2(p.x, NECK + 0.06 - p.y) * 34, fold = (fan / TAU + 100) % 1, crease = smoothstep(0.22, 0, fold) + smoothstep(0.9, 1, fold);
    const amount = smoothstep(0.1, 0.5, n[v].z) * smoothstep(NECK - 0.03, NECK - 0.07, p.y) * smoothstep(-0.004, -0.02, Math.abs(p.x) - halterWidth(p.y)), hem = smoothstep(WAIST + 0.2, WAIST + 0.12, p.y);
    p.addScaledVector(n[v], amount * (0.0016 * fold - 0.0012 * crease));
    const k = (1 - 0.2 * amount * crease) * (1 - 0.14 * hem);
    bodice.colors[v] = [PEARL[0] * k, PEARL[1] * k * k, PEARL[2] * k * k];
  });
}
/** Pearl inner cuffs. */
const cuffs = garment((p, v) => armShare(full.skin[v]) > 0.9 && wristAt(p) < 0.13, () => 1, (p) => Math.min(wristAt(p) + 0.004, 0.075 - wristAt(p)), () => 0.004, PEARL, 1);
/** Thigh-length shorts under the wrap, and opaque skin-toned stockings from there to the toes. */
const SHORTS = KNEE + 0.27, SOLE = FLOOR + 0.12;
const legs = (p: Vector3, v: number) => p.y < WAIST + 0.06 && armShare(full.skin[v]) < 0.02;
const trousers = garment(
  legs,
  (p) => 1 - 0.8 * smoothstep(0.075, 0.03, Math.abs(p.x)) * smoothstep(-0.02, 0.05, p.z) * smoothstep(KNEE + 0.2, KNEE + 0.3, p.y),
  (p) => p.y - SHORTS, () => 0.0075, PEARL, 1,
);
const stockings = garment(legs, () => 1, (p) => SHORTS + 0.03 - p.y, (p) => lerp(0.0008, 0.003, smoothstep(SOLE - 0.05, SOLE + 0.05, p.y)), NUDE, 1);
const handSlots = ['L', 'R'].flatMap((s) => ['wrist', ...FINGERS].map((b) => slot(`${b}.${s}`)));
const isHand = (f: number[]) => f.some((v) => handSlots.some((b) => (full.skin[v].get(b) ?? 0) > 0.05));
/** Coloured band laid over a garment where `field` is positive. */
function trimmed(part: Part, field: (p: Vector3) => number, tint = RED, gap = 0.0016): Part & { loops: number[][] } {
  const cut = clip(part, field), n = vertexNormals(cut.part), positions = cut.part.positions.map((p, v) => p.clone().addScaledVector(n[v], gap));
  return { ...cut.part, loops: cut.loops, positions, uvFaces: cut.part.faces, uvs: positions.flatMap(() => [0, 0]), colors: positions.map(() => tint) };
}
/** Upper edge of the white wrap: a soft double curve in front, level at the back. */
const wrapTop = (p: Vector3) => WAIST + (p.z > 0 ? 0.232 + 0.024 * Math.exp(-(((Math.abs(p.x) - 0.075) / 0.04) ** 2)) : 0.225);
const torsoOnly = (p: Vector3) => 0.152 - 0.1 * Math.max(0, p.y - WAIST - 0.2) - Math.abs(p.x);
const trims = [
  // White wrap over the black layer, with a red band around the back.
  trimmed(trousers, (p) => SHORTS + 0.009 - p.y),
  trimmed(bodice, (p) => Math.min(wrapTop(p) - p.y, p.y - WAIST - 0.05, torsoOnly(p)), [0.84, 0.8, 0.82], 0.004),
  trimmed(bodice, (p) => Math.min(0.018 - Math.abs(p.y - wrapTop(p) + 0.012), -p.z + 0.02, torsoOnly(p)), RED, 0.0056),
  // Red lapels crossing left over right, running out under the arms.
  ...[-1, 1].map((side) => trimmed(bodice, (p) => { const t = p.x * side + 0.045; return Math.min(0.021 - 0.8 * Math.abs(p.y - WAIST - 0.075 - 0.135 * Math.max(0, t / 0.19) ** 1.3), t + 0.02, torsoOnly(p), p.z + 0.03); }, RED, side < 0 ? 0.0062 : 0.0086)),
];
const bodiceFront = [...new Set(bodice.faces.flat())].map((v) => bodice.positions[v]).filter((p) => p.z > 0 && Math.abs(p.x) < 0.16);
/** Point on the front of the bodice. */
const onBodice = (x: number, y: number, gap: number) => {
  let z = 0, sum = 0;
  for (const p of bodiceFront) { const w = Math.exp(-((p.x - x) ** 2 + (p.y - y) ** 2) / 0.00005); if (w > 1e-5) { z += p.z * w; sum += w; } }
  return new Vector3(x, y, (sum ? z / sum : 0.1) + gap);
};

const metal = new Mesh(), jewel = new Mesh();
const gem: RGB = [0.5, 0.01, 0.02], pearl: RGB = [0.85, 0.75, 0.68];
const DOWN = new Vector3(0, -1, 0);

function tassel(top: Vector3, scale: number, skin: Influence, gilt = false) {
  const at = (d: number) => top.clone().addScaledVector(DOWN, d * scale);
  metal.tube((t) => at(t * 0.05), 0.0014 * scale, 1, GOLD, () => skin);
  jewel.ball(at(0.022), 0.006 * scale, gem, skin).ball(at(0.038), 0.005 * scale, pearl, skin);
  metal.ball(at(0.054), 0.0075 * scale, GOLD, skin, 1.2);
  (gilt ? metal : jewel).lathe(at(0.056), DOWN, [[0.005, 0], [0.008, 0.012], [0.0095, 0.05], [0.012, 0.085], [0.001, 0.086]].map(([r, h]) => [r * scale * (gilt ? 0.6 : 1), h * scale] as [number, number]), gilt ? GOLD : gem, skin);
}

function flower(centre: Vector3, facing: Vector3, size: number, skin: Influence, [heart, petal]: [RGB, RGB] = [[0.22, 0.004, 0.012], [0.6, 0.02, 0.035]], into = jewel) {
  const turn = new Quaternion().setFromUnitVectors(Z, facing.clone().normalize());
  for (let i = 0; i < 5; i++) {
    const spin = new Quaternion().setFromAxisAngle(Z, (i / 5) * TAU + 0.3);
    // Broad, cupped petals with a notched tip, each laid over the next.
    into.grid(10, 8, (u, v) => {
      const s = u * 2 - 1, x = s * 0.58 * Math.sin(Math.PI * (0.06 + 0.8 * v ** 0.8)) ** 0.75;
      return { p: new Vector3(x, v * (1 - 0.16 * s ** 4 - 0.07 * Math.exp(-((s / 0.2) ** 2))), 0.1 + 0.22 * v * v + 0.25 * x * x + 0.1 * x + 0.03 * Math.sin(s * 9) * v).multiplyScalar(size).applyQuaternion(spin).applyQuaternion(turn).add(centre), color: mix(heart, petal, v), skin };
    });
  }
  metal.ball(centre.clone().addScaledVector(facing.clone().normalize(), size * 0.14), size * 0.12, GOLD, skin);
  if (into === jewel) for (let i = 0; i < 12; i++) {
    const a = i * 2.4, r = 0.2 + 0.13 * (i % 3), tip = new Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.42 - r * 0.3).multiplyScalar(size).applyQuaternion(turn).add(centre), root = centre.clone().addScaledVector(facing.clone().normalize(), size * 0.1);
    metal.tube((t) => root.clone().lerp(tip, t), size * 0.012, 2, GOLD, () => skin);
    metal.ball(tip, size * 0.035, GOLD, skin);
  }
}

const GILT: [RGB, RGB] = [GOLD, GOLD];
/** Flat silk band along a path; `across` gives its width direction. */
function ribbon(path: (t: number) => Vector3, across: Vector3 | ((t: number) => Vector3), width: (t: number) => number, skin: Influence, tint = RED, rows = 14) {
  jewel.grid(8, rows, (u, v) => ({ p: path(v).addScaledVector(typeof across === 'function' ? across(v) : across, (u - 0.5) * width(v)), color: mix(tint, GOLD, Math.abs(u - 0.5) > 0.45 ? 0.6 : 0), skin }));
}
/** Two loops and two tails tied in front of `facing`. */
function bow(centre: Vector3, facing: Vector3, size: number, drop: number, skin: Influence, tint = RED) {
  const n = facing.clone().normalize(), side = new Vector3(0, 1, 0).cross(n).normalize(), up = new Vector3().crossVectors(n, side);
  const at = (x: number, y: number, z: number) => centre.clone().addScaledVector(side, x).addScaledVector(up, y).addScaledVector(n, z);
  for (const s of [-1, 1]) {
    ribbon((t) => at(s * size * Math.sin(Math.PI * t) ** 0.8, size * (0.28 * Math.sin(Math.PI * t) - 0.1 * t), size * 0.28 * Math.sin(TAU * t)), up, (t) => size * lerp(0.16, 0.62, Math.sin(Math.PI * t) ** 1.3), skin, tint);
    if (drop) ribbon((t) => at(s * size * (0.1 + 0.55 * Math.sin(t * 1.9)), -drop * t, size * (0.1 + 0.12 * Math.sin(t * 7 + s))), side, (t) => size * lerp(0.14, 0.4, smoothstep(0, 0.4, t)), skin, tint);
  }
}
/** Little gilt bell on a cord, with a tassel below; returns nothing hangs lower than about 0.13 * scale. */
function bell(top: Vector3, scale: number, skin: Influence, cordLength = 0.03) {
  metal.tube((t) => top.clone().addScaledVector(DOWN, t * cordLength), 0.0011, 1, GOLD, () => skin);
  const base = top.clone().addScaledVector(DOWN, cordLength);
  metal.lathe(base, DOWN, [[0.001, -0.002], [0.007, 0.001], [0.0105, 0.008], [0.0125, 0.02], [0.016, 0.03], [0.0165, 0.033], [0.013, 0.031]].map(([r, h]) => [r * scale, h * scale] as [number, number]), GOLD, skin, 18);
  tassel(base.clone().addScaledVector(DOWN, 0.028 * scale), 0.85 * scale, skin);
}

function buildOrnaments() {
  const root = only('root'), head = only('head'), bands = [0, 0.03, 0.06, 0.09, 0.12].map((h) => sampled(73, (i) => waistline(WAIST + h, (i / 72) * TAU) + 0.004));
  const ringAt = (t: number, h: number) => { const row = clamp(h / 0.03, 0, 3.999), r = Math.floor(row); let sum = 0; for (let k = -3; k <= 3; k++) { const c = (Math.round(t * 72) + k + 144) % 72; sum += lerp(bands[r][c], bands[r + 1][c], row - r); } return sum / 7; };
  const loop = (y: number, gap: number) => (t: number) => { const f = ((t % 1) + 1) % 1, i = f * 72, a = lerp(ringAt(Math.floor(i) / 72, y - WAIST), ringAt(Math.ceil(i) / 72, y - WAIST), i % 1) + gap; return new Vector3(Math.sin(f * TAU) * a, y, Math.cos(f * TAU) * a); };
  const waistSkin: Influence = new Map([[slot('root'), 0.6], [slot('spine05'), 0.4]]);
  const sash = new Mesh().grid(72, 10, (u, v) => ({ p: loop(WAIST - 0.012 + v * 0.127, 0.01 + 0.004 * Math.sin(v * Math.PI) - 0.008 * smoothstep(0.6, 1, v))(u), uv: [u * 6, 0.5], color: IVORY, skin: waistSkin }));
  for (const [y, gap] of [[0.115, 0.0028], [-0.012, 0.0118]] as const) metal.tube(loop(WAIST + y, gap), 0.0024, 72, GOLD, () => waistSkin);

  for (const y of [0.044, 0.057]) jewel.tube(loop(WAIST + y, 0.017), 0.0055, 72, RED, () => waistSkin);

  const front = loop(WAIST + 0.05, 0.03)(0);
  for (const [size, long] of [[0.12, 0], [0.095, 0.24]]) bow(front.clone().add(new Vector3(0, 0, size > 0.1 ? -0.006 : 0.004)), Z, size, long, waistSkin, size > 0.1 ? IVORY : RED);
  blossom(front.clone().add(new Vector3(0, 0, 0.022)), Z, 0.04, waistSkin);
  bell(front.clone().add(new Vector3(0, -0.03, 0.02)), 1.15, root);
  for (const side of [-1, 1]) bell(front.clone().add(new Vector3(side * 0.03 + 0.012, -0.05, 0.03)), side > 0 ? 1.2 : 0.8, root, side > 0 ? 0.42 : 0.12);
  // Bow at the back of the obi.
  const rear = loop(WAIST + 0.05, 0.028)(0.5);
  bow(rear, new Vector3(0, 0, -1), 0.12, 0.3, waistSkin);
  blossom(rear.clone().add(new Vector3(0, 0, -0.03)), new Vector3(0, 0, -1), 0.03, waistSkin);
  bell(rear.clone().add(new Vector3(0, -0.03, -0.03)), 1.1, root, 0.03);
  const throat = outline(full.positions.filter((p, i) => armShare(full.skin[i]) < 0.02 && p.y > NECK - 0.05));
  const collarSkin: Influence = new Map([[slot('neck01'), 0.6], [slot('spine01'), 0.4]]);
  const collarAt = (a: number, v: number) => { const y = NECK + 0.002 + v * 0.028 - 0.016 * Math.cos(a) + 0.012 * Math.sin(a) ** 2 * (1 - v) - 0.01 * v * Math.max(0, Math.cos(a)) ** 8, d = Math.min(throat(y, a), throat(NECK + 0.03, a) + 0.004 + 0.009 * (1 - v) ** 2) + lerp(0.016, 0.0065, v); return new Vector3(Math.sin(a) * d, y, Math.cos(a) * d); };
  jewel.grid(48, 6, (u, v) => ({ p: collarAt(u * TAU, v), color: PEARL, skin: collarSkin }));
  for (const v of [0, 1]) jewel.tube((t) => collarAt(t * TAU, v), 0.0022, 48, RED, () => collarSkin);

  // Gold piping along the edges of the bodice.
  const chestSkin: Influence = new Map([[slot('spine01'), 0.6], [slot('spine03'), 0.4]]), hook: [number, number] = [0, NECK - 0.03];
  for (const part of [bodice, ...trims]) for (const loop of part.loops) {
    if ((part !== bodice && part.positions[loop[0]].y > NECK - 0.02) || (part === bodice && loop.every((v) => part.positions[v].y < WAIST + 0.05))) continue;
    const closed = loop[0] === loop[loop.length - 1], n = loop.length - 1;
    let edge = loop.map((v) => part.positions[v].clone());
    for (let pass = 0; pass < 5; pass++) edge = edge.map((p, i) => { if (!closed && (!i || i === n)) return p; return (i ? edge[i - 1] : edge[n - 1]).clone().add(p).add(i < n ? edge[i + 1] : edge[1]).divideScalar(3); });
    const halter = part === bodice;
    // The neck edge stays hidden under the collar.
    if (halter) for (const p of edge) { const tuck = lerp(1, 0.86, smoothstep(NECK - 0.022, NECK - 0.012, p.y)); p.x *= tuck; p.z *= tuck; }
    (halter ? jewel : metal).tube((t) => { const q = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(q)); return edge[i].clone().lerp(edge[i + 1], q - i); }, halter ? 0.0028 : 0.0016, Math.min(110, edge.length), halter ? RED : GOLD, (t) => part.skin[loop[Math.round(clamp(t, 0, 1) * n)]]);
  }
  blossom(onBodice(...hook, 0.007), new Vector3(0, 0.15, 1), 0.026, chestSkin);

  const eyeY = landmark('eye.L').y;
  // Clusters under the fox ears: a red and a white blossom, gilt leaves, a knotted cord, bells and tassels.
  for (const side of [-1, 1]) {
    const at = (y: number, z: number, out: number) => { const d = new Vector3(side * 0.1, eyeY + y - style.centre.y, z - style.centre.z).normalize(); return style.onHead(d, out - 0.017 + 0.026 * smoothstep(0.022, -0.006, z)); };
    const facing = new Vector3(side, 0.15, 0.3), heart = at(0.082, 0.02, 0.028);
    kanzashi(heart, facing, 0.06, head);
    blossom(at(0.034, 0.038, 0.026), new Vector3(side, -0.1, 0.5), 0.019, head);
    for (const [y, z, size, drop] of [[0.044, 0.036, 0.85, 0.025], [0.038, 0.016, 1, 0.055], [0.044, -0.004, 0.85, 0.035]]) bell(at(y, z, 0.036), size, head, drop);
    // Fine drop earrings.
    const lobe = full.positions.filter((p, i) => p.x * side > 0 && armShare(full.skin[i]) < 0.02 && p.y > eyeY - 0.05 && p.y < eyeY - 0.034).reduce((a, b) => (Math.abs(b.x) > Math.abs(a.x) ? b : a)).clone().add(new Vector3(side * 0.004, 0, 0));
    metal.tube((t) => lobe.clone().add(new Vector3(0, -0.05 * t, 0)), 0.0007, 4, GOLD, () => head);
    for (const [y, r] of [[-0.012, 0.0028], [-0.03, 0.0022], [-0.05, 0.0034]]) metal.ball(lobe.clone().add(new Vector3(0, y, 0)), r, GOLD, head);
  }
  // Ribbon and bell under the bun.
  const clasp = style.onHead(new Vector3(0, 0.02, -1).normalize(), 0.024);
  bow(clasp, new Vector3(0, 0, -1), 0.074, 0.13, head);
  blossom(clasp.clone().add(new Vector3(0, 0, -0.016)), new Vector3(0, 0, -1), 0.026, head);
  bell(clasp.clone().add(new Vector3(0, -0.012, -0.018)), 1, head, 0.012);
  jewel.tube((t) => clasp.clone().add(new Vector3(0, -0.1 - 0.16 * t, -0.02 - 0.05 * t)), 0.0022, 10, RED, () => only('hair1'));
  bell(clasp.clone().add(new Vector3(0, -0.25, -0.068)), 0.9, only('hair1'), 0.012);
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
    case 'slash1': case 'slash2': return { sweep: 0.3 * pulse, droop: 0.08, sway: 0.14, ripple: 0.12, trail: 0.3 * pulse, ear: 0.25 };
    case 'slash3': return { sweep: 0.55 * pulse, droop: 0.1, sway: 0.16, ripple: 0.14, trail: 0.45 * pulse, ear: 0.25 };
    case 'dance': return { sweep: 0.12 + 0.35 * smoothstep(0.38, 0.45, t) * smoothstep(0.68, 0.58, t), droop: 0, sway: 0.13, ripple: 0.1, trail: 0.05 + 0.3 * smoothstep(0.38, 0.45, t) * smoothstep(0.68, 0.58, t), ear: 0.05 };
    case 'laugh': case 'shy': return { sweep: 0, droop: 0, sway: 0.11, ripple: 0.09, trail: 0.02, ear: 0.35 * pulse };
    case 'lounge': return { sweep: 0.1, droop: -0.35, sway: 0.09, ripple: 0.07, trail: 0, ear: 0.03 };
    case 'cast': return { sweep: -0.28 * pulse, droop: -0.12 * pulse, sway: 0.08, ripple: 0.05 + 0.12 * pulse, trail: 0.25 * pulse, ear: 0.2 * pulse };
    default: return { sweep: 0, droop: 0, sway: 0.075, ripple: 0.07, trail: 0.02, ear: 0.03 };
  }
}
const SEATED = new Quaternion().setFromEuler(LOUNGE_HIPS).invert().multiply(new Quaternion().setFromEuler(new Euler(0.15, 0.35, 0.1)));
/** Seated, the skirt panels follow the legs: the near one lies over the thighs, the far one along the ground. */
const drapes = Object.fromEntries(([['R', [[0.42, 0.38, 0.82], [0.94, 0.16, 0.26], [0.95, -0.22, 0.2], [0.93, -0.34, 0.12]]], ['L', [[0.92, 0.12, 0.38], [0.96, -0.12, 0.26], [0.95, -0.3, 0.1]]]] as [string, number[][]][]).map(([s, path]) => {
  let before = new Quaternion().setFromEuler(LOUNGE_HIPS);
  return [s, sampled(VEIL_BONES, (k) => { const world = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), new Vector3(...path[Math.min(k, path.length - 1)]).normalize()), local = before.clone().invert().multiply(world); before = world; return local; })];
})) as Record<string, Quaternion[]>;
const motion: ExtraMotion = (clip, t) => {
  const out = new Map<string, Quaternion>(), f = flow(clip, t), w = t * TAU;
  for (let i = 0; i < TAILS; i++) {
    const a = fan(i), radial = new Vector3(Math.sin(a), Math.cos(a), 0), axis = new Vector3().crossVectors(radial, Z).negate(), phase = i * 2.4;
    for (let k = 0; k < TAIL_BONES; k++) {
      const wave = Math.sin(w - k * 0.75 + phase), q = new Quaternion().setFromAxisAngle(Z, f.sway * (0.35 + k * 0.17) * wave - (k ? 0 : Math.sin(a) * f.droop));
      q.multiply(new Quaternion().setFromAxisAngle(axis, f.ripple * (0.3 + k * 0.16) * Math.sin(w - k * 0.6 + phase * 1.7) + (k < 2 ? f.sweep * 0.5 : 0)));
      // Seated, the tails still rise from an upright base.
      out.set(`tail${i + 1}_${k + 1}`, clip === 'lounge' && !k ? SEATED.clone().multiply(q) : q);
    }
  }
  for (let k = 0; k < HAIR_BONES; k++) {
    out.set(`hair${k + 1}`, new Quaternion().setFromAxisAngle(X, f.trail * (k ? 0.5 : 0.25) + 0.03 * Math.sin(w - k * 0.8)).multiply(new Quaternion().setFromAxisAngle(Z, 0.02 * Math.sin(w - k * 0.7 + 1))));
  }
  for (const [s, side] of [['L', 1], ['R', -1]] as const) {
    for (let k = 0; k < VEIL_BONES; k++) {
      if (clip === 'lounge') { out.set(`veil${k + 1}.${s}`, drapes[s][k].clone()); continue; }
      out.set(`veil${k + 1}.${s}`, new Quaternion().setFromAxisAngle(X, f.trail * 0.65 + 0.05 * Math.sin(w - k + side)).multiply(new Quaternion().setFromAxisAngle(Z, side * 0.04 * Math.sin(w - k * 0.9))));
    }
    const twitch = clip === 'idle' ? 0.22 * Math.exp(-(((t - (side > 0 ? 0.3 : 0.72)) / 0.025) ** 2)) : 0;
    out.set(`ear.${s}`, new Quaternion().setFromAxisAngle(X, -f.ear - twitch).multiply(new Quaternion().setFromAxisAngle(Z, -side * twitch)));
  }
  return out;
};

// ---- Head -----------------------------------------------------------------------------------------------------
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
const ROOTS: RGB = [0.03, 0.0195, 0.0205], AUBURN: RGB = [0.066, 0.045, 0.047], ROSE: RGB = [0.105, 0.072, 0.074];
const arms = refine(select((f) => isHand(f) || (!isHead(f) && f.every((v) => full.positions[v].y > WAIST + 0.12) && f.some((v) => { const p = full.positions[v]; return armShare(full.skin[v]) > 0.3 || Math.abs(p.x) > halterWidth(p.y) - 0.012; }))));

const hairBones = sampled(HAIR_BONES, (k) => `hair${k + 1}`), hairTop = J('hair1').y, CHIN = J('head').y - 0.09;
const hairSkin = (y: number): Influence => (y < hairTop ? chain(hairBones, (hairTop - y) / (HAIR_BONES * 0.15), 'head') : only('head'));
const skirtPoints = sampled(6, (r) => sampled(48, (c) => { const y = lerp(WAIST, HEM, r / 5), a = (c / 48) * TAU, d = drapeRadius(y, a) + 0.078; return new Vector3(Math.sin(a) * d, y, Math.cos(a) * d); })).flat();
/** Nearest cloth in front of or behind a point, from a one-centimetre map widened by two cells. */
const drapeMap = [true, false].map((front) => {
  const map = new Map<string, number>(), pick = front ? Math.max : Math.min;
  for (const q of [...bodice.positions, ...skirtPoints]) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const key = `${Math.round(q.x * 100) + a}/${Math.round(q.y * 100) + b}`; map.set(key, pick(map.get(key) ?? q.z, q.z)); }
  return map;
});
const drape = (p: Vector3, front: boolean) => drapeMap[front ? 0 : 1].get(`${Math.round(p.x * 100)}/${Math.round(p.y * 100)}`) ?? p.z;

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
    clear: [[345, 30], [300, 28], [225, 40], [170, 75], [138, 130], [129, 200], [132, 290], [145, 340], [162, 388], [188, 435], [218, 474], [255, 500], [300, 510], [345, 502]],
    features: [[222, 256, 64, 38], [218, 212, 64, 24], [300, 426, 70, 36], [300, 366, 42, 13]],
  }, {
    file: new URL('./reference/fox-side.png', import.meta.url).pathname, zoom: 1, corner: [600, 60], feather: 22, features: [],
    fit: { toEye: new Vector3(1, 0, 0), project: (p) => ({ x: 611 + (0.143 - p.z) * SHEET.side, y: 258 - (p.y - SHEET.eyes) * SHEET.side }) },
    clear: [[700, 90], [712, 160], [718, 215], [712, 280], [690, 310], [668, 340], [672, 400], [684, 440], [690, 474], [735, 462], [775, 435], [796, 390], [800, 340], [800, 230], [800, 90]],
  }]);
}

const style = groom({ head: headPart.faces.flat().map((v) => full.positions[v]), eye: eyeball, chin: CHIN, waist: WAIST, drape });
/** Scalp in hair colour under the roots. */
const cap: Part = (() => {
  const part = refine(refine(select((f) => isHead(f) && f.every((v) => full.positions[v].y > eyeball.y - 0.08))));
  const edge = (p: Vector3) => Math.min(p.y - eyeball.y - hairline(Math.atan2(p.x, p.z - style.centre.z)), (p.y > height(224) ? 0.082 : 0.0715) - Math.abs(p.x)), cut = clip(part, edge).part, normal = vertexNormals(cut);
  return { ...cut, positions: cut.positions.map((p, i) => p.clone().addScaledVector(normal[i], 0.0012 * smoothstep(0, 0.004, edge(p)) + 0.0002).addScaledVector(p.clone().sub(style.centre).normalize(), 0.62 * style.volume(p.clone().sub(style.centre).normalize()) * smoothstep(0.001, 0.03, edge(p)))), colors: cut.positions.map((p): RGB => mix([0.36, 0.23, 0.19], [0.02, 0.012, 0.011], smoothstep(-0.001, 0.0022, edge(p)))) };
})();

/** Strand cards along every lock, near black at the root and dark brown at the ends. */
function buildStrands(): Mesh {
  const mesh = new Mesh();
  for (const lock of LITE ? style.locks.filter((_, i) => i % 5 < 3).map((lock) => ({ ...lock, width: lock.width * 1.4 })) : style.locks) {
    const cell = lock.density / 4, first = mesh.positions.length, last = lock.path.length - 1, flip = rand() < 0.5 ? 1 : 0, from = last > 30 ? 0.07 : 0.03, warm = between(0, 0.1);
    let before: Vector3 | undefined;
    lock.path.forEach((p, k) => {
      const t = k / last, d = lock.path[Math.min(last, k + 1)].clone().sub(lock.path[Math.max(0, k - 1)]).normalize(), across = new Vector3().crossVectors(d, lock.normals[k]).normalize(), w = lock.width * 0.5 * [0.25, 0.7, 0.95, 1][Math.min(k, 3)] * lerp(1, last > 30 ? 0.35 : 0.05, t ** 1.8) * lerp(1.4, 1, smoothstep(CHIN - 0.08, eyeball.y + 0.03, p.y));
      if (before && across.dot(before) > 0) across.lerp(before, 0.5).normalize();
      before = across;
      const fade = smoothstep(eyeball.y + 0.02, WAIST + 0.12, p.y), color = mix(mix(ROOTS, AUBURN, clamp(smoothstep(0, 0.09, p.distanceTo(lock.path[0])) + warm, 0, 1)), ROSE, clamp(fade * 0.95 + lock.tint * smoothstep(0.3, 1, t), 0, 1)).map((c) => c * lock.tone) as RGB;
      for (const s of [0, 1]) mesh.vertex(p.clone().addScaledVector(across, (s * 2 - 1) * w), [cell + 0.004 + (s === flip ? 0 : 0.242), lerp(from, 0.993, t)], color, hairSkin(p.y), lock.normals[k].clone().addScaledVector(across, (s * 2 - 1) * 0.45).normalize());
    });
    for (let k = 0; k < last; k++) mesh.faces.push([first + k * 2, first + k * 2 + 1, first + k * 2 + 3, first + k * 2 + 2]);
  }
  return mesh;
}

/** Loose hairs as tapering three-sided threads. */
function buildHairs(): Mesh {
  const mesh = new Mesh();
  for (const { path, width, tone } of style.hairs) {
    const first = mesh.positions.length, last = path.length - 1;
    path.forEach((p, k) => {
      const d = path[Math.min(last, k + 1)].clone().sub(path[Math.max(0, k - 1)]).normalize(), a = new Vector3().crossVectors(d, Z).normalize(), b = new Vector3().crossVectors(d, a), r = width * 0.5 * lerp(1, 0.25, (k / last) ** 2);
      for (let c = 0; c < 3; c++) { const n = a.clone().multiplyScalar(Math.cos((c * TAU) / 3)).addScaledVector(b, Math.sin((c * TAU) / 3)); mesh.vertex(p.clone().addScaledVector(n, r), [0, 0], ROSE.map((x) => x * tone * 0.45) as RGB, hairSkin(p.y), n); }
    });
    for (let k = 0; k < last; k++) for (let c = 0; c < 3; c++) { const i = first + k * 3, e = (c + 1) % 3; mesh.faces.push([i + c, i + 3 + c, i + 3 + e, i + e]); }
  }
  return mesh;
}
/** Deepens a skin map so its make-up survives the bright filmic exposure. */
async function grade(image: sharp.Sharp): Promise<sharp.Sharp> {
  const { data, info } = await image.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i++) data[i] = Math.round(255 * [1, 0.975, 0.965][i % 3] * (data[i] / 255) ** 1.48);
  return sharp(data, { raw: info });
}

// ---- Textures -------------------------------------------------------------------------------------------------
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
/** White silk with loose cherry sprays. */
const panelCloth = (ground: string, hem: string, motif: [string, string], band = 58, squash = '.45 1') => {
  const sprays = sampled(34, (i) => { const y = 1024 * lerp(0.9, 0.35, ((i % 17) / 17) ** 1.4) + between(-14, 14), x = 40 + ((i * 197) % 440), r = between(15, 27); return `<g transform="translate(${x} ${y}) scale(${squash})">${bloom(0, 0, r)}${bloom(r * 1.5, r * 0.9, r * 0.55)}</g>`; });
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="1024"><rect width="512" height="1024" fill="${ground}"/>
    <g fill="${motif[0]}" opacity=".85">${sprays.filter((_, i) => i % 2).join('')}</g><g fill="${motif[1]}" opacity=".8">${sprays.filter((_, i) => i % 2 === 0).join('')}</g>
    <g fill="${hem}"><rect width="14" height="1024"/><rect x="498" width="14" height="1024"/><rect y="${1024 - band}" width="512" height="${band}"/></g><g fill="#d8a24c"><rect x="14" width="3" height="1024"/><rect x="495" width="3" height="1024"/>${band ? `<rect y="${1018 - band}" width="512" height="6"/><rect y="1017" width="512" height="7"/>` : ''}</g></svg>`));
};

const doc = createDocument();
const texture = async (name: string, image: sharp.Sharp) => doc.createTexture(name).setMimeType('image/webp').setImage(new Uint8Array(await image.webp({ quality: 88, alphaQuality: 95 }).toBuffer()));
const tex = (name: string, size = 1024) => loadTexture(doc, name, `${DATA}textures/${name}`, size);
const catalog = JSON.parse(readFileSync(DATA + 'catalog.json', 'utf8'));
const diffuse = (group: string, id: string) => catalog[group].find((x: { id: string }) => x.id === id).material.diffuse as string;
const cloth = (name: string, roughness: number) => doc.createMaterial(name).setRoughnessFactor(roughness).setMetallicFactor(0);
const cutout = (name: string, cutoff: number) => doc.createMaterial(name).setMetallicFactor(0).setDoubleSided(true).setAlphaMode('MASK').setAlphaCutoff(cutoff);

const gloss = doc.createExtension(KHRMaterialsSpecular).createSpecular().setSpecularFactor(0.4).setSpecularColorFactor([0.95, 0.88, 0.9]);
const cornea = doc.createExtension(KHRMaterialsClearcoat).createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(0.06);
const face = await buildFace(), hairSheet = await strandSheet();
const materials = {
  skin: cloth('skin', 0.5).setBaseColorTexture(await loadTexture(doc, 'skin_color', DATA + 'textures/skin_young_asian_female.jpg', 1024, (s) => s.linear(SKIN_TINT, [0, 0, 0]), grade)),
  face: cloth('skin_face', 1).setBaseColorTexture(await texture('face_color', await grade(face.color))).setNormalTexture(await texture('face_normal', face.normal)).setNormalScale(0.22)
    .setMetallicRoughnessTexture(await texture('face_surface', face.surface)),
  fitted: cloth('fitted', 0.75),
  stocking: cloth('stocking', 0.55),
  veil: cloth('veil', 0.55).setDoubleSided(true).setBaseColorTexture(await texture('veil', panelCloth('#f2e9ec', '#a5101c', ['#c94a58', '#b0202e']))),
  drape: cloth('drape', 0.55).setDoubleSided(true).setBaseColorTexture(await texture('drape', panelCloth('#f2e9ec', '#a5101c', ['#c94a58', '#b0202e'], 0, '1 .7'))),
  redVeil: cloth('veil_red', 0.5).setDoubleSided(true).setBaseColorTexture(await texture('veil_red', panelCloth('#9c0f1d', '#7d0a16', ['#d9a04e', '#dd5a60'], 0, '1 .7'))),
  panel: cloth('panel', 0.5).setDoubleSided(true).setBaseColorTexture(await texture('panel', panelCloth('#f4edef', '#a5101c', ['#d8848f', '#c4303c'], 70))),
  fur: cutout('fur', 0.4).setEmissiveFactor([0.08, 0.06, 0.06]).setRoughnessFactor(0.9).setBaseColorTexture(await texture('fur_strands', await strands())),
  ear: cloth('ear', 0.9).setDoubleSided(true),
  strands: cutout('hair_strands', 0.35).setRoughnessFactor(0.55).setBaseColorTexture(await texture('hair_strands', hairSheet.color)).setNormalTexture(await texture('hair_strands_normal', hairSheet.normal)).setNormalScale(0.45).setExtension('KHR_materials_specular', gloss),
  hair: cloth('hair', 1),
  wisps: cloth('hair_wisps', 0.6),
  eyes: cloth('eyes', 0.6).setBaseColorTexture(await texture('eyes', await irises(`${DATA}textures/${diffuse('eyes', 'brown')}`))).setExtension('KHR_materials_clearcoat', cornea),
  lashes: cutout('lashes', 0.6).setRoughnessFactor(0.8).setBaseColorTexture(await tex(diffuse('eyelashes', 'eyelashes02'), 1024)).setBaseColorFactor([0.045, 0.014, 0.011, 1]),
  gold: doc.createMaterial('gold').setRoughnessFactor(0.3).setMetallicFactor(0.85),
  jewel: cloth('jewel', 0.35).setDoubleSided(true),
};

// ---- Assembly -------------------------------------------------------------------------------------------------

const scalp = (v: number) => { const p = full.positions[v]; return p.y - eyeball.y > hairline(Math.atan2(p.x, p.z - style.centre.z)) + 0.012 && Math.abs(p.x) < 0.062; };
const neck = fine((f) => !isFace(f) && !f.every(scalp) && f.some((v) => full.positions[v].y > NECK - 0.03));
// Inside of the mouth, nostrils and eye sockets.

neck.colors = neck.positions.map((p): RGB => ((p.y > height(300) ? p.z > FACE_BACK + 0.01 && Math.abs(p.x) < 0.055 : p.z > 0.03 && p.y > height(450) && Math.abs(p.x) < 0.035) ? (p.y > height(300) ? [0.5, 0.4, 0.42] : [0.16, 0.03, 0.03]) : [1, 1, 1]));
const sash = buildOrnaments();
tieArms();
seed = EARS;
const { ears, tufts } = buildEars();
const figure: Parameters<typeof assemble>[2] = [
  ['face', face.part, materials.face], ['neck', neck, materials.skin], ['arms', arms, materials.skin], ['hair_strands', buildStrands(), materials.strands], ['bodice', bodice, materials.fitted], ['cuffs', cuffs, materials.fitted], ['trousers', trousers, materials.fitted], ['stockings', stockings, materials.stocking], ['peplum_red', buildPeplum(0), materials.redVeil], ['peplum', buildPeplum(1), materials.veil], ['sleeves', buildSleeves(), materials.veil], ...trims.map((part, i): [string, Part, typeof materials.fitted] => [`trim_${i + 1}`, part, materials.fitted]),
  ['sash', sash, materials.fitted], ['front_panel', buildPanel(), materials.panel], ['veils_red', buildVeils(0), materials.redVeil], ['veils', buildVeils(1), materials.drape],
  ['hair_cap', cap, materials.hair], ['hair_wisps', buildHairs(), materials.wisps], ['eyes', eyes, materials.eyes], ['lashes', lashes, materials.lashes],
  ['ears', ears, materials.ear], ['ear_tufts', tufts, materials.fur], ['ornaments', metal, materials.gold], ['jewels', jewel, materials.jewel],
  ...sampled(TAILS, (i) => [`tail_${i + 1}`, buildTail(i), materials.fur] as [string, Part, typeof materials.fur]),
];
if (process.env.FIGURE) {
  // Preview only: the figure in a plain bodysuit, to judge its shape apart from the clothes.
  const wrist = (w: Influence) => handSlots.reduce((sum, b) => sum + (w.get(b) ?? 0), 0);
  const { part } = clip(garment((p) => p.y < NECK + 0.06, (p, w) => 1 - Math.max(smoothstep(0.4, 0.1, armShare(w)) * smoothstep(WAIST + 0.06, WAIST + 0.12, p.y) * smoothstep(NECK - 0.04, NECK - 0.09, p.y), 0.8 * smoothstep(0.075, 0.03, Math.abs(p.x)) * smoothstep(-0.02, 0.05, p.z) * smoothstep(KNEE + 0.2, KNEE + 0.3, p.y) * smoothstep(WAIST, WAIST - 0.06, p.y)), () => 1, () => 0.004), (p, w) => Math.min(NECK + 0.025 - p.y, 0.4 - wrist(w)));
  figure.find(([name]) => name === 'arms')![1] = select((f) => f.some((v) => wrist(full.skin[v]) > 0.35));
  figure.push(['figure', { ...part, uvFaces: part.faces, uvs: part.positions.flatMap(() => [0, 0]), colors: part.positions.map((): RGB => [0.2, 0.21, 0.25]) }, materials.fitted]);
}
assemble('fox', doc, figure, motion);
if (LITE) {
  await MeshoptSimplifier.ready;
  await doc.transform(weld());
  const kept = new Set([materials.face, materials.eyes, materials.lashes]);
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) if (!kept.has(prim.getMaterial()!)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.0012 });
}
await doc.transform(resample({ tolerance: 3e-4 }), quantize({ pattern: /^(NORMAL|TEXCOORD|COLOR|WEIGHTS)/, quantizeTexcoord: 14 }));
await writeGLB(doc, process.env.FIGURE ? 'fox-figure.glb' : LITE ? 'fox-lite.glb' : 'fox.glb', false);
