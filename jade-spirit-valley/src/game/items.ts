/** Everything that can lie in a bag. Pure data, so balance lives in one place and can be tested without a browser. */
export type Category = 'material' | 'mineral' | 'spirit' | 'food' | 'tool' | 'armor' | 'build' | 'mount';
export type ToolClass = 'club' | 'axe' | 'pickaxe' | 'shovel' | 'sword' | 'spear' | 'staff' | 'bow' | 'shield' | 'rod' | 'torch';
export type Slot = 'main' | 'off' | 'helmet' | 'chest' | 'shoulder' | 'arms' | 'gloves' | 'legs' | 'boots' | 'belt' | 'necklace' | 'ring1' | 'ring2' | 'artifact' | 'mount';
export type Glyph = 'log' | 'branch' | 'bamboo' | 'fiber' | 'rock' | 'dust' | 'lump' | 'gem' | 'shard' | 'hide' | 'bone' | 'feather' | 'meat' | 'fish' | 'leaf' | 'mushroom' | 'flower' | 'shell' | 'seed' | 'ingot' | 'plank' | 'brick' | 'glass' | 'orb' | 'bowl' | 'pill' | 'arrow'
  | ToolClass | 'helmet' | 'chest' | 'shoulder' | 'arms' | 'gloves' | 'legs' | 'boots' | 'belt' | 'necklace' | 'ring' | 'artifact' | 'saddle' | 'house' | 'station';
export interface Stats { defense?: number; spirit?: number; hp?: number; stamina?: number; speed?: number; fire?: number; ice?: number; lightning?: number; room?: number }
export interface Tool { kind: ToolClass; /** Damage in a fight, to wood and to stone. */ combat: number; wood: number; mine: number; dig?: number }
export interface Item {
  id: string; name: string; about: string; category: Category; glyph: Glyph; color: string; rarity: 0 | 1 | 2 | 3 | 4; weight: number; stack: number;
  tier?: number; tool?: Tool; slot?: Slot; stats?: Stats; /** Uses before it breaks. */ durability?: number;
  /** What eating it gives back. */ food?: { hp?: number; stamina?: number; qi?: number }; /** Seconds it burns. */ fuel?: number;
}

export const RARITY = ['Biasa', 'Bagus', 'Langka', 'Epik', 'Ilahi'] as const;
export const ITEMS = new Map<string, Item>();
const add = (item: Omit<Item, 'rarity' | 'weight' | 'stack' | 'about'> & Partial<Item>) => ITEMS.set(item.id, { rarity: 0, weight: 0.5, stack: 99, about: '', ...item });
export const item = (id: string): Item => { const found = ITEMS.get(id); if (!found) throw new Error(`Barang "${id}" tidak dikenal`); return found; };

type Row = [id: string, name: string, glyph: Glyph, color: string, about: string, more?: Partial<Item>];
const group = (category: Category, rows: Row[]) => { for (const [id, name, glyph, color, about, more] of rows) add({ id, name, glyph, color, about, category, ...more }); };

