import { Group, Vector3, type BufferGeometry, type Mesh } from 'three';
import { bakeGeometry, type Assets, type ModelName } from '../core/assets.ts';
import type { Trunk } from '../physics/collision.ts';
import { rockMaterial } from '../render/surface.ts';
import { BRIDGE, LAKE, PAVILION, SPAWN, ZONES, zoneAt, type Biome } from '../shared/layout.ts';
import { fbm2, mulberry32 } from '../shared/noise.ts';
import type { Placement, PlantLod, Species } from '../world/vegetation.ts';
import type { World } from '../world/world.ts';
import { TIERS, type Tool } from './items.ts';
import { cached } from './models.ts';
import { Sculpt } from './shapes.ts';

export type Stuff = 'wood' | 'stone' | 'soil' | 'pick';
type Drop = readonly [id: string, lo: number, hi: number, chance?: number];
export interface Kind {
  id: string; name: string; stuff: Stuff; hp: number;
  /** Tool tier that can bite into it. */ tier: number;
  drops: readonly Drop[]; xp: number; /** Seconds until it is back. */ regrow: number; color: string;
}
const kind = (id: string, name: string, stuff: Stuff, hp: number, level: number, drops: readonly Drop[], xp: number, regrow: number, color: string): Kind => ({ id, name, stuff, hp, tier: level, drops, xp, regrow, color });
const MIN = 60;
export const KINDS: Record<string, Kind> = Object.fromEntries([
  kind('sapling', 'Pohon muda', 'wood', 50, 0, [['wood', 3, 6], ['branch', 1, 3], ['fiber', 1, 2]], 6, 6 * MIN, '#8d6a45'),
  kind('tree', 'Pohon', 'wood', 150, 0, [['wood', 10, 20], ['branch', 3, 6], ['fiber', 1, 3], ['treeseed', 1, 3]], 14, 10 * MIN, '#7a5a3c'),
  kind('ancienttree', 'Pohon purba', 'wood', 500, 0, [['wood', 22, 34], ['branch', 5, 9], ['treeseed', 1, 3], ['spiritwood', 1, 3, 0.6]], 45, 20 * MIN, '#6b4d33'),
  kind('bamboo', 'Bambu', 'wood', 40, 0, [['bamboo', 3, 6], ['fiber', 1, 2, 0.5]], 5, 5 * MIN, '#8fae4e'),
  kind('smallrock', 'Batu', 'stone', 80, 0, [['rock', 3, 6], ['flint', 1, 2, 0.7], ['coal', 1, 1, 0.3]], 7, 8 * MIN, '#8f949c'),
  kind('largerock', 'Batu besar', 'stone', 250, 0, [['rock', 6, 12], ['flint', 1, 3], ['coal', 1, 2, 0.5]], 18, 12 * MIN, '#8f949c'),
  kind('coal', 'Urat batu bara', 'stone', 120, 0, [['coal', 3, 6], ['rock', 1, 3]], 10, 9 * MIN, '#34373e'),
  kind('iron', 'Urat besi', 'stone', 300, 0, [['ironore', 3, 7], ['rock', 2, 5], ['coal', 1, 2, 0.4]], 26, 10 * MIN, '#b0603c'),
  kind('silver', 'Urat perak', 'stone', 450, 1, [['silverore', 3, 6], ['rock', 2, 4], ['crystal', 1, 1, 0.2]], 42, 12 * MIN, '#d5dee8'),
  kind('gold', 'Urat emas', 'stone', 600, 2, [['goldore', 2, 5], ['rock', 2, 4], ['crystal', 1, 2, 0.35]], 62, 14 * MIN, '#efbf3f'),
  kind('mithril', 'Urat mithril', 'stone', 900, 3, [['mithrilore', 3, 5], ['crystal', 1, 2, 0.6]], 110, 16 * MIN, '#6fd3ea'),
  kind('orichalcum', 'Urat orichalcum', 'stone', 1500, 4, [['orichalcumore', 3, 6], ['obsidian', 1, 2, 0.5]], 180, 18 * MIN, '#f07a3c'),
  kind('adamantite', 'Urat adamantite', 'stone', 2500, 6, [['adamantiteore', 3, 6], ['divinecrystal', 1, 1, 0.3]], 340, 24 * MIN, '#9b5cf0'),
  kind('crystal', 'Gugus kristal', 'stone', 260, 1, [['crystal', 2, 5], ['spiritstone', 1, 2, 0.4]], 40, 12 * MIN, '#8fd8ff'),
  kind('spiritstone', 'Batu roh', 'stone', 320, 1, [['spiritstone', 2, 4], ['spiritcrystal', 1, 1, 0.15], ['essence', 1, 1, 0.06]], 60, 14 * MIN, '#74e0b4'),
  kind('obsidian', 'Obsidian', 'stone', 420, 2, [['obsidian', 2, 5], ['firecrystal', 1, 1, 0.35]], 60, 12 * MIN, '#4a3a5c'),
  kind('firecrystal', 'Kristal api', 'stone', 300, 2, [['firecrystal', 1, 3]], 55, 14 * MIN, '#ff6a3a'),
  kind('northernice', 'Es utara', 'stone', 300, 1, [['northernice', 2, 4]], 48, 12 * MIN, '#bfeaff'),
  kind('boneshard', 'Tulang purba', 'stone', 800, 4, [['boneshard', 3, 6], ['bone', 1, 3]], 130, 18 * MIN, '#efe2bd'),
  kind('ancientjade', 'Giok purba', 'stone', 700, 3, [['ancientjade', 1, 3], ['spiritstone', 1, 2, 0.5]], 110, 18 * MIN, '#46b98a'),
  kind('divinecrystal', 'Kristal ilahi', 'stone', 1200, 4, [['divinecrystal', 1, 3], ['essence', 1, 1, 0.4]], 220, 24 * MIN, '#fff1c4'),
  kind('clay', 'Gundukan tanah liat', 'soil', 12, 0, [['clay', 1, 1]], 1, 5 * MIN, '#b5714c'),
  kind('sand', 'Gundukan pasir', 'soil', 12, 0, [['sand', 1, 1]], 1, 5 * MIN, '#dcc48c'),
  kind('fallenbranch', 'Ranting', 'pick', 1, 0, [['branch', 1, 3], ['wood', 1, 1, 0.6]], 1, 3 * MIN, '#8f6a42'),
  kind('driftwood', 'Kayu apung', 'pick', 1, 0, [['wood', 1, 3]], 1, 4 * MIN, '#a08a6c'),
  kind('pebble', 'Batu kecil', 'pick', 1, 0, [['rock', 1, 2], ['flint', 1, 1, 0.25]], 1, 3 * MIN, '#8f949c'),
  kind('tallgrass', 'Rumput tinggi', 'pick', 1, 0, [['fiber', 2, 4]], 1, 3 * MIN, '#9dbb62'),
  kind('herb', 'Daun obat', 'pick', 1, 0, [['herb', 1, 2]], 2, 5 * MIN, '#5fbf6a'),
  kind('mushroom', 'Jamur', 'pick', 1, 0, [['mushroom', 1, 3]], 2, 5 * MIN, '#d98b5f'),
  kind('reed', 'Gelagah', 'pick', 1, 0, [['reed', 2, 4]], 1, 4 * MIN, '#b7b36a'),
  kind('shell', 'Kerang', 'pick', 1, 0, [['shell', 1, 1]], 1, 6 * MIN, '#f0c9b8'),
  kind('lotus', 'Teratai', 'pick', 1, 0, [['lotus', 1, 2]], 3, 7 * MIN, '#f3a6c4'),
  kind('artifact', 'Artefak retak', 'pick', 1, 0, [['artifactshard', 1, 1], ['essence', 1, 1, 0.3]], 20, 20 * MIN, '#c9a25a'),
].map((k) => [k.id, k]));

