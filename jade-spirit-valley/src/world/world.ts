import {
  BufferGeometry, DirectionalLight, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Raycaster, Vector2, Vector3,
  type Camera, type Material, type Object3D, type Scene, type WebGLRenderer,
} from 'three';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import { bakeGeometry, type Assets, type ModelName, type StageTextures } from '../core/assets.ts';
import type { Quality } from '../core/quality.ts';
import { CollisionWorld, type Trunk } from '../physics/collision.ts';
import { SUN, SUN_COLOR } from '../render/atmosphere.ts';
import { foliageMaterial, rockMaterial, terrainMaterial } from '../render/surface.ts';
import { BRIDGE, CASCADES, CLIFFS, HIGH_FALLS, PAVILION, PAVILION_TRAIL, SPAWN, built, zoneAt, type Vec3 } from '../shared/layout.ts';
import { fbm2, mulberry32, smoothstep } from '../shared/noise.ts';
import { Grass } from './grass.ts';
import { Heightfield } from './heightfield.ts';
import { Sky } from './sky.ts';
import { Terrain } from './terrain.ts';
import { staticInstances, Vegetation, type Placement, type PlantLod, type Species } from './vegetation.ts';
import { createSpray, createStreams, createWater, type StreamPath } from './water.ts';

const UP = new Vector3(0, 1, 0);
const compose = (p: Vector3, yaw: number, s: Vector3) => new Matrix4().compose(p, new Quaternion().setFromAxisAngle(UP, yaw), s);

export interface Rock { x: number; z: number; size: number; species: Species; index: number; trunk: Trunk }
export interface Tree { species: Species; index: number; trunk: Trunk; conifer: boolean }

export class World {
  readonly ground = new Heightfield();
  readonly collision = new CollisionWorld(this.ground);
  /** Everything that hides while the main screen is open. */
  readonly valley = new Group();
  /** What the axe and the pickaxe can work on. */
  readonly trees: Tree[] = [];
  readonly rocks: Rock[] = [];
  plants!: Vegetation;
  assets!: Assets;
  private terrain?: Terrain;
  private grass: Grass[] = [];
  private sun = new DirectionalLight(SUN_COLOR, 4.6);
  readonly rnd = mulberry32(2024);
  private cliffs: { mesh: Mesh; position: Vector3 }[] = [];
  private spray: { at: Vector3; size: number }[] = [];

  /** Light and sky only, enough for the main screen; `build` adds the valley. */
  constructor(readonly quality: Quality, readonly scene: Scene, private renderer: WebGLRenderer, stage: StageTextures) {
    const sky = new Sky(stage.noise);
    scene.environment = sky.environment(renderer);
    scene.environmentIntensity = 0.85;
    this.valley.add(sky);
    scene.add(this.valley);
    this.setupSun();
  }

  /** Builds in short steps, so the main screen keeps moving meanwhile. */
  async build(assets: Assets, breathe: () => Promise<void>): Promise<void> {
    this.assets = assets;
    this.ground.fill(assets.heights, assets.mask);
    this.terrain = new Terrain(assets.heights, terrainMaterial(assets));
    await breathe();
    this.valley.add(this.terrain, createWater(assets, this.quality, this.renderer.getDrawingBufferSize(new Vector2())));
    this.plants = new Vegetation(this.quality.shadowRadius);
    this.valley.add(this.plants);
    for (const step of [
      () => this.placeCliffs(), () => this.placeStreams(), () => this.placeBuilding('pavilion', PAVILION.position, PAVILION.yaw), () => this.placeBuilding('bridge', BRIDGE.position, BRIDGE.yaw),
      () => this.placeSteps(), () => this.placeBoulders(), () => this.placePlants(), () => this.collision.build(), () => this.placeGrass(),
    ]) { step(); await breathe(); }
  }

