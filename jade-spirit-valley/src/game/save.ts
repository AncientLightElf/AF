import type { Stack } from './bag.ts';
import type { House, SavedPiece } from './builder.ts';
import { ITEMS } from './items.ts';
import { PIECES } from './pieces.ts';

/** Everything the valley remembers, as plain data, so a server could hold the same record later. */
export interface Save {
  v: 1; at: number;
  vitals: { level: number; xp: number; hp: number; stamina: number; qi: number };
  place: [number, number, number]; yaw: number; bed: [number, number, number] | null;
  bag: (Stack | null)[]; gear: Record<string, Stack>; hand: number;
  nodes: [string, number][]; loot: { stack: Stack; at: number[] }[]; houses: House[]; pieces: SavedPiece[];
  mounts: string[]; seen: string[]; tips: string[];
}
const KEY = 'jade-spirit-valley-save', SPARE = `${KEY}-lama`;

/** Drops things this version does not know, so one bad entry never costs the rest. */
function clean(raw: unknown): Save | null {
  const s = raw as Save;
  if (!s || s.v !== 1 || !s.vitals || !Array.isArray(s.bag) || !Array.isArray(s.place)) return null;
  const known = (x: Stack | null | undefined): x is Stack => !!x && ITEMS.has(x.id) && x.n > 0, places = (list: (Stack | null)[]) => list.map((x) => (known(x) ? x : null));
  return {
    ...s, bag: places(s.bag), gear: Object.fromEntries(Object.entries(s.gear ?? {}).filter(([, x]) => known(x))), loot: (s.loot ?? []).filter((l) => known(l.stack)), nodes: s.nodes ?? [], houses: s.houses ?? [],
    pieces: (s.pieces ?? []).filter((p) => PIECES.has(p.id)).map((p) => ({ ...p, store: p.store && places(p.store) })), mounts: s.mounts ?? [], seen: s.seen ?? [], tips: s.tips ?? [],
  };
}
export function readSave(): Save | null {
  for (const key of [KEY, SPARE]) {
    try { const found = clean(JSON.parse(localStorage.getItem(key) ?? 'null')); if (found) return found; } catch { /* damaged; the spare may do */ }
  }
  return null;
}
/** Returns false when the browser refuses to store it. */
export function writeSave(save: Save): boolean {
  try {
    const last = localStorage.getItem(KEY);
    if (last && (!lastSpare || save.at - lastSpare > 300_000)) { localStorage.setItem(SPARE, last); lastSpare = save.at; }
    localStorage.setItem(KEY, JSON.stringify(save));
    return true;
  } catch { return false; }
}
let lastSpare = 0;
export function wipeSave(): void { try { localStorage.removeItem(KEY); localStorage.removeItem(SPARE); } catch { /* nothing stored */ } }
