/**
 * Prepares the playable characters.
 *   node tools/bake/cast.ts <folder with the source GLBs>
 * Heroes are written in a full and a phone version. The fox, baked by fox.ts, borrows the clips she lacks and is compressed in place.
 */
import { Accessor, NodeIO, type Document, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { cloneDocument, dedup, prune, reorder, resample, simplify, textureCompress, weld, quantize } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { AnimationMixer, Group, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { AnimationClip, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { HEROES } from '../../src/shared/roster.ts';

const [SRC, ...only] = process.argv.slice(2);
if (!SRC || !existsSync(SRC)) throw new Error('Pass the folder with the source GLBs');
const MODELS = new URL('../../public/assets/models/', import.meta.url).pathname, OUT = `${MODELS}heroes/`;
for (const folder of [OUT, `${MODELS}weapons`]) mkdirSync(folder, { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const triangles = (doc: Document) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices()!.getCount() / 3, 0);

async function pack(doc: Document, file: string, position = 14): Promise<void> {
  await doc.transform(dedup(), prune({ keepAttributes: true, keepLeaves: true }), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: position, quantizeNormal: 10, quantizeTexcoord: 13, quantizeWeight: 8 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(file, doc);
  console.log(file.slice(MODELS.length), Math.round(triangles(doc)), 'triangles');
}

/** Clips every body needs for work, water, flight and riding. */
const BORROWED = ['mine', 'swim', 'tread', 'fly', 'ride', 'meditate', 'hit', 'death', 'interact', 'roll', 'climb', 'combat', 'shoot', 'thrust'];
/** Fox bone, its parent, and the source bones whose line it follows. */
const LIMBS: [bone: string, child: string, from: string, to: string][] = [
  ...(['L', 'R'] as const).flatMap((s): [string, string, string, string][] => [
    [`clavicle_${s}`, `upperarm01_${s}`, `clavicle.${s}`, `upperarm.${s}`], [`upperarm01_${s}`, `lowerarm01_${s}`, `upperarm.${s}`, `forearm.${s}`], [`lowerarm01_${s}`, `wrist_${s}`, `forearm.${s}`, `hand.${s}`],
    [`wrist_${s}`, `finger3-1_${s}`, `hand.${s}`, `fingers1.${s}`], [`upperleg01_${s}`, `lowerleg01_${s}`, `thigh.${s}`, `shin.${s}`], [`lowerleg01_${s}`, `foot_${s}`, `shin.${s}`, `foot.${s}`],
  ]),
];

/** Rebuilds a skeleton as plain objects, keeping the node names of the file. */
function skeleton(doc: Document): { root: Group; get: (name: string) => Object3D } {
  const names = new Map<string, Object3D>(), build = (node: Node): Object3D => {
    const o = new Object3D();
    o.name = node.getName();
    o.position.fromArray(node.getTranslation()); o.quaternion.fromArray(node.getRotation()); o.scale.fromArray(node.getScale());
    names.set(o.name, o);
    for (const child of node.listChildren()) o.add(build(child));
    return o;
  };
  const root = new Group();
  for (const node of doc.getRoot().listScenes()[0].listChildren()) root.add(build(node));
  root.updateMatrixWorld(true);
  return { root, get: (name) => { const o = names.get(name); if (!o) throw new Error(`No node ${name}`); return o; } };
}

/** Quantised keys come back as floats. */
const values = (a: Accessor) => { const n = a.getElementSize(), out = new Float32Array(a.getCount() * n), el: number[] = []; for (let i = 0; i < a.getCount(); i++) out.set(a.getElement(i, el), i * n); return out; };

function clip(doc: Document, name: string): AnimationClip {
  const animation = doc.getRoot().listAnimations().find((a) => a.getName() === name)!;
  const tracks = animation.listChannels().filter((c) => c.getTargetPath() !== 'scale').map((c) => {
    const node = c.getTargetNode()!.getName().replace(/\./g, ''), times = values(c.getSampler()!.getInput()!), keys = values(c.getSampler()!.getOutput()!);
    return c.getTargetPath() === 'rotation' ? new QuaternionKeyframeTrack(`${node}.quaternion`, times, keys) : new VectorKeyframeTrack(`${node}.position`, times, keys);
  });
  return new AnimationClip(name, -1, tracks);
}

/** Carries clips over to the fox by body frame for the trunk and by bone direction for the limbs. */
function borrow(fox: Document, source: Document): void {
  const s = skeleton(source), f = skeleton(fox), at = (get: (n: string) => Object3D, n: string) => get(n).getWorldPosition(new Vector3());
  const frame = (get: (n: string) => Object3D, left: string, right: string, low: string, high: string) => {
    const x = at(get, left).sub(at(get, right)).normalize(), y = at(get, high).sub(at(get, low)), z = x.clone().cross(y).normalize();
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z));
  };
  const rest = new Map<string, Vector3>();
  f.root.traverse((o) => { rest.set(o.name, o.position.clone()); });
  const dir = new Map(LIMBS.map(([bone, child]) => [bone, at(f.get, child).sub(at(f.get, bone)).normalize()]));
  const hipRest = frame(f.get, 'upperleg01_L', 'upperleg01_R', 'root', 'spine01'), chestRest = frame(f.get, 'upperarm01_L', 'upperarm01_R', 'spine03', 'neck01');
  s.root.traverse((o) => { o.name = o.name.replace(/\./g, ''); });
  const mixer = new AnimationMixer(s.root), pose = (c: AnimationClip, t: number) => { mixer.stopAllAction(); mixer.clipAction(c).play(); mixer.setTime(t); s.root.updateMatrixWorld(true); };
  const world = (n: string) => s.get(n).getWorldQuaternion(new Quaternion());
  pose(clip(source, 'idle'), 0.01);
  const still = { head: world('head'), hips: at(s.get, 'hips'), feet: { L: world('foot.L'), R: world('foot.R') } }, size = at(f.get, 'root').y / still.hips.y;
  const buffer = fox.getRoot().listBuffers()[0], nodes = new Map(fox.getRoot().listNodes().map((n) => [n.getName(), n]));
  for (const name of BORROWED) {
    const c = clip(source, name), steps = Math.max(2, Math.round(c.duration * 24)), times = Float32Array.from({ length: steps + 1 }, (_, i) => (i / steps) * c.duration);
    const turns = new Map<string, number[]>(), move: number[] = [];
    for (const t of times) {
      pose(c, Math.min(t, c.duration - 1e-3));
      const own = new Map<string, Quaternion>(), set = (bone: string, q: Quaternion) => {
        const parent = own.get(f.get(bone).parent!.name) ?? new Quaternion(), local = parent.clone().invert().multiply(q), list = turns.get(bone) ?? [];
        // Neighbouring keys stay on the same side of the sphere.
        const last = list.length ? new Quaternion().fromArray(list, list.length - 4) : local;
        if (last.dot(local) < 0) local.set(-local.x, -local.y, -local.z, -local.w);
        list.push(...local.toArray());
        turns.set(bone, list); own.set(bone, q);
      };
      const hips = frame(s.get, 'thigh.L', 'thigh.R', 'hips', 'chest').multiply(hipRest.clone().invert()), chest = frame(s.get, 'upperarm.L', 'upperarm.R', 'chest', 'neck').multiply(chestRest.clone().invert());
      set('root', hips);
      set('spine05', hips.clone().slerp(chest, 0.25)); set('spine03', hips.clone().slerp(chest, 0.65)); set('spine01', chest);
      const head = world('head').multiply(still.head.clone().invert());
      set('neck01', chest.clone().slerp(head, 0.5)); set('head', head);
      for (const [bone, , from, to] of LIMBS) {
        const parent = own.get(f.get(bone).parent!.name)!, goal = at(s.get, to).sub(at(s.get, from)).normalize(), now = dir.get(bone)!.clone().applyQuaternion(parent);
        set(bone, new Quaternion().setFromUnitVectors(now, goal).multiply(parent));
      }
      for (const side of ['L', 'R'] as const) set(`foot_${side}`, world(`foot.${side}`).multiply(still.feet[side].clone().invert()));
      const shift = at(s.get, 'hips').sub(still.hips).multiplyScalar(size);
      move.push(...rest.get('root')!.clone().add(shift).toArray());
    }
    fox.getRoot().listAnimations().find((a) => a.getName() === name)?.dispose();
    const animation = fox.createAnimation(name), input = fox.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer);
    const channel = (bone: string, path: 'rotation' | 'translation', data: number[]) => {
      const sampler = fox.createAnimationSampler().setInput(input).setOutput(fox.createAccessor().setType(path === 'rotation' ? 'VEC4' : 'VEC3').setArray(Float32Array.from(data)).setBuffer(buffer));
      animation.addSampler(sampler).addChannel(fox.createAnimationChannel().setTargetNode(nodes.get(bone)!).setTargetPath(path).setSampler(sampler));
    };
    for (const [bone, data] of turns) channel(bone, 'rotation', data);
    channel('root', 'translation', move);
  }
}

/** Moves the weapon modelled into a hand onto a bone of its own, so it can be put away. Everything beyond reach of the fist belongs to it. */
function split(doc: Document, side: 'L' | 'R', name: string, reach: number, core = 0): void {
  const skin = doc.getRoot().listSkins()[0], joints = skin.listJoints(), index = joints.findIndex((j) => j.getName() === `hand.${side}`), hand = joints[index], bind = skin.getInverseBindMatrices()!;
  const inverse = joints.map((_, i) => bind.getElement(i, []) as number[]), bone = doc.createNode(name), slot = joints.length;
  hand.addChild(bone);
  skin.addJoint(bone);
  bind.setArray(Float32Array.from([...inverse, inverse[index]].flat())).setNormalized(false);
  const s = skeleton(doc), palm = s.get(`hand.${side}`).getWorldPosition(new Vector3()), fist = s.get(`fingers1.${side}`).getWorldPosition(new Vector3()).lerp(palm, 0.2), own = new Set(joints.flatMap((j, i) => (new RegExp(`^(hand|fingers\\d|thumb\\d|forearm)\\.${side}$`).test(j.getName()) ? [i] : [])));
  const toBind = new Matrix4().fromArray(s.get(`hand.${side}`).matrixWorld.elements).multiply(new Matrix4().fromArray(inverse[index]));
  // The shaft inside the fist: whatever hugs the line through everything outside it.
  const beyond: Vector3[] = [], middle = new Vector3(), line = new Vector3(0.31, 0.83, 0.47);
  if (core) {
    for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
      const place = prim.getAttribute('POSITION')!, j = prim.getAttribute('JOINTS_0')!, w = prim.getAttribute('WEIGHTS_0')!;
      for (let i = 0; i < j.getCount(); i++) { const b = w.getElement(i, []), at = new Vector3().fromArray(place.getElement(i, [])).applyMatrix4(toBind); if (j.getElement(i, [])[b.indexOf(Math.max(...b))] === index && at.distanceTo(fist) > reach) beyond.push(at); }
    }
    for (const p of beyond) middle.addScaledVector(p, 1 / beyond.length);
    for (let k = 0; k < 40; k++) { const sum = new Vector3(); for (const p of beyond) { const d = p.clone().sub(middle); sum.addScaledVector(d, d.dot(line)); } line.copy(sum.normalize()); }
  }
  const hugs = (p: Vector3) => core > 0 && p.clone().sub(middle).addScaledVector(line, -p.clone().sub(middle).dot(line)).length() < core;
  let moved = 0;
  for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    const place = prim.getAttribute('POSITION')!, j = prim.getAttribute('JOINTS_0')!, w = prim.getAttribute('WEIGHTS_0')!, jv = Uint16Array.from({ length: j.getCount() * 4 }), wv = new Float32Array(w.getCount() * 4), a: number[] = [], b: number[] = [], p: number[] = [], v = new Vector3();
    for (let i = 0; i < j.getCount(); i++) {
      j.getElement(i, a); w.getElement(i, b); place.getElement(i, p);
      const best = a[b.indexOf(Math.max(...b))], far = v.fromArray(p).applyMatrix4(toBind).distanceTo(fist) > reach || hugs(v);
      const mine = far && own.has(best) && !joints[best].getName().startsWith('forearm');
      jv.set(mine ? [slot, 0, 0, 0] : a, i * 4); wv.set(mine ? [1, 0, 0, 0] : b, i * 4);
      if (mine) moved++;
    }
    j.setArray(jv).setNormalized(false); w.setArray(wv).setNormalized(false);
  }
  console.log('  weapon', name, moved, 'vertices');
}
const MODELLED: Partial<Record<string, [side: 'L' | 'R', name: string, reach: number, core?: number][]>> = { thragmor: [['R', 'held', 0.17]], assassin: [['R', 'held', 0.095], ['L', 'heldL', 0.095]], midnight: [['R', 'held', 0.11, 0.021]] };

