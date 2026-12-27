import { MathUtils, type Mesh, type Object3D } from 'three';

export type Mood = 'calm' | 'smile' | 'laugh' | 'shy';

/** Drives the face shapes `smile`, `laugh` and `blink`. Characters without them simply keep their face. */
export class Expression {
  mood: Mood = 'calm';
  /** Strength of the resting smile when calm. */
  warmth = 0;
  private meshes: Mesh[] = [];
  private value: Record<string, number> = { smile: 0, laugh: 0, shy: 0 };
  private untilBlink = 2;

  bind(model: Object3D): void {
    this.meshes = [];
    model.traverse((o) => { if ((o as Mesh).morphTargetDictionary) this.meshes.push(o as Mesh); });
  }

  update(dt: number): void {
    if (!this.meshes.length) return;
    const goal: Record<string, number> = { smile: this.mood === 'smile' ? 1 : this.mood === 'shy' ? 0.8 : this.mood === 'calm' ? this.warmth : 0, laugh: this.mood === 'laugh' ? 1 : 0, shy: this.mood === 'shy' ? 1 : 0 };
    for (const name in goal) this.value[name] += (goal[name] - this.value[name]) * (1 - Math.exp(-dt * 7));
    this.untilBlink -= dt;
    if (this.untilBlink < -0.16) this.untilBlink = MathUtils.randFloat(2.2, 5.5);
    const blink = Math.sin(MathUtils.clamp(-this.untilBlink / 0.16, 0, 1) * Math.PI) * (1 - 0.4 * this.value.laugh) + 0.16 * this.value.shy;
    for (const mesh of this.meshes) for (const [name, slot] of Object.entries(mesh.morphTargetDictionary!)) mesh.morphTargetInfluences![slot] = name === 'blink' ? Math.min(1, blink) : this.value[name] ?? 0;
  }
}
