import type { Stats } from './items.ts';

export interface Realm { name: string; from: number; /** What the body can do in it. */ power: string }
export const REALMS: readonly Realm[] = [
  { name: 'Fana', from: 1, power: 'Berjalan, berlari, melompat' },
  { name: 'Pengumpulan Qi', from: 10, power: 'Lompat lebih tinggi' },
  { name: 'Pondasi', from: 20, power: 'Terbang rendah di atas pedang' },
  { name: 'Inti Emas', from: 30, power: 'Terbang lebih lama dan tinggi' },
  { name: 'Jiwa Baru', from: 40, power: 'Terbang tanpa pedang' },
  { name: 'Abadi', from: 60, power: 'Terbang bebas' },
];
export const MOST = 70;
export const needed = (level: number): number => 30 + 22 * level;

/** Body and spirit of the player: what is left of them, and how they grow. */
export class Vitals {
  level = 1;
  xp = 0;
  hp = 100;
  stamina = 100;
  qi = 60;
  gear: Required<Stats> = { defense: 0, spirit: 0, hp: 0, stamina: 0, speed: 0, fire: 0, ice: 0, lightning: 0, room: 0 };
  /** Seconds since the last effort and the last wound; recovery waits for both. */
  private rested = 9;
  private safe = 9;
  onLevel: (level: number, realm: boolean) => void = () => undefined;

  get maxHp(): number { return 100 + (this.level - 1) * 12 + this.gear.hp; }
  get maxStamina(): number { return 100 + (this.level - 1) * 2 + this.gear.stamina; }
  get maxQi(): number { return 60 + (this.level - 1) * 10; }
  get stage(): number { return REALMS.filter((r) => this.level >= r.from).length - 1; }
  get realm(): Realm { return REALMS[this.stage]; }
  /** Bonus on every blow and every swing of a tool. */
  get might(): number { return 1 + (this.level - 1) * 0.02; }

  gain(xp: number): void {
    this.xp += xp;
    while (this.level < MOST && this.xp >= needed(this.level)) {
      this.xp -= needed(this.level);
      const before = this.stage;
      this.level++;
      this.hp = this.maxHp; this.stamina = this.maxStamina; this.qi = this.maxQi;
      this.onLevel(this.level, this.stage > before);
    }
    if (this.level >= MOST) this.xp = Math.min(this.xp, needed(MOST));
  }
  /** Spends if there is enough. */
  tire(amount: number): boolean { if (this.stamina < amount) return false; this.stamina -= amount; this.rested = 0; return true; }
  burn(qi: number): boolean { if (this.qi < qi) return false; this.qi -= qi; return true; }
  /** Defence halves a blow at 100 + 6 a level. Returns what got through. */
  hurt(damage: number, guard = 0): number {
    const through = Math.max(1, Math.round(damage * (1 - guard) * (100 + 6 * this.level) / (100 + 6 * this.level + this.gear.defense)));
    this.hp = Math.max(0, this.hp - through);
    this.safe = 0;
    return through;
  }
  heal({ hp = 0, stamina = 0, qi = 0 }: { hp?: number; stamina?: number; qi?: number }): void {
    this.hp = Math.min(this.maxHp, this.hp + hp); this.stamina = Math.min(this.maxStamina, this.stamina + stamina); this.qi = Math.min(this.maxQi, this.qi + qi);
  }
  update(dt: number, { resting = false, warm = false, sprinting = false } = {}): void {
    this.rested += dt; this.safe += dt;
    if (sprinting) { this.stamina = Math.max(0, this.stamina - 9 * dt); this.rested = 0; }
    this.heal({
      stamina: this.rested > 0.8 ? dt * (resting || warm ? 34 : 18) : 0,
      hp: this.safe > 8 ? dt * (resting || warm ? 5 : 1) * (1 + this.level * 0.06) : 0,
      qi: dt * (resting ? 6 : 0.8) * (1 + this.level * 0.05),
    });
  }
}
