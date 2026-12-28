/** Swordplay, dance and the shy laugh. Hands are placed as [out, up, forward] from the shoulder in arm lengths, so every build can use them. */
import { Euler, Vector3 } from 'three';
import { lerp, smoothstep } from '../../src/shared/noise.ts';
import type { ArmPose, Clip, Pose } from './human.ts';

type Triple = [number, number, number];
const TAU = Math.PI * 2;
/** Drop from standing to sitting on the ground. */
const SEAT = -1.03;

/** Smooth curve through timed keys (cubic Hermite with finite-difference tangents). */
function keyed<T extends number[]>(keys: [time: number, value: T][], t: number, loop = false): T {
  const n = keys.length;
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const at = (k: number): [number, T] => {
    if (k >= 0 && k < n) return keys[k];
    // The last key of a loop repeats the first, one period later.
    if (loop) return k < 0 ? [keys[n - 2][0] - 1, keys[n - 2][1]] : [keys[1][0] + 1, keys[1][1]];
    return k < 0 ? keys[0] : keys[n - 1];
  };
  const [t0, a] = at(i), [t1, b] = at(i + 1), [tp, p] = at(i - 1), [tn, q] = at(i + 2), h = t1 - t0, u = Math.min(1, Math.max(0, (t - t0) / h)), u2 = u * u, u3 = u2 * u;
  return a.map((x, k) => {
    const m0 = t1 > tp ? ((b[k] - p[k]) / (t1 - tp)) * h : 0, m1 = tn > t0 ? ((q[k] - x) / (tn - t0)) * h : 0;
    return (2 * u3 - 3 * u2 + 1) * x + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * m1;
  }) as T;
}

interface Cut { sword: [number, Triple][]; blade: [number, Triple][]; free: [number, Triple][]; chest: [number, Triple][]; hips: [number, Triple][]; right: [number, Triple][]; left: [number, Triple][]; turn?: [number, [number]][] }
const cut = (name: string, duration: number, c: Cut): Clip => ({
  name, duration,
  pose(t): Pose {
    const chest = keyed(c.chest, t), hips = keyed(c.hips, t), right = keyed(c.right, t), left = keyed(c.left, t);
    return {
      hips: new Vector3(...hips), hipsRot: new Euler(chest[0] * 0.3, chest[1] * 0.45, 0), chest: new Euler(...chest), head: new Euler(0.04, chest[1] * 0.2, 0), turn: c.turn && keyed(c.turn, t)[0],
      feet: [left, right].map(([x, y, z]) => ({ target: new Vector3(x, y, z), pitch: 0.35 * smoothstep(-0.12, -0.3, z) })),
      arms: [{ to: keyed(c.free, t), palm: [0.2, 0.3, 1], curl: 0.25 }, { to: keyed(c.sword, t), blade: keyed(c.blade, t), curl: 1 }],
    };
  },
});

