import { MeshStandardMaterial, Vector2, Vector3, type IUniform, type WebGLProgramParametersWithUniforms } from 'three';
import type { Assets } from '../core/assets.ts';
import { WORLD_SIZE, ZONES, type Biome } from '../shared/layout.ts';

export const time: IUniform<number> = { value: 0 };

export function patch(material: MeshStandardMaterial, key: string, edit: (s: WebGLProgramParametersWithUniforms) => void): MeshStandardMaterial {
  material.onBeforeCompile = edit;
  material.customProgramCacheKey = () => key;
  return material;
}

/** Fails loudly when a three.js upgrade moves a hook, instead of silently losing the effect. */
export function inject(source: string, hook: string, code: string): string {
  if (!source.includes(hook)) throw new Error(`Shader hook missing: ${hook}`);
  return source.replace(hook, code);
}

const WORLD_VERTEX = /* glsl */ `
#include <fog_vertex>
{
  vec4 wp = vec4(transformed, 1.0);
  vec3 wn = objectNormal;
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
    mat3 im = mat3(instanceMatrix);
    wn /= vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]));
    wn = im * wn;
  #endif
  vWorld = (modelMatrix * wp).xyz;
  vWorldN = normalize(mat3(modelMatrix) * wn);
}`;

const LAYERS_GLSL = /* glsl */ `
varying vec3 vWorld;
varying vec3 vWorldN;
uniform sampler2D tRock, tRockN, tLichen, tMoss, tNoise;
vec3 gNormal;
float gRough;

vec3 triWeights(vec3 n) { vec3 w = pow(abs(n), vec3(5.0)); return w / (w.x + w.y + w.z); }
vec3 tri(sampler2D t, vec3 p, vec3 w) { return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }
vec3 triNormal(sampler2D t, vec3 p, vec3 w, vec3 n, float k) {
  vec3 x = texture2D(t, p.zy).xyz * 2.0 - 1.0, y = texture2D(t, p.xz).xyz * 2.0 - 1.0, z = texture2D(t, p.xy).xyz * 2.0 - 1.0;
  return normalize(n + k * (vec3(0.0, x.y, x.x) * w.x + vec3(y.x, 0.0, y.y) * w.y + vec3(z.x, z.y, 0.0) * w.z));
}
float luma(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }

vec3 rockSurface(vec3 p, vec3 n, float dist, out vec3 nn) {
  vec3 w = triWeights(n);
  float near_ = 1.0 - smoothstep(18.0, 70.0, dist), far_ = smoothstep(60.0, 260.0, dist);
  vec3 big = tri(tRock, p * vec3(0.045, 0.028, 0.045), w), mid = tri(tRock, p * 0.17, w), fine = tri(tRock, p * 0.62, w);
  float l = luma(big) * 0.9 + luma(mid) * 1.1 + mix(0.16, luma(fine), near_) * 0.9;
  float streak = texture2D(tNoise, vec2((p.x + p.z * 0.83) * 0.021, p.y * 0.0035)).r;
  float stain = texture2D(tNoise, vec2((p.x - p.z * 0.71) * 0.05, p.y * 0.006 + 0.37)).g;
  float exposed = smoothstep(0.52, 0.78, streak) * smoothstep(0.45, 0.1, n.y);
  vec3 cool = vec3(0.60, 0.63, 0.64), warm = vec3(1.12, 0.82, 0.58);
  vec3 c = l * mix(cool, warm, exposed) * mix(0.95, 1.3, exposed);
  c *= mix(1.0, 0.42, smoothstep(0.55, 0.85, stain) * (1.0 - exposed));
  nn = triNormal(tRockN, p * 0.05, w, n, 0.75 + far_ * 0.6);
  nn = triNormal(tRockN, p * 0.17, w, nn, 0.7 * (1.0 - far_));
  nn = triNormal(tRockN, p * 0.62, w, nn, 0.7 * near_);
  return c;
}
/** Moss, lichen and hanging greenery gathered on ledges. */
vec3 overgrow(vec3 c, vec3 p, vec3 n, inout vec3 nn, float amount, float dist) {
  float patchy = texture2D(tNoise, p.xz * 0.06 + p.y * 0.03).r * 0.5 + texture2D(tNoise, p.xz * 0.31).g * 0.5;
  float ledge = smoothstep(0.38, 0.72, mix(n.y, nn.y, 0.55) + (patchy - 0.5) * 0.75) * amount;
  vec3 moss = tri(tMoss, p * 0.33, triWeights(n));
  float m = luma(moss);
  vec3 green = mix(vec3(0.085, 0.155, 0.030), vec3(0.23, 0.31, 0.055), patchy) * (0.45 + m * 2.2);
  green = mix(green, vec3(0.055, 0.095, 0.035) * (0.6 + patchy), smoothstep(60.0, 260.0, dist) * 0.75);
  nn = normalize(mix(nn, n, ledge * 0.4));
  return mix(c, green, ledge);
}
`;

