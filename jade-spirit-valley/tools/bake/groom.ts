/** Grows a hairstyle from the scalp: centre-parted, layered and falling to the waist, as strand-card paths. */
import { Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../src/shared/noise.ts';
import { rand } from './portrait.ts';

const between = (a: number, b: number) => a + (b - a) * rand();
const TAU = Math.PI * 2;

/** `density` picks the strand-sheet cell: 0 full, 1 medium, 2 sparse, 3 single hairs. */
export interface Lock { path: Vector3[]; normals: Vector3[]; width: number; density: number; tone: number; tint: number }
export interface GroomFrame { head: Vector3[]; eye: Vector3; chin: number; waist: number; drape(p: Vector3, front: boolean): number }

/** Radius of the head in every direction, so locks can lie on it. */
function skull(points: Vector3[], centre: Vector3) {
  const COLS = 72, ROWS = 36, table = new Float32Array(COLS * (ROWS + 1)), rel = points.filter((p) => Math.abs(p.x) < 0.08).map((p) => p.clone().sub(centre)).map((v) => ({ r: v.length(), d: v.normalize() }));
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i < COLS; i++) {
    const a = (i / COLS) * TAU, b = (j / ROWS) * Math.PI, d = new Vector3(Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b));
    let sum = 0, weight = 0;
    for (const q of rel) { const k = q.d.dot(d); if (k > 0.97) { const w = Math.exp((k - 1) * 260); sum += q.r * w; weight += w; } }
    table[j * COLS + i] = weight > 1e-6 ? sum / weight : 0.09;
  }
  return (d: Vector3) => {
    const x = ((Math.atan2(d.x, d.z) / TAU + 1) % 1) * COLS, y = (Math.acos(clamp(d.y, -1, 1)) / Math.PI) * ROWS, i = Math.floor(x), j = Math.min(ROWS - 1, Math.floor(y)), at = (a: number, b: number) => table[b * COLS + (a % COLS)];
    return lerp(lerp(at(i, j), at(i + 1, j), x - i), lerp(at(i, j + 1), at(i + 1, j + 1), x - i), y - j);
  };
}

/** Height above the eyes where hair starts, by angle from the front. */
export const hairline = (angle: number) => {
  const a = Math.abs(angle), stops: [number, number][] = [[0, 0.061], [0.5, 0.057], [0.95, 0.036], [1.3, 0.012], [1.6, 0.006], [1.95, -0.03], [2.4, -0.06], [3.2, -0.07]];
  const k = Math.max(1, stops.findIndex(([x]) => x >= a)), [x0, y0] = stops[k - 1], [x1, y1] = stops[k];
  return lerp(y0, y1, smoothstep(0, 1, (a - x0) / (x1 - x0)));
};

