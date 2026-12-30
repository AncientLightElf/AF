/**
 * Prepares the Immortal Realms pack: rigged characters, folk, mounts, guardians and creatures.
 *   node tools/bake/realms.ts <folder with the extracted packs> <work folder> [ids…]
 * Folk and beasts are written to public/assets/models/cast. Playable characters go to the work folder with the bone and clip names the game
 * expects; finish them with `node tools/bake/cast.ts <work folder> <ids…>`.
 */
import { NodeIO, type Document, type Node, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, joinPrimitives, prune, quantize, reorder, resample, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { Color, Matrix4, Vector3 } from 'three';
import { CAST } from '../../src/shared/cast.ts';
import { fbm3 } from '../../src/shared/noise.ts';

const [SRC, WORK, ...only] = process.argv.slice(2);
if (!SRC || !WORK) throw new Error('Pass the folder with the packs and a work folder');
const OUT = new URL('../../public/assets/models/cast/', import.meta.url).pathname;
for (const folder of [OUT, WORK]) mkdirSync(folder, { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const HEROES: Record<string, string> = { azure: 'Azure_Disciple', midnight: 'Midnight_Blade', mirror: 'Mirror_Sage', shadow: 'Shadow_Sword_Lord', saint: 'Wandering_Swordsaint' };
const BONES: Record<string, string> = { leftHand: 'hand.L', rightHand: 'hand.R', leftLowerArm: 'forearm.L', rightLowerArm: 'forearm.R', leftUpperArm: 'upperarm.L', rightUpperArm: 'upperarm.R' };
const CLIPS: Record<string, string> = { punch: 'cross', draw: 'shoot', gather: 'interact', block: 'guard', angle: 'fish' };

const matrix = (node: Node) => new Matrix4().fromArray(node.getWorldMatrix());
/** Joint that moves each vertex most. */
function owners(prim: Primitive): Uint16Array {
  const j = prim.getAttribute('JOINTS_0')!, w = prim.getAttribute('WEIGHTS_0')!, a: number[] = [], b: number[] = [];
  return Uint16Array.from({ length: j.getCount() }, (_, i) => { j.getElement(i, a); w.getElement(i, b); return a[b.indexOf(Math.max(...b))]; });
}

function adopt(doc: Document): void {
  const root = doc.getRoot();
  // The pack has no finger bones; the grip needs to know where the fist closes and where the thumb is.
  for (const side of ['L', 'R'] as const) {
    const hand = root.listNodes().find((n) => n.getName() === (side === 'L' ? 'leftHand' : 'rightHand'))!, joints = root.listSkins()[0].listJoints(), index = joints.indexOf(hand), wrist = new Vector3().setFromMatrixPosition(matrix(hand));
    const reach: Vector3[] = [], toWorld = matrix(hand).multiply(new Matrix4().fromArray(root.listSkins()[0].getInverseBindMatrices()!.getElement(index, [])));
    for (const prim of root.listMeshes().flatMap((m) => m.listPrimitives())) {
      const p = prim.getAttribute('POSITION')!;
      owners(prim).forEach((o, i) => { if (o === index) { const v = new Vector3().fromArray(p.getElement(i, [])).applyMatrix4(toWorld); if (v.distanceTo(wrist) < 0.2) reach.push(v); } });
    }
    const far = reach.sort((a, b) => b.distanceTo(wrist) - a.distanceTo(wrist)).slice(0, Math.ceil(reach.length * 0.12)), tip = far.reduce((s, v) => s.addScaledVector(v, 1 / far.length), new Vector3());
    const ahead = tip.sub(wrist).normalize(), front = new Vector3(0, 0, 1), inverse = matrix(hand).invert();
    front.addScaledVector(ahead, -front.dot(ahead)).normalize();
    for (const [name, at] of [['fingers1', wrist.clone().addScaledVector(ahead, 0.088)], ['thumb2', wrist.clone().addScaledVector(ahead, 0.05).addScaledVector(front, 0.05)]] as const) hand.addChild(doc.createNode(`${name}.${side}`).setTranslation(at.clone().applyMatrix4(inverse).toArray()));
  }
  for (const node of root.listNodes()) node.setName(BONES[node.getName()] ?? node.getName());
  for (const clip of root.listAnimations()) clip.setName(CLIPS[clip.getName()] ?? clip.getName());
}

type Part = 'skin' | 'eye' | 'brow' | 'hair' | 'robe' | 'accent' | 'trim' | 'gold' | 'steel' | 'wood' | 'leather' | 'paper' | 'ink' | 'glass' | 'knot';
const METAL = new Set<Part>(['gold', 'steel']);
const FACE: Part[] = ['skin', 'eye', 'brow', 'brow', 'brow'];
/** What each piece of the unpainted folk is made of, in the order of the file. */
const PARTS: Record<string, Part[]> = {
  JadeRiver_spirit_merchant: [...FACE, 'skin', 'hair', 'robe', 'trim', 'leather', 'leather', 'knot', 'gold', 'accent', 'wood', 'glass'],
  JadeRiver_scholar: [...FACE, 'skin', 'hair', 'robe', 'trim', 'leather', 'leather', 'knot', 'gold', 'accent', 'wood', 'glass'],
  JadeRiver_yunxiu: [...FACE, 'gold', 'hair', 'robe', 'trim', 'leather', 'knot', 'gold', 'accent', 'accent', 'wood'],
  JadeRiver_herbalist: [...FACE, 'skin', 'hair', 'robe', 'trim', 'leather', 'leather', 'knot'],
  Wandering_Merchant_Mesh: [...FACE, 'skin', 'hair', 'robe', 'trim', 'leather', 'leather', 'knot', 'gold', 'accent', 'wood', 'glass'],
  Stele_Ascetic_Mesh: [...FACE, 'skin', 'trim', 'hair', 'robe', 'leather', 'leather', 'knot', 'gold', 'accent', 'wood', 'steel'],
  QL_TripoHead: ['skin', 'trim'], QL_Body: ['skin', 'robe', 'leather'], QL_Hair: ['hair'], QL_Outfit: ['robe', 'gold', 'accent', 'accent', 'gold'], QL_Gear: ['leather', 'gold', 'knot'],
  Jian: ['wood', 'gold', 'steel', 'steel'],
};
const HANDS = (count: number, scarf: boolean): Part[] => (count === 9 ? ['skin', 'skin', 'leather', 'trim', 'leather', 'gold', 'paper', 'ink', 'trim'] : ['skin', 'skin', 'leather', 'trim', 'leather', scarf ? 'accent' : 'gold', 'trim', 'trim']);

interface Dye { robe: number; legs: number; accent: number; hair: number; skin: number; hat?: number }
const DYES: Record<string, Dye> = {
  Qinglan_Traveler: { robe: 0x4f8f86, legs: 0x3a4650, accent: 0xd8d2bd, hair: 0x1d1a1c, skin: 0xe3b18e }, Wandering_Merchant: { robe: 0x8a5a34, legs: 0x3f3a36, accent: 0x9a2f28, hair: 0x2a211c, skin: 0xd9a27c, hat: 0xc9a862 },
  Stele_Ascetic: { robe: 0x6f7a5a, legs: 0x4a473e, accent: 0x2f4d63, hair: 0xb9b4ab, skin: 0xcf9a74 }, Tomb_Raider: { robe: 0x3c3547, legs: 0x26242c, accent: 0xa5522a, hair: 0x15131a, skin: 0xe0ad8c },
  Array_Binder: { robe: 0x2f4f86, legs: 0x262e45, accent: 0xd9d3c0, hair: 0x18161a, skin: 0xe0ad8a }, Talisman_Trapper: { robe: 0xa9772c, legs: 0x453a30, accent: 0xc8b98f, hair: 0x241c18, skin: 0xd39c76 },
  Bamboo_Bandit: { robe: 0x4a5a38, legs: 0x33372c, accent: 0x7a2a24, hair: 0x1b1816, skin: 0xcb946d, hat: 0xb99a58 }, Twin_Raider: { robe: 0x6e2a2c, legs: 0x2a2526, accent: 0x2d2a30, hair: 0x15131a, skin: 0xd8a27e, hat: 0x5a4a34 },
  Mine_Reaver: { robe: 0x5b5148, legs: 0x36302c, accent: 0xb5822e, hair: 0x2a211c, skin: 0xc58c66, hat: 0x7a6338 },
};
const TINTS = { trim: 0xc9bfa6, gold: 0xc99a3f, steel: 0xc4ced4, wood: 0x6a4426, leather: 0x5a3a24, paper: 0xe6dcc0, ink: 0x9c2a22, glass: 0xffb45a, knot: 0xb4262a, brow: 0x1c1512 } satisfies Partial<Record<Part, number>>;

const lin = (hex: number) => new Color().setHex(hex);
/** Dyes an unpainted model vertex by vertex and gives metal and lamps materials of their own. */
function paint(doc: Document, name: string): void {
  const root = doc.getRoot(), buffer = root.listBuffers()[0], dye = DYES[name], matt = doc.createMaterial(name).setDoubleSided(true).setRoughnessFactor(0.82).setMetallicFactor(0);
  const metal = doc.createMaterial(`${name}_metal`).setDoubleSided(true).setRoughnessFactor(0.36).setMetallicFactor(0.75), lamp = doc.createMaterial(`${name}_lamp`).setDoubleSided(true).setRoughnessFactor(0.5).setMetallicFactor(0).setEmissiveFactor([1, 0.42, 0.12]);
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const prims = mesh.listPrimitives(), joints = node.getSkin()!.listJoints().map((j) => j.getName()), scarf = name !== 'Tomb_Raider', parts = mesh.getName().startsWith('Hands') ? HANDS(prims.length, scarf) : PARTS[mesh.getName()];
    prims.forEach((prim, k) => {
      const place = prim.getAttribute('POSITION')!, normal = prim.getAttribute('NORMAL')!, bone = owners(prim), count = place.getCount(), colour = new Float32Array(count * 3), p = [0, 0, 0], n = [0, 0, 0], part = parts?.[k] ?? 'robe';
      // Pieces that touch are one thing: a hat, a boot, a robe.
      const group = Array.from({ length: count }, (_, i) => i), find = (i: number): number => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; }, seen = new Map<string, number>(), order = prim.getIndices()!;
      for (let i = 0; i < count; i++) { const key = place.getElement(i, p).map((v) => v.toFixed(4)).join(), same = seen.get(key); if (same === undefined) seen.set(key, i); else group[find(i)] = find(same); }
      for (let i = 0; i < order.getCount(); i += 3) { const a = find(order.getScalar(i)); group[find(order.getScalar(i + 1))] = a; group[find(order.getScalar(i + 2))] = a; }
      const whole = new Map<number, { low: number; high: number; head: number; n: number; mid: number[] }>();
      for (let i = 0; i < count; i++) {
        place.getElement(i, p);
        const g = whole.get(find(i)) ?? { low: 9, high: -9, head: 0, n: 0, mid: [0, 0, 0] };
        whole.set(find(i), g);
        g.low = Math.min(g.low, p[1]); g.high = Math.max(g.high, p[1]); g.n++; g.mid = g.mid.map((v, a) => v + p[a]);
        if (joints[bone[i]] === 'head') g.head++;
      }
      // Folds and creases collect shadow: neighbours that rise above the surface.
      const crease = new Float32Array(count), ties = new Float32Array(count), q = [0, 0, 0];
      for (let i = 0; i < order.getCount(); i++) {
        const a = order.getScalar(i), b = order.getScalar(i % 3 === 2 ? i - 2 : i + 1);
        for (const [u, v] of [[a, b], [b, a]]) {
          place.getElement(u, p); place.getElement(v, q); normal.getElement(u, n);
          const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1;
          crease[u] += ((q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1] + (q[2] - p[2]) * n[2]) / d; ties[u]++;
        }
      }
      const shades = whole.size > 1 ? new Map([...whole.keys()].map((id, i) => [id, 0.92 + ((i * 0.618) % 1) * 0.14])) : null, c = new Color(), top = new Color();
      for (let i = 0; i < count; i++) {
        place.getElement(i, p); normal.getElement(i, n);
        const [x, y, z] = p, g = whole.get(find(i))!, joint = joints[bone[i]], grain = fbm3(x * 9, y * 9, z * 9, 3) * 0.5 + 0.5;
        if (name === 'Wood_Fiend') {
          c.copy(lin(0x5a3d26)).lerp(lin(0x8a6a44), Math.max(0, fbm3(x * 14, y * 2.2, z * 14, 3) * 0.9 + 0.3)).lerp(lin(0x5c7a2c), Math.min(1, Math.max(0, n[1] * 1.3 - 0.25 + (grain - 0.5))));
          if (joint === 'head' && z > 0.1 && n[2] > 0.5) c.lerp(lin(0x3a2616), 0.5);
        } else if (name === 'Mirror_Scribe') {
          c.copy(lin(0x2f4654)).lerp(lin(0x7f97a0), Math.min(1, Math.max(0, (y - 1.1) / 1.6 + (grain - 0.5) * 0.5)));
          if (z < -0.28 && y > 1.6) c.copy(lin(0x7a5532)).multiplyScalar(0.8 + grain * 0.4);
          if (joint === 'head') c.copy(lin(y > 2.75 ? 0xb8923f : 0xc9c2b4));
          if (/Hand/.test(joint)) c.copy(lin(0xa9a294));
        } else if (name === 'Stone_Golem_LowPoly') {
          c.copy(lin(0x4a4e4c)).lerp(lin(0x7a7468), grain).lerp(lin(0x4c6628), Math.min(1, Math.max(0, n[1] * 1.6 - 0.7 + (grain - 0.5))));
        } else if (name === 'Crane_LowPoly') c.copy(lin([0x2a2826, 0xb5281f, 0xe9e8e2, 0x4d463a, 0x1a1a1f, 0xd8c890, 0xb9bcc0, 0x1c1c22, 0xb5281f][k]));
        else if (part === 'robe') {
          const height = g.mid[1] / g.n;
          if (dye.hat !== undefined && g.head / g.n > 0.7 && height > 1.55 || (g.head / g.n > 0.7 && height > 1.6)) c.copy(lin(dye.hat ?? dye.accent)).multiplyScalar(0.86 + 0.28 * Math.abs(Math.sin(Math.atan2(x, z + (name === 'Bamboo_Bandit' ? 0.25 : 0)) * 26)));
          else if (/Foot/.test(joint) || (/LowerLeg/.test(joint) && y < 0.17)) c.copy(lin(0x2b221d));
          else if (g.high < 1.02 && g.low < 0.3) c.copy(lin(dye.legs)).multiplyScalar(y < 0.42 ? 0.82 : 1);
          else c.copy(lin(dye.robe)).multiplyScalar((shades?.get(find(i)) ?? 1) * (0.74 + 0.26 * Math.min(1, Math.max(0, (y - 0.35) / 0.6))));
          c.multiplyScalar(0.9 + grain * 0.2);
        } else if (part === 'skin') {
          c.copy(lin(dye.skin));
          if (joint === 'head') {
            const face = y / (name === 'Qinglan_Traveler' ? 1.77 : 1);
            if (name === 'Qinglan_Traveler' && (face > 0.957 || z < 0.03 || (Math.abs(x) > 0.062 && z < 0.07))) c.copy(lin(dye.hair));
          }
          c.multiplyScalar(0.96 + grain * 0.08);
        } else if (part === 'eye') {
          // White of the eye with a dark iris in the middle of each side.
          const own = [0, 0, 0]; let near = 0;
          for (let o = 0; o < count; o += 7) { place.getElement(o, n); if (Math.sign(n[0] - 0) === Math.sign(x)) { near++; own[0] += n[0]; own[1] += n[1]; } }
          c.copy(lin(Math.hypot(x - own[0] / near, y - own[1] / near) < 0.0062 ? 0x1a100c : 0xe9e4dc));
        } else if (part === 'hair') c.copy(lin(dye.hair)).multiplyScalar(0.8 + 0.5 * Math.abs(fbm3(x * 40, y * 3, z * 40, 2)));
        else if (part === 'accent') c.copy(lin(dye.accent)).multiplyScalar(0.88 + grain * 0.24);
        else c.copy(lin(TINTS[part])).multiplyScalar(0.9 + grain * 0.2);
        if (part === 'wood') c.lerp(top.copy(lin(0x8a5f38)), Math.abs(Math.sin(y * 60)) * 0.3);
        if (part !== 'eye') c.multiplyScalar(Math.min(1.25, Math.max(0.45, 1 - (crease[i] / (ties[i] || 1)) * (parts ? 0.9 : 1.6))));
        colour.set([Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b)], i * 3);
      }
      const bytes = Uint8Array.from(colour, (v) => Math.round(v * 255));
      prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setNormalized(true).setArray(bytes).setBuffer(buffer)).setMaterial(METAL.has(part) ? metal : part === 'glass' ? lamp : matt);
    });
    // One draw for each material is plenty.
    for (const material of [matt, metal, lamp]) {
      const same = mesh.listPrimitives().filter((q) => q.getMaterial() === material);
      if (same.length < 2) continue;
      mesh.addPrimitive(joinPrimitives(same));
      for (const q of same) { mesh.removePrimitive(q); q.dispose(); }
    }
  }
}

const wanted = (id: string) => !only.length || only.includes(id);
for (const [id, file] of Object.entries(HEROES).filter(([id]) => wanted(id))) {
  const doc = await io.read(`${SRC}/1-Characters/${file}.glb`);
  for (const clip of doc.getRoot().listAnimations()) clip.setName(clip.getName().toLowerCase());
  adopt(doc);
  await doc.transform(resample());
  await io.write(`${WORK}/${id}.glb`, doc);
  console.log(id, 'adopted');
}
for (const { id, source } of CAST.filter((c) => wanted(c.id))) {
  const doc = await io.read(`${SRC}/${source}.glb`), name = source.split('/')[1], root = doc.getRoot();
  for (const clip of root.listAnimations()) clip.setName(clip.getName().toLowerCase());
  if (!root.listTextures().length) paint(doc, name);
  await doc.transform(resample(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 84 }), dedup(), prune({ keepAttributes: true, keepLeaves: true }), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13, quantizeWeight: 8 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(`${OUT}${id}.glb`, doc);
  console.log(id);
}
