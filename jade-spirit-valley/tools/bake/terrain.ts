/** Bakes the eroded heightfield (uint16) and the surface mask (RGBA8). */
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';
import {
  CASCADES, EAST_TRAIL, HEIGHT_MIN, HEIGHT_RANGE, HEIGHT_RES as N, LAKE, PAVILION, PAVILION_TRAIL, RIVER_HALF_WIDTH,
  RIVER_NORTH, RIVER_SOUTH, TRAIL, VALLEY_TRAIL, WEST_TRAIL, WORLD_SIZE, GATE, HOUSES, LAKE_TRAIL, SUMMIT, SUMMIT_TRAIL, VILLAGE_TRAIL, paddy, slope, type Vec2, type Vec3,
} from '../../src/shared/layout.ts';
import { clamp, fbm2, lerp, mulberry32, noise2, ridged2, smoothstep } from '../../src/shared/noise.ts';

const OUT = new URL('../../public/assets/terrain/', import.meta.url).pathname;
const CELL = WORLD_SIZE / (N - 1);

function catmull<T extends readonly number[]>(points: T[], steps: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push(p[1].map((_, k) =>
        0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t
          + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t ** 3)));
    }
  }
  out.push([...points[points.length - 1]]);
  return out;
}

/** Distance to a polyline and the interpolated y (index 1 of xyz points). */
function polyline(points: number[][], x: number, z: number, xyz: boolean): [distance: number, y: number] {
  let best = Infinity, y = 0;
  const zi = xyz ? 2 : 1;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const dx = b[0] - a[0], dz = b[zi] - a[zi];
    const t = clamp(((x - a[0]) * dx + (z - a[zi]) * dz) / (dx * dx + dz * dz || 1));
    const d = (x - a[0] - dx * t) ** 2 + (z - a[zi] - dz * t) ** 2;
    if (d < best) { best = d; if (xyz) y = lerp(a[1], b[1], t); }
  }
  return [Math.sqrt(best), y];
}

const river = [catmull<Vec2>(RIVER_NORTH, 6), catmull<Vec2>(RIVER_SOUTH, 6)];
const trails = [TRAIL, EAST_TRAIL, PAVILION_TRAIL, VALLEY_TRAIL, WEST_TRAIL, VILLAGE_TRAIL, LAKE_TRAIL, SUMMIT_TRAIL].map((t) => catmull<Vec3>(t, 6));
const cascades = CASCADES.map((c) => ({ width: c.width, line: c.points.map((p) => [...p]) }));

/** Signed distance to the shoreline, negative in water. */
function shore(x: number, z: number): number {
  let d = Infinity;
  for (const [cx, cz, rx, rz] of LAKE) {
    const k = Math.hypot((x - cx) / rx, (z - cz) / rz);
    d = Math.min(d, (k - 1) * Math.min(rx, rz));
  }
  for (const line of river) {
    const w = RIVER_HALF_WIDTH + noise2(x * 0.02, z * 0.02) * 2.5;
    d = Math.min(d, polyline(line, x, z, false)[0] - w);
  }
  return d + fbm2(x * 0.09, z * 0.09, 3) * 3.2;
}

const height = new Float32Array(N * N);
const shoreDist = new Float32Array(N * N);
const trailMask = new Float32Array(N * N);
const locked = new Float32Array(N * N);
/** 1 on flooded beds, half on their banks. */
const paddies = new Float32Array(N * N);

/** Where the mountains make room: the village slope, the western lake and the ways there. */
const passes = [VILLAGE_TRAIL, LAKE_TRAIL, SUMMIT_TRAIL.slice(0, 5)].map((t) => catmull<Vec3>(t, 3));
function open(x: number, z: number): number {
  const rough = fbm2(x * 0.03, z * 0.03, 3) * 14, at = (cx: number, cz: number, inner: number, outer: number) => smoothstep(outer, inner, Math.hypot(x - cx, z - cz) + rough);
  let best = Math.max(at(158, 86, 60, 88), at(-190, 62, 46, 92));
  if (best < 1) for (const line of passes) best = Math.max(best, smoothstep(34, 12, polyline(line, x, z, true)[0] + rough * 0.5));
  return best;
}

