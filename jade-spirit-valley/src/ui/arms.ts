import { armUrl } from '../core/assets.ts';
import { ARMS, arm, type ArmId } from '../player/armory.ts';

/** The weapon in hand, and a rack to swap it from. The same one serves the main screen and the valley. */
export class ArmPicker {
  private button: HTMLButtonElement;
  private rack: HTMLElement;
  private current: ArmId = 'none';

  constructor(root: HTMLElement, private onPick: (id: ArmId) => void) {
    this.button = root.querySelector('button')!;
    this.rack = root.querySelector('[role=radiogroup]')!;
    this.rack.append(...ARMS.map(({ id, name }, i) => {
      const choice = document.createElement('button'), label = document.createElement('span');
      choice.type = 'button';
      choice.dataset.arm = id;
      choice.setAttribute('role', 'radio');
      label.textContent = name;
      if (i < 9) choice.dataset.key = String(i + 1);
      choice.append(this.picture(id), label);
      choice.addEventListener('click', () => { onPick(id); this.open = false; this.button.focus({ preventScroll: true }); });
      return choice;
    }));
    this.button.addEventListener('click', () => { this.open = !!this.rack.hidden; });
    addEventListener('pointerdown', (e) => { if (!root.contains(e.target as Node)) this.open = false; });
    root.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.rack.hidden) { e.stopPropagation(); this.open = false; this.button.focus(); }
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.code], all = [...this.rack.children] as HTMLElement[], i = all.indexOf(document.activeElement as HTMLElement);
      if (step && i >= 0) { e.preventDefault(); all[(i + step + all.length) % all.length].focus(); }
    });
  }

  set open(value: boolean) {
    this.rack.hidden = !value;
    this.button.setAttribute('aria-expanded', String(value));
    if (value) this.rack.querySelector<HTMLElement>(`[data-arm=${this.current}]`)?.focus({ preventScroll: true });
  }

  show(id: ArmId): void {
    this.current = id;
    const label = document.createElement('span');
    label.textContent = arm(id).name;
    this.button.replaceChildren(this.picture(id), label);
    this.button.setAttribute('aria-label', `Senjata: ${arm(id).name}. Ganti`);
    for (const choice of this.rack.children) choice.setAttribute('aria-checked', String((choice as HTMLElement).dataset.arm === id));
  }

  /** The next weapon on the rack, for swapping with one key. */
  cycle(): void { this.pick(ARMS.findIndex((a) => a.id === this.current) + 1); }
  pick(index: number): void { this.onPick(ARMS[index % ARMS.length].id); }

  private picture(id: ArmId): HTMLImageElement { return Object.assign(new Image(44, 44), { src: armUrl(id), alt: '', loading: 'lazy', draggable: false }); }
}
