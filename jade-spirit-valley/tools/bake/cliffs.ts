/** Bakes cliffs, floating mountains and boulders from signed distance fields into GLB. */
import { MeshoptSimplifier } from 'meshoptimizer';
import { clamp, fbm2, fbm3, lerp, mulberry32, noise2, noise3, ridged2, smoothstep } from '../../src/shared/noise.ts';
import { addMesh, createDocument, writeGLB, type MeshData } from './gltf.ts';

type Field = (x: number, y: number, z: number) => number;
interface Shape { field: Field; min: number[]; max: number[]; cell: number; lods: number[] }

const smax = (a: number, b: number, k: number) => {
  const h = clamp(0.5 + (0.5 * (a - b)) / k);
  return lerp(b, a, h) + k * h * (1 - h);
};

/** Naive surface nets over a dense grid. */
function surfaceNets({ field, min, max, cell }: Shape): MeshData {
  const n = min.map((m, i) => Math.ceil((max[i] - m) / cell) + 1);
  const [nx, ny, nz] = n;
  const values = new Float32Array(nx * ny * nz);
  for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) {
    const edge = i === 0 || k === 0 || j === ny - 1 || i === nx - 1 || k === nz - 1;
    values[q] = edge ? cell : field(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  }
  const vertexOf = new Int32Array(nx * ny * nz).fill(-1);
  const positions: number[] = [];
  const indices: number[] = [];
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, count = 0;
    const corner = (c: number) => values[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      if (a & bit) continue;
      const va = corner(a), vb = corner(a | bit);
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      sx += (a & 1) + (bit === 1 ? t : 0);
      sy += ((a >> 1) & 1) + (bit === 2 ? t : 0);
      sz += ((a >> 2) & 1) + (bit === 4 ? t : 0);
      count++;
    }
    if (!count) continue;
    vertexOf[at(i, j, k)] = positions.length / 3;
    positions.push(min[0] + (i + sx / count) * cell, min[1] + (j + sy / count) * cell, min[2] + (k + sz / count) * cell);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) indices.push(a, c, b, a, d, c);
    else indices.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = values[at(i, j, k)] < 0;
    if (v !== values[at(i + 1, j, k)] < 0) quad(vertexOf[at(i, j - 1, k - 1)], vertexOf[at(i, j, k - 1)], vertexOf[at(i, j, k)], vertexOf[at(i, j - 1, k)], !v);
    if (v !== values[at(i, j + 1, k)] < 0) quad(vertexOf[at(i - 1, j, k - 1)], vertexOf[at(i - 1, j, k)], vertexOf[at(i, j, k)], vertexOf[at(i, j, k - 1)], !v);
    if (v !== values[at(i, j, k + 1)] < 0) quad(vertexOf[at(i - 1, j - 1, k)], vertexOf[at(i, j - 1, k)], vertexOf[at(i, j, k)], vertexOf[at(i - 1, j, k)], !v);
  }
  return { positions, indices, normals: [] };
}

/** Normals from the field gradient, and occlusion from field samples along the normal. */
function shade(mesh: MeshData, { field, cell }: Shape): MeshData {
  const count = mesh.positions.length / 3;
  const normals = new Float32Array(count * 3), colors = new Float32Array(count * 3);
  const e = cell * 0.6;
  for (let v = 0; v < count; v++) {
    const x = mesh.positions[v * 3], y = mesh.positions[v * 3 + 1], z = mesh.positions[v * 3 + 2];
    let gx = field(x + e, y, z) - field(x - e, y, z);
    let gy = field(x, y + e, z) - field(x, y - e, z);
    let gz = field(x, y, z + e) - field(x, y, z - e);
    const len = Math.hypot(gx, gy, gz) || 1;
    gx /= len; gy /= len; gz /= len;
    normals.set([gx, gy, gz], v * 3);
    let ao = 0, norm = 0;
    for (const s of [1.2, 3, 7]) {
      const d = cell * s;
      ao += clamp(field(x + gx * d, y + gy * d + d * 0.25, z + gz * d) / d) / Math.sqrt(s);
      norm += 1 / Math.sqrt(s);
    }
    const o = clamp(0.12 + 0.95 * (ao / norm));
    colors.set([o, o, o], v * 3);
  }
  return { ...mesh, normals, colors };
}

