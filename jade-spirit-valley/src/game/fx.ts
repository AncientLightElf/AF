import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial, NormalBlending, Object3D, Points, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { Heightfield } from '../world/heightfield.ts';

const PUFFS = 420, CHIPS = 160, SIZE = new Vector2(), white = new Color();
interface Puff { size: number; grow: number; life: number; rise: number; spread: number; alpha: number; /** 1 adds light, 0 covers like smoke. */ light: number }

/** Dust, sparks, smoke, flames and flying chips, all from two fixed pools. */
export class Fx extends Group {
  private points: Points<BufferGeometry, ShaderMaterial>;
  private place = new Float32Array(PUFFS * 3);
  private tint = new Float32Array(PUFFS * 4);
  private look = new Float32Array(PUFFS * 2);
  private puffs = Array.from({ length: PUFFS }, () => ({ v: new Vector3(), age: 0, span: 0, grow: 0, alpha: 0 }));
  private next = 0;
  private chips: InstancedMesh;
  private bits = Array.from({ length: CHIPS }, () => ({ at: new Vector3(), v: new Vector3(), spin: new Vector3(), size: 0, age: 9 }));
  private nextBit = 0;
  private dummy = new Object3D();

  constructor(private ground: Heightfield) {
    super();
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.place, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('tint', new BufferAttribute(this.tint, 4).setUsage(DynamicDrawUsage));
    geometry.setAttribute('look', new BufferAttribute(this.look, 2).setUsage(DynamicDrawUsage));
    this.points = new Points(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: NormalBlending, premultipliedAlpha: true, uniforms: { uScale: { value: 1 } },
      vertexShader: 'attribute vec4 tint; attribute vec2 look; varying vec4 vTint; varying float vLight; uniform float uScale; void main() { vTint = tint; vLight = look.y; vec4 view = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * view; gl_PointSize = min(look.x * uScale / max(0.1, -view.z), 260.0); }',
      fragmentShader: 'varying vec4 vTint; varying float vLight; void main() { float d = length(gl_PointCoord - 0.5) * 2.0, soft = pow(max(0.0, 1.0 - d), 1.4) * vTint.a; gl_FragColor = vec4(vTint.rgb * soft * (1.0 + vLight * 2.2), soft * (1.0 - vLight)); }',
    }));
    this.points.frustumCulled = false;
    this.points.onBeforeRender = (renderer, _s, camera) => { this.points.material.uniforms.uScale.value = renderer.getDrawingBufferSize(SIZE).y * camera.projectionMatrix.elements[5] * 0.5; };
    this.chips = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshStandardMaterial({ roughness: 0.85, flatShading: true }), CHIPS);
    this.chips.frustumCulled = false;
    this.chips.castShadow = true;
    for (let i = 0; i < CHIPS; i++) this.chips.setColorAt(i, white);
    this.add(this.points, this.chips);
    this.update(0);
  }

  puff(at: Vector3, color: string | number, n: number, { size = 0.35, grow = 0.6, life = 0.9, rise = 0.4, spread = 0.8, alpha = 0.4, light = 0 }: Partial<Puff> = {}): void {
    const c = new Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.next, p = this.puffs[i];
      this.next = (i + 1) % PUFFS;
      p.v.randomDirection().multiplyScalar(spread * (0.4 + Math.random() * 0.6)); p.v.y = p.v.y * 0.4 + rise * (0.6 + Math.random() * 0.8);
      p.age = 0; p.span = life * (0.7 + Math.random() * 0.6); p.grow = grow; p.alpha = alpha;
      at.toArray(this.place, i * 3);
      for (let a = 0; a < 3; a++) this.place[i * 3 + a] += (Math.random() - 0.5) * size * 0.5;
      this.tint.set([c.r, c.g, c.b, 0], i * 4);
      this.look.set([size * (0.6 + Math.random() * 0.7), light], i * 2);
    }
  }
  /** Solid pieces that fly off and settle on the ground. */
  burst(at: Vector3, color: string | number, n: number, size = 0.04, speed = 3): void {
    const c = new Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.nextBit, b = this.bits[i];
      this.nextBit = (i + 1) % CHIPS;
      b.at.copy(at); b.v.randomDirection().multiplyScalar(speed * (0.4 + Math.random() * 0.7)); b.v.y = Math.abs(b.v.y) + 1.2;
      b.spin.randomDirection().multiplyScalar(9); b.size = size * (0.5 + Math.random()); b.age = 0;
      this.chips.setColorAt(i, white.copy(c).offsetHSL(0, 0, (Math.random() - 0.5) * 0.14));
    }
    this.chips.instanceColor!.needsUpdate = true;
  }

  update(dt: number): void {
    let alive = false;
    this.puffs.forEach((p, i) => {
      if (p.age >= p.span) { this.tint[i * 4 + 3] = 0; this.look[i * 2] = 0; return; }
      alive = true;
      p.age += dt;
      const t = Math.min(1, p.age / p.span);
      for (let a = 0; a < 3; a++) this.place[i * 3 + a] += p.v.getComponent(a) * dt;
      p.v.multiplyScalar(1 - Math.min(1, dt * 1.4));
      this.look[i * 2] += p.grow * dt;
      this.tint[i * 4 + 3] = p.alpha * Math.min(1, t * 6) * (1 - t);
    });
    this.points.visible = alive;
    if (alive) for (const name of ['position', 'tint', 'look']) this.points.geometry.attributes[name].needsUpdate = true;
    let flying = false;
    this.bits.forEach((b, i) => {
      b.age += dt;
      const shown = b.age < 2.4;
      if (shown) {
        flying = true;
        b.v.y -= 14 * dt; b.at.addScaledVector(b.v, dt);
        const floor = Math.max(this.ground.height(b.at.x, b.at.z), -0.4) + b.size * 0.4;
        if (b.at.y < floor) { b.at.y = floor; b.v.set(b.v.x * 0.45, Math.abs(b.v.y) * 0.25, b.v.z * 0.45); b.spin.multiplyScalar(0.4); }
        this.dummy.rotation.set(b.spin.x * b.age, b.spin.y * b.age, b.spin.z * b.age);
      }
      this.dummy.position.copy(b.at);
      this.dummy.scale.setScalar(shown ? b.size * Math.min(1, (2.4 - b.age) * 2) : 0);
      this.dummy.updateMatrix();
      this.chips.setMatrixAt(i, this.dummy.matrix);
    });
    this.chips.visible = flying;
    if (flying) this.chips.instanceMatrix.needsUpdate = true;
  }
}
