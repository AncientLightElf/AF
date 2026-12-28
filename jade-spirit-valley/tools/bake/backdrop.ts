/** Assembles the main-screen backdrop: painted moonlit cut-outs set into generated cliffs, a lake and a starry sky. */
import sharp from 'sharp';
import { TEXTURES } from './gltf.ts';

// Positions are written for a plate 1600 wide; K scales them to the output.
const REFERENCE = new URL('./reference/', import.meta.url).pathname, K = 1.6, W = 1600 * K, H = 900 * K, S = 1600 / 1672, RAIL = 706, SHORE = 610;
type Color = [number, number, number];
const pieces: { file: string; x: number; y: number; flip?: boolean; soft?: number; key?: number }[] = [
  { file: 'night-moon', x: 643 * S, y: 0, flip: true, soft: 5 }, { file: 'night-palace', x: 655 * S, y: 0, soft: 14 }, { file: 'night-lantern', x: 0, y: 150 * S, soft: 6 }, { file: 'night-blossom', x: 425 * S, y: 0, soft: 2, key: 0.5 },
  { file: 'night-blossom', x: 0, y: 0, flip: true, soft: 2, key: 0.5 }, { file: 'night-blossom', x: 215 * S, y: 0, soft: 2, key: 0.5 }, { file: 'night-east', x: 1545 * S, y: 78 * S, soft: 5 },
];
const rails = Array.from({ length: 4 }, (_, k) => ({ file: 'night-rail', x: 1600 - (k + 1) * 499 * S, y: RAIL, flip: k % 2 === 1, soft: 0.5, key: 0.86 }));

async function place({ file, x, y, flip, soft = 14, key }: (typeof pieces)[number]): Promise<sharp.OverlayOptions> {
  const source = REFERENCE + file + '.webp', size = await sharp(source).metadata(), w = Math.round(size.width * S * K), h = Math.round(size.height * S * K), blur = soft * K;
  const image = await sharp(source).resize(w, h, { kernel: 'lanczos3' }).sharpen({ sigma: 1.1, m1: 0.6, m2: 2.2 }).flop(!!flip).ensureAlpha().raw().toBuffer(), pad = Math.ceil(blur * 3);
  // Edges on the border of the plate stay solid, all others fade out.
  const open = { top: y > 0 ? pad : 0, left: x > 0 && soft > 1 ? pad : 0, right: x * K + w < W - 3 && soft > 1 ? pad : 0, bottom: pad };
  const mask = await sharp(image, { raw: { width: w, height: h, channels: 4 } }).extractChannel(3).png().toBuffer();
  const wide = await sharp(mask).extend({ ...open, background: '#000' }).png().toBuffer();
  const edge = await sharp(await sharp(wide).blur(blur).png().toBuffer()).extract({ left: open.left, top: open.top, width: w, height: h }).extractChannel(0).raw().toBuffer();
  // Feather inwards only: outside the cut there is no picture to show.
  for (let k = 0; k < w * h; k++) image[k * 4 + 3] = Math.min(image[k * 4 + 3], Math.max(0, edge[k] * 2 - 255));
  // Keeps the warm petals and wood and drops the blue behind them.
  if (key) for (let k = 0; k < w * h; k++) image[k * 4 + 3] *= step(4, 34, image[k * 4] - image[k * 4 + 2] * key);
  const left = Math.round(x * K), top = Math.round(y * K), skip = Math.max(0, -left);
  const cut = await sharp(image, { raw: { width: w, height: h, channels: 4 } }).extract({ left: skip, top: 0, width: Math.min(w - skip, W - Math.max(0, left)), height: Math.min(h, H - top) }).png().toBuffer();
  return { input: cut, left: Math.max(0, left), top };
}
const layer = async (list: typeof pieces) => sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(await Promise.all(list.map(place))).raw().toBuffer();

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
function noise(x: number, y: number): number {
  const X = Math.floor(x), Y = Math.floor(y), u = step(0, 1, x - X), v = step(0, 1, y - Y);
  return mix(mix(hash(X, Y), hash(X + 1, Y), u), mix(hash(X, Y + 1), hash(X + 1, Y + 1), u), v);
}
const fbm = (x: number, y: number, octaves = 5) => { let sum = 0, a = 0.5; for (let k = 0; k < octaves; k++) { sum += a * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 31; a *= 0.5; } return sum / (1 - 0.5 ** octaves); };
/** Height of a line through the given points. */
const along = (points: [number, number][], x: number) => { let i = 1; while (i < points.length - 1 && points[i][0] < x) i++; const [a, b] = [points[i - 1], points[i]]; return mix(a[1], b[1], Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])))); };