function rawHeight(x: number, z: number, d: number): number {
  if (d < 0) return -0.12 - 2.6 * smoothstep(0, 15, -d) - 0.25 * Math.min(1, -d) + fbm2(x * 0.25, z * 0.25, 3) * 0.3;

  const bank = 1.3 * smoothstep(0, 7, d) + smoothstep(8, 60, d) * 2.4;
  const roll = fbm2(x * 0.021, z * 0.021, 5) * 7 * smoothstep(4, 50, d) + fbm2(x * 0.14, z * 0.14, 3) * 0.55 * smoothstep(0, 6, d);
  const axis = -10 + Math.sin(z * 0.012) * 26;
  const side = Math.abs(x - axis) + fbm2(x * 0.012, z * 0.012, 4) * 60;
  const south = z - 235 + fbm2(x * 0.015 + 9, z * 0.015, 3) * 40;
  const wall = (1 - open(x, z)) * Math.max(smoothstep(92, 235, side), smoothstep(0, 130, south) * smoothstep(14, 60, d));
  const ridge = ridged2(x * 0.0125, z * 0.0125, 6);
  return bank + Math.max(roll, -bank * 0.6) + wall * (22 + ridge * 62) * (1 - 0.68 * Math.max(smoothstep(190, 110, Math.hypot(x + 190, z - 62)), smoothstep(180, 105, Math.hypot(x - 175, z - 88)))) * smoothstep(8, 60, d);
}

