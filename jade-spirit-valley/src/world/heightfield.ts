import { Vector3 } from 'three';
import { HEIGHT_RES as N, WORLD_SIZE } from '../shared/layout.ts';

export const CELL = WORLD_SIZE / (N - 1);

export class Heightfield {
  heights: Float32Array = new Float32Array(0);
  private mask: Uint8Array = new Uint8Array(0);

  /** Flat until the terrain has arrived. */
  fill(heights: Float32Array, mask: Uint8Array): void { this.heights = heights; this.mask = mask; }

  /** Height on the same triangles the terrain mesh renders. */
  height(x: number, z: number): number {
    if (!this.heights.length) return 0;
    const fx = Math.min(N - 1.001, Math.max(0, (x + WORLD_SIZE / 2) / CELL)), fz = Math.min(N - 1.001, Math.max(0, (z + WORLD_SIZE / 2) / CELL));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i, h = this.heights;
    const b = h[k + 1], c = h[k + N];
    return u + v <= 1 ? h[k] + (b - h[k]) * u + (c - h[k]) * v : h[k + N + 1] + (c - h[k + N + 1]) * (1 - u) + (b - h[k + N + 1]) * (1 - v);
  }

  normal(x: number, z: number, out = new Vector3()): Vector3 {
    return out.set(this.height(x - CELL, z) - this.height(x + CELL, z), 2 * CELL, this.height(x, z - CELL) - this.height(x, z + CELL)).normalize();
  }

  private sample(x: number, z: number, channel: number): number {
    const i = Math.round((x + WORLD_SIZE / 2) / CELL), j = Math.round((z + WORLD_SIZE / 2) / CELL);
    if (i < 0 || j < 0 || i >= N || j >= N) return 0;
    return this.mask[(j * N + i) * 4 + channel] / 255;
  }

  trail(x: number, z: number) { return this.sample(x, z, 0); }
  grass(x: number, z: number) { return this.sample(x, z, 1); }
  /** Signed distance to the shoreline in metres, clamped to +-40. */
  shore(x: number, z: number) { return (this.sample(x, z, 3) - 0.5) * 80; }
}
