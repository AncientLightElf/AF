/** Bakes wind-shaped pines, broadleaf trees and shrubs with photographic bark and foliage. */
import { clamp, lerp, mulberry32 } from '../../src/shared/noise.ts';
import { add, Builder, cross, mix, mul, norm, sub, type V3 } from './geometry.ts';
import { addMesh, createDocument, loadTexture, SOURCES, writeGLB } from './gltf.ts';

const EZ = SOURCES + '_dgreenheck_ez-tree/package/src/lib/assets/';

interface Species {
  name: string; seed: number; height: number; radius: number; lean: number; branches: number; start: number;
  spread: number; rise: number; sub: number; card: number; perPad: number; flat: number; topPad: number;
}
interface Lod { cards: number; size: number; sides: number; branchSides: number; twigs: boolean; rings: number; flat?: boolean }
const LODS: Lod[] = [
  { cards: 1, size: 1, sides: 9, branchSides: 5, twigs: true, rings: 14 },
  { cards: 0.34, size: 1.6, sides: 6, branchSides: 3, twigs: false, rings: 14 },
  { cards: 0.075, size: 3.1, sides: 4, branchSides: 0, twigs: false, rings: 5, flat: true },
  { cards: 0.02, size: 5.2, sides: 3, branchSides: 0, twigs: false, rings: 3, flat: true },
];

function grow(sp: Species, lod: Lod): { wood: Builder; leaves: Builder } {
  const rnd = mulberry32(sp.seed), pick = mulberry32(sp.seed + 99);
  const wood = new Builder(), leaves = new Builder();
  const range = (a: number, b: number) => a + (b - a) * rnd();
  const leanDir = range(0, 6.28);
  const spine: V3[] = [];
  const phase = range(0, 6.28);
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const bend = sp.lean * (t * t * 0.7 + 0.3 * t) + Math.sin(t * 5.2 + phase) * sp.lean * 0.16;
    const twist = Math.cos(t * 6.4 + phase) * sp.lean * 0.17 * t;
    spine.push([
      Math.cos(leanDir) * bend - Math.sin(leanDir) * twist, t * sp.height - 0.35,
      Math.sin(leanDir) * bend + Math.cos(leanDir) * twist,
    ]);
  }
  const at = (path: V3[], t: number): V3 => {
    const f = clamp(t) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(f));
    return mix(path[i], path[i + 1], f - i);
  };
  const trunkRadius = (t: number) => sp.radius * (Math.pow(1 - t, 0.75) * 0.88 + 0.1 + 0.75 * Math.exp(-t * 26));
  const bark = (t: number): V3 => { const o = lerp(0.62, 1, clamp(t * 8)); return [o, o, o]; };
  wood.tube(Array.from({ length: lod.rings + 1 }, (_, i) => at(spine, i / lod.rings)), trunkRadius, lod.sides, 2, 0.45, bark);

  const crownCenter = at(spine, 0.72);
  const pad = (center: V3, dir: V3, size: number, amount: number) => {
    const total = Math.round(sp.perPad * amount);
    for (let c = 0; c < total; c++) {
      const a = range(0, 6.283), r = Math.sqrt(rnd()) * size, tilt = rnd(), lift = rnd(), roll = range(-0.5, 0.5), scale = range(0.75, 1.25);
      if (pick() > lod.cards) continue;
      const radial: V3 = [Math.cos(a), 0, Math.sin(a)];
      const dome = (1 - (r / size) ** 2) * size * (1 - sp.flat) * 0.75;
      const p = add(center, [radial[0] * r, dome * lift + range(-0.08, 0.1) * size, radial[2] * r]);
      const out = norm(add(mul(radial, 0.9), mul(dir, 0.35)));
      const axis = norm([out[0], lerp(0.12, 1.1, tilt * (1 - sp.flat * 0.45)), out[2]]);
      const side = norm(add(cross(axis, [0, 1, 0]), [0, roll, 0]));
      const s = sp.card * scale * lod.size, half = s * 0.5;
      const root = sub(p, mul(axis, s * 0.4));
      const crown = norm(sub(p, crownCenter));
      const n = norm([crown[0] * 0.55 + radial[0] * 0.35 * (r / size), 0.8 + crown[1] * 0.3, crown[2] * 0.55 + radial[2] * 0.35 * (r / size)]);
      const o = clamp(0.38 + 0.5 * lift + 0.35 * (r / size) + crown[1] * 0.12, 0.25, 1);
      const face = norm(cross(side, axis));
      const mid = mul(face, s * 0.1);
      const base = leaves.count;
      if (lod.flat) {
        const low: V3 = [o * 0.72, o * 0.72, o * 0.72], high: V3 = [o, o, o], end = add(root, mul(axis, s));
        leaves.vertex(sub(root, mul(side, half)), n, 0, 1, low);
        leaves.vertex(add(root, mul(side, half)), n, 1, 1, low);
        leaves.vertex(add(end, mul(side, half)), n, 1, 0, high);
        leaves.vertex(sub(end, mul(side, half)), n, 0, 0, high);
        leaves.quad(base, base + 1, base + 2, base + 3);
        continue;
      }
      const dark: V3 = [o * 0.72, o * 0.72, o * 0.72], light: V3 = [o, o, o];
      leaves.vertex(sub(root, mul(side, half)), n, 0, 1, dark);
      leaves.vertex(add(root, mid), n, 0.5, 1, dark);
      leaves.vertex(add(root, mul(side, half)), n, 1, 1, dark);
      const tip = add(root, mul(axis, s));
      leaves.vertex(sub(tip, mul(side, half)), n, 0, 0, light);
      leaves.vertex(add(tip, mid), n, 0.5, 0, light);
      leaves.vertex(add(tip, mul(side, half)), n, 1, 0, light);
      leaves.quad(base, base + 1, base + 4, base + 3);
      leaves.quad(base + 1, base + 2, base + 5, base + 4);
    }
  };

  for (let b = 0; b < sp.branches; b++) {
    const k = b / Math.max(1, sp.branches - 1), t = lerp(sp.start, 0.97, Math.pow(k, 0.85));
    const origin = at(spine, t), angle = b * 2.399 + range(-0.5, 0.5) + phase;
    const length = sp.spread * lerp(1, 0.42, k) * range(0.72, 1.15);
    const dir: V3 = [Math.cos(angle), 0, Math.sin(angle)];
    const path: V3[] = [];
    const wig = range(0, 6.28), rise = sp.rise * range(0.6, 1.3);
    for (let i = 0; i <= 6; i++) {
      const u = i / 6;
      path.push(add(origin, [
        dir[0] * length * u - dir[2] * Math.sin(u * 5 + wig) * length * 0.09 * u,
        length * (rise * u - 0.16 * Math.sin(u * Math.PI)) + Math.sin(u * 7 + wig) * 0.05 * length * u,
        dir[2] * length * u + dir[0] * Math.sin(u * 5 + wig) * length * 0.09 * u,
      ]));
    }
    const r0 = trunkRadius(t) * 0.52;
    if (lod.branchSides) wood.tube(path, (u) => lerp(r0, 0.02, Math.pow(u, 0.8)), lod.branchSides, 1, 0.6);
    pad(path[6], dir, length * 0.3, 1);
    for (let s = 0; s < sp.sub; s++) {
      const u = lerp(0.42, 0.92, (s + rnd() * 0.6) / sp.sub), q = at(path, u), sign = s % 2 ? 1 : -1;
      const sd = norm(add(mul(dir, 0.65), mul([-dir[2], 0, dir[0]], sign * range(0.6, 1))));
      const len = length * range(0.22, 0.38);
      const end = add(q, [sd[0] * len, len * (rise + 0.18), sd[2] * len]);
      if (lod.twigs) wood.tube([q, add(mix(q, end, 0.5), [0, -0.04 * len, 0]), end], (v) => lerp(r0 * 0.4, 0.012, v), 3, 1, 0.8);
      pad(end, sd, length * range(0.2, 0.28), 0.75);
    }
  }
  pad(add(spine[14], [0, 0.1, 0]), [0, 1, 0], sp.spread * 0.34, sp.topPad);
  return { wood, leaves };
}