/** Karst towers: broad noise raised to steep sides and rounded tops. */
const towers = (x: number, seed: number, width: number, low: number, high: number) => { const n = fbm(x / width + seed, seed * 7, 3); return mix(low, high, step(0.38, 0.68, n)) - 14 * fbm(x / 13 + seed, 3, 3); };
interface Ridge { top: Float32Array; rock: Color; light: Color; haze: Color; seed: number; grain: number; rough: number }
const column = (line: (x: number) => number) => Float32Array.from({ length: W }, (_, i) => line(i / K));
const ridges: Ridge[] = [
  { top: column((x) => towers(x, 3.1, 95, 540, 330)), rock: [70, 86, 164], light: [146, 160, 226], haze: [112, 120, 200], seed: 1, grain: 0.4, rough: 8 },
  { top: column((x) => towers(x, 8.4, 120, 585, 400)), rock: [52, 64, 136], light: [128, 140, 214], haze: [104, 110, 190], seed: 2, grain: 0.6, rough: 10 },
  // Cliffs that carry the palace and frame its waterfall.
  { top: column((x) => along([[585, 640], [604, 470], [612, 330], [628, 222], [700, 219], [755, 232], [800, 264], [840, 292], [868, 320], [873, 470], [880, 600], [928, 600], [934, 420], [940, 184], [1000, 174], [1120, 168], [1186, 168], [1204, 250], [1222, 380], [1262, 440], [1284, 560], [1330, 640]], x) - 9 * fbm(x / 6, 9, 4) + 4), rock: [42, 48, 108], light: [142, 144, 216], haze: [96, 102, 182], seed: 3, grain: 0.95, rough: 16 },
  { top: column((x) => along([[0, 346], [70, 344], [112, 366], [142, 450], [205, 500], [236, 580], [330, 640], [1380, 640], [1432, 520], [1462, 380], [1500, 330], [1528, 246], [1600, 236]], x) - 14 * fbm(x / 8, 5, 4)), rock: [30, 34, 84], light: [118, 114, 190], haze: [88, 92, 172], seed: 4, grain: 0.95, rough: 16 },
];

