export type HeroId = 'fox' | 'swordsman' | 'maiden' | 'fenwillow' | 'shirayume' | 'exorcist' | 'assassin' | 'morvessa' | 'paladin' | 'thragmor' | 'durnhelm' | 'wyrm' | 'nyxarion' | 'azure' | 'midnight' | 'mirror' | 'shadow' | 'saint';
export type WeaponKind = 'sword' | 'bow' | 'staff' | 'spear' | 'axe' | 'club' | 'none';

export interface Hero {
  id: HeroId;
  name: string;
  role: string;
  /** Colour of spirit light, bolts and blade trails. */
  spirit: number;
  scale?: number;
  /** Ground speed factor and share of damage held off. */
  pace?: number;
  guard?: number;
  /** Class of the weapon modelled on the body; it shows on the main screen and whenever an item of that class is held. */
  weapon: WeaponKind;
  /** Bones that carry it. */
  carrier?: string[];
  /** Three blows, the bolt, and two moves shown off when touched. */
  combo: [string, string, string];
  cast: string;
  greet: [string, string];
}

/** Playable characters, in the order of the main screen. */
export const HEROES: readonly Hero[] = [
  { id: 'fox', name: 'Rubah Langit', role: 'Siluman ekor sembilan', spirit: 0x8a20ff, weapon: 'sword', combo: ['slash1', 'slash2', 'slash3'], cast: 'cast', greet: ['laugh', 'shy'] },
  { id: 'swordsman', name: 'Pendekar Pedang', role: 'Pendekar', spirit: 0x57c8ff, weapon: 'sword', carrier: ['blade'], combo: ['cut1', 'cut2', 'whirl'], cast: 'cast', greet: ['thrust', 'flurry'] },
  { id: 'maiden', name: 'Miko Pemanah', role: 'Pemanah', spirit: 0xff5a4a, pace: 1.1, weapon: 'bow', carrier: ['bow'], combo: ['kick2', 'bowhit', 'flipkick'], cast: 'shoot', greet: ['skyward', 'kneelshot'] },
  { id: 'fenwillow', name: 'Fenwillow', role: 'Biksu', spirit: 0x6fe07a, pace: 1.05, guard: 0.08, weapon: 'staff', carrier: ['held'], combo: ['jab', 'cross', 'kick1'], cast: 'palm', greet: ['staffspin', 'staff1'] },
  { id: 'shirayume', name: 'Shirayume', role: 'Siluman rubah', spirit: 0xff9a5a, pace: 1.12, weapon: 'none', combo: ['claw1', 'claw2', 'claw3'], cast: 'sting', greet: ['lash', 'rage'] },
  { id: 'exorcist', name: 'Yan Hua', role: 'Penombak', spirit: 0xff4438, guard: 0.05, weapon: 'spear', carrier: ['held'], combo: ['pierce', 'arc', 'twirl'], cast: 'cast', greet: ['twirl', 'arc'] },
  { id: 'assassin', name: 'Elf Bayangan', role: 'Asasin', spirit: 0xb03cff, pace: 1.16, weapon: 'sword', carrier: ['held', 'heldL'], combo: ['dag1', 'dag2', 'dagspin'], cast: 'throw', greet: ['dagspin', 'throw'] },
  { id: 'morvessa', name: 'Morvessa', role: 'Penyihir gelap', spirit: 0xff2f3c, weapon: 'none', combo: ['hex1', 'hex2', 'wide'], cast: 'grasp', greet: ['wide', 'cast'] },
  { id: 'paladin', name: 'Sang Penyelamat', role: 'Penjaga', spirit: 0xffd070, pace: 0.94, guard: 0.3, weapon: 'axe', carrier: ['held'], combo: ['chop', 'cleave', 'bash'], cast: 'raise', greet: ['roar', 'guard'] },
  { id: 'thragmor', name: 'Thragmor', role: 'Berserker', spirit: 0xff7a2a, scale: 0.8, pace: 0.96, guard: 0.15, weapon: 'axe', carrier: ['held'], combo: ['cleave', 'cleave2', 'chop'], cast: 'stomp', greet: ['roar', 'bash'] },
  { id: 'durnhelm', name: 'Durnhelm', role: 'Penjaga lentera', spirit: 0x7dff9a, pace: 0.92, guard: 0.2, weapon: 'staff', carrier: ['held'], combo: ['cleave', 'hex1', 'cleave2'], cast: 'raise', greet: ['raise', 'guard'] },
  { id: 'wyrm', name: 'Ksatria Wyrm', role: 'Ksatria gelap', spirit: 0xff2424, guard: 0.15, weapon: 'sword', carrier: ['held'], combo: ['cleave', 'cleave2', 'spin.001'], cast: 'raise', greet: ['guard', 'roar'] },
  { id: 'nyxarion', name: 'Nyxarion', role: 'Pencabut nyawa', spirit: 0x9a4dff, scale: 0.82, guard: 0.05, weapon: 'axe', carrier: ['held'], combo: ['cleave', 'cleave2', 'spin.001'], cast: 'raise', greet: ['raise', 'roar'] },
  { id: 'azure', name: 'Murid Biru', role: 'Murid sekte', spirit: 0x6fd8ff, pace: 1.05, weapon: 'none', combo: ['jab', 'cross', 'strike'], cast: 'cross', greet: ['salute', 'wave'] },
  { id: 'midnight', name: 'Pedang Tengah Malam', role: 'Pendekar malam', spirit: 0x5a7dff, pace: 1.08, weapon: 'sword', carrier: ['held'], combo: ['slash', 'strike', 'thrust'], cast: 'cross', greet: ['salute', 'guard'] },
  { id: 'mirror', name: 'Resi Cermin', role: 'Resi bertanduk', spirit: 0xbfe8ff, guard: 0.1, weapon: 'none', combo: ['jab', 'strike', 'cross'], cast: 'cross', greet: ['salute', 'wave'] },
  { id: 'shadow', name: 'Raja Pedang Bayangan', role: 'Raja pedang', spirit: 0x9a3cff, guard: 0.12, weapon: 'none', combo: ['slash', 'strike', 'thrust'], cast: 'cross', greet: ['guard', 'salute'] },
  { id: 'saint', name: 'Pendekar Suci Kelana', role: 'Pengembara', spirit: 0x7be08a, pace: 1.04, weapon: 'none', combo: ['jab', 'cross', 'chop'], cast: 'cross', greet: ['salute', 'wave'] },
];
export const hero = (id: HeroId): Hero => HEROES.find((h) => h.id === id)!;
