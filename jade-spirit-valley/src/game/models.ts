import { CylinderGeometry, Mesh, type Object3D } from 'three';
import { TIERS, type Item } from './items.ts';
import { Sculpt, type Point } from './shapes.ts';

const cache = new Map<string, Mesh>();
/** Copies share geometry and materials, so any number of them is cheap. */
const cached = (key: string, make: () => Sculpt): Mesh => {
  let mesh = cache.get(key);
  if (!mesh) cache.set(key, (mesh = make().mesh()));
  const copy = mesh.clone();
  copy.castShadow = copy.receiveShadow = true;
  return copy;
};
const WOOD = '#8d5f35', DARK = '#5d3c22', ROPE = '#c9b07a', CORD = '#6e2430';

/** Tools and weapons: origin in the palm, +Y towards the point, the cutting side along +Z. */
export function toolModel({ id, tier = 0, tool, color }: Item): Object3D {
  const t = TIERS[tier], { trim } = t, stone = tier === 0, high = tier >= 4, head = stone ? 'stone' : 'metal';
  return cached(`tool:${id}`, () => {
    const s = new Sculpt(id.length * 31 + tier), handle = (from: number, to: number, r = 0.015) => {
      s.rod('wood', stone ? WOOD : DARK, r * 1.08, r * 0.94, to - from, [0, (from + to) / 2, 0]);
      if (stone) return;
      for (let i = 0; i < 5; i++) s.ring('cloth', trim, r * 1.05, 0.0035, [0, -0.05 + i * 0.025, 0], [Math.PI / 2, 0, 0]);
      s.ball('metal', color, r * 1.5, [0, from, 0]);
    };
    const bind = (y: number, r = 0.021) => { for (let i = -2; i <= 2; i++) s.ring(stone ? 'cloth' : 'metal', stone ? ROPE : trim, r, 0.0045, [0, y + i * 0.011, 0], [Math.PI / 2 + i * 0.09, 0, 0]); };
    const jewel = (at: Point, r = 0.013) => { if (high) s.gem(trim, r, at, 'glow'); };
    const SIDE: Point = [0, -Math.PI / 2, 0];
    switch (tool!.kind) {
      case 'axe':
        handle(-0.24, 0.5);
        if (stone) s.chunk('stone', color, 0.075, [0, 0.42, 0.045], [0.42, 0.85, 1.25]);
        else s.plate('metal', color, [[-0.045, 0.035], [0.03, 0.03], [0.1, 0.1], [0.135, 0.02], [0.13, -0.05], [0.09, -0.115], [0.03, -0.03], [-0.045, -0.035]], 0.024, [0, 0.42, 0], SIDE, 0.009);
        if (!stone && tier >= 2) s.plate('metal', trim, [[-0.045, 0.026], [-0.1, 0.0], [-0.045, -0.026]], 0.018, [0, 0.42, 0], SIDE);
        bind(0.42); jewel([0.014, 0.42, 0.02]);
        break;
      case 'pickaxe':
        handle(-0.24, 0.48);
        if (stone) { for (const [z, k, tilt] of [[0.105, 1, 0.22], [-0.095, 0.85, -0.2]]) s.add('stone', color, new CylinderGeometry(0.012 * k, 0.036 * k, 0.24 * k, 6, 3), [0, 0.418 - 0.012, z], [Math.PI / 2 * Math.sign(z) + tilt, 0, 0]); s.chunk('stone', color, 0.046, [0, 0.42, 0], [0.75, 0.85, 1.1]); }
        else {
          const arc = (n: number, w: number) => Array.from({ length: n }, (_, i) => { const u = (i / (n - 1)) * 2 - 1; return [u * 0.235, -0.075 * u * u + w * (1 - Math.abs(u) ** 1.6)] as [number, number]; });
          s.plate('metal', color, [...arc(11, 0.026), ...arc(11, -0.026).reverse().slice(1, -1)], 0.032, [0, 0.43, 0], SIDE, 0.01);
          s.box('metal', trim, [0.044, 0.065, 0.055], [0, 0.425, 0]);
        }
        bind(0.375); jewel([0.024, 0.425, 0], 0.016);
        break;
      case 'shovel':
        handle(-0.3, 0.42);
        s.plate(head, color, [[-0.075, 0], [0.075, 0], [0.08, 0.12], [0.045, 0.2], [0, 0.225], [-0.045, 0.2], [-0.08, 0.12]], 0.018, [0, 0.4, 0], [0.12, 0, 0]);
        bind(0.4, 0.019);
        break;
      case 'club':
        handle(-0.12, 0.2, 0.018);
        s.lathe(stone ? 'wood' : 'metal', color, [[0.02, 0.14], [0.034, 0.24], [0.052, 0.42], [0.058, 0.52], [0.045, 0.585], [0, 0.6]], undefined, stone ? 9 : 8);
        for (let i = 0; i < (stone ? 5 : 12); i++) { const a = i * 2.4, y = 0.32 + i * (stone ? 0.045 : 0.02); if (stone) s.ball('wood', DARK, 0.017, [Math.cos(a) * 0.046, y, Math.sin(a) * 0.046], [1, 0.8, 1]); else s.add('metal', trim, new Sculpt().rod('metal', trim, 0.013, 0.001, 0.04).build().geometry, [Math.cos(a) * 0.062, y, Math.sin(a) * 0.062], [0, -a, -Math.PI / 2]); }
        break;
      case 'sword': {
        const long = 0.82, w = stone ? 0.034 : 0.024 + tier * 0.0012;
        const edge: [number, number][] = [[-w, 0], [w, 0], [w * 0.92, long * 0.55], [w * 1.04, long * 0.8], [0, long], [-w * 1.04, long * 0.8], [-w * 0.92, long * 0.55]];
        s.plate(head, stone ? '#6d737b' : color, edge, stone ? 0.02 : 0.011, [0, 0.09, 0], SIDE, stone ? 0.008 : 0.0045);
        if (!stone) { s.plate(high ? 'glow' : 'metal', trim, [[-0.0035, 0], [0.0035, 0], [0.0015, long * 0.72], [-0.0015, long * 0.72]], 0.0135, [0, 0.1, 0], SIDE, 0.001); s.plate('metal', trim, [[-0.07, 0.022], [-0.04, 0.0], [0.04, 0.0], [0.07, 0.022], [0.05, -0.012], [-0.05, -0.012]], 0.024, [0, 0.085, 0], SIDE, 0.006); }
        else s.box('wood', DARK, [0.03, 0.022, 0.12], [0, 0.085, 0]);
        handle(-0.09, 0.08, 0.014); jewel([0.014, 0.088, 0]);
        if (!stone) s.tube('cloth', trim, [[0, -0.1, 0], [0.012, -0.16, 0.012], [0, -0.24, 0]], 0.0045);
        break;
      }
      case 'spear':
        handle(-0.85, 0.85, 0.0155);
        s.plate(head, stone ? '#4d5560' : color, [[-0.018, 0], [-0.04, 0.06], [-0.028, 0.16], [0, 0.27], [0.028, 0.16], [0.04, 0.06], [0.018, 0]], stone ? 0.02 : 0.014, [0, 0.83, 0], SIDE, 0.005);
        bind(0.83, 0.018);
        for (let i = 0; i < 9; i++) { const a = i * 0.7; s.link('cloth', stone ? ROPE : trim, [0, 0.8, 0], [Math.cos(a) * 0.05, 0.68, Math.sin(a) * 0.05], 0.004, 0.007, 5); }
        break;
      case 'staff':
        s.rod('wood', '#93ad58', 0.017, 0.016, 1.7, [0, 0.1, 0]);
        for (let i = 0; i < 7; i++) s.ring('wood', '#6d8a3e', 0.0175, 0.003, [0, -0.62 + i * 0.24, 0], [Math.PI / 2, 0, 0]);
        s.lathe('metal', '#b98f3f', [[0, 0], [0.022, 0.01], [0.022, 0.07], [0, 0.085]], [0, 0.93, 0]);
        break;
      case 'bow': {
        const limb = (d: 1 | -1): Point[] => [[0, 0.05 * d, 0], [0, 0.22 * d, 0.035], [0, 0.42 * d, 0], [0, 0.56 * d, -0.1], [0, 0.63 * d, -0.09]];
        for (const d of [1, -1] as const) { s.tube(stone ? 'wood' : 'metal', stone ? WOOD : color, limb(d), 0.0125); s.ring(stone ? 'cloth' : 'metal', stone ? ROPE : trim, 0.014, 0.004, [0, 0.42 * d, 0], [Math.PI / 2, 0, 0]); s.link('cloth', '#efe6d2', [0, 0.62 * d, -0.09], [0, 0, -0.11], 0.0016, 0.0016, 4); }
        s.rod('cloth', stone ? ROPE : trim, 0.017, 0.017, 0.13, [0, 0, 0]); jewel([0, 0.09, 0.02]);
        break;
      }
      case 'shield': {
        // Worn on the left arm: +X looks away from the body.
        const wooden = id === 'woodshield', r = 0.3;
        s.add(wooden ? 'wood' : 'metal', color, new Sculpt().lathe('wood', color, [[0, 0.075], [r * 0.45, 0.062], [r * 0.85, 0.025], [r, 0], [r * 0.97, -0.012], [0, 0.05]], undefined, 28).build().geometry, [0.05, 0, 0], [0, 0, -Math.PI / 2]);
        s.ring('metal', wooden ? '#6d6a66' : trim, r * 0.985, 0.014, [0.05, 0, 0], [0, Math.PI / 2, 0]);
        s.ball('metal', wooden ? '#6d6a66' : trim, 0.06, [0.115, 0, 0], [0.7, 1, 1]);
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; s.ball('metal', wooden ? '#6d6a66' : trim, 0.014, [0.085, Math.sin(a) * r * 0.78, Math.cos(a) * r * 0.78]); }
        jewel([0.16, 0, 0], 0.032);
        break;
      }
      case 'rod':
        s.link('wood', '#93ad58', [0, -0.25, 0], [0, 0.6, 0.06], 0.013, 0.009).link('wood', '#93ad58', [0, 0.6, 0.06], [0, 1.5, 0.3], 0.009, 0.0035);
        s.rod('cloth', CORD, 0.017, 0.017, 0.16, [0, 0, 0]);
        break;
      case 'torch':
        handle(-0.2, 0.26, 0.017);
        s.rod('cloth', '#4a3524', 0.028, 0.034, 0.12, [0, 0.3, 0]); s.chunk('glow', '#ff8a2a', 0.034, [0, 0.39, 0], [0.8, 1.7, 0.8]);
    }
    return s;
  });
}
/** Metres from the palm to the end that hits. */
export const reachOf = ({ tool }: Item): number => ({ axe: 0.5, pickaxe: 0.45, shovel: 0.6, club: 0.6, sword: 0.9, spear: 1.1, staff: 0.95, bow: 0.6, shield: 0, rod: 1.5, torch: 0.4 })[tool!.kind];

