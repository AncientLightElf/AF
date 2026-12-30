import { item, type Category } from './items.ts';

/** Some of one item. `wear` counts down to the next repair, for things that wear out. */
export interface Stack { id: string; n: number; wear?: number }
export type Cost = Readonly<Record<string, number>>;

export const fresh = (id: string, n = 1): Stack => { const { durability } = item(id); return durability ? { id, n, wear: durability } : { id, n }; };

/** Rows of places for stacks. Every change either happens whole or not at all. */
export class Bag {
  places: (Stack | null)[];
  /** Raised after every change; the screen and the save follow it. */
  onChange: () => void = () => undefined;
  constructor(size: number, places: readonly (Stack | null)[] = []) { this.places = Array.from({ length: size }, (_, i) => (places[i] ? { ...places[i]! } : null)); }

  get size(): number { return this.places.length; }
  /** Grows at once; shrinks only over empty places. */
  resize(size: number): boolean {
    if (this.places.slice(size).some(Boolean)) return false;
    this.places = Array.from({ length: size }, (_, i) => this.places[i] ?? null);
    this.onChange();
    return true;
  }
  count(id: string): number { return this.places.reduce((sum, s) => sum + (s?.id === id ? s.n : 0), 0); }
  has(cost: Cost, times = 1): boolean { return Object.entries(cost).every(([id, n]) => this.count(id) >= n * times); }
  get weight(): number { return this.places.reduce((sum, s) => sum + (s ? item(s.id).weight * s.n : 0), 0); }

  /** Puts in as much as fits and returns what is left over. */
  put(stack: Stack): number {
    const { stack: most } = item(stack.id);
    let left = stack.n;
    if (most > 1) for (const s of this.places) if (left && s?.id === stack.id && s.n < most) { const n = Math.min(left, most - s.n); s.n += n; left -= n; }
    for (let i = 0; i < this.size && left; i++) if (!this.places[i]) { const n = Math.min(left, most); this.places[i] = { ...stack, n }; left -= n; }
    if (left < stack.n) this.onChange();
    return left;
  }
  fits(stack: Stack): boolean { return this.copy().put(stack) === 0; }
  copy(): Bag { return new Bag(this.size, this.places); }

  /** Takes everything or nothing. */
  take(cost: Cost, times = 1): boolean {
    if (!this.has(cost, times)) return false;
    for (const [id, n] of Object.entries(cost)) {
      let left = n * times;
      for (let i = this.size - 1; i >= 0 && left; i--) { const s = this.places[i]; if (s?.id !== id) continue; const some = Math.min(left, s.n); left -= some; if ((s.n -= some) === 0) this.places[i] = null; }
    }
    this.onChange();
    return true;
  }
  /** Swaps a price for a thing, only when both work out. */
  trade(cost: Cost, gain: Stack): boolean {
    const trial = this.copy();
    if (!trial.take(cost) || trial.put(gain)) return false;
    this.places = trial.places;
    this.onChange();
    return true;
  }
  /** Removes up to `n` from one place. */
  draw(at: number, n = Infinity): Stack | null {
    const s = this.places[at];
    if (!s) return null;
    const some = Math.min(n, s.n), out = { ...s, n: some };
    if ((s.n -= some) === 0) this.places[at] = null;
    this.onChange();
    return out;
  }
  /** Moves within a bag or between two: joins equal stacks, otherwise swaps. */
  move(from: number, to: Bag, at: number, n = Infinity): boolean {
    const s = this.places[from], other = to.places[at];
    if (!s || (to === this && from === at)) return false;
    const most = item(s.id).stack;
    if (other && other.id === s.id && most > 1) {
      const some = Math.min(n, s.n, most - other.n);
      if (!some) return false;
      other.n += some;
      if ((s.n -= some) === 0) this.places[from] = null;
    } else if (!other && n < s.n) { to.places[at] = { ...s, n }; s.n -= n; }
    else if (n < s.n) return false;
    else { to.places[at] = s; this.places[from] = other; }
    this.onChange();
    if (to !== this) to.onChange();
    return true;
  }
  /** Sends a whole stack across; what does not fit stays. */
  send(from: number, to: Bag): void {
    const s = this.places[from];
    if (!s) return;
    s.n = to.put(s);
    if (!s.n) this.places[from] = null;
    this.onChange();
  }
  /** Tidies everything after the first `keep` places. */
  sort(keep = 0): void {
    const order: Category[] = ['tool', 'armor', 'food', 'material', 'mineral', 'spirit', 'build', 'mount'], rest = new Bag(this.size - keep);
    const loose = this.places.slice(keep).filter((s): s is Stack => !!s);
    loose.sort((a, b) => order.indexOf(item(a.id).category) - order.indexOf(item(b.id).category) || (item(b.id).tier ?? 0) - (item(a.id).tier ?? 0) || item(a.id).name.localeCompare(item(b.id).name));
    for (const s of loose) rest.put(s);
    this.places.splice(keep, rest.size, ...rest.places);
    this.onChange();
  }
  /** Wears one use off; returns true when that was the last. */
  wear(at: number, uses = 1): boolean {
    const s = this.places[at];
    if (!s?.wear) return false;
    s.wear = Math.max(0, s.wear - uses);
    this.onChange();
    return s.wear === 0;
  }
}
