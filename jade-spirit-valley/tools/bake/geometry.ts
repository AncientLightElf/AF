import type { MeshData } from './gltf.ts';

export type V3 = [number, number, number];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1));
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Accumulates indexed triangles for one material. */
export class Builder {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  indices: number[] = [];

  get count() { return this.positions.length / 3; }

  vertex(p: V3, n: V3, u: number, v: number, c: V3 = [1, 1, 1]): number {
    this.positions.push(...p); this.normals.push(...n); this.uvs.push(u, v); this.colors.push(...c);
    return this.count - 1;
  }

  data(): MeshData { return this; }

  quad(a: number, b: number, c: number, d: number) { this.indices.push(a, b, c, a, c, d); }

  /** Oriented box; UVs run in metres so wood grain follows the longest axis. */
  box(center: V3, size: V3, x: V3 = [1, 0, 0], y: V3 = [0, 1, 0], uvScale = 1, c: V3 = [1, 1, 1]): this {
    const z = cross(x, y), axes = [x, y, z];
    const longest = size.indexOf(Math.max(...size));
    const jitter = Math.abs(Math.sin(center[0] * 12.9 + center[1] * 78.2 + center[2] * 37.7) * 43.7) % 1;
    for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      const n = mul(axes[a], s);
      const base = this.count;
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = add(add(add(center, mul(n, size[a] / 2)), mul(axes[u], (i * size[u]) / 2)), mul(axes[v], (j * size[v]) / 2));
        const along = u === longest ? i * size[u] : j * size[v], across = u === longest ? j * size[v] : i * size[u];
        this.vertex(p, n, (along / 2) * uvScale + jitter, (across / 2) * uvScale + jitter * 3.1, c);
      }
      if (s > 0) this.quad(base, base + 1, base + 2, base + 3);
      else this.quad(base, base + 3, base + 2, base + 1);
    }
    return this;
  }

  /** Box stretched between two points. */
  beam(a: V3, b: V3, width: number, height: number, up: V3 = [0, 1, 0], uvScale = 1, c?: V3): this {
    const d = sub(b, a), x = norm(d);
    const side = norm(cross(x, up)), y = cross(side, x);
    return this.box(mix(a, b, 0.5), [Math.hypot(...d), height, width], x, y, uvScale, c);
  }

  tube(path: V3[], radius: (t: number) => number, sides: number, uRepeat = 1, vScale = 1, color?: (t: number) => V3): this {
    let side: V3 = norm(cross(norm(sub(path[1], path[0])), [0.31, 0.2, 0.93]));
    const base = this.count;
    let length = 0;
    path.forEach((p, i) => {
      const t = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
      side = norm(sub(side, mul(t, dot(side, t))));
      const other = cross(t, side), k = i / (path.length - 1), r = radius(k);
      if (i) length += Math.hypot(...sub(p, path[i - 1]));
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const n = add(mul(side, Math.cos(a)), mul(other, Math.sin(a)));
        this.vertex(add(p, mul(n, r)), n, (s / sides) * uRepeat, length * vScale, color?.(k));
      }
    });
    const ring = sides + 1;
    for (let i = 0; i < path.length - 1; i++) for (let s = 0; s < sides; s++) {
      const a = base + i * ring + s;
      this.quad(a, a + 1, a + ring + 1, a + ring);
    }
    return this;
  }
}
