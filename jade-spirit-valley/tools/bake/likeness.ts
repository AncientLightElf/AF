/** Fits a head to a reference portrait: recovers the camera from marked points, then warps the mesh so it lands on them. */
import { Euler, Matrix4, Vector3 } from 'three';

/** `at` is the point on the model (x >= 0, metres); `left`/`right` are where the character's left/right copy sits in the picture. */
export interface Mark { name: string; at: [number, number]; left?: [number, number]; right?: [number, number]; mid?: [number, number]; weight?: number; /** Slide to the outline of the head at this height instead of using x. */ edge?: boolean }
export interface Camera { scale: number; x: number; y: number; yaw?: number; pitch?: number }

function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c && M[c][c]) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => (r[i] ? r[n] / r[i] : 0));
}

export interface Fit { warp(p: Vector3): void; project(p: Vector3): { x: number; y: number }; toEye: Vector3 }

export function fitLikeness(marks: Mark[], surface: (x: number, y: number) => number, stiffness: number, sigma: number, start: Camera): Fit {
  const rim = (y: number) => { for (let x = 0.09; x > 0.02; x -= 0.0005) { const z = surface(x, y); if (z > 0.045) return new Vector3(x, y, z); } throw new Error('No outline'); };
  const base = marks.map((m) => (m.edge ? rim(m.at[1]) : new Vector3(m.at[0], m.at[1], surface(m.at[0], m.at[1])))), move = marks.map(() => new Vector3());
  const centre = new Vector3(0, base.reduce((s, p) => s + p.y, 0) / base.length, base.reduce((s, p) => s + p.z, 0) / base.length);
  // yaw, pitch, roll, log scale, image x, image y
  let pose = [start.yaw ?? 0, start.pitch ?? 0, 0, Math.log(start.scale), start.x, start.y];
  const rotation = new Matrix4(), project = (p: Vector3, q = pose) => {
    const v = p.clone().sub(centre).applyMatrix4(rotation.makeRotationFromEuler(new Euler(q[1], q[0], q[2], 'ZXY'))), k = Math.exp(q[3]);
    return { x: q[4] + v.x * k, y: q[5] - v.y * k };
  };
  const views = marks.flatMap((m, i) => ([['left', 1], ['right', -1], ['mid', 1]] as const).flatMap(([side, s]) => (m[side] ? [{ i, s, to: m[side]!, w: m.weight ?? 1 }] : [])));
  const placed = (i: number, s: number) => { const p = base[i].clone().add(move[i]); p.x *= s; return p; };
  const residual = (q: number[]) => views.flatMap((v) => { const a = project(placed(v.i, v.s), q); return [(a.x - v.to[0]) * v.w, (a.y - v.to[1]) * v.w]; });
  const error = () => { const r = residual(pose); return Math.sqrt(r.reduce((s, x) => s + x * x, 0) / views.length); };

  for (let round = 0; round < 30; round++) {
    for (let step = 0; step < 12; step++) {
      const r = residual(pose), J = pose.map((_, k) => { const q = [...pose], h = k < 4 ? 1e-4 : 1e-2; q[k] += h; return residual(q).map((x, i) => (x - r[i]) / h); });
      const delta = solveLinear(J.map((a, i) => J.map((b, j) => a.reduce((s, x, n) => s + x * b[n], 0) * (i === j ? 1.001 : 1))), J.map((a) => -a.reduce((s, x, n) => s + x * r[n], 0)));
      pose = pose.map((x, k) => x + delta[k]);
    }
    if (!round) console.log('likeness: before', error().toFixed(2), 'px');
    marks.forEach((m, i) => {
      const mine = views.filter((v) => v.i === i), A = [0, 1, 2].map((a) => [0, 1, 2].map((b) => (a === b ? stiffness * (a === 2 ? 1.6 : 1) : 0))), b = [0, 0, 0];
      for (const v of mine) {
        const origin = base[i].clone(); origin.x *= v.s;
        const o = project(origin), cols = [0, 1, 2].map((a) => { const p = origin.clone(); p.setComponent(a, p.getComponent(a) + (a ? 1 : v.s) * 1e-3); const q = project(p); return [q.x - o.x, q.y - o.y]; });
        for (let a = 0; a < 3; a++) { for (let c = 0; c < 3; c++) A[a][c] += v.w * (cols[a][0] * cols[c][0] + cols[a][1] * cols[c][1]); b[a] += v.w * (cols[a][0] * (v.to[0] - o.x) + cols[a][1] * (v.to[1] - o.y)); }
      }
      if (m.mid) { A[0][0] += 1e6; b[0] = 0; }
      move[i].fromArray(solveLinear(A, b)).multiplyScalar(1e-3);
    });
  }
  console.log('likeness: after', error().toFixed(2), 'px; yaw/pitch/roll', pose.slice(0, 3).map((x) => ((x * 180) / Math.PI).toFixed(0)).join('/'), 'scale', Math.exp(pose[3]).toFixed(0));
  if (process.env.DEBUG) console.log('CAMERA', JSON.stringify({ pose, centre: centre.toArray() }));
  if (process.env.DEBUG) marks.forEach((m, i) => console.log(' ', m.name.padEnd(12), move[i].toArray().map((x) => (x * 1000).toFixed(1)).join(' ')));

  // Mirror the control points so both halves stay symmetrical.
  const nodes = marks.flatMap((m, i) => (m.mid ? [{ p: base[i], d: move[i] }] : [1, -1].map((s) => ({ p: base[i].clone().setX(base[i].x * s), d: move[i].clone().setX(move[i].x * s) }))));
  const kernel = (a: Vector3, b: Vector3) => Math.exp(-((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + 0.35 * (a.z - b.z) ** 2) / (sigma * sigma));
  const K = nodes.map((a, i) => nodes.map((b, j) => kernel(a.p, b.p) + (i === j ? 0.06 : 0)));
  const weights = [0, 1, 2].map((c) => solveLinear(K, nodes.map((n) => n.d.getComponent(c))));
  const toEye = new Vector3(0, 0, 1).applyMatrix4(rotation.makeRotationFromEuler(new Euler(pose[1], pose[0], pose[2], 'ZXY')).clone().invert());
  return {
    project: (p) => project(p), toEye,
    warp(p) {
      const k = nodes.map((n) => kernel(p, n.p));
      p.set(...([0, 1, 2].map((c) => p.getComponent(c) + k.reduce((s, x, i) => s + x * weights[c][i], 0)) as [number, number, number]));
    },
  };
}
