import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bag, fresh } from '../src/game/bag.ts';
import { ARMOR_SETS, item, ITEMS } from '../src/game/items.ts';
import { RECIPES, repairCost, SMELT, FUELS } from '../src/game/recipes.ts';
import { needed, Vitals } from '../src/game/vitals.ts';

const total = (b: Bag, id: string) => b.count(id);
test('sets are worth exactly their defence', () => { for (const s of ARMOR_SETS) assert.equal(['helmet', 'chest', 'arms', 'legs', 'boots'].reduce((a, p) => a + item(s.id + p).stats!.defense!, 0), s.set, s.id); });
test('design numbers', () => {
  const t = (id: string) => { const { combat, wood, mine } = item(id).tool!; return [combat, wood, mine]; };
  assert.deepEqual([t('club'), t('stoneaxe'), t('stonepickaxe'), t('ironsword'), t('ironaxe'), t('ironpickaxe')], [[8, 2, 0], [10, 15, 1], [6, 2, 15], [25, 4, 1], [20, 35, 3], [12, 3, 35]]);
  assert.deepEqual(['silver', 'gold', 'mithril', 'orichalcum', 'adamantite'].map((m) => t(m + 'pickaxe')), [[18, 5, 55], [22, 6, 80], [35, 8, 120], [50, 10, 180], [90, 15, 300]]);
});
test('stacks fill up and overflow is returned, never lost', () => {
  const b = new Bag(2);
  assert.equal(b.put({ id: 'wood', n: 250 }), 52);
  assert.equal(total(b, 'wood'), 198);
});
test('trades happen whole or not at all', () => {
  const b = new Bag(3); b.put({ id: 'wood', n: 3 }); b.put({ id: 'rock', n: 5 });
  assert.equal(b.trade({ wood: 3, rock: 5, fiber: 2 }, fresh('stoneaxe')), false);
  assert.deepEqual([total(b, 'wood'), total(b, 'rock')], [3, 5]);
  b.put({ id: 'fiber', n: 2 });
  assert.equal(b.trade({ wood: 3, rock: 5, fiber: 2 }, fresh('stoneaxe')), true);
  assert.equal(b.places.filter(Boolean).length, 1);
  const full = new Bag(1); full.put({ id: 'wood', n: 99 });
  assert.equal(full.trade({ wood: 5 }, fresh('club')), false);
  assert.equal(total(full, 'wood'), 99);
});
test('moves join, split, swap and keep totals', () => {
  const a = new Bag(4), b = new Bag(2); a.put({ id: 'wood', n: 60 }); a.put(fresh('club'));
  assert.ok(a.move(0, a, 2, 20)); assert.equal(total(a, 'wood'), 60); assert.equal(a.places[2]!.n, 20);
  assert.ok(a.move(2, a, 0)); assert.equal(a.places[0]!.n, 60);
  assert.ok(a.move(0, b, 0)); assert.equal(total(a, 'wood') + total(b, 'wood'), 60);
  assert.ok(a.move(1, b, 0)); assert.equal(b.places[0]!.id, 'club'); assert.equal(a.places[1]!.id, 'wood');
  const before = JSON.stringify(b.places); assert.equal(b.copy().places.length, 2); assert.equal(JSON.stringify(b.places), before);
});
test('sorting keeps the hotbar and every item', () => {
  const b = new Bag(6); [['wood', 10], ['herb', 3]].forEach(([id, n], i) => { b.places[i + 2] = { id: id as string, n: n as number }; }); b.places[5] = { id: 'wood', n: 95 }; b.places[0] = fresh('stoneaxe');
  b.sort(1); assert.equal(b.places[0]!.id, 'stoneaxe'); assert.equal(total(b, 'wood'), 105); assert.equal(total(b, 'herb'), 3);
});
test('everything a recipe needs can be found, made or smelted', () => {
  const found = new Set('wood branch bamboo fiber reed rock flint sand clay coal hide bone fang antler feather frostfur shell treeseed meat herb lotus mushroom ironore silverore goldore mithrilore orichalcumore boneshard adamantiteore crystal obsidian northernice spiritstone beastcore spiritwood essence ancientjade divinecrystal firecrystal artifactshard commoncarp silvercarp goldencarp catfish trout blackfish'.split(' '));
  for (let grew = true; grew;) {
    grew = false;
    for (const [id, s] of Object.entries(SMELT)) if (found.has(id) && !found.has(s.gives)) { found.add(s.gives); grew = true; }
    for (const r of RECIPES) if (!found.has(r.gives) && Object.keys(r.cost).every((m) => found.has(m))) { found.add(r.gives); grew = true; }
  }
  assert.deepEqual(RECIPES.filter((r) => !found.has(r.gives)).map((r) => r.id), []);
  assert.deepEqual([...ITEMS.values()].filter((i) => (i.category === 'tool' || i.category === 'armor') && !found.has(i.id)).map((i) => i.id), []);
  assert.equal(new Set(RECIPES.map((r) => r.id)).size, RECIPES.length);
  for (const f of FUELS) assert.ok(item(f).fuel);
});
test('repairs cost less than a new one', () => { const c = repairCost('ironsword', 0); assert.deepEqual(c, { ironingot: 3, wood: 1 }); assert.deepEqual(repairCost('ironsword', 220), {}); });
test('levels and wounds', () => {
  const v = new Vitals(); v.gain(needed(1) + 1); assert.equal(v.level, 2); assert.equal(v.xp, 1);
  v.gear.defense = 112; assert.equal(v.hurt(40), 20); assert.equal(v.tire(9999), false); v.gain(1e6); assert.equal(v.level, 70);
});
import { accepts, advance, coldFurnace, working } from '../src/game/furnace.ts';
test('a furnace works through its line by the clock and stops without loss', () => {
  const f = coldFurnace(0); f.line = [{ id: 'ironore', n: 7 }, { id: 'sand', n: 3 }, null]; f.fuel = { id: 'coal', n: 1 };
  assert.ok(working(f)); advance(f, 13_000); assert.deepEqual(f.out, { id: 'ironingot', n: 1 }); assert.equal(f.line[0]!.n, 4); assert.equal(f.fuel, null);
  advance(f, 3_600_000);
  // The single ore left over steps aside, but the ingots block the glass until they are taken.
  assert.deepEqual(f.out, { id: 'ironingot', n: 2 }); assert.equal(f.line.reduce((a, s) => a + (s?.id === 'sand' ? s.n : 0), 0), 3); const left = f.burn; assert.ok(left > 50);
  f.out = null; advance(f, 3_700_000); assert.deepEqual(f.out, { id: 'glass', n: 1 }); assert.equal(f.line.reduce((a, s) => a + (s?.id === 'ironore' ? s.n : 0), 0), 1); assert.ok(!working(f));
  assert.ok(accepts('line', 'wood') && accepts('fuel', 'wood') && !accepts('fuel', 'rock'));
});
test('a furnace checked often equals one checked once', () => {
  const make = () => { const f = coldFurnace(0); f.line[0] = { id: 'goldore', n: 40 }; f.fuel = { id: 'wood', n: 5 }; return f; }, a = make(), b = make();
  for (let t = 0; t <= 200_000; t += 137) advance(a, t); advance(a, 200_000); advance(b, 200_000);
  assert.deepEqual([a.out, a.line[0], a.fuel], [b.out, b.line[0], b.fuel]); assert.ok(Math.abs(a.done - b.done) < 1e-6);
});
