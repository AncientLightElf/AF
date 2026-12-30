import {
  BufferAttribute, BufferGeometry, DataTexture, FloatType, LinearFilter, LoadingManager, Mesh, NearestFilter, NoColorSpace, Object3D,
  RedFormat, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, TextureLoader, Vector3, type Material,
} from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { HeroId } from '../shared/roster.ts';
import { HEIGHT_MIN, HEIGHT_RANGE, HEIGHT_RES, WORLD_SIZE, ZONES, within } from '../shared/layout.ts';

declare const __ASSET_BASE__: string;
const BASE = __ASSET_BASE__;

/** Swap a file here to replace an asset; see ASSETS.md for the node names each one needs. */
export const MODEL_FILES = {
  pines: 'models/pines.glb', broadleaf: 'models/broadleaf.glb', flowers: 'models/flowers.glb',
  pavilion: 'models/pavilion.glb', bridge: 'models/bridge.glb', slab: 'models/slab.glb',
  boulder_a: 'models/boulder_a.glb', boulder_b: 'models/boulder_b.glb', boulder_c: 'models/boulder_c.glb', boulder_d: 'models/boulder_d.glb',
  mesa_a: 'models/mesa_a.glb', mesa_b: 'models/mesa_b.glb', pillar_a: 'models/pillar_a.glb', crag_a: 'models/crag_a.glb', crag_b: 'models/crag_b.glb',
  float_a: 'models/float_a.glb', float_b: 'models/float_b.glb',
} as const;
/** Models of the playable characters; the `-lite` files are the phone versions. ASSETS.md lists the clips and bones they need. */
const heroFile = (id: HeroId, lite: boolean) => `models/${id === 'fox' ? '' : 'heroes/'}${id}${lite ? '-lite' : ''}.glb`;
export type ModelName = keyof typeof MODEL_FILES;

const TEXTURE_FILES = {
  grass: 'grass_color.jpg', grassN: 'grass_normal.jpg', moss: 'moss_color.jpg', mossN: 'moss_normal.jpg', dirt: 'dirt_color.jpg', dirtN: 'dirt_normal.jpg',
  rock: 'rock_color.jpg', rockN: 'rock_normal.jpg', lichen: 'lichen_color.jpg', lichenN: 'lichen_normal.jpg', waterN: 'water_normal.png', noise: 'noise.png', menu: 'menu_backdrop.webp',
} as const;
export type TextureName = keyof typeof TEXTURE_FILES;

export interface Assets {
  models: Record<ModelName, GLTF>;
  textures: Record<TextureName, Texture>;
  heights: Float32Array;
  heightMap: DataTexture;
  mask: Uint8Array;
  maskMap: DataTexture;
}

const heroes = new Map<HeroId, Promise<GLTF>>();
/** Characters stay in memory once loaded, so switching back is instant. */
export function loadHero(id: HeroId, lite: boolean): Promise<GLTF> {
  let hero = heroes.get(id);
  if (!hero) {
    hero = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(BASE + heroFile(id, lite));
    heroes.set(id, hero);
    hero.catch(() => heroes.delete(id));
  }
  return hero;
}
const arms = new Map<HeroId, Promise<GLTF>>();
/** A weapon on its own: origin in the palm, +Y towards the point. Every call gives a fresh copy. */
export async function loadArm(id: HeroId): Promise<Object3D> {
  let file = arms.get(id);
  if (!file) {
    file = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${BASE}models/weapons/${id}.glb`);
    arms.set(id, file);
    file.catch(() => arms.delete(id));
  }
  const copy = (await file).scene.clone();
  copy.traverse((o) => { if ((o as Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
  return copy;
}
/** Models that arrive after the valley is open: landmarks and everyone who lives there. */
const extras = new Map<string, Promise<GLTF>>();
export function loadModel(path: string): Promise<GLTF> {
  let file = extras.get(path);
  if (!file) {
    file = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${BASE}models/${path}.glb`);
    extras.set(path, file);
    file.catch(() => extras.delete(path));
  }
  return file;
}
export const assetUrl = (path: string) => BASE + path;
export const armUrl = (id: string) => `${BASE}portraits/arms/${id}.webp`;
export const portraitUrl = (id: HeroId, kind: 'face' | 'pose') => `${BASE}portraits/${id}-${kind}.webp`;

async function binary(path: string): Promise<ArrayBuffer> {
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`Aset tidak ditemukan: ${path} (${res.status})`);
  return res.arrayBuffer();
}

async function loadTexture(images: TextureLoader, key: TextureName, anisotropy: number): Promise<Texture> {
  const t = await images.loadAsync(`${BASE}textures/${TEXTURE_FILES[key]}`);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = anisotropy;
  t.colorSpace = key.endsWith('N') || key === 'noise' ? NoColorSpace : SRGBColorSpace;
  return t;
}

