/** Shapes a head after a character sheet: marked points move to where the front and side views put them, everything between follows smoothly. */
import { Vector3 } from 'three';
import { smoothstep } from '../../src/shared/noise.ts';

export type Point = [x: number, y: number, z: number];
/** Metres. `from` lies on the neutral head; a missing depth is read off its surface. `to` depth may be relative (`push`). */
export interface Mark { from: [number, number, number?]; to: [number, number, number?]; push?: number; /** Take `from` on the outline of the head, no further back than this depth. */ rim?: number; /** Lets the point give way where neighbours disagree. */ loose?: number }
/** Orthographic front view: picture position of the point (0, y) and pixels per metre. */
export interface View { x: number; y: number; height: number; scale: number }
export interface Fit { warp(p: Vector3): void; project(p: Vector3): { x: number; y: number }; toEye: Vector3 }

function solve(A: number[][], b: number[][]): number[][] {
  const n = A.length, M = A.map((r, i) => [...r, ...b[i]]), width = M[0].length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k < width; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r.slice(n).map((x) => x / r[i]));
}

/** `floor` is the height below which the neck keeps its own shape. */
export function fitLikeness(marks: Mark[], surface: (x: number, y: number) => number, view: View, floor: number): Fit {
  const rim = (y: number, depth: number) => { for (let x = 0.09; x > 0.01; x -= 0.0004) { const z = surface(x, y); if (z > depth) return z > -1 ? new Vector3(x, y, z) : undefined; } throw new Error(`No outline at ${y}`); };
  const nodes = marks.flatMap(({ from, to, push = 0, rim: depth, loose = 0.002 }) => {
    const p = depth === undefined ? new Vector3(from[0], from[1], from[2] ?? surface(from[0], from[1])) : rim(from[1], depth)!;
    const d = new Vector3(to[0] - p.x, to[1] - p.y, to[2] === undefined ? push : to[2] - p.z);
    return p.x < 1e-5 ? [{ p, d, loose }] : [{ p, d, loose }, { p: p.clone().setX(-p.x), d: d.clone().setX(-d.x), loose }];
  });
  const n = nodes.length, basis = (p: Vector3) => [1, p.x * 10, p.y * 10, p.z * 10], pull = (a: Vector3, b: Vector3) => a.distanceTo(b) * 10;
  const A = Array.from({ length: n + 4 }, (_, i) => Array.from({ length: n + 4 }, (_, j) => (i < n && j < n ? pull(nodes[i].p, nodes[j].p) - (i === j ? nodes[i].loose : 0) : i < n ? basis(nodes[i].p)[j - n] : j < n ? basis(nodes[j].p)[i - n] : 0)));
  const goal = nodes.map((q) => q.d.toArray()), aim = goal.map((d) => [...d]);
  let w: number[][] = [];
  const bend = (p: Vector3) => { const k = [...nodes.map((q) => pull(p, q.p)), ...basis(p)]; return [0, 1, 2].map((c) => k.reduce((s, x, i) => s + x * w[i][c], 0)); };
  // Averaging over a small ball rounds off the cusp the kernel leaves at every mark.
  const ball = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => new Vector3(x, y, z)))).map((v) => v.setLength(v.length() ? 0.006 * (0.5 + v.length() / 3) : 0));
  const shift = (p: Vector3) => ball.reduce((s, o) => { const d = bend(o.clone().add(p)); return s.map((x, c) => x + d[c] / ball.length); }, [0, 0, 0]);
  for (let pass = 0; pass < 2; pass++) {
    w = solve(A, Array.from({ length: n + 4 }, (_, i) => (i < n ? aim[i] : [0, 0, 0])));
    if (!pass) nodes.forEach((q, i) => { if (q.loose < 0.01) shift(q.p).forEach((x, c) => { aim[i][c] += 0.6 * (goal[i][c] - x); }); });
  }
  if (process.env.DEBUG) for (const [i, q] of nodes.entries()) { const e = 1000 * Math.hypot(...shift(q.p).map((x, c) => x - goal[i][c])); if (e > 1 && q.p.x >= 0) console.log('fit: off by', e.toFixed(1), 'mm at', q.p.toArray().map((x) => (x * 1000).toFixed(1)).join(), 'wanted', goal[i].map((x) => (x * 1000).toFixed(1)).join()); }
  return {
    toEye: new Vector3(0, 0, 1),
    project: (p) => ({ x: view.x + p.x * view.scale, y: view.y - (p.y - view.height) * view.scale }),
    warp(p) {
      const hold = smoothstep(floor, floor + 0.05, p.y);
      if (!hold) return;
      const d = shift(p);
      p.x += d[0] * hold; p.y += d[1] * hold; p.z += d[2] * hold;
    },
  };
}