group('material', [
  ['wood', 'Kayu', 'log', '#a8743f', 'Dari pohon. Bahan hampir semua bangunan.', { fuel: 24 }],
  ['branch', 'Ranting', 'branch', '#8f6a42', 'Tergeletak di bawah pohon.', { fuel: 8, weight: 0.1 }],
  ['bamboo', 'Bambu', 'bamboo', '#7fae4e', 'Tumbuh di Rumpun Bambu.', { fuel: 12 }],
  ['fiber', 'Serat', 'fiber', '#9dbb62', 'Dari rumput tinggi dan kulit kayu. Untuk mengikat.', { weight: 0.05 }],
  ['reed', 'Gelagah', 'fiber', '#b7b36a', 'Tumbuh di tepi sungai.', { weight: 0.05 }],
  ['rock', 'Batu', 'rock', '#8f949c', 'Dari bongkahan batu.', { weight: 1 }],
  ['flint', 'Batu api', 'shard', '#4d5560', 'Tajam. Kadang ada di dalam batu.', { weight: 0.3 }],
  ['sand', 'Pasir', 'dust', '#dcc48c', 'Dari tepi danau. Dilebur jadi kaca.'],
  ['clay', 'Tanah liat', 'dust', '#b5714c', 'Dari tepi sungai. Dibakar jadi bata.'],
  ['coal', 'Batu bara', 'lump', '#3a3d44', 'Bahan bakar yang tahan lama.', { fuel: 80 }],
  ['charcoal', 'Arang', 'lump', '#2c2c30', 'Kayu yang dibakar pelan.', { fuel: 60 }],
  ['hide', 'Kulit mentah', 'hide', '#a57a55', 'Dari hewan buruan. Olah jadi kulit samak.'],
  ['leather', 'Kulit samak', 'hide', '#8a5230', 'Kuat dan lentur.'],
  ['bone', 'Tulang', 'bone', '#e6dcc4', 'Dari hewan buruan.'],
  ['fang', 'Taring', 'shard', '#efe6cf', 'Dari serigala dan harimau.', { rarity: 1 }],
  ['antler', 'Tanduk rusa', 'branch', '#d2b88c', 'Dari rusa.', { rarity: 1 }],
  ['feather', 'Bulu', 'feather', '#d8dfe8', 'Untuk anak panah.', { weight: 0.02 }],
  ['frostfur', 'Bulu es', 'hide', '#cfe6f5', 'Dari serigala es. Hangat.', { rarity: 2 }],
  ['shell', 'Kerang', 'shell', '#f0c9b8', 'Terdampar di tepi danau.'],
  ['treeseed', 'Benih pohon', 'seed', '#8b6a34', 'Dari pohon tua.', { weight: 0.05 }],
  ['plank', 'Papan', 'plank', '#c08d52', 'Kayu yang diratakan.'],
  ['stoneblock', 'Balok batu', 'brick', '#9aa0a8', 'Batu yang dipotong rapi.', { weight: 1.5 }],
  ['brick', 'Bata', 'brick', '#b4563a', 'Tanah liat bakar.'],
  ['glass', 'Kaca', 'glass', '#a9d9e4', 'Pasir yang dilebur.'],
  ['arrow', 'Anak panah', 'arrow', '#b9c0c8', 'Dipakai busur.', { weight: 0.05 }],
]);

group('mineral', [
  ['ironore', 'Bijih besi', 'lump', '#b0603c', 'Lebur 3 untuk 1 batang.', { weight: 1 }],
  ['silverore', 'Bijih perak', 'lump', '#c9d2dc', 'Lebur 3 untuk 1 batang.', { weight: 1, rarity: 1 }],
  ['goldore', 'Bijih emas', 'lump', '#e8b93c', 'Lebur 4 untuk 1 batang.', { weight: 1.2, rarity: 1 }],
  ['mithrilore', 'Bijih mithril', 'lump', '#7fd3e6', 'Lebur 4 untuk 1 batang.', { rarity: 2 }],
  ['orichalcumore', 'Bijih orichalcum', 'lump', '#e07a45', 'Lebur 5 untuk 1 batang. Dari Tanah Obsidian.', { weight: 1.2, rarity: 3 }],
  ['boneshard', 'Pecahan tulang purba', 'bone', '#efe2bd', 'Terkubur di Padang Es Utara dan Reruntuhan Kuno.', { rarity: 3 }],
  ['adamantiteore', 'Bijih adamantite', 'lump', '#8f5bd6', 'Lebur 6 untuk 1 batang. Logam terkeras.', { weight: 1.6, rarity: 4 }],
  ['crystal', 'Kristal', 'gem', '#8fd8ff', 'Menyalurkan Qi.', { rarity: 1 }],
  ['obsidian', 'Obsidian', 'shard', '#3b2d4a', 'Kaca gunung api. Menahan api.', { rarity: 2 }],
  ['northernice', 'Es utara', 'gem', '#bfeaff', 'Tidak pernah mencair. Menahan dingin.', { rarity: 2 }],
  ['ironingot', 'Batang besi', 'ingot', '#8d97a3', 'Bahan alat besi.', { weight: 1 }],
  ['silveringot', 'Batang perak', 'ingot', '#dfe6ee', 'Bahan alat perak.', { weight: 1, rarity: 1 }],
  ['goldingot', 'Batang emas', 'ingot', '#f0c548', 'Bahan alat emas.', { weight: 1.2, rarity: 1 }],
  ['mithrilingot', 'Batang mithril', 'ingot', '#86dcef', 'Ringan dan kuat.', { rarity: 2 }],
  ['orichalcumingot', 'Batang orichalcum', 'ingot', '#ea8650', 'Panas saat disentuh.', { weight: 1.2, rarity: 3 }],
  ['boneplate', 'Lempeng tulang purba', 'ingot', '#f1e6c6', 'Tulang purba yang dimurnikan.', { rarity: 3 }],
  ['adamantiteingot', 'Batang adamantite', 'ingot', '#9c67e6', 'Logam para dewa.', { weight: 1.6, rarity: 4 }],
]);

