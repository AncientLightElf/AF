export interface Quality {
  pixelRatio: number;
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
}

const PRESETS = {
  low: {
    pixelRatio: 0.8, msaa: 0, shadowMap: 1024, shadowRadius: 45, reflection: 0, grassNear: 7000, grassFar: 6000,
    treeLod: [16, 55], treeDensity: 0.5, mistSteps: 7, shafts: false, bloom: false,
  },
  medium: {
    pixelRatio: 1, msaa: 4, shadowMap: 2048, shadowRadius: 60, reflection: 0.35, grassNear: 24000, grassFar: 16000,
    treeLod: [26, 85], treeDensity: 0.8, mistSteps: 14, shafts: true, bloom: true,
  },
  high: {
    pixelRatio: 1.5, msaa: 4, shadowMap: 4096, shadowRadius: 75, reflection: 0.5, grassNear: 44000, grassFar: 30000,
    treeLod: [38, 120], treeDensity: 1, mistSteps: 20, shafts: true, bloom: true,
  },
} satisfies Record<string, Quality>;

export type QualityName = keyof typeof PRESETS;

export function detectQuality(): Quality {
  const asked = new URLSearchParams(location.search).get('quality');
  if (asked && Object.hasOwn(PRESETS, asked)) return PRESETS[asked as QualityName];
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch) return PRESETS.low;
  return (navigator.hardwareConcurrency ?? 4) >= 8 ? PRESETS.high : PRESETS.medium;
}
