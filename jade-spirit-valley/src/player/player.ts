import { Group, MathUtils, Vector3, type Object3D } from 'three';
import type { InputSource } from '../core/input.ts';
import type { CollisionWorld } from '../physics/collision.ts';
import { SPAWN, SPAWN_YAW } from '../shared/layout.ts';
import { HEROES, type Hero } from '../shared/roster.ts';
import type { Body } from './body.ts';
import { Expression } from './expression.ts';
import { Spell } from './spell.ts';
import { Trail } from './trail.ts';

const RADIUS = 0.3, HEIGHT = 1.75, GRAVITY = 20, JUMP = 7, STEP = 1 / 120;
export const SPEED = { walk: 1.8, jog: 3.5, sprint: 6.5, swim: 2.5, sword: 16 };
const MAX_SLOPE_Y = 0.62, STEP_UP = 0.32, WADE_DEPTH = 0.95, SWIM_DEPTH = 1.22, FLOAT = 1.34, BOUNDS = 340, CEILING = 150;
/** Ground speed at which each clip's feet stay planted. */
const CLIP_SPEED = { walk: 1.52, run: 4.9 };
/** Share of the cast clip after which the bolt leaves the hand. */
const RELEASE = 0.55;

/** How a held thing is swung: clips in turn, and the shares of a clip when it bites and when the next blow may start. */
export interface Stance { clips: string[]; cut: [from: number, to: number]; next: number; lunge: number; speed: number; trail: boolean }
/** Something to ride. `seat` is where the rider's hips go, above the feet of the animal. */
export interface Mount { speed: number; flies: boolean; swims: boolean; seat: number; clear: number }
type Mode = 'ground' | 'swim' | 'fly' | 'ride';

export class Player extends Group {
  body: Body | null = null;
  readonly velocity = new Vector3();
  grounded = false;
  mode: Mode = 'ground';
  mount: Mount | null = null;
  readonly spell: Spell;
  /** World-space effects; add this next to the player. */
  readonly effects = new Group();
  readonly expression = new Expression();
  readonly trail = new Trail();
  /** Set by the game: what the hand holds, how it is used and what the body can take. */
  stance: Stance = { clips: ['interact'], cut: [0.3, 0.6], next: 0.8, lunge: 0, speed: 1, trail: false };
  held: { model: Object3D; tip: number } | null = null;
  limits = { sprint: true, attack: true, pace: 1, jump: 1 };
  /** Holds the feet, for building or fishing. */
  rooted = false;
  /** Called when a blow lands, a bolt leaves the hand, and the feet touch ground again. */
  onStrike: (stage: number) => void = () => undefined;
  /** Called as a blow or a cast begins. */
  onSwing: (stage: number) => void = () => undefined;
  onCast: (from: Vector3, direction: Vector3) => boolean = () => true;
  onLand: (speed: number) => void = () => undefined;
  onStep: () => void = () => undefined;
  /** Turns the character to the camera while the main screen is open. */
  posing = false;
  /** Extra turn on the main screen, set by dragging. */
  spin = 0;

  private act: string | null = null;
  private actTime = 0;
  private actLength = 0;
  /** Blow of the combo being struck, or -1. */
  private stage = -1;
  private queued = false;
  private struck = false;
  private shown = 0;
  private smileTime = 0;
  private aim = new Vector3();
  heading = SPAWN_YAW + Math.PI;
  /** Direction the body turns towards. */
  face = SPAWN_YAW + Math.PI;
  private accumulator = 0;
  private airTime = 0;
  private jumpBuffer = 0;
  private jumped = false;
  private stride = 0;
  private lean = 0;
  private wish = new Vector3();
  private before = new Vector3();
  private normal = new Vector3();
  private probe = new Vector3();
  private tip = new Vector3();

  constructor(private world: CollisionWorld) {
    super();
    this.spell = new Spell(world);
    this.trail.color = this.spell.color;
    this.effects.add(this.spell, this.trail);
    this.respawn();
  }

