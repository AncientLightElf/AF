import { AnimationMixer, Box3, Group, MathUtils, Vector3, type AnimationAction, type Mesh, type MeshStandardMaterial, type SkinnedMesh } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { loadModel } from '../core/assets.ts';
import type { Trunk } from '../physics/collision.ts';
import { gait } from '../player/gait.ts';
import { member } from '../shared/cast.ts';
import { GATE, SUMMIT, TORTOISE, built, paddy } from '../shared/layout.ts';
import type { World } from './world.ts';

interface Role {
  id: string; x: number; z: number;
  /** Fixed height instead of the ground, for floors. */ y?: number;
  yaw?: number; scale?: number;
  /** Radius of the stroll; 0 stays put. */ roam?: number;
  /** Lifts the colours of a model that is dark at this size. */ light?: number;
  /** Clip while standing, and gestures now and then. */ stand?: string; acts?: readonly string[];
  says?: readonly string[];
  /** Circles in the air instead: radius, height and metres a second. */ flight?: readonly [r: number, y: number, speed: number];
}
const ROLES: readonly Role[] = [
  { id: 'qinglan-traveler', x: 9, z: 44, yaw: 0.4, roam: 3, acts: ['wave', 'salute'], says: ['Selamat datang di Lembah Giok.', 'Buka peta untuk pergi ke tempat lain.', 'Di barat ada kura-kura raksasa. Jangan kaget, dia ramah.'] },
  { id: 'bamboo-bandit', x: 60, z: 62, roam: 9, acts: ['block', 'slash'], says: ['Aku cuma lewat. Sungguh.', 'Jalan ke kampung tinggal lurus ke timur.'] },
  { id: 'wandering-merchant', x: 122.4, z: 97.4, yaw: 3.6, acts: ['wave', 'gather'], says: ['Gerobakku penuh jerami, isinya di bawah.', 'Kuda roh ini tidak dijual.', 'Teh hangat, tuan? Nanti, airnya belum mendidih.'] },
  { id: 'twin-raider', x: 109, z: 71, roam: 6, acts: ['slash', 'block'], says: ['Padinya sebentar lagi menguning.', 'Saudaraku entah di mana lagi.'] },
  { id: 'mirror-scribe', x: 173, z: 103.5, roam: 4, acts: ['draw', 'gather'], says: ['Aku mencatat ukiran di gerbang itu.', 'Setiap batu di sini lebih tua dari kampungnya.'] },
  { id: 'array-binder', x: 194, z: 95.5, yaw: -1.6, acts: ['gather', 'salute'], says: ['Portalnya stabil. Masuklah kalau mau bepergian.', 'Jangan sentuh tepinya.'] },
  { id: 'tomb-raider', x: 187, z: 108, roam: 4, acts: ['dig'], says: ['Aku tidak menggali apa pun.', 'Kamu tidak melihatku di sini.'] },
  { id: 'talisman-trapper', x: -158, z: 32, roam: 5, acts: ['gather', 'wave'], says: ['Pelan-pelan, bangaunya sedang minum.', 'Pilar-pilar itu tempat pinus tertua tumbuh.'] },
  { id: 'wood-fiend', x: -172, z: 92, roam: 8, acts: ['chop'], says: ['Krrk… krrk…'] },
  { id: 'stele-ascetic', x: SUMMIT.x - 4.4, z: SUMMIT.z - 2, yaw: -1.7, stand: 'meditate', says: ['Dengarkan anginnya dulu.', 'Dua tiang itu miring sejak guruku masih muda.'] },
  { id: 'mine-reaver', x: -80, z: 100, roam: 8, acts: ['mine'], says: ['Bukit ini penuh urat besi.', 'Hati-hati, kakimu di atas batu lepas.'] },
  { id: 'root-fiend', x: 18, z: 104, roam: 8, acts: ['gather'], says: ['Bambu… tumbuh… lagi.'] },

  { id: 'spirit-horse', x: 126.9, z: 101.2, yaw: 1.35 },
  { id: 'sacred-stag', x: 158, z: -90, roam: 14 },
  { id: 'frost-wolf-king', x: -50, z: -262, roam: 14 },
  { id: 'celestial-winged-lion', x: SUMMIT.x - 11, z: SUMMIT.z + 1.5, yaw: -1.5 },
  { id: 'auspicious-sky-beast', x: 38, z: 78, roam: 14 },
  { id: 'void-roc', x: SUMMIT.x, z: SUMMIT.z, flight: [48, 34, 13], scale: 1.4 },

  { id: 'oath-guardian', x: GATE.x - 13, z: GATE.z + 8, yaw: -1.57, acts: ['salute'], says: ['Gerbang ini kujaga sejak dinasti pertama.'] },
  { id: 'celestial-arbiter', x: SUMMIT.x + 1, z: SUMMIT.z + 12, yaw: -2, acts: ['salute'], says: ['Timbanganmu seimbang. Lewatlah.'] },
  { id: 'thunder-saint', x: SUMMIT.x + 12, z: SUMMIT.z - 11, yaw: -1.4 },
  { id: 'mountain-ape', x: 128, z: -78, roam: 10, acts: ['strike'] },
  { id: 'lava-golem', x: -96, z: -118, roam: 10, acts: ['strike'] },
  { id: 'kiln-titan', x: -78, z: -132, roam: 9, acts: ['strike'] },
  { id: 'furnace-warden', x: -108, z: -138, roam: 8, acts: ['block'] },
  { id: 'crimson-construct', x: 72, z: -182, roam: 8, acts: ['block'] },
  { id: 'tomb-king', x: 54, z: -196, roam: 6, acts: ['salute'], says: ['Makamku ada di bawahmu.'] },
  { id: 'briar-matriarch', x: -6, z: 116, roam: 8, acts: ['gather'] },

  { id: 'stele-tortoise', x: TORTOISE.x, z: TORTOISE.z, yaw: TORTOISE.yaw, scale: 6.4, light: 2.1 },
  { id: 'spirit-crane', x: -190, z: 62, flight: [27, 11, 6.5] },
  { id: 'crane', x: 0, z: 12, flight: [32, 13, 7] },
  { id: 'crane', x: 150, z: 78, flight: [38, 26, 7] },
  { id: 'jade-monitor', x: -168, z: 40, roam: 6 },
  { id: 'frost-pup', x: -60, z: -270, roam: 8 },
  { id: 'flame-lizard', x: -88, z: -112, roam: 8 },
  { id: 'talisman-golem', x: 66, z: -200, roam: 7, acts: ['salute'] },
  { id: 'stone-golem', x: -98, z: 116, roam: 8, acts: ['strike'] },
  { id: 'flame-dragon', x: -92, z: -128, flight: [44, 46, 12], scale: 2 },
  { id: 'storm-dragon', x: 262, z: -112, flight: [62, 76, 14], scale: 2.2 },
];