function lod(mesh: MeshData, ratio: number): MeshData {
  if (ratio >= 1) return mesh;
  const pos = new Float32Array(mesh.positions);
  const [index] = MeshoptSimplifier.simplify(new Uint32Array(mesh.indices), pos, 3, Math.floor((mesh.indices.length * ratio) / 3) * 3, 0.05, []);
  const remap = new Int32Array(pos.length / 3).fill(-1);
  const out = { positions: [] as number[], normals: [] as number[], colors: [] as number[], indices: [] as number[] };
  for (const i of index) {
    if (remap[i] < 0) {
      remap[i] = out.positions.length / 3;
      for (const [key, src] of [['positions', pos], ['normals', mesh.normals], ['colors', mesh.colors!]] as const) {
        out[key].push(src[i * 3], src[i * 3 + 1], src[i * 3 + 2]);
      }
    }
    out.indices.push(remap[i]);
  }
  return out;
}

/** Weathered cliff relief: tall buttresses, joints and thin strata. Negative carves. */
function relief(x: number, y: number, z: number, s: number, seed: number): number {
  const wx = x + noise3(x / (30 * s), y / (45 * s), z / (30 * s) + seed) * 9 * s;
  const wz = z + noise3(z / (30 * s) + 7, y / (45 * s), x / (30 * s) + seed) * 9 * s;
  const buttress = (ridged2(wx / (34 * s) + seed, wz / (34 * s) + y / (420 * s), 2) - 0.55) * 15 * s;
  const columns = (ridged2(wx / (12 * s), wz / (12 * s) + y / (190 * s) + seed, 2) - 0.6) * 5.5 * s;
  const joint = Math.pow(1 - Math.abs(noise2(wx / (7 * s) + seed, wz / (7 * s) + y / (90 * s))), 9) * -3.2 * s;
  const layer = y / (7.5 * s) + noise2(x / (40 * s), z / (40 * s)) * 1.4;
  // Beds fade in and out, so ledges never line up into a grid with the columns.
  const bedding = smoothstep(-0.15, 0.45, noise3(x / (26 * s) + seed, y / (15 * s), z / (26 * s)));
  const strata = (smoothstep(0, 0.75, layer - Math.floor(layer)) - 0.5) * 1.9 * s * bedding;
  const facets = (1 - Math.abs(noise3(wx / (8 * s), y / (21 * s) + seed, wz / (8 * s))) * 2) * 1.5 * s;
  const blocks = fbm3(x / (9 * s), y / (17 * s), z / (9 * s), 5) * 3.2 * s;
  return buttress + columns * (1 - bedding * 0.55) + joint + strata + facets + blocks;
}

function massif(o: { seed: number; rx: number; rz: number; h: number; s: number; taper: number; cell: number; lods: number[]; peaks: number }): Shape {
  const { seed, rx, rz, h, s, taper, cell } = o;
  const top = (x: number, z: number) =>
    h * (0.74 + 0.2 * fbm2(x / (rx * 0.75) + seed, z / (rz * 0.75), 3) * o.peaks
      + 0.26 * smoothstep(1.05, 0.15, Math.hypot(x / rx, z / rz))) + fbm2(x / (12 * s) + seed, z / (12 * s), 3) * 6 * s;
  const field: Field = (x, y, z) => {
    const outline = 1 + fbm2(Math.atan2(z, x) * 1.3 + seed * 3.1, seed, 2) * 0.35 + fbm2(x / rx + seed, z / rz, 3) * 0.35;
    const v = y / h;
    const flare = taper * (1 - v) * 0.5 + 0.55 * Math.pow(clamp(1 - v / 0.42), 2);
    const side = (Math.hypot(x / rx, z / rz) - outline * (0.78 + flare * 0.5)) * Math.min(rx, rz);
    const cliffness = smoothstep(-0.02, 0.28, v);
    const wall = side * 0.8 - relief(x, y, z, s, seed) * lerp(0.35, 1, cliffness);
    return smax(wall, (y - top(x, z)) * 0.75, 6 * s);
  };
  const m = 1.95;
  return { field, min: [-rx * m, -6 * s, -rz * m], max: [rx * m, h * 1.35, rz * m], cell, lods: o.lods };
}

function floating(o: { seed: number; r: number; depth: number; h: number; cell: number }): Shape {
  const { seed, r, depth, h } = o, s = r / 75;
  const field: Field = (x, y, z) => {
    const rad = Math.hypot(x, z);
    const outline = 1 + fbm2(x / r + seed, z / r, 3) * 0.6;
    const t = clamp(-y / depth);
    const under = r * outline * Math.pow(1 - t, 0.72) * (1 - 0.12 * Math.sin(t * 9 + seed));
    const wall = (rad - under) * 0.7 - relief(x, y * 0.8, z, s, seed) * (0.7 + t * 0.3);
    const peak = h * Math.pow(clamp(1 - rad / (r * 0.9)), 1.2) * (0.55 + 0.8 * ridged2(x / (r * 0.6) + seed, z / (r * 0.6), 3));
    return smax(wall, (y - peak - fbm2(x / (14 * s), z / (14 * s), 3) * 6 * s) * 0.75, 5 * s);
  };
  return { field, min: [-r * 1.7, -depth * 1.15, -r * 1.7], max: [r * 1.7, h * 1.5, r * 1.7], cell: o.cell, lods: [1, 0.25] };
}

