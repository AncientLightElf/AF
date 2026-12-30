import {
  BufferGeometry, Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Sphere, StaticDrawUsage, Vector3,
  Color, DynamicDrawUsage, type Camera, type Material,
} from 'three';

export interface PlantLod { parts: { geometry: BufferGeometry; material: Material }[]; maxDistance: number; shadow: boolean }
/** `tint` runs from cool to warm green; without it the colours of the model stay. */
export interface Placement { x: number; y: number; z: number; yaw: number; scale: number; tint?: number; tilt?: Vector3 }

const m4 = new Matrix4(), q = new Quaternion(), tiltQ = new Quaternion(), UP = new Vector3(0, 1, 0), s3 = new Vector3(), p3 = new Vector3();

/** One species: static placements, redistributed over LOD instance buffers as the view moves. */
export class Species {
  /** Set when an instance changed, so the buffers are filled again. */
  stale = false;
  private meshes: InstancedMesh[][];
  private matrices: Float32Array;
  private colors: Float32Array;
  private spheres: Float32Array;
  private hidden: Uint8Array;

  constructor(readonly lods: PlantLod[], readonly items: Placement[], radius: number, parent: Object3D, layer: number) {
    const n = items.length;
    this.matrices = new Float32Array(n * 16);
    this.colors = new Float32Array(n * 3);
    this.spheres = new Float32Array(n * 5);
    this.hidden = new Uint8Array(n);
    const c = new Color();
    items.forEach((it, i) => {
      q.setFromAxisAngle(UP, it.yaw);
      if (it.tilt) q.premultiply(tiltQ.setFromUnitVectors(UP, it.tilt));
      m4.compose(p3.set(it.x, it.y, it.z), q, s3.setScalar(it.scale)).toArray(this.matrices, i * 16);
      // Cool shaded green to warm sunlit green.
      (it.tint === undefined ? c.set(0xffffff) : c.setRGB(0.72 + it.tint * 0.62, 0.86 + it.tint * 0.24, 0.92 - it.tint * 0.34)).toArray(this.colors, i * 3);
      this.spheres.set([it.x, it.y + radius * it.scale * 0.6, it.z, radius * it.scale, 0.85 + ((i * 0.618) % 1) * 0.3], i * 5);
    });
    this.meshes = lods.map((lod) => lod.parts.map(({ geometry, material }) => {
      const mesh = new InstancedMesh(geometry, material, Math.max(1, n));
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.setColorAt(0, c);
      mesh.instanceColor!.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = lod.shadow;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.count = 0;
      mesh.layers.set(layer);
      parent.add(mesh);
      return mesh;
    }));
  }

  /** Resizes or leans one instance; size 0 hides it. */
  pose(i: number, size: number, lean = 0, towards = 0): void {
    const it = this.items[i];
    q.setFromAxisAngle(UP, it.yaw);
    if (it.tilt) q.premultiply(tiltQ.setFromUnitVectors(UP, it.tilt));
    if (lean) q.premultiply(tiltQ.setFromAxisAngle(p3.set(Math.cos(towards), 0, -Math.sin(towards)), lean));
    m4.compose(p3.set(it.x, it.y, it.z), q, s3.setScalar(it.scale * Math.max(size, 1e-3))).toArray(this.matrices, i * 16);
    this.hidden[i] = size <= 0 ? 1 : 0;
    this.stale = true;
  }

  update(eye: Vector3, frustum: Frustum, shadowRadius: number): void {
    this.stale = false;
    const counts = this.lods.map(() => 0), sphere = new Sphere();
    for (let i = 0, n = this.matrices.length / 16; i < n; i++) {
      if (this.hidden[i]) continue;
      const o = i * 5, d = Math.hypot(this.spheres[o] - eye.x, this.spheres[o + 1] - eye.y, this.spheres[o + 2] - eye.z);
      const lod = this.lods.findIndex((l) => d * this.spheres[o + 4] < l.maxDistance);
      if (lod < 0) continue;
      sphere.center.fromArray(this.spheres, o);
      sphere.radius = this.spheres[o + 3];
      if (!frustum.intersectsSphere(sphere) && (d > shadowRadius || !this.lods[lod].shadow)) continue;
      const k = counts[lod]++;
      for (const mesh of this.meshes[lod]) {
        for (let e = 0; e < 16; e++) mesh.instanceMatrix.array[k * 16 + e] = this.matrices[i * 16 + e];
        for (let e = 0; e < 3; e++) mesh.instanceColor!.array[k * 3 + e] = this.colors[i * 3 + e];
      }
    }
    this.meshes.forEach((parts, l) => parts.forEach((mesh) => {
      mesh.count = counts[l];
      mesh.visible = counts[l] > 0;
      for (const a of [mesh.instanceMatrix, mesh.instanceColor!]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, counts[l] * a.itemSize);
        a.needsUpdate = true;
      }
    }));
  }
}

export class Vegetation extends Group {
  private species: Species[] = [];
  private lastEye = new Vector3(Infinity, 0, 0);
  private lastView = new Vector3();
  private frustum = new Frustum();
  private view = new Matrix4();

  constructor(private shadowRadius: number) { super(); }

  addSpecies(lods: PlantLod[], items: Placement[], radius: number, layer = 0): Species {
    const species = new Species(lods, items, radius, this, layer);
    this.species.push(species);
    this.lastEye.set(Infinity, 0, 0);
    return species;
  }

  update(camera: Camera, forward: Vector3): void {
    if (camera.position.distanceToSquared(this.lastEye) < 4 && forward.dot(this.lastView) > 0.9985) {
      for (const s of this.species) if (s.stale) s.update(this.lastEye, this.frustum, this.shadowRadius);
      return;
    }
    this.lastEye.copy(camera.position);
    this.lastView.copy(forward);
    this.frustum.setFromProjectionMatrix(this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Leaves slack for the movement and rotation allowed before the next refresh.
    for (const plane of this.frustum.planes) plane.constant += 9;
    for (const s of this.species) s.update(camera.position, this.frustum, this.shadowRadius);
  }
}

/** Fixed instances such as stepping stones. */
export function staticInstances(geometry: BufferGeometry, material: MeshStandardMaterial, matrices: Matrix4[]): Mesh {
  const mesh = new InstancedMesh(geometry, material, matrices.length);
  mesh.instanceMatrix.setUsage(StaticDrawUsage);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}
