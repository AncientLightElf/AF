import { AnimationMixer, Group, LoopOnce, MathUtils, Mesh, Vector3, type AnimationAction, type Material, type Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { InputSource } from '../core/input.ts';
import type { CollisionWorld } from '../physics/collision.ts';
import { dressMaterial } from './skin.ts';
import { Spell } from './spell.ts';
import { SPAWN, SPAWN_YAW } from '../shared/layout.ts';

const RADIUS = 0.3, HEIGHT = 1.75, WALK = 2.1, SPRINT = 6.2, GRAVITY = 20, JUMP = 7, STEP = 1 / 120;
const MAX_SLOPE_Y = 0.62, STEP_UP = 0.32, WADE_DEPTH = 0.95, BOUNDS = 340;
type Clip = 'idle' | 'walk' | 'run' | 'jump' | 'fall';
/** Ground speed at which each clip's feet stay planted. */
const CLIP_SPEED = { walk: 1.52, run: 4.9 };
/** Moment in the cast clip, in seconds, when the bolt leaves the hand. */
const RELEASE = 0.46;
/** Weight that lets the upper-body cast override whichever locomotion clip is playing. */
const CAST_WEIGHT = 20;

export class Player extends Group {
  readonly velocity = new Vector3();
  grounded = false;
  readonly spell: Spell;
  private mixer!: AnimationMixer;
  private actions!: Record<Clip, AnimationAction>;
  private cast!: AnimationAction;
  private castTime = -1;
  /** Turns the character to the camera while the menu is open. */
  posing = false;
  private hand!: Object3D;
  private head?: Object3D;
  private aim = new Vector3();
  private weights: Record<Clip, number> = { idle: 1, walk: 0, run: 0, jump: 0, fall: 0 };
  private heading = SPAWN_YAW + Math.PI;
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
    const action = (name: Clip | 'cast') => {
      const clip = model.animations.find((a) => a.name === name);
      if (!clip) throw new Error(`Animasi "${name}" tidak ada di GLB karakter`);
      return this.mixer.clipAction(clip);
    };
    const hand = model.scene.getObjectByName('wrist_R');
    if (!hand) throw new Error('Tulang "wrist_R" tidak ada di GLB karakter');
    this.hand = hand;
    this.head = model.scene.getObjectByName('head');
    this.castTime = -1;
    this.cast = action('cast').setLoop(LoopOnce, 1).setEffectiveWeight(0);
    this.cast.clampWhenFinished = true;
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
    const { x, y } = input.move, moving = Math.hypot(x, y) > 0.01;
    this.wish.set(-Math.sin(yaw) * y + Math.cos(yaw) * x, 0, -Math.cos(yaw) * y - Math.sin(yaw) * x).multiplyScalar(input.sprint ? SPRINT : WALK);
    if (input.consumeCast() && this.castTime < 0) {
      this.castTime = 0;
      this.cast.reset().play();
    }
    if (input.consumeJump()) this.jumpBuffer = 0.14;
    this.accumulator = Math.min(this.accumulator + dt, 0.1);
    for (; this.accumulator >= STEP; this.accumulator -= STEP) this.step(STEP);
    if (this.position.y < -30) this.respawn();

    if (this.posing) this.heading = yaw - 0.12;
    else if (moving || this.castTime >= 0) {
      const target = this.castTime >= 0 ? yaw + Math.PI : Math.atan2(this.wish.x, this.wish.z), delta = MathUtils.euclideanModulo(target - this.heading + Math.PI, Math.PI * 2) - Math.PI;
      this.heading += delta * (1 - Math.exp(-dt * 11));
    }
    this.rotation.y = this.heading;
    this.animate(dt);
    this.channel(dt, yaw);
  }

  private channel(dt: number, yaw: number): void {
    if (this.castTime >= 0) {
      const before = this.castTime, now = this.castTime += dt, length = this.cast.getClip().duration;
      this.cast.setEffectiveWeight(CAST_WEIGHT * MathUtils.smoothstep(now, 0, 0.12) * (1 - MathUtils.smoothstep(now, length - 0.25, length)));
      this.updateWorldMatrix(true, true);
      const palm = this.hand.localToWorld(this.probe.set(0, 0, 0)).addScaledVector(this.aim.set(-Math.sin(yaw), 0, -Math.cos(yaw)), 0.12);
      if (now < RELEASE) this.spell.gather(palm);
      if (before < RELEASE && now >= RELEASE) this.spell.release(palm, this.aim);
      if (now >= length) { this.castTime = -1; this.cast.stop(); }
    }
    this.spell.update(dt);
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
    // Walk and run share a phase, so blending never crosses the legs.
    const cadence = MathUtils.lerp(speed / CLIP_SPEED.walk, speed / CLIP_SPEED.run, run);
    this.actions.walk.setEffectiveTimeScale(MathUtils.clamp(cadence, 0.5, 1.6));
    this.actions.run.setEffectiveTimeScale(MathUtils.clamp(cadence, 0.5, 1.6));
    const lead = run > 0.5 ? this.actions.run : this.actions.walk, other = run > 0.5 ? this.actions.walk : this.actions.run;
    other.time = (lead.time / lead.getClip().duration) * other.getClip().duration;
    this.mixer.update(dt);
    // Relaxed three-quarter tilt for the menu portrait.
    if (this.posing) this.head?.rotateZ(0.05).rotateX(-0.06).rotateY(-0.14);
  }
}
