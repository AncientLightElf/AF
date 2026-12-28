/** MakeHuman (CC0) body, skinned clothing proxies, reduced rig and procedural clips shared by every character. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { AnimationSampler, type Document, type Material, type Node } from '@gltf-transform/core';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../src/shared/noise.ts';
import { SOURCES } from './gltf.ts';
import { moves } from './moves.ts';

export const DATA = SOURCES + 'ara3d-data/package/assets/';
type Arrays = Record<string, Float32Array | Uint32Array | Uint16Array | Uint8Array>;
const TYPES = { Float32Array, Uint32Array, Uint16Array, Uint8Array } as const;

function readPack(file: string): { meta: any; arrays: Arrays } {
  const raw = gunzipSync(readFileSync(DATA + file));
  const size = raw.readUInt32LE(4);
  const head = JSON.parse(raw.toString('utf8', 8, 8 + size));
  const start = Math.ceil((8 + size) / 4) * 4;
  const arrays: Arrays = {};
  for (const a of head.arrays as { name: string; type: keyof typeof TYPES; offset: number; length: number }[]) {
    const T = TYPES[a.type], from = start + a.offset;
    arrays[a.name] = new T(new Uint8Array(raw.subarray(from, from + a.length * T.BYTES_PER_ELEMENT)).buffer as ArrayBuffer);
  }
  return { meta: head.meta, arrays };
}

export type Influence = Map<number, number>;
export interface Part { positions: Vector3[]; skin: Influence[]; faces: number[][]; uvFaces: number[][]; uvs: ArrayLike<number>; normals?: Vector3[]; colors?: [number, number, number][]; /** Offsets per expression, in the order the expressions were given. */ morphs?: Vector3[][] }

/** Joint added on top of the humanoid rig. `at` receives already placed joints, so list parents first. */
export interface ExtraBone { parent: string; at(joint: (name: string) => Vector3): Vector3 }
/** Local rotations for extra bones at normalised clip time `t`. */
export type ExtraMotion = (clip: string, t: number) => Map<string, Quaternion>;

const DOWN = new Vector3(0, -1, 0);
export const FINGERS = [1, 2, 3, 4, 5].flatMap((f) => [1, 2, 3].map((k) => `finger${f}-${k}`));
/** Either joint angles, or a hand position `to` as [out, up, forward] from the shoulder in arm lengths with optional elbow, palm, finger and blade directions. */
export interface ArmPose { swing?: number; out?: number; bend?: number; to?: number[]; pole?: number[]; palm?: number[]; point?: number[]; blade?: number[]; /** 0 is the open hand, 1 a fist. */ curl?: number }
export interface FootPose { target: Vector3; pitch: number; /** Direction the knee points to; forward by default. */ knee?: number[]; /** Full turn of the foot, instead of `pitch`. */ toe?: Euler }
export interface Pose { hips: Vector3; hipsRot: Euler; chest: Euler; head: Euler; /** Turn of the whole body about the vertical. */ turn?: number; feet: FootPose[]; arms: ArmPose[] }


/** Foot path for one gait cycle. Phase 0 is heel strike; `duty` is the grounded share. */
function footPath(phase: number, stride: number, duty: number, lift: number, kick: number) {
  const p = phase - Math.floor(phase);
  if (p < duty) {
    const t = p / duty, z = lerp(stride / 2, -stride / 2, t);
    const toe = smoothstep(0.6, 1, t);
    return { target: new Vector3(0, toe * 0.07, z), pitch: lerp(-0.32, 0, smoothstep(0, 0.18, t)) + toe * 0.55 };
  }
  const t = (p - duty) / (1 - duty), e = t * t * (3 - 2 * t);
  const y = Math.sin(Math.PI * Math.pow(t, 0.72)) * lift + 0.07 * (1 - t) ** 2;
  return { target: new Vector3(0, y, lerp(-stride / 2, stride / 2, e)), pitch: lerp(0.55 + kick * Math.sin(Math.PI * Math.min(1, t * 1.6)), -0.32, smoothstep(0.1, 0.95, t)) };
}

