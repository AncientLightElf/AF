/** Bakes the timber pavilion and the arched bridge. */
import { add, Builder, cross, mix, mul, norm, sub, type V3 } from './geometry.ts';
import { addMesh, createDocument, loadTexture, SOURCES, writeGLB } from './gltf.ts';
import { BRIDGE } from '../../src/shared/layout.ts';

const EP = SOURCES + 'aframe-enviropacks/package/asset/';

async function materials(doc: ReturnType<typeof createDocument>) {
  const make = async (name: string, dir: string, files: [string, string, string], color: V3, normalScale = 1, gain = 1) => {
    const rough = await loadTexture(doc, `${name}_rough`, `${EP}${dir}/${files[2]}`, 512,
      (s) => s.greyscale().toColourspace('srgb'));
    return doc.createMaterial(name).setMetallicFactor(0).setRoughnessFactor(1).setBaseColorFactor([...color, 1])
      .setBaseColorTexture(await loadTexture(doc, `${name}_color`, `${EP}${dir}/${files[0]}`, 1024, (s) => s.linear(gain, 0)))
      .setNormalTexture(await loadTexture(doc, `${name}_normal`, `${EP}${dir}/${files[1]}`)).setNormalScale(normalScale)
      .setMetallicRoughnessTexture(rough);
  };
  return {
    timber: await make('timber', 'Wood027_2K-JPG', ['Wood027_2K_Color.jpg', 'Wood027_2K_Normal.jpg', 'Wood027_2K_Roughness.jpg'], [0.9, 0.82, 0.68], 1.6, 2.0),
    planks: await make('planks', 'WoodFloor041_2K-JPG', ['WoodFloor041_2K_Color.jpg', 'WoodFloor041_2K_Normal.jpg', 'WoodFloor041_2K_Roughness.jpg'], [1, 0.9, 0.78], 1, 1.35),
    stone: await make('stone', 'rock_05_2k_jpg', ['rock_05_diff_2k.jpg', 'rock_05_nor_2k.jpg', 'rock_05_rough_2k.jpg'], [0.85, 0.88, 0.9]),
    tile: await make('tile', 'rock_05_2k_jpg', ['rock_05_diff_2k.jpg', 'rock_05_nor_2k.jpg', 'rock_05_rough_2k.jpg'], [0.9, 0.72, 0.5], 0.6, 1.35),
    paper: doc.createMaterial('paper').setBaseColorFactor([0.93, 0.84, 0.66, 1]).setRoughnessFactor(0.9).setMetallicFactor(0)
      .setEmissiveFactor([0.16, 0.08, 0.025]).setDoubleSided(true),
  };
}

const up: V3 = [0, 1, 0];