group('spirit', [
  ['spiritstone', 'Batu roh', 'gem', '#74e0b4', 'Menyimpan Qi alam.', { rarity: 1, food: { qi: 40 } }],
  ['spiritcrystal', 'Kristal roh', 'gem', '#b58cff', 'Qi yang mengkristal.', { rarity: 2, food: { qi: 100 } }],
  ['beastcore', 'Inti siluman', 'orb', '#ff8a5c', 'Pusat tenaga siluman.', { rarity: 2 }],
  ['spiritwood', 'Kayu roh', 'log', '#79c7a0', 'Kadang ada di pohon purba.', { rarity: 2 }],
  ['essence', 'Sari langit', 'orb', '#ffe08a', 'Tetes Qi murni.', { rarity: 3 }],
  ['ancientjade', 'Giok purba', 'gem', '#46b98a', 'Menahan serangan roh.', { rarity: 3 }],
  ['divinecrystal', 'Kristal ilahi', 'gem', '#fff1c4', 'Peninggalan para dewa.', { rarity: 4 }],
  ['firecrystal', 'Kristal api', 'gem', '#ff6a3a', 'Tungku menyala lama dengannya.', { rarity: 2, fuel: 400 }],
  ['artifactshard', 'Artefak retak', 'shard', '#c9a25a', 'Dari Reruntuhan Kuno.', { rarity: 2 }],
]);

group('food', [
  ['herb', 'Daun obat', 'leaf', '#5fbf6a', 'Memulihkan sedikit darah.', { food: { hp: 8 }, weight: 0.05 }],
  ['lotus', 'Teratai', 'flower', '#f3a6c4', 'Memulihkan Qi.', { food: { qi: 20 }, weight: 0.05, rarity: 1 }],
  ['mushroom', 'Jamur', 'mushroom', '#d98b5f', 'Mengenyangkan sedikit.', { food: { stamina: 15, hp: 3 }, weight: 0.05 }],
  ['meat', 'Daging mentah', 'meat', '#c9574f', 'Lebih baik dipanggang.', { food: { stamina: 6 } }],
  ['roast', 'Daging panggang', 'meat', '#8a4a26', 'Memulihkan darah dan stamina.', { food: { hp: 35, stamina: 40 } }],
  ['grilledfish', 'Ikan bakar', 'fish', '#b07a3e', 'Memulihkan darah, stamina, dan Qi.', { food: { hp: 25, stamina: 30, qi: 10 } }],
  ['herbsoup', 'Sup obat', 'bowl', '#7fc26a', 'Memulihkan banyak darah.', { food: { hp: 70, stamina: 20 }, rarity: 1 }],
  ['qipill', 'Pil Qi', 'pill', '#6fd4c4', 'Memulihkan banyak Qi.', { food: { qi: 120 }, rarity: 2 }],
]);

