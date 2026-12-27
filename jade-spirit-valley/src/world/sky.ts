import { BackSide, Color, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture, type WebGLRenderer } from 'three';
import { ATMOSPHERE_GLSL } from '../render/atmosphere.ts';
import { time } from '../render/surface.ts';

export class Sky extends Mesh<SphereGeometry, ShaderMaterial> {
  constructor(noise: Texture) {
    super(new SphereGeometry(1, 48, 32), new ShaderMaterial({
      side: BackSide, depthWrite: false, depthTest: true, fog: false,
      uniforms: { tNoise: { value: noise }, uTime: time },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0);
          gl_Position = p.xyww;
          gl_Position.z = p.w * 0.999999;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform sampler2D tNoise;
        uniform float uTime;
        ${ATMOSPHERE_GLSL}
        float cloud(vec2 p) {
          vec2 w = vec2(texture2D(tNoise, p * 0.31).r, texture2D(tNoise, p * 0.27 + 0.4).g) - 0.5;
          p += w * 0.16;
          return texture2D(tNoise, p).r * 0.62 + texture2D(tNoise, p * 2.7 + 0.2).g * 0.28 + texture2D(tNoise, p * vec2(6.1, 7.3)).r * 0.14;
        }
        void main() {
          vec3 d = normalize(vDir);
          float up = max(d.y, 0.0), s = max(dot(d, VALLEY_SUN), 0.0);
          vec3 c = mix(valleyHaze(d), vec3(0.075, 0.20, 0.42), smoothstep(0.02, 0.62, up) * 0.93);
          c += vec3(1.0, 0.74, 0.46) * (pow(s, 6.0) * 0.42 + pow(s, 48.0) * 0.8) + vec3(1.0, 0.86, 0.66) * smoothstep(0.99955, 0.9998, s) * 34.0;
          vec2 p = d.xz / (up + 0.17) * vec2(0.085, 0.13) + uTime * vec2(0.00035, 0.00012);
          float n = cloud(p), lit = cloud(p + VALLEY_SUN.xz * 0.018);
          float cover = smoothstep(0.50, 0.80, n + pow(s, 2.0) * 0.10) * smoothstep(0.015, 0.18, up);
          vec3 cc = mix(vec3(0.52, 0.60, 0.70), vec3(1.10, 0.98, 0.86), clamp((n - lit) * 3.2 + 0.62, 0.0, 1.0));
          cc += vec3(1.0, 0.66, 0.36) * pow(s, 4.0) * 0.75;
          c = mix(c, cc, cover * 0.82);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.frustumCulled = false;
    this.renderOrder = -10;
  }

  /** Image-based light from the sky with a mossy ground bounce. */
  environment(renderer: WebGLRenderer): Texture {
    const probe = new Scene();
    const sky = this.clone();
    const ground = new Mesh(new PlaneGeometry(400, 400), new MeshBasicMaterial({ color: new Color(0.085, 0.105, 0.05) }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -3;
    probe.add(sky, ground);
    const pmrem = new PMREMGenerator(renderer);
    const { texture } = pmrem.fromScene(probe, 0.02, 0.1, 500);
    pmrem.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    return texture;
  }
}
