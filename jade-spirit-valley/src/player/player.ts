import { AnimationMixer, Group, LoopOnce, LoopRepeat, MathUtils, Mesh, Vector3, type AnimationAction, type Material, type Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { InputSource } from '../core/input.ts';
import type { CollisionWorld } from '../physics/collision.ts';
import { Expression } from './expression.ts';
import { dressMaterial } from './skin.ts';
import { Spell } from './spell.ts';
import { Sword } from './sword.ts';
import { SPAWN, SPAWN_YAW } from '../shared/layout.ts';

const RADIUS = 0.3, HEIGHT = 1.75, WALK = 1.75, SPRINT = 6.2, GRAVITY = 20, JUMP = 7, STEP = 1 / 120;
const MAX_SLOPE_Y = 0.62, STEP_UP = 0.32, WADE_DEPTH = 0.95, BOUNDS = 340;
type Clip = 'idle' | 'walk' | 'run' | 'jump' | 'fall';
const ACTS = ['cast', 'slash1', 'slash2', 'slash3', 'dance', 'laugh', 'shy', 'rest', 'lounge'] as const;
type Act = (typeof ACTS)[number];
const LOOPING = new Set<Act>(['dance', 'rest', 'lounge']);
/** Ground speed at which each clip's feet stay planted. */
const CLIP_SPEED = { walk: 1.52, run: 4.9 };
/** Moment in the cast clip, in seconds, when the bolt leaves the hand. */
const RELEASE = 0.46;
/** Weight that lets an act override whichever locomotion clip is playing. */
const ACT_WEIGHT = 20;
/** Sword combo, in seconds: when the blade bites, when the next cut may follow, and the speed of the step forward. */
const COMBO: { act: Act; cut: [from: number, to: number]; next: number; lunge: number }[] = [
  { act: 'slash1', cut: [0.14, 0.42], next: 0.44, lunge: 2.4 },
  { act: 'slash2', cut: [0.1, 0.4], next: 0.42, lunge: 2 },
  { act: 'slash3', cut: [0.08, 0.86], next: 0.95, lunge: 2.6 },
];
/** Seconds the sword stays out after the last cut. */
const SHEATHE = 6;

export class Player extends Group {
  readonly velocity = new Vector3();
  grounded = false;
  readonly spell: Spell;
  readonly sword = new Sword();
  /** World-space effects; add this next to the player. */
  readonly effects = new Group();
  readonly expression = new Expression();
  private mixer!: AnimationMixer;
  private actions!: Record<Clip, AnimationAction>;
  private acts!: Record<Act, AnimationAction>;
  private hold!: AnimationAction;
  private act: Act | null = null;
  private actTime = 0;
  private actWeights = Object.fromEntries(ACTS.map((name) => [name, 0])) as Record<Act, number>;
  private queued = false;
  private reaction: 'laugh' | 'shy' = 'shy';
  private swordTime = 0;
  private smileTime = 0;
  /** Turns the character to the camera while the menu is open. */
  posing = false;
  /** Extra turn on the main screen, set by dragging. */
  spin = 0;
  private hand!: Object3D;
  private aim = new Vector3();
  private weights: Record<Clip, number> = { idle: 1, walk: 0, run: 0, jump: 0, fall: 0 };
  private heading = SPAWN_YAW + Math.PI;
  /** Direction the body turns towards. */
  private face = SPAWN_YAW + Math.PI;
  private accumulator = 0;
  private airTime = 0;
  private jumpBuffer = 0;
  private jumped = false;
  private wish = new Vector3();
  private before = new Vector3();
  private normal = new Vector3();
  private probe = new Vector3();

  constructor(model: GLTF, private world: CollisionWorld) {
    super();
    this.spell = new Spell(world);
    this.sword.color = this.spell.color;
    this.effects.add(this.spell, this.sword.trail);
    this.setModel(model);
    this.respawn();
  }

  setModel(model: GLTF): void {
    this.clear();
    this.add(model.scene);
    model.scene.traverse((o) => {
      if (!(o as Mesh).isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      const material = (o as Mesh).material as Material;
      // Feathers fur and hair edges through MSAA instead of a hard cut-out.
      if (material.alphaTest > 0) material.alphaToCoverage = true;
      if (material.transparent) o.castShadow = material.depthWrite = false;
      dressMaterial(material);
    });
    this.mixer = new AnimationMixer(model.scene);
    const action = (name: Clip | Act | 'hold') => {
      const clip = model.animations.find((a) => a.name === name);
      if (!clip) throw new Error(`Animasi "${name}" tidak ada di GLB karakter`);
      return this.mixer.clipAction(clip);
    };
    const bone = (name: string) => {
      const node = model.scene.getObjectByName(name);
      if (!node) throw new Error(`Tulang "${name}" tidak ada di GLB karakter`);
      return node;
    };
    this.hand = bone('wrist_R');
    this.sword.attach(bone('grip_R'));
    this.expression.bind(model.scene);
    this.act = null;
    this.hold = action('hold').play().setEffectiveWeight(0);
    this.acts = Object.fromEntries(ACTS.map((name) => {
      const act = action(name).setLoop(LOOPING.has(name) ? LoopRepeat : LoopOnce, LOOPING.has(name) ? Infinity : 1).setEffectiveWeight(0);
      act.clampWhenFinished = true;
      this.actWeights[name] = 0;
      return [name, act];
    })) as Record<Act, AnimationAction>;
    this.actions = Object.fromEntries((Object.keys(this.weights) as Clip[]).map((name) => {
      const clip = action(name);
      if (name === 'jump') { clip.setLoop(LoopOnce, 1); clip.clampWhenFinished = true; }
      return [name, clip.play().setEffectiveWeight(this.weights[name])];
    })) as Record<Clip, AnimationAction>;
  }

  respawn(): void {
    this.position.set(SPAWN[0], this.world.ground.height(SPAWN[0], SPAWN[2]), SPAWN[2]);
    this.velocity.set(0, 0, 0);
    this.grounded = true;
  }

  update(dt: number, input: InputSource, yaw: number): void {
    const { x, y } = input.move, moving = Math.hypot(x, y) > 0.01, combo = COMBO.find((c) => c.act === this.act);
    this.wish.set(-Math.sin(yaw) * y + Math.cos(yaw) * x, 0, -Math.cos(yaw) * y - Math.sin(yaw) * x).multiplyScalar(input.sprint ? SPRINT : WALK);
    if (this.posing && !this.act) this.perform('rest');
    else if (!this.posing && this.act === 'rest') this.perform(null);
    this.command(input, moving);
    if (this.act === 'cast') this.face = yaw + Math.PI;
    else if (combo) {
      const step = this.actTime > combo.cut[0] - 0.06 && this.actTime < combo.cut[1] ? combo.lunge : 0;
      this.wish.set(Math.sin(this.heading), 0, Math.cos(this.heading)).multiplyScalar(step);
    } else if (moving) this.face = Math.atan2(this.wish.x, this.wish.z);
    this.accumulator = Math.min(this.accumulator + dt, 0.1);
    for (; this.accumulator >= STEP; this.accumulator -= STEP) this.step(STEP);
    if (this.position.y < -30) this.respawn();

    if (this.posing) this.heading = yaw + 0.05 + this.spin;
    else if (moving || this.act) {
      const delta = MathUtils.euclideanModulo(this.face - this.heading + Math.PI, Math.PI * 2) - Math.PI;
      this.heading += delta * (1 - Math.exp(-dt * 11));
    }
    this.rotation.y = this.heading;
    this.animate(dt);
    this.channel(dt, yaw);
    this.expression.update(dt);
  }

  /** Answers a touch, laughing and turning bashful in turn. Returns the reaction, or null while busy. */
  greet(): 'laugh' | 'shy' | null {
    if (this.act && this.act !== 'rest') return null;
    this.face = this.heading;
    this.reaction = this.reaction === 'laugh' ? 'shy' : 'laugh';
    this.perform(this.reaction);
    return this.reaction;
  }

  private command(input: InputSource, moving: boolean): void {
    const still = this.act === 'dance' || this.act === 'lounge', free = !this.act || still || this.act === 'laugh' || this.act === 'shy' || this.act === 'rest', stage = COMBO.findIndex((c) => c.act === this.act);
    if (still && moving) this.perform(null);
    if (input.consume('jump')) { this.jumpBuffer = 0.14; if (still) this.perform(null); }
    if (input.consume('slash')) {
      if (moving) this.face = Math.atan2(this.wish.x, this.wish.z);
      else if (!this.act) this.face = this.heading;
      if (free) this.perform('slash1');
      else if (stage >= 0 && this.actTime > 0.12) this.queued = true;
    }
    if (input.consume('cast') && (free || stage >= 0)) this.perform('cast');
    for (const act of ['dance', 'lounge'] as const) if (input.consume(act) && this.grounded) { if (this.act === act) this.perform(null); else if (free) { this.face = this.heading; this.perform(act); } }
    if (input.consume('laugh') && free && this.act !== 'laugh') { this.face = this.heading; this.perform('laugh'); }
    if (input.consume('smile')) this.smileTime = this.smileTime > 0 ? 0 : 6;
  }

  private perform(act: Act | null): void {
    this.act = act;
    this.actTime = 0;
    this.queued = false;
    if (!act) return;
    this.acts[act].reset().play().setEffectiveWeight(ACT_WEIGHT * this.actWeights[act]);
    this.swordTime = act.startsWith('slash') ? SHEATHE : 0;
  }

  /** Runs the current act: combo timing, blade trail, spirit bolt and mood. */
  private channel(dt: number, yaw: number): void {
    const before = this.actTime, now = this.actTime += dt, act = this.act, stage = COMBO.findIndex((c) => c.act === act);
    this.swordTime = Math.max(0, this.swordTime - dt);
    this.smileTime = Math.max(0, this.smileTime - dt);
    this.updateWorldMatrix(true, true);
    if (act === 'cast') {
      const palm = this.hand.localToWorld(this.probe.set(0, 0, 0)).addScaledVector(this.aim.set(-Math.sin(yaw), 0, -Math.cos(yaw)), 0.12);
      if (now < RELEASE) this.spell.gather(palm);
      if (before < RELEASE && now >= RELEASE) this.spell.release(palm, this.aim);
    }
    const cut = COMBO[stage]?.cut;
    this.sword.draw(this.swordTime > 0);
    this.sword.update(dt, !!cut && now > cut[0] && now < cut[1]);
    this.expression.mood = act === 'laugh' || act === 'shy' ? act : act === 'dance' || act === 'lounge' || this.smileTime > 0 ? 'smile' : 'calm';
    this.expression.warmth = this.posing ? 0.75 : 0.2;
    this.spell.update(dt);
    if (stage >= 0 && this.queued && now >= COMBO[stage].next) this.perform(COMBO[(stage + 1) % COMBO.length].act);
    else if (act && !LOOPING.has(act) && now >= this.acts[act].getClip().duration - 0.12) this.perform(null);
  }

  private step(dt: number): void {
    const { velocity: v, position: p, world, wish } = this;
    this.jumpBuffer -= dt;
    this.airTime = this.grounded ? 0 : this.airTime + dt;
    const depth = Math.max(0, -p.y), drag = 1 - 0.5 * Math.min(1, depth / WADE_DEPTH);
    const rate = 1 - Math.exp(-dt * (this.grounded ? 11 : 2.2));
    v.x += (wish.x * drag - v.x) * rate;
    v.z += (wish.z * drag - v.z) * rate;
    v.y -= GRAVITY * dt;
    // A short grace period keeps jumps responsive at ledges.
    if (this.jumpBuffer > 0 && !this.jumped && this.airTime < 0.1) {
      v.y = JUMP; this.jumpBuffer = 0; this.jumped = true; this.grounded = false; this.airTime = 1;
      this.actions.jump.reset().play();
    }
    const wasGrounded = this.grounded;
    this.before.copy(p);
    p.addScaledVector(v, dt);
    p.x = MathUtils.clamp(p.x, -BOUNDS, BOUNDS);
    p.z = MathUtils.clamp(p.z, -BOUNDS, BOUNDS);

    // Steep ground and deep water stop horizontal movement, sliding along the contour.
    let ground = world.ground.height(p.x, p.z);
    const blocked = (gx: number, gz: number) => {
      const h = world.ground.height(gx, gz);
      if (p.y > h + 0.35) return false;
      return (h > world.ground.height(this.before.x, this.before.z) && world.ground.normal(gx, gz, this.normal).y < MAX_SLOPE_Y) || (h < -WADE_DEPTH && h < world.ground.height(this.before.x, this.before.z));
    };
    if (blocked(p.x, p.z)) {
      if (!blocked(p.x, this.before.z)) p.z = this.before.z;
      else if (!blocked(this.before.x, p.z)) p.x = this.before.x;
      else { p.x = this.before.x; p.z = this.before.z; }
      ground = world.ground.height(p.x, p.z);
    }

    this.grounded = false;
    const unresolved = p.y;
    const supported = world.resolveCapsule(p, RADIUS, HEIGHT, this.normal);
    if (supported && v.y <= 0) { this.grounded = true; v.y = 0; }
    else if (p.y < unresolved - 1e-4 && v.y > 0) v.y = 0;
    const climbing = wasGrounded && !this.jumped && this.climbStep();
    ground = world.ground.height(p.x, p.z);
    // Snap down small drops so walking downhill stays grounded.
    if (p.y <= ground || (wasGrounded && v.y <= 0 && !supported && !climbing && p.y - ground < 0.18)) {
      p.y = ground;
      if (v.y <= 0) { v.y = 0; this.grounded = true; }
    }
    if (this.grounded) this.jumped = false;
    // Velocity follows what collision allowed, so walls do not store speed.
    const ax = (p.x - this.before.x) / dt, az = (p.z - this.before.z) / dt;
    if (Math.hypot(ax, az) < Math.hypot(v.x, v.z) * 0.98) { v.x = ax; v.z = az; }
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
    const speed = Math.hypot(this.velocity.x, this.velocity.z), air = this.airTime > 0.12;
    const run = MathUtils.smoothstep(speed, 2.4, 4.6), walk = MathUtils.smoothstep(speed, 0.15, 1.1) * (1 - run);
    const rising = air && this.jumped && this.velocity.y > -2.5;
    const goal: Record<Clip, number> = air
      ? { idle: 0, walk: 0, run: 0, jump: rising ? 1 : 0, fall: rising ? 0 : 1 }
      : { idle: 1 - walk - run, walk, run, jump: 0, fall: 0 };
    const k = 1 - Math.exp(-dt * 12);
    for (const name of Object.keys(goal) as Clip[]) {
      this.weights[name] += (goal[name] - this.weights[name]) * k;
      this.actions[name].setEffectiveWeight(this.weights[name]);
    }
    for (const name of ACTS) {
      const step = dt * (LOOPING.has(name) || name === 'laugh' || name === 'shy' ? 4 : 9);
      const w = this.actWeights[name] = MathUtils.clamp(this.actWeights[name] + (this.act === name ? step : -step), 0, 1);
      this.acts[name].setEffectiveWeight(ACT_WEIGHT * w * w * (3 - 2 * w));
      if (w === 0 && this.act !== name) this.acts[name].stop();
    }
    this.hold.setEffectiveWeight(ACT_WEIGHT * this.sword.presence);
    // Walk and run share a phase, so blending never crosses the legs.
    const cadence = MathUtils.lerp(speed / CLIP_SPEED.walk, speed / CLIP_SPEED.run, run);
    this.actions.walk.setEffectiveTimeScale(MathUtils.clamp(cadence, 0.5, 1.6));
    this.actions.run.setEffectiveTimeScale(MathUtils.clamp(cadence, 0.5, 1.6));
    const lead = run > 0.5 ? this.actions.run : this.actions.walk, other = run > 0.5 ? this.actions.walk : this.actions.run;
    other.time = (lead.time / lead.getClip().duration) * other.getClip().duration;
    this.mixer.update(dt);
  }
}