function hipRoof(tile: Builder, wood: Builder, o: { a: number; b: number; ai: number; bi: number; y: number; h: number; lift: number }) {
  const { a, b, ai, bi, y, h, lift } = o;
  const surface = (side: number, u: number, v: number): V3 => {
    const corner = Math.pow(Math.abs(u), 5) * (1 - v) ** 2;
    const push = 1 + corner * 0.045;
    const front = side % 2 === 0, s = side < 2 ? 1 : -1;
    const x = front ? u * (a * push + (ai - a) * v) : s * (a * push + (ai - a) * v);
    const z = front ? s * (b * push + (bi - b) * v) : -u * (b * push + (bi - b) * v);
    return [s < 0 && front ? -x : x, y + h * (0.42 * v + 0.58 * v * v) + lift * corner, front ? z : s < 0 ? -z : z];
  };
  const PITCH = 0.25;
  for (let side = 0; side < 4; side++) {
    const half = side % 2 === 0 ? a : b;
    const nu = Math.round((half * 2) / PITCH) * 6, nv = 18;
    for (const under of [false, true]) {
      const target = under ? wood : tile;
      const cu = under ? 24 : nu, cv = under ? 6 : nv, base = target.count;
      const point = (i: number, j: number): V3 => {
        const u = (i / cu) * 2 - 1, v = j / cv, p = surface(side, u, v);
        if (under) return add(p, [0, -0.13, 0]);
        const along = side % 2 === 0 ? p[0] : p[2];
        const rib = Math.max(0, Math.cos((along / PITCH) * Math.PI * 2));
        const row = (v * 12) % 1;
        return add(p, [0, Math.sqrt(rib) * 0.075 + (1 - row) * 0.022, 0]);
      };
      for (let j = 0; j <= cv; j++) for (let i = 0; i <= cu; i++) {
        const e = under ? 1 : 0.5;
        const p = point(i, j);
        const n = norm(cross(sub(point(i + e, j), point(i - e, j)), sub(point(i, Math.min(cv, j + e)), point(i, Math.max(0, j - e)))));
        const facing = n[1] < 0 ? mul(n, -1) : n;
        const along = side % 2 === 0 ? p[0] : p[2];
        const o1 = under ? 0.45 : 0.55 + 0.45 * Math.max(0, Math.cos((along / PITCH) * Math.PI * 2));
        target.vertex(p, under ? mul(facing, -1) : facing, along * 0.35, (j / cv) * 1.6, [o1, o1, o1]);
      }
      for (let j = 0; j < cv; j++) for (let i = 0; i < cu; i++) {
        const k = base + j * (cu + 1) + i, r = cu + 1;
        if (under) target.quad(k, k + r, k + r + 1, k + 1); else target.quad(k, k + 1, k + r + 1, k + r);
      }
    }
    // Eave fascia, rafters and hip ridge.
    for (let i = 0; i < 24; i++) {
      const p = surface(side, (i / 24) * 2 - 1, 0), q = surface(side, ((i + 1) / 24) * 2 - 1, 0);
      wood.beam(add(p, [0, -0.06, 0]), add(q, [0, -0.06, 0]), 0.06, 0.16);
    }
    const rafters = Math.round((half * 2) / 0.42);
    for (let i = 1; i < rafters; i++) {
      const u = (i / rafters) * 2 - 1;
      wood.beam(add(surface(side, u, 0.02), [0, -0.19, 0]), add(surface(side, u, 0.42), [0, -0.19, 0]), 0.075, 0.09);
    }
    const hip = Array.from({ length: 13 }, (_, i) => add(surface(side, 1, i / 12), [0, 0.1, 0]));
    const outward = norm(sub(hip[0], hip[1]));
    hip.unshift(add(add(hip[0], mul(outward, 0.38)), [0, 0.24, 0]));
    tile.tube(hip, (t) => 0.1 + 0.03 * t, 8, 1, 1);
  }
  if (bi === 0) {
    const ry = y + h + 0.16;
    tile.box([0, ry, 0], [ai * 2 + 0.5, 0.34, 0.2]);
    for (const s of [-1, 1]) {
      tile.tube([[s * (ai + 0.1), ry, 0], [s * (ai + 0.42), ry + 0.16, 0], [s * (ai + 0.55), ry + 0.46, 0], [s * (ai + 0.38), ry + 0.66, 0]], (t) => 0.13 * (1 - t * 0.75), 7);
    }
  }
}

function cylinder(b: Builder, x: number, z: number, y0: number, y1: number, r: number) {
  b.tube([[x, y0, z], [x, y0 + 0.02, z], [x, (y0 + y1) / 2, z], [x, y1, z]], () => r, 14, 1, 0.5);
}

function lattice(b: Builder, a: V3, c: V3, y0: number, y1: number) {
  const width = Math.hypot(...sub(c, a)), cells = Math.round(width / 0.24);
  for (let i = 1; i < cells; i++) {
    const p = mix(a, c, i / cells);
    b.beam([p[0], y0, p[2]], [p[0], y1, p[2]], 0.028, 0.03, norm(sub(c, a)));
  }
  const rows = Math.round((y1 - y0) / 0.24);
  for (let j = 0; j <= rows; j++) {
    const y = y0 + ((y1 - y0) * j) / rows, t = j === 0 || j === rows ? 0.07 : 0.028;
    b.beam([a[0], y, a[2]], [c[0], y, c[2]], t, t);
  }
}

