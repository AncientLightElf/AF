import { AnimationMixer, Box3, Group, LoopOnce, LoopRepeat, MathUtils, Matrix4, Mesh, Vector3, type AnimationAction, type Material, type Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Hero } from '../shared/roster.ts';
import { gait } from './gait.ts';
import { dressMaterial } from './skin.ts';
import { Springs } from './springs.ts';

export const MOVES = ['idle', 'walk', 'run', 'jump', 'fall', 'swim', 'tread', 'fly', 'ride'] as const;
export type Move = (typeof MOVES)[number];
const LOOPING = new Set(['dance', 'rest', 'lounge', 'meditate', 'combat']), GENTLE = new Set(['dance', 'rest', 'lounge', 'meditate', 'laugh', 'shy', 'interact']);
/** Weight that lets an act override whichever locomotion clip is playing. */
const ACT_WEIGHT = 20;

interface Act { action: AnimationAction; weight: number; loop: boolean; length: number }

/** One hero's model: blends movement clips and one-off acts, carries what is held and lets cloth swing. */
export class Body extends Group {
  readonly mixer: AnimationMixer;
  readonly springs: Springs;
  /** Origin in the right palm, +Y along whatever the fist holds. */
  readonly grip: Object3D;
  readonly offGrip: Object3D;
  /** Rest-pose heights in metres: eyes for the camera, hips for sitting. */
  readonly face: number;
  readonly hips: number;
  readonly tall: number;
  /** Ground speed at which the feet of each clip stay planted, at the size of the model. */
  readonly pace = { walk: 1.52, run: 4.9 };
  private moves: Record<Move, AnimationAction>;
  private weights = Object.fromEntries(MOVES.map((m) => [m, m === 'idle' ? 1 : 0])) as Record<Move, number>;
  private acts = new Map<string, Act>();
  private hold: AnimationAction | null;
  private current: string | null = null;
  private clips: GLTF['animations'];
  private carried: { bone: Object3D; scale: Vector3 }[];

