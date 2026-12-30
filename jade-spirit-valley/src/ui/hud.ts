import { portraitUrl } from '../core/assets.ts';
import type { Stack } from '../game/bag.ts';
import { item } from '../game/items.ts';
import { needed, type Vitals } from '../game/vitals.ts';
import type { HeroId } from '../shared/roster.ts';
import { sprite } from './sprite.ts';

export type Menu = 'bag' | 'craft' | 'build' | 'map';
const GLYPH: Record<Menu | 'fly' | 'mount', string> = {
  bag: 'M6 9h12l1.2 11H4.8zM9 9c0-6 6-6 6 0', craft: 'M4 20 13 11M11 5l3-2 7 7-2 3-3-1-4-4zM5 4l5 5M4 6l2-2', build: 'M4 20V10l8-6 8 6v10M9 20v-6h6v6', map: 'M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14',
  fly: 'M3 17 20 6l-4 9-6-1zM10 14l1 6 2-4', mount: 'M4 20c0-7 3-10 8-10l3-5 1 4 4 3-2 3h-3c0 3 1 4 1 5M9 20v-4',
};
export const glyph = (id: keyof typeof GLYPH): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPH[id]}"/></svg>`;
const LABELS: Record<Menu, [string, string]> = { bag: ['Tas', 'I'], craft: ['Rakit', 'C'], build: ['Bangun', 'B'], map: ['Peta', 'M'] };

export const slotHtml = (stack: Stack | null | undefined, attrs = '', extra = ''): string => {
  if (!stack) return `<button type="button" class="slot" ${attrs}>${extra}</button>`;
  const { name, rarity, durability } = item(stack.id), worn = durability ? (stack.wear ?? durability) / durability : 1;
  return `<button type="button" class="slot r${rarity}${worn === 0 ? ' broken' : ''}" ${attrs} aria-label="${name}${stack.n > 1 ? `, ${stack.n}` : ''}">${sprite(stack.id)}${stack.n > 1 ? `<b>${stack.n}</b>` : ''}${durability && worn < 1 ? `<u style="--worn:${worn}"></u>` : ''}${extra}</button>`;
};

/** Bars, hotbar, prompts and messages over the valley. */
export class Hud {
  onMenu: (menu: Menu) => void = () => undefined;
  onHand: (index: number) => void = () => undefined;
  onUse: () => void = () => undefined;
  onAbility: (what: 'fly' | 'mount') => void = () => undefined;
  private part: Record<string, HTMLElement> = {};
  private shown = new Map<string, string>();
  private toasts = new Map<string, { row: HTMLElement; n: number; timer: number }>();
  private bannerTimer = 0;
  private targetTimer = 0;

