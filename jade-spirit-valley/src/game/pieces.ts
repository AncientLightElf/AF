import type { Object3D } from 'three';
import type { Cost } from './bag.ts';
import { cached } from './models.ts';
import { Sculpt, type Point } from './shapes.ts';

/** Cells of a house are 2 m wide, storeys 2.6 m high. */
export const CELL = 2, STOREY = 2.6;
export type PieceGroup = 'Stasiun' | 'Rangka' | 'Atap' | 'Perabot' | 'Halaman';
export const PIECE_GROUPS: readonly PieceGroup[] = ['Stasiun', 'Rangka', 'Atap', 'Perabot', 'Halaman'];
/** `base` starts a house on the ground; `cell` fills a cell, `edge` stands on the line between two, `post` on a corner; `free` goes anywhere firm. */
export type Fit = 'base' | 'cell' | 'edge' | 'post' | 'free';
export interface Solid { at: Point; half: Point; turn?: number }
export interface Piece {
  id: string; name: string; about: string; group: PieceGroup; cost: Cost; fit: Fit;
  /** Boxes that block the way, from the foot of the piece. */
  solids: readonly Solid[];
  /** Lowest work bench that must have been built. */
  bench?: number;
  store?: number; light?: { color: number; y: number; power: number };
  /** Another piece it can be improved into, and the price. */
  next?: { id: string; cost: Cost };
  sculpt: (s: Sculpt) => void;
}
export const PIECES = new Map<string, Piece>();
export const piece = (id: string): Piece => { const p = PIECES.get(id); if (!p) throw new Error(`Bangunan "${id}" tidak dikenal`); return p; };
export const pieceModel = (id: string): Object3D => cached(`piece:${id}`, () => { const s = new Sculpt(id.length * 97 + id.charCodeAt(0)); piece(id).sculpt(s); return s; });

const TIMBER = '#7d4f2e', PALE = '#a87a4a', LACQUER = '#7d2520', PLASTER = '#e8dfc9', TILE = '#3d5f5b', GOLD = '#c9a04a', STONE = '#9a9c9c', BRICK = '#a8523a', IRON = '#4b5058', JADE = '#5fd0a4';
const put = (p: Piece) => PIECES.set(p.id, p);
const H = STOREY;
const wide: Solid[] = [{ at: [0, H / 2, 0], half: [1, H / 2, 0.08] }];
const frame = (s: Sculpt, color = LACQUER) => { for (const x of [-0.94, 0.94]) s.box('wood', color, [0.12, H, 0.14], [x, H / 2, 0]); for (const y of [0.07, H - 0.07]) s.box('wood', color, [1.78, 0.14, 0.12], [0, y, 0]); };
const lattice = (s: Sculpt, x: number, y: number, w: number, h: number) => {
  for (let i = 1; i < 5; i++) s.box('wood', TIMBER, [0.024, h, 0.03], [x - w / 2 + (w * i) / 5, y, 0], undefined, 0.004);
  for (let i = 1; i < 4; i++) s.box('wood', TIMBER, [w, 0.024, 0.03], [x, y - h / 2 + (h * i) / 4, 0], undefined, 0.004);
  s.box('cloth', '#f3e6c4', [w, h, 0.008], [x, y, 0], undefined, 0.002);
};