/** Someone with a model on stage. */
class Actor extends Group {
  readonly tall: number;
  readonly wide: number;
  readonly heading = { now: 0, to: 0 };
  private mixer: AnimationMixer;
  private clips: Map<string, AnimationAction>;
  private playing?: AnimationAction;
  private pace: number;
  private goal: Vector3 | null = null;
  private wait = 1 + Math.random() * 4;
  private phase = Math.random() * 6.28;
  private skipped = 0;
  private trunk?: Trunk;
  private line = -1;

  constructor(readonly role: Role, file: GLTF, private world: World) {
    super();
    const body = clone(file.scene), { scale = 1, yaw = Math.random() * 6.28 } = role;
    body.traverse((o) => { if (!(o as Mesh).isMesh) return; o.castShadow = !role.flight; o.receiveShadow = true; o.frustumCulled = false; if (role.light) { const own = ((o as Mesh).material as MeshStandardMaterial).clone(); own.color.multiplyScalar(role.light); (o as Mesh).material = own; } });
    const box = new Box3().setFromObject(body, true);
    this.tall = box.max.y * scale;
    this.wide = Math.min(1.1, box.max.x, -box.min.z + 0.2) * scale;
    this.mixer = new AnimationMixer(body);
    this.clips = new Map(file.animations.map((clip) => [clip.name, this.mixer.clipAction(clip)]));
    const walk = file.animations.find((c) => c.name === 'walk');
    this.pace = walk && role.roam ? Math.max(0.5, gait(body, walk)) * scale : 0;
    this.add(body);
    this.scale.setScalar(scale);
    this.heading.now = this.heading.to = yaw;
    this.position.set(role.x, role.y ?? world.ground.height(role.x, role.z), role.z);
    this.play(role.flight ? 'fly' : role.stand ?? 'idle', 0);
    if (!role.flight) this.block();
  }
  get title(): string { return member(this.role.id).name; }

