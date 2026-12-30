import { Group, Vector3, type Object3D } from 'three';
import type { CollisionWorld } from '../physics/collision.ts';
import type { Bag, Stack } from './bag.ts';
import { item } from './items.ts';
import { lootModel } from './models.ts';

export interface Find { stack: Stack; at: Vector3; v: Vector3; age: number; model: Object3D; spin: number; rest: boolean; /** Flying towards the player. */ pulled: boolean; /** Seconds to wait before trying again when the bag was full. */ wait: number }
const MOST = 90, LAST = 600;

/** Things on the ground: they fall, roll to rest, join their like and are drawn in when someone comes near. */
export class Loot extends Group {
  readonly finds: Find[] = [];
  onTake: (stack: Stack, at: Vector3) => void = () => undefined;
  onFull: () => void = () => undefined;
  constructor(private world: CollisionWorld) { super(); }

  spill(stack: Stack, at: Vector3, push = 2.2): void {
    const like = item(stack.id).stack > 1 && this.finds.find((f) => f.stack.id === stack.id && f.at.distanceToSquared(at) < 2.2 && f.age < 1 && f.stack.n + stack.n <= item(stack.id).stack);
    if (like) { like.stack.n += stack.n; return; }
    // The oldest piles join the nearest of their kind before anything new is refused a place.
    if (this.finds.length >= MOST) { const old = this.finds.reduce((a, b) => (b.age > a.age ? b : a)), heir = this.finds.find((f) => f !== old && f.stack.id === old.stack.id && f.stack.n + old.stack.n <= item(old.stack.id).stack); if (heir) { heir.stack.n += old.stack.n; this.drop(old); } }
    const model = lootModel(item(stack.id)), a = Math.random() * 6.283;
    if (item(stack.id).tool) model.rotation.set(0, a, Math.PI / 2); else model.rotation.y = a;
    this.add(model);
    this.finds.push({ stack: { ...stack }, at: at.clone(), v: new Vector3(Math.cos(a) * push * (0.4 + Math.random() * 0.6), 2.4 + Math.random() * 1.6, Math.sin(a) * push * (0.4 + Math.random() * 0.6)), age: 0, model, spin: (Math.random() - 0.5) * 8, rest: false, pulled: false, wait: 0 });
  }

  /** The nearest thing in reach. */
  nearest(to: Vector3, reach: number): Find | null {
    let best: Find | null = null, d = reach;
    for (const f of this.finds) { const far = f.at.distanceTo(to); if (far < d && f.age > 0.3) { d = far; best = f; } }
    return best;
  }
  take(find: Find, bag: Bag): boolean {
    const before = find.stack.n, left = bag.put(find.stack);
    if (left < before) this.onTake({ ...find.stack, n: before - left }, find.at);
    find.stack.n = left;
    if (left) { find.pulled = false; find.wait = 3; if (left === before) this.onFull(); return false; }
    this.drop(find);
    return true;
  }

  update(dt: number, player: Vector3, bag: Bag, auto: boolean): void {
    for (const f of [...this.finds]) {
      f.age += dt; f.wait -= dt;
      if (f.age > LAST) { this.drop(f); continue; }
      const chest = player.y + 0.9, dx = player.x - f.at.x, dy = chest - f.at.y, dz = player.z - f.at.z, far = Math.hypot(dx, dy, dz);
      if (auto && f.age > 0.7 && f.wait <= 0 && far < 2.6 && bag.fits({ ...f.stack, n: 1 })) f.pulled = true;
      if (f.pulled) {
        const k = Math.min(1, (dt * 9) / Math.max(0.1, far));
        f.at.x += dx * k; f.at.y += dy * k; f.at.z += dz * k;
        if (far < 0.45) { this.take(f, bag); continue; }
      } else if (!f.rest) {
        f.v.y -= 16 * dt;
        f.at.addScaledVector(f.v, dt);
        const floor = Math.max(this.world.surface(f.at.x, f.at.z, f.at.y + 0.5), 0.02);
        if (f.at.y <= floor) { f.at.y = floor; if (Math.abs(f.v.y) < 1.2) f.rest = true; f.v.set(f.v.x * 0.5, -f.v.y * 0.32, f.v.z * 0.5); f.spin *= 0.4; }
        f.model.rotation.y += f.spin * dt;
      }
      f.model.position.copy(f.at);
      f.model.visible = f.at.distanceToSquared(player) < 3600;
      f.model.scale.setScalar(Math.min(1, f.age * 6) * 1.25);
    }
  }
  save(): { stack: Stack; at: number[] }[] { return this.finds.map((f) => ({ stack: f.stack, at: f.at.toArray().map((v) => +v.toFixed(2)) })); }
  load(saved: readonly { stack: Stack; at: number[] }[]): void { for (const { stack, at } of saved) { this.spill(stack, new Vector3(...at), 0); this.finds.at(-1)!.age = 1; } }
  private drop(f: Find): void { f.model.removeFromParent(); const i = this.finds.indexOf(f); if (i >= 0) this.finds.splice(i, 1); }
}