export function groom({ head, eye, chin, waist, drape }: GroomFrame): { locks: Lock[]; centre: Vector3; onHead: (d: Vector3, lift: number) => Vector3 } {
  const top = head.filter((p) => p.y > eye.y), zs = top.map((p) => p.z), centre = new Vector3(0, eye.y + 0.028, (Math.max(...zs) + Math.min(...zs)) / 2 - 0.004);
  const radius = skull(head, centre), locks: Lock[] = [];
  const onHead = (d: Vector3, lift: number) => centre.clone().addScaledVector(d, radius(d) + lift);
  const aim = (angle: number, tilt: number) => new Vector3(Math.sin(angle) * Math.sin(tilt), Math.cos(tilt), Math.cos(angle) * Math.sin(tilt));

  interface Style { side: number; length: number; lift: number; out: number; flick: number; curl: number; long: boolean; clear: number }
  function grow(root: Vector3, s: Style): { path: Vector3[]; normals: Vector3[] } {
    const step = 0.012, path = [onHead(root, 0.0012)], turn = Math.atan2(root.x, root.z), phase = Math.sin(Math.abs(turn) * 7) * 2.4 + between(-0.7, 0.7), pace = 34 + 10 * Math.sin(Math.abs(turn) * 5 + 1) + between(-3, 3), dir = new Vector3();
    let p = path[0].clone(), travelled = 0;
    while (travelled < s.length && p.y > chin - 0.012) {
      const rel = p.clone().sub(centre), n = rel.clone().normalize(), front = smoothstep(-0.03, 0.03, rel.z), t = travelled / s.length;
      const pull = new Vector3(lerp(n.x * 1.4, s.side * s.out, front), -1, lerp(n.z * 1.4, 0.1 - 0.5 * smoothstep(0.03, 0.075, Math.abs(p.x)), front));
      // Follow the skull down to its widest point, then hang free.
      const hang = smoothstep(centre.y + 0.012, centre.y - 0.03, p.y);
      if (hang) pull.lerp(new Vector3(rel.x * lerp(1, 2.4, front), -1, rel.z * 1.2), hang);
      pull.addScaledVector(n, -pull.dot(n) * (1 - hang)).normalize();
      // Keep the eyes and cheeks open.
      const open = smoothstep(eye.y + 0.035, eye.y + 0.005, p.y) * smoothstep(s.clear, s.clear - 0.02, Math.abs(p.x)) * front;
      pull.x += s.side * open * 1.3;
      pull.x += s.side * s.flick * smoothstep(0.6, 1, t) + s.side * Math.sin(travelled * pace + phase) * s.curl;
      pull.z += Math.cos(travelled * pace * 0.8 + phase) * s.curl;
      if (p.y < centre.y - 0.02) pull.y -= 0.8;
      dir.lerp(pull.normalize(), travelled ? 0.42 : 1).normalize();
      p = p.clone().addScaledVector(dir, step); travelled += step;
      const d = p.clone().sub(centre), r = d.length(); d.divideScalar(r);
      const floor = radius(d) + s.lift * smoothstep(0, 0.022, travelled);
      if (r < floor || p.y > centre.y - 0.005) p = centre.clone().addScaledVector(d, p.y > centre.y ? lerp(r, floor, 0.6) : floor);
      path.push(p);
    }
    if (s.long) {
      const from = path[path.length - 1].clone(), front = from.z > centre.z - 0.022, count = 24, span = between(0.08, front ? 0.22 : 0.02);
      const end = front ? new Vector3(from.x * between(0.95, 1.25), waist + span, 0) : new Vector3(from.x * between(0.9, 1.7) + between(-0.03, 0.03), waist + span - 0.1, 0);
      const fall: Vector3[] = [];
      for (let k = 0; k < count; k++) {
        const t = (k + 1) / count, q = new Vector3(lerp(from.x, end.x, smoothstep(0, 1, t)), lerp(from.y, end.y, t), from.z), cloth = drape(q, front), rest = lerp(from.z, cloth, smoothstep(0, 0.5, t));
        q.z = front ? Math.max(cloth, rest) + 0.006 + s.lift * 0.7 : Math.min(cloth, rest) - 0.006 - s.lift * 0.7;
        fall.push(q);
      }
      for (let pass = 0; pass < 14; pass++) for (let k = 0; k < count - 1; k++) fall[k].z = ((k ? fall[k - 1].z : from.z) + fall[k].z * 2 + fall[k + 1].z) / 4;
      const sway = between(0.009, 0.017), beat = 8.5 + 1.6 * Math.sin(Math.abs(turn) * 4) + between(-0.5, 0.5);
      fall.forEach((q, k) => { const t = (k + 1) / count; q.x += s.side * Math.sin(t * beat + phase) * sway * smoothstep(0, 0.3, t); q.z += (front ? 1 : -1) * (0.5 + 0.5 * Math.cos(t * beat * 0.8 + phase)) * sway * smoothstep(0, 0.3, t); path.push(q); });
    }
    // Ease the join between the head and the free length.
    for (let pass = 0; pass < 10; pass++) for (let k = 4; k < path.length - 1; k++) if (path[k].y < eye.y) path[k].lerp(path[k - 1].clone().add(path[k + 1]).multiplyScalar(0.5), 0.5);
    const normals = path.map((q) => {
      const low = smoothstep(eye.y, chin - 0.12, q.y), n = q.clone().sub(centre).normalize();
      return n.lerp(new Vector3(q.x * 9, 0.1, (q.z - centre.z + 0.02) * 9).normalize(), low).normalize();
    });
    return { path, normals };
  }
  const add = (root: Vector3, style: Style, width: number, density: number, tone: number, tint = 0) => { const g = grow(root, style); if (g.path.length > 5) locks.push({ ...g, width, density, tone, tint }); };

  for (const side of [-1, 1]) {
    // Body of the hair: rooted all over the scalp, long, in three depths.
    for (let k = 0; k < 420; k++) {
      const angle = Math.PI * ((k + rand()) / 420) ** 0.9, low = Math.acos(clamp((hairline(angle) + eye.y - centre.y + 0.006) / 0.1, -0.7, 0.95));
      const tilt = low * Math.sqrt(between(0.02, 1)), depth = k % 3;
      add(aim(side * Math.max(angle, 0.02), tilt), { side, length: 0.6, lift: [0.004, 0.011, 0.019][depth] + between(0, 0.005), out: between(1.5, 2.2), flick: 0, curl: 0.2, long: true, clear: 0.07 }, between(0.012, 0.021), depth === 2 ? 1 : 0, lerp(0.72, 1, depth / 2) * between(0.93, 1.07));
    }
    // From the parting outwards, so no scalp shows.
    for (let k = 0; k < 120; k++) {
      const z = k / 119, tilt = lerp(1.08, 0, z);
      add(aim(-side * 0.05 / Math.max(0.12, tilt), Math.max(0.03, tilt)), { side, length: between(0.3, 0.6), lift: between(0.012, 0.024), out: between(1.5, 2.4), flick: 0, curl: 0.2, long: k % 2 === 0, clear: 0.071 }, between(0.01, 0.017), 1, between(0.95, 1.08));
    }
    // Baby hairs soften the hairline.
    for (let k = 0; k < 90; k++) {
      const angle = between(-0.05, 1.5), tilt = Math.acos(clamp((hairline(angle) + eye.y - centre.y - between(-0.012, 0)) / 0.093, -0.7, 0.95));
      add(aim(side * angle, tilt), { side, length: between(0.05, 0.075), lift: between(0.001, 0.004), out: between(2.2, 4), flick: 0.4, curl: 0.15, long: false, clear: 0.075 }, between(0.006, 0.011), 2, between(0.7, 1));
    }
    // Shaggy layers that end between cheek and shoulder and turn outwards.
    for (let k = 0; k < 110; k++) {
      const angle = between(0.1, 2.1);
      add(aim(side * angle, between(0.15, 0.95)), { side, length: between(0.15, 0.25), lift: between(0.017, 0.032), out: between(1.2, 2.1), flick: between(0.5, 1.6), curl: 0.42, long: false, clear: between(0.07, 0.083) }, between(0.007, 0.014), 1 + (k % 2), between(0.95, 1.12), between(0.05, 0.4));
    }
    // Curtain bangs framing the forehead.
    for (let k = 0; k < 76; k++) {
      const s = k / 75;
      add(aim(side * lerp(0.02, 0.4, s), between(0.7, 0.88)), { side, length: lerp(0.11, 0.17, rand()), lift: between(0.008, 0.026), out: lerp(0.62, 1.15, s) + between(-0.08, 0.08), flick: between(0.4, 1.3), curl: 0.36, long: false, clear: between(0.061, 0.074) }, between(0.006, 0.012), 1 + (k % 2), between(0.9, 1.2), between(0, 0.3));
    }
    // Loose single hairs.
    for (let k = 0; k < 90; k++) {
      add(aim(side * between(0.02, 2.4), between(0.1, 0.9)), { side, length: between(0.12, 0.27), lift: between(0.02, 0.045), out: between(0.9, 2.2), flick: between(-0.5, 2), curl: between(0.4, 0.9), long: false, clear: between(0.062, 0.084) }, between(0.006, 0.012), 3, between(1.1, 1.4), between(0.4, 0.9));
    }
  }
  return { locks, centre, onHead };
}
