import type { Cost } from './bag.ts';
import { FISH, TIERS, item } from './items.ts';

export type Station = 'hand' | 'bench' | 'campfire';
export interface Recipe { id: string; gives: string; n: number; cost: Cost; station: Station; /** Work bench level it needs. */ bench: number; tab: Tab }
export type Tab = 'Alat' | 'Senjata' | 'Zirah' | 'Bahan' | 'Masakan';
export const TABS: readonly Tab[] = ['Alat', 'Senjata', 'Zirah', 'Bahan', 'Masakan'];
export const RECIPES: Recipe[] = [];

const make = (tab: Tab, gives: string, cost: Cost, station: Station = 'hand', bench = 0, n = 1) => { item(gives); Object.keys(cost).forEach(item); RECIPES.push({ id: gives, gives, n, cost, station, bench, tab }); };
make('Alat', 'club', { wood: 5, fiber: 2 });
make('Alat', 'stoneaxe', { wood: 3, rock: 5, fiber: 2 });
make('Alat', 'stonepickaxe', { wood: 4, rock: 6, fiber: 3 });
make('Alat', 'stoneshovel', { wood: 3, rock: 3, fiber: 2 });
make('Alat', 'torch', { wood: 2, fiber: 1, coal: 1 });
make('Alat', 'rod', { branch: 4, fiber: 6 });
make('Senjata', 'stonespear', { wood: 3, flint: 2, fiber: 3 });
make('Senjata', 'stonesword', { wood: 3, rock: 6, fiber: 3 }, 'bench', 1);
make('Senjata', 'staff', { bamboo: 6, fiber: 3 });
make('Senjata', 'woodbow', { wood: 5, fiber: 5 }, 'bench', 1);
make('Senjata', 'arrow', { branch: 5, flint: 1, feather: 2 }, 'hand', 0, 10);
make('Senjata', 'woodshield', { wood: 8, fiber: 4 }, 'bench', 1);
const set = (id: string, stuff: string, bench: number, soft: string) => {
  make('Zirah', `${id}helmet`, { [stuff]: 5, [soft]: 2 }, 'bench', bench);
  make('Zirah', `${id}chest`, { [stuff]: 12, [soft]: 5, fiber: 3 }, 'bench', bench);
  make('Zirah', `${id}arms`, { [stuff]: 4, [soft]: 2 }, 'bench', bench);
  make('Zirah', `${id}legs`, { [stuff]: 8, [soft]: 4 }, 'bench', bench);
  make('Zirah', `${id}boots`, { [stuff]: 4, [soft]: 4 }, 'bench', bench);
};
set('wood', 'wood', 1, 'fiber');
TIERS.forEach((t, i) => {
  if (i === 0) { set(t.id, 'rock', 1, 'hide'); return; }
  const m = t.ingot, b = t.bench;
  // Higher metals only bind with something that holds Qi.
  const soul: Cost = i >= 7 ? { divinecrystal: 1, beastcore: 1 } : i >= 5 ? { beastcore: 1 } : i >= 4 ? { crystal: 2 } : {};
  make('Senjata', `${t.id}sword`, { [m]: 5, wood: 2, leather: 2, ...soul }, 'bench', b);
  make('Alat', `${t.id}pickaxe`, { [m]: 4, wood: 3, fiber: 2 }, 'bench', b);
  make('Alat', `${t.id}axe`, { [m]: 4, wood: 3, leather: 2 }, 'bench', b);
  make('Alat', `${t.id}shovel`, { [m]: 2, wood: 3, fiber: 2 }, 'bench', b);
  make('Senjata', `${t.id}bow`, { [m]: 3, wood: 5, fiber: 4, leather: 2, ...soul }, 'bench', b);
  make('Senjata', `${t.id}spear`, { [m]: 4, wood: 4, leather: 1, ...soul }, 'bench', b);
  make('Senjata', `${t.id}club`, { [m]: 5, wood: 3, leather: 1 }, 'bench', b);
  make('Senjata', `${t.id}shield`, { [m]: 6, wood: 4, leather: 2 }, 'bench', b);
  set(t.id, m, b, 'leather');
});
RECIPES.push({ id: 'arrow-iron', gives: 'arrow', n: 10, cost: { ironingot: 1, wood: 5, feather: 5 }, station: 'bench', bench: 2, tab: 'Senjata' });
make('Zirah', 'leathergloves', { leather: 3, fiber: 2 }, 'bench', 1);
make('Zirah', 'leatherbelt', { leather: 3, bone: 1 }, 'bench', 1);
make('Zirah', 'furcape', { hide: 6, fiber: 4, feather: 4 }, 'bench', 1);
make('Zirah', 'obsidianpauldron', { obsidian: 6, leather: 4, silveringot: 2 }, 'bench', 3);
make('Zirah', 'silverring', { silveringot: 2 }, 'bench', 2);
make('Zirah', 'jadenecklace', { ancientjade: 3, goldingot: 1 }, 'bench', 4);
make('Zirah', 'spatialring', { goldingot: 2, spiritcrystal: 3, essence: 1 }, 'bench', 4);
make('Zirah', 'spiritlantern', { spiritstone: 5, silveringot: 2, glass: 2 }, 'bench', 3);
make('Bahan', 'plank', { wood: 2 });
make('Bahan', 'stoneblock', { rock: 3 }, 'bench', 1);
make('Bahan', 'leather', { hide: 2 }, 'bench', 1);
make('Bahan', 'boneplate', { boneshard: 4, spiritstone: 1 }, 'bench', 4);
make('Bahan', 'spiritcrystal', { spiritstone: 5, crystal: 2 }, 'bench', 3);
make('Bahan', 'fiber', { reed: 2 }, 'hand', 0, 3);
make('Masakan', 'roast', { meat: 1 }, 'campfire');
for (const f of FISH.slice(0, 6)) RECIPES.push({ id: `grill-${f.id}`, gives: 'grilledfish', n: 1 + f.rarity, cost: { [f.id]: 1 }, station: 'campfire', bench: 0, tab: 'Masakan' });
make('Masakan', 'herbsoup', { herb: 4, mushroom: 2, clay: 1 }, 'campfire');
make('Masakan', 'qipill', { lotus: 3, herb: 3, spiritstone: 1 }, 'campfire');
make('Masakan', 'charcoal', { wood: 5 }, 'campfire', 0, 2);

