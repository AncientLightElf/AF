import {
  BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry,
  PointLight, Quaternion, RepeatWrapping, ShaderMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3, type Material, type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeGeometry, loadModel } from '../core/assets.ts';
import { ATMOSPHERE_GLSL } from '../render/atmosphere.ts';
import { foliageMaterial, rockMaterial, time } from '../render/surface.ts';
import { GATE, HOUSES, LAKE_TRAIL, RICE, SUMMIT, TORTOISE, VILLAGE_TRAIL, built, paddy, type House, type Vec3 } from '../shared/layout.ts';
import { fbm2 } from '../shared/noise.ts';
import { PORTAL, gateFront, pebble, standing, tuft } from './masonry.ts';
import type { Placement, PlantLod } from './vegetation.ts';
import type { World } from './world.ts';

const UP = new Vector3(0, 1, 0);
const compose = (x: number, y: number, z: number, yaw = 0, scale = 1) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3().setScalar(scale));
const PARTS = ['stone', 'wood', 'lacquer', 'planks', 'tile', 'ridge', 'gold', 'lattice', 'glow'];

interface Spire { rock: 'spire0' | 'spire1' | 'cliff1' | 'cliff2'; x: number; z: number; scale: number; yaw: number; sink?: number }
const SPIRES: Spire[] = [
  // Pillars around the tortoise's lake, tallest behind it to the south-west.
  { rock: 'spire1', x: -232, z: 118, scale: 0.95, yaw: 0.4 }, { rock: 'spire0', x: -206, z: 142, scale: 0.8, yaw: 2 }, { rock: 'spire1', x: -178, z: 134, scale: 0.55, yaw: 4 }, { rock: 'spire0', x: -252, z: 84, scale: 0.9, yaw: 1 },
  { rock: 'spire1', x: -256, z: 134, scale: 0.8, yaw: 3 }, { rock: 'spire0', x: -152, z: 118, scale: 0.55, yaw: 5 }, { rock: 'spire0', x: -230, z: 166, scale: 0.9, yaw: 0.2 }, { rock: 'cliff1', x: -152, z: 88, scale: 0.6, yaw: 0.5, sink: 12 },
  { rock: 'spire1', x: -190, z: 174, scale: 0.7, yaw: 1.4 }, { rock: 'spire0', x: -132, z: 26, scale: 0.4, yaw: 2.8 }, { rock: 'spire1', x: -248, z: 30, scale: 0.8, yaw: 2.2 }, { rock: 'spire0', x: -208, z: 4, scale: 0.55, yaw: 3 },
  // Karst around the village.
  { rock: 'cliff1', x: 229, z: 60, scale: 1.15, yaw: -1.4, sink: 21 }, { rock: 'cliff2', x: 228, z: 120, scale: 1, yaw: -1.7, sink: 20 }, { rock: 'spire0', x: 246, z: 134, scale: 1, yaw: 1 }, { rock: 'spire1', x: 262, z: 100, scale: 1.05, yaw: 0.3 },
  { rock: 'spire0', x: 234, z: 40, scale: 0.8, yaw: 2 }, { rock: 'spire1', x: 212, z: 146, scale: 0.62, yaw: 3 }, { rock: 'spire1', x: 210, z: 14, scale: 0.6, yaw: 5 }, { rock: 'spire0', x: 186, z: 166, scale: 0.6, yaw: 4 },
  // A row of pillars behind the twin summit.
  { rock: 'spire1', x: 126, z: -190, scale: 0.75, yaw: 1 }, { rock: 'spire0', x: 152, z: -204, scale: 0.95, yaw: 2 }, { rock: 'spire1', x: 182, z: -212, scale: 0.85, yaw: 3 }, { rock: 'spire0', x: 258, z: -186, scale: 0.9, yaw: 4 }, { rock: 'spire0', x: 270, z: -40, scale: 0.9, yaw: 5 }, { rock: 'spire1', x: 116, z: -66, scale: 0.42, yaw: 0 },
];
const ISLANDS = [
  { rock: 'island0', x: 288, y: 74, z: -150, scale: 0.62, yaw: 0.6 }, { rock: 'island1', x: 262, y: 58, z: -78, scale: 0.6, yaw: 2 }, { rock: 'island2', x: 300, y: 98, z: -98, scale: 0.8, yaw: 1 }, { rock: 'island2', x: 236, y: 84, z: -176, scale: 0.55, yaw: 4 },
  { rock: 'island1', x: -276, y: 92, z: 92, scale: 0.7, yaw: 3 }, { rock: 'island2', x: -226, y: 84, z: -34, scale: 0.8, yaw: 5 }, { rock: 'island2', x: 286, y: 92, z: 62, scale: 0.9, yaw: 2.5 },
] as const;
const COLUMNS: { x: number; z: number; r: number; h: number; broken?: boolean; lean?: [number, number, number] }[] = [
  { x: 197, z: 83.5, r: 0.95, h: 9.5 }, { x: 197, z: 98.5, r: 0.95, h: 9.5 }, { x: 190, z: 83, r: 0.95, h: 10 }, { x: 190, z: 100.5, r: 0.95, h: 5, broken: true }, { x: 183, z: 85.5, r: 0.95, h: 8, broken: true }, { x: 183, z: 104, r: 0.95, h: 10 },
  // Two that lean over the summit.
  { x: SUMMIT.x - 7.5, z: SUMMIT.z + 6.5, r: 1.5, h: 15, lean: [0.03, 0, 0.17] }, { x: SUMMIT.x - 3.5, z: SUMMIT.z - 8, r: 1.4, h: 13, lean: [-0.02, 0, -0.14] },
];

