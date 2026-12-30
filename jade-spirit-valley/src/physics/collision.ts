import { Box3, BufferAttribute, BufferGeometry, Line3, Matrix4, Quaternion, Ray, Vector3, DoubleSide } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import type { Heightfield } from '../world/heightfield.ts';

/** Upright cylinder; with `top` it can be stood on. */
export interface Trunk { x: number; z: number; y: number; radius: number; height: number; top?: boolean }
/** Oriented box that can come and go, such as a wall or a door. */
export interface Block { center: Vector3; half: Vector3; turn: Quaternion }
interface Placed extends Block { inverse: Quaternion; reach: number }
const HASH = 8;
const local = new Vector3(), low = new Vector3(), high = new Vector3(), on = new Vector3(), near = new Vector3(), spot = new Vector3(), heading = new Vector3();

/** Static world as heightfield and merged triangle BVHs, plus cylinders and boxes that can change, both in a spatial hash. */
export class CollisionWorld {
  private pieces: BufferGeometry[] = [];
  private solids: MeshBVH[] = [];
  private trunks = new Map<string, Trunk[]>();
  private blocks = new Map<string, Placed[]>();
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

  addTrunk(trunk: Trunk): Trunk { put(this.trunks, trunk.x, trunk.z, trunk); return trunk; }
  removeTrunk(trunk: Trunk): void { drop(this.trunks, trunk.x, trunk.z, trunk); }
  addBlock(block: Block): Block {
    const placed: Placed = Object.assign(block, { inverse: block.turn.clone().invert(), reach: block.half.length() });
    put(this.blocks, block.center.x, block.center.z, placed);
    return block;
  }
  removeBlock(block: Block): void { drop(this.blocks, block.center.x, block.center.z, block as Placed); }

