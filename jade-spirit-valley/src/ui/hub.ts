import { MODULE_NAMES, type ModuleName, type Store } from '../ppic/store.ts';
import type { OrderBook } from '../ppic/orders.ts';
import { Sheet } from '../ppic/sheet.ts';

const PER_LEVEL = 5;
const full = new Intl.NumberFormat('id-ID'), compact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });

/** Main screen: profile, key figures and the way into each module. Figures always come from the store. */
export class Hub {
  private dialogs: HTMLDialogElement[];

  constructor(private root: HTMLElement, private store: Store, private book: OrderBook) {
    const dialog = (id: string) => document.getElementById(id) as HTMLDialogElement;
    const sheet = new Sheet(dialog('sheet'), store, book), profile = dialog('profile-dialog'), help = dialog('help');
    this.dialogs = [dialog('sheet'), profile, help];
    for (const button of root.querySelectorAll<HTMLElement>('[data-open]')) button.addEventListener('click', () => {
      const target = button.dataset.open!;
      if (target === 'orders') sheet.orders();
      else if (target === 'report') sheet.report();
      else if (target === 'help' || target === 'settings' || target === 'profile-dialog') dialog(target).showModal();
      else sheet.open(target as ModuleName, button.dataset.new === undefined ? undefined : 'new');
    });
    const form = profile.querySelector('form')!, field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
    root.querySelector('#profile')!.addEventListener('click', () => { field('name').value = store.profile.name; field('role').value = store.profile.role; });
    form.addEventListener('submit', () => { store.profile = { name: field('name').value.trim(), role: field('role').value.trim() }; });
    store.onChange(() => this.refresh());
    book.onChange(() => this.refresh());
    this.refresh();
  }

  /** True while a panel covers the scene. The settings stay out of it, so changes show behind them. */
  get covered(): boolean { return this.dialogs.some((d) => d.open); }

  private refresh(): void {
    const { store, book } = this, set = (id: string, text: string) => { this.root.querySelector(`#${id}`)!.textContent = text; };
    const { name, role } = store.profile, done = [...store.rows('plans'), ...store.rows('runs')].filter((r) => r.status === 'Selesai').length;
    set('profile-name', name || 'Tamu');
    set('profile-role', role || 'Isi profil');
    set('level', `Lv. ${1 + Math.floor(done / PER_LEVEL)}`);
    this.root.querySelector<HTMLProgressElement>('#profile progress')!.value = (done % PER_LEVEL) / PER_LEVEL;
    set('output', compact.format(store.sum('runs', (r) => Number(r.good))));
    set('jobs', book.rows.length ? full.format(book.rows.length) : '–');

    const counts: Record<ModuleName, number> = { plans: store.alerts('plans').length, stock: store.alerts('stock').length, runs: store.alerts('runs').length };
    for (const module of MODULE_NAMES) this.badge(`[data-open="${module}"] .badge`, counts[module]);
    const alerts = MODULE_NAMES.reduce((sum, module) => sum + store.alerts(module).length, 0);
    this.badge('#mail .badge', alerts);
    set('welcome', `Selamat datang, ${name || 'Tamu'}!`);
    set('notice', alerts ? `${alerts} hal perlu perhatian.` : book.busy && !book.rows.length ? 'Mengunduh data pesanan…' : book.linked ? 'Tidak ada yang perlu perhatian.' : 'Buka Pesanan untuk menghubungkan sheet.');
  }

  private badge(selector: string, count: number): void {
    const badge = this.root.querySelector<HTMLElement>(selector)!;
    badge.hidden = !count;
    badge.textContent = count > 99 ? '99+' : String(count);
  }
}