  private play(name: string, blend = 0.35): void {
    const next = this.clips.get(name) ?? this.clips.get('idle')!;
    if (next === this.playing) return;
    next.reset().play();
    if (blend && this.playing) this.playing.crossFadeTo(next, blend, false);
    else this.playing?.stop();
    this.playing = next;
  }
  /** Keeps others from walking through; the giant has a few. */
  private block(): void {
    const { x, y, z } = this.position, { scale = 1 } = this.role;
    if (scale > 3) { for (const [along, side, r, h] of [[-0.9, 0, 0.72, 1.75], [0, 0, 0.8, 1.9], [0.62, 0, 0.5, 1.2]]) this.world.collision.addTrunk({ x: x + (Math.sin(this.heading.now) * along + Math.cos(this.heading.now) * side) * scale, z: z + (Math.cos(this.heading.now) * along - Math.sin(this.heading.now) * side) * scale, y, radius: r * scale, height: h * scale, top: true }); return; }
    if (this.trunk) this.world.collision.removeTrunk(this.trunk);
    this.trunk = this.world.collision.addTrunk({ x, y, z, radius: Math.max(0.3, this.wide * 0.75), height: this.tall });
  }
  leave(): void { if (this.trunk) this.world.collision.removeTrunk(this.trunk); this.removeFromParent(); this.mixer.stopAllAction(); this.traverse((o) => (o as SkinnedMesh).skeleton?.dispose()); }
  nextLine(): string { const { says = [] } = this.role; this.line = (this.line + 1) % says.length; return says[this.line]; }

  private wander(): Vector3 | null {
    const { x, z, roam = 0 } = this.role, { ground } = this.world;
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * roam, to = new Vector3(x + Math.cos(a) * r, 0, z + Math.sin(a) * r);
      // The whole way has to be walkable, not just its end.
      if ([0.25, 0.5, 0.75, 1].every((t) => { const px = MathUtils.lerp(this.position.x, to.x, t), pz = MathUtils.lerp(this.position.z, to.z, t); return ground.shore(px, pz) > 1.5 && !built(px, pz) && !paddy(px, pz) && ground.normal(px, pz).y > 0.8; })) return to;
    }
    return null;
  }

  update(dt: number, player: Vector3, distance: number): void {
    const { role, position: p, heading } = this;
    this.phase += dt;
    if (role.flight) {
      const [r, y, speed] = role.flight, a = (this.phase * speed) / r;
      p.set(role.x + Math.cos(a) * r, y + Math.sin(a * 2.3) * y * 0.08 + Math.max(0, this.world.ground.height(role.x, role.z)), role.z + Math.sin(a) * r);
      this.rotation.set(0, -a, Math.min(0.45, (speed * speed) / r / 9), 'YXZ');
    } else {
      const near = distance < this.wide + 3.4 && !!role.says;
      if (near) { this.goal = null; this.wait = Math.max(this.wait, 2); if (role.stand !== 'meditate') heading.to = Math.atan2(player.x - p.x, player.z - p.z); }
      if (this.goal) {
        const dx = this.goal.x - p.x, dz = this.goal.z - p.z, left = Math.hypot(dx, dz);
        heading.to = Math.atan2(dx, dz);
        if (left < 0.3 || distance < this.wide + 0.9) { this.goal = null; this.wait = 3 + Math.random() * 6; this.play('idle'); }
        else { const step = Math.min(left, this.pace * dt); p.x += (dx / left) * step; p.z += (dz / left) * step; p.y = this.world.ground.height(p.x, p.z); this.block(); }
      } else if ((this.wait -= dt) < 0) {
        const gesture = role.acts && Math.random() < 0.45 ? role.acts[Math.floor(Math.random() * role.acts.length)] : null;
        if (gesture && this.playing === (this.clips.get(role.stand ?? 'idle') ?? this.playing)) { this.play(gesture); this.wait = Math.max(1.2, (this.clips.get(gesture)?.getClip().duration ?? 1) * 0.95); }
        else if (role.roam && !near && (this.goal = this.wander())) this.play('walk');
        else { this.play(role.stand ?? 'idle'); this.wait = 3 + Math.random() * 5; }
      }
      heading.now += (MathUtils.euclideanModulo(heading.to - heading.now + Math.PI, Math.PI * 2) - Math.PI) * (1 - Math.exp(-dt * 4));
      this.rotation.y = heading.now;
    }
    // Far away every third frame is plenty.
    this.skipped += dt;
    if (distance > 40 && this.phase % 0.1 > dt * 1.01) return;
    this.mixer.update(this.skipped);
    this.skipped = 0;
  }
}