export interface Fish { id: string; name: string; color: string; rarity: 0 | 1 | 2 | 3 | 4; /** Seconds of pull it can hold, and how hard it pulls. */ fight: number; pull: number; where: 'lake' | 'river' | 'any'; chance: number; food: NonNullable<Item['food']> }
export const FISH: readonly Fish[] = [
  { id: 'commoncarp', name: 'Ikan mas', color: '#a98a4a', rarity: 0, fight: 3, pull: 0.5, where: 'any', chance: 30, food: { stamina: 8 } },
  { id: 'silvercarp', name: 'Ikan mola', color: '#c3ced6', rarity: 0, fight: 4, pull: 0.6, where: 'any', chance: 22, food: { stamina: 10 } },
  { id: 'goldencarp', name: 'Ikan mas emas', color: '#f0b23c', rarity: 1, fight: 5, pull: 0.7, where: 'lake', chance: 12, food: { stamina: 16 } },
  { id: 'catfish', name: 'Lele sungai', color: '#5d5a50', rarity: 0, fight: 5, pull: 0.8, where: 'river', chance: 18, food: { stamina: 14 } },
  { id: 'trout', name: 'Trout pelangi', color: '#e08f86', rarity: 1, fight: 5, pull: 0.8, where: 'river', chance: 14, food: { stamina: 16 } },
  { id: 'blackfish', name: 'Ikan gabus', color: '#3d4a44', rarity: 1, fight: 6, pull: 0.9, where: 'any', chance: 10, food: { stamina: 18 } },
  { id: 'spiritkoi', name: 'Koi roh', color: '#ff7f6e', rarity: 2, fight: 7, pull: 1, where: 'lake', chance: 6, food: { qi: 40 } },
  { id: 'jadefish', name: 'Ikan giok', color: '#4fd6a0', rarity: 2, fight: 8, pull: 1.1, where: 'any', chance: 4, food: { qi: 60, hp: 20 } },
  { id: 'dragonfish', name: 'Arwana purba', color: '#d9603c', rarity: 3, fight: 10, pull: 1.3, where: 'river', chance: 2, food: { hp: 80, qi: 80 } },
  { id: 'divinekoi', name: 'Koi emas ilahi', color: '#ffe48a', rarity: 4, fight: 13, pull: 1.5, where: 'lake', chance: 0.7, food: { hp: 150, qi: 200, stamina: 100 } },
];
for (const f of FISH) add({ id: f.id, name: f.name, category: 'food', glyph: 'fish', color: f.color, rarity: f.rarity, food: f.food, about: 'Bisa dibakar di api unggun.' });

/** Metals from first to last: `gain` scales damage from the iron tools, `level` is the work level it belongs to. */
export interface Tier { id: string; name: string; ingot: string; level: number; bench: 1 | 2 | 3 | 4 | 5; color: string; trim: string; set: number; pick: [combat: number, wood: number, mine: number]; uses: number; rarity: 0 | 1 | 2 | 3 | 4 }
export const TIERS: readonly Tier[] = [
  { id: 'stone', name: 'batu', ingot: 'rock', level: 1, bench: 1, color: '#8a8f96', trim: '#6b4a2c', set: 20, pick: [6, 2, 15], uses: 90, rarity: 0 },
  { id: 'iron', name: 'besi', ingot: 'ironingot', level: 1, bench: 2, color: '#59626d', trim: '#6b3f22', set: 45, pick: [12, 3, 35], uses: 220, rarity: 0 },
  { id: 'silver', name: 'perak', ingot: 'silveringot', level: 10, bench: 2, color: '#d9e2ec', trim: '#343f86', set: 80, pick: [18, 5, 55], uses: 300, rarity: 1 },
  { id: 'gold', name: 'emas', ingot: 'goldingot', level: 20, bench: 3, color: '#cf9f36', trim: '#93182a', set: 130, pick: [22, 6, 80], uses: 360, rarity: 1 },
  { id: 'mithril', name: 'mithril', ingot: 'mithrilingot', level: 30, bench: 3, color: '#a3cfe2', trim: '#2fb7cf', set: 200, pick: [35, 8, 120], uses: 520, rarity: 2 },
  { id: 'orichalcum', name: 'orichalcum', ingot: 'orichalcumingot', level: 40, bench: 4, color: '#b5532f', trim: '#e6b04a', set: 320, pick: [50, 10, 180], uses: 700, rarity: 3 },
  { id: 'bone', name: 'tulang purba', ingot: 'boneplate', level: 50, bench: 4, color: '#e9dec0', trim: '#3a2a22', set: 500, pick: [68, 12, 235], uses: 860, rarity: 3 },
  { id: 'adamantite', name: 'adamantite', ingot: 'adamantiteingot', level: 60, bench: 5, color: '#2a2436', trim: '#9b4dff', set: 800, pick: [90, 15, 300], uses: 1200, rarity: 4 },
];
export const tier = (index: number): Tier => TIERS[index];