/** The two pictures the main screen needs; everything else follows in the background. */
export type StageTextures = Pick<Record<TextureName, Texture>, 'noise' | 'menu'>;
export async function loadStage(anisotropy: number): Promise<StageTextures> {
  const images = new TextureLoader(), [noise, menu] = await Promise.all([loadTexture(images, 'noise', anisotropy), loadTexture(images, 'menu', anisotropy)]);
  return { noise, menu };
}

export async function loadAssets(stage: StageTextures, anisotropy: number, onProgress: (ratio: number) => void): Promise<Assets> {
  const manager = new LoadingManager();
  const gltf = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const images = new TextureLoader(manager);
  let done = 0;
  const total = Object.keys(MODEL_FILES).length + Object.keys(TEXTURE_FILES).length + 2;
  const track = <T>(p: Promise<T>) => p.then((v) => { onProgress(++done / total); return v; });

  const loadAll = async <K extends string, V>(files: Record<K, string>, load: (file: string, key: K) => Promise<V>) =>
    Object.fromEntries(await Promise.all(
      (Object.entries(files) as [K, string][]).map(async ([key, file]) => [key, await track(load(file, key))] as const),
    )) as Record<K, V>;

  const [models, textures, rawHeights, rawMask] = await Promise.all([
    loadAll<ModelName, GLTF>(MODEL_FILES, (file) => gltf.loadAsync(BASE + file)),
    loadAll<TextureName, Texture>(TEXTURE_FILES, async (_, key) => (key === 'noise' || key === 'menu' ? stage[key] : loadTexture(images, key, anisotropy))),
    track(binary('terrain/height.u16')),
    track(binary('terrain/mask.rgba')),
  ]);

  const packed = new Uint16Array(rawHeights);
  const heights = Float32Array.from(packed, (v) => HEIGHT_MIN + (v / 65535) * HEIGHT_RANGE);
  const heightMap = new DataTexture(heights, HEIGHT_RES, HEIGHT_RES, RedFormat, FloatType);
  heightMap.minFilter = heightMap.magFilter = NearestFilter;
  heightMap.needsUpdate = true;
  const mask = new Uint8Array(rawMask);
  // Bare ground where rock, ice and old stone take over from the meadow.
  for (const zone of ZONES) {
    const bare = { bamboo: 0.45, quarry: 0.95, grotto: 0.75, ruins: 0.7, volcano: 1, frost: 1 }[zone.biome], cell = WORLD_SIZE / (HEIGHT_RES - 1), index = (v: number) => Math.round((v + WORLD_SIZE / 2) / cell);
    for (let j = index(zone.z - zone.r); j <= index(zone.z + zone.r); j++) for (let i = index(zone.x - zone.r); i <= index(zone.x + zone.r); i++) {
      const at = (j * HEIGHT_RES + i) * 4 + 1;
      mask[at] *= 1 - bare * within(zone, i * cell - WORLD_SIZE / 2, j * cell - WORLD_SIZE / 2);
    }
  }
  const maskMap = new DataTexture(mask, HEIGHT_RES, HEIGHT_RES, RGBAFormat);
  maskMap.minFilter = maskMap.magFilter = LinearFilter;
  maskMap.needsUpdate = true;
  return { models, textures, heights, heightMap, mask, maskMap };
}

export function findMesh(root: Object3D, name: string): Mesh {
  const node = root.getObjectByName(name);
  let found: Mesh | undefined;
  node?.traverse((o) => { if (!found && (o as Mesh).isMesh) found = o as Mesh; });
  if (!found) throw new Error(`Node "${name}" tidak ada di GLB`);
  return found;
}

/** Copies a (possibly quantised) mesh into float buffers in model space. */
export function bakeGeometry(root: Object3D, name: string): { geometry: BufferGeometry; material: Material } {
  root.updateMatrixWorld(true);
  const mesh = findMesh(root, name), src = mesh.geometry, out = new BufferGeometry();
  const v = new Vector3();
  for (const key of ['position', 'normal', 'uv', 'color']) {
    const a = src.getAttribute(key);
    if (!a) continue;
    const size = key === 'uv' ? 2 : 3, data = new Float32Array(a.count * size);
    for (let i = 0; i < a.count; i++) {
      if (key === 'uv') { data[i * 2] = a.getX(i); data[i * 2 + 1] = a.getY(i); continue; }
      v.fromBufferAttribute(a, i);
      if (key === 'position') v.applyMatrix4(mesh.matrixWorld);
      if (key === 'normal') v.transformDirection(mesh.matrixWorld);
      v.toArray(data, i * 3);
    }
    out.setAttribute(key, new BufferAttribute(data, size));
  }
  out.setIndex(src.index!.clone());
  return { geometry: out, material: mesh.material as Material };
}