const painted = await layer(pieces), rail = await layer(rails), out = new Float32Array(W * H * 3);
// The moon keeps only its own glow, and the palace no edge of sky.
for (let y = 0; y < 270 * K; y++) for (let x = 600 * K; x < 1240 * K; x++) {
  const X = x / K, Y = y / K;
  painted[(y * W + x) * 4 + 3] *= (X < 700 && Y < 200 ? step(138, 112, Math.hypot(X - 740, Y - 118)) : 1) * (X > 955 ? step(74, 104, Y + 12 * fbm(X / 20, 1)) * step(1196, 1160, X) : 1);
}
const TOP: Color = [15, 26, 82], MID: Color = [44, 66, 148], LOW: Color = [132, 126, 204];
const near = await sharp(painted, { raw: { width: W, height: H, channels: 4 } }).extractChannel(3).blur(26 * K).raw().toBuffer();
const tint = await sharp(painted, { raw: { width: W, height: H, channels: 4 } }).blur(20 * K).raw().toBuffer();
for (let y = 0; y < SHORE * K; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x, X = x / K, Y = y / K, c: Color = [0, 0, 0], h = Y / SHORE;
  const cloud = step(0.5, 0.85, fbm(X / 260, Y / 70 + 5)) * step(0.1, 0.7, h), moon = Math.exp(-Math.hypot(X - 740, Y - 110) / 240);
  const m = Math.min(1, near[i] / 112) * step(0, 40, tint[i * 4 + 3]) * (X < 600 || X > 1400 ? 0.35 : X < 700 ? 0.25 : 1);
  for (let k = 0; k < 3; k++) {
    let v = h < 0.5 ? mix(TOP[k], MID[k], h * 2) : mix(MID[k], LOW[k], h * 2 - 1);
    v += cloud * [34, 30, 46][k] + moon * [70, 74, 96][k] + Math.max(0, 1 - Math.abs(Math.hypot(X - 740, Y - 118) - 108) / 60) ** 2 * [70, 62, 84][k];
    // Around a cut-out the sky takes its colours, so no outline shows.
    c[k] = mix(v, tint[i * 4 + k], m);
  }
  const a = painted[i * 4 + 3] / 255;
  for (let k = 0; k < 3; k++) c[k] = mix(c[k], painted[i * 4 + k], a);
  // Blossoms, lantern and trees hang in front of the cliffs and thin out where their cut-outs end.
  const front = Y < 70 ? 1 : X < 285 ? (X > 40 && X < 64 && Y < 374 ? 1 : step(362, 330, Y)) : X > 1470 ? step(256, 226, Y) : 0;
  for (const r of ridges) {
    const warp = (fbm(X / 14 + r.seed, Y / 20, 4) - 0.5) * r.rough * 2, at = Math.min(W - 1, Math.max(0, Math.round((X + warp) * K))), edge = r.top[at], d = Y - edge, cover = Math.min(1, Math.max(0, d * K * 0.8 + 0.5)) * (1 - a * front);
    if (cover <= 0) continue;
    const slope = r.top[Math.min(W - 1, at + 8)] - r.top[Math.max(0, at - 8)], face = Math.min(1, Math.max(0, 0.5 + slope * (X < 740 ? -0.02 : 0.02)));
    // Relief lit from the moon: the slope of a rock height field, taken across a short step.
    const from = X < 740 ? 1 : -1, relief = (x: number, y: number) => fbm(x / 26 + r.seed * 50, y / 44 + warp * 0.02, 6), rise = relief(X, Y) - relief(X + from * 2.2, Y - 2.6), fine = relief(X * 2.3, Y * 2.3) - relief((X + from * 1.4) * 2.3, (Y - 1.6) * 2.3);
    const bush = step(0.5, 0.6, fbm(X / 5 + r.seed * 20, Y / 5, 4)) * Math.exp(-d / 20) * (r.grain > 0.7 ? 1 : 0.35);
    const lit = Math.min(1, Math.exp(-d / 4) * 0.4 + step(-0.01, 0.1, rise * 0.8 + fine * 0.5) * r.grain * (0.45 + 0.55 * face) * 0.85), dark = 1 - 0.55 * r.grain * step(0.01, -0.08, rise * 0.8 + fine * 0.5);
    const haze = step(0.1, 1, (Y - edge * 0.4 - SHORE * 0.6 + 90) / 200 + 0.5 * (fbm(X / 110 + r.seed, Y / 26) - 0.5)) * 0.9;
    for (let k = 0; k < 3; k++) c[k] = mix(c[k], mix(mix(mix(r.rock[k] * dark, r.light[k], lit), [36, 66, 96][k], bush * 0.8), r.haze[k], haze), cover);
  }
  for (let k = 0; k < 3; k++) out[i * 3 + k] = c[k];
}
// The lake mirrors the scene in broken strips, brightest under the moon.
for (let y = Math.floor(SHORE * K); y < H; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 3, X = x / K, Y = y / K, d = Y - SHORE, wave = fbm(X / 60, Y * 0.9, 4) - 0.5;
  const sx = Math.min(W - 1, Math.max(0, Math.round(x + wave * 46 * K * step(0, 40, d)))), sy = Math.max(0, Math.round((SHORE - 2 - d * 3.1 - wave * 26) * K)), from = (Math.min(sy, Math.floor(SHORE * K) - 1) * W + sx) * 3;
  const glint = step(0.62, 0.8, fbm(X / 26 + 40, Y / 1.5, 4)) * (0.25 + 0.75 * Math.exp(-(((X - 760) / 210) ** 2)));
  for (let k = 0; k < 3; k++) out[i + k] = mix(out[from + k] * 0.66 + [8, 10, 26][k], [226, 220, 255][k], glint * 0.6);
}
for (let k = 0; k < W * H; k++) { const a = rail[k * 4 + 3] / 255; for (let c = 0; c < 3; c++) out[k * 3 + c] = mix(out[k * 3 + c], rail[k * 4 + c], a); }
// Below the railing the deck falls into shade, where the menu bar sits.
for (let y = Math.floor((RAIL + 52) * K); y < H; y++) for (let x = 0; x < W; x++) {
  const X = x / K, t = (y / K - RAIL - 52) / (900 - RAIL - 52), plank = Math.abs(((((X - 800) / (0.35 + t * 1.4)) % 90) + 90) % 90 - 45) > 44 ? 0.55 : 1, grain = 0.8 + 0.4 * fbm((X - 800) / (0.35 + t * 1.4) / 3, t * 5);
  for (const [c, v] of [62, 34, 62].entries()) out[(y * W + x) * 3 + c] = v * plank * grain * (1 - 0.6 * t);
}
const stars = Array.from({ length: 170 }, (_, k) => { const x = hash(k, 1) * W, y = hash(k, 2) ** 1.4 * 330 * K, i = Math.floor(y) * W + Math.floor(x); return painted[i * 4 + 3] || ridges.some((r) => y / K > r.top[Math.floor(x)] - 4) ? '' : `<circle cx="${x}" cy="${y}" r="${0.7 + hash(k, 3) ** 3 * 2}" fill="#fff" opacity="${0.35 + hash(k, 4) * 0.6}"/>`; }).join('');
await sharp(Buffer.from(Uint8Array.from(out, (v) => Math.min(255, Math.max(0, v)))), { raw: { width: W, height: H, channels: 3 } })
  .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${stars}</svg>`) }]).webp({ quality: 88 }).toFile(TEXTURES + 'menu_backdrop.webp');
