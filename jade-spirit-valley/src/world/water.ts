import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, PlaneGeometry,
  ShaderMaterial, UniformsLib, UniformsUtils, Vector2, Vector3, type IUniform,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { Assets } from '../core/assets.ts';
import type { Quality } from '../core/quality.ts';
import { ATMOSPHERE_GLSL, SUN_COLOR } from '../render/atmosphere.ts';
import { time } from '../render/surface.ts';
import { HEIGHT_RES, WORLD_SIZE } from '../shared/layout.ts';

const WATER_FRAGMENT = /* glsl */ `
#include <common>
varying vec4 vMirror;
varying vec3 vWorldPos;
uniform sampler2D tDiffuse, tHeight, tWaterN, tNoise;
uniform float uTime, uMirror;
uniform vec3 color, uSun;
${ATMOSPHERE_GLSL}
float bed(vec2 xz) {
  vec2 g = (xz / ${WORLD_SIZE.toFixed(1)} + 0.5) * ${(HEIGHT_RES - 1).toFixed(1)};
  vec2 i = floor(g), f = g - i;
  ivec2 p = ivec2(i);
  float a = texelFetch(tHeight, p, 0).r, b = texelFetch(tHeight, p + ivec2(1, 0), 0).r, c = texelFetch(tHeight, p + ivec2(0, 1), 0).r, d = texelFetch(tHeight, p + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  vec3 eye = cameraPosition - vWorldPos;
  float dist = length(eye);
  vec3 v = eye / dist;
  vec2 p = vWorldPos.xz;
  float depth = max(-bed(p), 0.0);
  vec2 flow = vec2(0.02, 0.05) * uTime;
  vec3 n1 = texture2D(tWaterN, p * 0.055 + flow).xyz * 2.0 - 1.0, n2 = texture2D(tWaterN, p * vec2(0.21, 0.17) - flow * 1.3).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(tWaterN, p * 0.011 + flow * 0.12).xyz * 2.0 - 1.0;
  vec2 slope = (n1.xy * 0.55 + n2.xy * 0.45 * exp(-dist * 0.02) + n3.xy * 0.5) * mix(0.35, 1.0, smoothstep(0.0, 0.8, depth));
  vec3 n = normalize(vec3(slope.x * 0.11, 1.0, slope.y * 0.11));
  float fresnel = 0.025 + 0.975 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  fresnel = clamp(fresnel * 0.92 + 0.035, 0.0, 0.93);

  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  vec3 skyRef = mix(valleyHaze(r), vec3(0.075, 0.20, 0.42), smoothstep(0.02, 0.62, r.y) * 0.9);
  vec2 muv = vMirror.xy / vMirror.w + slope * vec2(0.022, 0.05) / (1.0 + dist * 0.012);
  vec3 mirror = mix(skyRef * vec3(0.60, 0.74, 0.78), texture2D(tDiffuse, muv).rgb, uMirror);

  vec3 body = mix(vec3(0.060, 0.170, 0.135), vec3(0.008, 0.062, 0.062), 1.0 - exp(-depth * 0.8));
  float murk = 1.0 - exp(-depth * 0.95);
  float spec = pow(max(dot(n, normalize(v + VALLEY_SUN)), 0.0), 900.0) * 9.0;

  float edge = texture2D(tNoise, p * 0.35 + slope * 0.03 + uTime * 0.01).r * 0.6 + texture2D(tNoise, p * 1.3 - uTime * 0.02).g * 0.4;
  float foam = smoothstep(0.17, 0.02, depth + (edge - 0.5) * 0.18) * smoothstep(0.42, 0.62, edge) * 0.55;

  float alpha = mix(murk, 1.0, fresnel);
  vec3 c = mix(body * murk, mirror, fresnel) / max(alpha, 1e-3) + uSun * spec;
  alpha *= smoothstep(0.0, 0.05, depth);
  c = mix(c, vec3(0.72, 0.78, 0.76), foam);
  alpha = max(alpha, foam);
  c = valleyFog(c, vWorldPos, cameraPosition);
  gl_FragColor = vec4(c * color, alpha);
}`;