const t0 = Date.now();
for (let j = 0; j < N; j++) {
  for (let i = 0; i < N; i++) {
    const x = i * CELL - WORLD_SIZE / 2, z = j * CELL - WORLD_SIZE / 2, k = j * N + i;
    const d = shoreDist[k] = shore(x, z);
    let h = rawHeight(x, z, d);

    // Mossy waterfall hill, west of the lake.
    const wobble = fbm2(x * 0.08, z * 0.08, 4) * 7;
    const hill = Math.hypot((x + 84) / 1.05, (z + 8) / 1.25) + wobble;
    const terrace = 14.8 * smoothstep(33, 26.5, hill) * 0.52 + 14.8 * smoothstep(41, 36, hill) * 0.28 + 14.8 * smoothstep(52, 41, hill) * 0.2;
    if (d > 0) h = Math.max(h, Math.min(1, d / 4) * terrace + fbm2(x * 0.1, z * 0.1, 3) * 0.9);

    // Pavilion bluff.
    const [px, , pz] = PAVILION.position;
    const bluff = Math.hypot(x - px, z - pz) + fbm2(x * 0.1 + 5, z * 0.1, 3) * 5;
    const top = smoothstep(21, 14.5, bluff);
    if (d > 0) h = lerp(h, Math.max(h, PAVILION.plateau), top);
    h = lerp(h, PAVILION.plateau, smoothstep(13, 9, Math.hypot(x - px, z - pz)));
    let lock = top;

    // Village slope rising to the temple gate, with a cliff behind it.
    const near = Math.hypot(x - 160, z - 88);
    const settled = smoothstep(84, 62, near + fbm2(x * 0.05, z * 0.05, 3) * 8) * smoothstep(100, 122, x);
    h = lerp(h, slope(x, z) + fbm2(x * 0.06, z * 0.06, 3) * 0.7, settled);
    const face = (x - GATE.x - 4 - Math.abs(z - GATE.z) * 0.05) + fbm2(x * 0.09, z * 0.09, 3) * 3, flank = smoothstep(78, 52, Math.abs(z - GATE.z));
    h = Math.max(h, lerp(h, GATE.y + (19 + 5 * noise2(z * 0.06, 3)) * smoothstep(0, 8, face) * smoothstep(74, 40, Math.abs(z - GATE.z) + (face - 9) * 0.4), flank * (face > 0 ? 1 : 0)));
    lock = Math.max(lock, settled, flank * smoothstep(-6, 0, face));
    // Court in front of the gate.
    const court = smoothstep(15, 10, Math.hypot((x - GATE.x + 8) / 1.1, z - GATE.z));
    h = lerp(h, GATE.y, court * (face < 1 ? 1 : 0));
    // Twin summit: a lone peak above lower hills.
    const peak = Math.hypot(x - SUMMIT.x, z - SUMMIT.z), rough = ridged2(x * 0.03, z * 0.03, 4);
    if (peak < 118) {
      const cone = SUMMIT.y * smoothstep(80, 13, peak + fbm2(x * 0.05, z * 0.05, 3) * 7) + rough * 7 * smoothstep(14, 34, peak);
      h = lerp(h, Math.max(cone, Math.min(h, 6 + h * 0.3)), smoothstep(116, 78, peak));
      h = lerp(h, SUMMIT.y + noise2(x * 0.2, z * 0.2) * 0.2, smoothstep(17, 11, peak));
      lock = Math.max(lock, smoothstep(40, 20, peak));
    }
    for (const { x: hx, z: hz, y, scale } of HOUSES) {
      const pad = smoothstep(16 * scale + 5, 14 * scale, Math.hypot(x - hx, z - hz));
      h = lerp(h, y, pad);
    }
    const field = paddy(x, z);
    if (field) {
      h = lerp(h, field.edge < 0.75 ? field.y + 0.34 : field.y - 0.14, smoothstep(0, 0.5, field.edge + 0.4));
      paddies[k] = field.edge < 0.75 ? 0.5 : 1;
      lock = 1;
    }

    for (const line of trails) {
      const [dist, y] = polyline(line, x, z, true);
      if (dist > 9) continue;
      const w = smoothstep(7.5, 1.5, dist);
      h = lerp(h, y + noise2(x * 0.7, z * 0.7) * 0.05, w);
      trailMask[k] = Math.max(trailMask[k], smoothstep(2.1, 0.9, dist + noise2(x * 0.6, z * 0.6) * 0.55));
      lock = Math.max(lock, w);
    }
    for (const { width, line } of cascades) {
      const [dist, y] = polyline(line, x, z, true);
      if (dist > width + 6) continue;
      const w = smoothstep(width + 4, width * 0.55, dist);
      h = lerp(h, y - 0.42 + smoothstep(width * 0.3, width, dist) * 0.8, w);
      lock = Math.max(lock, w);
    }
    height[k] = h;
    locked[k] = Math.max(lock, smoothstep(16, 4, d), smoothstep(60, 46, hill));
  }
}
console.log('base field', Date.now() - t0, 'ms');

