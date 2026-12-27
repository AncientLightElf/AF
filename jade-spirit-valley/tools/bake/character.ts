/** Builds the robed cultivator from CC0 MakeHuman data and bakes procedural locomotion clips. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { AnimationSampler, type Document, type Material, type Node } from '@gltf-transform/core';
import sharp from 'sharp';
import { Euler, Quaternion, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../src/shared/noise.ts';
import { createDocument, loadTexture, SOURCES, writeGLB } from './gltf.ts';

const DATA = SOURCES + 'ara3d-data/package/assets/';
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

const base = readPack('base.pack');
const pos = Float32Array.from(base.arrays.positions as Float32Array);

function applyTarget(name: string, weight: number) {
  const { meta, arrays: a } = readPack(`web/targets/${name.replace('/', '_').replaceAll('/', '_')}.pack`);
  const [offset, count, scale] = meta.targets[name] as [number, number, number];
  let i = 0, x = 0, y = 0, z = 0;
  const s16 = (lo: number, hi: number) => ((lo | (hi << 8)) << 16) >> 16;
  for (let k = offset; k < offset + count; k++) {
    i = (i + a.idx[k]) & 0xffff;
    x += s16(a.xlo[k], a.xhi[k]); y += s16(a.ylo[k], a.yhi[k]); z += s16(a.zlo[k], a.zhi[k]);
    pos[i * 3] += x * scale * weight; pos[i * 3 + 1] += y * scale * weight; pos[i * 3 + 2] += z * scale * weight;
  }
}
applyTarget('macrodetails/universal-male-young-averagemuscle-averageweight', 1);
applyTarget('macrodetails/asian-male-young', 1);
applyTarget('macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions', 0.7);
applyTarget('macrodetails/height/male-young-averagemuscle-averageweight-maxheight', 0.2);

// Skeleton reduced to what third-person locomotion needs.
const KEEP: Record<string, string | null> = {
  root: null, spine05: 'root', spine03: 'spine05', spine01: 'spine03', neck01: 'spine01', head: 'neck01',
};
for (const s of ['L', 'R']) {
  Object.assign(KEEP, {
    [`clavicle.${s}`]: 'spine01', [`upperarm01.${s}`]: `clavicle.${s}`, [`lowerarm01.${s}`]: `upperarm01.${s}`, [`wrist.${s}`]: `lowerarm01.${s}`,
    [`upperleg01.${s}`]: 'root', [`lowerleg01.${s}`]: `upperleg01.${s}`, [`foot.${s}`]: `lowerleg01.${s}`,
  });
}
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
const joint = new Map(BONES.map((name) => {
  const ids = base.meta.joints[allBones.find((b) => b.name === name)!.head] as number[];
  const p = new Vector3();
  for (const i of ids) p.add(new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
  return [name, toMetres(p.multiplyScalar(1 / ids.length))];
}));
const J = (n: string) => joint.get(n)!;

type Influence = Map<number, number>;
const { wOff, wBone, wVal } = base.arrays;
function influences(vertex: number, scale = 1, into: Influence = new Map()): Influence {
  for (let k = wOff[vertex]; k < wOff[vertex + 1]; k++) {
    const slot = boneSlot[wBone[k]];
    into.set(slot, (into.get(slot) ?? 0) + wVal[k] * scale);
  }
  return into;
}

interface Part { positions: Vector3[]; skin: Influence[]; faces: number[][]; uvFaces: number[][]; uvs: ArrayLike<number> }

function proxy(file: string, hidden?: Set<number>): Part & { deleted: number[] } {
  const { meta, arrays: a } = readPack(`proxies/${file}.pack`);
  const scale = (meta.scale as ([number, number, number] | null)[]).map((s, axis) =>
    s ? Math.abs(pos[s[0] * 3 + axis] - pos[s[1] * 3 + axis]) / s[2] : 1);
  const positions: Vector3[] = [], skin: Influence[] = [];
  for (let v = 0; v < meta.vertexCount; v++) {
    const p = new Vector3(), w: Influence = new Map();
    for (let k = 0; k < 3; k++) {
      const r = a.refs[v * 3 + k], f = a.weights[v * 3 + k];
      p.x += pos[r * 3] * f; p.y += pos[r * 3 + 1] * f; p.z += pos[r * 3 + 2] * f;
      if (f > 0) influences(r, f, w);
    }
    p.x += a.offsets[v * 3] * scale[0]; p.y += a.offsets[v * 3 + 1] * scale[1]; p.z += a.offsets[v * 3 + 2] * scale[2];
    positions.push(toMetres(p)); skin.push(w);
  }
  const faces: number[][] = [], uvFaces: number[][] = [];
  let q = 0;
  const stride = a.faceVerts.length / a.faceSizes.length;
  a.faceSizes.forEach((n: number, f: number) => {
    q = f * stride;
    const face = Array.from(a.faceVerts.subarray(q, q + n));
    if (hidden && face.every((v) => hidden.has(a.refs[v * 3]))) return;
    faces.push(face); uvFaces.push(Array.from(a.faceUVs.subarray(q, q + n)));
  });
  return { positions, skin, faces, uvFaces, uvs: a.uvs, deleted: Array.from(a.deleteVerts ?? []) };
}

function body(hidden: Set<number>): Part {
  const { faceVerts, faceUVs, uvs, regions } = base.arrays;
  const positions: Vector3[] = [], skin: Influence[] = [], faces: number[][] = [], uvFaces: number[][] = [];
  for (let v = 0; v < 13380; v++) { positions.push(toMetres(new Vector3(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]))); skin.push(influences(v)); }
  // Sleeves cover the upper arms completely; dropping them avoids skin poking through at the shoulder.
  const sleeve = [BONES.indexOf('upperarm01.L'), BONES.indexOf('upperarm01.R')];
  const covered = (v: number) => hidden.has(v) || (hidden.size > 0 && sleeve.some((b) => (skin[v].get(b) ?? 0) > 0.2));
  for (let f = 0; f < faceVerts.length; f += 4) {
    const face = Array.from(faceVerts.subarray(f, f + 4));
    if (face.some((v) => v >= 13380 || regions[v] === 255) || face.some(covered)) continue;
    faces.push(face); uvFaces.push(Array.from(faceUVs.subarray(f, f + 4)));
  }
  return { positions, skin, faces, uvFaces, uvs };
}

/** Lets the robe skirt hang from the hips instead of clinging to each leg. */
function drapeSkirt(part: Part) {
  const hip = J('upperleg01.L').y, knee = J('lowerleg01.L').y, slot = (n: string) => BONES.indexOf(n);
  const hands = [slot('wrist.L'), slot('wrist.R'), slot('lowerarm01.L'), slot('lowerarm01.R'), slot('upperarm01.L'), slot('upperarm01.R')];
  part.positions.forEach((p, i) => {
    if (p.y > hip + 0.02 || hands.some((h) => (part.skin[i].get(h) ?? 0) > 0.05)) return;
    // Flare the hem so boots stay inside during a stride.
    const flare = 1 + 0.2 * smoothstep(knee + 0.1, 0.08, p.y);
    p.x *= flare; p.z = (p.z - 0.01) * (flare + 0.06 * (flare - 1)) + 0.01;
    const down = smoothstep(hip + 0.02, hip - 0.32, p.y);
    const left = smoothstep(-0.16, 0.16, p.x), shin = smoothstep(knee + 0.12, 0.05, p.y) * 0.88;
    const w: Influence = new Map([[slot('root'), 1 - down * 0.86]]);
    for (const [s, share] of [['L', left], ['R', 1 - left]] as const) {
      w.set(slot(`upperleg01.${s}`), down * 0.86 * share * (1 - shin));
      w.set(slot(`lowerleg01.${s}`), down * 0.86 * share * shin);
    }
    part.skin[i] = w;
  });
}

