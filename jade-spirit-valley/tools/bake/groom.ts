/** Grows a hairstyle from the scalp: centre-parted, swept back into a half-up tie and falling to the waist, as strand-card paths. */
import { CatmullRomCurve3, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../src/shared/noise.ts';
import { rand } from './portrait.ts';

const between = (a: number, b: number) => a + (b - a) * rand();
const TAU = Math.PI * 2;

/** `density` picks the strand-sheet cell: 0 full, 1 medium, 2 sparse, 3 single hairs. */
export interface Lock { path: Vector3[]; normals: Vector3[]; width: number; density: number; tone: number; tint: number }
/** One loose hair, drawn as solid geometry. */
export interface Hair { path: Vector3[]; width: number; tone: number }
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
  const a = Math.abs(angle), stops: [number, number][] = [[0, 0.073], [0.3, 0.063], [0.66, 0.042], [1, 0.016], [1.3, 0.005], [1.6, 0], [1.95, -0.03], [2.4, -0.06], [3.2, -0.07]];
  const k = Math.max(1, stops.findIndex(([x]) => x >= a)), [x0, y0] = stops[k - 1], [x1, y1] = stops[k];
  return lerp(y0, y1, smoothstep(0, 1, (a - x0) / (x1 - x0)));
};

/** Course of each wisp, how many hairs it holds and how far they stray. */
const WISPS: [course: [number, number][], count: number, loose: number][] = [
  [[[8, 184], [45, 213], [76, 262], [97, 318], [108, 348]], 8, 5], [[[14, 186], [60, 223], [93, 285], [113, 350], [119, 405]], 7, 7], [[[20, 186], [50, 238], [70, 288], [86, 332]], 4, 6],
  [[[70, 212], [106, 270], [122, 330], [128, 400], [121, 470], [123, 540], [150, 610], [163, 660], [143, 712]], 10, 6],
  [[[80, 218], [119, 290], [143, 360], [151, 430], [147, 520], [162, 590], [186, 650], [172, 705]], 9, 10], [[[92, 238], [114, 300], [120, 360], [109, 425]], 6, 6],
];