/** What the furnace turns one batch into, and the seconds it takes. */
export const SMELT: Readonly<Record<string, { need: number; gives: string; n: number; time: number }>> = {
  ironore: { need: 3, gives: 'ironingot', n: 1, time: 12 }, silverore: { need: 3, gives: 'silveringot', n: 1, time: 14 }, goldore: { need: 4, gives: 'goldingot', n: 1, time: 16 }, mithrilore: { need: 4, gives: 'mithrilingot', n: 1, time: 20 },
  orichalcumore: { need: 5, gives: 'orichalcumingot', n: 1, time: 26 }, adamantiteore: { need: 6, gives: 'adamantiteingot', n: 1, time: 34 },
  sand: { need: 3, gives: 'glass', n: 1, time: 8 }, clay: { need: 3, gives: 'brick', n: 1, time: 8 }, wood: { need: 5, gives: 'charcoal', n: 2, time: 10 }, rock: { need: 3, gives: 'stoneblock', n: 1, time: 8 },
};
export const FUELS: readonly string[] = ['wood', 'coal', 'charcoal', 'firecrystal'];

/** Repairs cost a share of the recipe, for the share that is worn off. */
export function repairCost(id: string, wear: number): Cost {
  const recipe = RECIPES.find((r) => r.gives === id), full = item(id).durability;
  if (!recipe || !full || wear >= full) return {};
  return Object.fromEntries(Object.entries(recipe.cost).filter(([m]) => m !== 'fiber').map(([m, n]) => [m, Math.max(1, Math.round(n * 0.5 * (1 - wear / full)))]).slice(0, 2));
}
