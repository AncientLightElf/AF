import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, MathUtils, Points, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { CollisionWorld } from '../physics/collision.ts';

const COUNT = 260, SPEED = 16, RANGE = 20, DRAW_SIZE = new Vector2();

/** Spirit bolt: gathers in the hand, flies ahead and bursts on the first solid thing it meets. Visual only. */
export class Spell extends Points<BufferGeometry, ShaderMaterial> {
  private place = new Float32Array(COUNT * 3);
  private look = new Float32Array(COUNT * 2);
  private speed = Array.from({ length: COUNT }, () => new Vector3());
  private life = new Float32Array(COUNT);
  private span = new Float32Array(COUNT).fill(1);
  private next = 0;
  private head = new Vector3();
  private direction = new Vector3();
  private remaining = 0;
  private scratch = new Vector3();

  constructor(private world: CollisionWorld) {
    super(new BufferGeometry(), new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uColor: { value: new Color() }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec2 look; varying float vFade; uniform float uScale;
        void main() {
          vFade = look.y;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = min(look.x * uScale / max(0.1, -view.z), 160.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vFade; uniform vec3 uColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0, glow = pow(max(0.0, 1.0 - d), 2.2);
          gl_FragColor = vec4(mix(uColor, vec3(1.0), glow * glow * 0.4) * glow * vFade * 3.4, 1.0);
        }`,
    }));
    this.geometry.setAttribute('position', new BufferAttribute(this.place, 3).setUsage(DynamicDrawUsage));
    this.geometry.setAttribute('look', new BufferAttribute(this.look, 2).setUsage(DynamicDrawUsage));
    this.frustumCulled = false;
    this.visible = false;
    this.onBeforeRender = (renderer, _scene, camera) => {
      this.material.uniforms.uScale.value = renderer.getDrawingBufferSize(DRAW_SIZE).y * camera.projectionMatrix.elements[5] * 0.5;
    };
  }

  set color(value: number) { this.material.uniforms.uColor.value.set(value); }

  gather(hand: Vector3): void {
    for (let i = 0; i < 3; i++) {
      this.scratch.randomDirection().multiplyScalar(MathUtils.randFloat(0.12, 0.38));
      const index = this.emit(hand, 0.05, 0.22);
      this.place.set(this.scratch.clone().add(hand).toArray(), index * 3);
      this.speed[index].copy(this.scratch).multiplyScalar(-4.4);
    }
  }

  release(hand: Vector3, direction: Vector3): void {
    this.head.copy(hand);
    this.direction.copy(direction).normalize();
    this.remaining = this.world.clearance(hand, this.direction, RANGE);
  }

  update(dt: number): void {
    if (this.remaining > 0) {
      const step = Math.min(this.remaining, SPEED * dt), sparks = Math.max(1, Math.round(dt * 240));
      for (let i = 0; i < sparks; i++) {
        this.scratch.copy(this.head).addScaledVector(this.direction, step * (i / sparks));
        const index = this.emit(this.scratch, MathUtils.randFloat(0.1, 0.3), MathUtils.randFloat(0.14, 0.45));
        this.speed[index].randomDirection().multiplyScalar(0.7).addScaledVector(this.direction, 1.5);
      }
      this.head.addScaledVector(this.direction, step);
      this.remaining -= step;
      if (this.remaining <= 1e-3) {
        this.remaining = 0;
        for (let i = 0; i < 90; i++) this.speed[this.emit(this.head, MathUtils.randFloat(0.12, 0.42), MathUtils.randFloat(0.3, 0.8))].randomDirection().multiplyScalar(MathUtils.randFloat(1, 5));
      }
    }
    let alive = false;
    for (let i = 0; i < COUNT; i++) {
      if (this.life[i] <= 0) { this.look[i * 2 + 1] = 0; continue; }
      alive = true;
      this.life[i] -= dt;
      const v = this.speed[i];
      this.place[i * 3] += v.x * dt; this.place[i * 3 + 1] += v.y * dt; this.place[i * 3 + 2] += v.z * dt;
      v.multiplyScalar(1 - Math.min(1, dt * 1.8));
      this.look[i * 2 + 1] = Math.max(0, this.life[i] / this.span[i]);
    }
    this.visible = alive;
    if (!alive) return;
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.look.needsUpdate = true;
  }

  private emit(at: Vector3, size: number, life: number): number {
    const i = this.next;
    this.next = (i + 1) % COUNT;
    at.toArray(this.place, i * 3);
    this.look[i * 2] = size;
    this.life[i] = this.span[i] = life;
    return i;
  }
}