/* Stations */
const flames = (s: Sculpt, y: number, k = 1) => { for (let i = 0; i < 5; i++) { const a = i * 1.26, r = i ? 0.08 * k : 0; s.chunk('stone', '#2a2321', 0.06 * k, [Math.cos(a) * r, y, Math.sin(a) * r]); } };
put({
  id: 'campfire', name: 'Api unggun', about: 'Memasak, menghangatkan badan, dan menerangi malam.', group: 'Stasiun', cost: { wood: 5, coal: 3 }, fit: 'free', solids: [{ at: [0, 0.15, 0], half: [0.4, 0.15, 0.4] }],
  sculpt: (s) => { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; s.chunk('stone', STONE, 0.13, [Math.cos(a) * 0.5, 0.06, Math.sin(a) * 0.5], [1, 0.75, 0.9]); } for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.3; s.link('wood', i % 2 ? '#4a3222' : TIMBER, [Math.cos(a) * 0.36, 0.05, Math.sin(a) * 0.36], [Math.cos(a) * 0.03, 0.34, Math.sin(a) * 0.03], 0.045, 0.036); } flames(s, 0.06); },
});
const bench = (level: number, top: string, legs: string, trim: string, cost: Cost, name: string, about: string, next?: Piece['next']) => put({
  id: `bench${level}`, name, about, group: 'Stasiun', cost, fit: 'free', solids: [{ at: [0, 0.46, 0], half: [0.95, 0.46, 0.45] }], next, light: level >= 4 ? { color: level > 4 ? 0xb58cff : 0x74e0b4, y: 1.5, power: 5 } : undefined,
  sculpt: (s) => {
    const fine = level >= 3 ? 'metal' : 'wood';
    s.box('wood', top, [1.9, 0.1, 0.86], [0, 0.87, 0], undefined, 0.02);
    for (const x of [-0.78, 0.78]) for (const z of [-0.32, 0.32]) s.box('wood', legs, [0.12, 0.84, 0.12], [x, 0.42, z]);
    s.box('wood', legs, [1.6, 0.06, 0.56], [0, 0.24, 0]).box('wood', legs, [1.9, 0.6, 0.05], [0, 1.2, -0.42]);
    // Tools hang above and work lies on top; every level brings its own.
    s.box('metal', IRON, [0.3, 0.04, 0.05], [-0.5, 1.32, -0.37], [0, 0, 0.5]).rod('wood', PALE, 0.018, 0.018, 0.3, [-0.1, 1.24, -0.37]).box('metal', IRON, [0.14, 0.07, 0.06], [-0.1, 1.4, -0.37]);
    s.rod('wood', PALE, 0.05, 0.05, 0.5, [0.45, 0.97, 0.12], [0, 0.4, Math.PI / 2]).chunk('stone', STONE, 0.09, [-0.55, 0.98, 0.12]);
    if (level >= 2) { for (const x of [-0.93, 0.93]) s.box('metal', IRON, [0.05, 0.12, 0.88], [x, 0.87, 0]); s.box('metal', IRON, [0.2, 0.16, 0.14], [0.1, 1.0, -0.05]).box('metal', IRON, [0.42, 0.07, 0.17], [0.13, 1.11, -0.05]); }
    if (level >= 3) { for (const x of [-0.78, 0.78]) for (const z of [-0.32, 0.32]) s.box(fine, trim, [0.14, 0.06, 0.14], [x, 0.03, z]).box(fine, trim, [0.14, 0.05, 0.14], [x, 0.76, z]); s.ring(fine, trim, 0.13, 0.012, [0.68, 1.24, -0.37]).ring(fine, trim, 0.07, 0.01, [0.68, 1.24, -0.37]); }
    if (level >= 4) { for (const x of [-0.86, 0.86]) s.crystal(trim, 0.06, 0.46, [x, 1.48, -0.42], [0, 0, 0], 'glow'); s.box('glow', trim, [1.7, 0.014, 0.02], [0, 0.875, 0.434], undefined, 0.003); }
    if (level >= 5) { for (const r of [0.3, 0.22]) s.ring('glow', trim, r, 0.012, [0, 1.95, -0.42], [r * 2, 0, 0]); s.gem('#fff1c4', 0.12, [0, 1.95, -0.42], 'glow'); }
  },
});
bench(1, PALE, TIMBER, PALE, { wood: 15, rock: 10, fiber: 5 }, 'Meja kerja', 'Tempat membuat alat dan zirah. Bisa ditingkatkan sampai lima kali.', { id: 'bench2', cost: { wood: 20, rock: 20, ironingot: 5 } });
bench(2, TIMBER, '#5d3c22', IRON, {}, 'Meja kerja bertulang besi', 'Untuk besi dan perak.', { id: 'bench3', cost: { plank: 10, silveringot: 8, goldingot: 4 } });
bench(3, LACQUER, '#4a2018', GOLD, {}, 'Meja kerja ahli', 'Untuk emas, kristal, dan mithril.', { id: 'bench4', cost: { mithrilingot: 8, crystal: 6, spiritstone: 6 } });
bench(4, '#2f4a44', '#1d2f2b', JADE, {}, 'Meja kerja roh', 'Untuk orichalcum dan tulang purba.', { id: 'bench5', cost: { orichalcumingot: 8, divinecrystal: 3, beastcore: 3 } });
bench(5, '#2a2436', '#1a1622', '#b58cff', {}, 'Meja kerja ilahi', 'Untuk adamantite.');
put({
  id: 'furnace', name: 'Tungku', about: 'Melebur bijih, pasir, dan tanah liat. Terus bekerja saat ditinggal.', group: 'Stasiun', cost: { rock: 30, clay: 15, sand: 10, wood: 5 }, fit: 'free', solids: [{ at: [0, 0.8, 0], half: [0.68, 0.8, 0.62] }],
  sculpt: (s) => {
    for (let row = 0; row < 7; row++) { const r = 0.68 - row * 0.05, n = 11 - Math.floor(row / 2); for (let i = 0; i < n; i++) { const a = ((i + (row % 2) / 2) / n) * 6.283; if (row >= 1 && row <= 3 && Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.42) continue; s.chunk('stone', i % 3 ? STONE : '#837a70', 0.2, [Math.cos(a) * r, 0.12 + row * 0.2, Math.sin(a) * r], [1.05, 0.62, 0.95]); } }
    s.lathe('stone', '#6d5a4c', [[0.3, 1.38], [0.24, 1.6], [0.22, 2.05], [0.27, 2.1], [0.17, 2.1], [0.15, 1.6]]).rod('stone', '#181210', 0.45, 0.45, 1.1, [0, 0.6, 0]);
    s.ring('stone', BRICK, 0.27, 0.07, [0, 0.42, 0.62], [0, 0, 0], Math.PI).box('stone', BRICK, [0.12, 0.34, 0.14], [-0.27, 0.26, 0.62]).box('stone', BRICK, [0.12, 0.34, 0.14], [0.27, 0.26, 0.62]); flames(s, 0.2, 1.2);
  },
});
const chest = (id: string, name: string, store: number, cost: Cost, wood: string, trim: string, finish: 'metal' | 'glow', benchLevel: number, size: Point = [0.95, 0.55, 0.6]) => put({
  id, name, about: `${store} petak simpanan.`, group: 'Stasiun', cost, fit: 'free', store, bench: benchLevel || undefined, solids: [{ at: [0, size[1] / 2 + 0.08, 0], half: [size[0] / 2, size[1] / 2 + 0.08, size[2] / 2] }],
  sculpt: (s) => {
    const [w, h, d] = size;
    s.box('wood', wood, [w, h * 0.72, d], [0, h * 0.4, 0], undefined, 0.02).add('wood', wood, new Sculpt().rod('wood', wood, d / 2, d / 2, w * 0.98, undefined, undefined, 18).build().geometry, [0, h * 0.76, 0], [0, 0, Math.PI / 2], [0.62, 1, 1]);
    for (const x of [-0.36, 0, 0.36]) s.box('metal', trim, [0.05, h * 0.74, d + 0.02], [x * w * 1.15, h * 0.4, 0], undefined, 0.006).add('metal', trim, new Sculpt().rod('metal', trim, d / 2 + 0.012, d / 2 + 0.012, 0.05, undefined, undefined, 18).build().geometry, [x * w * 1.15, h * 0.76, 0], [0, 0, Math.PI / 2], [0.63, 1, 1]);
    s.box('metal', GOLD, [0.13, 0.15, 0.03], [0, h * 0.72, d / 2 + 0.01]); if (finish === 'glow') s.gem(trim, 0.05, [0, h * 0.72, d / 2 + 0.04], 'glow');
  },
});
chest('chest', 'Peti kayu', 20, { wood: 12, fiber: 4 }, PALE, '#6d6a66', 'metal', 0);
put({
  id: 'cabinet', name: 'Lemari besar', about: '40 petak simpanan.', group: 'Stasiun', cost: { plank: 14, ironingot: 2 }, bench: 1, fit: 'free', store: 40, solids: [{ at: [0, 1, 0], half: [0.7, 1, 0.3] }],
  sculpt: (s) => { s.box('wood', LACQUER, [1.4, 1.86, 0.56], [0, 1.03, 0], undefined, 0.02).box('wood', '#4a2018', [1.5, 0.08, 0.64], [0, 2, 0]).box('wood', '#4a2018', [1.46, 0.12, 0.6], [0, 0.06, 0]); for (const x of [-0.345, 0.345]) { s.box('wood', '#8f3028', [0.64, 1.62, 0.03], [x, 1.03, 0.29]).box('wood', TIMBER, [0.48, 0.6, 0.02], [x, 1.42, 0.31]).box('wood', TIMBER, [0.48, 0.6, 0.02], [x, 0.66, 0.31]); s.ring('metal', GOLD, 0.05, 0.009, [x * 0.24, 1.03, 0.33]); } s.rod('metal', GOLD, 0.13, 0.13, 0.014, [0, 1.03, 0.312], [Math.PI / 2, 0, 0], 24); },
});
chest('ironchest', 'Peti besi', 60, { ironingot: 12, plank: 6 }, '#565d66', '#2f343a', 'metal', 2, [1.1, 0.65, 0.68]);
chest('spiritchest', 'Peti roh', 100, { mithrilingot: 6, spiritstone: 8, spiritwood: 4 }, '#2f6457', JADE, 'glow', 3, [1.15, 0.7, 0.7]);