async function pavilion() {
  const doc = createDocument();
  const m = await materials(doc);
  const timber = new Builder(), planks = new Builder(), stone = new Builder(), tile = new Builder(), paper = new Builder(), collider = new Builder();
  const W = 4.1, D = 3.1, FLOOR = 0.75, TOP = 3.75;

  for (let i = 0; i < 3; i++) stone.box([0, FLOOR - 0.26 - i * 0.24 - 0.06, 0], [W * 2 + 1.5 + i * 0.14, 0.24, D * 2 + 1.5 + i * 0.14], [1, 0, 0], up, 0.4);
  stone.box([0, -0.9, 0], [W * 2 + 2.0, 1.6, D * 2 + 2.0], [1, 0, 0], up, 0.4);
  collider.box([0, FLOOR / 2 - 0.8, 0], [W * 2 + 1.5, FLOOR + 1.6, D * 2 + 1.5]);
  for (let i = 0; i < Math.round((D * 2 + 1.3) / 0.3); i++) {
    planks.box([0, FLOOR - 0.05, -D - 0.65 + 0.15 + i * 0.3], [W * 2 + 1.3, 0.1, 0.29], [1, 0, 0], up, 0.4);
  }
  for (let i = 0; i < 4; i++) {
    const y = FLOOR - 0.19 * (i + 1), z = D + 0.75 + 0.34 * (i + 0.5);
    stone.box([0, y - 0.35, z], [2.6 + i * 0.12, 0.7, 0.34], [1, 0, 0], up, 0.5);
    collider.box([0, y - 0.35, z], [2.6 + i * 0.12, 0.7, 0.34]);
  }

  const xs = [-W, -W / 3, W / 3, W], zs = [-D, 0, D];
  const columns = xs.flatMap((x) => zs.map((z) => [x, z])).filter(([x, z]) => Math.abs(x) === W || Math.abs(z) === D);
  for (const [x, z] of columns) {
    cylinder(timber, x, z, FLOOR, TOP, 0.15);
    stone.tube([[x, FLOOR - 0.02, z], [x, FLOOR + 0.1, z], [x, FLOOR + 0.17, z], [x, FLOOR + 0.18, z]], (t) => (t < 0.6 ? 0.26 : t < 0.9 ? 0.2 : 0.02), 14);
    collider.box([x, (FLOOR + TOP) / 2, z], [0.34, TOP - FLOOR, 0.34]);
    // Stepped bracket under the eaves.
    for (let k = 0; k < 3; k++) {
      const s = 0.42 + k * 0.34, y = TOP + 0.12 + k * 0.15;
      timber.box([x, y, z], [s, 0.1, 0.13]).box([x, y, z], [0.13, 0.1, s]);
      for (const e of [-1, 1]) timber.box([x + (e * s) / 2, y + 0.075, z], [0.16, 0.07, 0.16]).box([x, y + 0.075, z + (e * s) / 2], [0.16, 0.07, 0.16]);
    }
  }
  for (const [y, h] of [[TOP - 0.08, 0.26], [TOP - 0.52, 0.13], [TOP + 0.55, 0.2]]) {
    for (const s of [-1, 1]) {
      timber.beam([-W - 0.35, y, s * D], [W + 0.35, y, s * D], 0.14, h);
      timber.beam([s * W, y, -D - 0.35], [s * W, y, D + 0.35], 0.14, h);
    }
  }
  const spans: [V3, V3][] = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) spans.push([[xs[i], 0, s * D], [xs[i + 1], 0, s * D]]);
    for (let i = 0; i < 2; i++) spans.push([[s * W, 0, zs[i]], [s * W, 0, zs[i + 1]]]);
  }
  for (const [a, c] of spans) {
    lattice(timber, [a[0], 0, a[2]], [c[0], 0, c[2]], TOP - 0.48, TOP - 0.2);
    const entrance = a[2] === D && c[2] === D && Math.abs(a[0] + c[0]) < 0.1;
    if (entrance) continue;
    const back = a[2] === -D && c[2] === -D;
    const mid: V3 = [(a[0] + c[0]) / 2, 0, (a[2] + c[2]) / 2], size = Math.abs(c[0] - a[0]) || 0.16, sizeZ = Math.abs(c[2] - a[2]) || 0.16;
    if (back) {
      lattice(timber, [a[0], 0, a[2] - 0.02], [c[0], 0, c[2] - 0.02], FLOOR + 0.95, TOP - 0.58);
      paper.box([mid[0], (FLOOR + 0.95 + TOP - 0.58) / 2, mid[2] + 0.04], [size, TOP - 0.58 - FLOOR - 0.95, 0.01]);
      planks.box([mid[0], FLOOR + 0.48, mid[2]], [size, 0.9, 0.07], [1, 0, 0], up, 0.4);
      collider.box([mid[0], (FLOOR + TOP) / 2, mid[2]], [size, TOP - FLOOR, 0.16]);
    } else {
      for (const y of [0.18, 0.62, 0.95]) timber.beam([a[0], FLOOR + y, a[2]], [c[0], FLOOR + y, c[2]], 0.08, y > 0.9 ? 0.1 : 0.06);
      const posts = Math.round(Math.hypot(...sub(c, a)) / 0.2);
      for (let i = 1; i < posts; i++) {
        const p = mix(a, c, i / posts);
        timber.beam([p[0], FLOOR + 0.18, p[2]], [p[0], FLOOR + 0.62, p[2]], 0.035, 0.035, [1, 0, 0]);
      }
      collider.box([mid[0], FLOOR + 0.5, mid[2]], [size, 1.1, sizeZ]);
    }
  }
  hipRoof(tile, timber, { a: W + 1.7, b: D + 1.7, ai: W - 0.9, bi: D - 0.9, y: TOP + 0.52, h: 1.25, lift: 0.75 });
  // Clerestory between both roofs.
  const cw = W - 0.95, cd = D - 0.95, cy = TOP + 1.55, ct = cy + 0.95;
  for (const s of [-1, 1]) {
    lattice(timber, [-cw, 0, s * cd], [cw, 0, s * cd], cy, ct);
    lattice(timber, [s * cw, 0, -cd], [s * cw, 0, cd], cy, ct);
    paper.box([0, (cy + ct) / 2, s * (cd - 0.06)], [cw * 2, ct - cy, 0.01]).box([s * (cw - 0.06), (cy + ct) / 2, 0], [0.01, ct - cy, cd * 2]);
    for (const q of [-1, 1]) timber.box([s * cw, (cy + ct) / 2, q * cd], [0.2, ct - cy + 0.3, 0.2]);
  }
  hipRoof(tile, timber, { a: cw + 1.35, b: cd + 1.35, ai: cw * 0.62, bi: 0, y: ct + 0.02, h: 1.95, lift: 0.7 });
  // Lanterns.
  for (const x of [-W / 3, W / 3]) {
    timber.beam([x, TOP - 0.2, D + 0.45], [x, TOP - 0.62, D + 0.45], 0.015, 0.015, [1, 0, 0]);
    paper.tube([0, 0.15, 0.35, 0.65, 0.85, 1].map((t) => [x, TOP - 0.62 - t * 0.44, D + 0.45] as V3), (t) => 0.07 + 0.11 * Math.sin(Math.PI * t), 12);
  }
  // Low table and benches inside.
  timber.box([0, FLOOR + 0.42, -0.5], [1.5, 0.07, 0.8]);
  for (const x of [-0.62, 0.62]) timber.box([x, FLOOR + 0.2, -0.5], [0.08, 0.4, 0.62]);
  collider.box([0, FLOOR + 0.22, -0.5], [1.5, 0.46, 0.8]);

  addMesh(doc, 'timber', timber.data(), m.timber);
  addMesh(doc, 'planks', planks.data(), m.planks);
  addMesh(doc, 'stone', stone.data(), m.stone);
  addMesh(doc, 'tile', tile.data(), m.tile);
  addMesh(doc, 'paper', paper.data(), m.paper);
  addMesh(doc, 'collider', collider.data(), doc.createMaterial('collider'));
  console.log('pavilion tris', [timber, planks, stone, tile, paper].reduce((s, b) => s + b.indices.length / 3, 0));
  await writeGLB(doc, 'pavilion.glb');
}