const tool = (id: string, name: string, kind: ToolClass, index: number, [combat, wood, mine]: readonly number[], extra: Partial<Item> = {}) => {
  const t = TIERS[index];
  add({ id, name, category: 'tool', glyph: kind, color: t.color, tier: index, rarity: t.rarity, stack: 1, weight: 2, durability: t.uses, about: '', slot: kind === 'shield' || kind === 'torch' ? 'off' : 'main', tool: { kind, combat: Math.round(combat), wood: Math.round(wood), mine: Math.round(mine) }, ...extra });
};
tool('club', 'Gada kayu', 'club', 0, [8, 2, 0], { color: '#9a6c3e', durability: 60 });
tool('staff', 'Tongkat bambu', 'staff', 0, [9, 1, 0], { color: '#8aa85a', durability: 80 });
tool('rod', 'Joran', 'rod', 0, [2, 0, 0], { color: '#8aa85a', durability: 80, about: 'Arahkan ke air dalam, lalu serang untuk melempar kail.' });
tool('torch', 'Obor', 'torch', 0, [4, 0, 0], { color: '#ff9a3c', stack: 1, durability: 600, about: 'Dipegang di tangan kiri. Menerangi jalan.' });
tool('woodbow', 'Busur kayu', 'bow', 0, [10, 0, 0], { color: '#9a6c3e' });
tool('woodshield', 'Perisai kayu', 'shield', 0, [2, 0, 0], { color: '#9a6c3e', stats: { defense: 6 } });
TIERS.forEach((t, i) => {
  // Everything scales from the iron tools, along the pickaxe line that the design fixes.
  const fight = t.pick[0] / 12, work = t.pick[2] / 35, name = (noun: string) => `${noun} ${t.name}`;
  if (i === 0) {
    tool('stoneaxe', 'Kapak batu', 'axe', 0, [10, 15, 1]); tool('stonepickaxe', 'Beliung batu', 'pickaxe', 0, t.pick);
    tool('stonesword', 'Pedang batu', 'sword', 0, [14, 2, 0]); tool('stonespear', 'Tombak batu', 'spear', 0, [13, 1, 0]);
  } else {
    tool(`${t.id}sword`, name('Pedang'), 'sword', i, [25 * fight, 4 * work, 1]);
    tool(`${t.id}axe`, name('Kapak'), 'axe', i, [20 * fight, 35 * work, 3 * work]);
    tool(`${t.id}pickaxe`, name('Beliung'), 'pickaxe', i, t.pick);
    tool(`${t.id}club`, name('Gada'), 'club', i, [22 * fight, 4 * work, 2 * work]);
    tool(`${t.id}spear`, name('Tombak'), 'spear', i, [23 * fight, 2 * work, 1]);
    tool(`${t.id}bow`, name('Busur'), 'bow', i, [24 * fight, 0, 0]);
    tool(`${t.id}shield`, name('Perisai'), 'shield', i, [4 * fight, 0, 0], { stats: { defense: Math.round(t.set * 0.25) } });
  }
  tool(`${t.id}shovel`, name('Sekop'), 'shovel', i, [5 * fight, 1, 2 * work]);
  item(`${t.id}shovel`).tool!.dig = Math.round(20 * Math.max(0.5, work));
});
for (const { id, tool: held } of ITEMS.values()) if (held && !ITEMS.get(id)!.about) ITEMS.get(id)!.about = { axe: 'Untuk menebang pohon.', pickaxe: 'Untuk memecah batu dan bijih.', shovel: 'Untuk menggali pasir dan tanah liat.', sword: 'Combo cepat.', spear: 'Jangkauan panjang.', club: 'Pukulan berat.', staff: 'Ringan dan cepat.', bow: 'Butuh anak panah.', shield: 'Dipasang di tangan kiri.', rod: '', torch: '' }[held.kind];