export interface Node { key: string; kind: Kind; x: number; y: number; z: number; /** Radius that hands and tools have to reach. */ r: number; tall: number; hp: number; /** Epoch milliseconds when it is back; 0 while it stands. */ until: number; species: Species; index: number; trunk?: Trunk }
type Show = { node: Node; t: number; kind: 'fall' | 'grow' | 'shake'; towards: number };
const HASH = 8;

/** Everything that can be gathered: trees and boulders of the valley, ore, plants and what lies about. */
export class Nodes {
  readonly all: Node[] = [];
  private cells = new Map<string, Node[]>();
  private gone = new Set<Node>();
  private shows: Show[] = [];
  private stumps = new Map<Node, Mesh>();
  private remains = new Group();
  private rnd = mulberry32(77);

  constructor(private world: World, private assets: Assets) {
    world.valley.add(this.remains);
    for (const { species, index, trunk, conifer } of world.trees) {
      const { x, y, z, scale } = species.items[index];
      this.add(KINDS[scale < 0.45 ? 'sapling' : scale < (conifer ? 1.18 : 1.1) ? 'tree' : 'ancienttree'], { x, y, z }, trunk.radius, 6 * scale, species, index, trunk);
    }
    for (const { x, z, size, species, index, trunk } of world.rocks) this.add(KINDS[size < 1.15 ? 'smallrock' : 'largerock'], { x, y: trunk.y, z }, size * 0.5, size, species, index, trunk);
    this.scatter();
  }