const swordplay: Clip[] = [
  // Falling cut from the right shoulder to the left hip.
  cut('slash1', 0.62, {
    sword: [[0, [0.35, 0.1, 0.4]], [0.26, [0.6, 0.62, 0.05]], [0.46, [0.05, 0.2, 0.9]], [0.6, [-0.5, -0.35, 0.5]], [1, [-0.5, -0.4, 0.42]]],
    blade: [[0, [0.3, 0.5, 0.8]], [0.26, [0.35, 0.7, -0.6]], [0.46, [0.1, 0.45, 0.9]], [0.6, [-0.85, -0.25, 0.45]], [1, [-0.9, -0.3, 0.2]]],
    free: [[0, [0.3, -0.5, 0.45]], [0.26, [0.25, 0.1, 0.75]], [0.6, [0.75, 0.1, -0.35]], [1, [0.7, 0, -0.35]]],
    chest: [[0, [0.05, 0, 0]], [0.26, [0, -0.55, 0.06]], [0.46, [0.12, 0.1, 0]], [0.6, [0.2, 0.5, -0.05]], [1, [0.16, 0.45, -0.03]]],
    hips: [[0, [0, -0.03, 0]], [0.26, [0, -0.05, -0.05]], [0.6, [0, -0.12, 0.12]], [1, [0, -0.1, 0.1]]],
    right: [[0, [0, 0, 0.05]], [0.26, [0, 0.07, 0.1]], [0.5, [0, 0, 0.42]], [1, [0, 0, 0.42]]],
    left: [[0, [0, 0, -0.05]], [0.26, [0, 0, -0.1]], [0.6, [0.06, 0.05, -0.3]], [1, [0.06, 0.05, -0.3]]],
  }),
  // Rising backhand from the left hip to the right shoulder.
  cut('slash2', 0.6, {
    sword: [[0, [-0.5, -0.38, 0.45]], [0.2, [-0.6, -0.25, 0.3]], [0.42, [0.05, 0.05, 0.93]], [0.6, [0.8, 0.45, 0.25]], [1, [0.78, 0.4, 0.2]]],
    blade: [[0, [-0.9, -0.3, 0.2]], [0.2, [-0.85, -0.2, -0.4]], [0.42, [0, 0.15, 1]], [0.6, [0.8, 0.5, 0.2]], [1, [0.75, 0.6, 0]]],
    free: [[0, [0.7, 0, -0.35]], [0.2, [0.2, 0, 0.6]], [0.6, [0.7, -0.1, -0.3]], [1, [0.65, -0.15, -0.3]]],
    chest: [[0, [0.16, 0.45, -0.03]], [0.2, [0.14, 0.62, 0]], [0.42, [0.08, 0, 0]], [0.6, [0, -0.5, 0.06]], [1, [0.02, -0.42, 0.04]]],
    hips: [[0, [0, -0.1, 0.1]], [0.2, [0, -0.13, 0.04]], [0.6, [0, -0.08, 0.1]], [1, [0, -0.07, 0.08]]],
    right: [[0, [0, 0, 0.42]], [0.25, [0, 0, 0.3]], [0.6, [0.04, 0.05, -0.25]], [1, [0.04, 0.05, -0.25]]],
    left: [[0, [0.06, 0.05, -0.3]], [0.25, [0, 0.09, 0]], [0.55, [0, 0, 0.36]], [1, [0, 0, 0.36]]],
  }),
  // Full turn with the blade level, ending in a long thrust.
  cut('slash3', 1.05, {
    sword: [[0, [0.78, 0.4, 0.2]], [0.12, [0.9, 0.1, -0.15]], [0.45, [0.92, 0.05, 0.25]], [0.6, [0.35, 0.1, 0]], [0.72, [0.02, 0.12, 0.96]], [1, [0.05, 0.05, 0.9]]],
    blade: [[0, [0.75, 0.6, 0]], [0.12, [1, 0.05, -0.3]], [0.45, [0.95, 0, 0.35]], [0.6, [0.1, 0.1, 1]], [0.72, [0, 0.03, 1]], [1, [0, 0.05, 1]]],
    free: [[0, [0.65, -0.15, -0.3]], [0.3, [0.85, 0.3, 0.1]], [0.6, [0.1, 0.1, 0.7]], [0.72, [0.7, 0.4, -0.45]], [1, [0.65, 0.35, -0.4]]],
    chest: [[0, [0.02, -0.42, 0.04]], [0.12, [0.05, -0.6, 0]], [0.45, [0.06, 0.2, 0]], [0.6, [0.02, -0.4, 0]], [0.72, [0.2, 0.42, 0]], [1, [0.16, 0.36, 0]]],
    hips: [[0, [0, -0.07, 0.08]], [0.3, [0, -0.02, 0]], [0.55, [0, -0.1, -0.05]], [0.72, [0, -0.16, 0.16]], [1, [0, -0.13, 0.14]]],
    right: [[0, [0.04, 0.05, -0.25]], [0.15, [0, 0.14, 0]], [0.35, [0, 0.04, 0.06]], [0.55, [0, 0.07, 0.1]], [0.72, [0, 0, 0.5]], [1, [0, 0, 0.5]]],
    left: [[0, [0, 0, 0.36]], [0.3, [0, 0, 0.02]], [0.42, [0, 0.07, 0]], [0.55, [0, 0.01, -0.08]], [0.74, [0.06, 0.065, -0.36]], [1, [0.06, 0.06, -0.36]]],
    turn: [[0, [0]], [0.08, [0]], [0.5, [TAU]], [0.62, [TAU]], [1, [TAU]]],
  }),
];

