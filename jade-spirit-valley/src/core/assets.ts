import {
  BufferAttribute, BufferGeometry, DataTexture, FloatType, LinearFilter, LoadingManager, Mesh, NearestFilter, NoColorSpace, Object3D,
  RedFormat, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, TextureLoader, Vector3, type Material,
} from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { HEIGHT_MIN, HEIGHT_RANGE, HEIGHT_RES } from '../shared/layout.ts';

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
/** Playable characters; `spell` tints the cast effect, `rise` lifts the menu portrait for a taller figure. Each GLB needs the clips idle, walk, run, jump, fall and cast. */
export const CHARACTERS = {
  fox: { file: 'models/fox.glb', spell: 0x8a20ff, rise: 0.06 },
  cultivator: { file: 'models/cultivator.glb', spell: 0x18d088, rise: 0 },
} as const;
export type CharacterName = keyof typeof CHARACTERS;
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

export const loadCharacter = (name: CharacterName): Promise<GLTF> =>
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(BASE + CHARACTERS[name].file);

async function binary(path: string): Promise<ArrayBuffer> {
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`Aset tidak ditemukan: ${path} (${res.status})`);
  return res.arrayBuffer();
}

export async function loadAssets(anisotropy: number, onProgress: (ratio: number) => void): Promise<Assets> {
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
    loadAll<TextureName, Texture>(TEXTURE_FILES, async (file, key) => {
      const t = await images.loadAsync(`${BASE}textures/${file}`);
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = anisotropy;
      t.colorSpace = key.endsWith('N') || key === 'noise' ? NoColorSpace : SRGBColorSpace;
      return t;
    }),
    track(binary('terrain/height.u16')),
    track(binary('terrain/mask.rgba')),
  ]);

  const packed = new Uint16Array(rawHeights);
  const heights = Float32Array.from(packed, (v) => HEIGHT_MIN + (v / 65535) * HEIGHT_RANGE);
  const heightMap = new DataTexture(heights, HEIGHT_RES, HEIGHT_RES, RedFormat, FloatType);
  heightMap.minFilter = heightMap.magFilter = NearestFilter;
  heightMap.needsUpdate = true;
  const mask = new Uint8Array(rawMask);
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