  private add(k: Kind, at: { x: number; y: number; z: number }, r: number, tall: number, species: Species, index: number, trunk?: Trunk): void {
    const node: Node = { key: `${k.id}@${at.x.toFixed(1)},${at.z.toFixed(1)}`, kind: k, ...at, r, tall, hp: k.hp, until: 0, species, index, trunk }, cell = `${Math.floor(at.x / HASH)},${Math.floor(at.z / HASH)}`, list = this.cells.get(cell);
    this.all.push(node);
    if (list) list.push(node); else this.cells.set(cell, [node]);
  }

  /** Standing nodes whose edge is within `reach` of a spot. */
  near(at: { x: number; z: number }, reach: number): Node[] {
    const out: Node[] = [], span = Math.ceil((reach + 2) / HASH), ci = Math.floor(at.x / HASH), cj = Math.floor(at.z / HASH);
    for (let i = ci - span; i <= ci + span; i++) for (let j = cj - span; j <= cj + span; j++) for (const n of this.cells.get(`${i},${j}`) ?? []) if (!n.until && Math.hypot(n.x - at.x, n.z - at.z) - n.r < reach) out.push(n);
    return out;
  }

  /** Damage a tool does to it, or the reason it does nothing. */
  bite(node: Node, tool: Tool, tier: number): number | string {
    const { stuff } = node.kind;
    if (stuff === 'soil') return tool.dig ? Math.max(3, Math.round(tool.dig / 7)) : 1;
    if (stuff === 'pick') return 1;
    if (stuff === 'wood') return tool.wood || (tool.kind === 'bow' || tool.kind === 'rod' ? 0 : 1);
    if (tool.mine <= 1) return 'Butuh beliung';
    return tier < node.kind.tier ? `Butuh beliung ${TIERS[node.kind.tier].name}` : tool.mine;
  }

  /** Returns the drops when that was the last blow. Soil gives something with every one. */
  strike(node: Node, damage: number, from: { x: number; z: number }): { id: string; n: number }[] | null {
    const done = Math.min(damage, node.hp);
    node.hp -= done;
    const towards = Math.atan2(node.x - from.x, node.z - from.z), soil = node.kind.stuff === 'soil';
    if (node.hp > 0) { this.shows = this.shows.filter((s) => s.node !== node); this.shows.push({ node, t: 0, kind: 'shake', towards }); return soil ? [{ id: node.kind.drops[0][0], n: done }] : null; }
    this.fell(node, Date.now() + node.kind.regrow * 1000 * (0.85 + Math.random() * 0.3));
    this.shows = this.shows.filter((s) => s.node !== node);
    if (node.kind.stuff === 'wood') this.shows.push({ node, t: 0, kind: 'fall', towards }); else node.species.pose(node.index, 0);
    if (soil) return [{ id: node.kind.drops[0][0], n: done }];
    return node.kind.drops.filter(([, , , chance = 1]) => Math.random() < chance).map(([id, lo, hi]) => ({ id, n: lo + Math.floor(Math.random() * (hi - lo + 1)) }));
  }

