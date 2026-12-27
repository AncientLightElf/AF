/** Assembles the main-screen backdrop: painted moonlit scenery with mist filled in between. */
import sharp from 'sharp';
import { TEXTURES } from './gltf.ts';

const REFERENCE = new URL('./reference/', import.meta.url).pathname, W = 1600, H = 900, S = W / 1672, RAIL = 706;
/** Cut-outs at their place on the plate, in plate pixels; `soft` feathers the edge. */
const pieces: { file: string; x: number; y: number; flip?: boolean; soft?: number }[] = [
  { file: 'night-moon', x: 643 * S, y: 0, flip: true, soft: 5 }, { file: 'night-palace', x: 655 * S, y: 0, soft: 18 }, { file: 'night-lantern', x: 0, y: 150 * S, soft: 8 }, { file: 'night-blossom', x: 425 * S, y: 0, soft: 4 },
  { file: 'night-blossom', x: 0, y: 0, flip: true, soft: 4 }, { file: 'night-blossom', x: 215 * S, y: 0, soft: 4 }, { file: 'night-east', x: 1545 * S, y: 78 * S, soft: 6 },
  ...Array.from({ length: 4 }, (_, k) => ({ file: 'night-rail', x: W - (k + 1) * 499 * S, y: RAIL, flip: k % 2 === 1, soft: 0.5 })),
];

async function place({ file, x, y, flip, soft = 14 }: (typeof pieces)[number]): Promise<sharp.OverlayOptions> {
  const source = REFERENCE + file + '.webp', size = await sharp(source).metadata(), w = Math.round(size.width * S), h = Math.round(size.height * S);
  const image = await sharp(source).resize(w, h).flop(!!flip).ensureAlpha().raw().toBuffer(), pad = Math.ceil(soft * 3);
  // Edges on the border of the plate stay solid, all others fade out.
  const open = { top: y > 0 ? pad : 0, left: x > 0 && soft > 1 ? pad : 0, right: x + w < W - 2 && soft > 1 ? pad : 0, bottom: pad };
  const mask = await sharp(image, { raw: { width: w, height: h, channels: 4 } }).extractChannel(3).png().toBuffer();
  const wide = await sharp(mask).extend({ ...open, background: '#000' }).png().toBuffer();
  const edge = await sharp(await sharp(wide).blur(soft).png().toBuffer()).extract({ left: open.left, top: open.top, width: w, height: h }).extractChannel(0).raw().toBuffer();
  // Feather inwards only: outside the cut there is no picture to show.
  for (let k = 0; k < w * h; k++) image[k * 4 + 3] = Math.min(image[k * 4 + 3], Math.max(0, edge[k] * 2 - 255));
  const left = Math.round(x), top = Math.round(y), skip = Math.max(0, -left);
  const cut = await sharp(image, { raw: { width: w, height: h, channels: 4 } }).extract({ left: skip, top: 0, width: Math.min(w - skip, W - Math.max(0, left)), height: Math.min(h, H - top) }).png().toBuffer();
  return { input: cut, left: Math.max(0, left), top };
}

const plate = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(await Promise.all(pieces.map(place))).raw().toBuffer();
// Fill the gaps from ever wider surroundings, on a coarse grid.
const Q = 8, w = W / Q, h = Math.ceil(H / Q), known = new Float32Array(w * h * 4);
for (let y = 0; y < RAIL; y++) for (let x = 0; x < W; x++) {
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
// Night sky, far ridges and stars; the mist only tints them.
const ridge = (base: number, height: number, seed: number) => `M0 ${H} ${Array.from({ length: 41 }, (_, k) => `L${k * 40} ${base - height * Math.abs(Math.sin(k * 0.55 + seed) * Math.sin(k * 0.21 + seed * 2) + 0.35 * Math.sin(k * 1.7 + seed))}`).join(' ')} L${W} ${H}Z`;
const stars = Array.from({ length: 90 }, (_, k) => `<circle cx="${(k * 397) % W}" cy="${(k * k * 31) % 330}" r="${0.5 + (k % 4) * 0.28}" fill="#fff" opacity="${0.35 + (k % 5) * 0.12}"/>`).join('');
const sky = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>
  <linearGradient id="s" x2="0" y2="1"><stop stop-color="#16245c"/><stop offset=".35" stop-color="#33468f"/><stop offset=".68" stop-color="#6470b8"/><stop offset=".78" stop-color="#7a78bd"/></linearGradient>
  <filter id="b" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="7"/></filter></defs>
  <rect width="${W}" height="${H}" fill="url(#s)"/>${stars}<g filter="url(#b)"><path d="${ridge(520, 210, 1.3)}" fill="#3c4c97" opacity=".7"/><path d="${ridge(640, 190, 4.1)}" fill="#34407f" opacity=".6"/></g></svg>`)).removeAlpha().raw().toBuffer();
// Around a cut-out the mist takes its colours, so no outline shows.
const near = await sharp(plate, { raw: { width: W, height: H, channels: 4 } }).extractChannel(3).blur(34).raw().toBuffer();
const fill = Float32Array.from({ length: W * H * 3 }, (_, k) => {
  const i = Math.floor(k / 3), c = k % 3, a = plate[i * 4 + 3] / 255, m = 0.15 + Math.min(0.5, near[i] / 255) * Math.min(1, Math.max(0, (RAIL - 60 - i / W) / 60));
  return (soft[k] * m + sky[k] * (1 - m)) * (1 - a) + plate[i * 4 + c] * a;
});
// Below the railing the deck falls into shade, where the menu bar sits.
for (let y = RAIL + 52; y < H; y++) for (let x = 0; x < W; x++) for (const [c, v] of [38, 22, 48].entries()) fill[(y * W + x) * 3 + c] = v * (1 - 0.6 * ((y - RAIL - 52) / (H - RAIL - 52)));
const pixels = Buffer.from(Uint8Array.from(fill, (v) => Math.min(255, Math.max(0, v))));
await sharp(pixels, { raw: { width: W, height: H, channels: 3 } }).blur(0.8).webp({ quality: 84 }).toFile(TEXTURES + 'menu_backdrop.webp');