/** Villagers, guardians and animals. Each appears when the traveller comes near and leaves when they are far. */
export class Folk {
  /** Somebody within earshot, for the speech bubble. */
  speaker: { name: string; text: string; at: Vector3 } | null = null;
  readonly actors = new Map<Role, Actor>();
  private loading = false;
  private look = 0;
  private talking: Actor | null = null;
  private failed = new Set<string>();
  private head = new Vector3();
  private limit: number;

  constructor(private world: World) { const d = world.quality.treeDensity; this.limit = d < 0.6 ? 7 : d < 1 ? 10 : 14; }

  private reach(role: Role): number { const big = Math.max(role.scale ?? 1, 1); return role.flight ? 190 : 72 + 30 * (big - 1); }

  update(dt: number, player: Vector3): void {
    if ((this.look -= dt) < 0) {
      this.look = 0.4;
      const near = ROLES.map((role) => ({ role, d: Math.hypot(role.x - player.x, role.z - player.z) - (role.flight?.[0] ?? 0) })).filter(({ role, d }) => d < this.reach(role)).sort((a, b) => a.d / this.reach(a.role) - b.d / this.reach(b.role)).slice(0, this.limit);
      for (const [role, actor] of this.actors) if (!near.some((n) => n.role === role) && Math.hypot(actor.position.x - player.x, actor.position.z - player.z) > 34) { actor.leave(); this.actors.delete(role); }
      const next = near.find(({ role }) => !this.actors.has(role) && !this.failed.has(role.id));
      if (next && !this.loading) void this.enter(next.role);
    }
    let close: Actor | null = null, best = 1e9;
    for (const actor of this.actors.values()) {
      const d = Math.hypot(actor.position.x - player.x, actor.position.z - player.z);
      actor.update(dt, player, d);
      if (actor.role.says && d - actor.wide < 3.4 && d < best && Math.abs(actor.position.y - player.y) < 4) { best = d; close = actor; }
    }
    if (close !== this.talking) { this.talking = close; this.speaker = close && { name: close.title, text: close.nextLine(), at: this.head }; }
    if (close) this.head.copy(close.position).setY(close.position.y + Math.min(close.tall, close.role.stand === 'meditate' ? 1.4 : 9) + 0.15);
  }

  private async enter(role: Role): Promise<void> {
    this.loading = true;
    try {
      const file = await loadModel(`cast/${role.id}`);
      if (this.actors.has(role)) return;
      const actor = new Actor(role, file, this.world);
      this.actors.set(role, actor);
      this.world.valley.add(actor);
    } catch (error) { console.error(error); this.failed.add(role.id); }
    finally { this.loading = false; }
  }
}