const NORMAL_HOOK = '#include <normal_fragment_maps>';
const NORMAL_CODE = 'normal = normalize((viewMatrix * vec4(gNormal, 0.0)).xyz);';

function addLayers(s: WebGLProgramParametersWithUniforms, a: Assets, extra: string, surface: string): void {
  const t = a.textures;
  Object.assign(s.uniforms, {
    tRock: { value: t.rock }, tRockN: { value: t.rockN }, tLichen: { value: t.lichen }, tMoss: { value: t.moss }, tNoise: { value: t.noise }, uTime: time,
  });
  s.vertexShader = inject('varying vec3 vWorld;\nvarying vec3 vWorldN;\n' + s.vertexShader, '#include <fog_vertex>', WORLD_VERTEX);
  let f = inject(s.fragmentShader, '#include <common>', `#include <common>\n${LAYERS_GLSL}\n${extra}`);
  f = inject(f, '#include <color_fragment>', surface);
  f = inject(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;');
  s.fragmentShader = inject(f, NORMAL_HOOK, NORMAL_CODE);
}

/** Triplanar rock for cliffs and boulders; vertex colour holds baked occlusion. */
export function rockMaterial(assets: Assets, moss: number): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  return patch(m, `rock${moss}`, (s) => addLayers(s, assets, '', /* glsl */ `
    {
      vec3 n = normalize(vWorldN);
      float dist = distance(vWorld, cameraPosition);
      vec3 c = rockSurface(vWorld, n, dist, gNormal);
      float ao = vColor.r;
      c = mix(c, c * luma(tri(tLichen, vWorld * 0.4, triWeights(n))) * 3.6, 0.45 * (1.0 - smoothstep(30.0, 90.0, dist)));
      c = overgrow(c, vWorld, n, gNormal, ${moss.toFixed(2)}, dist);
      float wet = 1.0 - smoothstep(0.02, 0.45, vWorld.y + (texture2D(tNoise, vWorld.xz * 0.2).r - 0.5) * 0.3);
      c *= mix(1.0, 0.42, wet);
      gRough = mix(0.93, 0.32, wet);
      diffuseColor.rgb = diffuse * c * mix(0.32, 1.08, ao);
    }`));
}

const zone = (biome: Biome) => { const { x, z, r } = ZONES.find((k) => k.biome === biome)!; return { value: new Vector3(x, z, r) }; };