  private fell(node: Node, until: number): void {
    node.until = until;
    node.hp = 0;
    this.gone.add(node);
    if (node.trunk) this.world.collision.removeTrunk(node.trunk);
    if (node.kind.stuff !== 'wood' && node.kind.stuff !== 'stone') return;
    // A stump or some rubble stays until it is back.
    const wood = node.kind.stuff === 'wood', left = cached(wood ? 'stump' : 'rubble', () => {
      const s = new Sculpt(3);
      if (wood) { s.lathe('wood', '#6b4a30', [[1.5, -0.3], [1.12, 0.05], [1, 0.4], [0.97, 0.9]]).rod('wood', '#d2a772', 0.97, 0.95, 0.06, [0, 0.9, 0], undefined, 18); for (let i = 0; i < 5; i++) s.link('wood', '#6b4a30', [Math.cos(i * 1.26) * 0.8, 0.3, Math.sin(i * 1.26) * 0.8], [Math.cos(i * 1.26) * 2.1, -0.15, Math.sin(i * 1.26) * 2.1], 0.4, 0.14); }
      else for (let i = 0; i < 9; i++) { const a = i * 2.4, r = Math.sqrt(i / 9) * 1.1; s.chunk('stone', '#85898f', 0.13 + (i % 3) * 0.05, [Math.cos(a) * r, 0.02, Math.sin(a) * r], [1, 0.6, 1]); }
      return s;
    });
    left.position.set(node.x, this.world.ground.height(node.x, node.z), node.z);
    left.scale.setScalar(wood ? node.r : Math.max(0.5, node.r * 1.2));
    left.rotation.y = node.x;
    this.stumps.set(node, left);
    this.remains.add(left);
  }

  update(dt: number, now = Date.now()): void {
    for (const s of this.shows) {
      s.t += dt;
      const { node: { species, index }, t } = s;
      if (s.kind === 'shake') species.pose(index, 1, Math.sin(t * 34) * 0.035 * Math.max(0, 1 - t * 3.2), s.towards);
      else if (s.kind === 'grow') species.pose(index, Math.min(1, t / 3));
      // Trees topple slowly at first, lie for a moment and sink away.
      else species.pose(index, t > 2.6 ? 0 : t > 1.9 ? 1 - (t - 1.9) / 0.7 : 1, Math.min(1.5, 0.05 + t * t * t * 0.62), s.towards);
    }
    this.shows = this.shows.filter((s) => s.t < { shake: 0.4, grow: 3.1, fall: 2.7 }[s.kind]);
    for (const node of this.gone) if (now >= node.until) this.revive(node);
  }
  private revive(node: Node): void {
    this.gone.delete(node);
    node.until = 0;
    node.hp = node.kind.hp;
    if (node.trunk) this.world.collision.addTrunk(node.trunk);
    this.stumps.get(node)?.removeFromParent();
    this.stumps.delete(node);
    this.shows.push({ node, t: 0, kind: 'grow', towards: 0 });
  }

  save(): [key: string, until: number][] { return [...this.gone].map((n) => [n.key, n.until]); }
  load(saved: readonly (readonly [string, number])[], now = Date.now()): void {
    const until = new Map(saved);
    for (const node of this.all) { const t = until.get(node.key); if (t && t > now) { this.fell(node, t); node.species.pose(node.index, 0); } }
  }