async function forest(file: string, barkSet: string, leaf: string, species: Species[], tint: V3) {
  const doc = createDocument();
  const bark = doc.createMaterial('bark').setRoughnessFactor(0.95).setMetallicFactor(0)
    .setBaseColorTexture(await loadTexture(doc, 'bark_color', `${EZ}bark/${barkSet}_color_1k.jpg`, 512))
    .setNormalTexture(await loadTexture(doc, 'bark_normal', `${EZ}bark/${barkSet}_normal_1k.jpg`, 512));
  const leaves = doc.createMaterial('foliage').setRoughnessFactor(0.72).setMetallicFactor(0).setDoubleSided(true)
    .setAlphaMode('MASK').setAlphaCutoff(0.4).setBaseColorFactor([...tint, 1])
    .setBaseColorTexture(await loadTexture(doc, 'foliage_color', `${EZ}leaves/${leaf}_color.png`, 512));
  for (const sp of species) {
    LODS.forEach((lod, i) => {
      const { wood, leaves: cards } = grow(sp, lod);
      addMesh(doc, `${sp.name}_wood_lod${i}`, wood.data(), bark);
      addMesh(doc, `${sp.name}_leaf_lod${i}`, cards.data(), leaves);
      console.log(sp.name, i, 'tris', (wood.indices.length + cards.indices.length) / 3);
    });
  }
  await writeGLB(doc, file);
}

const pine = { lean: 2.4, branches: 13, start: 0.36, rise: 0.14, sub: 4, card: 1.0, perPad: 27, flat: 0.72, topPad: 1.6 };
await forest('pines.glb', 'pine', 'pine', [
  { ...pine, name: 'pine_a', seed: 11, height: 8.2, radius: 0.3, spread: 4.4 },
  { ...pine, name: 'pine_b', seed: 27, height: 10.5, radius: 0.36, spread: 4.6, lean: 1.5, branches: 13, start: 0.42 },
  { ...pine, name: 'pine_c', seed: 42, height: 6.0, radius: 0.27, spread: 4.0, lean: 3.4, branches: 9, start: 0.4 },
  { ...pine, name: 'pine_d', seed: 63, height: 14, radius: 0.4, spread: 4.2, lean: 1.0, branches: 18, start: 0.3, rise: 0.05 },
], [0.62, 0.78, 0.55]);
await forest('broadleaf.glb', 'oak', 'ash', [
  { name: 'broad_a', seed: 5, height: 9, radius: 0.27, lean: 0.9, branches: 13, start: 0.3, spread: 3.9, rise: 0.55, sub: 4, card: 1.15, perPad: 14, flat: 0.1, topPad: 2 },
  { name: 'broad_b', seed: 19, height: 12, radius: 0.32, lean: 0.7, branches: 16, start: 0.34, spread: 4.1, rise: 0.6, sub: 4, card: 1.2, perPad: 13, flat: 0.1, topPad: 2 },
  { name: 'shrub_a', seed: 8, height: 0.9, radius: 0.05, lean: 0.2, branches: 9, start: 0.05, spread: 0.95, rise: 0.75, sub: 2, card: 0.55, perPad: 7, flat: 0, topPad: 1 },
], [0.7, 0.85, 0.6]);