/** Droplet erosion, skipped where the layout is authored. */
function erode(drops: number): void {
  const rnd = mulberry32(7);
  const free = (k: number) => 1 - locked[k];
  for (let n = 0; n < drops; n++) {
    let x = 2 + rnd() * (N - 5), y = 2 + rnd() * (N - 5), vx = 0, vy = 0, speed = 1, water = 1, sediment = 0;
    for (let life = 0; life < 48; life++) {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * N + i;
      const a = height[k], b = height[k + 1], c = height[k + N], e = height[k + N + 1];
      const gx = (b - a) * (1 - v) + (e - c) * v, gy = (c - a) * (1 - u) + (e - b) * u;
      const h = lerp(lerp(a, b, u), lerp(c, e, u), v);
      vx = vx * 0.25 - gx * 0.75; vy = vy * 0.25 - gy * 0.75;
      const len = Math.hypot(vx, vy);
      if (len < 1e-5) break;
      vx /= len; vy /= len;
      x += vx; y += vy;
      if (x < 2 || y < 2 || x > N - 4 || y > N - 4) break;
      const i2 = Math.floor(x), j2 = Math.floor(y), k2 = j2 * N + i2;
      const dh = lerp(lerp(height[k2], height[k2 + 1], x - i2), lerp(height[k2 + N], height[k2 + N + 1], x - i2), y - j2) - h;
      const capacity = Math.max(-dh, 0.01) * speed * water * 5;
      const w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v], ks = [k, k + 1, k + N, k + N + 1];
      if (sediment > capacity || dh > 0) {
        const drop = dh > 0 ? Math.min(dh, sediment) : (sediment - capacity) * 0.3;
        sediment -= drop;
        ks.forEach((q, m) => { height[q] += drop * w[m] * free(q); });
      } else {
        const take = Math.min((capacity - sediment) * 0.28, -dh);
        ks.forEach((q, m) => { height[q] -= take * w[m] * free(q); });
        sediment += take * free(k);
      }
      speed = Math.sqrt(Math.max(0.01, speed * speed - dh * 3));
      water *= 0.98;
    }
  }
}
erode(260_000);
console.log('eroded', Date.now() - t0, 'ms');

// Erosion must not dig ponds below the water table.
for (let k = 0; k < N * N; k++) if (shoreDist[k] > 1.5) height[k] = Math.max(height[k], 0.45);

const packed = new Uint16Array(N * N);
const mask = Buffer.alloc(N * N * 4);
for (let j = 0; j < N; j++) {
  for (let i = 0; i < N; i++) {
    const k = j * N + i;
    packed[k] = Math.round(clamp((height[k] - HEIGHT_MIN) / HEIGHT_RANGE) * 65535);
    const l = height[k - (i > 0 ? 1 : 0)], r = height[k + (i < N - 1 ? 1 : 0)];
    const u = height[k - (j > 0 ? N : 0)], b = height[k + (j < N - 1 ? N : 0)];
    const steep = Math.hypot(r - l, b - u) / (2 * CELL);
    const curvature = clamp(0.5 + (l + r + u + b - 4 * height[k]) * 0.35);
    const x = i * CELL - WORLD_SIZE / 2, z = j * CELL - WORLD_SIZE / 2;
    const [px, , pz] = PAVILION.position;
    const clearing = smoothstep(7.2, 8.6, Math.hypot(x - px, z - pz));
    const grass = smoothstep(0.95, 0.5, steep) * smoothstep(0.35, 1.0, height[k]) * (1 - trailMask[k]) * clearing * (paddies[k] === 1 ? 0 : 1) * (Math.hypot(x + 190, z - 62) < 62 ? smoothstep(0.9, 1.5, height[k]) : 1);
    mask[k * 4] = trailMask[k] * 255;
    mask[k * 4 + 1] = grass * 255;
    mask[k * 4 + 2] = curvature * 255;
    mask[k * 4 + 3] = clamp(0.5 + shoreDist[k] / 80) * 255;
  }
}
writeFileSync(OUT + 'height.u16', packed);
writeFileSync(OUT + 'mask.rgba', mask);

// Shaded preview for checking the layout by eye.
if (process.argv[2]) {
  const img = Buffer.alloc(N * N * 3);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i;
    const s = clamp(0.6 - (height[k + 1] - height[k - 1]) * 0.28 - (height[k + N] - height[k - N]) * 0.2);
    const wet = height[k] < 0;
    img[k * 3] = wet ? 40 : 230 * s * (trailMask[k] > 0.5 ? 1.1 : 0.7);
    img[k * 3 + 1] = wet ? 110 : 230 * s;
    img[k * 3 + 2] = wet ? 150 : 140 * s;
  }
  await sharp(img, { raw: { width: N, height: N, channels: 3 } }).png().toFile(process.argv[2]);
}
console.log('done', Date.now() - t0, 'ms');