function boulder(seed: number): Shape {
  const rnd = mulberry32(seed * 97);
  const planes = Array.from({ length: 11 }, () => {
    const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    return [r * Math.cos(a), u, r * Math.sin(a), 0.62 + rnd() * 0.3];
  });
  const sx = 0.8 + rnd() * 0.35, sy = 0.6 + rnd() * 0.3, sz = 0.8 + rnd() * 0.35;
  const field: Field = (x, y, z) => {
    let d = Math.hypot(x / sx, y / sy, z / sz) - 1;
    for (const [a, b, c, w] of planes) d = smax(d, (a * x) / sx + (b * y) / sy + (c * z) / sz - w, 0.09);
    const crack = Math.pow(1 - Math.abs(noise3(x * 1.4 + seed, y * 1.4, z * 1.4)), 14) * 0.05;
    return d * 0.62 + fbm3(x * 2.2 + seed, y * 2.2, z * 2.2, 4) * 0.12 + crack;
  };
  return { field, min: [-1.35, -1.2, -1.35], max: [1.35, 1.2, 1.35], cell: 0.045, lods: [0.4, 0.07] };
}

function slab(seed: number): Shape {
  const field: Field = (x, y, z) => {
    const qx = Math.abs(x) - 0.92 - noise2(z * 2 + seed, seed) * 0.1, qy = Math.abs(y) - 0.12, qz = Math.abs(z) - 0.4 - noise2(x * 1.6, seed) * 0.08;
    const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(0, Math.max(qx, qy, qz)) - 0.05;
    return d * 0.8 + fbm3(x * 3 + seed, y * 3, z * 3, 3) * 0.045;
  };
  return { field, min: [-1.3, -0.35, -0.75], max: [1.3, 0.35, 0.75], cell: 0.035, lods: [0.25, 0.06] };
}

const shapes: Record<string, Shape> = {
  mesa_a: massif({ seed: 3.3, rx: 118, rz: 62, h: 172, s: 1, taper: 0.24, cell: 1.9, lods: [0.55, 0.18], peaks: 1.2 }),
  mesa_b: massif({ seed: 8.1, rx: 78, rz: 66, h: 205, s: 1, taper: 0.3, cell: 1.9, lods: [0.55, 0.18], peaks: 1.5 }),
  pillar_a: massif({ seed: 14.7, rx: 40, rz: 34, h: 190, s: 0.8, taper: 0.36, cell: 1.5, lods: [1, 0.22], peaks: 1.1 }),
  crag_a: massif({ seed: 21.2, rx: 17, rz: 9, h: 16, s: 0.3, taper: 0.2, cell: 0.27, lods: [0.4, 0.12], peaks: 0.7 }),
  crag_b: massif({ seed: 33.9, rx: 13, rz: 10, h: 17, s: 0.3, taper: 0.25, cell: 0.27, lods: [0.4, 0.12], peaks: 0.9 }),
  float_a: floating({ seed: 5.5, r: 62, depth: 92, h: 52, cell: 1.5 }),
  float_b: floating({ seed: 11.4, r: 36, depth: 66, h: 34, cell: 1.1 }),
  boulder_a: boulder(1), boulder_b: boulder(2), boulder_c: boulder(3), boulder_d: boulder(4),
  slab: slab(1),
};

await MeshoptSimplifier.ready;
const only = process.argv.slice(2);
for (const [name, shape] of Object.entries(shapes)) {
  if (only.length && !only.includes(name)) continue;
  const doc = createDocument();
  // Rock shading is triplanar and lives in src/render/rockMaterial.ts; COLOR_0 carries occlusion.
  const material = doc.createMaterial('rock').setRoughnessFactor(0.92).setMetallicFactor(0);
  const mesh = shade(surfaceNets(shape), shape);
  shape.lods.forEach((ratio, i) => {
    const m = lod(mesh, ratio);
    addMesh(doc, `${name}_lod${i}`, m, material);
    console.log(name, 'lod', i, m.indices.length / 3, 'tris');
  });
  await writeGLB(doc, `${name}.glb`);
}
