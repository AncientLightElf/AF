import { BufferAttribute, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, TextureLoader, SRGBColorSpace, type AnimationClip, type BufferGeometry, type Material, type Object3D } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetUrl, type Assets } from '../core/assets.ts';
import { ITEMS, RARITY } from '../game/items.ts';
import { lootModel } from '../game/models.ts';
import { KINDS, nodeLook } from '../game/nodes.ts';
import { PIECES, pieceModel } from '../game/pieces.ts';
import { finish, type Finish } from '../game/shapes.ts';
import { ARMS, forge } from '../player/armory.ts';
import { rockMaterial } from '../render/surface.ts';
import { CAST, type Kin } from '../shared/cast.ts';
import { mulberry32 } from '../shared/noise.ts';
import { HEROES } from '../shared/roster.ts';
import { gateFront, pebble, standing, tuft } from '../world/masonry.ts';
import inventory from './inventory.json';

const FILES = inventory as unknown as Record<string, { kb: number; tris: number; bones: number; clips: number; nodes: Record<string, number> }>;
export const GROUPS = ['Karakter', 'NPC', 'Penjaga', 'Makhluk', 'Tunggangan', 'Senjata', 'Tanaman', 'Batu & bijih', 'Barang', 'Bangunan', 'Material'] as const;
export type GroupName = (typeof GROUPS)[number];
export interface Loaded { root: Object3D; clips: AnimationClip[] }
export interface Variant { label: string; /** Known before loading for model files. */ tris?: number; bones?: number; load: () => Promise<Loaded> }
export interface Entry { id: string; name: string; note: string; group: GroupName; /** Most triangles this kind of thing should need. */ budget: number; /** Path under models/, or empty for things made in code. */ file: string; kb?: number; variants: Variant[] }

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** A copy of its own for every look, so nothing done here reaches the game. */
const whole = (file: string) => async (): Promise<Loaded> => { const { scene, animations } = await gltf.loadAsync(assetUrl(`models/${file}.glb`)); return { root: scene, clips: animations }; };
const only = (file: string, keep: (node: string) => boolean) => async (): Promise<Loaded> => {
  const { root } = await whole(file)(), drop: Object3D[] = [];
  root.traverse((o) => { if (o !== root && o.name in FILES[file].nodes && !keep(o.name)) drop.push(o); });
  // Kept nodes can hang below dropped ones only in theory; files here are flat.
  for (const o of drop) o.removeFromParent();
  root.traverse((o) => { const m = (o as Mesh).material as MeshStandardMaterial | undefined; if (m?.vertexColors && file === 'realm/flora') m.vertexColors = false; });
  return { root, clips: [] };
};
const count = (file: string, keep: (node: string) => boolean) => Object.entries(FILES[file].nodes).reduce((sum, [node, tris]) => sum + (keep(node) ? tris : 0), 0);
const shape = (geometry: BufferGeometry, material: Material) => { const root = new Group(); root.add(new Mesh(geometry, material)); return root; };
const tidy = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Everything that can be looked at. `valley` resolves once the textures of the valley have arrived. */
export function catalog(valley: () => Promise<Assets>): Entry[] {
  const list: Entry[] = [], add = (group: GroupName, id: string, name: string, note: string, budget: number, variants: Variant[], file = '') => { list.push({ id, name, note, group, budget, file, kb: FILES[file]?.kb, variants }); };
  const model = (group: GroupName, id: string, name: string, note: string, budget: number, file: string, label = 'Penuh', more: Variant[] = []) =>
    add(group, id, name, note, budget, [{ label, tris: FILES[file]?.tris, bones: FILES[file]?.bones, load: whole(file) }, ...more], file);
  const lods = (group: GroupName, file: string, node: string, name: string, budget: number) => {
    const levels = [...new Set(Object.keys(FILES[file].nodes).filter((n) => n.startsWith(`${node}_`) || n === node).map((n) => /_lod(\d)$/.exec(n)?.[1] ?? ''))].sort();
    add(group, `${file}/${node}`, name, `${file}.glb`, budget, levels.map((level) => { const keep = (n: string) => (n.startsWith(`${node}_`) || n === node) && (level ? n.endsWith(`_lod${level}`) : true); return { label: level ? `LOD ${level}` : 'Penuh', tris: count(file, keep), load: only(file, keep) }; }), file);
  };
  const made = (group: GroupName, id: string, name: string, note: string, budget: number, build: () => Object3D | Promise<Object3D>) => add(group, id, name, note, budget, [{ label: 'Penuh', load: async () => ({ root: await build(), clips: [] }) }]);

  for (const { id, name, role } of HEROES) {
    const file = id === 'fox' ? 'fox' : `heroes/${id}`;
    model('Karakter', id, name, role, 120000, file, 'Desktop', [{ label: 'HP', tris: FILES[`${file}-lite`].tris, bones: FILES[`${file}-lite`].bones, load: whole(`${file}-lite`) }]);
  }
  const kin: Record<Kin, GroupName> = { folk: 'NPC', guardian: 'Penjaga', creature: 'Makhluk', mount: 'Tunggangan' };
  for (const { id, name, kin: k } of CAST) model(kin[k], id, name, id, 30000, `cast/${id}`);

  for (const { id, name, kind } of ARMS) if (id === 'fox') made('Senjata', 'arm-fox', name, kind, 6000, () => forge()); else if (id !== 'none') model('Senjata', `arm-${id}`, name, kind, 6000, `weapons/${id}`);
  for (const it of ITEMS.values()) if (it.tool) made('Senjata', `item-${it.id}`, it.name, RARITY[it.rarity], 6000, () => lootModel(it).clone());

  const TREES: [file: string, node: string, name: string][] = [
    ['pines', 'pine_a', 'Pinus A'], ['pines', 'pine_b', 'Pinus B'], ['pines', 'pine_c', 'Pinus C'], ['pines', 'pine_d', 'Pinus D'], ['broadleaf', 'broad_a', 'Pohon rindang A'], ['broadleaf', 'broad_b', 'Pohon rindang B'], ['broadleaf', 'shrub_a', 'Semak'],
    ['realm/flora', 'mapleA', 'Maple A'], ['realm/flora', 'mapleB', 'Maple B'], ['realm/flora', 'bonsai', 'Bonsai'], ['realm/flora', 'pineC', 'Pinus tebing'], ['realm/flora', 'oakA', 'Ek'], ['flowers', 'flower_white', 'Bunga putih'], ['flowers', 'flower_yellow', 'Bunga kuning'], ['flowers', 'flower_blue', 'Bunga biru'],
  ];
  for (const [file, node, name] of TREES) lods('Tanaman', file, node, name, 9000);
  const blades = () => new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.8 });
  made('Tanaman', 'rice', 'Padi', 'dibuat dari kode', 500, () => shape(tuft(9, 0.62, 0.035, 0.16), blades()));
  made('Tanaman', 'cattail', 'Rumput ekor kucing', 'dibuat dari kode', 500, () => shape(tuft(22, 2, 0.035, 0.38, 5), blades()));

  const ROCKS: [file: string, node: string, name: string][] = [
    ...(['a', 'b', 'c', 'd'] as const).map((k): [string, string, string] => [`boulder_${k}`, `boulder_${k}`, `Batu besar ${k.toUpperCase()}`]), ['slab', 'slab', 'Batu pijakan'],
    ['realm/rocks', 'spire0', 'Pilar batu A'], ['realm/rocks', 'spire1', 'Pilar batu B'], ['realm/rocks', 'cliff1', 'Tebing A'], ['realm/rocks', 'cliff2', 'Tebing B'], ['realm/rocks', 'island0', 'Pulau melayang A'], ['realm/rocks', 'island1', 'Pulau melayang B'], ['realm/rocks', 'island2', 'Pulau melayang C'],
    ['mesa_a', 'mesa_a', 'Gunung meja A'], ['mesa_b', 'mesa_b', 'Gunung meja B'], ['pillar_a', 'pillar_a', 'Pilar jauh'], ['crag_a', 'crag_a', 'Karang A'], ['crag_b', 'crag_b', 'Karang B'], ['float_a', 'float_a', 'Gunung melayang A'], ['float_b', 'float_b', 'Gunung melayang B'],
  ];
  for (const [file, node, name] of ROCKS) lods('Batu & bijih', file, node, name, /mesa|float|pillar|crag/.test(file) ? 80000 : 15000);
  made('Batu & bijih', 'pebble', 'Batu pematang', 'dibuat dari kode', 400, async () => shape(pebble(2), rockMaterial(await valley(), 0.7)));
  for (const kind of Object.values(KINDS)) if (kind.color && !['sapling', 'tree', 'ancienttree', 'smallrock', 'largerock'].includes(kind.id)) made(kind.stuff === 'stone' ? 'Batu & bijih' : kind.stuff === 'soil' ? 'Batu & bijih' : 'Tanaman', `node-${kind.id}`, kind.name, 'belum dipasang di map', 6000, async () => {
    const root = new Group();
    for (const { geometry, material } of nodeLook(kind, await valley(), mulberry32(7))[0].parts) root.add(new Mesh(geometry, material));
    return root;
  });

  for (const it of ITEMS.values()) if (!it.tool) made('Barang', `item-${it.id}`, it.name, RARITY[it.rarity], 5000, () => lootModel(it).clone());

  for (const [node, name] of [['hall', 'Balai besar'], ['hallS', 'Rumah'], ['gate', 'Gapura'], ['pagodaS', 'Pagoda'], ['pavilion', 'Paviliun puncak'], ['lantern', 'Lentera batu']]) lods('Bangunan', 'realm/arch', node, name, 30000);
  lods('Bangunan', 'realm/props', 'lion', 'Singa batu', 9000);
  lods('Bangunan', 'realm/props', 'burner', 'Pedupaan', 9000);
  for (const [file, name] of [['pavilion', 'Paviliun Awan'], ['bridge', 'Jembatan']]) { const keep = (n: string) => n !== 'collider'; add('Bangunan', file, name, `${file}.glb`, 90000, [{ label: 'Penuh', tris: count(file, keep), load: only(file, keep) }, { label: 'Collider', tris: count(file, (n) => !keep(n)), load: only(file, (n) => !keep(n)) }], file); }
  made('Bangunan', 'temple', 'Gerbang purba', 'dibuat dari kode', 30000, async () => shape(gateFront(), rockMaterial(await valley(), 0.85)));
  made('Bangunan', 'column', 'Tiang batu', 'dibuat dari kode', 3000, async () => shape(standing(0.95, 9.5), rockMaterial(await valley(), 0.85)));
  for (const { id, name, group } of PIECES.values()) made('Bangunan', `piece-${id}`, name, `${group}, belum dipasang di map`, 9000, () => pieceModel(id).clone());

  const images = new TextureLoader(), surface = (name: string) => async () => {
    const [map, normalMap] = await Promise.all([images.loadAsync(assetUrl(`textures/${name}_color.jpg`)), images.loadAsync(assetUrl(`textures/${name}_normal.jpg`))]);
    map.colorSpace = SRGBColorSpace;
    for (const t of [map, normalMap]) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(2, 1); }
    return swatch(new MeshStandardMaterial({ name, map, normalMap, roughness: 0.92 }));
  };
  for (const [id, name] of [['grass', 'Rumput'], ['moss', 'Lumut'], ['dirt', 'Tanah'], ['rock', 'Batu'], ['lichen', 'Lumut kerak']]) made('Material', `surface-${id}`, name, `${id}_color.jpg, ${id}_normal.jpg`, 9000, surface(id));
  for (const [id, name] of [['wood', 'Kayu'], ['metal', 'Logam'], ['stone', 'Batu pahat'], ['cloth', 'Kain'], ['gem', 'Permata'], ['glow', 'Cahaya']] as [Finish, string][]) made('Material', `finish-${id}`, name, 'dipakai alat, barang, dan bangunan rakitan', 9000, () => swatch(finish(id)));
  for (const part of ['stone', 'wood', 'lacquer', 'planks', 'tile', 'ridge', 'gold', 'lattice']) made('Material', `arch-${part}`, tidy({ stone: 'dinding batu', wood: 'balok kayu', lacquer: 'pernis merah', planks: 'papan', tile: 'genteng', ridge: 'bubungan', gold: 'emas', lattice: 'kisi kertas' }[part]!), 'realm/arch.glb', 9000, async () => {
    const { root } = await whole('realm/arch')();
    let found: Material | undefined;
    root.getObjectByName(`hall_${part}_lod0`)?.traverse((o) => { found ??= (o as Mesh).material as Material; });
    return swatch(found!);
  });
  return list;
}

/** A ball and a flat piece to judge a surface on. */
function swatch(material: Material): Object3D {
  const root = new Group(), ball = new Mesh(new SphereGeometry(0.5, 64, 40), material), sheet = new Mesh(new PlaneGeometry(1, 1, 1, 1), material);
  for (const { geometry } of [ball, sheet]) geometry.setAttribute('color', new BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3).fill(0.8), 3));
  ball.position.set(-0.56, 0.5, 0); sheet.position.set(0.56, 0.5, 0);
  root.add(ball, sheet);
  return root;
}
