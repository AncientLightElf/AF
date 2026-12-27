import { Box3, BufferAttribute, BufferGeometry, Line3, Matrix4, Ray, Vector3, DoubleSide } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import type { Heightfield } from '../world/heightfield.ts';

interface Trunk { x: number; z: number; y: number; radius: number; height: number }
const HASH = 8;

/** Static world: heightfield, one merged triangle BVH, and trunks as upright cylinders in a spatial hash. */
export class CollisionWorld {
  private pieces: BufferGeometry[] = [];
  private bvh: MeshBVH | null = null;
  private trunks = new Map<string, Trunk[]>();
  private box = new Box3();
  private segment = new Line3();
  private onTriangle = new Vector3();
  private onSegment = new Vector3();
  private ray = new Ray();

  constructor(readonly ground: Heightfield) {}

  addMesh(geometry: BufferGeometry, matrix: Matrix4): void {
    const g = new BufferGeometry();
    g.setAttribute('position', (geometry.getAttribute('position') as BufferAttribute).clone());
    g.setIndex(Array.from(geometry.index!.array));
    this.pieces.push(g.applyMatrix4(matrix));
  }

  addTrunk(trunk: Trunk): void {
    const key = `${Math.floor(trunk.x / HASH)},${Math.floor(trunk.z / HASH)}`;
    const cell = this.trunks.get(key);
    if (cell) cell.push(trunk); else this.trunks.set(key, [trunk]);
  }

  build(): void {
    if (this.pieces.length) this.bvh = new MeshBVH(mergeGeometries(this.pieces));
    this.pieces = [];
  }

  /** Pushes a capsule (feet at `position`) out of everything solid. Returns the steepest support found. */
  resolveCapsule(position: Vector3, radius: number, height: number, normal: Vector3): boolean {
    let supported = false;
    normal.set(0, 0, 0);
    const { segment, box, onTriangle, onSegment } = this;
    segment.start.set(position.x, position.y + radius, position.z);
    segment.end.set(position.x, position.y + height - radius, position.z);
    box.setFromPoints([segment.start, segment.end]).expandByScalar(radius);

    this.bvh?.shapecast({
      intersectsBounds: (b) => b.intersectsBox(box),
      intersectsTriangle: (tri) => {
        const d = tri.closestPointToSegment(segment, onTriangle, onSegment);
        if (d >= radius || d < 1e-6) return;
        const push = onSegment.sub(onTriangle).multiplyScalar(1 / d);
        if (push.y > normal.y) normal.copy(push);
        if (push.y > 0.62) supported = true;
        const depth = radius - d;
        segment.start.addScaledVector(push, depth);
        segment.end.addScaledVector(push, depth);
        box.setFromPoints([segment.start, segment.end]).expandByScalar(radius);
      },
    });
    position.set(segment.start.x, segment.start.y - radius, segment.start.z);

    const ci = Math.floor(position.x / HASH), cj = Math.floor(position.z / HASH);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      for (const t of this.trunks.get(`${i},${j}`) ?? []) {
        if (position.y > t.y + t.height || position.y + height < t.y) continue;
        const dx = position.x - t.x, dz = position.z - t.z, d = Math.hypot(dx, dz), min = t.radius + radius;
        if (d >= min || d < 1e-6) continue;
        position.x = t.x + (dx / d) * min;
        position.z = t.z + (dz / d) * min;
      }
    }
    return supported;
  }

  /** Height of a walkable mesh surface below a point, or null. */
  floorBelow(origin: Vector3, reach: number, minNormalY: number): number | null {
    this.ray.origin.copy(origin);
    this.ray.direction.set(0, -1, 0);
    const hit = this.bvh?.raycastFirst(this.ray, DoubleSide);
    if (!hit || hit.distance > reach || Math.abs(hit.face!.normal.y) < minNormalY) return null;
    return hit.point.y;
  }

  /** Free distance along a ray, used to keep the camera out of geometry. */
  clearance(origin: Vector3, direction: Vector3, max: number): number {
    this.ray.origin.copy(origin);
    this.ray.direction.copy(direction);
    let free = Math.min(max, this.bvh?.raycastFirst(this.ray, DoubleSide)?.distance ?? max);
    for (let t = 0.4; t < free; t += 0.35) {
      if (origin.y + direction.y * t < this.ground.height(origin.x + direction.x * t, origin.z + direction.z * t) + 0.25) { free = t - 0.2; break; }
    }
    return free;
  }
}
