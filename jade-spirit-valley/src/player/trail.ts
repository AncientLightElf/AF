import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, MathUtils, Mesh, ShaderMaterial, Vector3, type Color } from 'three';

const SAMPLES = 14, SMOOTH = 4, ROWS = (SAMPLES - 1) * SMOOTH + 1, LIFE = 0.2;

/** Ribbon of light behind a swing, smoothed between frames. */
export class Trail extends Mesh<BufferGeometry, ShaderMaterial> {
  private raw: { root: Vector3; tip: Vector3; age: number }[] = [];
  private place = new Float32Array(ROWS * 6);
  private fade = new Float32Array(ROWS * 4);

  constructor() {
    const index: number[] = [], geometry = new BufferGeometry();
    for (let i = 0; i < ROWS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    super(geometry.setIndex(index), new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      uniforms: { uColor: { value: null as Color | null } },
      vertexShader: 'attribute vec2 fade; varying vec2 vFade; void main() { vFade = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vFade; uniform vec3 uColor;
        void main() {
          float edge = smoothstep(0.0, 0.85, vFade.y) * smoothstep(1.02, 0.96, vFade.y), body = vFade.x * vFade.x * edge;
          gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.55 * edge * vFade.x) * body * 1.2, 1.0);
        }`,
    }));
    geometry.setAttribute('position', new BufferAttribute(this.place, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('fade', new BufferAttribute(this.fade, 2).setUsage(DynamicDrawUsage));
    this.frustumCulled = false;
    this.visible = false;
  }

  set color(value: Color) { this.material.uniforms.uColor.value = value; }

  /** Pass the edge of the blade while it cuts. */
  update(dt: number, edge?: [root: Vector3, tip: Vector3]): void {
    for (const s of this.raw) s.age += dt;
    while (this.raw.length && this.raw[0].age > LIFE) this.raw.shift();
    if (edge) {
      if (this.raw.length === SAMPLES) this.raw.shift();
      this.raw.push({ root: edge[0].clone(), tip: edge[1].clone(), age: 0 });
    }
    const n = this.raw.length;
    this.visible = n > 1;
    if (n < 2) return;
    const at = (i: number) => this.raw[MathUtils.clamp(i, 0, n - 1)];
    let row = 0;
    const put = (i: number, u: number) => {
      const near = [at(i - 1), at(i), at(i + 1), at(i + 2)], life = 1 - MathUtils.lerp(near[1].age, near[2].age, u) / LIFE;
      (['root', 'tip'] as const).forEach((end, side) => {
        for (const [axis, key] of (['x', 'y', 'z'] as const).entries()) {
          const [p0, p1, p2, p3] = near.map((s) => s[end][key]);
          this.place[row * 6 + side * 3 + axis] = p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
        }
        this.fade[row * 4 + side * 2] = Math.max(0, life);
        this.fade[row * 4 + side * 2 + 1] = side;
      });
      row++;
    };
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < SMOOTH; k++) put(i, k / SMOOTH);
    put(n - 1, 0);
    this.geometry.setDrawRange(0, (row - 1) * 6);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.fade.needsUpdate = true;
  }
}
