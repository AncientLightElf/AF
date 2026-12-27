/** Resizes photographic PBR sets for the terrain and bakes tileable water normals, noise and flowers. */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { clamp, hash2, lerp } from '../../src/shared/noise.ts';
import { addMesh, createDocument, SOURCES, TEXTURES, writeGLB, type MeshData } from './gltf.ts';

const EP = SOURCES + 'aframe-enviropacks/package/asset/', EZ = SOURCES + '_dgreenheck_ez-tree/package/src/app/public/';
const SETS: Record<string, [color: string, normal: string]> = {
  grass: [EZ + 'grass.jpg', `${EP}forrest_ground_03_2k_jpg/forrest_ground_03_nor_2k.jpg`],
  moss: [`${EP}aerial_grass_rock_2k_jpg/aerial_grass_rock_diff_2k.jpg`, `${EP}aerial_grass_rock_2k_jpg/aerial_grass_rock_nor_2k.jpg`],
  dirt: [`${EP}forrest_ground_03_2k_jpg/forrest_ground_03_diff_2k.jpg`, `${EP}forrest_ground_03_2k_jpg/forrest_ground_03_nor_2k.jpg`],
  rock: [`${EP}rock_05_2k_jpg/rock_05_diff_2k.jpg`, `${EP}rock_05_2k_jpg/rock_05_nor_2k.jpg`],
  lichen: [`${EP}mossy_rock_2k_jpg/mossy_rock_diff_2k.jpg`, `${EP}mossy_rock_2k_jpg/mossy_rock_nor_2k.jpg`],
};
await Promise.all(Object.entries(SETS).flatMap(([name, [color, normal]]) => [
  sharp(color).resize(1024, 1024).jpeg({ quality: 84 }).toFile(`${TEXTURES}${name}_color.jpg`),
  sharp(normal).resize(1024, 1024).jpeg({ quality: 88 }).toFile(`${TEXTURES}${name}_normal.jpg`),
]));

function tiledNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), s = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const h = (i: number, j: number) => hash2((((xi + i) % period) + period) % period + seed * 131, (((yi + j) % period) + period) % period + seed * 57);
  const u = s(x - xi), v = s(y - yi);
  return lerp(lerp(h(0, 0), h(1, 0), u), lerp(h(0, 1), h(1, 1), u), v);
}
const tiledFbm = (u: number, v: number, freq: number, octaves: number, seed: number) => {
  let sum = 0, amp = 0.5;
  for (let o = 0; o < octaves; o++) { sum += tiledNoise(u * freq, v * freq, freq, seed + o) * amp; freq *= 2; amp *= 0.5; }
  return sum;
};

const W = 512, heights = new Float32Array(W * W), water = Buffer.alloc(W * W * 3);
for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
  const u = i / W, v = j / W, warp = tiledFbm(u, v, 4, 3, 40) * 0.12;
  const n = tiledFbm(u + warp, v + warp, 6, 5, 3);
  heights[j * W + i] = 1 - Math.abs(n * 2 - 0.97) * 1.4;
}
for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
  const h = (x: number, y: number) => heights[((y + W) % W) * W + ((x + W) % W)];
  const nx = (h(i - 1, j) - h(i + 1, j)) * 9, ny = (h(i, j - 1) - h(i, j + 1)) * 9, l = Math.hypot(nx, ny, 1), k = (j * W + i) * 3;
  water[k] = (nx / l * 0.5 + 0.5) * 255; water[k + 1] = (ny / l * 0.5 + 0.5) * 255; water[k + 2] = (1 / l * 0.5 + 0.5) * 255;
}
await sharp(water, { raw: { width: W, height: W, channels: 3 } }).png().toFile(TEXTURES + 'water_normal.png');

const M = 256, noise = Buffer.alloc(M * M * 3);
for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
  const u = i / M, v = j / M, k = (j * M + i) * 3;
  noise[k] = clamp(tiledFbm(u, v, 4, 6, 1) * 1.6 - 0.3) * 255;
  noise[k + 1] = clamp(tiledFbm(u, v, 8, 5, 20) * 1.6 - 0.3) * 255;
  noise[k + 2] = hash2(i, j) * 255;
}
await sharp(noise, { raw: { width: M, height: M, channels: 3 } }).png().toFile(TEXTURES + 'noise.png');

// Flower heads and stems, flattened to vertex colours so a meadow is one draw call per species.
const PALETTE: Record<string, [number, number, number]> = {
  white: [0.86, 0.84, 0.8], blue: [0.3, 0.33, 0.85], texture: [0.9, 0.62, 0.08], 'texture 2': [0.62, 0.42, 0.05], leef: [0.07, 0.17, 0.04], green: [0.08, 0.2, 0.05],
};
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = createDocument(), material = doc.createMaterial('flower').setRoughnessFactor(0.7).setMetallicFactor(0).setDoubleSided(true);
for (const id of ['white', 'yellow', 'blue']) {
  const src = await io.read(`${EZ}flower_${id}.glb`);
  const out = { positions: [] as number[], normals: [] as number[], colors: [] as number[], indices: [] as number[] };
  const prims = src.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).filter((p) => p.getMaterial()!.getName() in PALETTE);
  const petals = prims.find((p) => ['white', 'blue', 'texture'].includes(p.getMaterial()!.getName()) && p.getAttribute('POSITION')!.getCount() > 300)!;
  const min = petals.getAttribute('POSITION')!.getMin([]), max = petals.getAttribute('POSITION')!.getMax([]);
  const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2, scale = 0.42 / max[1];
  for (const p of prims) {
    const P = p.getAttribute('POSITION')!, N = p.getAttribute('NORMAL')!, c = PALETTE[p.getMaterial()!.getName()], start = out.positions.length / 3;
    for (let v = 0; v < P.getCount(); v++) {
      const [x, y, z] = P.getElement(v, []);
      out.positions.push((x - cx) * scale, y * scale, (z - cz) * scale); out.normals.push(...N.getElement(v, [])); out.colors.push(...c);
    }
    for (const i of p.getIndices()!.getArray()!) out.indices.push(start + i);
  }
  addMesh(doc, `flower_${id}`, out as MeshData, material);
}
await writeGLB(doc, 'flowers.glb');