function addPart(doc: Document, name: string, part: Part, material: Material) {
  const normals = part.positions.map(() => new Vector3());
  const e1 = new Vector3(), e2 = new Vector3();
  for (const f of part.faces) {
    for (let k = 1; k < f.length - 1; k++) {
      e1.subVectors(part.positions[f[k]], part.positions[f[0]]); e2.subVectors(part.positions[f[k + 1]], part.positions[f[0]]);
      const n = e1.cross(e2);
      for (const v of [f[0], f[k], f[k + 1]]) normals[v].add(n);
    }
  }
  const remap = new Map<string, number>();
  const P: number[] = [], N: number[] = [], T: number[] = [], JO: number[] = [], W: number[] = [], I: number[] = [];
  const corner = (v: number, t: number) => {
    const key = `${v}/${t}`;
    let id = remap.get(key);
    if (id !== undefined) return id;
    id = P.length / 3; remap.set(key, id);
    P.push(...part.positions[v].toArray()); N.push(...normals[v].normalize().toArray()); T.push(part.uvs[t * 2], 1 - part.uvs[t * 2 + 1]);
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
  console.log(name, I.length / 3, 'tris');
  return doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
}

// ---- Locomotion -----------------------------------------------------------------------------------------------
const DOWN = new Vector3(0, -1, 0);
interface Pose { hips: Vector3; hipsRot: Euler; chest: Euler; head: Euler; feet: { target: Vector3; pitch: number }[]; arms: { swing: number; out: number; bend: number }[] }

function solve(pose: Pose): { rotations: Map<string, Quaternion>; hips: Vector3 } {
  const world = new Map<string, Quaternion>();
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
    const to = ankle.clone().sub(hip);
    const d = Math.min(to.length(), (l1 + l2) * 0.999);
    to.normalize();
    const forward = new Vector3(0, 0, 1).addScaledVector(to, -to.z).normalize();
    const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
    const upper = to.clone().multiplyScalar(Math.cos(a)).addScaledVector(forward, Math.sin(a));
    const lower = to.clone().multiplyScalar(d).addScaledVector(upper, -l1).normalize();
    world.set(thigh, new Quaternion().setFromUnitVectors(restThigh.normalize(), upper));
    world.set(shin, new Quaternion().setFromUnitVectors(restShin.normalize(), lower));
    world.set(foot, q(new Euler(pose.feet[i].pitch, 0, 0)));

    const side = i === 0 ? 1 : -1, arm = pose.arms[i];
    const up = `upperarm01.${s}`, low = `lowerarm01.${s}`, hand = `wrist.${s}`;
    const restUp = J(low).clone().sub(J(up)).normalize(), restLow = J(hand).clone().sub(J(low)).normalize();
    const dirUp = DOWN.clone().applyEuler(new Euler(-arm.swing, 0, side * arm.out, 'ZXY')).applyQuaternion(chest);
    const dirLow = DOWN.clone().applyEuler(new Euler(-arm.swing - arm.bend, 0, side * (arm.out * 0.3 - arm.bend * 0.12), 'ZXY')).applyQuaternion(chest);
    world.set(`clavicle.${s}`, chest.clone().multiply(rest.identity()));
    world.set(up, new Quaternion().setFromUnitVectors(restUp, dirUp));
    world.set(low, new Quaternion().setFromUnitVectors(restLow, dirLow));
    world.set(hand, new Quaternion().setFromUnitVectors(restLow, dirLow));
  });
  const rotations = new Map<string, Quaternion>();
  for (const name of BONES) {
    const parent = KEEP[name];
    rotations.set(name, parent ? world.get(parent)!.clone().invert().multiply(world.get(name)!) : world.get(name)!.clone());
  }
  return { rotations, hips };
}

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
interface Clip { name: string; duration: number; pose(t: number): Pose }
const clips: Clip[] = [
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
  {
    name: 'walk', duration: 1,
    pose(t) {
      const w = t * TAU, swing = Math.cos(w);
      return {
        hips: new Vector3(0.016 * Math.sin(w), -0.052 - 0.02 * Math.cos(w * 2), 0), hipsRot: new Euler(0.03, -0.1 * swing, 0.03 * Math.sin(w)),
        chest: new Euler(0.05, 0.1 * swing, 0), head: new Euler(0.03, 0, 0),
        feet: [footPath(t, 0.88, 0.58, 0.1, 0.25), footPath(t + 0.5, 0.88, 0.58, 0.1, 0.25)],
        arms: [{ swing: -0.34 * swing + 0.02, out: 0.15, bend: 0.3 - 0.12 * swing }, { swing: 0.34 * swing + 0.02, out: 0.15, bend: 0.3 + 0.12 * swing }],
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
];

async function dyedRobe(): Promise<sharp.Sharp> {
  // The neutral cloth map is brightest on collar, cuffs and sash: map that to jade-white silk and deep teal.
  const { data, info } = await sharp(DATA + 'textures/outfit_mindfront_kimono_dye.jpg').removeAlpha().toColourspace('srgb').resize(1024, 1024).raw().toBuffer({ resolveWithObject: true });
  const panel = [206, 214, 204], trim = [38, 82, 80];
  for (let i = 0; i < data.length; i += info.channels) {
    const l = data[i] / 255, t = 1 - smoothstep(0.96, 0.985, l);
    for (let c = 0; c < 3; c++) data[i + c] = clamp(lerp(trim[c], panel[c], t), 0, 255);
  }
  return sharp(data, { raw: info });
}

const doc = createDocument();
const kimono = proxy('outfit_mindfront_kimono');
drapeSkirt(kimono);
const shoes = proxy('shoes_shoes03');
const hidden = new Set([...kimono.deleted, ...shoes.deleted]);

const tex = (name: string, size = 1024, edit?: (s: sharp.Sharp) => sharp.Sharp) => loadTexture(doc, name, `${DATA}textures/${name}`, size, edit);
const robe = doc.createMaterial('robe').setRoughnessFactor(0.78).setMetallicFactor(0).setDoubleSided(true)
  .setNormalTexture(await tex('outfit_mindfront_kimono_normal.jpg')).setNormalScale(1.4);
robe.setBaseColorTexture(doc.createTexture('robe_color').setMimeType('image/webp')
  .setImage(new Uint8Array(await (await dyedRobe()).webp({ quality: 88 }).toBuffer())));
const skin = doc.createMaterial('skin').setRoughnessFactor(0.55).setMetallicFactor(0).setBaseColorTexture(await tex('skin_young_asian_male.jpg'));
const leather = doc.createMaterial('shoes').setRoughnessFactor(0.7).setMetallicFactor(0).setBaseColorTexture(await tex('outfit_shoes03.jpg', 256));
const HAIR = process.env.JSV_HAIR ?? 'ponytail01';
const hair = doc.createMaterial('hair').setRoughnessFactor(0.5).setMetallicFactor(0).setDoubleSided(true).setAlphaMode('MASK').setAlphaCutoff(0.45)
  .setBaseColorFactor([0.13, 0.12, 0.14, 1]).setBaseColorTexture(await tex(`hair_${HAIR}.png`));
const catalog = JSON.parse(readFileSync(DATA + 'catalog.json', 'utf8'));
const diffuse = (group: string, id: string) => catalog[group].find((x: { id: string }) => x.id === id).material.diffuse as string;
const eyes = doc.createMaterial('eyes').setRoughnessFactor(0.15).setMetallicFactor(0).setBaseColorTexture(await tex(diffuse('eyes', 'darkbrown'), 256));
const brows = doc.createMaterial('brows').setRoughnessFactor(0.8).setMetallicFactor(0).setAlphaMode('MASK').setAlphaCutoff(0.35).setDoubleSided(true)
  .setBaseColorTexture(await tex(diffuse('eyebrows', 'eyebrow001'), 256)).setBaseColorFactor([0.2, 0.18, 0.18, 1]);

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
const rig = doc.createSkin('rig').setSkeleton(nodes.get('root')!)
  .setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(ibm)).setBuffer(buffer));
for (const name of BONES) rig.addJoint(nodes.get(name)!);
const actor = doc.createNode('cultivator').addChild(nodes.get('root')!);
doc.getRoot().listScenes()[0].addChild(actor);
for (const [name, part, material] of [
  ['robe', kimono, robe], ['body', body(hidden), skin], ['hair', proxy(`hair_${HAIR}`), hair], ['shoes', shoes, leather],
  ['eyes', proxy('eyes_low-poly'), eyes], ['brows', proxy('eyebrows_eyebrow001'), brows],
] as const) actor.addChild(addPart(doc, name, part, material).setSkin(rig));

for (const clip of clips) {
  const animation = doc.createAnimation(clip.name), frames = Math.round(clip.duration * 30);
  const times = Float32Array.from({ length: frames + 1 }, (_, i) => (i / frames) * clip.duration);
  const input = doc.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer);
  const solved = Array.from({ length: frames + 1 }, (_, i) => solve(clip.pose(i / frames)));
  const track = (node: Node, path: 'rotation' | 'translation', type: 'VEC3' | 'VEC4', values: number[]) => {
    const sampler = doc.createAnimationSampler().setInput(input).setInterpolation(AnimationSampler.Interpolation.LINEAR)
      .setOutput(doc.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer));
    animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  };
  track(nodes.get('root')!, 'translation', 'VEC3', solved.flatMap((s) => s.hips.toArray()));
  for (const name of BONES) {
    let last: Quaternion | null = null;
    track(nodes.get(name)!, 'rotation', 'VEC4', solved.flatMap((s) => {
      const q = s.rotations.get(name)!.normalize();
      if (last && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      last = q;
      return q.toArray();
    }));
  }
}
console.log('height', Math.max(...body(new Set()).positions.map((p) => p.y)).toFixed(3), 'hip', J('upperleg01.L').y.toFixed(2));
await writeGLB(doc, 'cultivator.glb', false);