  /** Makes the meshes added since the last call solid. */
  build(): void {
    if (this.pieces.length) this.solids.push(new MeshBVH(mergeGeometries(this.pieces)));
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

    for (const solid of this.solids) solid.shapecast({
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

    each(this.blocks, segment.start.x, segment.start.z, (b) => {
      if (spot.copy(segment.start).lerp(segment.end, 0.5).distanceToSquared(b.center) > (b.reach + height) ** 2) return;
      // Closest points between the capsule's core and the box, found by going back and forth.
      low.copy(segment.start).sub(b.center).applyQuaternion(b.inverse);
      high.copy(segment.end).sub(b.center).applyQuaternion(b.inverse);
      heading.copy(high).sub(low);
      let t = 0.5;
      for (let k = 0; k < 4; k++) {
        on.copy(low).addScaledVector(heading, t);
        near.copy(on).clamp(local.copy(b.half).negate(), b.half);
        t = Math.min(1, Math.max(0, local.copy(near).sub(low).dot(heading) / heading.lengthSq()));
      }
      on.copy(low).addScaledVector(heading, t);
      near.copy(on).clamp(local.copy(b.half).negate(), b.half);
      let d = on.distanceTo(near), depth = radius - d;
      if (depth <= 0) return;
      if (d > 1e-5) on.sub(near).multiplyScalar(1 / d);
      else {
        // The core is inside: leave through the nearest face.
        const gap = (['x', 'y', 'z'] as const).map((axis) => [b.half[axis] - Math.abs(on[axis]), axis] as const).sort((p, q) => p[0] - q[0])[0], side = Math.sign(on[gap[1]]) || 1;
        on.set(0, 0, 0)[gap[1]] = side;
        depth = gap[0] + radius;
      }
      on.applyQuaternion(b.turn);
      if (on.y > normal.y) normal.copy(on);
      if (on.y > 0.62) supported = true;
      segment.start.addScaledVector(on, depth);
      segment.end.addScaledVector(on, depth);
    });
    position.set(segment.start.x, segment.start.y - radius, segment.start.z);

    each(this.trunks, position.x, position.z, (t) => {
      const top = t.y + t.height;
      if (position.y > top || position.y + height < t.y) return;
      const dx = position.x - t.x, dz = position.z - t.z, d = Math.hypot(dx, dz), min = t.radius + radius;
      if (d >= min || d < 1e-6) return;
      if (t.top && position.y > top - 0.35 && d < t.radius + radius * 0.6) { position.y = top; supported = true; if (normal.y < 1) normal.set(0, 1, 0); return; }
      position.x = t.x + (dx / d) * min;
      position.z = t.z + (dz / d) * min;
    });
    return supported;
  }

  /** Height of a walkable surface below a point, or null. */
  floorBelow(origin: Vector3, reach: number, minNormalY: number): number | null {
    this.ray.origin.copy(origin);
    this.ray.direction.set(0, -1, 0);
    let best: number | null = null;
    for (const solid of this.solids) {
      const hit = solid.raycastFirst(this.ray, DoubleSide);
      if (hit && hit.distance <= reach && Math.abs(hit.face!.normal.y) >= minNormalY && (best === null || hit.point.y > best)) best = hit.point.y;
    }
    each(this.blocks, origin.x, origin.z, (b) => {
      const d = enter(b, origin, this.ray.direction);
      if (d !== null && d <= reach && spot.set(0, 1, 0).applyQuaternion(b.turn).y >= minNormalY && (best === null || origin.y - d > best)) best = origin.y - d;
    });
    return best;
  }

  /** Free distance along a ray, used to keep the camera out of geometry. */
  clearance(origin: Vector3, direction: Vector3, max: number): number {
    this.ray.origin.copy(origin);
    this.ray.direction.copy(direction);
    let free = max;
    for (const solid of this.solids) free = Math.min(free, solid.raycastFirst(this.ray, DoubleSide)?.distance ?? max);
    each(this.blocks, origin.x, origin.z, (b) => { const d = enter(b, origin, direction); if (d !== null && d < free) free = d; });
    for (let t = 0.4; t < free; t += 0.35) {
      if (origin.y + direction.y * t < this.ground.height(origin.x + direction.x * t, origin.z + direction.z * t) + 0.25) { free = t - 0.2; break; }
    }
    return free;
  }

  /** The highest thing to stand on at a spot, not above `from`. */
  surface(x: number, z: number, from: number): number {
    return Math.max(this.ground.height(x, z), this.floorBelow(spot.set(x, from, z).clone(), from + 50, 0.6) ?? -Infinity);
  }

  /** Whether a box keeps clear of trunks and other boxes. */
  vacant(center: Vector3, half: Vector3, yaw: number, slack = 0.06): boolean {
    let clear = true;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    each(this.trunks, center.x, center.z, (t) => {
      const dx = t.x - center.x, dz = t.z - center.z, x = c * dx - s * dz, z = s * dx + c * dz;
      if (t.y + t.height < center.y - half.y || t.y > center.y + half.y) return;
      if (Math.hypot(Math.max(0, Math.abs(x) - half.x), Math.max(0, Math.abs(z) - half.z)) < t.radius - slack) clear = false;
    });
    const mine = [new Vector3(c, 0, -s), new Vector3(0, 1, 0), new Vector3(s, 0, c)], h = [half.x, half.y, half.z];
    each(this.blocks, center.x, center.z, (b) => {
      if (!clear) return;
      const theirs = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((v) => v.applyQuaternion(b.turn)), g = [b.half.x, b.half.y, b.half.z], gap = b.center.clone().sub(center);
      const apart = [...mine, ...theirs].some((axis) => Math.abs(gap.dot(axis)) + slack >= mine.reduce((sum, v, i) => sum + Math.abs(v.dot(axis)) * h[i], 0) + theirs.reduce((sum, v, i) => sum + Math.abs(v.dot(axis)) * g[i], 0));
      if (!apart) clear = false;
    });
    return clear;
  }
}

function put<T>(cells: Map<string, T[]>, x: number, z: number, item: T): void {
  const key = `${Math.floor(x / HASH)},${Math.floor(z / HASH)}`, cell = cells.get(key);
  if (cell) cell.push(item); else cells.set(key, [item]);
}
function drop<T>(cells: Map<string, T[]>, x: number, z: number, item: T): void {
  const cell = cells.get(`${Math.floor(x / HASH)},${Math.floor(z / HASH)}`), i = cell?.indexOf(item) ?? -1;
  if (i >= 0) cell!.splice(i, 1);
}
function each<T>(cells: Map<string, T[]>, x: number, z: number, visit: (item: T) => void): void {
  const ci = Math.floor(x / HASH), cj = Math.floor(z / HASH);
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const item of cells.get(`${i},${j}`) ?? []) visit(item);
}

/** Distance at which a ray enters a box from outside, or null. */
function enter(b: Placed, origin: Vector3, direction: Vector3): number | null {
  low.copy(origin).sub(b.center).applyQuaternion(b.inverse);
  heading.copy(direction).applyQuaternion(b.inverse);
  let from = -Infinity, to = Infinity;
  for (const axis of ['x', 'y', 'z'] as const) {
    if (Math.abs(heading[axis]) < 1e-8) { if (Math.abs(low[axis]) > b.half[axis]) return null; continue; }
    const p = (-b.half[axis] - low[axis]) / heading[axis], q = (b.half[axis] - low[axis]) / heading[axis];
    from = Math.max(from, Math.min(p, q)); to = Math.min(to, Math.max(p, q));
  }
  return from <= to && from >= 0 ? from : null;
}
