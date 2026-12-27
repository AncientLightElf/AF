import { Color, FogExp2, ShaderChunk, Vector3 } from 'three';
import { SUN_DIR } from '../shared/layout.ts';

export const SUN = new Vector3(...SUN_DIR).normalize();
export const SUN_COLOR = new Color(1.0, 0.83, 0.62);

const v3 = (v: Vector3) => `vec3(${v.toArray().map((n) => n.toFixed(5)).join(',')})`;

/** Sky radiance and aerial perspective share one model so distant ridges melt into the horizon. */
export const ATMOSPHERE_GLSL = /* glsl */ `
const vec3 VALLEY_SUN = ${v3(SUN)};
vec3 valleyHaze(vec3 dir) {
  float s = max(dot(dir, VALLEY_SUN), 0.0);
  vec3 cool = mix(vec3(0.40, 0.55, 0.70), vec3(0.30, 0.46, 0.66), smoothstep(0.0, 0.35, dir.y));
  float flat_ = max(dot(normalize(dir.xz + 1e-4), normalize(VALLEY_SUN.xz)), 0.0);
  return cool + vec3(0.62, 0.40, 0.18) * pow(flat_, 3.0) * exp(-max(dir.y, 0.0) * 2.6) * 0.95 + vec3(1.0, 0.72, 0.42) * pow(s, 14.0) * 0.5;
}
vec3 valleyFog(vec3 color, vec3 world, vec3 eye) {
  vec3 ray = world - eye;
  float dist = length(ray), dy = ray.y;
  float falloff = 0.016;
  float k = falloff * dy;
  float column = abs(k) > 1e-3 ? (1.0 - exp(-k)) / k : 1.0;
  float depth = dist * (0.00042 + 0.00145 * exp(-falloff * max(eye.y, -4.0)) * column);
  float amount = 1.0 - exp(-depth * smoothstep(8.0, 120.0, dist));
  return mix(color, valleyHaze(ray / max(dist, 1e-3)), amount);
}
`;

/** Replaces three's fog chunks. Call before any material compiles. */
export function installFog(): FogExp2 {
  ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogWorld;\n#endif';
  ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogWorld = cameraPosition + mvPosition.xyz * mat3(viewMatrix);\n#endif';
  ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vFogWorld;\n${ATMOSPHERE_GLSL}\n#endif`;
  ShaderChunk.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = valleyFog(gl_FragColor.rgb, vFogWorld, cameraPosition);\n#endif';
  return new FogExp2(0xffffff, 0.001);
}
