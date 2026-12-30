import {
  DepthTexture, HalfFloatType, Matrix4, ShaderMaterial, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget,
  type Object3D, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer,
} from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { Quality } from '../core/quality.ts';
import { ATMOSPHERE_GLSL, SUN } from './atmosphere.ts';
import { time } from './surface.ts';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Scene (HDR, MSAA) -> valley mist and sun shafts -> bloom -> grade and tone map. */
export class Pipeline {
  private scene: WebGLRenderTarget;
  private air: WebGLRenderTarget;
  private mixed: WebGLRenderTarget;
  private bloom: UnrealBloomPass | null;
  private mist: FullScreenQuad;
  private blend: FullScreenQuad;
  private grade: FullScreenQuad;
  private mistMaterial: ShaderMaterial;
  private gradeMaterial: ShaderMaterial;
  private size = new Vector2();
  private sunScreen = new Vector3();

  constructor(private renderer: WebGLRenderer, quality: Quality, noise: Texture) {
    renderer.getDrawingBufferSize(this.size);
    const { x, y } = this.size;
    this.scene = new WebGLRenderTarget(x, y, { type: HalfFloatType, samples: quality.msaa, depthTexture: new DepthTexture(x, y, UnsignedIntType) });
    this.mixed = new WebGLRenderTarget(x, y, { type: HalfFloatType, depthBuffer: false });
    this.air = new WebGLRenderTarget(x >> 1, y >> 1, { type: HalfFloatType, depthBuffer: false });
    this.bloom = quality.bloom ? new UnrealBloomPass(new Vector2(x, y), 0.2, 0.65, 1.5) : null;
    this.mistMaterial = new ShaderMaterial({
      depthTest: false, depthWrite: false,
      defines: { STEPS: quality.mistSteps, SHAFTS: quality.shafts ? 18 : 0 },
      uniforms: {
        tDepth: { value: this.scene.depthTexture }, tNoise: { value: noise }, uTime: time,
        uInverse: { value: new Matrix4() }, uEye: { value: new Vector3() }, uSunScreen: { value: this.sunScreen },
      },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tDepth, tNoise;
        uniform mat4 uInverse; uniform vec3 uEye, uSunScreen; uniform float uTime;
        ${ATMOSPHERE_GLSL}
        float bank(vec3 p) {
          vec2 q = p.xz + uTime * vec2(1.1, 0.35);
          float broad = texture2D(tNoise, q * 0.0021 + p.y * 0.0006).r, fine = texture2D(tNoise, q * 0.0095 + p.y * 0.007).g;
          float n = broad * 0.68 + fine * 0.32;
          // Two decks: one clinging to the valley floor, one draped around the massifs.
          float low = exp(-pow((p.y - 9.0 - broad * 12.0) / 9.0, 2.0)) * smoothstep(0.44, 0.74, n);
          float high = exp(-pow((p.y - 50.0 - broad * 34.0) / 13.0, 2.0)) * smoothstep(0.40, 0.68, n);
          float north = smoothstep(-70.0, -210.0, p.z);
          float away = length(p.xz - uEye.xz);
          return low * smoothstep(60.0, 190.0, away) * 0.8 + high * (0.35 + 0.9 * north) * smoothstep(110.0, 230.0, away);
        }
        void main() {
          vec4 air = vec4(0.0, 0.0, 0.0, 1.0);
          float depth = texture2D(tDepth, vUv).r;
          vec4 h = uInverse * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
          vec3 ray = h.xyz / h.w - uEye;
          float dist = min(length(ray), 950.0);
          vec3 dir = normalize(ray);
          float s = max(dot(dir, VALLEY_SUN), 0.0);
          float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          const float START = 55.0;
          if (dist > START) {
            float span = pow(dist / START, 1.0 / float(STEPS)), t = START, trans = 1.0;
            vec3 glow = vec3(0.0), lit = mix(vec3(0.62, 0.72, 0.80), vec3(1.25, 1.02, 0.78), pow(s, 2.0) * 0.8 + 0.12);
            for (int i = 0; i < STEPS; i++) {
              float next = t * span, stride = next - t;
              vec3 p = uEye + dir * (t + stride * jitter);
              float a = 1.0 - exp(-bank(p) * stride * 0.0165);
              glow += trans * a * lit * (0.82 + 0.3 * smoothstep(5.0, 70.0, p.y));
              trans *= 1.0 - a;
              t = next;
            }
            air = vec4(glow, trans);
          }
          #if SHAFTS > 0
          if (uSunScreen.z > 0.0) {
            vec2 stepUv = (uSunScreen.xy - vUv) / float(SHAFTS) * 0.92, uv = vUv + stepUv * jitter;
            float shaft = 0.0, w = 1.0, total = 0.0;
            for (int i = 0; i < SHAFTS; i++) {
              vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
              // Off-screen samples count as open sky so shafts do not pop at the frame edge.
              shaft += mix(0.7, step(0.99999, texture2D(tDepth, clamp(uv, 0.0, 1.0)).r), inside.x * inside.y) * w;
              total += w; w *= 0.95; uv += stepUv;
            }
            shaft = shaft / total;
            air.rgb += vec3(1.0, 0.76, 0.48) * shaft * pow(s, 3.5) * uSunScreen.z * 0.24 * smoothstep(-20.0, 160.0, dist);
          }
          #endif
          gl_FragColor = air;
        }`,
    });
    const blendMaterial = new ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tColor: { value: this.scene.texture }, tDepth: { value: this.scene.depthTexture }, tAir: { value: this.air.texture } },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tColor, tDepth, tAir;
        float metres(vec2 uv) { return 0.1 / max(1.0 - texture2D(tDepth, uv).r, 4e-5); }
        void main() {
          // Depth-aware blur removes the march jitter without haloes on silhouettes.
          vec2 px = 1.0 / vec2(textureSize(tAir, 0));
          float here = metres(vUv), total = 0.0;
          vec4 air = vec4(0.0);
          for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
            vec2 uv = vUv + vec2(i, j) * px;
            float w = exp(-abs(metres(uv) - here) / (here * 0.12)) * exp(-float(i * i + j * j) * 0.16) + 1e-4;
            air += texture2D(tAir, uv) * w;
            total += w;
          }
          air /= total;
          gl_FragColor = vec4(texture2D(tColor, vUv).rgb * air.a + air.rgb, 1.0);
        }`,
    });
    this.gradeMaterial = new ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tColor: { value: this.mixed.texture } },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tColor;
        vec3 fit(vec3 v) { return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081); }
        vec3 aces(vec3 c) {
          const mat3 a = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
          const mat3 b = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
          return clamp(b * fit(a * c), 0.0, 1.0);
        }
        void main() {
          vec3 c = texture2D(tColor, vUv).rgb * 1.5;
          c = aces(c);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, 1.10);
          c += mix(vec3(-0.004, 0.006, 0.010), vec3(0.014, 0.004, -0.012), smoothstep(0.05, 0.7, l));
          vec2 q = vUv - 0.5;
          c *= 1.0 - dot(q, q) * 0.42;
          c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
          c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.mist = new FullScreenQuad(this.mistMaterial);
    this.blend = new FullScreenQuad(blendMaterial);
    this.grade = new FullScreenQuad(this.gradeMaterial);
  }

  /** Compiles what `target` needs without stalling, lit as in `scene`. */
  async prepare(target: Object3D, camera: PerspectiveCamera, scene?: Scene): Promise<void> {
    const before = this.renderer.getRenderTarget();
    // Programs differ by render target, so the one used for drawing has to be set.
    this.renderer.setRenderTarget(this.scene);
    const compiled = this.renderer.compileAsync(target, camera, scene);
    this.renderer.setRenderTarget(before);
    await compiled;
  }

  resize(): void {
    const { x, y } = this.renderer.getDrawingBufferSize(this.size);
    this.scene.setSize(x, y);
    this.air.setSize(x >> 1, y >> 1);
    this.mixed.setSize(x, y);
    this.bloom?.setSize(x, y);
  }

  render(scene: Scene, camera: PerspectiveCamera, dt: number): void {
    const { renderer } = this, u = this.mistMaterial.uniforms;
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);

    u.uInverse.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    u.uEye.value.copy(camera.position);
    const toSun = this.sunScreen.copy(SUN).transformDirection(camera.matrixWorldInverse).z;
    this.sunScreen.copy(camera.position).addScaledVector(SUN, 1000).project(camera).multiplyScalar(0.5).addScalar(0.5);
    this.sunScreen.z = Math.max(0, Math.min(1, -toSun * 2.5));
    renderer.setRenderTarget(this.air);
    this.mist.render(renderer);
    renderer.setRenderTarget(this.mixed);
    this.blend.render(renderer);
    this.bloom?.render(renderer, this.scene, this.mixed, dt, false);
    renderer.setRenderTarget(null);
    this.grade.render(renderer);
  }
}
