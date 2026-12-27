const fract = (v: number) => v - Math.floor(v);

export function hash2(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const GRAD = Array.from({ length: 32 }, (_, i) => [Math.cos((i / 32) * Math.PI * 2), Math.sin((i / 32) * Math.PI * 2)]);

/** Gradient noise, roughly [-1, 1]. */
export function noise2(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const g = (i: number, j: number) => {
    const v = GRAD[Math.floor(hash2(xi + i, yi + j) * 32)];
    return v[0] * (fx - i) + v[1] * (fy - j);
  };
  const u = fade(fx), v = fade(fy);
  return lerp(lerp(g(0, 0), g(1, 0), u), lerp(g(0, 1), g(1, 1), u), v) * 1.5;
}

export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(fract(x)), v = fade(fract(y)), w = fade(fract(z));
  const plane = (k: number) =>
    lerp(
      lerp(hash3(xi, yi, k), hash3(xi + 1, yi, k), u),
      lerp(hash3(xi, yi + 1, k), hash3(xi + 1, yi + 1, k), u),
      v,
    );
  return lerp(plane(zi), plane(zi + 1), w) * 2 - 1;
}

export function fbm2(x: number, y: number, octaves: number): number {
  let sum = 0, amp = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x, y) * amp;
    const nx = x * 1.62 - y * 1.18 + 17.3;
    y = x * 1.18 + y * 1.62 + 9.1;
    x = nx;
    amp *= 0.5;
  }
  return sum;
}

export function fbm3(x: number, y: number, z: number, octaves: number): number {
  let sum = 0, amp = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += noise3(x, y, z) * amp;
    x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; z = z * 2.03 + 23.1;
    amp *= 0.5;
  }
  return sum;
}

/** Sharp creases near 1, range [0, 1]. */
export function ridged2(x: number, y: number, octaves: number): number {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2(x, y));
    sum += n * n * amp;
    norm += amp;
    const nx = x * 1.62 - y * 1.18 + 3.7;
    y = x * 1.18 + y * 1.62 + 8.9;
    x = nx;
    amp *= 0.5;
  }
  return sum / norm;
}

export function mulberry32(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