/** One leaf cluster in `keep`, grown to cover for the others; enough from afar. */
function thinned(source: BufferGeometry, keep: number): BufferGeometry {
  const index = source.index!.array, p = source.getAttribute('position'), group = Int32Array.from({ length: p.count }, (_, i) => i), root = (i: number): number => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
  for (let i = 0; i < index.length; i += 3) for (const k of [1, 2]) group[root(index[i + k])] = root(index[i]);
  const order = new Map<number, number>(), middle = new Map<number, [Vector3, number]>(), kept: number[] = [], v = new Vector3();
  for (let i = 0; i < index.length; i += 3) { const r = root(index[i]); if (!order.has(r)) order.set(r, order.size); if (order.get(r)! % keep === 0) kept.push(index[i], index[i + 1], index[i + 2]); }
  for (let i = 0; i < p.count; i++) { const m = middle.get(root(i)) ?? [new Vector3(), 0]; m[0].add(v.fromBufferAttribute(p, i)); m[1]++; middle.set(root(i), m); }
  const out = source.clone(), q = out.getAttribute('position'), grow = Math.sqrt(keep) * 0.95;
  for (let i = 0; i < q.count; i++) { const [sum, n] = middle.get(root(i))!, c = sum.clone().divideScalar(n); v.fromBufferAttribute(q, i).sub(c).multiplyScalar(grow).add(c); q.setXYZ(i, v.x, v.y, v.z); }
  return out.setIndex(kept);
}

/** The turtle lake, the rice village with its temple gate and the twin summit. They arrive after the valley is open. */
export class Landmarks {
  readonly group = new Group();
  private portal?: PointLight;

  constructor(private world: World) { world.valley.add(this.group); }

  async build(breathe: () => Promise<void>): Promise<void> {
    const [arch, flora, rocks, props] = (await Promise.all(['arch', 'flora', 'rocks', 'props'].map((name) => loadModel(`realm/${name}`)))).map((g) => g.scene);
    for (const step of [() => this.placeRocks(rocks, flora), () => this.placeBoulders(), () => this.placeHouses(arch, rocks), () => this.placeGate(props), () => this.placePaddies(), () => this.placeTrees(flora), () => this.placeReeds(), () => this.placeCart(arch), () => this.placeSmoke(), () => this.world.collision.build()]) { step(); await breathe(); }
  }

  update(): void { if (this.portal) this.portal.intensity = 60 + Math.sin(time.value * 1.7) * 14; }