async function bridge() {
  const doc = createDocument();
  const m = await materials(doc);
  m.tile.dispose(); m.paper.dispose(); m.stone.dispose();
  const timber = new Builder(), planks = new Builder(), collider = new Builder();
  const L = BRIDGE.length, W = 1.25, RISE = 1.75;
  const deck = (z: number) => RISE * (0.5 + 0.5 * Math.cos((z / (L / 2)) * Math.PI)) + 0.06;
  const n = Math.round(L / 0.27);
  for (let i = 0; i < n; i++) {
    const z0 = -L / 2 + (i * L) / n, z1 = z0 + L / n - 0.015;
    const wobble = Math.sin(i * 37.7) * 0.04;
    planks.beam([wobble, (deck(z0) + deck(z1)) / 2, (z0 + z1) / 2].map((v, k) => v - (k === 0 ? W + 0.08 : 0)) as V3,
      [W + 0.08 + wobble, (deck(z0) + deck(z1)) / 2, (z0 + z1) / 2], L / n - 0.02, 0.07, up, 0.5);
  }
  const seg = 26;
  for (let i = 0; i < seg; i++) {
    const z0 = -L / 2 + (i * L) / seg, z1 = z0 + L / seg, y0 = deck(z0), y1 = deck(z1);
    collider.beam([0, y0 - 0.21, z0], [0, y1 - 0.21, z1], W * 2 + 0.2, 0.5);
    for (const s of [-1, 1]) {
      const x = s * W;
      timber.beam([x * 0.86, y0 - 0.18, z0], [x * 0.86, y1 - 0.18, z1], 0.2, 0.28);
      timber.beam([x, y0 + 0.98, z0], [x, y1 + 0.98, z1], 0.11, 0.1);
      timber.beam([x, y0 + 0.52, z0], [x, y1 + 0.52, z1], 0.06, 0.07);
      collider.beam([x, y0 + 0.55, z0], [x, y1 + 0.55, z1], 0.14, 1.1);
      if (i % 2 === 0) {
        timber.box([x, y0 + 0.5, z0], [0.14, 1.25, 0.14]);
        timber.box([x, y0 + 1.16, z0], [0.19, 0.07, 0.19]);
      }
    }
  }
  for (const z of [-7.5, -2.6, 2.6, 7.5]) {
    for (const s of [-1, 1]) timber.beam([s * (W + 0.25), -5, z], [s * W * 0.8, deck(z) - 0.2, z], 0.26, 0.26, [0, 0, 1]);
    timber.box([0, deck(z) - 0.42, z], [W * 2 + 0.6, 0.22, 0.24]);
  }
  addMesh(doc, 'timber', timber.data(), m.timber);
  addMesh(doc, 'planks', planks.data(), m.planks);
  addMesh(doc, 'collider', collider.data(), doc.createMaterial('collider'));
  await writeGLB(doc, 'bridge.glb');
}

await Promise.all([pavilion(), bridge()]);
