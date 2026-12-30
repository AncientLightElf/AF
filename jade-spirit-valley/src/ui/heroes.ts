import { portraitUrl } from '../core/assets.ts';
import { HEROES, type HeroId } from '../shared/roster.ts';

/** Row of faces on the main screen. */
export class HeroPicker {
  constructor(private row: HTMLElement, private title: HTMLElement, onPick: (id: HeroId) => void) {
    row.append(...HEROES.map(({ id, name, role, spirit }) => {
      const button = document.createElement('button'), face = new Image(50, 58);
      Object.assign(face, { src: portraitUrl(id, 'face'), alt: '', loading: 'lazy', draggable: false });
      button.type = 'button';
      button.dataset.hero = id;
      button.style.setProperty('--spirit', `#${spirit.toString(16).padStart(6, '0')}`);
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-label', `${name}, ${role}`);
      button.append(face);
      button.addEventListener('click', () => onPick(id));
      return button;
    }));
    row.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.code], i = HEROES.findIndex((h) => h.id === (e.target as HTMLElement).dataset.hero);
      if (!step || i < 0) return;
      e.preventDefault();
      const next = HEROES[(i + step + HEROES.length) % HEROES.length].id;
      onPick(next);
      row.querySelector<HTMLElement>(`[data-hero=${next}]`)!.focus();
    });
    // A vertical wheel moves the row where it does not fit.
    row.addEventListener('wheel', (e) => { if (!e.deltaX) row.scrollLeft += e.deltaY; }, { passive: true });
  }

  show(id: HeroId): void {
    const { name, role } = HEROES.find((h) => h.id === id)!, small = document.createElement('small');
    small.textContent = role;
    this.title.replaceChildren(name, small);
    for (const button of this.row.children as HTMLCollectionOf<HTMLElement>) {
      const chosen = button.dataset.hero === id;
      button.setAttribute('aria-checked', String(chosen));
      button.tabIndex = chosen ? 0 : -1;
      if (chosen) this.row.scrollTo({ left: button.offsetLeft - (this.row.clientWidth - button.offsetWidth) / 2, behavior: 'smooth' });
    }
  }
}
