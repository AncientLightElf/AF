import {
  BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardMaterial, Vector2, Vector3, type IUniform,
} from 'three';
import type { Assets } from '../core/assets.ts';
import { inject, patch, time, TRANSLUCENCY } from '../render/surface.ts';
import { HEIGHT_RES, WORLD_SIZE } from '../shared/layout.ts';
import { mulberry32 } from '../shared/noise.ts';

interface Ring { count: number; tile: number; blades: number; height: number; width: number; spread: number; /** Hidden closer than this, where a finer ring takes over. */ inner: number }

/** A field of tufts that wraps around the viewer; the vertex shader plants each one on the heightmap. */
export class Grass extends Mesh<InstancedBufferGeometry, MeshStandardMaterial> {
  private center: IUniform<Vector2> = { value: new Vector2() };
  private player: IUniform<Vector3> = { value: new Vector3() };

  constructor(assets: Assets, ring: Ring, seed: number) {
    const rnd = mulberry32(seed), g = new InstancedBufferGeometry();
    const pos: number[] = [], nor: number[] = [], col: number[] = [], index: number[] = [];
    for (let b = 0; b < ring.blades; b++) {
      const yaw = rnd() * 6.283, r = Math.sqrt(rnd()) * ring.spread, a = rnd() * 6.283;
      const h = ring.height * (0.55 + rnd() * 0.75), w = ring.width * (0.7 + rnd() * 0.6), lean = h * (0.2 + rnd() * 0.65);
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r, sx = Math.cos(yaw), sz = Math.sin(yaw), base = pos.length / 3;
      for (const [t, k] of [[0, 1], [0.5, 0.8], [1, 0]] as const) {
        const y = h * t * (1 - 0.18 * t), off = lean * t * t;
        for (const s of k ? [-1, 1] : [0]) {
          pos.push(cx + sx * s * w * k * 0.5 - sz * off, y, cz + sz * s * w * k * 0.5 + sx * off);
          nor.push(sx * s * 0.45, 1, sz * s * 0.45);
          const shade = 0.34 + 0.72 * t;
          col.push(shade, shade, shade);
        }
      }
      index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.setIndex(index);
    const offset = new Float32Array(ring.count * 4);
    for (let i = 0; i < ring.count; i++) offset.set([rnd() * ring.tile, rnd() * ring.tile, rnd(), rnd()], i * 4);
    g.setAttribute('offset', new InstancedBufferAttribute(offset, 4));
    g.instanceCount = ring.count;

    const material = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.78 });
    super(g, material);
    patch(material, `grass${ring.tile}`, (s) => {
      Object.assign(s.uniforms, {
        uTime: time, uCenter: this.center, uPlayer: this.player, tHeight: { value: assets.heightMap }, tMask: { value: assets.maskMap }, tNoise: { value: assets.textures.noise },
      });
      let v = `attribute vec4 offset;
        uniform float uTime; uniform vec2 uCenter; uniform vec3 uPlayer; uniform sampler2D tHeight, tMask, tNoise;
        varying vec3 vTint;
        ` + s.vertexShader;
      v = inject(v, '#include <beginnormal_vertex>', /* glsl */ `
        const float TILE = ${ring.tile.toFixed(1)}, HALF = ${(ring.tile / 2).toFixed(1)};
        vec2 root = offset.xy + floor((uCenter - offset.xy) / TILE + 0.5) * TILE;
        vec2 grid = (root / ${WORLD_SIZE.toFixed(1)} + 0.5) * ${(HEIGHT_RES - 1).toFixed(1)};
        ivec2 gi = clamp(ivec2(floor(grid)), ivec2(0), ivec2(${HEIGHT_RES - 2}));
        vec2 gf = grid - floor(grid);
        float ha = texelFetch(tHeight, gi, 0).r, hb = texelFetch(tHeight, gi + ivec2(1, 0), 0).r;
        float hc = texelFetch(tHeight, gi + ivec2(0, 1), 0).r, hd = texelFetch(tHeight, gi + ivec2(1, 1), 0).r;
        float ground = gf.x + gf.y <= 1.0 ? ha + (hb - ha) * gf.x + (hc - ha) * gf.y : hd + (hc - hd) * (1.0 - gf.x) + (hb - hd) * (1.0 - gf.y);
        vec3 groundN = normalize(vec3(ha + hc - hb - hd, 1.5, ha + hb - hc - hd));
        float cover = texture2D(tMask, root / ${WORLD_SIZE.toFixed(1)} + 0.5).g;
        float na = texture2D(tNoise, root * 0.013).r, nb = texture2D(tNoise, root * 0.11).g;
        float edge = smoothstep(HALF, HALF * 0.72, length(root - uCenter));
        float keep = step(offset.z * 0.9 + 0.08, cover) * edge * smoothstep(${ring.inner.toFixed(1)}, ${(ring.inner * 1.7 + 0.01).toFixed(2)}, distance(root, cameraPosition.xz) + 0.02);
        float size = keep * (0.55 + 0.75 * offset.w) * mix(0.55, 1.25, smoothstep(0.3, 0.7, nb * 0.6 + na * 0.4));
        float ca = cos(offset.w * 40.0), sa = sin(offset.w * 40.0);
        mat2 spin = mat2(ca, sa, -sa, ca);
        vec3 objectNormal = normalize(groundN * 1.6 + vec3(spin * normal.xz, 0.0).xzy);`);
      v = inject(v, '#include <begin_vertex>', /* glsl */ `
        vec3 transformed = position * size;
        transformed.xz = spin * transformed.xz;
        float tip = position.y * size;
        float wave = texture2D(tNoise, root * 0.012 - uTime * vec2(0.022, 0.012)).r - 0.42;
        transformed.xz += vec2(0.85, 0.42) * (wave * 0.9 + 0.09 * sin(uTime * 2.6 + offset.z * 30.0)) * tip;
        vec2 away = root - uPlayer.xz;
        float push = smoothstep(0.75, 0.1, length(away)) * step(abs(uPlayer.y - ground), 1.0);
        transformed.xz += normalize(away + 1e-3) * push * tip * 1.1;
        transformed.y *= 1.0 - push * 0.55;
        transformed += vec3(root.x, ground - 0.02, root.y);
        vec3 meadow = mix(vec3(0.115, 0.190, 0.030), vec3(0.27, 0.36, 0.060), smoothstep(0.3, 0.75, na * 0.6 + nb * 0.4));
        vTint = mix(meadow, vec3(0.36, 0.33, 0.11), smoothstep(0.86, 1.0, offset.w) * 0.45) * (0.85 + 0.4 * offset.z);`);
      s.vertexShader = v;
      let f = inject('varying vec3 vTint;\n' + s.fragmentShader, '#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint * 1.35;');
      f = inject(f, '#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
      s.fragmentShader = inject(f, '#include <lights_fragment_end>', TRANSLUCENCY.replace('THIN', 'vColor.r'));
    });
    this.frustumCulled = false;
    this.receiveShadow = true;
    this.matrixAutoUpdate = false;
    // Layer 1 is skipped by the water mirror.
    this.layers.set(1);
    this.shift = ring.tile * 0.3;
  }

  private shift: number;

  update(eye: Vector3, forward: Vector3, player: Vector3): void {
    const l = Math.hypot(forward.x, forward.z) || 1;
    this.center.value.set(eye.x + (forward.x / l) * this.shift, eye.z + (forward.z / l) * this.shift);
    this.player.value.copy(player);
  }
}