  private placeGrass(): void {
    const { assets, quality } = this;
    this.grass = [
      new Grass(assets, { count: quality.grassNear, tile: 34, blades: 10, height: 0.29, width: 0.017, spread: 0.21, inner: 0 }, 1),
      new Grass(assets, { count: quality.grassFar, tile: 120, blades: 8, height: 0.38, width: 0.05, spread: 0.55, inner: 11 }, 2),
    ];
    this.valley.add(...this.grass);
  }

  private setupSun(): void {
    const { shadow } = this.sun, r = this.quality.shadowRadius;
    this.sun.castShadow = true;
    shadow.mapSize.setScalar(this.quality.shadowMap);
    Object.assign(shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 420 });
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.0004;
    shadow.normalBias = 0.06;
    this.scene.add(this.sun, this.sun.target);
  }

  private placeCliffs(): void {
    const far = rockMaterial(this.assets, 1), near = rockMaterial(this.assets, 1.15);
    const pines = this.pineLods();
    const trees: Placement[] = [];
    const cache = new Map<string, BufferGeometry>();
    const geometry = (asset: ModelName, lod: number) => {
      const key = `${asset}_lod${lod}`;
      let g = cache.get(key);
      if (!g) cache.set(key, (g = bakeGeometry(this.assets.models[asset].scene, key).geometry));
      return g;
    };
    for (const c of CLIFFS) {
      const position = new Vector3(...c.position), distance = Math.hypot(position.x, position.z);
      const scale = typeof c.scale === 'number' ? new Vector3().setScalar(c.scale) : new Vector3(...c.scale);
      const matrix = compose(position, c.yaw, scale);
      const floating = c.asset.startsWith('float');
      const mesh = new Mesh(geometry(c.asset, distance > 400 || (position.z > -100 && !c.near) ? 1 : 0), c.near ? near : far);
      mesh.applyMatrix4(matrix);
      mesh.receiveShadow = true;
      mesh.castShadow = !!c.near;
      this.valley.add(mesh);
      this.cliffs.push({ mesh, position });
      const low = geometry(c.asset, 1);
      if (!floating && distance < 420) this.collision.addMesh(low, matrix);
      const amount = c.near ? 7 : Math.round((distance > 500 ? 110 : 330) * (floating ? 0.4 : 1) * this.quality.treeDensity);
      trees.push(...this.scatterOnMesh(low, matrix, amount, c.near ? 0.34 : 1));
    }
    this.plants.addSpecies(pines[0].slice(1), trees.filter((_, i) => i % 2 === 0), 7);
    this.plants.addSpecies(pines[3].slice(1), trees.filter((_, i) => i % 2 === 1), 9);
  }

  /** Area-weighted samples on ledges and summits. */
  scatterOnMesh(g: BufferGeometry, matrix: Matrix4, amount: number, scale: number, level = 0.62): Placement[] {
    const pos = g.getAttribute('position'), idx = g.index!, a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
    const tris: { p: Vector3; sum: number }[] = [];
    let total = 0;
    for (let i = 0; i < idx.count; i += 3) {
      a.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(matrix);
      b.fromBufferAttribute(pos, idx.getX(i + 1)).applyMatrix4(matrix);
      c.fromBufferAttribute(pos, idx.getX(i + 2)).applyMatrix4(matrix);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a));
      const area = n.length() / 2;
      if (n.y / (area * 2) < level) continue;
      const p = a.clone().add(b).add(c).divideScalar(3);
      if (p.y < this.ground.height(p.x, p.z) + 1 && Math.abs(p.x) < 380 && Math.abs(p.z) < 380) continue;
      total += area;
      tris.push({ p, sum: total });
    }
    const out: Placement[] = [];
    for (let i = 0; i < amount && tris.length; i++) {
      const at = this.rnd() * total;
      let lo = 0, hi = tris.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (tris[m].sum < at) lo = m + 1; else hi = m; }
      const { p } = tris[lo];
      out.push({ x: p.x, y: p.y - 0.3 * scale, z: p.z, yaw: this.rnd() * 6.28, scale: scale * (0.7 + this.rnd() * 0.75), tint: this.rnd() * 0.6 });
    }
    return out;
  }

  private placeStreams(): void {
    const paths: StreamPath[] = [];
    for (const { points, width } of CASCADES) {
      const line: Vector3[] = [];
      points.slice(1).forEach((end, i) => {
        const a = new Vector3(...points[i]), b = new Vector3(...end), steps = Math.max(2, Math.ceil(a.distanceTo(b) / 0.5));
        const drop = (a.y - b.y) / Math.max(0.1, Math.hypot(a.x - b.x, a.z - b.z));
        for (let s = 0; s < steps; s++) {
          const t = s / steps, p = a.clone().lerp(b, t);
          // Water leaves the lip level and accelerates downwards.
          if (drop > 1.2) p.y = a.y + (b.y - a.y) * t * t;
          line.push(p);
        }
        if (drop > 1.2) this.spray.push({ at: b.clone(), size: 1.1 + (a.y - b.y) * 0.32 });
      });
      line.push(new Vector3(...points[points.length - 1]));
      paths.push({ points: line, width });
    }

    const ray = new Raycaster();
    ray.firstHitOnly = true;
    for (const { cliff, angle, width } of HIGH_FALLS) {
      const { mesh, position } = this.cliffs[cliff];
      mesh.geometry.boundsTree ??= new MeshBVH(mesh.geometry);
      mesh.raycast = acceleratedRaycast;
      mesh.updateMatrixWorld();
      const out = new Vector3(Math.sin(angle), 0, Math.cos(angle)), reach: { y: number; r: number }[] = [];
      for (let y = 150; y > 2; y -= 1.5) {
        ray.set(position.clone().setY(y).addScaledVector(out, 260), out.clone().negate());
        const hit = ray.intersectObject(mesh)[0];
        if (hit) reach.push({ y, r: 260 - hit.distance });
      }
      // Start at the lip: the first height where the wall below is nearly vertical.
      const start = reach.findIndex((p, i) => p.y < 118 && reach[i + 6] && reach[i + 6].r - p.r < 5);
      if (start < 0) continue;
      const points: Vector3[] = [];
      let r = 0;
      for (const p of reach.slice(start)) {
        r = Math.max(r + 0.04, p.r + 0.9);
        const at = position.clone().addScaledVector(out, r).setY(p.y);
        points.push(at);
        if (p.y < this.ground.height(at.x, at.z) + 1) break;
      }
      paths.push({ points, width, side: new Vector3(out.z, 0, -out.x), layers: 3 });
      this.spray.push({ at: points[points.length - 1].clone(), size: width * 2.6 });
      this.spray.push({ at: points[Math.floor(points.length * 0.8)].clone(), size: width * 1.8 });
    }
    this.valley.add(createStreams(this.assets, paths), createSpray(this.assets, this.spray));
  }

  private placeBuilding(name: 'pavilion' | 'bridge', position: Vec3, yaw: number): void {
    const root: Object3D = this.assets.models[name].scene;
    const matrix = compose(new Vector3(...position), yaw, new Vector3(1, 1, 1));
    this.collision.addMesh(bakeGeometry(root, 'collider').geometry, matrix);
    root.getObjectByName('collider')!.visible = false;
    root.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    const holder = new Group();
    holder.add(root);
    holder.applyMatrix4(matrix);
    this.valley.add(holder);
  }

  private placeSteps(): void {
    const { geometry } = bakeGeometry(this.assets.models.slab.scene, this.quality.treeDensity < 0.6 ? 'slab_lod1' : 'slab_lod0');
    const matrices: Matrix4[] = [];
    const line = PAVILION_TRAIL.map((p) => new Vector3(...p));
    let carry = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1], flat = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z);
      for (; carry < flat; carry += 0.8) {
        const p = a.clone().lerp(b, carry / flat);
        p.y = this.ground.height(p.x, p.z) - 0.03;
        matrices.push(compose(p, yaw + (this.rnd() - 0.5) * 0.14, new Vector3(0.95 + this.rnd() * 0.2, 0.8, 0.85)));
      }
      carry -= flat;
    }
    this.valley.add(staticInstances(geometry, rockMaterial(this.assets, 0.45), matrices));
  }

  private placeBoulders(): void {
    const pebbles: Matrix4[] = [], stones: Placement[][] = [[], [], [], []];
    const put = (x: number, z: number, size: number) => {
      const kind = Math.floor(this.rnd() * 4), turn = new Quaternion().setFromEuler(new Euler((this.rnd() - 0.5) * 0.5, this.rnd() * 6.28, (this.rnd() - 0.5) * 0.5)), y = this.ground.height(x, z);
      if (size > 0.42) stones[kind].push({ x, y: y + size * 0.24, z, yaw: this.rnd() * 6.28, scale: size, tilt: new Vector3(this.rnd() - 0.5, 2.4, this.rnd() - 0.5).normalize() });
      else pebbles.push(new Matrix4().compose(new Vector3(x, y + size * 0.15, z), turn, new Vector3().setScalar(size)));
    };
    // Lake group from the reference, right of centre.
    for (const [x, z, s] of [[9, 13, 1.9], [12.4, 11, 1.6], [15.4, 13.6, 2.1], [6.2, 15.6, 1.2], [12, 16.6, 0.9], [18, 10, 1.0], [2, 4, 0.9], [24.5, 18, 2.2], [27, 15, 1.4],
      [-12, 27, 1.7], [-9, 30, 1.1], [-16, 29, 1.3], [-4, 31.5, 0.8], [-28, 10, 1.8], [-26, -6, 2.2], [-30, -9, 1.6], [-20, -17, 1.9], [-14, -21, 1.3]] as const) put(x, z, s);
    const near = [[0, 0, 55, 190], [-46, -3, 16, 80], [0, -120, 130, 150], [50, 120, 120, 110]];
    for (const [cx, cz, r, count] of near) for (let i = 0; i < count; i++) {
      const a = this.rnd() * 6.28, d = Math.sqrt(this.rnd()) * r, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, shore = this.ground.shore(x, z);
      if (Math.hypot(x - SPAWN[0], z - SPAWN[2]) < 4 || this.ground.trail(x, z) > 0.05 || built(x, z)) continue;
      if (Math.hypot(x - PAVILION.position[0], z - PAVILION.position[2]) < 9) continue;
      const bank = smoothstep(5, 0, Math.abs(shore - 1));
      if (this.rnd() > 0.12 + bank) continue;
      put(x, z, 0.16 + Math.pow(this.rnd(), 3) * 1.6);
    }
    this.valley.add(staticInstances(bakeGeometry(this.assets.models.boulder_a.scene, 'boulder_a_lod1').geometry, rockMaterial(this.assets, 0.9), pebbles));
    const material = rockMaterial(this.assets, 0.9);
    (['boulder_a', 'boulder_b', 'boulder_c', 'boulder_d'] as const).forEach((name, kind) => {
      const root = this.assets.models[name].scene, lods = [45, 320].map((maxDistance, l) => ({ maxDistance, shadow: true, parts: [{ geometry: bakeGeometry(root, `${name}_lod${l}`).geometry, material }] }));
      const species = this.plants.addSpecies(lods, stones[kind], 1);
      stones[kind].forEach(({ x, y, z, scale }, index) => this.rocks.push({ x, z, size: scale, species, index, trunk: this.collision.addTrunk({ x, z, y: y - scale * 0.5, radius: scale * 0.5, height: scale * 0.78, top: true }) }));
    });
  }

  private foliage = new Map<Material, MeshStandardMaterial>();
  private plantLods(model: 'pines' | 'broadleaf', name: string): PlantLod[] {
    const root = this.assets.models[model].scene, [near, mid] = this.quality.treeLod;
    return [near, mid, 230, 1600].map((maxDistance, l) => ({
      maxDistance, shadow: l < 2,
      parts: (['wood', 'leaf'] as const).map((part) => {
        const { geometry, material } = bakeGeometry(root, `${name}_${part}_lod${l}`);
        let shared = this.foliage.get(material);
        if (!shared) {
          const source = material as MeshStandardMaterial;
          if (part === 'leaf') shared = foliageMaterial(source, name.startsWith('pine') ? 0.7 : 1.1);
          else { shared = source.clone(); shared.vertexColors = true; }
          this.foliage.set(material, shared);
        }
        return { geometry, material: shared };
      }),
    }));
  }
  private pines?: PlantLod[][];
  pineLods() { return (this.pines ??= ['pine_a', 'pine_b', 'pine_c', 'pine_d'].map((n) => this.plantLods('pines', n))); }

  private placePlants(): void {
    const pines = this.pineLods(), density = this.quality.treeDensity, rnd = this.rnd;
    const groups: Placement[][] = [[], [], [], []], broad: Placement[][] = [[], []], shrubs: Placement[] = [], taken: Vector2[] = [], trunks = new Map<Placement, Trunk>();
    const [px, , pz] = PAVILION.position;
    const place = (list: Placement[], x: number, z: number, scale: number, trunk: number, yaw = rnd() * 6.28) => {
      const y = this.ground.height(x, z);
      const item = { x, y, z, yaw, scale, tint: rnd() };
      list.push(item);
      taken.push(new Vector2(x, z));
      trunks.set(item, this.collision.addTrunk({ x, z, y, radius: trunk * scale, height: 4 * scale }));
    };
    // Hero pines that frame the opening view.
    for (const [x, z, kind, scale] of [[-25, 25, 0, 1.25], [-32, 14, 2, 1.2], [-47, 13, 0, 1.0], [-55, 20, 1, 1.05], [-61, -8, 2, 1.1], [-52, -20, 0, 0.95], [-20, -26, 2, 1.0],
      [-10, -32, 0, 0.85], [33, -27, 2, 1.1], [44, -3, 0, 1.0], [39, 8, 2, 0.95], [51, -36, 2, 0.9], [74, -38, 1, 1.0], [58, -40, 0, 0.95], [77, -36, 2, 0.85], [36, 30, 1, 1.0], [47, 20, 0, 1.05]] as const) {
      place(groups[kind], x, z, scale, 0.3);
    }
    const inClear = (x: number, z: number, gap: number) =>
      this.ground.trail(x, z) > 0.02 || built(x, z) || Math.hypot(x - px, z - pz) < 10 || Math.hypot(x - SPAWN[0], z - SPAWN[2]) < 11
      || Math.hypot(x - BRIDGE.position[0], z - BRIDGE.position[2]) < 16 || taken.some((t) => (t.x - x) ** 2 + (t.y - z) ** 2 < gap * gap);
    // Young trees around the landing, light enough for bare hands.
    for (let i = 0; i < 260 && broad[0].length + broad[1].length < 46; i++) {
      const a = rnd() * 6.28, d = 12 + rnd() * 48, x = SPAWN[0] + Math.cos(a) * d, z = SPAWN[2] + Math.sin(a) * d;
      if (this.ground.shore(x, z) > 2 && !inClear(x, z, 4)) place(broad[i % 2], x, z, 0.26 + rnd() * 0.16, 0.28);
    }
    for (let i = 0; i < 9000 * density; i++) {
      const x = (rnd() - 0.5) * 700, z = (rnd() - 0.5) * 700, shore = this.ground.shore(x, z);
      if (shore < 3.5) continue;
      const away = Math.hypot(x, z - 10), grove = fbm2(x * 0.018, z * 0.018, 3);
      if (rnd() > smoothstep(-0.25, 0.3, grove + smoothstep(50, 190, away) * 0.45 - 0.04) * smoothstep(2, 16, shore)) continue;
      const slope = this.ground.normal(x, z).y;
      if (slope < 0.62 || inClear(x, z, away < 120 ? 5 : 3.2)) continue;
      const biome = zoneAt(x, z)?.biome;
      if (biome && (biome !== 'frost' || rnd() > 0.35)) continue;
      // The village and the shore of the western lake keep their view.
      if ((Math.hypot(x - 162, z - 88) < 62 || Math.hypot(x + 190, z - 62) < 44) && rnd() > 0.05) continue;
      const pick = rnd();
      if (pick < 0.62 || away > 200) place(groups[Math.floor(rnd() * 4)], x, z, 0.75 + rnd() * 0.6, 0.3);
      else place(broad[Math.floor(rnd() * 2)], x, z, 0.7 + rnd() * 0.55, 0.28);
    }
    for (let i = 0; i < 2600 * density; i++) {
      const a = rnd() * 6.28, d = Math.sqrt(rnd()) * 190, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (this.ground.shore(x, z) < 1.2 || zoneAt(x, z) || built(x, z) || fbm2(x * 0.05 + 3, z * 0.05, 3) < -0.02 || this.ground.normal(x, z).y < 0.55) continue;
      if (this.ground.trail(x, z) > 0.02 || Math.hypot(x - px, z - pz) < 7.5 || Math.hypot(x - SPAWN[0], z - SPAWN[2]) < 6) continue;
      shrubs.push({ x, y: this.ground.height(x, z), z, yaw: rnd() * 6.28, scale: 0.55 + rnd() * 0.9, tint: rnd() });
    }
    const register = (species: Species, conifer: boolean) => species.items.forEach((item, index) => this.trees.push({ species, index, trunk: trunks.get(item)!, conifer }));
    pines.forEach((lods, i) => register(this.plants.addSpecies(lods, groups[i], i === 3 ? 9 : 7), true));
    broad.forEach((items, i) => register(this.plants.addSpecies(this.plantLods('broadleaf', i ? 'broad_b' : 'broad_a'), items, 7.5), false));
    const [s0, s1, s2] = this.plantLods('broadleaf', 'shrub_a');
    this.plants.addSpecies([{ ...s0, maxDistance: 14 }, { ...s1, maxDistance: 45, shadow: false }, { ...s2, maxDistance: 170 }], shrubs, 1.2);

    ['white', 'yellow', 'blue'].forEach((id, k) => {
      const { geometry, material } = bakeGeometry(this.assets.models.flowers.scene, `flower_${id}`);
      const petals = (material as MeshStandardMaterial).clone();
      petals.vertexColors = true;
      const items: Placement[] = [];
      for (let i = 0; i < 9000 * density; i++) {
        const a = rnd() * 6.28, d = Math.sqrt(rnd()) * 120, x = Math.cos(a) * d, z = Math.sin(a) * d;
        if (this.ground.grass(x, z) < 0.6 || fbm2(x * 0.07 + k * 9, z * 0.07 - k * 5, 3) < 0.13) continue;
        items.push({ x, y: this.ground.height(x, z) - 0.02, z, yaw: rnd() * 6.28, scale: 0.75 + rnd() * 0.6, tint: 0.45, tilt: this.ground.normal(x, z).lerp(UP, 0.6).normalize() });
      }
      this.plants.addSpecies([{ parts: [{ geometry, material: petals }], maxDistance: 34, shadow: false }], items, 0.6, 1);
    });
  }

  update(camera: Camera, forward: Vector3, player: Vector3): void {
    this.terrain?.update(camera.position);
    this.plants?.update(camera, forward);
    for (const g of this.grass) g.update(camera.position, forward, player);
    // Snap the shadow frustum to texels so edges do not crawl.
    const r = this.quality.shadowRadius, texel = (r * 2) / this.quality.shadowMap;
    const right = new Vector3().crossVectors(UP, SUN).normalize(), up = new Vector3().crossVectors(SUN, right);
    const c = player.clone().addScaledVector(new Vector3(forward.x, 0, forward.z).normalize(), r * 0.45);
    const a = Math.round(c.dot(right) / texel) * texel, b = Math.round(c.dot(up) / texel) * texel, d = c.dot(SUN);
    this.sun.target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(SUN, d);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 190);
  }
}
