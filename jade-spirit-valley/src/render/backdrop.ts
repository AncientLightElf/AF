import { AlwaysDepth, Mesh, PlaneGeometry, ShaderMaterial, Vector2, type Texture } from 'three';

/** Painted scenery filling the view behind the menu portrait. */
export class Backdrop extends Mesh<PlaneGeometry, ShaderMaterial> {
  constructor(map: Texture) {
    super(new PlaneGeometry(2, 2), new ShaderMaterial({
      depthFunc: AlwaysDepth,
      uniforms: { tMap: { value: map }, uCover: { value: new Vector2(1, 1) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        uniform vec2 uCover;
        // Depth of a surface 30 m away: in front of the mist, behind the character.
        void main() { vUv = (uv - 0.5) * uCover + 0.5; gl_Position = vec4(position.xy, 0.9933, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tMap;
        const mat3 A = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
        const mat3 B = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
        // Undoes the tone curve of the pipeline, so the painting keeps its own colours.
        void main() {
          vec3 y = clamp(inverse(B) * texture2D(tMap, vUv).rgb, 0.0005, 0.93);
          vec3 a = 1.0 - 0.983729 * y, b = 0.0245786 - 0.4329510 * y, c = -0.000090537 - 0.238081 * y;
          vec3 v = (-b + sqrt(b * b - 4.0 * a * c)) / (2.0 * a);
          gl_FragColor = vec4(max(inverse(A) * v, 0.0) / 1.5, 1.0);
        }`,
    }));
    this.frustumCulled = false;
    this.renderOrder = -1;
  }

  /** Scales the painting to cover a viewport of this aspect ratio. */
  fit(aspect: number): void {
    const { width, height } = this.material.uniforms.tMap.value.image, own = width / height;
    this.material.uniforms.uCover.value.set(Math.min(1, aspect / own), Math.min(1, own / aspect));
  }
}