  get hero(): Hero { return this.body?.hero ?? HEROES[0]; }
  get busy(): boolean { return this.stage >= 0 || this.act === this.hero.cast; }
  get sitting(): boolean { return this.act === 'meditate'; }

  setBody(body: Body): void {
    if (this.body) this.remove(this.body);
    this.body = body;
    this.add(body);
    this.act = null;
    this.stage = -1;
    body.springs.reset();
    this.expression.bind(body);
    this.spell.color.set(body.hero.spirit);
  }

  respawn(at: readonly [number, number, number] = SPAWN): void {
    this.position.set(at[0], Math.max(at[1], this.world.ground.height(at[0], at[2])), at[2]);
    this.velocity.set(0, 0, 0);
    this.grounded = true;
    this.mode = 'ground';
    this.mount = null;
    this.body?.springs.reset();
  }

  update(dt: number, input: InputSource, yaw: number): void {
    if (!this.body) return;
    const { x, y } = input.move, moving = !this.rooted && Math.hypot(x, y) > 0.01, sprint = input.sprint && this.limits.sprint && !this.rooted;
    const pace = this.mode === 'swim' ? SPEED.swim * (sprint ? 1.5 : 1) : this.mode === 'ride' || this.mode === 'fly'
      ? (this.mount?.speed ?? SPEED.sword) * (sprint ? 1.4 : 1)
      : (sprint ? SPEED.sprint : input.walk ? SPEED.walk : SPEED.jog) * (this.hero.pace ?? 1) * this.limits.pace;
    this.wish.set(-Math.sin(yaw) * y + Math.cos(yaw) * x, 0, -Math.cos(yaw) * y - Math.sin(yaw) * x).multiplyScalar(moving ? pace : 0);
    const idle = this.body.has('rest') ? 'rest' : null;
    if (this.posing && !this.act && idle) this.perform(idle);
    else if (!this.posing && this.act === 'rest') this.perform(null);
    if (!this.posing) this.command(input, moving);
    if (this.act === this.hero.cast && this.stage < 0) this.face = yaw + Math.PI;
    else if (this.stage >= 0) {
      const { cut, lunge } = this.stance, share = this.actTime / this.actLength, push = share > cut[0] - 0.1 && share < cut[1] && this.mode === 'ground' ? lunge : 0;
      this.wish.set(Math.sin(this.heading), 0, Math.cos(this.heading)).multiplyScalar(push);
    } else if (moving) this.face = Math.atan2(this.wish.x, this.wish.z);

    if (this.posing) this.heading = yaw + 0.05 + this.spin;
    else {
      const rise = this.mode === 'fly' ? (input.holds('jump') ? 1 : 0) - (input.holds('descend') ? 1 : 0) : 0;
      this.accumulator = Math.min(this.accumulator + dt, 0.1);
      for (; this.accumulator >= STEP; this.accumulator -= STEP) if (this.mode === 'fly') this.glide(STEP, rise); else this.step(STEP);
      if (this.position.y < -30) this.respawn();
      if (moving || this.act) {
        const delta = MathUtils.euclideanModulo(this.face - this.heading + Math.PI, Math.PI * 2) - Math.PI;
        this.heading += delta * (1 - Math.exp(-dt * (this.mode === 'ground' ? 11 : 5)));
        this.lean += (MathUtils.clamp(-delta * 0.5, -0.4, 0.4) * (this.mode === 'fly' ? 1 : 0) - this.lean) * (1 - Math.exp(-dt * 4));
      } else this.lean *= Math.exp(-dt * 4);
    }
    this.rotation.y = this.heading;
    this.animate(dt);
    this.channel(dt, yaw);
    this.expression.update(dt);
  }

  /** Answers a touch with one of two moves in turn. Returns which, or null while busy. */
  greet(): 0 | 1 | null {
    if (!this.body || (this.act && !['rest', 'meditate'].includes(this.act))) return null;
    this.face = this.heading;
    this.shown = 1 - this.shown;
    this.perform(this.hero.greet[this.shown]);
    return this.shown as 0 | 1;
  }

