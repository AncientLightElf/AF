import { ShaderChunk, type Material, type MeshStandardMaterial } from 'three';

const LIGHTS = ShaderChunk.lights_physical_pars_fragment;
const DIFFUSE = 'vec3 irradiance = dotNL * directLight.color;';
const SCATTER = /* glsl */ `
  // Light bleeds past the terminator, red furthest, as it does under real skin.
  vec3 reach = vec3(0.42, 0.16, 0.09);
  vec3 soft = clamp((vec3(dot(geometryNormal, directLight.direction)) + reach) / (1.0 + reach), 0.0, 1.0);
  reflectedLight.directDiffuse += max(soft * soft * (1.0 + reach * 0.6) - dotNL, 0.0) * directLight.color * BRDF_Lambert(material.diffuseColor);
  ${DIFFUSE}`;

/** Adds subsurface scattering to materials whose name starts with "skin", and crisper filtering everywhere. */
export function dressMaterial(material: Material): void {
  const { map, normalMap } = material as MeshStandardMaterial;
  for (const t of [map, normalMap]) if (t) t.anisotropy = 8;
  if (!material.name.startsWith('skin')) return;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', () => {
      if (!LIGHTS.includes(DIFFUSE)) throw new Error('Skin shader hook not found');
      return LIGHTS.replace(DIFFUSE, SCATTER);
    });
  };
  material.customProgramCacheKey = () => 'skin-scatter';
}
