import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, Vector2, Vector3, type Object3D } from 'three';
import { loadArm } from '../core/assets.ts';
import { type HeroId, type WeaponKind } from '../shared/roster.ts';
import type { Body } from './body.ts';
import type { Stance } from './player.ts';

/** Every weapon is named after the hero who brought it; anyone can carry it. */
export type ArmId = HeroId | 'none';
export interface Arm { id: ArmId; name: string; kind: WeaponKind; /** Metres from the palm to the point. */ tip: number; pair?: boolean }
export const ARMS: readonly Arm[] = [
  { id: 'fox', name: 'Pedang giok', kind: 'sword', tip: 0.88 },
  { id: 'swordsman', name: 'Katana', kind: 'sword', tip: 1.13 },
  { id: 'wyrm', name: 'Pedang naga', kind: 'sword', tip: 1.75 },
  { id: 'assassin', name: 'Belati kembar', kind: 'sword', tip: 0.32, pair: true },
  { id: 'maiden', name: 'Busur miko', kind: 'bow', tip: 0.65 },
  { id: 'exorcist', name: 'Tombak bunga', kind: 'spear', tip: 1.0 },
  { id: 'fenwillow', name: 'Tongkat kelana', kind: 'staff', tip: 0.92 },
  { id: 'durnhelm', name: 'Lentera arwah', kind: 'staff', tip: 0.8 },
  { id: 'paladin', name: 'Kapak suci', kind: 'axe', tip: 0.88 },
  { id: 'thragmor', name: 'Kapak tulang', kind: 'axe', tip: 0.88 },
  { id: 'nyxarion', name: 'Sabit gerhana', kind: 'axe', tip: 0.98 },
  { id: 'midnight', name: 'Pedang malam', kind: 'sword', tip: 1.16 },
  { id: 'none', name: 'Tangan kosong', kind: 'none', tip: 0 },
];
export const arm = (id: ArmId): Arm => ARMS.find((a) => a.id === id)!;
/** What a hero carries until told otherwise. */
export const ownArm = (body: Body): ArmId => (body.hero.weapon === 'none' ? 'none' : body.hero.id);

const BLADE = 0.8, GUARD = 0.085;
/** Straight double-edged blade along +Y, gripped at the origin. */
export function forge(): Group {
  const steel = new MeshStandardMaterial({ color: 0xdfe9ee, metalness: 0.75, roughness: 0.22, emissive: 0x6fb4c8, emissiveIntensity: 0.12, flatShading: true });
  const gold = new MeshStandardMaterial({ color: 0xd9a441, metalness: 0.85, roughness: 0.32 }), silk = new MeshStandardMaterial({ color: 0x9d1420, roughness: 0.7 });
  // Diamond section tapering to the point.
  const rows: [y: number, half: number][] = [[0, 0.017], [0.5, 0.0145], [0.92, 0.0115], [1, 0]], place: number[] = [], index: number[] = [];
  for (const [y, w] of rows) place.push(-w, y * BLADE, 0, 0, y * BLADE, w * 0.24, w, y * BLADE, 0, 0, y * BLADE, -w * 0.24);
  for (let r = 0; r < rows.length - 1; r++) for (let k = 0; k < 4; k++) {
    const a = r * 4 + k, b = r * 4 + ((k + 1) % 4);
    index.push(a, b, a + 4, b, b + 4, a + 4);
  }
  const edge = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(place), 3)).setIndex(index);
  edge.computeVertexNormals();
  const sword = new Group(), add = (geometry: BufferGeometry, material: MeshStandardMaterial, y: number, x = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, 0);
    mesh.castShadow = true;
    sword.add(mesh);
    return mesh;
  };
  add(edge, steel, GUARD);
  add(new LatheGeometry([[0, -0.012], [0.02, -0.01], [0.026, 0.002], [0.019, 0.016], [0, 0.02]].map(([x, y]) => new Vector2(x, y)), 12), gold, GUARD).scale.z = 0.6;
  for (const side of [-1, 1]) add(new BoxGeometry(0.036, 0.011, 0.013), gold, GUARD + 0.005, side * 0.034).rotation.z = side * 0.38;
  add(new CylinderGeometry(0.0115, 0.0125, 0.15, 10), silk, 0);
  for (let k = -2; k <= 2; k++) add(new CylinderGeometry(0.0131, 0.0131, 0.004, 10), gold, k * 0.028);
  add(new SphereGeometry(0.0175, 12, 8), gold, -0.085);
  add(new CylinderGeometry(0.0015, 0.0015, 0.06, 5), silk, -0.13);
  add(new CylinderGeometry(0.004, 0.0125, 0.11, 8), silk, -0.21);
  return sword;
}

