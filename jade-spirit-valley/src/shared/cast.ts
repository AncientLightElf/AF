/** Everyone in the valley who is not a playable character. */
export type Kin = 'folk' | 'mount' | 'guardian' | 'creature';
export interface Member { id: string; name: string; kin: Kin; /** File in the source packs, without extension. */ source: string }

const list = (kin: Kin, folder: string, names: Record<string, string>): Member[] =>
  Object.entries(names).map(([file, name]) => ({ id: file.toLowerCase().replace('_lowpoly', '').replaceAll('_', '-'), name, kin, source: `${folder}/${file}` }));

export const CAST: readonly Member[] = [
  ...list('folk', '2-NPC', {
    Qinglan_Traveler: 'Pengelana Qinglan', Wandering_Merchant: 'Pedagang keliling', Stele_Ascetic: 'Pertapa prasasti', Array_Binder: 'Pengikat formasi', Talisman_Trapper: 'Pemburu jimat',
    Bamboo_Bandit: 'Bandit bambu', Twin_Raider: 'Penjarah kembar', Mine_Reaver: 'Perampas tambang', Tomb_Raider: 'Penjarah makam', Mirror_Scribe: 'Juru tulis cermin', Wood_Fiend: 'Iblis kayu',
  }),
  ...list('mount', '3-Mounts', { Spirit_Horse: 'Kuda roh', Sacred_Stag: 'Rusa suci', Frost_Wolf_King: 'Raja serigala es', Celestial_Winged_Lion: 'Singa bersayap', Auspicious_Sky_Beast: 'Satwa langit', Void_Roc: 'Garuda hampa' }),
  ...list('guardian', '4-Guardians', {
    Mountain_Ape: 'Kera gunung', Oath_Guardian: 'Penjaga sumpah', Lava_Golem: 'Golem lahar', Kiln_Titan: 'Titan tungku', Furnace_Warden: 'Sipir perapian', Crimson_Construct: 'Automaton merah',
    Celestial_Arbiter: 'Hakim langit', Thunder_Saint: 'Santo petir', Tomb_King: 'Raja makam', Briar_Matriarch: 'Ratu duri',
  }),
  ...list('creature', '5-Creatures', {
    Stele_Tortoise: 'Kura-kura prasasti', Spirit_Crane: 'Bangau roh', Crane_LowPoly: 'Bangau putih', Jade_Monitor: 'Biawak giok', Frost_Pup: 'Anak serigala es', Flame_Lizard: 'Kadal api', Root_Fiend: 'Iblis akar',
    Talisman_Golem: 'Golem jimat', Stone_Golem_LowPoly: 'Golem batu', Flame_Dragon: 'Naga api', Storm_Dragon: 'Naga badai',
  }),
];
export const member = (id: string): Member => { const m = CAST.find((c) => c.id === id); if (!m) throw new Error(`Tidak ada ${id}`); return m; };