  constructor(readonly root: HTMLElement) {
    root.innerHTML = `
      <div class="vitals"><button type="button" class="face" data-menu="bag" aria-label="Tas dan perlengkapan"><img alt="" width="54" height="54"><b></b></button><div class="bars"><p class="realm"></p><div class="bar hp"><i></i><span></span></div><div class="bar stamina"><i></i></div><div class="bar qi"><i></i></div><div class="bar xp"><i></i></div><div class="effects"></div></div></div>
      <div class="goal" hidden></div>
      <div class="corner"><button type="button" class="round" data-menu="map" aria-label="Peta"><canvas width="132" height="132"></canvas></button><p class="zone"></p></div>
      <nav class="menu" aria-label="Menu lembah">${(Object.keys(LABELS) as Menu[]).map((m) => `<button type="button" data-menu="${m}" aria-label="${LABELS[m][0]}">${glyph(m)}<span>${LABELS[m][0]}</span><kbd>${LABELS[m][1]}</kbd></button>`).join('')}</nav>
      <div class="abilities"><button type="button" data-ability="mount" aria-label="Tunggangan" hidden>${glyph('mount')}<kbd>H</kbd></button><button type="button" data-ability="fly" aria-label="Terbang" hidden>${glyph('fly')}<kbd>F</kbd></button></div>
      <p class="banner" role="status" hidden></p>
      <div class="toasts" role="log" aria-live="polite"></div>
      <div class="labels" aria-hidden="true"></div>
      <div class="target" hidden><span></span><div class="bar"><i></i></div></div>
      <button type="button" class="prompt" hidden></button>
      <div class="hotbar" role="toolbar" aria-label="Barang di tangan"></div>
      <div class="hurt"></div>`;
    for (const name of ['face', 'realm', 'hp', 'stamina', 'qi', 'xp', 'effects', 'goal', 'zone', 'banner', 'toasts', 'labels', 'target', 'prompt', 'hotbar', 'hurt']) this.part[name] = root.querySelector<HTMLElement>(`.${name}`)!;
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (b?.dataset.menu) this.onMenu(b.dataset.menu as Menu);
      if (b?.dataset.hand) this.onHand(Number(b.dataset.hand));
      if (b?.dataset.ability) this.onAbility(b.dataset.ability as 'fly');
    });
    this.part.prompt.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onUse(); });
    this.part.prompt.addEventListener('click', (e) => { if (e.detail === 0) this.onUse(); });
  }
  get map(): HTMLCanvasElement { return this.root.querySelector('canvas')!; }
  /** Writes only what changed; most frames change nothing. */
  private set(key: string, value: string, write: () => void): void { if (this.shown.get(key) !== value) { this.shown.set(key, value); write(); } }

  hero(id: HeroId): void { this.root.querySelector<HTMLImageElement>('.face img')!.src = portraitUrl(id, 'face'); }
  vitals(v: Vitals, effects: readonly string[]): void {
    for (const [name, now, most] of [['hp', v.hp, v.maxHp], ['stamina', v.stamina, v.maxStamina], ['qi', v.qi, v.maxQi], ['xp', v.xp, needed(v.level)]] as const) {
      const share = Math.round(Math.min(1, now / most) * 200) / 200;
      this.set(name, String(share), () => this.part[name].style.setProperty('--fill', String(share)));
    }
    this.set('hpText', `${Math.ceil(v.hp)} / ${v.maxHp}`, () => { this.part.hp.querySelector('span')!.textContent = `${Math.ceil(v.hp)} / ${v.maxHp}`; });
    this.set('level', String(v.level), () => { this.part.face.querySelector('b')!.textContent = String(v.level); this.part.realm.textContent = v.realm.name; });
    this.set('effects', effects.join(), () => { this.part.effects.innerHTML = effects.map((e) => `<span>${e}</span>`).join(''); });
  }
  hotbar(places: readonly (Stack | null)[], hand: number, heirloom: string): void {
    const html = `<button type="button" class="slot heirloom" data-hand="-1" aria-pressed="${hand < 0}" aria-label="Senjata pusaka"><img alt="" src="${heirloom}" width="44" height="44"><kbd>T</kbd></button>` + places.map((s, i) => slotHtml(s, `data-hand="${i}" aria-pressed="${hand === i}"`, `<kbd>${i + 1}</kbd>`)).join('');
    this.set('hotbar', html, () => { this.part.hotbar.innerHTML = html; });
  }
  goal(text: string | null, progress = ''): void { this.set('goal', `${text}|${progress}`, () => { this.part.goal.hidden = !text; this.part.goal.innerHTML = text ? `<span>${text}</span><small>${progress}</small>` : ''; }); }
  zone(name: string): void { this.set('zone', name, () => { this.part.zone.textContent = name; }); }
  prompt(text: string | null, key = 'E'): void { this.set('prompt', `${text}`, () => { this.part.prompt.hidden = !text; this.part.prompt.innerHTML = text ? `<kbd>${key}</kbd><span>${text}</span>` : ''; }); }
  banner(title: string, note = ''): void {
    const { banner } = this.part;
    banner.hidden = true; banner.innerHTML = `${title}${note ? `<small>${note}</small>` : ''}`; void banner.offsetWidth; banner.hidden = false;
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => { banner.hidden = true; }, 3600);
  }
  /** Repeated finds add up in one row. */
  toast(text: string, id?: string, n = 0): void {
    const key = id ?? text, old = this.toasts.get(key), total = (old?.n ?? 0) + n, row = old?.row ?? document.createElement('p');
    row.innerHTML = `${id ? sprite(id) : ''}<span>${n ? `+${total} ` : ''}${text}</span>`;
    if (!old) this.part.toasts.append(row);
    clearTimeout(old?.timer);
    this.toasts.set(key, { row, n: total, timer: window.setTimeout(() => { row.remove(); this.toasts.delete(key); }, 2600) });
    if (this.toasts.size > 5) { const [first, { row: r, timer }] = this.toasts.entries().next().value!; clearTimeout(timer); r.remove(); this.toasts.delete(first); }
  }
  target(name: string, share: number): void {
    const { target } = this.part;
    target.hidden = false; target.querySelector('span')!.textContent = name; target.style.setProperty('--fill', String(share));
    clearTimeout(this.targetTimer);
    this.targetTimer = window.setTimeout(() => { target.hidden = true; }, 2200);
  }
  labels(list: readonly { text: string; x: number; y: number }[]): void {
    const { labels } = this.part;
    while (labels.children.length < list.length) labels.append(document.createElement('span'));
    [...labels.children].forEach((node, i) => { const l = list[i], el = node as HTMLElement; el.hidden = !l; if (l) { if (el.textContent !== l.text) el.textContent = l.text; el.style.transform = `translate(${l.x.toFixed(0)}px, ${l.y.toFixed(0)}px) translate(-50%, -100%)`; } });
  }
  ability(what: 'fly' | 'mount', shown: boolean, active: boolean): void { this.set(`can-${what}`, `${shown}${active}`, () => { const b = this.root.querySelector<HTMLElement>(`[data-ability=${what}]`)!; b.hidden = !shown; b.setAttribute('aria-pressed', String(active)); }); }
  wound(): void { const { hurt } = this.part; hurt.classList.remove('on'); void hurt.offsetWidth; hurt.classList.add('on'); }
}