/* Frame of a house */
put({ id: 'base', name: 'Fondasi kayu', about: 'Awal sebuah rumah. Taruh di tanah yang agak rata.', group: 'Rangka', cost: { wood: 8 }, fit: 'base', solids: [{ at: [0, -0.35, 0], half: [1, 0.65, 1] }], next: { id: 'stonebase', cost: { stoneblock: 6 } }, sculpt: (s) => { for (let i = 0; i < 7; i++) s.box('wood', i % 2 ? PALE : '#9c7042', [0.28, 0.07, 2], [-0.857 + i * 0.2857, 0.265, 0], undefined, 0.008); s.box('wood', TIMBER, [2, 0.2, 0.14], [0, 0.13, 0.92]).box('wood', TIMBER, [2, 0.2, 0.14], [0, 0.13, -0.92]); for (const x of [-0.9, 0.9]) for (const z of [-0.9, 0.9]) s.box('wood', TIMBER, [0.18, 1.5, 0.18], [x, -0.52, z]); } });
const block = (id: string, name: string, color: string, cost: Cost, trim: string, next?: Piece['next'], level?: number) => put({ id, name, about: 'Fondasi yang kokoh.', group: 'Rangka', cost, fit: 'base', bench: level, solids: [{ at: [0, -0.35, 0], half: [1, 0.65, 1] }], next, sculpt: (s) => { s.box('stone', color, [2, 1.3, 2], [0, -0.38, 0], undefined, 0.02); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s.box('stone', (i + j) % 3 ? color : trim, [0.49, 0.06, 0.49], [-0.75 + i * 0.5, 0.27, -0.75 + j * 0.5], undefined, 0.014); } });
block('stonebase', 'Fondasi batu', STONE, { stoneblock: 8 }, '#8a8d8e', { id: 'strongbase', cost: { ironingot: 2, stoneblock: 4 } }, 1);
block('strongbase', 'Fondasi bertulang', '#7d8389', { stoneblock: 10, ironingot: 2 }, '#565d66', undefined, 2);
put({ id: 'floor', name: 'Lantai', about: 'Lantai tingkat atas.', group: 'Rangka', cost: { plank: 3 }, fit: 'cell', solids: [{ at: [0, -0.06, 0], half: [1, 0.06, 1] }], sculpt: (s) => { for (let i = 0; i < 7; i++) s.box('wood', i % 2 ? PALE : '#9c7042', [0.28, 0.06, 2], [-0.857 + i * 0.2857, -0.03, 0], undefined, 0.008); for (const z of [-0.9, 0, 0.9]) s.box('wood', TIMBER, [2, 0.06, 0.1], [0, -0.09, z]); } });
put({ id: 'balcony', name: 'Balkon', about: 'Lantai dengan pagar di satu sisi.', group: 'Rangka', cost: { plank: 5 }, fit: 'cell', solids: [{ at: [0, -0.06, 0], half: [1, 0.06, 1] }, { at: [0, 0.45, 0.94], half: [1, 0.45, 0.06] }], sculpt: (s) => { piece('floor').sculpt(s); for (const x of [-0.94, 0, 0.94]) s.box('wood', LACQUER, [0.1, 0.95, 0.1], [x, 0.47, 0.94]); s.box('wood', LACQUER, [2, 0.08, 0.12], [0, 0.92, 0.94]); for (let i = 0; i < 9; i++) s.box('wood', TIMBER, [0.04, 0.6, 0.04], [-0.84 + i * 0.21, 0.5, 0.94]); } });
const wall = (id: string, name: string, cost: Cost, fill: (s: Sculpt) => void, next?: Piece['next'], level?: number) => put({ id, name, about: 'Berdiri di tepi lantai.', group: 'Rangka', cost, fit: 'edge', solids: wide, next, bench: level, sculpt: (s) => { frame(s); fill(s); } });
wall('wall', 'Dinding kayu', { wood: 6 }, (s) => { for (let i = 0; i < 8; i++) s.box('wood', i % 2 ? PALE : '#9c7042', [0.22, H - 0.26, 0.07], [-0.77 + i * 0.22, H / 2, 0], undefined, 0.01); }, { id: 'stonewall', cost: { stoneblock: 5 } });
wall('plasterwall', 'Dinding plester', { plank: 3, clay: 4 }, (s) => { s.box('stone', PLASTER, [1.78, H - 0.26, 0.08], [0, H / 2, 0], undefined, 0.004).box('wood', LACQUER, [1.78, 0.1, 0.11], [0, 0.9, 0]).box('wood', LACQUER, [0.1, H - 0.26, 0.11], [0, H / 2, 0]); });
const bricks = (s: Sculpt, color: string, alt: string) => { s.box('stone', '#6f6a62', [1.78, H - 0.26, 0.09], [0, H / 2, 0], undefined, 0.004); for (let r = 0; r < 12; r++) for (let i = 0; i < 6; i++) { const x = -0.86 + i * 0.32 + (r % 2) * 0.16; if (Math.abs(x) < 0.9) s.box('stone', (i * 7 + r * 3) % 5 ? color : alt, [0.3, 0.18, 0.13], [Math.max(-0.75, Math.min(0.75, x)), 0.24 + r * 0.194, 0], undefined, 0.012); } };
wall('stonewall', 'Dinding batu', { stoneblock: 6 }, (s) => bricks(s, STONE, '#83868a'), undefined, 1);
wall('brickwall', 'Dinding bata', { brick: 6 }, (s) => bricks(s, BRICK, '#8d4331'), undefined, 1);
wall('window', 'Dinding jendela', { plank: 4, glass: 1 }, (s) => { s.box('stone', PLASTER, [1.78, 0.72, 0.08], [0, 0.5, 0], undefined, 0.004).box('stone', PLASTER, [1.78, 0.34, 0.08], [0, 2.28, 0], undefined, 0.004); for (const x of [-0.72, 0.72]) s.box('stone', PLASTER, [0.36, 1.3, 0.08], [x, 1.48, 0], undefined, 0.004); for (const y of [0.88, 2.09]) s.box('wood', LACQUER, [1.2, 0.09, 0.13], [0, y, 0]); for (const x of [-0.56, 0.56]) s.box('wood', LACQUER, [0.09, 1.3, 0.13], [x, 1.48, 0]); lattice(s, 0, 1.485, 1.04, 1.13); }, undefined, 1);
put({ id: 'door', name: 'Pintu', about: 'Tekan E untuk membuka.', group: 'Rangka', cost: { plank: 6, fiber: 2 }, fit: 'edge', solids: [{ at: [-0.8, H / 2, 0], half: [0.2, H / 2, 0.08] }, { at: [0.8, H / 2, 0], half: [0.2, H / 2, 0.08] }], sculpt: (s) => { frame(s); for (const x of [-0.74, 0.74]) s.box('stone', PLASTER, [0.3, H - 0.26, 0.08], [x, H / 2, 0], undefined, 0.004).box('wood', LACQUER, [0.1, H - 0.26, 0.13], [x * 0.8, H / 2, 0]); s.box('stone', PLASTER, [1.1, 0.3, 0.08], [0, 2.32, 0], undefined, 0.004).box('wood', LACQUER, [1.2, 0.1, 0.13], [0, 2.14, 0]); } });
put({ id: 'post', name: 'Tiang', about: 'Berdiri di sudut lantai.', group: 'Rangka', cost: { wood: 4 }, fit: 'post', solids: [{ at: [0, H / 2, 0], half: [0.13, H / 2, 0.13] }], sculpt: (s) => s.rod('wood', LACQUER, 0.13, 0.12, H, [0, H / 2, 0], undefined, 16).lathe('stone', STONE, [[0.2, 0], [0.21, 0.07], [0.15, 0.14], [0, 0.14]]).box('wood', TIMBER, [0.42, 0.1, 0.14], [0, H - 0.1, 0]).box('wood', TIMBER, [0.14, 0.1, 0.42], [0, H - 0.1, 0]) });
put({ id: 'beam', name: 'Balok', about: 'Menghubungkan dua tiang.', group: 'Rangka', cost: { wood: 3 }, fit: 'edge', solids: [{ at: [0, H - 0.12, 0], half: [1, 0.12, 0.09] }], sculpt: (s) => s.box('wood', LACQUER, [2, 0.22, 0.17], [0, H - 0.12, 0]).box('wood', GOLD, [0.5, 0.09, 0.18], [0, H - 0.12, 0]) });
put({ id: 'stairs', name: 'Tangga', about: 'Naik satu tingkat.', group: 'Rangka', cost: { plank: 6 }, fit: 'cell', solids: Array.from({ length: 10 }, (_, i) => ({ at: [0, (i + 1) * 0.13, 0.9 - i * 0.2] as Point, half: [0.85, (i + 1) * 0.13, 0.1] as Point })), sculpt: (s) => { for (let i = 0; i < 10; i++) s.box('wood', i % 2 ? PALE : '#9c7042', [1.7, 0.06, 0.26], [0, (i + 1) * 0.26 - 0.03, 0.9 - i * 0.2], undefined, 0.008); for (const x of [-0.86, 0.86]) s.link('wood', TIMBER, [x, 0.02, 1], [x, H - 0.1, -0.98], 0.07).link('wood', LACQUER, [x, 0.95, 1], [x, H + 0.8, -0.98], 0.035).link('wood', LACQUER, [x, 0, 0.95], [x, 0.98, 0.95], 0.045); } });
put({ id: 'step', name: 'Anak tangga batu', about: 'Naik dari tanah ke fondasi.', group: 'Rangka', cost: { rock: 6 }, fit: 'free', solids: [{ at: [0, 0.08, 0.22], half: [0.7, 0.09, 0.22] }, { at: [0, 0.15, -0.2], half: [0.7, 0.17, 0.22] }], sculpt: (s) => s.box('stone', STONE, [1.4, 0.4, 0.46], [0, -0.03, 0.22]).box('stone', '#8a8d8e', [1.4, 0.55, 0.46], [0, 0.045, -0.2]) });