  /** Plays a one-off act chosen by the game, such as picking something up. */
  play(clip: string, speed = 1, loop = false): void { if (!this.busy && this.body) this.perform(this.body.first(clip), speed, loop); }
  stop(): void { if (this.body) this.perform(null); }
  faceTo(x: number, z: number): void { this.face = Math.atan2(x - this.position.x, z - this.position.z); }

  private command(input: InputSource, moving: boolean): void {
    const body = this.body!, still = this.act === 'dance' || this.act === 'lounge' || this.act === 'meditate', free = this.stage < 0 && this.act !== this.hero.cast;
    if (still && moving) this.perform(null);
    if (input.consume('jump') && this.mode !== 'fly' && !this.rooted) { this.jumpBuffer = 0.14; if (still) this.perform(null); }
    if (this.limits.attack && this.mode !== 'swim' && !this.mount) {
      if (input.consume('slash')) { if (free) this.strike(0, moving); else if (this.stage >= 0 && this.actTime > this.actLength * 0.2) this.queued = true; }
      else if (free && input.holds('slash')) this.strike(0, moving);
      if (input.consume('cast') && free) { this.perform(this.hero.cast); this.onSwing(-1); }
    }
    const emote = (act: string) => { if (!this.grounded || !free || this.mode !== 'ground') return; if (this.act === act) this.perform(null); else { this.face = this.heading; this.perform(act); } };
    if (input.consume('dance')) emote(body.has('dance') ? 'dance' : this.hero.greet[0]);
    if (input.consume('lounge')) emote(body.has('lounge') ? 'lounge' : 'meditate');
    if (input.consume('sit')) emote('meditate');
    if (input.consume('laugh')) emote(this.hero.greet[body.has('laugh') ? 0 : 1]);
    if (input.consume('smile')) this.smileTime = this.smileTime > 0 ? 0 : 6;
  }

  private strike(stage: number, moving = false): void {
    if (moving) this.face = Math.atan2(this.wish.x, this.wish.z);
    else if (!this.act) this.face = this.heading;
    this.perform(this.stance.clips[stage % this.stance.clips.length], this.stance.speed);
    this.stage = stage;
    this.onSwing(stage);
  }

  private perform(act: string | null, speed = 1, loop = false): void {
    this.act = act;
    this.actTime = 0;
    this.stage = -1;
    this.queued = this.struck = false;
    this.actLength = this.body!.perform(act, speed, loop);
  }

  /** Runs the current act: combo timing, blade trail, spirit bolt and mood. */
  private channel(dt: number, yaw: number): void {
    const body = this.body!, before = this.actTime / this.actLength, share = (this.actTime += dt) / this.actLength, { act, stage, stance } = this;
    this.smileTime = Math.max(0, this.smileTime - dt);
    if (act === this.hero.cast && stage < 0) {
      const palm = body.hand.getWorldPosition(this.probe).addScaledVector(this.aim.set(-Math.sin(yaw), 0, -Math.cos(yaw)), 0.12);
      if (share < RELEASE) this.spell.gather(palm);
      if (before < RELEASE && share >= RELEASE && this.onCast(palm, this.aim)) this.spell.release(palm, this.aim);
    }
    if (stage >= 0 && !this.struck && share >= (stance.cut[0] + stance.cut[1]) / 2) { this.struck = true; this.onStrike(stage); }
    const cutting = stage >= 0 && stance.trail && this.held && share > stance.cut[0] && share < stance.cut[1];
    this.trail.update(dt, cutting ? [this.held!.model.localToWorld(this.probe.set(0, this.held!.tip * 0.35, 0)), this.held!.model.localToWorld(this.tip.set(0, this.held!.tip, 0))] : undefined);
    this.expression.mood = act === 'laugh' || act === 'shy' ? act : act === 'dance' || act === 'lounge' || this.smileTime > 0 ? 'smile' : 'calm';
    this.expression.warmth = this.posing ? 0.75 : 0.2;
    this.spell.update(dt);
    if (stage >= 0 && this.queued && share >= stance.next) this.strike(stage + 1);
    else if (act && this.actTime >= this.actLength - 0.12) this.perform(null);
  }

