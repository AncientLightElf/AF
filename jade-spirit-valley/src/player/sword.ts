import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, LatheGeometry, MathUtils, Mesh,
  MeshStandardMaterial, ShaderMaterial, SphereGeometry, Vector2, Vector3, type Color, type Object3D,
} from 'three';

const BLADE = 0.8, GUARD = 0.085, SAMPLES = 14, SMOOTH = 4;

/** Straight double-edged blade along +Y, gripped at the origin. */
function forge(): Group {
  const steel = new MeshStandardMaterial({ color: 0xdfe9ee, metalness: 0.75, roughness: 0.22, emissive: 0x6fb4c8, emissiveIntensity: 0.12, flatShading: true });
  const gold = new MeshStandardMaterial({ color: 0xd9a441, metalness: 0.85, roughness: 0.32 }), silk = new MeshStandardMaterial({ color: 0x9d1420, roughness: 0.7 });
  // Diamond section tapering to the point.
  const rows: [y: number, half: number][] = [[0, 0.017], [0.5, 0.0145], [0.92, 0.0115], [1, 0]], place: number[] = [], index: number[] = [];
  for (const [y, w] of rows) place.push(-w, y * BLADE, 0, 0, y * BLADE, w * 0.24, w, y * BLADE, 0, 0, y * BLADE, -w * 0.24);
  for (let r = 0; r < rows.length - 1; r++) for (let k = 0; k < 4; k++) {
    const a = r * 4 + k, b = r * 4 + ((k + 1) % 4);
    index.push(a, b, a + 4, b, b + 4, a + 4);
  }
  const edge = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(place), 3)).setIndex(index);
  edge.computeVertexNormals();
  const sword = new Group(), add = (geometry: BufferGeometry, material: MeshStandardMaterial, y: number, x = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, 0);
    mesh.castShadow = true;
    sword.add(mesh);
    return mesh;
  };
  add(edge, steel, GUARD);
  add(new LatheGeometry([[0, -0.012], [0.02, -0.01], [0.026, 0.002], [0.019, 0.016], [0, 0.02]].map(([x, y]) => new Vector2(x, y)), 12), gold, GUARD).scale.z = 0.6;
  for (const side of [-1, 1]) add(new BoxGeometry(0.036, 0.011, 0.013), gold, GUARD + 0.005, side * 0.034).rotation.z = side * 0.38;
  add(new CylinderGeometry(0.0115, 0.0125, 0.15, 10), silk, 0);
  for (let k = -2; k <= 2; k++) add(new CylinderGeometry(0.0131, 0.0131, 0.004, 10), gold, k * 0.028);
  add(new SphereGeometry(0.0175, 12, 8), gold, -0.085);
  add(new CylinderGeometry(0.0015, 0.0015, 0.06, 5), silk, -0.13);
  add(new CylinderGeometry(0.004, 0.0125, 0.11, 8), silk, -0.21);
  return sword;
}

/** Spirit sword: forms in the hand when drawn, fades when idle, and leaves a ribbon of light behind each cut. */
export class Sword {
  readonly model = forge();
  readonly trail: Mesh<BufferGeometry, ShaderMaterial>;
  private drawn = 0;
  private wanted = false;
  private raw: { root: Vector3; tip: Vector3; age: number }[] = [];
  private place = new Float32Array(((SAMPLES - 1) * SMOOTH + 1) * 6);
  private fade = new Float32Array(((SAMPLES - 1) * SMOOTH + 1) * 4);

  constructor() {
    const rows = (SAMPLES - 1) * SMOOTH + 1, index: number[] = [];
    for (let i = 0; i < rows - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const geometry = new BufferGeometry().setIndex(index);
    geometry.setAttribute('position', new BufferAttribute(this.place, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('fade', new BufferAttribute(this.fade, 2).setUsage(DynamicDrawUsage));
    this.trail = new Mesh(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      uniforms: { uColor: { value: null as Color | null } },
      vertexShader: 'attribute vec2 fade; varying vec2 vFade; void main() { vFade = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vFade; uniform vec3 uColor;
        void main() {
          float edge = smoothstep(0.0, 0.85, vFade.y) * smoothstep(1.02, 0.96, vFade.y), body = vFade.x * vFade.x * edge;
          gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.55 * edge * vFade.x) * body * 1.5, 1.0);
        }`,
    }));
    this.trail.frustumCulled = false;
    this.trail.visible = false;
    this.model.visible = false;
  }

  set color(value: Color) { this.trail.material.uniforms.uColor.value = value; }
  /** 0 when sheathed, 1 when fully formed. */
  get presence(): number { return this.drawn; }

  attach(grip: Object3D): void {
    grip.add(this.model);
    this.raw.length = 0;
  }

  draw(out: boolean): void { this.wanted = out; }

  update(dt: number, cutting: boolean): void {
    this.drawn = MathUtils.clamp(this.drawn + (this.wanted ? dt * 7 : -dt * 3), 0, 1);
    this.model.visible = this.drawn > 0.01;
    this.model.scale.set(this.drawn, MathUtils.smoothstep(this.drawn, 0, 1) || 0.01, this.drawn);
    for (const s of this.raw) s.age += dt;
    while (this.raw.length && this.raw[0].age > 0.2) this.raw.shift();
    if (cutting && this.drawn > 0.8) {
      if (this.raw.length === SAMPLES) this.raw.shift();
      this.raw.push({ root: this.model.localToWorld(new Vector3(0, GUARD + BLADE * 0.3, 0)), tip: this.model.localToWorld(new Vector3(0, GUARD + BLADE, 0)), age: 0 });
    }
    this.weave();
  }

  private weave(): void {
    const n = this.raw.length;
    this.trail.visible = n > 1;
    if (n < 2) return;
    const at = (i: number) => this.raw[MathUtils.clamp(i, 0, n - 1)];
    let row = 0;
    const put = (i: number, u: number) => {
      const [p, a, b, q] = [at(i - 1), at(i), at(i + 1), at(i + 2)], life = 1 - MathUtils.lerp(a.age, b.age, u) / 0.2;
      (['root', 'tip'] as const).forEach((end, side) => {
        for (const [axis, key] of (['x', 'y', 'z'] as const).entries()) {
          const [p0, p1, p2, p3] = [p, a, b, q].map((s) => s[end][key]);
          this.place[row * 6 + side * 3 + axis] = p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
        }
        this.fade[row * 4 + side * 2] = Math.max(0, life);
        this.fade[row * 4 + side * 2 + 1] = side;
      });
      row++;
    };
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < SMOOTH; k++) put(i, k / SMOOTH);
    put(n - 1, 0);
    this.trail.geometry.setDrawRange(0, (row - 1) * 6);
    this.trail.geometry.attributes.position.needsUpdate = true;
    this.trail.geometry.attributes.fade.needsUpdate = true;
  }
}