const TAU = Math.PI * 2;
/** `upper` clips leave hips and legs untouched, so they can play over locomotion. */
export interface Clip { name: string; duration: number; upper?: boolean; /** Limits the clip to matching bones. */ bones?: RegExp; pose(t: number): Pose }
export const clips: Clip[] = [
  {
    name: 'idle', duration: 4,
    pose(t) {
      const b = Math.sin(t * TAU), s = Math.sin(t * TAU + 1.1);
      return {
        hips: new Vector3(0.012 * s, -0.016 - 0.004 * b, 0), hipsRot: new Euler(0, 0, 0.012 * s), chest: new Euler(0.012 * b - 0.02, 0.02 * s, 0),
        head: new Euler(0.03, 0.06 * Math.sin(t * TAU + 0.4), 0),
        feet: [{ target: new Vector3(0.01, 0, 0.03), pitch: 0 }, { target: new Vector3(-0.01, 0, -0.04), pitch: 0 }],
        arms: [{ swing: 0.05 + 0.015 * b, out: 0.17 + 0.012 * b, bend: 0.28 }, { swing: 0.03 - 0.015 * b, out: 0.17 + 0.012 * b, bend: 0.25 }],
      };
    },
  },
  // Soft walk: feet close to one line, the weight rolling from hip to hip, quiet shoulders and loose arms.
  {
    name: 'walk', duration: 1,
    pose(t) {
      const w = t * TAU, swing = Math.cos(w), over = Math.sin(w - 0.25);
      const foot = (phase: number, side: number) => { const path = footPath(phase, 0.88, 0.58, 0.075, 0.12); path.target.x = -0.05 * side; return path; };
      const arm = (s: number) => ({ swing: 0.24 * s + 0.02, out: 0.13 + 0.03 * Math.abs(s), bend: 0.24 + 0.12 * Math.max(0, s), curl: 0.2 });
      return {
        hips: new Vector3(0.024 * over, -0.04 - 0.014 * Math.cos(w * 2), 0), hipsRot: new Euler(0.01, -0.13 * swing, 0.055 * over), chest: new Euler(-0.015, 0.09 * swing, -0.02 * over), head: new Euler(0.01, 0, 0.012 * over),
        feet: [foot(t, 1), foot(t + 0.5, -1)], arms: [arm(-swing), arm(swing)],
      };
    },
  },
  {
    name: 'run', duration: 0.68,
    pose(t) {
      const w = t * TAU, swing = Math.cos(w - 0.35);
      return {
        hips: new Vector3(0.012 * Math.sin(w), -0.06 - 0.04 * Math.cos((t - 0.17) * 2 * TAU), 0.02), hipsRot: new Euler(0.14, -0.17 * swing, 0.03 * Math.sin(w)),
        chest: new Euler(0.24, 0.2 * swing, 0), head: new Euler(0.08, 0, 0),
        feet: [footPath(t, 1.2, 0.36, 0.28, 0.75), footPath(t + 0.5, 1.2, 0.36, 0.28, 0.75)],
        arms: [{ swing: -0.72 * swing - 0.1, out: 0.2, bend: 1.35 }, { swing: 0.72 * swing - 0.1, out: 0.2, bend: 1.35 }],
      };
    },
  },
  {
    name: 'jump', duration: 0.5,
    pose(t) {
      const u = smoothstep(0, 0.7, t);
      return {
        hips: new Vector3(0, lerp(-0.14, 0.02, u), 0), hipsRot: new Euler(0.1, 0, 0), chest: new Euler(lerp(0.3, 0.06, u), 0, 0), head: new Euler(-0.08, 0, 0),
        feet: [{ target: new Vector3(0, lerp(0, 0.3, u), lerp(0, 0.2, u)), pitch: 0.3 * u }, { target: new Vector3(0, lerp(0, 0.06, u), lerp(0, -0.2, u)), pitch: 0.75 * u }],
        arms: [{ swing: lerp(-0.5, 0.5, u), out: lerp(0.2, 0.55, u), bend: 0.6 }, { swing: lerp(-0.5, 0.15, u), out: lerp(0.2, 0.6, u), bend: 0.6 }],
      };
    },
  },
  {
    name: 'fall', duration: 1.2,
    pose(t) {
      const s = Math.sin(t * TAU);
      return {
        hips: new Vector3(0, 0, 0), hipsRot: new Euler(0.06, 0, 0), chest: new Euler(0.1 + 0.02 * s, 0, 0), head: new Euler(0.14, 0, 0),
        feet: [{ target: new Vector3(0, 0.2 + 0.02 * s, 0.14), pitch: 0.45 }, { target: new Vector3(0, 0.08 - 0.02 * s, -0.12), pitch: 0.6 }],
        arms: [{ swing: 0.25, out: 0.85 + 0.06 * s, bend: 0.5 }, { swing: 0.2, out: 0.85 - 0.06 * s, bend: 0.5 }],
      };
    },
  },
  {
    name: 'cast', duration: 1.1, upper: true,
    pose(t) {
      const draw = smoothstep(0, 0.28, t) * (1 - smoothstep(0.3, 0.42, t)), thrust = smoothstep(0.3, 0.44, t) * (1 - smoothstep(0.68, 1, t));
      return {
        hips: new Vector3(), hipsRot: new Euler(), chest: new Euler(0.1 * thrust, -0.35 * draw + 0.4 * thrust, 0), head: new Euler(0.02, 0, 0),
        feet: [{ target: new Vector3(), pitch: 0 }, { target: new Vector3(), pitch: 0 }],
        arms: [
          { swing: 0.05 + 0.5 * draw - 0.45 * thrust, out: 0.17 + 0.25 * draw + 0.45 * thrust, bend: 0.28 + 0.7 * draw + 0.2 * thrust },
          { swing: 0.03 + 0.5 * draw + 1.6 * thrust, out: 0.17 + 0.35 * draw, bend: 0.25 + 1.7 * draw - 0.15 * thrust },
        ],
      };
    },
  },
  ...moves,
];

