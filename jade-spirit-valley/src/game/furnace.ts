import type { Stack } from './bag.ts';
import { item } from './items.ts';
import { FUELS, SMELT } from './recipes.ts';

/** Three loads wait in line; time is kept as a date, so work goes on while nobody looks. */
export interface Furnace { line: (Stack | null)[]; fuel: Stack | null; out: Stack | null; /** Seconds left in the piece that burns now, and done on the current batch. */ burn: number; done: number; at: number }
export const coldFurnace = (now: number): Furnace => ({ line: [null, null, null], fuel: null, out: null, burn: 0, done: 0, at: now });

const batch = (f: Furnace) => { const load = f.line[0], job = load && SMELT[load.id]; return job && load.n >= job.need && (!f.out || (f.out.id === job.gives && f.out.n + job.n <= item(job.gives).stack)) ? { load, job } : null; };
export const working = (f: Furnace): boolean => !!batch(f) && (f.burn > 0 || !!f.fuel);

/** Catches up with the clock. Fuel burns only while there is something to melt. */
export function advance(f: Furnace, now: number): void {
  let time = Math.max(0, (now - f.at) / 1000);
  f.at = now;
  while (time > 0) {
    while (!f.line[0] && f.line.some(Boolean)) f.line.push(f.line.shift()!);
    const next = batch(f);
    if (!next) {
      // A rest too small for a batch makes way for the next load.
      const load = f.line[0];
      if (load && load.n < (SMELT[load.id]?.need ?? 0) && f.line.slice(1).some((s) => s && s.n >= SMELT[s.id].need)) { f.line.push(f.line.shift()!); continue; }
      f.done = 0;
      return;
    }
    if (f.burn <= 0) {
      if (!f.fuel) return;
      f.burn = item(f.fuel.id).fuel ?? 0;
      if (--f.fuel.n === 0) f.fuel = null;
    }
    const { load, job } = next, step = Math.min(time, f.burn, job.time - f.done);
    time -= step; f.burn -= step; f.done += step;
    if (f.done < job.time - 1e-6) continue;
    f.done = 0;
    if ((load.n -= job.need) === 0) f.line[0] = null;
    if (f.out) f.out.n += job.n; else f.out = { id: job.gives, n: job.n };
  }
}
/** What a place accepts: ore in the line, fuel below, nothing where the ingots come out. Wood goes to either. */
export const accepts = (place: 'line' | 'fuel', id: string): boolean => (place === 'line' ? id in SMELT : FUELS.includes(id));