/* Roofs rise from the front eave to the ridge at the back */
const RISE = 1.15, eave = (curve: number): Point[] => Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [0, RISE * (t * (1 - curve) + t * t * curve) - 0.12 * curve * (1 - t) + 0.16 * curve * Math.max(0, 1 - t * 5), 1.32 - t * 2.32]; });
const roof = (id: string, name: string, about: string, curve: number, cost: Cost, tile: string | null, level?: number) => put({
  id, name, about, group: 'Atap', cost, fit: 'cell', bench: level, solids: [{ at: [0, RISE / 2 + 0.02, 0], half: [1, 0.05, 1.14], turn: 0.52 }],
  sculpt: (s) => {
    const line = eave(curve), under = [...line.map(([, y, z]) => [z, y] as const), ...line.map(([, y, z]) => [z, y - 0.07] as const).reverse()];
    s.plate(tile ? 'wood' : 'cloth', tile ? TIMBER : '#b39a52', under, 2, undefined, [0, -Math.PI / 2, 0], 0.004);
    if (tile) { for (let i = 0; i < 10; i++) s.tube('stone', i % 3 ? tile : '#476c66', line.map(([, y, z]) => [-0.9 + i * 0.2, y + 0.025, z] as Point), 0.052, 6); for (let i = 0; i < 10; i++) s.rod('metal', GOLD, 0.05, 0.05, 0.02, [-0.9 + i * 0.2, line[0][1] + 0.025, 1.335], [Math.PI / 2, 0, 0], 10); }
    else for (let i = 0; i < 40; i++) { const x = s.random(-0.97, 0.97), k = Math.floor(s.random(0, 7)); s.link('cloth', i % 3 ? '#c4aa5e' : '#9a8443', [x, line[k][1] + 0.03, line[k][2]], [x + s.random(-0.06, 0.06), line[k + 1][1] + 0.055, line[k + 1][2]], 0.03, 0.022, 5); }
    s.rod(tile ? 'stone' : 'cloth', tile ?? '#9a8443', 0.085, 0.085, 2, [0, RISE + 0.05, -1], [0, 0, Math.PI / 2], 10); for (const x of [-0.7, 0, 0.7]) s.box('wood', LACQUER, [0.08, 0.08, 2.3], [x, RISE / 2 - 0.1, 0.05], [Math.atan(RISE / 2.3), 0, 0]);
  },
});
roof('thatch', 'Atap jerami', 'Murah dan cepat.', 0, { wood: 3, fiber: 8 }, null);
roof('roof', 'Atap genteng', 'Dua atap berhadapan membentuk bubungan.', 0, { plank: 3, clay: 5 }, TILE, 1);
roof('curvedroof', 'Atap lengkung', 'Atap istana dengan ujung melengkung.', 0.75, { plank: 4, brick: 4 }, TILE, 2);
put({ id: 'gable', name: 'Dinding bubungan', about: 'Menutup sisi atap.', group: 'Atap', cost: { plank: 2 }, fit: 'edge', solids: [{ at: [0, 0.3, 0], half: [1, 0.3, 0.06] }], sculpt: (s) => s.plate('stone', PLASTER, [[1, 0], [-1, 0], [-1, RISE - 0.08]], 0.08).box('wood', LACQUER, [2, 0.1, 0.11], [0, 0.05, 0]).link('wood', LACQUER, [0.98, 0.02, 0], [-0.98, RISE - 0.08, 0], 0.05) });