/** Long-sleeve dance: slow arcs from side to side, a full turn, a low bow and an opening rise. Hands: right then left. */
const DANCE: { right: [number, Triple][]; left: [number, Triple][] } = {
  right: [[0, [0.35, -0.55, 0.5]], [0.125, [0.3, 0.88, 0.2]], [0.25, [0.88, 0.05, 0.3]], [0.375, [0.92, 0.22, 0.12]], [0.5, [0.2, 0.93, 0.05]], [0.625, [0.35, 0.85, 0.2]], [0.75, [0.02, -0.55, 0.62]], [0.875, [0.05, 0.75, 0.45]], [1, [0.35, -0.55, 0.5]]],
  left: [[0, [0.35, -0.55, 0.5]], [0.125, [0.9, 0.1, 0.25]], [0.25, [0.25, 0.9, 0.2]], [0.375, [0.92, 0.22, 0.12]], [0.5, [0.92, 0.08, 0.1]], [0.625, [0.9, 0.15, 0.2]], [0.75, [0.02, -0.55, 0.62]], [0.875, [0.05, 0.75, 0.45]], [1, [0.35, -0.55, 0.5]]],
};
const dance: Clip = {
  name: 'dance', duration: 12,
  pose(t) {
    // Shared body line: sideways shift, height, lean, twist and nod.
    const [shift, drop, lean, twist, nod] = keyed<number[]>([
      [0, [0, -0.05, 0, 0, 0.12]], [0.125, [-0.07, -0.05, -0.14, 0.2, -0.06]], [0.25, [0.07, -0.05, 0.14, -0.2, -0.06]], [0.375, [0, -0.02, 0, 0, -0.1]],
      [0.5, [0, -0.01, -0.03, 0, -0.08]], [0.625, [0, -0.03, 0.03, 0, -0.04]], [0.75, [0, -0.2, 0, 0, 0.36]], [0.875, [0, -0.04, 0, 0, -0.14]], [1, [0, -0.05, 0, 0, 0.12]],
    ], t, true);
    const breath = Math.sin(t * TAU * 8), turn = TAU * smoothstep(0.39, 0.64, t), step = smoothstep(0.38, 0.42, t) * smoothstep(0.65, 0.61, t), pace = t * TAU * 12;
    const arm = (keys: [number, Triple][]): ArmPose => {
      const to = keyed(keys, t, true), ahead = keyed(keys, (t + 0.02) % 1, true);
      // The palm trails the movement, which makes the wrist lead like a brush.
      return { to, palm: [0.35 - (ahead[0] - to[0]) * 3, -0.5 - (ahead[1] - to[1]) * 3, 0.5], pole: [0.8, -0.7, -0.35], curl: 0.16 + 0.05 * breath };
    };
    const foot = (side: number) => ({ target: new Vector3(0.02 * side, step * 0.07 * Math.max(0, Math.sin(pace) * side), 0.07 * side * (1 - step) - 0.1 * smoothstep(0.68, 0.75, t) * smoothstep(0.86, 0.8, t) * (side < 0 ? 1 : 0)), pitch: step * 0.3 * Math.max(0, Math.sin(pace) * side) });
    return {
      hips: new Vector3(shift, drop - 0.008 * breath, 0), hipsRot: new Euler(0.02, twist * 0.4, -lean * 0.4), chest: new Euler(0.02 + Math.max(0, nod) * 0.7, twist, lean), head: new Euler(nod, twist * 1.6, lean * 1.5), turn,
      feet: [foot(1), foot(-1)], arms: [arm(DANCE.left), arm(DANCE.right)],
    };
  },
};

/** Shy laugh: the right sleeve hides the mouth, the head dips and the shoulders shake. */
const laugh: Clip = {
  name: 'laugh', duration: 3.2, upper: true,
  pose(t) {
    const up = smoothstep(0, 0.16, t) * smoothstep(1, 0.84, t), shake = Math.sin(t * TAU * 11) * smoothstep(0.18, 0.28, t) * smoothstep(0.78, 0.6, t);
    return {
      hips: new Vector3(), hipsRot: new Euler(), chest: new Euler(0.1 * up + 0.018 * shake, 0.16 * up, 0.04 * up), head: new Euler(0.05 + 0.2 * up + 0.022 * shake, 0.24 * up, 0.13 * up),
      feet: [{ target: new Vector3(), pitch: 0 }, { target: new Vector3(), pitch: 0 }],
      arms: [
        { to: [lerp(0.25, -0.22, up), lerp(-0.92, -0.38, up), lerp(0.12, 0.5, up)], pole: [0.7, -0.8, -0.3], palm: [-0.4, lerp(0, 0.8, up), lerp(0, -0.3, up)], curl: 0.2 },
        { to: [lerp(0.25, -0.16, up), lerp(-0.92, 0.1 + 0.008 * shake, up), lerp(0.12, 0.42, up)], pole: [lerp(0.6, 1, up), lerp(-1, -0.45, up), 0.1], palm: [-0.2, -0.2, -1], point: [-1, 0.3, 0], curl: 0.22 },
      ],
    };
  },
};