  /** Free flight: straight towards the wish, held between the ground and the ceiling. */
  private glide(dt: number, rise: number): void {
    const { velocity: v, position: p, world, wish } = this, k = 1 - Math.exp(-dt * 2.4), clear = this.mount?.clear ?? 0.7;
    v.x += (wish.x - v.x) * k; v.z += (wish.z - v.z) * k;
    v.y += (rise * 9 - v.y) * (1 - Math.exp(-dt * 3));
    p.addScaledVector(v, dt);
    p.x = MathUtils.clamp(p.x, -BOUNDS, BOUNDS); p.z = MathUtils.clamp(p.z, -BOUNDS, BOUNDS);
    world.resolveCapsule(p, RADIUS, HEIGHT, this.normal);
    const floor = Math.max(world.ground.height(p.x, p.z), 0) + clear;
    if (p.y < floor) { p.y += (floor - p.y) * (1 - Math.exp(-dt * 12)); v.y = Math.max(0, v.y); if (rise < 0 && p.y < floor + 0.05) this.touchdown = true; }
    if (p.y > CEILING) { p.y = CEILING; v.y = Math.min(0, v.y); }
    this.grounded = false;
  }
  /** Raised when a flight has come down to the ground; the game decides what follows. */
  touchdown = false;

  private step(dt: number): void {
    const { velocity: v, position: p, world, wish } = this, riding = this.mode === 'ride';
    this.jumpBuffer -= dt;
    this.airTime = this.grounded ? 0 : this.airTime + dt;
    const depth = -Math.min(0, p.y), under = -world.ground.height(p.x, p.z), swimming = !this.mount?.swims && under > SWIM_DEPTH && depth > SWIM_DEPTH - 0.25;
    if (!riding) this.mode = swimming ? 'swim' : 'ground';
    const drag = this.mode === 'swim' || this.mount?.swims ? 1 : 1 - 0.5 * Math.min(1, depth / WADE_DEPTH);
    const rate = 1 - Math.exp(-dt * (swimming ? 3 : riding ? 3.2 : this.grounded ? 11 : 2.2));
    v.x += (wish.x * drag - v.x) * rate;
    v.z += (wish.z * drag - v.z) * rate;
    if (swimming) {
      v.y += ((depth - (riding ? 0.7 : FLOAT)) * 4.5 - v.y) * (1 - Math.exp(-dt * 5));
      if (this.jumpBuffer > 0 && depth < 1.6) { v.y = 5.6; this.jumpBuffer = 0; }
    } else if (this.mount?.swims && under > 0.6) v.y += (depth * 6 - v.y) * (1 - Math.exp(-dt * 5));
    else v.y -= GRAVITY * dt;
    // A short grace period keeps jumps responsive at ledges.
    if (!swimming && this.jumpBuffer > 0 && !this.jumped && this.airTime < 0.1) {
      v.y = JUMP * this.limits.jump * (riding ? 1.2 : 1); this.jumpBuffer = 0; this.jumped = true; this.grounded = false; this.airTime = 1;
      this.body!.jump();
    }
    const wasGrounded = this.grounded;
    this.before.copy(p);
    p.addScaledVector(v, dt);
    p.x = MathUtils.clamp(p.x, -BOUNDS, BOUNDS);
    p.z = MathUtils.clamp(p.z, -BOUNDS, BOUNDS);

    // Steep ground stops horizontal movement, sliding along the contour.
    let ground = world.ground.height(p.x, p.z);
    const blocked = (gx: number, gz: number) => {
      const h = world.ground.height(gx, gz);
      return p.y <= h + 0.35 && h > world.ground.height(this.before.x, this.before.z) && world.ground.normal(gx, gz, this.normal).y < MAX_SLOPE_Y;
    };
    if (blocked(p.x, p.z)) {
      if (!blocked(p.x, this.before.z)) p.z = this.before.z;
      else if (!blocked(this.before.x, p.z)) p.x = this.before.x;
      else { p.x = this.before.x; p.z = this.before.z; }
      ground = world.ground.height(p.x, p.z);
    }

    this.grounded = false;
    const unresolved = p.y, falling = v.y;
    const supported = world.resolveCapsule(p, riding ? 0.55 : RADIUS, HEIGHT, this.normal);
    if (supported && v.y <= 0) { this.grounded = true; v.y = 0; }
    else if (p.y < unresolved - 1e-4 && v.y > 0) v.y = 0;
    const climbing = wasGrounded && !this.jumped && this.climbStep();
    ground = world.ground.height(p.x, p.z);
    // Snap down small drops so walking downhill stays grounded.
    if (p.y <= ground || (wasGrounded && !swimming && v.y <= 0 && !supported && !climbing && p.y - ground < (riding ? 0.4 : 0.18))) {
      p.y = ground;
      if (v.y <= 0) { v.y = 0; this.grounded = true; }
    }
    if (this.grounded) { if (!wasGrounded && falling < -4) this.onLand(-falling); this.jumped = false; }
    // Velocity follows what collision allowed, so walls do not store speed.
    const ax = (p.x - this.before.x) / dt, az = (p.z - this.before.z) / dt;
    if (Math.hypot(ax, az) < Math.hypot(v.x, v.z) * 0.98) { v.x = ax; v.z = az; }
    if (this.grounded && !riding && (this.stride += Math.hypot(v.x, v.z) * dt) > (Math.hypot(v.x, v.z) > 3 ? 1.5 : 0.78)) { this.stride = 0; this.onStep(); }
  }