/** Clips for each class of weapon, best first; a hero uses the first set known in full. */
const MOVES: Record<WeaponKind, string[][]> = {
  sword: [['slash', 'slash2', 'slash3'], ['slash1', 'slash2', 'slash3'], ['slash', 'strike', 'thrust']],
  axe: [['cleave', 'cleave2', 'chop'], ['slash', 'slash3', 'slash2'], ['slash1', 'slash3', 'slash2'], ['chop', 'slash', 'strike']],
  club: [['chop', 'cleave', 'bash'], ['slash', 'slash2'], ['slash1', 'slash2'], ['strike', 'chop']],
  spear: [['pierce', 'arc', 'twirl'], ['thrust', 'slash', 'spin'], ['thrust', 'slash1', 'slash3'], ['thrust', 'slash', 'strike']],
  staff: [['staff1', 'staffspin', 'slash2'], ['slash', 'thrust', 'spin'], ['slash1', 'thrust', 'slash3'], ['slash', 'thrust', 'strike']],
  bow: [['shoot']],
  none: [['jab', 'cross', 'kick1'], ['claw1', 'claw2', 'claw3'], ['hex1', 'hex2', 'wide'], ['kick2', 'flipkick'], ['jab', 'cross', 'strike'], ['thrust', 'spin'], ['thrust', 'slash2']],
};
const REACH: Record<WeaponKind, Pick<Stance, 'lunge' | 'speed' | 'cut'>> = {
  sword: { lunge: 2.2, speed: 1.12, cut: [0.24, 0.62] }, axe: { lunge: 1.6, speed: 0.96, cut: [0.3, 0.66] }, club: { lunge: 1.6, speed: 1, cut: [0.3, 0.66] },
  spear: { lunge: 2.8, speed: 1.08, cut: [0.22, 0.62] }, staff: { lunge: 1.8, speed: 1.1, cut: [0.2, 0.7] }, bow: { lunge: 0, speed: 1.15, cut: [0.5, 0.7] }, none: { lunge: 1.8, speed: 1.15, cut: [0.25, 0.6] },
};

/** How this hero fights with that weapon. With their own they keep their own moves. */
export function stance(body: Body, { id, kind }: Arm): Stance {
  const clips = id === ownArm(body) && kind !== 'bow' ? [...body.hero.combo] : MOVES[kind].find((set) => set.every((c) => body.has(c))) ?? [body.first('slash', 'slash1', 'interact')];
  return { clips, ...REACH[kind], next: 0.8, trail: kind !== 'bow' && kind !== 'none' };
}

/** Held against the thumb by their owners. */
const TURNED = new Set<ArmId>(['wyrm', 'swordsman', 'assassin', 'thragmor']);

/** Puts a weapon into the hands of a body and takes the previous one out. The one modelled on the body comes back when it is chosen. */
export class Grasp {
  private held: Object3D[] = [];
  private asked: ArmId = 'none';

  /** Resolves with the thing in the main hand, or null when another choice came first or the hands are empty. */
  async take(body: Body, id: ArmId): Promise<Object3D | null> {
    this.asked = id;
    const own = id === ownArm(body) && !!body.hero.carrier, it = arm(id);
    const model = own || id === 'none' ? null : id === 'fox' ? forge() : await loadArm(id);
    if (this.asked !== id) return null;
    for (const thing of this.held) thing.removeFromParent();
    this.held = [];
    body.armed = own;
    if (own) { const edge = new Group(); edge.rotation.x = TURNED.has(id) ? Math.PI : 0; body.grip.add(edge); this.held.push(edge); return edge; }
    if (!model) return null;
    // Arms are in metres, whatever the size of the hero.
    const fit = (thing: Object3D, hand: Object3D) => { hand.add(thing); thing.scale.setScalar(1 / hand.getWorldScale(new Vector3()).x); this.held.push(thing); return thing; };
    const main = fit(model, it.kind === 'bow' ? body.offGrip : body.grip);
    if (it.pair) fit(model.clone(), body.offGrip);
    return main;
  }
}