  /** Places ore by region, and plants and loose finds by the ground they like. */
  private scatter(): void {
    const { ground, plants, collision } = this.world, { rnd } = this;
    const taken: { x: number; z: number; r: number }[] = this.all.map(({ x, z, r }) => ({ x, z, r }));
    const clear = (x: number, z: number, gap: number) => ground.trail(x, z) < 0.05 && ground.normal(x, z).y > 0.78 && Math.hypot(x - SPAWN[0], z - SPAWN[2]) > 3.5 && Math.hypot(x - PAVILION.position[0], z - PAVILION.position[2]) > 9
      && Math.hypot(x - BRIDGE.position[0], z - BRIDGE.position[2]) > 15 && !taken.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (gap + t.r) ** 2);
    const lot = new Map<string, Placement[]>();
    const place = (id: string, count: number, cx: number, cz: number, radius: number, gap: number, scale: readonly [number, number], ok: (x: number, z: number, y: number, shore: number) => boolean = (_, __, y) => y > 0.6) => {
      const list = lot.get(id) ?? [];
      lot.set(id, list);
      for (let tries = 0, put = 0; put < count && tries < count * 60; tries++) {
        const a = rnd() * 6.283, d = Math.sqrt(rnd()) * radius, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, y = ground.height(x, z), shore = ground.shore(x, z);
        if (Math.abs(x) > 335 || Math.abs(z) > 335 || !ok(x, z, y, shore) || (id !== 'lotus' && !clear(x, z, gap))) continue;
        const size = scale[0] + rnd() * (scale[1] - scale[0]);
        list.push({ x, y, z, yaw: rnd() * 6.283, scale: size, tilt: id === 'lotus' ? undefined : ground.normal(x, z).lerp(new Vector3(0, 1, 0), 0.5).normalize() });
        taken.push({ x, z, r: gap * 0.4 });
        put++;
      }
    };
    const [homeX, , homeZ] = SPAWN, at = (b: Biome) => ZONES.find((z) => z.biome === b)!, ore = [0.85, 1.35] as const;
    const veins = (b: Biome, amounts: Record<string, number>) => { const { x, z, r } = at(b); for (const [id, n] of Object.entries(amounts)) place(id, n, x, z, r * 0.9, 2.2, ore); };
    // A little coal and iron close to the landing, so the first tools never need a long march.
    place('coal', 5, homeX, homeZ, 62, 3, [0.7, 0.95], (_, __, y, shore) => y > 1 && shore > 6);
    place('iron', 5, homeX, homeZ, 72, 3, [0.75, 1], (_, __, y, shore) => y > 1 && shore > 6);
    place('iron', 14, 0, -40, 210, 4, ore, (x, z, y, shore) => y > 1 && shore > 5 && !zoneAt(x, z));
    place('coal', 14, 0, -40, 210, 4, ore, (x, z, y, shore) => y > 1 && shore > 5 && !zoneAt(x, z));
    veins('quarry', { coal: 12, iron: 16, silver: 9, gold: 6, mithril: 3 });
    veins('grotto', { crystal: 16, spiritstone: 9, silver: 4, gold: 4, mithril: 5 });
    veins('volcano', { obsidian: 18, orichalcum: 13, firecrystal: 9, adamantite: 4, gold: 3 });
    veins('frost', { northernice: 20, boneshard: 12, crystal: 5, mithril: 6, adamantite: 4 });
    veins('ruins', { boneshard: 6, ancientjade: 7, divinecrystal: 5, spiritstone: 6, artifact: 7 });
    place('bamboo', 90, at('bamboo').x, at('bamboo').z, 31, 1.3, [0.8, 1.25]);
    const meadow = (_: number, __: number, y: number, shore: number) => y > 0.7 && shore > 1.5;
    for (const [id, n, r, gap, size] of [['fallenbranch', 26, 45, 1.2, [0.9, 1.3]], ['pebble', 22, 45, 1, [0.9, 1.4]], ['tallgrass', 34, 48, 1, [0.8, 1.2]], ['herb', 8, 45, 1, [0.9, 1.2]]] as const) place(id, n, homeX, homeZ, r, gap, size, meadow);
    const wild = (x: number, z: number, y: number, shore: number) => meadow(x, z, y, shore) && !zoneAt(x, z);
    for (const [id, n, size] of [['fallenbranch', 90, [0.9, 1.3]], ['pebble', 70, [0.9, 1.4]], ['tallgrass', 110, [0.8, 1.25]], ['herb', 60, [0.9, 1.2]]] as const) place(id, n, 0, -20, 220, 1.2, size, wild);
    place('mushroom', 60, 0, -60, 220, 1.2, [0.9, 1.3], (x, z, y, shore) => wild(x, z, y, shore) && fbm2(x * 0.018, z * 0.018, 3) > 0);
    const lake = (x: number, z: number) => LAKE.some(([cx, cz, rx, rz]) => ((x - cx) / (rx + 9)) ** 2 + ((z - cz) / (rz + 9)) ** 2 < 1), beach = (y: number, shore: number) => y > 0.08 && y < 1.1 && shore > 0.3 && shore < 5;
    place('sand', 16, 0, 2, 52, 2.2, [0.85, 1.2], (x, z, y, shore) => lake(x, z) && beach(y, shore));
    place('driftwood', 16, 0, 2, 52, 1.4, [0.9, 1.3], (x, z, y, shore) => lake(x, z) && beach(y, shore));
    place('shell', 16, 0, 2, 52, 1, [0.9, 1.3], (x, z, y, shore) => lake(x, z) && beach(y, shore));
    place('clay', 8, 40, 45, 70, 2.2, [0.85, 1.2], (_, __, y, shore) => beach(y, shore));
    place('clay', 22, 30, 0, 230, 2.2, [0.85, 1.25], (x, z, y, shore) => !lake(x, z) && beach(y, shore));
    place('reed', 70, 20, 0, 230, 1.1, [0.85, 1.2], (_, __, y, shore) => y > -0.25 && y < 0.7 && Math.abs(shore) < 3);
    place('lotus', 26, 0, 2, 42, 2, [0.9, 1.4], (_, __, y, shore) => y < -0.35 && y > -1.6 && shore > -9);