/** Hero weapons that go against the thumb in the source pose, such as a sword held point down. */
const TURNED = new Set(['wyrm', 'swordsman', 'assassin', 'thragmor']);
/** Bone, and how far along the shaft another hand takes hold, from the end behind the grip; null keeps the owner's hold. */
const ARMS: Partial<Record<string, [bone: string, hold: number | null]>> = { swordsman: ['blade', 0.13], maiden: ['bow', null], fenwillow: ['held', 0.45], exorcist: ['held', 0.42], assassin: ['held', null], paladin: ['held', 0.3], thragmor: ['held', 0.3], durnhelm: ['held', 0.45], wyrm: ['held', 0.12], nyxarion: ['held', 0.3], midnight: ['held', 0.16] };

/** Copies a hero's weapon into a file of its own: origin in the palm, +Y towards the head, edge along +Z, metres. */
async function forge(doc: Document, id: string, scale: number): Promise<void> {
  const [bone, hold] = ARMS[id]!, holders = doc.getRoot().listNodes().filter((n) => n.getMesh() && n.getSkin()?.listJoints().some((j) => j.getName() === bone)), holder = holders[holders.length - 1], which = doc.getRoot().listMeshes().indexOf(holder.getMesh()!), skin = holder.getSkin()!, joints = skin.listJoints(), slot = joints.findIndex((j) => j.getName() === bone), bind = skin.getInverseBindMatrices()!;
  const s = skeleton(doc), name = (n: string) => n.replace(/\./g, ''), at = (n: string) => s.get(n).getWorldPosition(new Vector3());
  s.root.traverse((o) => { o.name = name(o.name); });
  const mixer = new AnimationMixer(s.root);
  mixer.clipAction(clip(doc, 'idle')).play();
  mixer.setTime(0.01);
  s.root.updateMatrixWorld(true);
  const side = s.get(bone).parent!.name.endsWith('L') ? 'L' : 'R', wrist = at(`hand.${side}`), knuckle = at(`fingers1.${side}`), ahead = knuckle.clone().sub(wrist).normalize(), thumb = at(`thumb2.${side}`).sub(wrist), palm = wrist.clone().lerp(knuckle, 0.95);
  thumb.addScaledVector(ahead, -thumb.dot(ahead)).normalize();
  const world = s.get(bone).matrixWorld.clone().multiply(new Matrix4().fromArray(bind.getElement(slot, [])));
  const place: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [], seen = new Map<number, number>(), prim = holder.getMesh()!.listPrimitives()[0];
  const [P, N, T, J, W] = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map((k) => prim.getAttribute(k)!), order = prim.getIndices()!, e: number[] = [], w: number[] = [];
  const owns = (i: number) => { J.getElement(i, e); W.getElement(i, w); return e[w.indexOf(Math.max(...w))] === slot; };
  for (let f = 0; f < order.getCount(); f += 3) {
    const face = [0, 1, 2].map((k) => order.getScalar(f + k));
    if (!face.every(owns)) continue;
    for (const i of face) {
      let k = seen.get(i);
      if (k === undefined) {
        seen.set(i, (k = seen.size));
        place.push(...new Vector3().fromArray(P.getElement(i, [])).applyMatrix4(world).toArray());
        normal.push(...new Vector3().fromArray(N.getElement(i, [])).transformDirection(world).toArray());
        uv.push(...T.getElement(i, []).slice(0, 2));
      }
      index.push(k);
    }
  }
  // Longest direction by power iteration, then the widest one across it.
  const n = place.length / 3, mid = new Vector3(), v = new Vector3(), points = Array.from({ length: n }, (_, i) => new Vector3().fromArray(place, i * 3));
  for (const p of points) mid.addScaledVector(p, 1 / n);
  const widest = (not?: Vector3) => {
    const d = new Vector3(0.31, 0.83, 0.47);
    for (let k = 0; k < 40; k++) { const sum = new Vector3(); for (const p of points) { v.copy(p).sub(mid); if (not) v.addScaledVector(not, -v.dot(not)); sum.addScaledVector(v, v.dot(d)); } d.copy(sum.normalize()); }
    return d;
  };
  const up = widest();
  if (up.dot(thumb) < 0 !== TURNED.has(id)) up.negate();
  const edge = widest(up);
  // The scythe is wider than its shaft is long; the shaft still leads.
  if (id === 'nyxarion') { const shaft = up.clone().multiplyScalar(-0.42).addScaledVector(edge, -0.907); edge.multiplyScalar(-0.42).addScaledVector(up, 0.907); up.copy(shaft); }
  const along = points.map((p) => v.copy(p).sub(mid).dot(up)), low = along.reduce((a, b) => Math.min(a, b)), high = along.reduce((a, b) => Math.max(a, b));
  // The heavier side of an axe is its cutting side.
  let skew = 0;
  points.forEach((p, i) => { if (along[i] > low + (high - low) * 0.6) skew += v.copy(p).sub(mid).dot(edge) ** 3; });
  if (skew < 0) edge.negate();
  const origin = hold === null ? palm.clone().sub(mid).dot(up) : low + (high - low) * hold, near = points.filter((_, i) => Math.abs(along[i] - origin) < 0.06), shaft = new Vector3();
  for (const p of near) shaft.addScaledVector(p, 1 / near.length);
  if (!near.length) shaft.copy(mid).addScaledVector(up, origin); else shaft.addScaledVector(up, origin - v.copy(shaft).sub(mid).dot(up));
  if (id === 'maiden') shaft.copy(palm);
  // A tassel and a curved blade pull these two off the middle of the shaft.
  shaft.addScaledVector(edge, -({ swordsman: 0.055, nyxarion: 0.475 }[id] ?? 0) / scale);
  const frame = new Matrix4().makeBasis(up.clone().cross(edge), up, edge).setPosition(shaft).invert();
  for (let i = 0; i < n; i++) {
    v.fromArray(place, i * 3).applyMatrix4(frame).multiplyScalar(scale).toArray(place, i * 3);
    v.fromArray(normal, i * 3).transformDirection(frame).toArray(normal, i * 3);
  }
  // The hilt was modelled only where the fist leaves it bare.
  if (id === 'midnight') {
    const first = place.length / 3, last = Array.from({ length: n }, (_, i) => i).reduce((a, b) => (place[b * 3 + 1] < place[a * 3 + 1] ? b : a)), sides = 10, radius = 0.0135;
    for (const y of [-0.16, 0.06]) for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2; place.push(Math.cos(a) * radius, y, Math.sin(a) * radius); normal.push(Math.cos(a), 0, Math.sin(a)); uv.push(uv[last * 2], uv[last * 2 + 1]); }
    for (let k = 0; k < sides; k++) { const a = first + k, b = first + ((k + 1) % sides); index.push(a, a + sides, b, b, a + sides, b + sides); }
  }
  const out = cloneDocument(doc), root = out.getRoot(), buffer = root.listBuffers()[0], mesh = root.listMeshes()[which], own = mesh.listPrimitives()[0], accessor = (type: 'VEC3' | 'VEC2', array: number[]) => out.createAccessor().setType(type).setArray(Float32Array.from(array)).setBuffer(buffer);
  for (const key of own.listSemantics()) own.setAttribute(key, null);
  own.setAttribute('POSITION', accessor('VEC3', place)).setAttribute('NORMAL', accessor('VEC3', normal)).setAttribute('TEXCOORD_0', accessor('VEC2', uv)).setIndices(out.createAccessor().setType('SCALAR').setArray(Uint32Array.from(index)).setBuffer(buffer));
  for (const x of [...root.listAnimations(), ...root.listSkins(), ...root.listScenes()[0].listChildren()]) x.dispose();
  for (const m of root.listMeshes()) if (m !== mesh) m.dispose();
  for (const m of root.listMaterials()) if (m !== own.getMaterial()) m.dispose();
  for (const x of root.listTextures()) if (!x.listParents().some((o) => o.propertyType === 'Material')) x.dispose();
  root.listScenes()[0].addChild(out.createNode(id).setMesh(mesh));
  // Only the painted patches this weapon uses stay in its texture.
  for (const texture of root.listTextures()) {
    const size = 1024, faces: string[] = [];
    for (let f = 0; f < index.length; f += 3) faces.push(`M${[0, 1, 2].map((k) => { const i = index[f + k]; return `${(((uv[i * 2] % 1) + 1) % 1 * size).toFixed(1)} ${(((uv[i * 2 + 1] % 1) + 1) % 1 * size).toFixed(1)}`; }).join('L')}Z`);
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><path d="${faces.join('')}" stroke="#fff" stroke-width="10" fill="#fff"/></svg>`);
    const kept = await sharp(texture.getImage()!).resize(size, size).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).flatten({ background: '#777' }).webp({ quality: 82 }).toBuffer();
    texture.setImage(new Uint8Array(kept)).setMimeType('image/webp');
  }
  if (index.length / 3 > 9000) await out.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 9000 / (index.length / 3), error: 0.003 }));
  await pack(out, `${MODELS}weapons/${id}.glb`);
  console.log('  length', ((high - low) * scale).toFixed(2), 'grip at', ((origin - low) / (high - low)).toFixed(2));
}

const wanted = (id: string) => !only.length || only.includes(id);
for (const { id, scale } of HEROES.filter((h) => h.id !== 'fox' && wanted(h.id))) {
  const full = await io.read(`${SRC}/${id}.glb`);
  for (const [side, name, reach, core] of MODELLED[id] ?? []) split(full, side, name, reach, core);
  if (ARMS[id]) await forge(full, id, scale ?? 1);
  const lite = cloneDocument(full);
  await full.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [2048, 2048], quality: 86 }));
  await pack(full, `${OUT}${id}.glb`);
  const ratio = Math.min(1, 52000 / triangles(lite));
  await lite.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004 }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 84 }));
  await pack(lite, `${OUT}${id}-lite.glb`);
}
if (wanted('fox')) for (const file of ['fox.glb', 'fox-lite.glb']) {
  const fox = await io.read(MODELS + file);
  borrow(fox, await io.read(`${SRC}/exorcist.glb`));
  await fox.transform(resample());
  await pack(fox, MODELS + file, 16);
}