const WATER_VERTEX = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vMirror;
varying vec3 vWorldPos;
void main() {
  vMirror = textureMatrix * vec4(position, 1.0);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorldPos = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** Lake and river surface at y = 0; the terrain itself cuts the shoreline. */
export function createWater(assets: Assets, quality: Quality, size: Vector2): Mesh {
  const shader = {
    name: 'ValleyWater',
    uniforms: {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: new Matrix4() },
      tHeight: { value: null }, tWaterN: { value: null }, tNoise: { value: null }, uTime: { value: 0 }, uMirror: { value: 0 }, uSun: { value: new Vector3() },
    },
    vertexShader: WATER_VERTEX, fragmentShader: WATER_FRAGMENT,
  };
  const geometry = new PlaneGeometry(WORLD_SIZE, WORLD_SIZE);
  const bind = (material: ShaderMaterial) => {
    const u = material.uniforms as Record<string, IUniform>;
    u.tHeight.value = assets.heightMap; u.tWaterN.value = assets.textures.waterN; u.tNoise.value = assets.textures.noise;
    u.uTime = time; u.uMirror.value = quality.reflection > 0 ? 1 : 0;
    u.uSun.value.set(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b);
    material.transparent = true;
  };
  let mesh: Mesh;
  if (quality.reflection > 0) {
    const mirror = new Reflector(geometry, {
      shader, color: 0xffffff, multisample: 0, clipBias: 0.02,
      textureWidth: Math.round(size.x * quality.reflection), textureHeight: Math.round(size.y * quality.reflection),
    });
    bind(mirror.material as ShaderMaterial);
    // Reflector clones the viewer's layers; drop layer 1 so grass and flowers are not drawn twice.
    const reflect = mirror.onBeforeRender;
    mirror.onBeforeRender = (renderer, scene, camera, ...rest) => {
      camera.layers.disable(1);
      reflect.call(mirror, renderer, scene, camera, ...rest);
      camera.layers.enable(1);
    };
    mesh = mirror;
  } else {
    const material = new ShaderMaterial({ ...shader, uniforms: UniformsUtils.clone(shader.uniforms) });
    material.uniforms.color.value = new Color(1, 1, 1);
    bind(material);
    mesh = new Mesh(geometry, material);
  }
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}

export interface StreamPath { points: Vector3[]; width: number; /** Sideways axis; derived from the path when omitted. */ side?: Vector3; layers?: number }

