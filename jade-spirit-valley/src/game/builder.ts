import { Group, MathUtils, Mesh, MeshBasicMaterial, PointLight, Quaternion, Vector3, type Object3D } from 'three';
import type { Block } from '../physics/collision.ts';
import { BRIDGE, PAVILION, SPAWN } from '../shared/layout.ts';
import type { World } from '../world/world.ts';
import { Bag, type Cost, type Stack } from './bag.ts';
import { coldFurnace, type Furnace } from './furnace.ts';
import { CELL, doorLeaf, piece, pieceModel, STOREY, type Piece } from './pieces.ts';

/** A house has its own grid: an origin on the ground and a heading. */
export interface House { x: number; y: number; z: number; yaw: number }
export interface Placed {
  id: string; x: number; y: number; z: number; yaw: number;
  /** Place in the grid of a house: number of the house, then the cell, edge or corner. */
  house?: number; spot?: string;
  store?: Bag; furnace?: Furnace; /** Epoch milliseconds until the fire dies. */ lit?: number; open?: boolean;
}
export interface SavedPiece extends Omit<Placed, 'store'> { store?: (Stack | null)[] }
interface Built { placed: Placed; def: Piece; model: Object3D; blocks: Block[]; leaf?: Object3D; light?: PointLight }
interface Plan { x: number; y: number; z: number; yaw: number; ok: boolean; why: string; house?: number; spot?: string; grid?: House }

const UP = new Vector3(0, 1, 0), FLOOR = 0.3, GRID_PIECES = ['base', 'cell', 'edge', 'post'];
const turn = (x: number, z: number, yaw: number): [number, number] => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];