  private stone(moss: number, tint?: [number, number, number]) {
    const m = rockMaterial(this.world.assets, moss);
    if (tint) m.color.setRGB(...tint);
    return m;
  }
  /** Rock geometry with its occlusion in the red channel. */
  private rock(root: Object3D, name: string): BufferGeometry {
    const { geometry } = bakeGeometry(root, name), n = geometry.getAttribute('position').count;
    geometry.deleteAttribute('uv');
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).fill(0.86), 3));
    return geometry;
  }

  private placeRocks(rocks: Object3D, flora: Object3D): void {
    const { world } = this, warm = this.stone(0.95, [1.2, 1.02, 0.82]), trees: Placement[] = [], q = world.quality.treeDensity;
    const lods = (name: string) => [0, 1, 2].map((l) => this.rock(rocks, `${name}_lod${l}`)), stand = (items: Placement[], shapes: BufferGeometry[], radius: number) =>
      world.plants.addSpecies(shapes.map((geometry, l) => ({ parts: [{ geometry, material: warm }], maxDistance: [90 + 90 * q, 380, 1600][l], shadow: l < 1 })), items, radius);
    for (const name of ['spire0', 'spire1', 'cliff1', 'cliff2'] as const) {
      const shapes = lods(name), own = SPIRES.filter((s) => s.rock === name);
      shapes[0].computeBoundingBox();
      const { min, max } = shapes[0].boundingBox!, items = own.map(({ x, z, scale, yaw, sink = 5 }) => ({ x, y: world.ground.height(x, z) - sink - min.y * scale, z, yaw, scale }));
      stand(items, shapes, max.y - min.y);
      for (const { x, y, z, yaw, scale } of items) { const at = compose(x, y, z, yaw, scale); world.collision.addMesh(shapes[1], at); trees.push(...world.scatterOnMesh(shapes[1], at, Math.round(90 * q * scale) + 8, 0.62, 0.3)); }
    }
    for (const name of ['island0', 'island1', 'island2'] as const) {
      const shapes = lods(name), items = ISLANDS.filter((i) => i.rock === name).map(({ x, y, z, scale, yaw }) => ({ x, y, z, scale, yaw }));
      stand(items, shapes, 40);
      for (const { x, y, z, yaw, scale } of items) trees.push(...world.scatterOnMesh(shapes[1], compose(x, y, z, yaw, scale), Math.round(40 * q), 0.7));
    }
    const pine = world.pineLods()[2].slice(1), maple = this.tree(flora, 'mapleB', 1);
    world.plants.addSpecies(pine, trees.filter((_, i) => i % 5), 8);
    world.plants.addSpecies(maple, trees.filter((_, i) => i % 5 === 0).map((t) => ({ ...t, tint: undefined })), 7);
  }

  /** Large weathered rocks by the lake, between the houses and below the summit. */
  private placeBoulders(): void {
    const { world } = this, { models } = world.assets, material = this.stone(0.55, [1.02, 0.94, 0.82]), items: Record<'boulder_a' | 'boulder_c', Placement[]> = { boulder_a: [], boulder_c: [] };
    for (const [x, z, scale] of [[-176, 24, 2.2], [-172, 31, 1.4], [-191, 29.5, 1.1], [-214, 88, 2.6], [-187, 95, 2.1], [-181, 97, 1.3], [-222, 80, 1.8], [-168, 88, 2.4], [-226, 60, 2.2], [-158, 62, 1.6], [104, 52, 2.6], [100, 58, 1.8], [110, 44, 2.2], [126, 104, 1.5],
      [129, 113, 1.2], [148, 112, 1.7], [151, 110.5, 1.2], [166, 111, 1.9], [170, 109, 1.3], [184, 112, 2.1], [182, 70, 1.8], [200, 66, 2.2], [158, 134, 1.8], [196, 107, 1.7], [184, -117, 1.9], [196, -131, 2.3], [219, -126, 1.4], [186, -92, 2.4], [154, -92, 2.2], [143, -108, 1.6]] as const) {
      const y = world.ground.height(x, z);
      items[items.boulder_a.length > items.boulder_c.length ? 'boulder_c' : 'boulder_a'].push({ x, y: y + scale * 0.12, z, yaw: (x * 1.7) % 6.28, scale });
      world.collision.addTrunk({ x, z, y: y - scale * 0.5, radius: scale * 0.85, height: scale * 1.2, top: true });
    }
    for (const name of ['boulder_a', 'boulder_c'] as const) world.plants.addSpecies([70, 600].map((maxDistance, l) => ({ maxDistance, shadow: true, parts: [{ geometry: bakeGeometry(models[name].scene, `${name}_lod${l}`).geometry, material }] })), items[name], 1.4);
  }

  private leaves = new Map<Material, MeshStandardMaterial>();
  private tree(flora: Object3D, name: string, sway: number): PlantLod[] {
    const near = this.world.quality.treeLod[0];
    return [near * 1.5, near * 4.5, 700].map((maxDistance, l) => ({
      maxDistance, shadow: l < 2,
      parts: (['wood', 'leaf'] as const).map((part) => {
        const { geometry, material } = bakeGeometry(flora, `${name}_${part}_lod${Math.min(l, 1)}`), source = material as MeshStandardMaterial;
        let own = this.leaves.get(source);
        if (!own) { own = part === 'leaf' ? foliageMaterial(source, sway) : Object.assign(source.clone(), { vertexColors: false }); this.leaves.set(source, own); }
        // These files keep wind data in the colours; leaves only need to know how thin they are.
        const n = geometry.getAttribute('position').count, shade = new Float32Array(n * 3), y = geometry.getAttribute('position');
        for (let i = 0; i < n; i++) shade.fill(0.72 + 0.34 * Math.min(1, Math.max(0, y.getY(i) / 9)), i * 3, i * 3 + 3);
        geometry.setAttribute('color', new BufferAttribute(shade, 3));
        return { geometry: l === 2 && part === 'leaf' ? thinned(geometry, 4) : geometry, material: own };
      }),
    }));
  }

  private placeHouses(arch: Object3D, rocks: Object3D): void {
    const { world } = this, near = 22 + 30 * world.quality.treeDensity, dyed = new Map<string, Material>();
    // Village walls are plaster between dark timber instead of temple red.
    const dye = (material: Material, part: string, plain: boolean) => {
      const key = `${material.uuid}${plain}`, known = dyed.get(key);
      if (known) return known;
      const own = (material as MeshStandardMaterial).clone();
      if (plain && (part === 'lacquer' || part === 'wood')) { own.color.setRGB(0.36, 0.25, 0.17); own.map = null; }
      if (plain && part === 'lattice') own.color.setRGB(1.25, 1.18, 1.05);
      if (plain && part === 'gold') own.color.setRGB(0.3, 0.24, 0.2);
      if (part === 'glow') { own.emissive.setRGB(1, 0.5, 0.16); own.emissiveMap = null; own.emissiveIntensity = 2.6; }
      if (part === 'tile' || part === 'ridge') own.color.multiplyScalar(0.8);
      dyed.set(key, own);
      return own;
    };
    const shapes = (kind: string, plain: boolean): PlantLod[] => [near, 900].map((maxDistance, l) => ({
      maxDistance, shadow: l === 0 || world.quality.shadowRadius > 50,
      parts: PARTS.flatMap((part) => { if (!arch.getObjectByName(`${kind}_${part}_lod${l}`)) return []; const { geometry, material } = bakeGeometry(arch, `${kind}_${part}_lod${l}`); return [{ geometry, material: dye(material, part, plain) }]; }),
    }));
    const solid = (kind: string) => mergeGeometries(['stone', 'wood', 'lacquer', 'planks', 'lattice'].flatMap((part) => {
      if (!arch.getObjectByName(`${kind}_${part}_lod1`)) return [];
      const g = bakeGeometry(arch, `${kind}_${part}_lod1`).geometry, out = new BufferGeometry().setAttribute('position', g.getAttribute('position')).setIndex(g.index);
      return [out];
    }));
    // A small temple for the summit, and one on the largest of the floating islands.
    const top = this.rock(rocks, 'island0_lod1').getAttribute('position'), island = ISLANDS[0];
    let high = -Infinity;
    for (let i = 0; i < top.count; i++) if (Math.hypot(top.getX(i), top.getZ(i)) < 7) high = Math.max(high, top.getY(i));
    const all: House[] = [...HOUSES, { kind: 'pavilion', x: SUMMIT.x + 3.5, z: SUMMIT.z + 1, y: SUMMIT.y, yaw: -1.2, scale: 0.85 }, { kind: 'pagodaS', x: island.x, z: island.z, y: island.y + high * island.scale - 0.4, yaw: -2, scale: 0.8 }];
    const groups = new Map<string, House[]>();
    for (const h of all) { const key = `${h.kind},${h.plain ? 1 : ''}`; groups.set(key, [...(groups.get(key) ?? []), h]); }
    for (const [key, houses] of groups) {
      const [kind, plain] = key.split(','), body = solid(kind);
      world.plants.addSpecies(shapes(kind, !!plain), houses.map(({ x, y, z, yaw, scale }) => ({ x, y, z, yaw, scale })), 16);
      for (const h of houses) world.collision.addMesh(body, compose(h.x, h.y, h.z, h.yaw, h.scale));
    }
    // Stone lanterns along the way and paper ones on posts between the houses.
    const lamps: Placement[] = [], paper: Placement[] = [], side = new Vector3();
    const way = (line: Vec3[], from: number, step: number, offset: number, put: (x: number, z: number, yaw: number) => void) => {
      let carry = 0;
      for (let i = from; i < line.length - 1; i++) {
        const [ax, , az] = line[i], [bx, , bz] = line[i + 1], length = Math.hypot(bx - ax, bz - az);
        side.set(-(bz - az) / length, 0, (bx - ax) / length);
        for (; carry < length; carry += step) for (const s of [-1, 1]) put(ax + ((bx - ax) * carry) / length + side.x * s * offset, az + ((bz - az) * carry) / length + side.z * s * offset, Math.atan2(bx - ax, bz - az));
        carry -= length;
      }
    };
    way(VILLAGE_TRAIL, 3, 13, 2.7, (x, z, yaw) => lamps.push({ x, y: world.ground.height(x, z), z, yaw, scale: 0.72 }));
    way(LAKE_TRAIL, 3, 26, 2.6, (x, z, yaw) => lamps.push({ x, y: world.ground.height(x, z), z, yaw, scale: 0.72 }));
    world.plants.addSpecies(shapes('lantern', false), lamps, 2);
    for (const l of lamps) world.collision.addTrunk({ x: l.x, y: l.y, z: l.z, radius: 0.32, height: 1.7 });
    for (const h of HOUSES.filter((v) => v.plain)) for (const s of [-1, 1]) { const x = h.x + Math.sin(h.yaw + s * 0.55) * 11.5 * h.scale * 1.35, z = h.z + Math.cos(h.yaw + s * 0.55) * 11.5 * h.scale * 1.35; paper.push({ x, y: world.ground.height(x, z), z, yaw: h.yaw + s, scale: 1 }); }
    const post = mergeGeometries([new CylinderGeometry(0.05, 0.07, 2.7, 6).translate(0, 1.35, 0), new BoxGeometry(0.7, 0.07, 0.07).translate(0.28, 2.55, 0)]), bulb = new SphereGeometry(0.24, 12, 9).scale(1, 1.25, 1).translate(0.52, 2.12, 0);
    world.plants.addSpecies([{ maxDistance: 420, shadow: false, parts: [{ geometry: post, material: new MeshStandardMaterial({ color: 0x3b271a, roughness: 0.9 }) }, { geometry: bulb, material: new MeshStandardMaterial({ color: 0xff8a3a, emissive: 0xff6a1c, emissiveIntensity: 2.4, roughness: 0.6 }) }] }], paper, 2);
  }

  private placeGate(props: Object3D): void {
    const { world } = this, stone = this.stone(0.85, [0.64, 0.6, 0.53]), put = (g: BufferGeometry, at: Matrix4) => {
      const mesh = new Mesh(g, stone);
      mesh.applyMatrix4(at);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      world.collision.addMesh(g, at);
    };
    const at = compose(GATE.x, GATE.y - 0.05, GATE.z, GATE.yaw);
    put(gateFront(), at);
    for (const { x, z, r, h, broken, lean } of COLUMNS) put(standing(r, h, broken, lean), compose(x, world.ground.height(x, z), z, (x * 7) % 3));
    // Stone lions beside the steps and an incense burner on the way up.
    const statue = new MeshStandardMaterial({ color: 0x8d8c84, vertexColors: true, roughness: 0.85 }), place = (name: string, x: number, z: number, yaw: number, scale: number) => {
      const { geometry } = bakeGeometry(props, name), mesh = new Mesh(geometry, statue), m = compose(x, world.ground.height(x, z), z, yaw, scale);
      mesh.applyMatrix4(m);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      world.collision.addTrunk({ x, y: world.ground.height(x, z), z, radius: 0.55 * scale, height: 1.5 * scale, top: true });
    };
    place('lion', GATE.x - 9.6, GATE.z - 6.4, GATE.yaw, 1.7);
    place('lion', GATE.x - 9.6, GATE.z + 6.4, GATE.yaw, 1.7);
    place('burner', SUMMIT.x - 3.6, SUMMIT.z + 1.8, 0, 1.1);
    // The way through: a slow whirl of blue light.
    const { half, spring, floor } = PORTAL, height = spring + half - floor, sheet = new Mesh(new PlaneGeometry(half * 2.1, height + 0.2).translate(0, floor + height / 2, -2.4), new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, uniforms: { tNoise: { value: world.assets.textures.noise }, uTime: time },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform sampler2D tNoise; uniform float uTime;
        void main() {
          vec2 p = vP - vec2(0.0, ${(floor + height * 0.52).toFixed(2)});
          float r = length(p * vec2(1.0, 0.82)), a = atan(p.y, p.x);
          float swirl = texture2D(tNoise, vec2(a * 0.3183 + r * 0.16 - uTime * 0.035, r * 0.11 - uTime * 0.05)).r;
          float veil = texture2D(tNoise, vP * 0.09 + uTime * vec2(0.012, -0.03)).g;
          float glow = smoothstep(0.32, 0.75, swirl * 0.7 + veil * 0.45) + exp(-r * 0.75) * 1.1;
          float inside = min(smoothstep(${half.toFixed(2)}, ${(half - 0.5).toFixed(2)}, abs(vP.x)), vP.y > ${spring.toFixed(2)} ? smoothstep(${half.toFixed(2)}, ${(half - 0.5).toFixed(2)}, length(vP - vec2(0.0, ${spring.toFixed(2)}))) : 1.0);
          gl_FragColor = vec4(mix(vec3(0.02, 0.10, 0.34), vec3(0.45, 1.25, 2.6), glow), inside * 0.96);
        }`,
    }));
    sheet.applyMatrix4(at);
    sheet.renderOrder = 2;
    this.portal = new PointLight(0x5ab4ff, 60, 26, 1.6);
    this.portal.position.set(0, 4.6, 0.6).applyMatrix4(at);
    this.group.add(sheet, this.portal);
    const back = new BoxGeometry(half * 2 + 1, height + 1, 0.6).translate(0, floor + height / 2, -3.4);
    world.collision.addMesh(back, at);
  }

  private placePaddies(): void {
    const { world } = this, { rnd, ground, assets } = world, reach = RICE.from + RICE.ring * RICE.rings + 4, cell = 1.5, pos: number[] = [], index: number[] = [], at = new Map<string, number>();
    const corner = (i: number, j: number, y: number, level: number) => { const key = `${i},${j},${level}`; let k = at.get(key); if (k === undefined) { at.set(key, (k = pos.length / 3)); pos.push(RICE.x + i * cell, y, RICE.z - j * cell); } return k; };
    for (let i = -1; i < reach / cell; i++) for (let j = -1; j < reach / cell; j++) {
      const spots = [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => paddy(RICE.x + (i + u) * cell, RICE.z - (j + v) * cell)), here = spots.find((s) => s && s.edge > 0.35);
      if (!here || spots.some((s) => s && s.level > here.level && s.edge > 0.5)) continue;
      const y = here.y + 0.07, l = here.level, a = corner(i, j, y, l), b = corner(i + 1, j, y, l), c = corner(i, j + 1, y, l), d = corner(i + 1, j + 1, y, l);
      index.push(a, b, d, a, d, c);
    }
    const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)).setIndex(index);
    g.computeVertexNormals();
    const ripples = assets.textures.waterN.clone();
    ripples.wrapS = ripples.wrapT = RepeatWrapping;
    const uv = new Float32Array((pos.length / 3) * 2);
    for (let i = 0; i < uv.length / 2; i++) uv.set([pos[i * 3] * 0.12, pos[i * 3 + 2] * 0.12], i * 2);
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    const water = new Mesh(g, new MeshStandardMaterial({ color: 0x1c2f2a, roughness: 0.06, metalness: 0.15, normalMap: ripples, normalScale: new Vector2(0.09, 0.09), transparent: true, opacity: 0.86, envMapIntensity: 1.5 }));
    water.receiveShadow = true;
    this.group.add(water);

    const stones: Placement[] = [], rice: Placement[] = [], density = world.quality.treeDensity;
    for (let i = 0; i < 60000; i++) {
      const r = RICE.from - 2 + rnd() * (reach - RICE.from + 1), a = RICE.start - 0.03 + rnd() * (RICE.end - RICE.start + 0.06);
      if (rnd() > r / reach) continue;
      const x = RICE.x + Math.cos(a) * r, z = RICE.z + Math.sin(a) * r, spot = paddy(x, z);
      if (spot && spot.edge < 0.5) { if (stones.length < 2300 && spot.edge < 0.38) { const scale = 0.17 + rnd() * 0.17; stones.push({ x, y: ground.height(x, z) + scale * 0.1, z, yaw: rnd() * 6.28, scale }); } }
      // Some beds are planted, the others still mirror the sky.
      else if (spot && spot.edge > 0.9 && fbm2(Math.floor(x / 17) * 3.1, spot.level * 2.7, 2) > -0.12 && rice.length < 5200 * density) {
        const row = Math.round((r - RICE.from) / 0.85) * 0.85 + RICE.from, px = RICE.x + Math.cos(a) * row, pz = RICE.z + Math.sin(a) * row, own = paddy(px, pz);
        if (own && own.edge > 0.7) rice.push({ x: px, y: own.y - 0.12, z: pz, yaw: rnd() * 6.28, scale: 0.8 + rnd() * 0.5, tint: 0.35 + rnd() * 0.5 });
      }
    }
    // A dry wall beside the way up.
    VILLAGE_TRAIL.slice(5, -1).forEach(([ax, , az], i) => {
      const [bx, , bz] = VILLAGE_TRAIL[i + 6], length = Math.hypot(bx - ax, bz - az);
      for (let t = 0; t < length; t += 0.42) for (let row = 0; row < 2; row++) { const side = 4.1 + (rnd() - 0.5) * 0.3, x = ax + ((bx - ax) * t) / length + ((bz - az) / length) * side, z = az + ((bz - az) * t) / length - ((bx - ax) / length) * side; if (!paddy(x, z)) stones.push({ x, y: ground.height(x, z) + 0.12 + row * 0.33, z, yaw: rnd() * 6.28, scale: 0.27 + rnd() * 0.12 }); }
    });
    const grey = this.stone(0.7);
    world.plants.addSpecies([{ parts: [{ geometry: pebble(2), material: grey }], maxDistance: 18, shadow: true }, { parts: [{ geometry: pebble(1), material: grey }], maxDistance: 60, shadow: true }, { parts: [{ geometry: pebble(0), material: grey }], maxDistance: 210, shadow: false }], stones, 1);
    world.plants.addSpecies([{ parts: [{ geometry: tuft(9, 0.62, 0.035, 0.16), material: this.reed(1) }], maxDistance: 38, shadow: false }, { parts: [{ geometry: tuft(4, 0.62, 0.09, 0.2), material: this.reed(1) }], maxDistance: 130, shadow: false }], rice, 0.8, 1);
  }

  private reedMaterial?: MeshStandardMaterial;
  private reed(sway: number) { return (this.reedMaterial ??= Object.assign(foliageMaterial(new MeshStandardMaterial({ side: DoubleSide, roughness: 0.8 }), 2 * sway), { alphaTest: 0, alphaToCoverage: false })); }

  private placeTrees(flora: Object3D): void {
    const { world } = this, { rnd, ground } = world, maples: Placement[][] = [[], []], greens: Placement[] = [], bonsai: Placement[] = [], q = world.quality.treeDensity;
    const free = (x: number, z: number) => !built(x, z) && [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].every(([i, j]) => ground.trail(x + i, z + j) < 0.02) && ground.shore(x, z) > 3 && ground.normal(x, z).y > 0.6;
    const spread = (cx: number, cz: number, from: number, to: number, count: number, list: () => Placement[], size: number) => {
      for (let i = 0, put = 0; i < count * 12 && put < count; i++) {
        const a = rnd() * 6.28, r = from + Math.sqrt(rnd()) * (to - from), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (!free(x, z)) continue;
        const y = ground.height(x, z), scale = size * (0.75 + rnd() * 0.5);
        list().push({ x, y, z, yaw: rnd() * 6.28, scale });
        world.collision.addTrunk({ x, y, z, radius: 0.28 * scale, height: 4 * scale });
        put++;
      }
    };
    const maple = () => maples[rnd() < 0.5 ? 0 : 1];
    spread(SUMMIT.x, SUMMIT.z, 15, 66, Math.round(110 * q) + 12, maple, 1);
    spread(SUMMIT.x, SUMMIT.z, 24, 80, Math.round(80 * q), () => greens, 0.85);
    spread(162, 96, 8, 60, Math.round(20 * q) + 6, maple, 0.95);
    spread(-190, 62, 34, 66, Math.round(16 * q) + 4, maple, 0.9);
    spread(-190, 62, 34, 74, Math.round(50 * q) + 8, () => greens, 0.9);
    // Dwarf pines on the crown of the gate, on top of its pillars and among the fallen stones.
    const gate = compose(GATE.x, GATE.y, GATE.z, GATE.yaw), v = new Vector3();
    for (const [x, y, z, scale] of [[-11.4, 17.2, -3, 1.05], [11.2, 17.3, -3, 0.95], [-6.5, 15.4, -3.4, 0.8], [2.4, 16.2, -3.4, 0.9], [7.2, 15, -3.6, 0.75], [-14.8, 1.2, 3.2, 1], [14.6, 1.2, 4, 0.9], [0, 0, -1000, 0]] as const) if (scale) { v.set(x, y - 0.5, z).applyMatrix4(gate); bonsai.push({ x: v.x, y: v.y, z: v.z, yaw: rnd() * 6.28, scale }); }
    for (const { x, z, h, r, broken } of COLUMNS.slice(0, 6)) if (!broken) bonsai.push({ x, y: ground.height(x, z) + h + 0.5, z, yaw: rnd() * 6.28, scale: 0.5 * r });
    bonsai.push({ x: SUMMIT.x - 9.5, y: SUMMIT.y, z: SUMMIT.z - 2, yaw: 1, scale: 1.3 });
    (['mapleA', 'mapleB'] as const).forEach((name, i) => world.plants.addSpecies(this.tree(flora, name, 1), maples[i], 7));
    world.plants.addSpecies(this.tree(flora, 'oakA', 1), greens, 9);
    world.plants.addSpecies(this.tree(flora, 'bonsai', 0.5), bonsai, 4);
  }

  private placeReeds(): void {
    const { world } = this, { rnd, ground } = world, reeds: Placement[] = [];
    for (let i = 0; i < 9000 && reeds.length < 620 * world.quality.treeDensity + 100; i++) {
      const west = rnd() < 0.75, x = west ? -194 + (rnd() - 0.5) * 90 : (rnd() - 0.5) * 90, z = west ? 62 + (rnd() - 0.5) * 76 : (rnd() - 0.5) * 70, y = ground.height(x, z);
      if (y < -0.75 || y > 0.35 || fbm2(x * 0.07, z * 0.07 + 4, 2) < 0.06 || Math.hypot(x - TORTOISE.x, z - TORTOISE.z) < 13) continue;
      reeds.push({ x, y: y - 0.05, z, yaw: rnd() * 6.28, scale: 0.75 + rnd() * 0.6, tint: 0.5 + rnd() * 0.5 });
    }
    world.plants.addSpecies([{ parts: [{ geometry: tuft(22, 2, 0.035, 0.38, 5), material: this.reed(1) }], maxDistance: 45, shadow: true }, { parts: [{ geometry: tuft(9, 2, 0.06, 0.42, 2), material: this.reed(1) }], maxDistance: 240, shadow: false }], reeds, 2.2, 1);
  }

  /** The cart waits by the first bend; its horse is one of the animals. */
  private placeCart(arch: Object3D): void {
    const { world } = this, timber = (bakeGeometry(arch, 'hallS_planks_lod1').material as MeshStandardMaterial).clone(), x = 124, z = 100.5, y = world.ground.height(x, z), parts: BufferGeometry[] = [];
    timber.color.setRGB(0.8, 0.62, 0.45);
    const beam = (w: number, h: number, d: number, px: number, py: number, pz: number, rx = 0) => parts.push(new BoxGeometry(w, h, d).rotateX(rx).translate(px, py, pz));
    for (let i = -3; i <= 3; i++) beam(0.24, 0.05, 2.7, i * 0.25, 0.98, 0);
    for (const s of [-1, 1]) {
      beam(0.09, 0.1, 4.7, s * 0.62, 0.92, 1.1, 0.02);
      beam(0.05, 0.12, 2.7, s * 0.88, 1.32, 0); beam(0.05, 0.12, 2.7, s * 0.88, 1.56, 0);
      for (const k of [-1.3, -0.45, 0.45, 1.3]) beam(0.06, 0.75, 0.06, s * 0.88, 1.3, k);
      const wheel = [new TorusGeometry(0.68, 0.06, 6, 24), new CylinderGeometry(0.12, 0.12, 0.22, 10).rotateX(Math.PI / 2), ...Array.from({ length: 5 }, (_, i) => new BoxGeometry(0.06, 1.3, 0.05).rotateZ((i * Math.PI) / 5))];
      for (const g of wheel) parts.push(g.rotateY(Math.PI / 2).translate(s * 1.06, 0.72, -0.2));
    }
    beam(2.1, 0.09, 0.09, 0, 0.72, -0.2); beam(1.8, 0.4, 0.05, 0, 1.4, -1.34);
    const cart = new Mesh(mergeGeometries(parts.map((g) => g.toNonIndexed())), timber), hay = new Mesh(pebble(2).scale(0.72, 0.6, 1.1).translate(0, 1.25, 0), new MeshStandardMaterial({ color: 0xb8954a, roughness: 1 }));
    for (const m of [cart, hay]) { m.applyMatrix4(compose(x, y, z, 1.35)); m.castShadow = m.receiveShadow = true; this.group.add(m); }
    world.collision.addBlock({ center: new Vector3(x, y + 0.9, z), half: new Vector3(1.05, 0.9, 1.4), turn: new Quaternion().setFromAxisAngle(UP, 1.35) });
  }

  /** Thin smoke over the roofs. */
  private placeSmoke(): void {
    const EACH = 9, homes = HOUSES.filter((h) => h.plain), g = new InstancedBufferGeometry(), quad = new PlaneGeometry(1, 1), at = new Float32Array(homes.length * EACH * 4);
    homes.forEach((h, i) => { for (let k = 0; k < EACH; k++) at.set([h.x + Math.sin(h.yaw + 1.2) * 3, h.y + 8.6 * h.scale + 1, h.z + Math.cos(h.yaw + 1.2) * 3, k / EACH + i * 0.37], (i * EACH + k) * 4); });
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('at', new InstancedBufferAttribute(at, 4));
    const mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: time, tNoise: { value: this.world.assets.textures.noise } },
      vertexShader: /* glsl */ `
        attribute vec4 at; uniform float uTime; varying vec2 vP; varying float vAge; varying vec3 vWorldPos;
        void main() {
          vAge = fract(uTime * 0.045 + at.w); vP = position.xy * 2.0;
          vec3 c = at.xyz + vec3(3.4 * vAge * vAge + sin(uTime * 0.6 + at.w * 20.0) * 0.25, 9.0 * vAge, 1.6 * vAge);
          vec4 v = viewMatrix * vec4(c, 1.0); v.xy += position.xy * (0.8 + 4.2 * vAge);
          vWorldPos = c; gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tNoise; varying vec2 vP; varying float vAge; varying vec3 vWorldPos;
        ${ATMOSPHERE_GLSL}
        void main() {
          float n = texture2D(tNoise, vP * 0.12 + vAge * 0.4).r;
          float a = smoothstep(1.0, 0.1, length(vP) + (n - 0.5) * 1.1) * smoothstep(0.0, 0.12, vAge) * (1.0 - vAge) * 0.42;
          gl_FragColor = vec4(valleyFog(vec3(0.62, 0.67, 0.74), vWorldPos, cameraPosition), a);
        }`,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.layers.set(1);
    this.group.add(mesh);
  }
}