export function terrainMaterial(assets: Assets): MeshStandardMaterial {
  const t = assets.textures;
  const m = new MeshStandardMaterial({ roughness: 1 });
  return patch(m, 'terrain', (s) => {
    Object.assign(s.uniforms, {
      tGrass: { value: t.grass }, tGrassN: { value: t.grassN }, tDirt: { value: t.dirt }, tDirtN: { value: t.dirtN },
      tWaterN: { value: t.waterN }, tMask: { value: assets.maskMap }, uWorld: { value: new Vector2(WORLD_SIZE, 1 / WORLD_SIZE) },
      uVolcano: zone('volcano'), uFrost: zone('frost'), uQuarry: zone('quarry'), uGrotto: zone('grotto'), uRuins: zone('ruins'), uBeach: { value: new Vector3(-190, 62, 58) },
    });
    addLayers(s, assets, 'uniform sampler2D tGrass, tGrassN, tDirt, tDirtN, tMask, tWaterN;\nuniform vec2 uWorld;\nuniform float uTime;\nuniform vec3 uVolcano, uFrost, uQuarry, uGrotto, uRuins, uBeach;\nvec3 gGlow = vec3(0.0);\nfloat zoneAt(vec3 z, vec2 p, float rough) { return smoothstep(0.0, 9.0, z.z - distance(p, z.xy) + (rough - 0.5) * 14.0); }', /* glsl */ `
    {
      vec3 n = normalize(vWorldN);
      float dist = distance(vWorld, cameraPosition);
      vec4 mask = texture2D(tMask, vWorld.xz * uWorld.y + 0.5);
      float a = texture2D(tNoise, vWorld.xz * 0.013).r, b = texture2D(tNoise, vWorld.xz * 0.11).g;
      vec2 uv = vWorld.xz;

      vec3 g1 = texture2D(tGrass, uv * 0.42).rgb, g2 = texture2D(tMoss, uv * 0.09).rgb, g3 = texture2D(tMoss, uv * 0.31).rgb;
      vec3 meadow = mix(vec3(0.115, 0.175, 0.032), vec3(0.30, 0.34, 0.065), smoothstep(0.3, 0.75, a * 0.6 + b * 0.4));
      vec3 grass = meadow * (0.35 + luma(g1) * 5.0 + luma(g3) * 0.8) * (0.7 + luma(g2));
      vec3 gn = texture2D(tGrassN, uv * 0.42).xyz * 2.0 - 1.0;
      vec3 grassN = normalize(n + vec3(gn.x, 0.0, gn.y) * 0.8);

      vec3 rockN;
      vec3 rock = rockSurface(vWorld, n, dist, rockN) * 0.85;
      rock = overgrow(rock, vWorld, n, rockN, 1.0, dist);

      vec3 dirt = texture2D(tDirt, uv * 0.36).rgb * vec3(0.66, 0.64, 0.58) * (0.7 + b * 0.5);
      vec3 dn = texture2D(tDirtN, uv * 0.36).xyz * 2.0 - 1.0;
      vec3 dirtN = normalize(n + vec3(dn.x, 0.0, dn.y));

      float steep = smoothstep(0.80, 0.66, n.y + (b - 0.5) * 0.22);
      vec3 c = mix(grass, rock, steep);
      gNormal = normalize(mix(grassN, rockN, steep));
      gRough = 0.94;
      float trail = smoothstep(0.35, 0.65, mask.r + (b - 0.5) * 0.45) * (1.0 - steep * 0.6);
      c = mix(c, dirt, trail);
      gNormal = normalize(mix(gNormal, dirtN, trail));

      // Regions: gravel, crystal dust, flagstones, basalt with glowing cracks, snow.
      float patchy = b * 0.6 + a * 0.4;
      float quarry = zoneAt(uQuarry, uv, patchy), grotto = zoneAt(uGrotto, uv, patchy), ruins = zoneAt(uRuins, uv, patchy), volcano = zoneAt(uVolcano, uv, patchy), frost = zoneAt(uFrost, uv, patchy);
      vec3 gravel = texture2D(tLichen, uv * 0.5).rgb * vec3(0.60, 0.56, 0.50) * (0.5 + luma(texture2D(tRock, uv * 0.8).rgb) * 2.0);
      c = mix(c, gravel, quarry * 0.85);
      c = mix(c, gravel * vec3(0.72, 0.80, 1.15), grotto * 0.8);
      vec2 flag = uv * 0.55, cell = fract(flag + vec2(0.5 * mod(floor(flag.y), 2.0), 0.0));
      float joint = smoothstep(0.0, 0.05, min(min(cell.x, 1.0 - cell.x), min(cell.y, 1.0 - cell.y)));
      c = mix(c, mix(c, gravel * vec3(1.0, 1.02, 0.95) * mix(0.45, 1.1, joint), step(0.36, b)), ruins * 0.85);
      if (volcano > 0.0) {
        float crack = abs(texture2D(tNoise, uv * 0.021).r - 0.5) + abs(texture2D(tNoise, uv * 0.083).g - 0.5) * 0.45;
        float seam = smoothstep(0.045, 0.004, crack) * smoothstep(0.55, 1.0, volcano) * (1.0 - steep);
        c = mix(c, vec3(0.038, 0.034, 0.036) * (0.5 + luma(texture2D(tRock, uv * 0.42).rgb) * 3.4), volcano);
        gNormal = normalize(mix(gNormal, rockN, volcano * 0.8));
        gRough = mix(gRough, 0.62, volcano);
        gGlow = vec3(3.2, 0.62, 0.08) * seam * (0.55 + 0.45 * sin(uTime * 0.7 + uv.x * 0.3 + uv.y * 0.21));
      }
      float snow = frost * smoothstep(0.45, 0.8, n.y);
      c = mix(c, vec3(0.70, 0.79, 0.90) * (0.86 + 0.2 * b), snow);
      gNormal = normalize(mix(gNormal, normalize(n + vec3(dn.x, 0.0, dn.y) * 0.25), snow));
      gRough = mix(gRough, 0.55, snow);

      // Pebbled shore and lake bed.
      float shore = 1.0 - smoothstep(0.12, 0.75, vWorld.y + (b - 0.5) * 0.7);
      vec3 pebble = texture2D(tLichen, uv * 0.55).rgb * vec3(0.62, 0.60, 0.52) * (0.55 + luma(texture2D(tRock, uv * 0.9).rgb) * 2.2);
      c = mix(c, pebble, shore);
      float beach = zoneAt(uBeach, uv, b) * (1.0 - smoothstep(0.75, 1.5, vWorld.y + (b - 0.5) * 0.9));
      c = mix(c, vec3(0.50, 0.40, 0.255) * (0.72 + 0.5 * luma(texture2D(tDirt, uv * 0.5).rgb) + 0.25 * b), beach * 0.92);
      float wet = 1.0 - smoothstep(-0.02, 0.22, vWorld.y);
      c *= mix(1.0, 0.55, wet);
      gRough = mix(gRough, 0.38, wet * step(0.0, vWorld.y + 0.05));
      float under = smoothstep(0.0, -0.4, vWorld.y);
      float ca = texture2D(tWaterN, uv * 0.16 + uTime * 0.012).x, cb = texture2D(tWaterN, uv * 0.19 - uTime * 0.010).y;
      c *= 1.0 + under * smoothstep(0.12, 0.0, abs(ca - cb)) * 0.7;
      diffuseColor.rgb = c * mix(0.62, 1.08, smoothstep(0.75, 0.3, mask.b));
    }`);
    s.fragmentShader = inject(s.fragmentShader, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow;');
  });
}

/** Shared by leaves and grass: light bleeding through thin blades when looking towards the sun. */
export const TRANSLUCENCY = /* glsl */ `
#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  float through = pow(max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0), 3.0);
  reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.0, 0.45) * directionalLights[0].color * (0.05 + 0.07 * through) * THIN;
}
#endif`;

export function foliageMaterial(source: MeshStandardMaterial, sway: number): MeshStandardMaterial {
  const m = source.clone();
  m.vertexColors = true;
  m.alphaToCoverage = true;
  m.alphaTest = 0.38;
  return patch(m, `foliage${sway}`, (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = inject('uniform float uTime;\n' + s.vertexShader, '#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
      {
        vec3 o = instanceMatrix[3].xyz;
        float gust = 0.6 + 0.4 * sin(uTime * 0.45 + o.x * 0.04 + o.z * 0.03);
        float reach = smoothstep(0.0, 7.0, position.y);
        float ph = uTime * 1.5 + dot(o.xz, vec2(0.31, 0.23));
        transformed.xz += vec2(sin(ph), cos(ph * 0.8)) * reach * gust * ${(0.11 * sway).toFixed(3)};
        transformed += normal * sin(uTime * 3.1 + position.x * 2.3 + position.z * 1.9 + ph) * ${(0.025 * sway).toFixed(3)} * gust;
      }
      #endif`);
    let f = inject(s.fragmentShader, '#include <normal_fragment_begin>',
      'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    f = inject(f, '#include <lights_fragment_end>', `${TRANSLUCENCY.replace('THIN', 'vColor.r')}\n// Many small leaves at all angles never shine like one sheet.\nreflectedLight.directSpecular *= 0.16; reflectedLight.indirectSpecular *= 0.4;`);
    s.fragmentShader = f;
  });
}