export function groom({ head, eye, chin, waist, drape }: GroomFrame): { locks: Lock[]; hairs: Hair[]; centre: Vector3; volume: (d: Vector3) => number; onHead: (d: Vector3, lift: number) => Vector3 } {
  const top = head.filter((p) => p.y > eye.y), zs = top.map((p) => p.z), centre = new Vector3(0, eye.y + 0.028, (Math.max(...zs) + Math.min(...zs)) / 2 - 0.004);
  const radius = skull(head, centre), locks: Lock[] = [], hairs: Hair[] = [];
  const onHead = (d: Vector3, lift: number) => centre.clone().addScaledVector(d, radius(d) + lift);
  const aim = (angle: number, tilt: number) => new Vector3(Math.sin(angle) * Math.sin(tilt), Math.cos(tilt), Math.cos(angle) * Math.sin(tilt));

  /** Height of the dressed hair over the skull: full at the crown and temples, parted in the middle. */
  const volume = (d: Vector3) => (0.009 + 0.03 * smoothstep(-0.05, 0.95, d.y) + 0.009 * smoothstep(0.2, 0.9, d.z) * smoothstep(0, 0.5, d.y)) * lerp(1, lerp(0.5, 1, smoothstep(0, 0.2, Math.abs(d.x))), smoothstep(-0.3, 0.1, d.z)) * smoothstep(-0.7, -0.15, d.y) + 0.002;
  /** Free length from the head down over the front or back of the body. */
  function hang(path: Vector3[], front: boolean, side: number, lift: number, end: Vector3, phase: number, sway: number) {
    const from = path[path.length - 1].clone(), count = 26, fall: Vector3[] = [];
    for (let k = 0; k < count; k++) {
      const t = (k + 1) / count, q = new Vector3(lerp(from.x, end.x, smoothstep(0, front ? 1 : 0.5, t)), lerp(from.y, end.y, t), from.z), cloth = drape(q, front), rest = lerp(from.z, cloth, smoothstep(0, 0.5, t));
      q.z = front ? Math.max(cloth, rest) + 0.006 + lift * 0.7 : Math.min(cloth, rest) - 0.006 - lift * 0.7;
      fall.push(q);
    }
    for (let pass = 0; pass < 14; pass++) for (let k = 0; k < count - 1; k++) fall[k].z = ((k ? fall[k - 1].z : from.z) + fall[k].z * 2 + fall[k + 1].z) / 4;
    if (front) for (const q of fall) q.z = lerp(q.z, Math.max(q.z, drape(q, true) + 0.012 + lift * 0.5), smoothstep(chin - 0.12, chin - 0.2, q.y));
    // Waves follow the height, so neighbouring locks bend together whatever their length.
    const pace = front ? 17 : 15.5;
    fall.forEach((q, k) => {
      const grow = sway * smoothstep(0.1, 0.7, (k + 1) / count), a = (chin - q.y) * pace + phase;
      q.x += (front ? side : 1.5) * Math.sin(a) * grow;
      q.z += (front ? 0.5 + 0.5 * Math.cos(a * 0.8) : -0.9 - 0.9 * Math.cos(a * 1.1)) * grow;
      path.push(q);
    });
  }
  /** Locks over the chest face forward, the others away from the head. */
  const shade = (path: Vector3[], front = false) => path.map((q, k) => {
    const low = smoothstep(eye.y, chin - 0.12, q.y), n = q.clone().sub(centre).normalize(), along = path[Math.min(path.length - 1, k + 1)].clone().sub(path[Math.max(0, k - 1)]).normalize();
    n.lerp(new Vector3(q.x * 9, 0.1, front ? 1.6 : (q.z - centre.z + 0.02) * 9).normalize(), front ? smoothstep(eye.y + 0.02, chin, q.y) : low).normalize();
    // The sheen follows the waves.
    return n.addScaledVector(along, -n.dot(along) * low).normalize();
  });
  /** Combs a lock from its root past the temple to the back of the head, then lets it fall. */
  function sweep(root: Vector3, by: Vector3, goal: Vector3, side: number, share: number, falls: boolean, ramp = 0.22): { path: Vector3[]; normals: Vector3[] } {
    const curve = new CatmullRomCurve3([root, by.clone().normalize(), goal.clone().normalize()], false, 'centripetal'), steps = 24, phase = root.y * 5 + between(-0.7, 0.7), path: Vector3[] = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, d = curve.getPoint(t).normalize();
      d.y += 0.035 * Math.sin(t * 11 + phase) * t; d.z += 0.03 * Math.cos(t * 9 + phase) * t * (1 - t);
      d.y = Math.max(d.y, lerp(-1, -0.3, smoothstep(0.35, 0.8, Math.abs(d.x)) * smoothstep(-0.6, -0.1, d.z)));
      path.push(onHead(d.normalize(), 0.0012 + volume(d) * share * (ramp ? smoothstep(0, ramp, t) : 1)));
    }
    if (falls) hang(path, false, side, 0.016, new Vector3(side * between(-0.02, 0.16), waist + between(-0.3, 0.02), 0), 1 + path[path.length - 1].x * 6 + between(-0.18, 0.18), between(0.032, 0.048));
    return { path, normals: shade(path) };
  }
  /** A loose twisted roll of the updo, following directions from the centre of the head. */
  function roll(course: [number, number, number][], side: number, size: number, lift: number, twist: number) {
    const curve = new CatmullRomCurve3(course.map(([x, y, z]) => { const d = new Vector3(x * side, y, z).normalize(); return onHead(d, volume(d) * 0.6 + lift); })), steps = 18;
    for (let k = 0; k < 70; k++) {
      const start = between(0, TAU), ring = k < 16 ? 0.72 : between(0.86, 1.04), turn = twist * between(0.8, 1.2), path: Vector3[] = [], normals: Vector3[] = [];
      for (let q = 0; q <= steps; q++) {
        const t = q / steps, c = curve.getPoint(t), along = curve.getTangent(t), out = c.clone().sub(centre).normalize(), over = new Vector3().crossVectors(along, out).normalize(), up = new Vector3().crossVectors(over, along), a = start + turn * t, r = size * ring * lerp(0.1, 1, Math.sin(Math.PI * clamp(t, 0.01, 0.99)) ** 0.7);
        const n = over.multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a) * 0.85);
        path.push(c.addScaledVector(n, r)); normals.push(n.normalize());
      }
      locks.push({ path, normals, width: between(0.007, 0.012), density: k < 30 ? 0 : 1, tone: k < 16 ? 0.4 : between(0.75, 1.35), tint: between(0, 0.3) });
    }
  }
  interface Style { front?: boolean; side: number; length: number; lift: number; out: number; flick: number; curl: number; long: boolean; clear: number; dark?: boolean }
  function grow(root: Vector3, s: Style): { path: Vector3[]; normals: Vector3[] } {
    const step = 0.012, path = [onHead(root, 0.0012)], turn = Math.atan2(root.x, root.z), phase = Math.sin(Math.abs(turn) * 4) * 1.4 + between(-0.5, 0.5), pace = 34 + 10 * Math.sin(Math.abs(turn) * 5 + 1) + between(-3, 3), dir = new Vector3();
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
      const from = path[path.length - 1], front = !!s.front;
      hang(path, front, s.side, s.lift, front ? new Vector3(from.x * between(1, 1.15), waist + between(0.2, 0.32), 0) : new Vector3(from.x * between(1.1, 2.3) + between(-0.02, 0.02), waist + between(-0.28, 0.06), 0), front ? phase : 1 + from.x * 6 + between(-0.18, 0.18), s.dark ? 0.002 : between(0.03, 0.046));
    }
    // Ease the join between the head and the free length.
    for (let pass = 0; pass < 10; pass++) for (let k = 4; k < path.length - 1; k++) if (path[k].y < eye.y) path[k].lerp(path[k - 1].clone().add(path[k + 1]).multiplyScalar(0.5), 0.5);
    const normals = shade(path, s.front);
    if (s.dark) path.forEach((q, k) => normals[k].lerp(new Vector3(0, 1, 0), smoothstep(eye.y + 0.01, eye.y - 0.03, q.y)));
    return { path, normals };
  }
  const add = (root: Vector3, style: Style, width: number, density: number, tone: number, tint = 0) => { push(grow(root, style), width, density, tone, tint); };
  const push = (g: { path: Vector3[]; normals: Vector3[] }, width: number, density: number, tone: number, tint = 0) => { if (g.path.length > 5) locks.push({ ...g, width, density, tone, tint }); };

  /** Neighbouring locks share a tone, so light and dark gather into soft bands. */
  const strand = (t: number) => 1.05 + 0.16 * Math.sin(t * 41 + 1) + 0.1 * Math.sin(t * 97 + 2) + 0.05 * Math.sin(t * 173);
  for (const side of [-1, 1]) {
    // Loose back hair, under the swept layer.
    for (let k = 0; k < 300; k++) {
      const angle = lerp(1.95, Math.PI, ((k + rand()) / 300) ** 0.85), low = Math.acos(clamp((hairline(angle) + eye.y - centre.y + 0.006) / 0.1, -0.7, 0.95)), depth = k % 3;
      add(aim(side * angle, low * Math.sqrt(between(0.3, 1))), { side, length: 0.6, lift: [-0.004, 0.007, 0.012][depth] + between(0, 0.003), out: between(1.5, 2.2), flick: 0, curl: 0.08, long: true, clear: 0.07, dark: !depth }, depth ? between(0.01, 0.018) : 0.028, depth === 2 ? 1 : 0, [0.14, 0.7, 1][depth] * between(0.8, 1.25));
    }
    // Combed back from the hairline, in rows from the forehead to the ear.
    for (let layer = 0; layer < 3; layer++) for (let k = 0; k < 120; k++) {
      const s = (k + rand()) / 100, angle = 1.72 * s, low = Math.acos(clamp((hairline(angle) + eye.y - centre.y) / 0.1, -0.7, 0.95)), rise = [0, 0.07, 0.15][layer] + between(-0.05, 0.05);
      push(sweep(aim(side * Math.max(0.015, angle), low * [0.995, 0.97, 0.93][layer]), new Vector3(side, lerp(-0.3, -0.34, s) + rise, lerp(0.3, -0.35, s)), new Vector3(side * between(-0.05, 0.3), between(-0.12, 0.12) + rise, -1), side, [0.85, 1, 1.08][layer] + between(-0.12, 0.08), k % 3 === 0), between(0.006, 0.012), layer > 1 ? 1 : 0, strand(s * 0.6 + 3) * between(0.9, 1.12), between(0, 0.3));
    }
    // From the parting over the top, falling in a curve to the temple.
    for (let k = 0; k < 420; k++) {
      const z = (k + rand()) / 420, tilt = lerp(1.02, -0.9, z), root = new Vector3(side * between(-0.07, 0.1), Math.cos(tilt), Math.sin(tilt)).normalize();
      push(sweep(root, new Vector3(side * 0.95, lerp(-0.12, 0.7, z ** 0.8) + between(-0.1, 0.1), lerp(0.42, -0.35, z)), new Vector3(side * between(0.15, 0.5), lerp(0, 0.45, z) + between(-0.08, 0.08), -1), side, between(0.86, 1.2), false, 0), between(0.005, 0.011), 1 + Number(k % 4 === 0), strand(z) * between(0.9, 1.12), between(0, 0.35));
    }
    // Baby hairs along the hairline.
    for (let k = 0; k < 90; k++) {
      const angle = between(0.02, 1.4), low = Math.acos(clamp((hairline(angle) + eye.y - centre.y - between(0, 0.004)) / 0.1, -0.7, 0.95)), g = sweep(aim(side * angle, low), new Vector3(side, lerp(-0.2, -0.3, angle), lerp(0.4, -0.35, angle / 1.72)), new Vector3(side * 0.4, 0, -1), side, between(0.2, 0.7), false);
      hairs.push({ path: g.path.slice(0, 5 + (k % 4)), width: between(0.0004, 0.0007), tone: between(0.8, 1.5) });
    }
    // Wisps framing the face, drawn after the portrait: pixels from the bridge of the nose at 1666 to the metre.
    for (const [course, count, loose] of WISPS) for (let k = 0; k < count; k++) {
      const shift = between(-1, 1) ** 3, stray = between(-1, 1), reach = between(0.72, 1), curve = new CatmullRomCurve3(course.map(([x, y], q) => { const t = q / (course.length - 1); return new Vector3(x + shift * loose * lerp(1.2, 0.3 + 0.8 * Math.abs(stray), t), y + stray * loose * 0.6, 0); })), path: Vector3[] = [], steps = course.length * 5;
      let depth = 0.1;
      for (let q = 0; q <= steps; q++) {
        const c = curve.getPoint((q / steps) * reach), x = c.x / 1666, y = eye.y + (309 - c.y) / 1666;
        if (y > chin - 0.004) for (let pass = 0; pass < 8; pass++) {
          const d = new Vector3(x, y - centre.y, depth), R = radius(d.normalize()) + 0.004 + 0.006 * smoothstep(0, 0.25, q / steps) + Math.abs(shift) * 0.002;
          depth = lerp(depth, Math.sqrt(Math.max(0.0004, R * R - x * x - (y - centre.y) ** 2)), 0.6);
        } else { const cloth = drape(new Vector3(side * x, y, depth), true) + 0.008; depth = Math.max(cloth, lerp(depth, cloth, 0.12)); }
        path.push(new Vector3(side * x, y, centre.z + (y > chin - 0.004 ? depth : depth - centre.z)));
        if (y > chin - 0.004 && eye.y + (309 - curve.getPoint(Math.min(1, (q + 1) / steps) * reach).y) / 1666 <= chin - 0.004) depth += centre.z;
      }
      for (let pass = 0; pass < 6; pass++) for (let q = 1; q < path.length - 1; q++) path[q].z = (path[q - 1].z + path[q].z * 2 + path[q + 1].z) / 4;
      hairs.push({ path, width: between(0.0005, 0.001), tone: between(0.8, 1.5) });
    }
    // Waved locks brought forward over the shoulder.
    for (let k = 0; k < 46; k++) {
      const s = between(-1, 1), path = Array.from({ length: 5 }, (_, q) => new Vector3(side * (0.078 + 0.003 * s + q * 0.0015), eye.y - 0.012 - q * 0.014, centre.z - 0.012 + s * 0.012 + q * 0.004));
      hang(path, true, side, between(0.002, 0.02), new Vector3(side * (0.118 + 0.028 * s), waist + between(0.06, 0.26), 0), 1.2 + s * 0.6 + between(-0.25, 0.25), between(0.024, 0.034));
      push({ path, normals: shade(path, true) }, between(0.007, 0.014), k % 3, strand(k / 46) * between(0.85, 1.15), between(0, 0.5));
    }
    // Flyaways at the edge of the long hair.
    for (let k = 0; k < 40; k++) {
      const g = grow(aim(side * between(1.7, 2.6), between(1.2, 1.7)), { side, length: 0.6, lift: between(0.008, 0.016), out: 2, flick: 0, curl: 0.15, long: true, clear: 0.07 });
      g.path.forEach((p, q) => { const t = q / g.path.length; p.x += side * (0.03 * t + 0.022 * Math.sin(t * 8 + k * 2.4)) * smoothstep(0.2, 0.7, t); });
      hairs.push({ path: g.path, width: between(0.0005, 0.001), tone: between(0.9, 1.6) });
    }
    // Updo: rolls from the crown and swags crossing at the back of the head.
    roll([[0, 0.98, 0.2], [0.35, 0.95, -0.05], [0.5, 0.75, -0.45], [0.12, 0.75, -0.75]], side, 0.021, 0.02, 3);
    roll([[0.02, 0.95, -0.12], [0.22, 0.9, -0.42], [0.05, 0.6, -0.85]], side, 0.022, 0.028, -3);
    roll([[0.6, 0.72, -0.3], [0.55, 0.4, -0.8], [0.12, 0.42, -1]], side, 0.023, 0.028, 2.6);
    roll([[0.3, 0.85, -0.6], [0.3, 0.55, -0.9], [-0.1, 0.3, -1]], side, 0.02, 0.026, 2.8);
  }
  return { locks, hairs, centre, volume, onHead: (d, lift) => onHead(d, volume(d) + lift) };
}
