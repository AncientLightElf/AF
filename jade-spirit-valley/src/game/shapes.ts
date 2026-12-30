import {
  BufferAttribute, CanvasTexture, Color, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, OctahedronGeometry, Quaternion, RepeatWrapping, Shape, SphereGeometry,
  SRGBColorSpace, TorusGeometry, TubeGeometry, CatmullRomCurve3, Euler, Vector2, Vector3, type BufferGeometry, type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, noise2 } from '../shared/noise.ts';

/** Surfaces a made thing can have; colour comes from the parts. */
export type Finish = 'wood' | 'metal' | 'stone' | 'cloth' | 'gem' | 'glow';
export type Point = readonly [x: number, y: number, z: number];

/** Tiling detail drawn once in code: brightness on a canvas, bumps from the same picture. */
function grain(kind: 'wood' | 'stone' | 'cloth'): CanvasTexture {
  const size = 256, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, image = ctx.createImageData(size, size);
  canvas.width = canvas.height = size;
  // Blends the noise with itself across the edges, so it repeats without a seam.
  const tile = (fx: number, fy: number, x: number, y: number) => {
    const u = x / size, v = y / size, at = (a: number, b: number) => noise2((a * fx) / size, (b * fy) / size);
    return (at(x, y) * (1 - u) + at(x - size, y) * u) * (1 - v) + (at(x, y - size) * (1 - u) + at(x - size, y - size) * u) * v;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = kind === 'wood' ? 0.8 + 0.16 * Math.sin((x / size) * 50.27 + tile(3, 2, x, y) * 6) + tile(90, 5, x, y) * 0.24
      : kind === 'stone' ? 0.82 + tile(8, 8, x, y) * 0.24 + tile(40, 40, x, y) * 0.24 : 0.86 + (((x >> 2) + (y >> 2)) % 2 ? 0.06 : -0.06) + tile(14, 14, x, y) * 0.14;
    image.data.set([n * 235, n * 235, n * 235, 255], (y * size + x) * 4);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const finishes = new Map<Finish, MeshStandardMaterial>();
export function finish(kind: Finish): MeshStandardMaterial {
  let m = finishes.get(kind);
  if (m) return m;
  m = new MeshStandardMaterial({ vertexColors: true, roughness: { wood: 0.78, metal: 0.36, stone: 0.92, cloth: 0.9, gem: 0.12, glow: 0.5 }[kind], metalness: kind === 'metal' ? 0.85 : 0 });
  if (kind === 'wood' || kind === 'stone' || kind === 'cloth') { m.map = grain(kind); m.bumpMap = m.map; m.bumpScale = kind === 'cloth' ? 0.4 : 1.6; }
  if (kind === 'metal') { m.map = grain('stone'); m.roughnessMap = null; }
  if (kind === 'gem') { m.emissive.set(0xffffff); m.emissiveIntensity = 0.32; }
  if (kind === 'glow') { m.emissive.set(0xffffff); m.emissiveIntensity = 2.6; }
  if (kind === 'gem' || kind === 'glow') m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;'); };
  finishes.set(kind, m);
  return m;
}

const UP = new Vector3(0, 1, 0), m4 = new Matrix4(), q = new Quaternion(), one = new Vector3(1, 1, 1);
/** Collects simple solids into one mesh with a material for each finish. */
export class Sculpt {
  private parts = new Map<Finish, BufferGeometry[]>();
  private rnd: () => number;
  constructor(seed = 1) { this.rnd = mulberry32(seed); }
  random(lo = 0, hi = 1): number { return lo + this.rnd() * (hi - lo); }

  /** `turn` is in radians about x, y, z. */
  add(kind: Finish, color: string | number, geometry: BufferGeometry, at: Point = [0, 0, 0], turn: Point = [0, 0, 0], scale: number | Point = 1): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, s = typeof scale === 'number' ? one.clone().multiplyScalar(scale) : new Vector3(...scale);
    g.applyMatrix4(m4.compose(new Vector3(...at), q.setFromEuler(new Euler(...turn)), s));
    const pos = g.getAttribute('position'), normal = g.getAttribute('normal'), n = pos.count, colors = new Float32Array(n * 3), uv = new Float32Array(n * 2), c = new Color(color), shift = this.rnd() * 7;
    const long = new Vector3().subVectors((g.computeBoundingBox(), g.boundingBox!.max), g.boundingBox!.min);
    for (let i = 0; i < n; i++) {
      c.toArray(colors, i * 3);
      // Projected from the side a face looks to; the grain of wood follows its longest side.
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))], face = a.indexOf(Math.max(...a));
      let [u, v, lu, lv] = face === 0 ? [z, y, long.z, long.y] : face === 1 ? [x, z, long.x, long.z] : [x, y, long.x, long.y];
      if (lu > lv) [u, v] = [v, u];
      uv[i * 2] = u * 1.4 + shift; uv[i * 2 + 1] = v * 0.9 + shift;
    }
    g.setAttribute('color', new BufferAttribute(colors, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'uv'].includes(name)) g.deleteAttribute(name);
    const list = this.parts.get(kind);
    if (list) list.push(g); else this.parts.set(kind, [g]);
    return this;
  }
  box(kind: Finish, color: string | number, size: Point, at?: Point, turn?: Point, bevel = 0.012): this { return this.add(kind, color, new RoundedBoxGeometry(...size, 2, Math.min(bevel, Math.min(...size) * 0.45)), at, turn); }
  rod(kind: Finish, color: string | number, bottom: number, top: number, length: number, at?: Point, turn?: Point, sides = 10): this { return this.add(kind, color, new CylinderGeometry(top, bottom, length, sides), at, turn); }
  /** A rod from one point to another. */
  link(kind: Finish, color: string | number, from: Point, to: Point, r0: number, r1 = r0, sides = 8): this {
    const a = new Vector3(...from), b = new Vector3(...to), d = b.clone().sub(a), e = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
    return this.rod(kind, color, r0, r1, d.length(), a.add(b).multiplyScalar(0.5).toArray(), [e.x, e.y, e.z], sides);
  }
  ball(kind: Finish, color: string | number, r: number, at?: Point, scale: number | Point = 1): this { return this.add(kind, color, new SphereGeometry(r, 14, 10), at, [0, 0, 0], scale); }
  ring(kind: Finish, color: string | number, r: number, thick: number, at?: Point, turn?: Point, arc = Math.PI * 2): this { return this.add(kind, color, new TorusGeometry(r, thick, 8, 24, arc), at, turn); }
  lathe(kind: Finish, color: string | number, profile: readonly (readonly [r: number, y: number])[], at?: Point, sides = 20): this { return this.add(kind, color, new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), sides), at); }
  tube(kind: Finish, color: string | number, points: readonly Point[], r: number, sides = 7): this { return this.add(kind, color, new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), points.length * 5, r, sides)); }
  /** A flat outline given thickness, centred on it. */
  plate(kind: Finish, color: string | number, outline: readonly (readonly [number, number])[], thick: number, at?: Point, turn?: Point, bevel = 0.006): this {
    const g = new ExtrudeGeometry(new Shape(outline.map(([x, y]) => new Vector2(x, y))), { depth: Math.max(1e-3, thick - bevel * 2), bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1 });
    return this.add(kind, color, g.translate(0, 0, -thick / 2 + bevel), at, turn);
  }
  /** An irregular chunk. */
  chunk(kind: Finish, color: string | number, r: number, at: Point = [0, 0, 0], scale: Point = [1, 1, 1], detail = 1): this {
    const g = new IcosahedronGeometry(r, detail), p = g.getAttribute('position'), v = new Vector3(), o = this.rnd() * 50;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + noise2(v.x / r * 1.7 + o, v.y / r * 1.7 + v.z / r * 2.3) * 0.42; p.setXYZ(i, v.x * k, v.y * k, v.z * k); }
    g.computeVertexNormals();
    return this.add(kind, color, g, at, [this.rnd() * 6, this.rnd() * 6, 0], scale);
  }
  /** A pointed crystal standing on its base. */
  crystal(color: string | number, r: number, height: number, at: Point = [0, 0, 0], turn: Point = [0, 0, 0], kind: Finish = 'gem'): this {
    const g = mergeGeometries([new CylinderGeometry(r * 0.92, r * 0.7, height * 0.72, 6).translate(0, height * 0.36, 0), new CylinderGeometry(0, r * 0.92, height * 0.28, 6).translate(0, height * 0.86, 0)])!.toNonIndexed();
    g.computeVertexNormals();
    return this.add(kind, color, g, at, turn);
  }
  gem(color: string | number, r: number, at: Point = [0, 0, 0], kind: Finish = 'gem'): this { return this.add(kind, color, new OctahedronGeometry(r, 0), at, [0, this.rnd() * 3, 0], [0.8, 1.15, 0.8]); }

  /** One geometry and the materials of its groups. */
  build(): { geometry: BufferGeometry; materials: Material[] } {
    const kinds = [...this.parts.keys()], joined = kinds.map((k) => mergeGeometries(this.parts.get(k)!)!), geometry = joined.length > 1 ? mergeGeometries(joined, true)! : joined[0];
    geometry.computeBoundingSphere();
    return { geometry, materials: kinds.map(finish) };
  }
  /** The same for instanced drawing: one geometry for each material. */
  split(): { geometry: BufferGeometry; material: Material }[] { return [...this.parts].map(([kind, list]) => ({ geometry: mergeGeometries(list)!, material: finish(kind) })); }
  mesh(): Mesh {
    const { geometry, materials } = this.build(), mesh = new Mesh(geometry, materials.length > 1 ? materials : materials[0]);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