/** What lies on the ground after it was dropped or grew there; about the size of a hand. */
export function lootModel(it: Item): Object3D {
  if (it.tool) return toolModel(it);
  const { glyph, color, id } = it;
  return cached(`loot:${id}`, () => {
    const s = new Sculpt([...id].reduce((h, ch) => h * 31 + ch.charCodeAt(0), 7) >>> 0);
    switch (glyph) {
      case 'log': s.rod('wood', color, 0.075, 0.07, 0.42, [0, 0.075, 0], [0, 0, Math.PI / 2], 12); for (const x of [-1, 1]) s.rod('wood', '#d9b07a', 0.063, 0.063, 0.006, [x * 0.211, 0.075, 0], [0, 0, Math.PI / 2], 12); break;
      case 'branch': s.link('wood', color, [-0.26, 0.02, 0], [0.24, 0.03, 0.05], 0.014, 0.009).link('wood', color, [0.02, 0.025, 0.02], [0.17, 0.05, -0.12], 0.009, 0.004).link('wood', color, [-0.1, 0.02, 0.01], [0.0, 0.05, 0.13], 0.008, 0.003); break;
      case 'bamboo': for (const z of [-0.035, 0.035]) { s.rod('wood', color, 0.03, 0.03, 0.46, [0, 0.03, z], [0, 0, Math.PI / 2]); for (const x of [-0.14, 0.02, 0.17]) s.ring('wood', '#5f8638', 0.031, 0.004, [x, 0.03, z], [0, Math.PI / 2, 0]); } break;
      case 'fiber': for (let i = 0; i < 14; i++) s.tube('cloth', color, [[-0.13, 0.015, s.random(-0.03, 0.03)], [0, 0.05 + s.random(0, 0.02), s.random(-0.025, 0.025)], [0.13 + s.random(0, 0.05), 0.012, s.random(-0.07, 0.07)]], 0.005, 4); s.ring('cloth', '#7d8f45', 0.032, 0.008, [-0.02, 0.045, 0], [0, Math.PI / 2, 0]); break;
      case 'rock': s.chunk('stone', color, 0.095, [0, 0.055, 0], [1.1, 0.75, 0.9]); break;
      case 'dust': s.lathe('stone', color, [[0.13, 0], [0.1, 0.035], [0.045, 0.075], [0, 0.088]]); s.chunk('stone', color, 0.03, [0.12, 0.012, 0.05]); break;
      case 'lump': s.chunk('stone', id === 'coal' || id === 'charcoal' ? color : '#77716c', 0.08, [0, 0.055, 0], [1.1, 0.8, 0.95]); if (id !== 'coal' && id !== 'charcoal') for (let i = 0; i < 7; i++) { const a = i * 0.9; s.chunk('metal', color, 0.026, [Math.cos(a) * 0.065, 0.07 + s.random(-0.02, 0.03), Math.sin(a) * 0.055], [1, 1, 1], 0); } break;
      case 'gem': s.crystal(color, 0.032, 0.17, [0, 0, 0], [0.1, 0, 0.08]).crystal(color, 0.024, 0.12, [0.035, 0, 0.01], [0.1, 0, -0.55]).crystal(color, 0.02, 0.1, [-0.035, 0, 0], [-0.3, 0, 0.6]); break;
      case 'shard': s.plate('stone', color, [[-0.05, 0], [0.04, -0.01], [0.055, 0.07], [0.01, 0.17], [-0.03, 0.09]], 0.03, [0, 0.02, 0.03], [-1.25, 0, 0.4]); break;
      case 'hide': s.box('cloth', color, [0.26, 0.035, 0.2], [0, 0.02, 0], undefined, 0.016).box('cloth', color, [0.23, 0.03, 0.17], [0.005, 0.05, 0], [0, 0.1, 0], 0.014).ring('cloth', ROPE, 0.05, 0.007, [0, 0.03, 0], [0, 0, 0]); break;
      case 'bone': s.link('stone', color, [-0.12, 0.025, 0], [0.12, 0.025, 0.02], 0.016); for (const [x, z] of [[-0.13, 0.017], [-0.13, -0.017], [0.13, 0.037], [0.13, 0.003]]) s.ball('stone', color, 0.024, [x, 0.026, z]); break;
      case 'feather': s.plate('cloth', color, [[0, -0.12], [0.03, -0.02], [0.024, 0.09], [0, 0.14], [-0.024, 0.09], [-0.03, -0.02]], 0.006, [0, 0.012, 0], [-1.5, 0, 0.5], 0.001).link('stone', '#f4f1e6', [0, 0.017, 0.18], [0, 0.017, -0.12], 0.003); break;
      case 'meat': s.chunk('cloth', color, 0.09, [0, 0.055, 0], [1.25, 0.65, 0.9]).link('stone', '#efe5cf', [0.08, 0.05, 0], [0.19, 0.055, 0.02], 0.014).ball('stone', '#efe5cf', 0.021, [0.2, 0.055, 0.02]); break;
      case 'fish': s.ball('cloth', color, 0.09, [0, 0.04, 0], [1.5, 0.45, 0.62]).plate('cloth', color, [[0, 0], [0.09, 0.055], [0.07, 0], [0.09, -0.055]], 0.012, [0.12, 0.04, 0], [Math.PI / 2, 0, 0], 0.003).ball('stone', '#141414', 0.009, [-0.09, 0.055, 0.03]); break;
      case 'leaf': for (let i = 0; i < 5; i++) { const a = i * 1.26; s.plate('cloth', color, [[0, 0], [0.028, 0.05], [0.02, 0.11], [0, 0.15], [-0.02, 0.11], [-0.028, 0.05]], 0.005, [Math.sin(a) * 0.012, 0.01, Math.cos(a) * 0.012], [0.85, a, 0], 0.001); } break;
      case 'mushroom': for (const [x, z, k] of [[0, 0, 1], [0.06, 0.03, 0.7], [-0.045, 0.045, 0.6]]) s.rod('cloth', '#efe3cc', 0.014 * k, 0.012 * k, 0.09 * k, [x, 0.045 * k, z]).lathe('cloth', color, [[0, 0.055 * k], [0.03 * k, 0.045 * k], [0.05 * k, 0.012 * k], [0.046 * k, 0], [0, 0.008 * k]], [x, 0.07 * k, z]); break;
      case 'flower': for (const [n, tilt, k] of [[8, 0.95, 1], [6, 0.45, 0.85]]) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + k; s.plate('cloth', color, [[0, 0], [0.026 * k, 0.05 * k], [0.016 * k, 0.1 * k], [0, 0.12 * k], [-0.016 * k, 0.1 * k], [-0.026 * k, 0.05 * k]], 0.005, [Math.sin(a) * 0.015, 0.02, Math.cos(a) * 0.015], [tilt, a, 0], 0.001); } s.ball('cloth', '#f4cf55', 0.02, [0, 0.035, 0], [1, 0.7, 1]); break;
      case 'shell': for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 1.9; s.link('stone', i % 2 ? color : '#fbe6da', [0, 0.018, 0.05], [Math.sin(a) * 0.09, 0.03, 0.05 - Math.cos(a) * 0.1], 0.006, 0.017, 6); } break;
      case 'seed': for (const [x, z] of [[0, 0], [0.04, 0.02], [-0.02, 0.04]]) s.ball('wood', color, 0.022, [x, 0.02, z], [0.8, 1, 0.8]); break;
      case 'ingot': s.add('metal', color, new CylinderGeometry(0.05, 0.066, 0.05, 4).toNonIndexed().rotateY(Math.PI / 4), [0, 0.026, 0], [0, 0.4, 0], [2.1, 1, 1]); break;
      case 'plank': for (let i = 0; i < 3; i++) s.box('wood', color, [0.44, 0.022, 0.1], [i * 0.01, 0.012 + i * 0.024, i * 0.012], [0, i * 0.12, 0], 0.004); break;
      case 'brick': s.box('stone', color, [0.2, 0.065, 0.1], [0, 0.034, 0.055]).box('stone', color, [0.2, 0.065, 0.1], [0.02, 0.034, -0.055], [0, 0.08, 0]).box('stone', color, [0.2, 0.065, 0.1], [0, 0.1, 0], [0, 0.5, 0]); break;
      case 'glass': s.box('gem', color, [0.2, 0.012, 0.16], [0, 0.01, 0], undefined, 0.003).box('gem', color, [0.19, 0.012, 0.15], [0.01, 0.025, 0], [0, 0.15, 0], 0.003); break;
      case 'orb': s.ball('glow', color, 0.045, [0, 0.06, 0]).ring('metal', '#c9a04a', 0.055, 0.005, [0, 0.06, 0], [1.2, 0, 0]); break;
      case 'bowl': s.lathe('stone', '#d8cfc0', [[0.03, 0], [0.07, 0.02], [0.095, 0.07], [0.088, 0.07], [0.06, 0.02], [0, 0.015]]).lathe('cloth', color, [[0.082, 0.056], [0, 0.056]]); break;
      case 'pill': for (const [x, z] of [[0, 0], [0.04, 0.01], [0.015, 0.04]]) s.ball('gem', color, 0.022, [x, 0.022, z]); break;
      case 'arrow': for (let i = 0; i < 5; i++) { const z = i * 0.018 - 0.036; s.rod('wood', '#b98d58', 0.004, 0.004, 0.6, [0, 0.012 + (i % 2) * 0.012, z], [0, 0, Math.PI / 2], 5).add('metal', color, new Sculpt().rod('metal', color, 0.011, 0, 0.045).build().geometry, [0.32, 0.012 + (i % 2) * 0.012, z], [0, 0, -Math.PI / 2]).box('cloth', '#d8dfe8', [0.07, 0.022, 0.002], [-0.27, 0.012 + (i % 2) * 0.012, z]); } break;
      default: {
        const t = it.tier ?? 0, { trim } = TIERS[t], set = it.slot && !['shoulder', 'gloves', 'belt', 'necklace', 'ring1', 'artifact'].includes(it.slot), plate = set ? (id.startsWith('wood') ? 'wood' : t ? 'metal' : 'stone') : id === 'obsidianpauldron' ? 'stone' : 'cloth', edge = t ? 'metal' : 'cloth', rim = t ? trim : ROPE;
        const curve = (color: string, profile: readonly (readonly [number, number])[], at: Point, scale: number | Point = 1, turn: Point = [0, 0, 0]) => s.add(plate, color, new Sculpt().lathe(plate, color, profile, undefined, 22).build().geometry, at, turn, scale);
        const pair = (make: (x: number, side: number) => void) => { for (const side of [-1, 1]) make(side * 0.08, side); };
        switch (glyph) {
          case 'helmet':
            curve(color, [[0.105, 0], [0.115, 0.05], [0.108, 0.11], [0.075, 0.165], [0.02, 0.19], [0, 0.192]], [0, 0.05, 0], [1, 1, 1.12]);
            s.ring(edge, rim, 0.114, 0.011, [0, 0.055, 0], [Math.PI / 2, 0, 0]).box(edge, rim, [0.018, 0.14, 0.02], [0, 0.17, 0.095], [-0.42, 0, 0]).gem(trim, 0.02, [0, 0.115, 0.135], t >= 4 ? 'glow' : 'gem');
            if (t >= 1) for (const x of [-1, 1]) s.plate('metal', color, [[0, 0.03], [0.055, 0.02], [0.05, -0.085], [0.015, -0.1]], 0.012, [x * 0.112, 0.045, 0.04], [0, x * Math.PI / 2, 0]);
            if (t >= 2) s.tube('cloth', trim, [[0, 0.24, 0], [0, 0.3, -0.05], [0, 0.26, -0.14], [0, 0.16, -0.19]], 0.018);
            break;
          case 'chest':
            curve(color, [[0.13, 0], [0.12, 0.05], [0.145, 0.16], [0.155, 0.23], [0.12, 0.29], [0.07, 0.31]], [0, 0, 0], [1.12, 1, 0.72]);
            s.ring(edge, rim, 0.128, 0.013, [0, 0.03, 0], [Math.PI / 2, 0, 0]).box(edge, rim, [0.02, 0.24, 0.015], [0, 0.16, 0.103], [0.1, 0, 0]).gem(trim, 0.026, [0, 0.21, 0.125], t >= 4 ? 'glow' : 'gem');
            for (const x of [-1, 1]) curve(color, [[0.075, 0], [0.07, 0.03], [0.045, 0.06], [0, 0.07]], [x * 0.17, 0.225, 0], 1, [0, 0, x * -0.5]);
            break;
          case 'arms': pair((x) => { curve(color, [[0.036, 0], [0.042, 0.1], [0.058, 0.2], [0.054, 0.2]], [x, 0, 0]); for (const y of [0.02, 0.1, 0.18]) s.ring(edge, rim, 0.038 + y * 0.09, 0.006, [x, y, 0], [Math.PI / 2, 0, 0]); }); break;
          case 'legs': pair((x) => { curve(color, [[0.045, 0], [0.056, 0.13], [0.062, 0.15], [0.05, 0.17], [0.07, 0.31], [0.066, 0.31]], [x, 0, 0]); s.ball(plate, color, 0.042, [x, 0.155, 0.045]).ring(edge, rim, 0.067, 0.008, [x, 0.295, 0], [Math.PI / 2, 0, 0]); }); break;
          case 'boots': pair((x) => { curve(color, [[0.043, 0.02], [0.045, 0.1], [0.056, 0.17], [0.052, 0.17]], [x, 0, 0]); s.ball(plate, color, 0.05, [x, 0.03, 0.055], [0.9, 0.62, 1.75]).box('cloth', DARK, [0.085, 0.016, 0.19], [x, 0.004, 0.04]).ring(edge, rim, 0.055, 0.008, [x, 0.165, 0], [Math.PI / 2, 0, 0]); }); break;
          case 'gloves': pair((x, side) => { s.box('cloth', color, [0.075, 0.1, 0.035], [x, 0.1, 0], undefined, 0.016); for (let i = 0; i < 4; i++) s.rod('cloth', color, 0.0095, 0.0085, 0.06, [x - 0.028 + i * 0.0187, 0.175 + (i % 3 ? 0.006 : 0), 0]); s.rod('cloth', color, 0.011, 0.009, 0.055, [x - side * 0.048, 0.115, 0], [0, 0, side * 0.6]).ring('cloth', ROPE, 0.034, 0.007, [x, 0.05, 0], [Math.PI / 2, 0, 0]); }); break;
          case 'shoulder': pair((x, side) => { for (let i = 0; i < 3; i++) curve(color, [[0.085, 0], [0.078, 0.035], [0.045, 0.07], [0, 0.082]], [x * (1 + i * 0.16), 0.09 - i * 0.035, 0], [1, 1, 1.1], [0, 0, side * -(0.3 + i * 0.28)]); }); break;
          case 'belt': s.add('cloth', color, new Sculpt().ring('cloth', color, 0.13, 0.02).build().geometry, [0, 0.03, 0], [Math.PI / 2, 0, 0], [1, 0.8, 1.6]).box('metal', '#c9a04a', [0.06, 0.055, 0.014], [0, 0.03, 0.125]); break;
          case 'ring': s.ring('metal', color, 0.03, 0.006, [0, 0.036, 0]).gem(id === 'spatialring' ? '#b58cff' : '#8fe6ff', 0.014, [0, 0.078, 0]); break;
          case 'necklace': s.ring('metal', '#c9a04a', 0.07, 0.004, [0, 0.1, 0]).gem(color, 0.03, [0, 0.015, 0]); break;
          default: s.lathe('metal', '#c9a04a', [[0.05, 0], [0.055, 0.02], [0.03, 0.03]]).ball('glow', color, 0.042, [0, 0.085, 0], [0.9, 1.2, 0.9]).lathe('metal', '#c9a04a', [[0.05, 0.135], [0.03, 0.165], [0, 0.175]]).ring('metal', '#c9a04a', 0.026, 0.004, [0, 0.198, 0]);
            for (let i = 0; i < 6; i++) { const a = i * 1.047; s.link('metal', '#c9a04a', [Math.cos(a) * 0.05, 0.02, Math.sin(a) * 0.05], [Math.cos(a) * 0.05, 0.14, Math.sin(a) * 0.05], 0.004); }
        }
      }
    }
    return s;
  });
}
export { cached };
export const palette = { WOOD, DARK, ROPE, CORD };
