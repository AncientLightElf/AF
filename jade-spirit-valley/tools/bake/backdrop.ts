/** Assembles the menu backdrop: painted scenery around the edges, mist filled in between, softened as if out of focus. */
import sharp from 'sharp';
import { TEXTURES } from './gltf.ts';

const REFERENCE = new URL('./reference/', import.meta.url).pathname, W = 1600, H = 900, S = 1.5;
type Point = [number, number];
interface Piece { file: string; width: number; height: number; x: number; y: number; flip?: boolean; soft?: number; keep: Point[] }
const west: Point[] = [[0, 0], [640, 0], [636, 95], [555, 135], [480, 125], [395, 150], [335, 205], [308, 290], [340, 312], [262, 335], [190, 395], [160, 480], [160, 565], [95, 605], [0, 640]];
const east: Point[] = [[0, 0], [434, 0], [434, 600], [396, 560], [335, 510], [345, 440], [318, 355], [245, 298], [160, 288], [100, 312], [88, 200], [48, 100], [0, 70]];
const rail: Point[] = [[0, 12], [147, 12], [147, 200], [0, 200]];
const pieces: Piece[] = [
  { file: 'scenery-west', width: 640, height: 600, x: 0, y: 0, keep: west }, { file: 'scenery-east', width: 434, height: 600, x: W - 434 * S, y: 0, keep: east },
  ...Array.from({ length: 8 }, (_, k): Piece => ({ file: 'scenery-rail', width: 147, height: 200, x: W - (k + 1) * 147 * S, y: H - 185 * S, flip: k % 2 === 1, soft: 1.5, keep: rail })),
];

/** A piece at its place on the plate, with a feathered cut-out. */
async function place({ file, width, height, x, y, flip, soft = 20, keep }: Piece): Promise<sharp.OverlayOptions> {
  const w = Math.round(width * S), h = Math.round(height * S);
  const mask = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}"/><polygon fill="#fff" points="${keep.map(([a, b]) => `${a * S},${b * S}`).join(' ')}"/></svg>`)).blur(soft).extractChannel(0).raw().toBuffer();
  const image = sharp(await sharp(REFERENCE + file + '.webp').resize(w, h, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer(), { raw: { width: w, height: h, channels: 3 } }).joinChannel(mask, { raw: { width: w, height: h, channels: 1 } });
  const ready = await sharp(await image.png().toBuffer()).flop(!!flip).png().toBuffer(), left = Math.round(x), top = Math.round(y);
  const cut = { left: Math.max(0, -left), top: Math.max(0, -top), width: Math.min(w + Math.min(0, left), W - Math.max(0, left)), height: Math.min(h + Math.min(0, top), H - Math.max(0, top)) };
  return { input: await sharp(ready).extract(cut).toBuffer(), left: Math.max(0, left), top: Math.max(0, top) };
}

const plate = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(await Promise.all(pieces.map(place))).raw().toBuffer();
// Fill the gaps from ever wider surroundings, on a coarse grid.
const Q = 8, w = W / Q, h = Math.ceil(H / Q), known = new Float32Array(w * h * 4);
for (let y = 0; y < H - 200 * S; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 4, k = (Math.floor(y / Q) * w + Math.floor(x / Q)) * 4, a = plate[i + 3] / 255 / (Q * Q);
  for (let c = 0; c < 3; c++) known[k + c] += plate[i + c] * a;
  known[k + 3] += a;
}
function gaussian(source: Float32Array, sigma: number): Float32Array {
  const reach = Math.ceil(sigma * 3), weight = Array.from({ length: reach + 1 }, (_, k) => Math.exp(-(k * k) / (2 * sigma * sigma)));
  const pass = (from: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(from.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = -reach; k <= reach; k++) {
      const X = x + k * dx, Y = y + k * dy;
      if (X >= 0 && X < w && Y >= 0 && Y < h) for (let c = 0; c < 4; c++) out[(y * w + x) * 4 + c] += from[(Y * w + X) * 4 + c] * weight[Math.abs(k)];
    }
    return out;
  };
  return pass(pass(source, 1, 0), 0, 1);
}
const mist = new Float32Array(w * h * 3);
for (const sigma of [44, 18, 8, 3]) {
  const wide = gaussian(known, sigma), full = 2 * Math.PI * sigma * sigma;
  for (let k = 0; k < w * h; k++) { const a = wide[k * 4 + 3], t = sigma === 44 ? 1 : Math.min(1, (a / full) * 2.2); if (a > 1e-6) for (let c = 0; c < 3; c++) mist[k * 3 + c] += (wide[k * 4 + c] / a - mist[k * 3 + c]) * t; }
}
const soft = await sharp(Buffer.from(Uint8Array.from(mist)), { raw: { width: w, height: h, channels: 3 } }).resize(W, H, { kernel: 'cubic', fit: 'fill' }).blur(8).raw().toBuffer();
const fill = Float32Array.from({ length: W * H * 3 }, (_, k) => { const i = Math.floor(k / 3), c = k % 3, a = plate[i * 4 + 3] / 255; return soft[k] * (1 - a) + plate[i * 4 + c] * a; });
const pixels = Buffer.from(Uint8Array.from(fill, (v) => Math.min(255, Math.max(0, v))));
await sharp(pixels, { raw: { width: W, height: H, channels: 3 } }).blur(2.2).webp({ quality: 84 }).toFile(TEXTURES + 'menu_backdrop.webp');