/** Bashful: hands folded at the waist, eyes lowered and turned aside, a small sway. */
const shy: Clip = {
  name: 'shy', duration: 3, upper: true,
  pose(t) {
    const on = smoothstep(0, 0.18, t) * smoothstep(1, 0.82, t), sway = Math.sin(t * TAU * 2) * on;
    const hand = (reach: number): ArmPose => ({ to: [lerp(0.25, reach, on), lerp(-0.92, -0.66, on), lerp(0.12, 0.42, on)], pole: [0.9, -0.6, -0.3], palm: [-0.3, -0.2, -1], curl: 0.25 });
    return {
      hips: new Vector3(), hipsRot: new Euler(), chest: new Euler(0.05 * on, -0.16 * on + 0.05 * sway, 0.03 * sway), head: new Euler(0.03 + 0.2 * on, -0.34 * on + 0.05 * sway, -0.1 * on),
      feet: [{ target: new Vector3(), pitch: 0 }, { target: new Vector3(), pitch: 0 }], arms: [hand(-0.24), hand(-0.3)],
    };
  },
};

/** Welcome pose for the main screen: the left palm offers the way, the right hand rests at the waist. */
const rest: Clip = {
  name: 'rest', duration: 6,
  pose(t) {
    const b = Math.sin(t * TAU * 2), s = Math.sin(t * TAU);
    return {
      hips: new Vector3(-0.035 + 0.006 * s, -0.02 - 0.004 * b, 0), hipsRot: new Euler(0, 0.1, 0.04), chest: new Euler(0.012 * b - 0.02, 0.12 + 0.02 * s, -0.03), head: new Euler(0.03, 0.05 + 0.05 * s, 0.07),
      feet: [{ target: new Vector3(0.02, 0, 0.07), pitch: 0 }, { target: new Vector3(-0.01, 0, -0.04), pitch: 0 }],
      arms: [
        { to: [0.62, -0.12 + 0.02 * s, 0.52], pole: [0.5, -1, -0.2], palm: [0.1, 1, 0.25], point: [0.8, 0.12, 0.7], curl: 0.14 + 0.04 * b },
        { to: [-0.28, -0.6, 0.42], pole: [1, -0.5, -0.3], palm: [-0.2, -0.3, -1], curl: 0.2 },
      ],
    };
  },
};

/** Seated at ease: leaning on the right hand, legs stretched out to the left, the left palm raised to the moonlight. */
export const LOUNGE_HIPS = new Euler(-0.12, 0.75, 0.1);
const lounge: Clip = {
  name: 'lounge', duration: 8,
  pose(t) {
    const b = Math.sin(t * TAU * 2), s = Math.sin(t * TAU);
    return {
      hips: new Vector3(-0.22, SEAT, -0.05), hipsRot: LOUNGE_HIPS, chest: new Euler(0.012 * b, 0.3, 0.3 + 0.008 * s), head: new Euler(0.05, 0.02 + 0.04 * s, 0.1),
      feet: [{ target: new Vector3(0.86, -0.01, 0.34), pitch: 0, knee: [0.1, 0.75, 1], toe: new Euler(1.0, 1.25, 0) }, { target: new Vector3(0.98, -0.02, 0.16), pitch: 0, knee: [0.1, 0.55, 1], toe: new Euler(1.0, 1.25, 0) }],
      arms: [
        { to: [0.4, -0.12 + 0.02 * s, 0.55], pole: [0.4, -1, -0.1], palm: [-0.1, 1, 0.1], point: [0.7, 0.45, 0.5], curl: 0.16 + 0.04 * b },
        { to: [0.5, -0.78, -0.12], pole: [0.4, 0.1, -1], palm: [0.3, -1, 0], point: [0.9, -0.2, 0.3], curl: 0.05 },
      ],
    };
  },
};

/** Closed right hand, played over other clips while the sword is out. */
const hold: Clip = { name: 'hold', duration: 0.1, bones: /^finger.*\.R$/, pose: () => ({ hips: new Vector3(), hipsRot: new Euler(), chest: new Euler(), head: new Euler(), feet: [{ target: new Vector3(), pitch: 0 }, { target: new Vector3(), pitch: 0 }], arms: [{ swing: 0, out: 0, bend: 0 }, { swing: 0, out: 0, bend: 0, curl: 1 }] }) };

export const moves: Clip[] = [...swordplay, dance, laugh, shy, rest, lounge, hold];
