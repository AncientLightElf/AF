import { HEROES, type HeroId } from '../shared/roster.ts';
import type { QualityName } from './quality.ts';

export interface Settings {
  quality: 'auto' | QualityName;
  /** Frame limit; 0 follows the display and 'auto' picks 60 or a steady 30. */
  fps: 'auto' | 30 | 60 | 0;
  /** Resolution relative to the preset. */
  scale: number;
  /** Lowers the resolution while the device cannot keep up. */
  adaptive: boolean;
  meter: boolean;
  voice: boolean;
  /** Sounds of work and nature. */
  sound: boolean;
  /** Picks up nearby finds without a key press. */
  loot: boolean;
  hero: HeroId;
  /** Weapon each hero carries, where it is not their own. */
  arms: Partial<Record<HeroId, string>>;
}

const KEY = 'jade-spirit-valley', DEFAULTS: Settings = { quality: 'auto', fps: 'auto', scale: 1, adaptive: true, meter: false, voice: true, sound: true, loot: true, hero: 'fox', arms: {} };
const VALID: { [K in keyof Settings]: (value: unknown) => boolean } = {
  quality: (v) => ['auto', 'low', 'medium', 'high'].includes(v as string),
  fps: (v) => ['auto', 30, 60, 0].includes(v as string | number),
  scale: (v) => typeof v === 'number' && v >= 0.5 && v <= 1,
  adaptive: (v) => typeof v === 'boolean',
  meter: (v) => typeof v === 'boolean',
  voice: (v) => typeof v === 'boolean',
  sound: (v) => typeof v === 'boolean',
  loot: (v) => typeof v === 'boolean',
  hero: (v) => HEROES.some((h) => h.id === v),
  arms: (v) => !!v && typeof v === 'object' && Object.entries(v).every((pair) => pair.every((id) => id === 'none' || HEROES.some((h) => h.id === id))),
};

export function loadSettings(): Settings {
  try {
    const stored = Object.entries(JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}).filter(([k, v]) => VALID[k as keyof Settings]?.(v));
    return { ...DEFAULTS, arms: {}, ...Object.fromEntries(stored) };
  } catch {
    return { ...DEFAULTS, arms: {} };
  }
}

export function saveSettings(settings: Settings): void {
  // Storage can be blocked in private windows; the choice then lasts for this visit only.
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* not persisted */ }
}

/** Binds the dialog's form to the settings. A preset change rebuilds the world, so it is applied by reloading. */
export function bindSettings(dialog: HTMLDialogElement, settings: Settings, onChange: () => void): void {
  const form = dialog.querySelector('form')!, reload = dialog.querySelector<HTMLButtonElement>('#reload')!, percent = dialog.querySelector('output')!;
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement & RadioNodeList;
  const started = settings.quality;
  const show = () => { percent.textContent = `${Math.round(settings.scale * 100)}%`; reload.hidden = settings.quality === started; };
  field('quality').value = settings.quality;
  field('fps').value = String(settings.fps);
  field('scale').value = String(settings.scale * 100);
  field('adaptive').checked = settings.adaptive;
  field('meter').checked = settings.meter;
  for (const name of ['voice', 'sound', 'loot'] as const) field(name).checked = settings[name];
  show();
  form.addEventListener('input', () => {
    const fps = field('fps').value;
    Object.assign(settings, {
      quality: field('quality').value, fps: fps === 'auto' ? fps : Number(fps), scale: Number(field('scale').value) / 100,
      adaptive: field('adaptive').checked, meter: field('meter').checked, voice: field('voice').checked, sound: field('sound').checked, loot: field('loot').checked,
    });
    show();
    saveSettings(settings);
    onChange();
  });
  reload.addEventListener('click', () => location.reload());
}