    for (const [id, items] of lot) {
      const k = KINDS[id], hard = k.stuff === 'stone' || id === 'bamboo';
      if (id === 'lotus') for (const p of items) p.y = 0.02;
      const species = plants.addSpecies(this.look(k), items, id === 'bamboo' ? 5 : 1.4, hard ? 0 : 1);
      items.forEach((p, i) => {
        const r = k.stuff === 'stone' ? 0.62 * p.scale : id === 'bamboo' ? 0.25 : k.stuff === 'soil' ? 0.55 * p.scale : 0.12;
        this.add(k, p, r, k.stuff === 'stone' ? 1.2 * p.scale : 0.4, species, i, hard ? collision.addTrunk({ x: p.x, z: p.z, y: p.y - 0.3, radius: r * (id === 'bamboo' ? 0.8 : 1), height: id === 'bamboo' ? 6 : 1.15 * p.scale + 0.3, top: id !== 'bamboo' }) : undefined);
      });
    }
  }

  private rocks = new Map<string, BufferGeometry>();
  private look(k: Kind): PlantLod[] {
    const s = new Sculpt(k.id.length * 53 + k.hp), far = k.stuff === 'stone' ? 260 : k.id === 'bamboo' ? 220 : k.stuff === 'soil' ? 90 : 48, parts: PlantLod['parts'] = [];
    const clear = ['crystal', 'spiritstone', 'firecrystal', 'northernice', 'ancientjade', 'divinecrystal'].includes(k.id);
    if (k.stuff === 'stone') {
      const name: ModelName = k.hp % 200 ? 'boulder_c' : 'boulder_b';
      let g = this.rocks.get(name);
      if (!g) { g = bakeGeometry(this.assets.models[name].scene, `${name}_lod1`).geometry; this.rocks.set(name, g); }
      const base = g.clone().scale(clear ? 1.05 : 1.25, clear ? 0.5 : 1.15, clear ? 1.05 : 1.25), pos = base.getAttribute('position'), nor = base.getAttribute('normal');
      parts.push({ geometry: base, material: rockMaterial(this.assets, 0.15) });
      const p = new Vector3(), n = new Vector3();
      // Ore shows where the rock faces out and up.
      for (let i = 0, put = 0; i < 400 && put < (clear ? 9 : 26); i++) {
        const v = Math.floor(this.rnd() * pos.count);
        p.fromBufferAttribute(pos, v); n.fromBufferAttribute(nor, v);
        if (n.y < (clear ? 0.35 : -0.1) || p.y < -0.05) continue;
        const [x, y, z] = p.toArray(), turn = [Math.atan2(n.z, Math.max(0.3, n.y)) * 0.8, 0, -Math.atan2(n.x, Math.max(0.3, n.y)) * 0.8] as const, size = this.rnd();
        if (k.id === 'boneshard') s.link('stone', k.color, [x, y - 0.1, z], [x + n.x * 0.5, y + 0.35 + size * 0.35, z + n.z * 0.5], 0.06, 0.02);
        else if (clear) s.crystal(k.color, 0.07 + size * 0.09, 0.4 + size * 0.75, [x * 0.8, y - 0.08, z * 0.8], turn, 'gem');
        else if (k.id === 'obsidian') s.crystal('#2c2238', 0.09 + size * 0.08, 0.35 + size * 0.5, [x, y - 0.1, z], turn, 'metal');
        else s.chunk(k.id === 'coal' ? 'stone' : k.tier >= 6 ? 'glow' : 'metal', k.color, 0.055 + size * 0.075, [x, y, z], [1, 0.8, 1], 0);
        put++;
      }
    } else switch (k.id) {
      case 'bamboo': for (let i = 0; i < 4; i++) {
        const a = i * 1.7, r = 0.12 + i * 0.07, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 4.6 + this.rnd() * 1.8, lx = (this.rnd() - 0.5) * 0.9, lz = (this.rnd() - 0.5) * 0.9;
        for (let j = 0; j < 8; j++) { const t = j / 8, u = (j + 1) / 8, bend = (v: number) => [x + lx * v * v, h * v, z + lz * v * v] as const; s.link('wood', j % 2 ? '#86a648' : '#93b254', bend(t), bend(u), 0.042 - t * 0.02, 0.041 - u * 0.02, 6); }
        for (let j = 0; j < 26; j++) { const v = 0.42 + this.rnd() * 0.58, b = this.rnd() * 6.283, l = 0.28 + this.rnd() * 0.3; s.plate('cloth', j % 3 ? '#6f9c3a' : '#8fbb4c', [[0, 0], [0.028, l * 0.35], [0, l], [-0.028, l * 0.35]], 0.004, [x + lx * v * v, h * v, z + lz * v * v], [1.1 + this.rnd() * 0.9, b, 0], 0.001); }
      } break;
      case 'clay': case 'sand': s.lathe('stone', k.color, [[0.85, -0.12], [0.66, 0.06], [0.42, 0.2], [0.18, 0.29], [0, 0.31]], undefined, 14); for (let i = 0; i < 6; i++) s.chunk('stone', k.color, 0.09, [Math.cos(i * 1.1) * 0.6, 0.06, Math.sin(i * 1.1) * 0.6], [1, 0.6, 1]); break;
      case 'fallenbranch': s.link('wood', k.color, [-0.5, 0.03, 0], [0.45, 0.05, 0.1], 0.028, 0.014).link('wood', k.color, [0, 0.04, 0.04], [0.3, 0.12, -0.26], 0.016, 0.006).link('wood', k.color, [-0.2, 0.04, 0.03], [0.05, 0.13, 0.3], 0.014, 0.005); break;
      case 'driftwood': s.tube('wood', '#b9a78a', [[-0.6, 0.05, 0], [-0.1, 0.1, 0.09], [0.6, 0.06, -0.05]], 0.075).link('wood', '#b9a78a', [0.1, 0.1, 0.05], [0.4, 0.34, 0.24], 0.04, 0.012); break;
      case 'pebble': s.chunk('stone', '#9da2a8', 0.12, [0, 0.05, 0], [1.1, 0.7, 0.9]).chunk('stone', '#868b92', 0.08, [0.16, 0.03, 0.07], [1, 0.7, 1]); break;
      case 'tallgrass': case 'reed': for (let i = 0; i < 26; i++) { const a = this.rnd() * 6.283, r = this.rnd() * 0.16, h = (k.id === 'reed' ? 1.05 : 0.62) * (0.7 + this.rnd() * 0.5); s.plate('cloth', i % 3 ? k.color : '#c5cf7a', [[-0.011, 0], [0.011, 0], [0.007, h * 0.6], [0, h]], 0.003, [Math.cos(a) * r, 0, Math.sin(a) * r], [0.12 + this.rnd() * 0.36, a, 0], 0.001); if (i % 4 === 0) s.ball('cloth', k.id === 'reed' ? '#7a5230' : '#e6d68a', 0.02, [Math.cos(a) * r + Math.sin(a) * h * 0.2, h * 0.93, Math.sin(a) * r + Math.cos(a) * h * 0.2], [0.8, 3, 0.8]); } break;
      case 'herb': for (let i = 0; i < 11; i++) { const a = i * 2.4, l = 0.16 + (i % 3) * 0.05; s.plate('cloth', i % 2 ? '#3f9a4f' : '#6cc777', [[0, 0], [0.05, l * 0.5], [0.03, l * 0.85], [0, l * 1.2], [-0.03, l * 0.85], [-0.05, l * 0.5]], 0.005, [Math.sin(a) * 0.02, 0.01, Math.cos(a) * 0.02], [0.45 + (i % 4) * 0.2, a, 0], 0.001); } for (let i = 0; i < 4; i++) s.link('cloth', '#6cc777', [0, 0.05, 0], [Math.cos(i * 1.6) * 0.06, 0.32, Math.sin(i * 1.6) * 0.06], 0.005, 0.003, 4).ball('glow', '#8affb0', 0.014, [Math.cos(i * 1.6) * 0.06, 0.33, Math.sin(i * 1.6) * 0.06]); break;
      case 'mushroom': for (const [x, z, q] of [[0, 0, 1.6], [0.14, 0.05, 1.1], [-0.09, 0.11, 0.95], [0.03, -0.14, 0.8]]) s.rod('cloth', '#efe3cc', 0.02 * q, 0.016 * q, 0.1 * q, [x, 0.05 * q, z]).lathe('cloth', k.color, [[0, 0.06 * q], [0.035 * q, 0.05 * q], [0.06 * q, 0.012 * q], [0.055 * q, 0], [0, 0.008 * q]], [x, 0.08 * q, z]); break;
      case 'shell': for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 1.9; s.link('stone', i % 2 ? k.color : '#fbe6da', [0, 0.02, 0.07], [Math.sin(a) * 0.12, 0.05, 0.07 - Math.cos(a) * 0.14], 0.009, 0.023, 6); } break;
      case 'lotus':
        for (const [x, z, q] of [[0, 0, 1], [0.55, 0.25, 0.75], [-0.4, 0.45, 0.65]]) s.add('cloth', '#3f8f56', new Sculpt().rod('cloth', '#3f8f56', 0.38 * q, 0.4 * q, 0.015, undefined, undefined, 20).build().geometry, [x, 0, z]);
        for (const [n, tilt, q] of [[9, 1.05, 1], [7, 0.6, 0.9], [5, 0.25, 0.75]]) for (let i = 0; i < n; i++) s.plate('cloth', i % 2 ? k.color : '#fbd0e0', [[0, 0], [0.055 * q, 0.1 * q], [0.035 * q, 0.2 * q], [0, 0.25 * q], [-0.035 * q, 0.2 * q], [-0.055 * q, 0.1 * q]], 0.006, [Math.sin((i / n) * 6.283 + q) * 0.03, 0.03, Math.cos((i / n) * 6.283 + q) * 0.03], [tilt, (i / n) * 6.283 + q, 0], 0.001);
        s.ball('glow', '#ffd968', 0.03, [0, 0.09, 0]); break;
      case 'artifact': s.lathe('metal', k.color, [[0.1, 0], [0.12, 0.05], [0.05, 0.1], [0.13, 0.22], [0.11, 0.33], [0.07, 0.36]], [0, -0.02, 0]).ring('glow', '#74e0b4', 0.135, 0.008, [0, 0.21, 0], [Math.PI / 2, 0, 0]).chunk('stone', '#8a8d8e', 0.1, [0.2, 0.02, 0.05]);
    }
    parts.push(...s.split());
    return [{ parts, maxDistance: far, shadow: hardShadow(k) }];
  }
}
const hardShadow = (k: Kind) => k.stuff === 'stone' || k.id === 'bamboo';