/** Places, joins, opens and takes down everything people build. */
export class Builder extends Group {
  readonly built: Built[] = [];
  houses: House[] = [];
  /** What is being placed; null outside building. */
  plan: Plan | null = null;
  chosen: Piece | null = null;
  heading = 0;
  private ghost: Mesh | null = null;
  private green = new MeshBasicMaterial({ color: 0x59f0a0, transparent: true, opacity: 0.5, depthWrite: false });
  private red = new MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.5, depthWrite: false });
  private spots = new Map<string, Built>();
  private lamps: PointLight[] = [];

  constructor(private world: World) {
    super();
    // A few lamps move to the nearest fires; changing their number would recompile every material.
    for (let i = 0; i < 3; i++) { const lamp = new PointLight(0xff9a50, 0, 14, 1.8); this.lamps.push(lamp); this.add(lamp); }
  }

  choose(id: string | null): void {
    this.ghost?.removeFromParent();
    this.ghost = null;
    this.plan = null;
    this.chosen = id ? piece(id) : null;
    if (!id) return;
    this.ghost = new Mesh((pieceModel(id) as Mesh).geometry, this.green);
    this.ghost.renderOrder = 5;
    this.add(this.ghost);
  }
  rotate(): void { this.heading = (this.heading + (this.chosen && GRID_PIECES.includes(this.chosen.fit) && this.chosen.fit !== 'base' ? Math.PI / 2 : Math.PI / 12)) % (Math.PI * 2); }

  /** Follows the view: a spot some steps ahead, pulled into the grid of the house next to it. */
  aim(from: Vector3, yaw: number, pitch: number): Plan | null {
    const def = this.chosen;
    if (!def) return null;
    const far = MathUtils.clamp(4 + pitch * 5, 1.8, 7), x = from.x - Math.sin(yaw) * far, z = from.z - Math.cos(yaw) * far;
    const plan = GRID_PIECES.includes(def.fit) ? this.inHouse(def, x, z, yaw) : this.freely(def, x, z, from.y, yaw);
    this.plan = plan;
    if (plan.ok) this.check(def, plan);
    this.ghost!.position.set(plan.x, plan.y + 0.004, plan.z);
    this.ghost!.rotation.y = plan.yaw;
    this.ghost!.material = plan.ok ? this.green : this.red;
    return plan;
  }

  private freely(def: Piece, x: number, z: number, y: number, yaw: number): Plan {
    let at: [number, number, number] = [x, z, yaw + this.heading];
    // Fences and ramparts continue the nearest one of their kind.
    if (def.id === 'fence' || def.id === 'rampart') {
      let best = 1.1;
      for (const { placed: p } of this.built) if (p.id === def.id && Math.hypot(p.x - x, p.z - z) < 4) for (const side of [-1, 1]) for (const [ex, ez, bend] of [[2, 0, 0], [1, 1, Math.PI / 2], [1, -1, Math.PI / 2]]) {
        const [dx, dz] = turn(ex * side, ez, p.yaw), d = Math.hypot(p.x + dx - x, p.z + dz - z);
        if (d < best) { best = d; at = [p.x + dx, p.z + dz, p.yaw + bend]; }
      }
    }
    const top = this.world.collision.surface(at[0], at[1], y + 1.6);
    return { x: at[0], y: top, z: at[1], yaw: at[2], ok: true, why: '' };
  }

  private inHouse(def: Piece, x: number, z: number, yaw: number): Plan {
    let near = Infinity, house = -1;
    for (const { placed: p } of this.built) if (p.house !== undefined) { const d = Math.hypot(p.x - x, p.z - z); if (d < near) { near = d; house = p.house; } }
    if (near > 4.6) house = -1;
    const lost = (why: string): Plan => ({ x, y: this.world.ground.height(x, z), z, yaw: yaw + this.heading, ok: false, why });
    if (house < 0) {
      if (def.fit !== 'base') return lost('Mulai dari fondasi');
      const heading = yaw + this.heading, corners = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([a, b]) => { const [dx, dz] = turn(a, b, heading); return this.world.ground.height(x + dx, z + dz); });
      const y = Math.max(...corners) - 0.05;
      return { x, y, z, yaw: heading, ok: y - Math.min(...corners) < 0.95, why: 'Tanahnya terlalu miring', grid: { x, y, z, yaw: heading }, spot: 'base:0,0:0' };
    }
    const grid = this.houses[house], [lx, lz] = turn(x - grid.x, z - grid.z, -grid.yaw), i = Math.round(lx / CELL), j = Math.round(lz / CELL);
    const taken = (spot: string) => this.spots.has(`${house}/${spot}`), at = (px: number, pz: number, level: number, spin: number, spot: string, ok: boolean, why: string): Plan => {
      const [dx, dz] = turn(px * CELL, pz * CELL, grid.yaw);
      return { x: grid.x + dx, y: grid.y + (def.fit === 'base' ? 0 : FLOOR + level * STOREY), z: grid.z + dz, yaw: grid.yaw + spin, ok, why, house, spot };
    };
    const quarter = Math.round(this.heading / (Math.PI / 2)) % 4, facing = (Math.round((yaw - grid.yaw) / (Math.PI / 2)) + quarter) * (Math.PI / 2);
    const floorAt = (a: number, b: number, k: number) => (k === 0 ? taken(`base:${a},${b}:0`) : taken(`cell:${a},${b}:${k}`));
    const LEVELS = [0, 1, 2, 3];
    if (def.fit === 'base') {
      const plan = at(i, j, 0, 0, `base:${i},${j}:0`, true, ''), low = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const [dx, dz] = turn(a, b, grid.yaw); return this.world.ground.height(plan.x + dx, plan.z + dz) - grid.y; });
      if (taken(plan.spot!)) return { ...plan, ok: false, why: 'Sudah ada fondasi' };
      return Math.max(...low) > 0.28 || Math.min(...low) < -1.05 ? { ...plan, ok: false, why: 'Tanahnya terlalu miring' } : plan;
    }
    if (def.fit === 'post') {
      const a = Math.floor(lx / CELL) + 0.5, b = Math.floor(lz / CELL) + 0.5;
      for (const k of LEVELS) if (!taken(`post:${a},${b}:${k}`) && (taken(`post:${a},${b}:${k - 1}`) || [-0.5, 0.5].some((u) => [-0.5, 0.5].some((v) => floorAt(a + u, b + v, k))))) return at(a, b, k, 0, `post:${a},${b}:${k}`, true, '');
      return at(a, b, 0, 0, '', false, 'Butuh lantai di bawahnya');
    }
    if (def.fit === 'edge') {
      const u = lx / CELL - i, v = lz / CELL - j, along = Math.abs(v) > Math.abs(u), a = along ? i : i + Math.sign(u || 1) / 2, b = along ? j + Math.sign(v || 1) / 2 : j;
      const flip = Math.abs(Math.sin(facing)) > 0.5 === along ? facing + Math.PI / 2 : facing, sides = along ? [[a, b - 0.5], [a, b + 0.5]] : [[a - 0.5, b], [a + 0.5, b]], ends = along ? [[a - 0.5, b], [a + 0.5, b]] : [[a, b - 0.5], [a, b + 0.5]];
      for (const k of LEVELS) if (!taken(`edge:${a},${b}:${k}`) && (taken(`edge:${a},${b}:${k - 1}`) || sides.some(([p, q]) => floorAt(p, q, k)) || ends.some(([p, q]) => taken(`post:${p},${q}:${k}`)))) return at(a, b, k, flip, `edge:${a},${b}:${k}`, true, '');
      return at(a, b, 0, flip, '', false, 'Butuh lantai di sebelahnya');
    }
    if (def.id === 'stairs') {
      for (const k of LEVELS) if (floorAt(i, j, k) && !taken(`inner:${i},${j}:${k}`)) return at(i, j, k, facing, `inner:${i},${j}:${k}`, true, '');
      return at(i, j, 0, facing, '', false, 'Butuh lantai di bawahnya');
    }
    const held = (k: number) => [[i - 0.5, j], [i + 0.5, j], [i, j - 0.5], [i, j + 0.5]].some(([a, b]) => taken(`edge:${a},${b}:${k - 1}`)) || [-0.5, 0.5].some((a) => [-0.5, 0.5].some((b) => taken(`post:${i + a},${j + b}:${k - 1}`)))
      || [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]].some(([a, b]) => taken(`cell:${a},${b}:${k}`));
    for (const k of LEVELS.slice(1).concat(4)) if (!taken(`cell:${i},${j}:${k}`) && held(k)) return at(i, j, k, facing, `cell:${i},${j}:${k}`, true, '');
    return at(i, j, 1, facing, '', false, 'Butuh dinding atau tiang');
  }

  private check(def: Piece, plan: Plan): void {
    const { ground, collision } = this.world, no = (why: string) => { plan.ok = false; plan.why = why; };
    const far = (at: readonly [number, number, number], r: number) => Math.hypot(plan.x - at[0], plan.z - at[2]) > r;
    if (!far(PAVILION.position, 11) || !far(BRIDGE.position, 16)) return no('Terlalu dekat dengan bangunan lembah');
    if (!far(SPAWN, 2.2)) return no('Beri ruang di titik awal');
    if (ground.height(plan.x, plan.z) < 0.12 && plan.y < 0.4) return no('Tidak bisa di dalam air');
    if (def.fit === 'free' && plan.y - ground.height(plan.x, plan.z) < 0.05 && ground.normal(plan.x, plan.z).y < 0.82) return no('Tanahnya terlalu miring');
    for (const b of this.boxes(def, plan)) if (!collision.vacant(b.center.clone().setY(b.center.y + 0.03), b.half, plan.yaw, def.fit === 'free' ? 0.03 : 0.24)) return no('Terhalang');
  }
  private boxes(def: Piece, { x, y, z, yaw }: { x: number; y: number; z: number; yaw: number }): Block[] {
    const q = new Quaternion().setFromAxisAngle(UP, yaw);
    return def.solids.map((s) => { const [dx, dz] = turn(s.at[0], s.at[2], yaw); return { center: new Vector3(x + dx, y + s.at[1], z + dz), half: new Vector3(...s.half), turn: q.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), s.turn ?? 0)) }; });
  }

  /** Puts the planned piece down. The caller has already taken the price. */
  confirm(now = Date.now()): Built | null {
    const { chosen: def, plan } = this;
    if (!def || !plan?.ok) return null;
    let { house } = plan;
    if (plan.grid) house = this.houses.push(plan.grid) - 1;
    const placed: Placed = { id: def.id, x: plan.x, y: plan.y, z: plan.z, yaw: plan.yaw, house, spot: plan.spot };
    if (def.store) placed.store = new Bag(def.store);
    if (def.id === 'furnace') placed.furnace = coldFurnace(now);
    if (def.id === 'campfire') placed.lit = now + 240_000;
    return this.raise(placed);
  }
  raise(placed: Placed): Built {
    const def = piece(placed.id), model = pieceModel(placed.id), blocks = this.boxes(def, placed).map((b) => this.world.collision.addBlock(b));
    model.position.set(placed.x, placed.y, placed.z);
    model.rotation.y = placed.yaw;
    const entry: Built = { placed, def, model, blocks };
    if (def.id === 'door') { entry.leaf = doorLeaf(); entry.leaf.position.set(-0.535, 0.03, 0); model.add(entry.leaf); this.swing(entry, true); }
    model.updateMatrixWorld(true);
    model.traverse((o) => { if (o !== entry.leaf) o.matrixAutoUpdate = false; });
    this.add(model);
    this.built.push(entry);
    if (placed.spot) this.spots.set(`${placed.house}/${placed.spot}`, entry);
    return entry;
  }
  /** Takes it down and returns half of what it cost. */
  dismantle(entry: Built): Cost {
    entry.model.removeFromParent();
    for (const b of entry.blocks) this.world.collision.removeBlock(b);
    this.built.splice(this.built.indexOf(entry), 1);
    if (entry.placed.spot) this.spots.delete(`${entry.placed.house}/${entry.placed.spot}`);
    return Object.fromEntries(Object.entries(entry.def.cost).map(([id, n]) => [id, Math.floor(n / 2)] as const).filter(([, n]) => n > 0));
  }
  upgrade(entry: Built): Built | null {
    const { next } = entry.def;
    if (!next) return null;
    const { placed } = entry;
    this.dismantle(entry);
    return this.raise({ ...placed, id: next.id });
  }

  /** Doors block the way only while they are shut. */
  toggle(entry: Built): void { entry.placed.open = !entry.placed.open; this.swing(entry); }
  private swing(entry: Built, first = false): void {
    const { placed } = entry, shut = !placed.open;
    if (shut) { const [door] = this.boxes({ ...entry.def, solids: [{ at: [0, 1.05, 0], half: [0.6, 1.05, 0.06] }] }, placed); entry.blocks.push(this.world.collision.addBlock(door)); }
    else if (!first) this.world.collision.removeBlock(entry.blocks.pop()!);
  }

  /** The thing in front, for using it or taking it down. */
  inFront(from: Vector3, yaw: number, reach: number, wants: (b: Built) => boolean): Built | null {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let best: Built | null = null, score = Infinity;
    for (const b of this.built) {
      if (!wants(b)) continue;
      const dx = b.placed.x - from.x, dz = b.placed.z - from.z, dy = b.placed.y - from.y, d = Math.hypot(dx, dz);
      if (d > reach || Math.abs(dy) > 3.2) continue;
      const s = d - 1.6 * (d > 0.3 ? (dx * fx + dz * fz) / d : 1) + Math.abs(dy) * 0.6;
      if (s < score) { score = s; best = b; }
    }
    return best;
  }
  near(at: Vector3, reach: number, ids: readonly string[]): Built | null { return this.built.filter((b) => ids.includes(b.def.id) && Math.hypot(b.placed.x - at.x, b.placed.z - at.z) < reach && Math.abs(b.placed.y - at.y) < 3).sort((a, b) => Math.hypot(a.placed.x - at.x, a.placed.z - at.z) - Math.hypot(b.placed.x - at.x, b.placed.z - at.z))[0] ?? null; }
  /** Highest work bench within reach, 0 for none. */
  benchNear(at: Vector3, reach = 4.5): number { return Math.max(0, ...this.built.filter((b) => b.def.id.startsWith('bench') && Math.hypot(b.placed.x - at.x, b.placed.z - at.z) < reach).map((b) => Number(b.def.id.slice(5)))); }
  /** Highest work bench that stands anywhere. */
  get bestBench(): number { return Math.max(0, ...this.built.filter((b) => b.def.id.startsWith('bench')).map((b) => Number(b.def.id.slice(5)))); }

  update(dt: number, eye: Vector3, burning: (b: Built) => boolean, extra: { at: Vector3; color: number; power: number } | null): void {
    for (const b of this.built) {
      b.model.visible = Math.hypot(b.placed.x - eye.x, b.placed.z - eye.z) < 170;
      if (b.leaf) { const goal = b.placed.open ? -1.75 : 0; b.leaf.rotation.y += (goal - b.leaf.rotation.y) * (1 - Math.exp(-dt * 9)); }
    }
    const lights = this.built.flatMap((b) => (b.def.light ? [{ x: b.placed.x, y: b.placed.y + b.def.light.y, z: b.placed.z, color: b.def.light.color, power: b.def.light.power }] : (b.def.id === 'campfire' || b.def.id === 'furnace') && burning(b)
      ? [{ x: b.placed.x + (b.def.id === 'furnace' ? Math.sin(b.placed.yaw) * 0.9 : 0), y: b.placed.y + 0.6, z: b.placed.z + (b.def.id === 'furnace' ? Math.cos(b.placed.yaw) * 0.9 : 0), color: 0xff8a3a, power: 13 }] : []));
    if (extra) lights.unshift({ ...extra.at, x: extra.at.x, y: extra.at.y, z: extra.at.z, color: extra.color, power: extra.power });
    lights.sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z));
    this.lamps.forEach((lamp, i) => {
      const l = lights[i];
      if (!l || Math.hypot(l.x - eye.x, l.z - eye.z) > 45) { lamp.intensity = 0; return; }
      lamp.position.set(l.x, l.y, l.z);
      lamp.color.set(l.color);
      lamp.intensity = l.power * (0.86 + Math.sin(performance.now() * 0.011 + i * 2) * 0.08 + Math.sin(performance.now() * 0.027 + i) * 0.06);
    });
  }

  save(): { houses: House[]; pieces: SavedPiece[] } { return { houses: this.houses, pieces: this.built.map(({ placed }) => ({ ...placed, store: placed.store?.places })) }; }
  load({ houses, pieces }: { houses: House[]; pieces: SavedPiece[] }): void { this.houses = houses; for (const p of pieces) this.raise({ ...p, store: p.store ? new Bag(piece(p.id).store ?? p.store.length, p.store) : undefined }); }
}
export type { Built, Plan };