/** Share of the defence of a full set in each piece. */
const PIECES = [['helmet', 'Helm', 0.2], ['chest', 'Zirah dada', 0.35], ['arms', 'Pelindung lengan', 0.13], ['legs', 'Pelindung kaki', 0.2], ['boots', 'Sepatu', 0.12]] as const;
export const ARMOR_SETS: readonly { id: string; name: string; set: number; color: string; trim: string; tier: number }[] = [
  { id: 'wood', name: 'kayu', set: 10, color: '#9a6c3e', trim: '#6b4a2c', tier: 0 }, ...TIERS.map((t, i) => ({ id: t.id, name: t.name, set: t.set, color: t.color, trim: t.trim, tier: i })),
];
const RESIST: Record<string, Stats> = { mithril: { lightning: 6 }, orichalcum: { fire: 10 }, bone: { ice: 10 }, adamantite: { fire: 8, ice: 8, lightning: 8 } };
for (const s of ARMOR_SETS) for (const [slot, noun, share] of PIECES) {
  // The boots take what rounding leaves, so a full set is worth exactly its number.
  const t = TIERS[s.tier], defense = slot === 'boots' ? s.set - PIECES.reduce((sum, [other, , part]) => sum + (other === 'boots' ? 0 : Math.round(s.set * part)), 0) : Math.round(s.set * share);
  add({ id: `${s.id}${slot}`, name: `${noun} ${s.name}`, category: 'armor', glyph: slot, color: s.color, tier: s.tier, rarity: t.rarity, stack: 1, weight: slot === 'chest' ? 6 : 3, durability: Math.round(t.uses * 1.4), slot, about: '',
    stats: { defense, spirit: Math.round(defense * 0.4), hp: s.tier * 4, ...RESIST[s.id] } });
}
const worn = (id: string, name: string, slot: Slot, glyph: Glyph, color: string, rarity: Item['rarity'], stats: Stats, about: string) => add({ id, name, category: 'armor', slot, glyph, color, rarity, stats, about, stack: 1, durability: 400, tier: rarity });
worn('leathergloves', 'Sarung tangan kulit', 'gloves', 'gloves', '#8a5230', 0, { defense: 4, stamina: 8 }, 'Genggaman lebih mantap.');
worn('leatherbelt', 'Sabuk kulit', 'belt', 'belt', '#8a5230', 0, { defense: 2, stamina: 12 }, 'Menopang beban.');
worn('furcape', 'Mantel bulu', 'shoulder', 'shoulder', '#a57a55', 1, { defense: 8, ice: 12 }, 'Hangat di Padang Es Utara.');
worn('obsidianpauldron', 'Pelindung bahu obsidian', 'shoulder', 'shoulder', '#3b2d4a', 2, { defense: 30, fire: 20 }, 'Menahan panas Tanah Obsidian.');
worn('jadenecklace', 'Kalung giok', 'necklace', 'necklace', '#46b98a', 3, { spirit: 60, hp: 60 }, 'Menahan serangan roh.');
worn('silverring', 'Cincin perak', 'ring1', 'ring', '#dfe6ee', 1, { hp: 15, stamina: 10 }, 'Bisa dipakai dua.');
worn('spatialring', 'Cincin ruang', 'ring1', 'ring', '#b58cff', 3, { room: 10 }, 'Menambah 10 petak tas.');
worn('spiritlantern', 'Lentera roh', 'artifact', 'artifact', '#74e0b4', 2, { spirit: 40, speed: 0.05 }, 'Artefak yang menuntun langkah.');

export const FULL_BAG = 30, HOTBAR = 9;