/** Flowing ribbon: glassy on the flat, white where it falls. */
function ribbon(path: StreamPath, layer: number): BufferGeometry {
  const { points } = path, ACROSS = 8, pos: number[] = [], uv: number[] = [], data: number[] = [], index: number[] = [];
  const dir = new Vector3(), side = new Vector3(), p = new Vector3(), out = new Vector3();
  let run = 0;
  points.forEach((c, i) => {
    dir.subVectors(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]);
    const steep = Math.min(1, Math.max(0, -dir.y / (dir.length() || 1)));
    if (path.side) side.copy(path.side); else side.set(-dir.z, 0, dir.x).normalize();
    out.set(side.z, 0, -side.x);
    if (i) run += c.distanceTo(points[i - 1]);
    const k = i / (points.length - 1), w = path.width * (0.82 + 0.3 * k + 0.12 * Math.sin(run * 0.9 + layer));
    for (let a = 0; a <= ACROSS; a++) {
      const s = a / ACROSS - 0.5, bulge = steep * (1 - 4 * s * s) * path.width * 0.09 + layer * steep * path.width * 0.05;
      p.copy(c).addScaledVector(side, s * w).addScaledVector(out, bulge);
      p.y += (1 - steep) * 0.03 * layer;
      pos.push(p.x, p.y, p.z); uv.push(s + 0.5, run); data.push(steep, k);
    }
    if (!i) return;
    const r = ACROSS + 1, b = i * r;
    for (let a = 0; a < ACROSS; a++) index.push(b - r + a, b - r + a + 1, b + a, b + a, b - r + a + 1, b + a + 1);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('data', new BufferAttribute(new Float32Array(data), 2));
  g.setIndex(index);
  return g;
}

export function createStreams(assets: Assets, paths: StreamPath[]): Group {
  const group = new Group();
  for (const path of paths) for (let layer = 0; layer < (path.layers ?? 2); layer++) {
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, fog: true,
      uniforms: {
        ...UniformsUtils.clone(UniformsLib.fog), tNoise: { value: assets.textures.noise }, uTime: time,
        uWidth: { value: path.width }, uLayer: { value: layer }, uSun: { value: SUN_COLOR },
      },
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        attribute vec2 data;
        varying vec2 vUv; varying vec2 vData;
        void main() {
          vUv = uv; vData = data;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <fog_pars_fragment>
        varying vec2 vUv; varying vec2 vData;
        uniform sampler2D tNoise; uniform float uTime, uWidth, uLayer; uniform vec3 uSun;
        void main() {
          float steep = smoothstep(0.12, 0.55, vData.x), scale = mix(1.0, 0.35, smoothstep(5.0, 9.0, uWidth));
          float speed = mix(1.3, 5.2, steep), x = vUv.x * uWidth * scale + uLayer * 0.37;
          float a = texture2D(tNoise, vec2(x * 0.62, (vUv.y * 0.75 - uTime * speed) * 0.045 * scale)).r;
          float b = texture2D(tNoise, vec2(x * 1.55 + 0.3, (vUv.y - uTime * speed * 1.25) * 0.085 * scale)).g;
          float c = texture2D(tNoise, vec2(x * 0.5, (vUv.y - uTime * speed * 0.8) * 0.32 * scale)).r;
          float strands = a * 0.5 + b * 0.5;
          float edge = smoothstep(0.0, 0.2, vUv.x + (a - 0.5) * 0.22) * smoothstep(1.0, 0.8, vUv.x + (b - 0.5) * 0.22);
          float white = mix(smoothstep(0.62, 0.86, c * 0.6 + b * 0.4) * 0.55, smoothstep(0.22, 0.72, strands), steep);
          vec3 tint = mix(vec3(0.05, 0.13, 0.11), vec3(0.80, 0.88, 0.92) * (0.72 + 0.4 * a), white);
          float alpha = mix(0.42 + white * 0.45, 0.16 + white * 0.84, steep) * edge;
          alpha *= smoothstep(0.0, 0.02, vData.y) * smoothstep(1.0, 0.97, vData.y) * (1.0 - uLayer * 0.35);
          gl_FragColor = vec4(tint + uSun * white * 0.12, alpha);
          #include <fog_fragment>
        }`,
    });
    const mesh = new Mesh(ribbon(path, layer), material);
    mesh.renderOrder = 2 + layer;
    group.add(mesh);
  }
  return group;
}

/** Drifting spray billboards at the foot of each fall: xyz + size. */
export function createSpray(assets: Assets, sources: { at: Vector3; size: number }[]): Mesh {
  const EACH = 12, g = new InstancedBufferGeometry(), quad = new PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('uv', quad.getAttribute('uv'));
  const origin: number[] = [], seed: number[] = [];
  sources.forEach((s, k) => {
    for (let i = 0; i < EACH; i++) { origin.push(s.at.x, s.at.y, s.at.z, s.size); seed.push(i / EACH + k * 0.137); }
  });
  g.setAttribute('origin', new InstancedBufferAttribute(new Float32Array(origin), 4));
  g.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(seed), 1));
  const mesh = new Mesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), tNoise: { value: assets.textures.noise }, uTime: time },
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec4 origin; attribute float seed;
      uniform float uTime;
      varying vec2 vUv; varying float vLife; varying float vSeed;
      void main() {
        float life = fract(uTime * 0.11 + seed), a = seed * 61.7;
        vUv = uv; vLife = life; vSeed = seed;
        vec3 c = origin.xyz + vec3(cos(a), 0.0, sin(a)) * origin.w * (0.15 + 0.45 * life) + vec3(0.25 * life, 0.12 + 0.55 * life, 0.0) * origin.w;
        vec4 mvPosition = viewMatrix * vec4(c, 1.0);
        mvPosition.xy += position.xy * origin.w * (0.7 + 1.1 * life);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D tNoise; uniform float uTime;
      varying vec2 vUv; varying float vLife; varying float vSeed;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float n = texture2D(tNoise, vUv * 0.35 + vSeed + uTime * 0.012).r;
        float a = smoothstep(1.0, 0.1, d + (n - 0.5) * 0.7) * sin(vLife * PI) * 0.12;
        gl_FragColor = vec4(vec3(0.82, 0.88, 0.90), a);
        #include <fog_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}