  constructor(readonly hero: Hero, model: GLTF) {
    super();
    const { scene } = model;
    this.add(scene);
    this.scale.setScalar(hero.scale ?? 1);
    scene.traverse((o) => {
      if (!(o as Mesh).isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      const material = (o as Mesh).material as Material;
      // Feathers fur and hair edges through MSAA instead of a hard cut-out.
      if (material.alphaTest > 0) material.alphaToCoverage = true;
      if (material.transparent) o.castShadow = material.depthWrite = false;
      dressMaterial(material);
    });
    this.updateMatrixWorld(true);
    this.springs = new Springs(scene);
    this.mixer = new AnimationMixer(scene);
    this.clips = model.animations.map((clip) => {
      const own = clip.clone();
      own.tracks = own.tracks.filter((t) => !Springs.owns(t.name.split('.')[0]));
      return own;
    });
    // Treading water borrows the loose limbs of a fall when a pack has no clip for it.
    if (!this.has('tread') && this.has('fall')) { const tread = this.clips.find((c) => c.name === 'fall')!.clone(); tread.name = 'tread'; this.clips.push(tread); for (const step of ['walk', 'run'] as const) this.pace[step] = gait(scene, this.clips.find((c) => c.name === step)!); }
    this.moves = Object.fromEntries(MOVES.map((name) => {
      const action = this.action(name);
      if (name === 'jump') { action.setLoop(LoopOnce, 1); action.clampWhenFinished = true; }
      return [name, action.play().setEffectiveWeight(this.weights[name])];
    })) as Record<Move, AnimationAction>;
    this.hold = this.clips.some((c) => c.name === 'hold') ? this.action('hold').play().setEffectiveWeight(0) : null;
    this.carried = (hero.carrier ?? []).map((name) => { const bone = this.bone(name); return { bone, scale: bone.scale.clone() }; });
    this.mixer.update(0);
    this.updateMatrixWorld(true);
    const y = (name: string) => this.bone(name).getWorldPosition(new Vector3()).y;
    this.face = this.eyes;
    this.hips = y(hero.id === 'fox' ? 'root' : 'hips');
    this.tall = Math.min(this.face + 0.24, new Box3().setFromObject(this, true).max.y);
    this.grip = this.fist('R');
    this.offGrip = this.fist('L');
  }

  /** Height of the eyes in the current pose. */
  get eyes(): number { return this.bone('head').getWorldPosition(new Vector3()).y - (this.parent?.position.y ?? 0) + (this.hero.id === 'fox' ? -0.015 : 0.07 * (this.hero.scale ?? 1)); }
  bone(name: string): Object3D {
    const node = this.getObjectByName(name);
    if (!node) throw new Error(`Tulang "${name}" tidak ada pada ${this.hero.name}`);
    return node;
  }
  get hand(): Object3D { return this.bone(this.hero.id === 'fox' ? 'wrist_R' : 'handR'); }

  has(clip: string): boolean { return this.clips.some((c) => c.name === clip); }
  length(clip: string): number { return this.clips.find((c) => c.name === clip)?.duration ?? 0; }
  /** First of these clips the hero knows. */
  first(...names: string[]): string { return names.find((n) => this.has(n)) ?? 'interact'; }

  /** Shows or puts away the weapon modelled on the body. */
  set armed(value: boolean) { for (const { bone, scale } of this.carried) bone.scale.copy(scale).multiplyScalar(value ? 1 : 1e-4); }

  /** Seconds the act lasts at this speed. */
  perform(name: string | null, speed = 1, loop = false): number {
    this.current = name;
    if (!name) return 0;
    let act = this.acts.get(name);
    if (!act) {
      const action = this.action(name);
      act = { action, weight: 0, loop: LOOPING.has(name), length: action.getClip().duration };
      action.clampWhenFinished = true;
      this.acts.set(name, act);
    }
    act.loop = loop || LOOPING.has(name);
    act.action.setLoop(act.loop ? LoopRepeat : LoopOnce, act.loop ? Infinity : 1);
    act.action.reset().setEffectiveTimeScale(speed).play().setEffectiveWeight(ACT_WEIGHT * act.weight);
    return act.loop ? Infinity : act.length / speed;
  }
  jump(): void { this.moves.jump.reset().play(); }

  /** `cadence` drives the steps of the walk and run clips. */
  animate(dt: number, goal: Partial<Record<Move, number>>, cadence: number, velocity: Vector3, holding = 0): void {
    const k = 1 - Math.exp(-dt * 12), { walk, run } = this.moves;
    for (const name of MOVES) {
      this.weights[name] += ((goal[name] ?? 0) - this.weights[name]) * k;
      this.moves[name].setEffectiveWeight(this.weights[name]);
    }
    for (const [name, act] of this.acts) {
      const step = dt * (GENTLE.has(name) ? 4 : 9);
      act.weight = MathUtils.clamp(act.weight + (this.current === name ? step : -step), 0, 1);
      act.action.setEffectiveWeight(ACT_WEIGHT * act.weight * act.weight * (3 - 2 * act.weight));
      if (act.weight === 0 && this.current !== name) act.action.stop();
    }
    this.hold?.setEffectiveWeight(ACT_WEIGHT * holding);
    // Walk and run share a phase, so blending never crosses the legs.
    walk.setEffectiveTimeScale(cadence);
    run.setEffectiveTimeScale(cadence);
    const lead = this.weights.run > 0.5 ? run : walk, other = lead === run ? walk : run;
    other.time = (lead.time / lead.getClip().duration) * other.getClip().duration;
    this.mixer.update(dt);
    this.updateMatrixWorld(true);
    this.springs.update(dt, velocity);
  }

  private action(name: string): AnimationAction {
    const clip = this.clips.find((c) => c.name === name);
    if (!clip) throw new Error(`Gerakan "${name}" tidak ada pada ${this.hero.name}`);
    return this.mixer.clipAction(clip);
  }

  /** The fox brings her own grip; on the others it is found from the fingers: things point past the thumb. */
  private fist(side: 'L' | 'R'): Object3D {
    if (this.hero.id === 'fox' && side === 'R') return this.bone('grip_R');
    const fox = this.hero.id === 'fox', hand = this.bone(fox ? `wrist_${side}` : `hand${side}`), place = (n: string) => this.bone(n).getWorldPosition(new Vector3());
    const wrist = hand.getWorldPosition(new Vector3()), knuckle = place(fox ? `finger3-1_${side}` : `fingers1${side}`), thumb = place(fox ? `finger1-2_${side}` : `thumb2${side}`);
    const fingers = knuckle.clone().sub(wrist).normalize(), up = thumb.sub(wrist);
    up.addScaledVector(fingers, -up.dot(fingers)).normalize();
    const palm = up.clone().cross(fingers).normalize(), grip = new Group();
    const world = new Matrix4().makeBasis(palm, up, palm.clone().cross(up)).setPosition(wrist.lerp(knuckle, 0.95));
    new Matrix4().copy(hand.matrixWorld).invert().multiply(world).decompose(grip.position, grip.quaternion, grip.scale);
    hand.add(grip);
    return grip;
  }
}
