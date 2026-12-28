export interface Quality {
  /** Upper limit of the pixel ratio while exploring. */
  pixelRatio: number;
  /** Pixels drawn on the main screen, in millions. */
  portrait: number;
  msaa: number;
  shadowMap: number;
  shadowRadius: number;
  /** Fraction of the drawing buffer used by the water mirror; 0 disables it. */
  reflection: number;
  grassNear: number;
  grassFar: number;
  treeLod: [near: number, mid: number];
  treeDensity: number;
  mistSteps: number;
  shafts: boolean;
  bloom: boolean;
  /** Loads the lighter character models. */
  lite: boolean;
}

const PRESETS = {
  low: {
    pixelRatio: 1.75, portrait: 3.2, msaa: 4, shadowMap: 1024, shadowRadius: 45, reflection: 0, grassNear: 7000, grassFar: 6000,
    treeLod: [16, 55], treeDensity: 0.5, mistSteps: 7, shafts: false, bloom: false, lite: true,
  },
  medium: {
    pixelRatio: 1.25, portrait: 3.7, msaa: 4, shadowMap: 2048, shadowRadius: 60, reflection: 0.35, grassNear: 24000, grassFar: 16000,
    treeLod: [26, 85], treeDensity: 0.8, mistSteps: 14, shafts: true, bloom: true, lite: false,
  },
  high: {
    pixelRatio: 1.5, portrait: 4.5, msaa: 4, shadowMap: 4096, shadowRadius: 75, reflection: 0.5, grassNear: 44000, grassFar: 30000,
    treeLod: [38, 120], treeDensity: 1, mistSteps: 20, shafts: true, bloom: true, lite: false,
  },
} satisfies Record<string, Quality>;

export type QualityName = keyof typeof PRESETS;

export function detectQuality(chosen: 'auto' | QualityName): Quality {
  const asked = new URLSearchParams(location.search).get('quality');
  if (asked && Object.hasOwn(PRESETS, asked)) return PRESETS[asked as QualityName];
  if (chosen !== 'auto') return PRESETS[chosen];
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch) return PRESETS.low;
  return (navigator.hardwareConcurrency ?? 4) >= 8 ? PRESETS.high : PRESETS.medium;
}

/** The main screen is drawn at the display's own sharpness or finer; `effort` below 1 may only spend what lies above twice the layout size. */
export function portraitRatio(quality: Quality, effort: number): number {
  const most = Math.min(3, Math.sqrt((quality.portrait * 1e6) / (innerWidth * innerHeight)), Math.max(2, devicePixelRatio));
  return Math.max(most * effort, Math.min(most, devicePixelRatio, 2));
}

/** While exploring, slow devices lose sharpness only down to one pixel per layout pixel. */
export const playRatio = (quality: Quality, effort: number) => {
  const most = Math.min(devicePixelRatio, quality.pixelRatio);
  return Math.max(most * effort, Math.min(most, 1));
};