/* Furniture */
const own = (id: string, name: string, about: string, cost: Cost, half: Point, sculpt: (s: Sculpt) => void, extra: Partial<Piece> = {}) => put({ id, name, about, group: 'Perabot', cost, fit: 'free', solids: [{ at: [0, half[1], 0], half }], sculpt, ...extra });
own('bed', 'Ranjang', 'Beristirahat. Bila tumbang, kamu bangun di sini.', { plank: 8, hide: 3, fiber: 6 }, [0.6, 0.25, 1.05], (s) => { s.box('wood', LACQUER, [1.2, 0.18, 2.1], [0, 0.26, 0]).box('cloth', '#e9dfc8', [1.08, 0.13, 1.96], [0, 0.4, 0], undefined, 0.05).box('cloth', '#38695f', [1.12, 0.1, 1.25], [0, 0.46, 0.34], undefined, 0.04).box('cloth', '#d8b56a', [0.7, 0.11, 0.3], [0, 0.5, -0.76], undefined, 0.05).box('wood', LACQUER, [1.24, 0.75, 0.08], [0, 0.52, -1.04]); for (const x of [-0.55, 0.55]) for (const z of [-1, 1]) s.box('wood', LACQUER, [0.1, 0.4, 0.1], [x, 0.2, z]); });
own('table', 'Meja', 'Meja rendah dari kayu.', { plank: 4 }, [0.6, 0.26, 0.4], (s) => { s.box('wood', LACQUER, [1.2, 0.07, 0.8], [0, 0.49, 0]); for (const x of [-0.5, 0.5]) for (const z of [-0.3, 0.3]) s.box('wood', LACQUER, [0.09, 0.46, 0.09], [x, 0.23, z]); s.lathe('stone', '#5f9d8a', [[0.03, 0.53], [0.1, 0.56], [0.09, 0.66], [0.03, 0.69], [0, 0.7]], [0.12, 0, 0]).link('stone', '#5f9d8a', [0.2, 0.6, 0], [0.29, 0.66, 0], 0.016, 0.01); for (const [x, z] of [[-0.2, 0.14], [-0.28, -0.12]]) s.lathe('stone', '#e8e3d4', [[0.018, 0.53], [0.035, 0.58], [0.03, 0.58], [0, 0.545]], [x, 0, z]); });
own('chair', 'Kursi', 'Kursi berpunggung.', { plank: 3 }, [0.27, 0.24, 0.27], (s) => { s.box('wood', LACQUER, [0.54, 0.06, 0.54], [0, 0.46, 0]).box('cloth', '#d8b56a', [0.44, 0.05, 0.44], [0, 0.51, 0], undefined, 0.02); for (const x of [-0.23, 0.23]) s.box('wood', LACQUER, [0.05, 0.46, 0.05], [x, 0.23, 0.23]).box('wood', LACQUER, [0.05, 1.1, 0.05], [x, 0.55, -0.23]); s.box('wood', LACQUER, [0.6, 0.07, 0.06], [0, 1.09, -0.23]).box('wood', TIMBER, [0.16, 0.54, 0.025], [0, 0.8, -0.23]); });
own('cushion', 'Bantal duduk', 'Duduk bermeditasi. Qi pulih lebih cepat.', { fiber: 6, hide: 1 }, [0.3, 0.05, 0.3], (s) => s.ball('cloth', '#38695f', 0.32, [0, 0.07, 0], [1, 0.3, 1]).ring('cloth', GOLD, 0.31, 0.013, [0, 0.07, 0], [Math.PI / 2, 0, 0]));
own('shelf', 'Rak buku', 'Penuh kitab kultivasi.', { plank: 6 }, [0.6, 0.95, 0.18], (s) => { for (const x of [-0.58, 0.58]) s.box('wood', TIMBER, [0.05, 1.9, 0.36], [x, 0.95, 0]); s.box('wood', TIMBER, [1.16, 1.86, 0.03], [0, 0.95, -0.165]); for (let r = 0; r < 5; r++) { s.box('wood', TIMBER, [1.16, 0.04, 0.36], [0, 0.04 + r * 0.46, 0]); if (r < 4) for (let x = -0.5; x < 0.48;) { const w = s.random(0.03, 0.075), h = s.random(0.24, 0.35); s.box('cloth', ['#7d2520', '#2f5a52', '#b08a3f', '#39406f', '#d9cfb6'][Math.floor(s.random(0, 5))], [w, h, 0.24], [x + w / 2, 0.06 + r * 0.46 + h / 2, 0], undefined, 0.006); x += w + 0.004; } } });
own('rack', 'Rak senjata', 'Memamerkan senjata.', { plank: 4, ironingot: 1 }, [0.6, 0.6, 0.2], (s) => { for (const x of [-0.55, 0.55]) s.box('wood', LACQUER, [0.08, 1.25, 0.1], [x, 0.62, 0]).box('wood', LACQUER, [0.1, 0.07, 0.42], [x, 0.035, 0]); for (const y of [0.4, 0.95]) s.box('wood', LACQUER, [1.1, 0.07, 0.08], [0, y, 0]); for (const [x, c] of [[-0.3, '#8d97a3'], [0, '#c9a04a'], [0.3, '#8d97a3']] as const) s.box('metal', c, [0.05, 0.85, 0.014], [x, 0.78, 0.07], [0.06, 0, 0]).box('metal', GOLD, [0.16, 0.03, 0.03], [x, 0.36, 0.05]).rod('cloth', LACQUER, 0.017, 0.017, 0.18, [x, 0.25, 0.04]); }, { bench: 2 });
own('stand', 'Patung zirah', 'Memamerkan zirah.', { plank: 3, ironingot: 3 }, [0.28, 0.85, 0.25], (s) => { s.rod('wood', TIMBER, 0.04, 0.04, 1.3, [0, 0.65, 0]).lathe('wood', TIMBER, [[0.27, 0], [0.25, 0.05], [0.05, 0.08]]).lathe('metal', IRON, [[0.17, 0.75], [0.16, 0.85], [0.21, 1.12], [0.2, 1.28], [0.08, 1.4]]).lathe('metal', IRON, [[0.12, 1.47], [0.13, 1.56], [0.09, 1.68], [0, 1.73]]).ring('metal', GOLD, 0.13, 0.012, [0, 1.49, 0], [Math.PI / 2, 0, 0]).ring('cloth', LACQUER, 0.175, 0.02, [0, 0.8, 0], [Math.PI / 2, 0, 0]); for (const x of [-0.22, 0.22]) s.ball('metal', IRON, 0.1, [x, 1.25, 0], [1, 0.7, 1]); }, { bench: 2 });
own('screen', 'Penyekat', 'Penyekat lipat bergambar.', { plank: 4, fiber: 4 }, [0.9, 0.85, 0.12], (s) => { for (let i = 0; i < 4; i++) { const x = -0.675 + i * 0.45, a = i % 2 ? 0.4 : -0.4; s.box('wood', LACQUER, [0.48, 1.7, 0.035], [x, 0.87, 0], [0, a, 0]).box('cloth', '#efe6cf', [0.38, 1.5, 0.045], [x, 0.9, 0], [0, a, 0]).box('cloth', '#5c8a7c', [0.3, 0.3, 0.05], [x, 0.5 + i * 0.08, 0], [0, a, 0.78]); } });
own('lantern', 'Lampion', 'Menerangi rumah pada malam hari.', { bamboo: 3, fiber: 3, coal: 1 }, [0.14, 0.7, 0.14], (s) => { s.lathe('stone', STONE, [[0.17, 0], [0.16, 0.06], [0.04, 0.09]]).rod('wood', TIMBER, 0.03, 0.025, 1.25, [0, 0.68, 0]).lathe('glow', '#ff7a3a', [[0.07, 1.3], [0.16, 1.38], [0.18, 1.48], [0.16, 1.58], [0.07, 1.66]]); for (const y of [1.295, 1.66]) s.rod('wood', LACQUER, 0.085, 0.085, 0.03, [0, y, 0], undefined, 16); }, { light: { color: 0xff9a50, y: 1.5, power: 9 } });
own('altar', 'Altar dupa', 'Memusatkan Qi. Meditasi di dekatnya memulihkan Qi dua kali lebih cepat.', { stoneblock: 6, spiritstone: 2 }, [0.55, 0.45, 0.35], (s) => { s.box('stone', STONE, [1.1, 0.14, 0.7], [0, 0.07, 0]).box('stone', '#8a8d8e', [0.9, 0.6, 0.5], [0, 0.44, 0]).box('stone', STONE, [1.16, 0.12, 0.72], [0, 0.8, 0]).lathe('metal', GOLD, [[0.06, 0.86], [0.15, 0.93], [0.16, 1.04], [0.12, 1.08], [0.1, 1.04]]); for (const x of [-0.04, 0, 0.04]) s.rod('wood', LACQUER, 0.005, 0.005, 0.3, [x, 1.2, 0]).ball('glow', '#ff8a3a', 0.009, [x, 1.35, 0]); for (const x of [-0.42, 0.42]) s.crystal(JADE, 0.045, 0.26, [x, 0.86, 0], [0, 0, 0], 'glow'); }, { bench: 1, light: { color: 0x74e0b4, y: 1.2, power: 4 } });