/** Final shaping pass in metres; clothing, lashes and brows follow because they are fitted afterwards. */
export type Sculpt = (landmark: (bone: string) => Vector3, surface: (x: number, y: number) => number) => (p: Vector3, vertex: number) => void;

/** `stance` scales the distance between the feet, `rise` lifts the actor for longer legs and thick soles, `scale` sizes it afterwards and `spread` holds the arms further out. */
export function createHuman(targets: [name: string, weight: number][], extraBones: Record<string, ExtraBone> = {}, sculpts: Sculpt[] = [], { stance = 1, rise = 0, scale = 1, spread = 0, expressions = {} as Record<string, [target: string, weight: number][]> } = {}) {
  const base = readPack('base.pack');
  const pos = Float32Array.from(base.arrays.positions as Float32Array);

  function applyTarget(name: string, weight: number, into = pos) {
    const { meta, arrays: a } = readPack(`web/targets/${name.startsWith('expression/') ? 'expression-units' : name.replaceAll('/', '_')}.pack`);
    const [offset, count, scale] = meta.targets[name] as [number, number, number];
    let i = 0, x = 0, y = 0, z = 0;
    const s16 = (lo: number, hi: number) => ((lo | (hi << 8)) << 16) >> 16;
    for (let k = offset; k < offset + count; k++) {
      i = (i + a.idx[k]) & 0xffff;
      x += s16(a.xlo[k], a.xhi[k]); y += s16(a.ylo[k], a.yhi[k]); z += s16(a.zlo[k], a.zhi[k]);
      into[i * 3] += x * scale * weight; into[i * 3 + 1] += y * scale * weight; into[i * 3 + 2] += z * scale * weight;
    }
  }
  for (const [name, weight] of targets) applyTarget(name, weight);
  /** Spreads a shape over its surroundings, so cheeks swell softly instead of folding. */
  function soften(delta: Float32Array, passes: number) {
    const { faceVerts } = base.arrays, near = new Map<number, Set<number>>();
    for (let f = 0; f < faceVerts.length; f += 4) for (let k = 0; k < 4; k++) {
      const v = faceVerts[f + k];
      if (v >= 13380) continue;
      if (!near.has(v)) near.set(v, new Set());
      near.get(v)!.add(faceVerts[f + ((k + 1) % 4)]).add(faceVerts[f + ((k + 3) % 4)]);
    }
    for (let pass = 0; pass < passes; pass++) {
      const last = delta.slice();
      near.forEach((ring, v) => { for (let c = 0; c < 3; c++) { let sum = 0; for (const n of ring) sum += last[n * 3 + c]; delta[v * 3 + c] = lerp(last[v * 3 + c], sum / ring.size, 0.6); } });
    }
    return delta;
  }
  const faces = Object.values(expressions).map((list) => {
    const sharp = new Float32Array(pos.length), soft = new Float32Array(pos.length);
    for (const [name, weight] of list) applyTarget(name, weight, /eye-/.test(name) ? sharp : soft);
    soften(soft, 7);
    return sharp.map((x, i) => x + soft[i]);
  });

  // Skeleton reduced to what third-person locomotion needs.
  const KEEP: Record<string, string | null> = {
    root: null, spine05: 'root', spine03: 'spine05', spine01: 'spine03', neck01: 'spine01', head: 'neck01',
  };
  for (const s of ['L', 'R']) {
    Object.assign(KEEP, {
      [`clavicle.${s}`]: 'spine01', [`upperarm01.${s}`]: `clavicle.${s}`, [`lowerarm01.${s}`]: `upperarm01.${s}`, [`wrist.${s}`]: `lowerarm01.${s}`,
      ...Object.fromEntries(FINGERS.map((name) => [`${name}.${s}`, name.endsWith('1') ? `wrist.${s}` : `${name.slice(0, -1)}${Number(name.at(-1)) - 1}.${s}`])),
      [`upperleg01.${s}`]: 'root', [`lowerleg01.${s}`]: `upperleg01.${s}`, [`foot.${s}`]: `lowerleg01.${s}`,
    });
  }
  for (const [name, bone] of Object.entries(extraBones)) KEEP[name] = bone.parent;
  const BONES = Object.keys(KEEP);
  const allBones = base.meta.bones as { name: string; parent: string | null; head: string }[];
  const parentOf = new Map(allBones.map((b) => [b.name, b.parent]));
  const boneSlot = allBones.map((b) => {
    let n: string | null = b.name;
    while (n && !(n in KEEP)) n = parentOf.get(n) ?? null;
    return BONES.indexOf(n ?? 'root');
  });

  let floor = Infinity;
  for (let i = 0; i < 13380; i++) floor = Math.min(floor, pos[i * 3 + 1]);
  floor -= 0.12;
  const toMetres = (p: Vector3) => p.set(p.x * 0.1, (p.y - floor) * 0.1, p.z * 0.1);
  /** Position of any MakeHuman joint, including face joints that are not part of the reduced rig. */
  const landmark = (bone: string) => {
    const ids = base.meta.joints[allBones.find((b) => b.name === bone)!.head] as number[], p = new Vector3();
    for (const i of ids) p.add(new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
    return toMetres(p.multiplyScalar(1 / ids.length));
  };
  /** Front-most skin depth at a point, straight along Z. */
  const surface = (x: number, y: number) => {
    const { faceVerts } = base.arrays, X = x * 10, Y = y * 10 + floor;
    let best = -Infinity;
    for (let f = 0; f < faceVerts.length; f += 4) for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) {
      const [a, b, c] = [faceVerts[f + i] * 3, faceVerts[f + j] * 3, faceVerts[f + k] * 3];
      if (a >= 13380 * 3) continue;
      const area = (pos[b] - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[b + 1] - pos[a + 1]) * (pos[c] - pos[a]);
      const u = ((X - pos[a]) * (pos[c + 1] - pos[a + 1]) - (Y - pos[a + 1]) * (pos[c] - pos[a])) / area, v = ((pos[b] - pos[a]) * (Y - pos[a + 1]) - (pos[b + 1] - pos[a + 1]) * (X - pos[a])) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) best = Math.max(best, pos[a + 2] * (1 - u - v) + pos[b + 2] * u + pos[c + 2] * v);
    }
    return best * 0.1;
  };
  for (const sculpt of sculpts) {
    const shape = sculpt(landmark, surface), p = new Vector3();
    for (let i = 0; i < pos.length; i += 3) {
      toMetres(p.set(pos[i], pos[i + 1], pos[i + 2]));
      shape(p, i / 3);
      pos[i] = p.x * 10; pos[i + 1] = p.y * 10 + floor; pos[i + 2] = p.z * 10;
    }
  }
  const joint = new Map<string, Vector3>();
  for (const name of BONES) {
    if (name in extraBones) { joint.set(name, extraBones[name].at((n) => joint.get(n)!.clone())); continue; }
    const ids = base.meta.joints[allBones.find((b) => b.name === name)!.head] as number[];
    const p = new Vector3();
    for (const i of ids) p.add(new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
    joint.set(name, toMetres(p.multiplyScalar(1 / ids.length)));
  }
  const J = (n: string) => joint.get(n)!;

  /** Hand axes at rest: along the fingers, out of the palm, and up the handle of something held. */
  const hands = Object.fromEntries((['L', 'R'] as const).map((s) => {
    const along = J(`wrist.${s}`).clone().sub(J(`lowerarm01.${s}`)).normalize(), across = J(`finger2-1.${s}`).clone().sub(J(`finger5-1.${s}`));
    across.addScaledVector(along, -across.dot(along)).normalize();
    const palm = new Vector3().crossVectors(along, across);
    if (palm.x * (s === 'L' ? -1 : 1) < 0) palm.negate();
    const handle = across.clone().multiplyScalar(0.86).addScaledVector(along, 0.5).normalize();
    return [s, { along, across, palm, handle, grip: J(`finger3-1.${s}`).clone().lerp(J(`wrist.${s}`), 0.12).addScaledVector(palm, 0.026) }];
  }));

  const { wOff, wBone, wVal } = base.arrays;
  function influences(vertex: number, scale = 1, into: Influence = new Map()): Influence {
    for (let k = wOff[vertex]; k < wOff[vertex + 1]; k++) {
      const slot = boneSlot[wBone[k]];
      into.set(slot, (into.get(slot) ?? 0) + wVal[k] * scale);
    }
    return into;
  }

  function proxy(file: string, hidden?: Set<number>): Part & { deleted: number[] } {
    const { meta, arrays: a } = readPack(`proxies/${file}.pack`);
    const scale = (meta.scale as ([number, number, number] | null)[]).map((s, axis) =>
      s ? Math.abs(pos[s[0] * 3 + axis] - pos[s[1] * 3 + axis]) / s[2] : 1);
    const positions: Vector3[] = [], skin: Influence[] = [], morphs = faces.map((): Vector3[] => []);
    for (let v = 0; v < meta.vertexCount; v++) {
      const p = new Vector3(), w: Influence = new Map();
      faces.forEach((delta, m) => { const d = new Vector3(); for (let k = 0; k < 3; k++) d.addScaledVector(new Vector3().fromArray(delta, a.refs[v * 3 + k] * 3), a.weights[v * 3 + k] * 0.1); morphs[m].push(d); });
      for (let k = 0; k < 3; k++) {
        const r = a.refs[v * 3 + k], f = a.weights[v * 3 + k];
        p.x += pos[r * 3] * f; p.y += pos[r * 3 + 1] * f; p.z += pos[r * 3 + 2] * f;
        if (f > 0) influences(r, f, w);
      }
      p.x += a.offsets[v * 3] * scale[0]; p.y += a.offsets[v * 3 + 1] * scale[1]; p.z += a.offsets[v * 3 + 2] * scale[2];
      positions.push(toMetres(p)); skin.push(w);
    }
    const polygons: number[][] = [], uvFaces: number[][] = [];
    let q = 0;
    const stride = a.faceVerts.length / a.faceSizes.length;
    a.faceSizes.forEach((n: number, f: number) => {
      q = f * stride;
      const face = Array.from(a.faceVerts.subarray(q, q + n));
      if (hidden && face.every((v) => hidden.has(a.refs[v * 3]))) return;
      polygons.push(face); uvFaces.push(Array.from(a.faceUVs.subarray(q, q + n)));
    });
    return { positions, skin, faces: polygons, uvFaces, uvs: a.uvs, morphs, deleted: Array.from(a.deleteVerts ?? []) };
  }

  function body(hidden: Set<number>): Part {
    const { faceVerts, faceUVs, uvs, regions } = base.arrays;
    const positions: Vector3[] = [], skin: Influence[] = [], polygons: number[][] = [], uvFaces: number[][] = [], morphs = faces.map((delta) => Array.from({ length: 13380 }, (_, v) => new Vector3().fromArray(delta, v * 3).multiplyScalar(0.1)));
    for (let v = 0; v < 13380; v++) { positions.push(toMetres(new Vector3(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]))); skin.push(influences(v)); }
    // Sleeves cover the upper arms completely; dropping them avoids skin poking through at the shoulder.
    const sleeve = [BONES.indexOf('upperarm01.L'), BONES.indexOf('upperarm01.R')];
    const covered = (v: number) => hidden.has(v) || (hidden.size > 0 && sleeve.some((b) => (skin[v].get(b) ?? 0) > 0.2));
    for (let f = 0; f < faceVerts.length; f += 4) {
      const face = Array.from(faceVerts.subarray(f, f + 4));
      if (face.some((v) => v >= 13380 || regions[v] === 255) || face.some(covered)) continue;
      polygons.push(face); uvFaces.push(Array.from(faceUVs.subarray(f, f + 4)));
    }
    return { positions, skin, faces: polygons, uvFaces, uvs, morphs };
  }

  function addPart(doc: Document, name: string, part: Part, material: Material) {
    const smooth = (positions: Vector3[]) => {
      const normals = positions.map(() => new Vector3()), e1 = new Vector3(), e2 = new Vector3();
      for (const f of part.faces) for (let k = 1; k < f.length - 1; k++) {
        e1.subVectors(positions[f[k]], positions[f[0]]); e2.subVectors(positions[f[k + 1]], positions[f[0]]);
        const n = e1.cross(e2);
        for (const v of [f[0], f[k], f[k + 1]]) normals[v].add(n);
      }
      return normals;
    };
    const normals = part.normals ?? smooth(part.positions);
    const used = new Set(part.faces.flat()), morphs = part.morphs?.every((m) => m.length === part.positions.length) && part.morphs.some((m) => [...used].some((v) => m[v].lengthSq() > 1e-9)) ? part.morphs : [];
    const shapes = morphs.map((m) => { const bent = smooth(part.positions.map((p, v) => p.clone().add(m[v]))); return { name: Object.keys(expressions)[morphs.indexOf(m)], move: m, turn: bent.map((n, v) => n.normalize().sub(normals[v].clone().normalize())), P: [] as number[], N: [] as number[] }; });
    const remap = new Map<string, number>();
    const P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], JO: number[] = [], W: number[] = [], I: number[] = [];
    const corner = (v: number, t: number) => {
      const key = `${v}/${t}`;
      let id = remap.get(key);
      if (id !== undefined) return id;
      id = P.length / 3; remap.set(key, id);
      P.push(...part.positions[v].toArray()); N.push(...normals[v].normalize().toArray()); T.push(part.uvs[t * 2], 1 - part.uvs[t * 2 + 1]);
      if (part.colors) C.push(...part.colors[v]);
      for (const m of shapes) { const still = m.move[v].lengthSq() < 1e-10; m.P.push(...(still ? [0, 0, 0] : m.move[v].toArray())); m.N.push(...(m.turn[v].lengthSq() < 1e-5 ? [0, 0, 0] : m.turn[v].toArray())); }
      const top = [...part.skin[v]].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = top.reduce((s, x) => s + x[1], 0) || 1;
      for (let k = 0; k < 4; k++) { JO.push(top[k]?.[0] ?? 0); W.push(top.length ? (top[k]?.[1] ?? 0) / sum : k ? 0 : 1); }
      return id;
    };
    part.faces.forEach((f, q) => {
      const c = f.map((v, k) => corner(v, part.uvFaces[q][k]));
      for (let k = 1; k < c.length - 1; k++) I.push(c[0], c[k], c[k + 1]);
    });
    const buffer = doc.getRoot().listBuffers()[0];
    const acc = (type: 'VEC2' | 'VEC3' | 'VEC4' | 'SCALAR', a: Float32Array | Uint8Array | Uint32Array) =>
      doc.createAccessor().setType(type).setArray(a as Float32Array<ArrayBuffer>).setBuffer(buffer);
    const prim = doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N)))
      .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(T))).setAttribute('JOINTS_0', acc('VEC4', new Uint8Array(JO)))
      .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(W))).setIndices(acc('SCALAR', new Uint32Array(I)));
    if (part.colors) prim.setAttribute('COLOR_0', acc('VEC3', new Float32Array(C)));
    for (const m of shapes) prim.addTarget(doc.createPrimitiveTarget(m.name).setAttribute('POSITION', acc('VEC3', new Float32Array(m.P)).setSparse(true)).setAttribute('NORMAL', acc('VEC3', new Float32Array(m.N)).setSparse(true)));
    console.log(name, I.length / 3, 'tris');
    const mesh = doc.createMesh(name).addPrimitive(prim);
    if (shapes.length) mesh.setWeights(shapes.map(() => 0));
    return doc.createNode(name).setMesh(mesh);
  }

  function solve(pose: Pose): { rotations: Map<string, Quaternion>; hips: Vector3 } {
    const world = new Map<string, Quaternion>(), bends = new Map<string, Quaternion>();
    const q = (e: Euler) => new Quaternion().setFromEuler(e);
    const hipsRot = q(pose.hipsRot), chest = q(pose.chest), rest = new Quaternion();
    const hips = J('root').clone().add(pose.hips);
    world.set('root', hipsRot);
    world.set('spine05', hipsRot.clone().slerp(chest, 0.33));
    world.set('spine03', hipsRot.clone().slerp(chest, 0.7));
    world.set('spine01', chest.clone());
    world.set('neck01', chest.clone().slerp(q(pose.head), 0.5));
    world.set('head', q(pose.head));
    ['L', 'R'].forEach((s, i) => {
      const thigh = `upperleg01.${s}`, shin = `lowerleg01.${s}`, foot = `foot.${s}`;
      const hip = J(thigh).clone().sub(J('root')).applyQuaternion(hipsRot).add(hips);
      const restThigh = J(shin).clone().sub(J(thigh)), restShin = J(foot).clone().sub(J(shin));
      const l1 = restThigh.length(), l2 = restShin.length();
      const ankle = J(foot).clone().add(pose.feet[i].target);
      ankle.x *= stance;
      const to = ankle.clone().sub(hip);
      const d = Math.min(to.length(), (l1 + l2) * 0.999);
      to.normalize();
      const forward = new Vector3(...(pose.feet[i].knee ?? [0, 0, 1]));
      forward.addScaledVector(to, -forward.dot(to)).normalize();
      const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
      const upper = to.clone().multiplyScalar(Math.cos(a)).addScaledVector(forward, Math.sin(a));
      const lower = to.clone().multiplyScalar(d).addScaledVector(upper, -l1).normalize();
      world.set(thigh, new Quaternion().setFromUnitVectors(restThigh.normalize(), upper));
      world.set(shin, new Quaternion().setFromUnitVectors(restShin.normalize(), lower));
      world.set(foot, q(pose.feet[i].toe ?? new Euler(pose.feet[i].pitch, 0, 0)));

      const side = i === 0 ? 1 : -1, arm = pose.arms[i], out = (arm.out ?? 0) + spread, swing = arm.swing ?? 0, bend = arm.bend ?? 0;
      const up = `upperarm01.${s}`, low = `lowerarm01.${s}`, hand = `wrist.${s}`, axes = hands[s];
      const restUp = J(low).clone().sub(J(up)), restLow = J(hand).clone().sub(J(low)), u1 = restUp.length(), u2 = restLow.length();
      restUp.normalize(); restLow.normalize();
      const aim = ([x, y, z]: number[]) => new Vector3(side * x, y, z).applyQuaternion(chest);
      let dirUp: Vector3, dirLow: Vector3;
      if (arm.to) {
        const to = aim(arm.to).multiplyScalar(u1 + u2), d = clamp(to.length(), 0.25 * (u1 + u2), 0.985 * (u1 + u2));
        to.normalize();
        const elbow = aim(arm.pole ?? [0.6, -1, -0.4]);
        elbow.addScaledVector(to, -elbow.dot(to)).normalize();
        const a = Math.acos(clamp((u1 * u1 + d * d - u2 * u2) / (2 * u1 * d), -1, 1));
        dirUp = to.clone().multiplyScalar(Math.cos(a)).addScaledVector(elbow, Math.sin(a));
        dirLow = to.multiplyScalar(d).addScaledVector(dirUp, -u1).normalize();
      } else {
        dirUp = DOWN.clone().applyEuler(new Euler(-swing, 0, side * out, 'ZXY')).applyQuaternion(chest);
        dirLow = DOWN.clone().applyEuler(new Euler(-swing - bend, 0, side * (out * 0.3 - bend * 0.12), 'ZXY')).applyQuaternion(chest);
      }
      world.set(`clavicle.${s}`, chest.clone().multiply(rest.identity()));
      world.set(up, new Quaternion().setFromUnitVectors(restUp, dirUp));
      const grasp = new Quaternion().setFromUnitVectors(restLow, dirLow);
      /** Turns a pair of rest axes onto two wanted directions; the first one is met exactly. */
      const orient = (a0: Vector3, b0: Vector3, a1: Vector3, b1: Vector3) => {
        const frame = (a: Vector3, b: Vector3) => { const n = new Vector3().crossVectors(a, b).normalize(); return new Matrix4().makeBasis(a, n, new Vector3().crossVectors(a, n)); };
        return new Quaternion().setFromRotationMatrix(frame(a1, b1).multiply(frame(a0, b0).transpose()));
      };
      if (arm.blade) grasp.copy(orient(axes.handle, axes.along, aim(arm.blade).normalize(), dirLow.clone().addScaledVector(aim([0, 0, 1]), 0.02)));
      else if (arm.palm) grasp.copy(orient(axes.along, axes.palm, arm.point ? aim(arm.point).normalize().lerp(dirLow, 0.35).normalize() : dirLow, aim(arm.palm).normalize()));
      world.set(hand, grasp);
      // The forearm shares the twist of the hand.
      const straight = new Quaternion().setFromUnitVectors(restLow, dirLow), half = new Quaternion().setFromUnitVectors(restLow.clone().applyQuaternion(grasp), dirLow).multiply(grasp);
      world.set(low, arm.to ? straight.slerp(half, 0.5) : straight);
      if (arm.curl !== undefined) {
        const flex = new Vector3().crossVectors(axes.along, axes.palm).normalize(), pinch = axes.across.clone().multiplyScalar(-1).addScaledVector(axes.along, 0.2).normalize();
        for (const name of FINGERS) {
          const thumb = name.startsWith('finger1'), segment = Number(name.at(-1)) - 1;
          const angle = thumb ? arm.curl * [0.25, 0.55, 0.6][segment] : (arm.curl + 0.06 * (Number(name[6]) - 2) * (1 - arm.curl)) * [1.15, 1.45, 0.95][segment];
          bends.set(`${name}.${s}`, new Quaternion().setFromAxisAngle(thumb ? flex.clone().lerp(pinch, -0.25).normalize() : flex, angle));
        }
      }
    });
    const rotations = new Map<string, Quaternion>();
    for (const name of BONES) {
      const parent = KEEP[name];
      if (!world.has(name)) continue;
      rotations.set(name, parent ? world.get(parent)!.clone().invert().multiply(world.get(name)!) : world.get(name)!.clone());
    }
    bends.forEach((turn, name) => rotations.set(name, turn));
    if (pose.turn) {
      const spin = q(new Euler(0, pose.turn, 0));
      rotations.get('root')!.premultiply(spin);
      hips.applyQuaternion(spin);
    }
    return { rotations, hips };
  }


  function assemble(name: string, doc: Document, parts: [string, Part, Material][], motion?: ExtraMotion): void {
    const buffer = doc.getRoot().listBuffers()[0];
    const nodes = new Map<string, Node>();
    const ibm: number[] = [];
    for (const name of BONES) {
      const p = J(name), parent = KEEP[name];
      const local = parent ? p.clone().sub(J(parent)) : p;
      const node = doc.createNode(name.replace('.', '_')).setTranslation(local.toArray());
      if (parent) nodes.get(parent)!.addChild(node);
      nodes.set(name, node);
      ibm.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -p.x, -p.y, -p.z, 1);
    }
    // Where a sword sits in the right hand, blade along +Y.
    const { grip, handle, across } = hands.R, flat = new Vector3().crossVectors(handle, across.clone().cross(handle)).normalize();
    const seat = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(handle, flat), handle, flat));
    nodes.get('wrist.R')!.addChild(doc.createNode('grip_R').setTranslation(grip.clone().sub(J('wrist.R')).toArray()).setRotation([seat.x, seat.y, seat.z, seat.w]));
    const rig = doc.createSkin('rig').setSkeleton(nodes.get('root')!)
      .setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(ibm)).setBuffer(buffer));
    for (const bone of BONES) rig.addJoint(nodes.get(bone)!);
    const actor = doc.createNode(name).setTranslation([0, rise * scale, 0]).setScale([scale, scale, scale]).addChild(nodes.get('root')!);
    doc.getRoot().listScenes()[0].addChild(actor);
    for (const [label, part, material] of parts) actor.addChild(addPart(doc, label, part, material).setSkin(rig));

    for (const clip of clips) {
      const animation = doc.createAnimation(clip.name), frames = Math.max(1, Math.round(clip.duration * 30));
      const times = Float32Array.from({ length: frames + 1 }, (_, i) => (i / frames) * clip.duration);
      const input = doc.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer);
      const solved = Array.from({ length: frames + 1 }, (_, i) => {
        const s = solve(clip.pose(i / frames));
        if (!clip.bones) motion?.(clip.name, i / frames).forEach((q, bone) => s.rotations.set(bone, q));
        return s;
      });
      const track = (node: Node, path: 'rotation' | 'translation', type: 'VEC3' | 'VEC4', values: number[]) => {
        const sampler = doc.createAnimationSampler().setInput(input).setInterpolation(AnimationSampler.Interpolation.LINEAR)
          .setOutput(doc.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer));
        animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
      };
      if (!clip.upper && !clip.bones) track(nodes.get('root')!, 'translation', 'VEC3', solved.flatMap((s) => s.hips.toArray()));
      for (const name of BONES) {
        if (!solved[0].rotations.has(name) || (clip.bones && !clip.bones.test(name)) || (clip.upper && /^(root|upperleg|lowerleg|foot)/.test(name))) continue;
        let last: Quaternion | null = null;
        track(nodes.get(name)!, 'rotation', 'VEC4', solved.flatMap((s) => {
          const q = s.rotations.get(name)!.normalize();
          if (last && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          last = q;
          return q.toArray();
        }));
      }
    }
  }

  return { J, landmark, BONES, hands, slot: (n: string) => BONES.indexOf(n), proxy, body, assemble };
}