  /** Rests the capsule on a stair tread just ahead, so low risers do not act as walls. */
  private climbStep(): boolean {
    const { velocity: v, position: p, wish, probe } = this, speed = Math.hypot(wish.x, wish.z);
    if (speed < 0.1 || v.y > 0) return false;
    const reach = (RADIUS + 0.08) / speed;
    const tread = this.world.floorBelow(probe.set(p.x + wish.x * reach, p.y + STEP_UP + 0.05, p.z + wish.z * reach), STEP_UP + 0.07, 0.7);
    if (tread === null || tread < p.y - 0.02) return false;
    p.y = Math.max(p.y, tread + 0.002);
    v.y = 0;
    this.grounded = true;
    return true;
  }

  private animate(dt: number): void {
    const body = this.body!, speed = this.posing ? 0 : Math.hypot(this.velocity.x, this.velocity.z), air = this.airTime > 0.12 && !this.posing;
    const run = MathUtils.smoothstep(speed, 2.2, 4), walk = MathUtils.smoothstep(speed, 0.15, 1.1) * (1 - run), rising = air && this.jumped && this.velocity.y > -2.5;
    const swim = MathUtils.smoothstep(speed, 0.3, 1.2), scale = this.hero.scale ?? 1;
    const goal = this.mount ? { ride: 1 } : this.mode === 'fly' ? { fly: 1 } : this.mode === 'swim' ? { swim, tread: 1 - swim } : air ? { jump: rising ? 1 : 0, fall: rising ? 0 : 1 } : { idle: 1 - walk - run, walk, run };
    const cadence = MathUtils.clamp(MathUtils.lerp(speed / CLIP_SPEED.walk, speed / CLIP_SPEED.run, run) / scale, 0.5, 1.7);
    // Swimmers lie at the surface, riders sit with their hips in the saddle, flyers bank.
    const lift = this.mount ? this.mount.seat - body.hips : this.mode === 'swim' ? 0.12 + 0.3 * swim : this.mode === 'fly' ? 0.16 : 0;
    body.position.y += (lift - body.position.y) * (this.mount ? 1 : 1 - Math.exp(-dt * 8));
    body.rotation.z = this.mode === 'fly' ? this.lean : 0;
    this.updateMatrix();
    body.animate(dt, goal, cadence, this.velocity, this.held && !this.posing ? 1 : 0);
  }
}
