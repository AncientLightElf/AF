import { assetUrl } from '../core/assets.ts';
import { ITEMS } from '../game/items.ts';
import { PIECES } from '../game/pieces.ts';

/** All pictures sit in one sheet, in the order the lists define them; `npm run bake:icons` draws it again. */
export const SHEET = [...ITEMS.keys(), ...[...PIECES.keys()].map((id) => `piece:${id}`)], ACROSS = 16;
const at = new Map(SHEET.map((id, i) => [id, i])), DOWN = Math.ceil(SHEET.length / ACROSS);
export const sprite = (id: string): string => {
  const i = at.get(id) ?? 0;
  return `<i class="sprite" style="background-image:url(${assetUrl('portraits/items.webp')});background-size:${ACROSS * 100}% ${DOWN * 100}%;background-position:${((i % ACROSS) / (ACROSS - 1)) * 100}% ${(Math.floor(i / ACROSS) / (DOWN - 1)) * 100}%"></i>`;
};