/* Yard */
const yard = (id: string, name: string, about: string, cost: Cost, solids: Solid[], sculpt: (s: Sculpt) => void, extra: Partial<Piece> = {}) => put({ id, name, about, group: 'Halaman', cost, fit: 'free', solids, sculpt, ...extra });
yard('fence', 'Pagar bambu', 'Membatasi halaman.', { bamboo: 4, fiber: 1 }, [{ at: [0, 0.55, 0], half: [1, 0.55, 0.06] }], (s) => { for (let i = 0; i < 9; i++) s.rod('wood', i % 2 ? '#93ad58' : '#7f9a48', 0.045, 0.04, 1.15 + (i % 3) * 0.07, [-0.95 + i * 0.2375, 0.5, 0]); for (const y of [0.35, 0.85]) s.rod('wood', '#6d8a3e', 0.03, 0.03, 2, [0, y, 0.05], [0, 0, Math.PI / 2]); });
yard('rampart', 'Tembok pertahanan', 'Batu tebal dengan genteng di atasnya.', { stoneblock: 10, clay: 4 }, [{ at: [0, 1.1, 0], half: [1, 1.1, 0.22] }], (s) => { for (let r = 0; r < 9; r++) for (let i = 0; i < 4; i++) { const x = -0.75 + i * 0.5 + (r % 2) * 0.125 - 0.06; s.box('stone', (i + r) % 4 ? '#8d9092' : '#7c7f82', [0.5, 0.23, 0.42], [Math.max(-0.75, Math.min(0.75, x)), 0.0 + r * 0.232, 0], undefined, 0.016); } s.box('wood', LACQUER, [2, 0.1, 0.56], [0, 2.05, 0]); for (let i = 0; i < 10; i++) for (const z of [-1, 1]) s.link('stone', TILE, [-0.9 + i * 0.2, 2.1, z * 0.38], [-0.9 + i * 0.2, 2.32, 0], 0.05, 0.045, 6); s.rod('stone', TILE, 0.07, 0.07, 2, [0, 2.36, 0], [0, 0, Math.PI / 2]); }, { bench: 1 });
yard('gate', 'Gerbang', 'Gerbang halaman beratap.', { plank: 8, clay: 4, ironingot: 1 }, [{ at: [-1.05, 1.3, 0], half: [0.12, 1.3, 0.14] }, { at: [1.05, 1.3, 0], half: [0.12, 1.3, 0.14] }], (s) => { for (const x of [-1.05, 1.05]) s.rod('wood', LACQUER, 0.13, 0.12, 2.7, [x, 1.32, 0], undefined, 14).lathe('stone', STONE, [[0.2, -0.1], [0.21, 0.1], [0.15, 0.16], [0, 0.16]], [x, 0, 0]); s.box('wood', LACQUER, [2.7, 0.2, 0.16], [0, 2.45, 0]).box('wood', TIMBER, [2.3, 0.12, 0.12], [0, 2.1, 0]).box('wood', '#1f3a36', [0.8, 0.26, 0.05], [0, 2.27, 0.09]).box('metal', GOLD, [0.62, 0.05, 0.02], [0, 2.27, 0.12]); for (let i = 0; i < 15; i++) for (const z of [-1, 1]) s.tube('stone', i % 3 ? TILE : '#476c66', [[-1.4 + i * 0.2, 2.68, z * 0.62], [-1.4 + i * 0.2, 2.72, z * 0.35], [-1.4 + i * 0.2, 3.02, 0]], 0.05, 6); s.rod('stone', TILE, 0.075, 0.075, 3.0, [0, 3.06, 0], [0, 0, Math.PI / 2]); }, { bench: 2 });

/** The leaf that swings in a door, hinged at its left side. */
export const doorLeaf = (): Object3D => cached('leaf', () => { const s = new Sculpt(5); s.box('wood', TIMBER, [1.07, 2.06, 0.05], [0.535, 1.05, 0]); for (const y of [0.55, 1.5]) s.box('wood', LACQUER, [0.9, 0.75, 0.07], [0.535, y, 0]); s.ring('metal', GOLD, 0.05, 0.01, [0.94, 1.05, 0.05]).ring('metal', GOLD, 0.05, 0.01, [0.94, 1.05, -0.05]); return s; });
