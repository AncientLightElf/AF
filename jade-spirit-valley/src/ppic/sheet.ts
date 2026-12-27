import { COLUMNS, STATUS, type OrderBook } from './orders.ts';
import { MODULES, MODULE_NAMES, type Field, type Module, type ModuleName, type Row, type Store } from './store.ts';

const number = new Intl.NumberFormat('id-ID'), PAGE = 60;
const date = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

type Child = Node | string | null | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'dataset'>> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c): c is Node | string => !!c));
  return node;
}

function display(field: Field, value: string | number | undefined): string {
  if (value === undefined || value === '') return '–';
  if (field.type === 'number') return number.format(Number(value));
  if (field.type === 'date') return date.format(new Date(`${value}T00:00`));
  return String(value);
}

/** The panel that opens from the main screen: one planning module with its list and form, or the report. */
export class Sheet {
  private title: HTMLElement;
  private body: HTMLElement;
  private query = '';
  private status = '';
  private refill?: { host: HTMLElement; run(): void };

  constructor(private dialog: HTMLDialogElement, private store: Store, private book: OrderBook) {
    this.title = dialog.querySelector('h2')!;
    this.body = dialog.querySelector('.sheet-body')!;
    dialog.querySelector('.close')!.addEventListener('click', () => dialog.close());
    book.onChange(() => { if (dialog.open && this.title.textContent === 'Pesanan') this.orders(); });
  }

  open(name: ModuleName, editing?: Row | 'new'): void {
    if (editing) this.form(name, editing === 'new' ? undefined : editing);
    else this.list(name);
    this.show(MODULES[name].title);
  }

  /** Job orders from the linked sheet: search, filter and read only. */
  orders(): void {
    const { book } = this, fresh = !this.dialog.open || this.title.textContent !== 'Pesanan';
    if (fresh) { this.query = this.status = ''; void book.load(); }
    if (!book.linked) { this.connect(); this.show('Pesanan'); return; }
    // A download that finishes must not take the text cursor out of the search box.
    if (!fresh && this.refill && this.body.contains(this.refill.host)) { this.refill.run(); return; }
    const search = h('input', { type: 'search', placeholder: 'Cari SPK, pelanggan, atau artikel', value: this.query, ariaLabel: 'Cari pesanan' }), chips = h('div', { className: 'choices' }), info = h('p', { className: 'note', role: 'status' });
    const reload = h('button', { type: 'button', className: 'plain' }, 'Perbarui'), unlink = h('button', { type: 'button', className: 'plain' }, 'Ganti sheet'), head = h('tr', {}, ...COLUMNS.map((c) => h('th', { scope: 'col', className: 'figure' in c ? 'figure' : '' }, c.label)));
    const rows = h('tbody'), more = h('button', { type: 'button', className: 'plain more' }, 'Tampilkan lagi');
    let shown = PAGE, found: string[][] = [];
    const draw = (from: number) => {
      rows.append(...found.slice(from, shown).map((row) => h('tr', {}, ...COLUMNS.map((c, i) => { const cell = h('td', { className: 'figure' in c ? 'figure' : '' }, row[i] || '–'); cell.dataset.label = c.label; return cell; }))));
      more.hidden = shown >= found.length;
    };
    const run = () => {
      const words = this.query.toLowerCase().split(/\s+/).filter(Boolean), matches = book.rows.filter((r) => { const text = `${r[0]} ${r[1]} ${r[2]} ${r[3]}`.toLowerCase(); return words.every((w) => text.includes(w)); });
      const counts = new Map<string, number>();
      for (const r of matches) counts.set(r[STATUS], (counts.get(r[STATUS]) ?? 0) + 1);
      chips.replaceChildren(...[['', matches.length] as const, ...[...counts].filter(([name]) => name).sort((a, b) => b[1] - a[1])].map(([name, count]) => {
        const input = h('input', { type: 'radio', name: 'status', checked: this.status === name });
        input.addEventListener('change', () => { this.status = name; run(); });
        return h('label', {}, input, h('span', {}, `${name || 'Semua'} (${number.format(count)})`));
      }));
      found = this.status ? matches.filter((r) => r[STATUS] === this.status) : matches;
      shown = PAGE;
      rows.replaceChildren();
      draw(0);
      const time = book.updated?.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
      info.textContent = book.error ? `${book.error}${time ? ` Menampilkan salinan ${time}.` : ''}` : book.busy ? (time ? `Menampilkan salinan ${time}, sedang mengunduh yang terbaru…` : 'Mengunduh data pesanan…') : found.length ? `Diperbarui ${time}.` : 'Tidak ada pesanan yang cocok.';
      reload.disabled = book.busy;
    };
    search.addEventListener('input', () => { this.query = search.value; this.status = ''; run(); });
    more.addEventListener('click', () => { const from = shown; shown += PAGE; draw(from); });
    reload.addEventListener('click', () => void book.load());
    unlink.addEventListener('click', () => book.unlink());
    this.body.replaceChildren(h('div', { className: 'tools' }, search, reload, unlink), chips, info, h('table', { className: 'jobs' }, h('thead', {}, head), rows), more);
    this.refill = { host: rows, run };
    run();
    this.show('Pesanan');
  }

  private connect(): void {
    const input = h('input', { type: 'url', required: true, autocomplete: 'off', placeholder: 'https://docs.google.com/spreadsheets/d/…' }), problem = h('p', { role: 'alert' });
    const form = h('form', { className: 'fields', noValidate: true }, h('p', {}, 'Tempel link Google Sheet berisi job order. Akses sheet harus "Siapa saja yang memiliki link". Link disimpan di browser ini saja.'), h('label', {}, h('span', {}, 'Link sheet'), input), problem, h('div', { className: 'tools' }, h('button', { className: 'gold' }, 'Tampilkan pesanan')));
    form.addEventListener('submit', (e) => { e.preventDefault(); if (!this.book.link(input.value)) problem.textContent = 'Link ini bukan link Google Sheet. Salin dari bilah alamat saat sheet terbuka.'; });
    this.body.replaceChildren(form);
  }

  report(): void {
    const { store } = this, plans = store.rows('plans'), done = plans.filter((r) => r.status === 'Selesai').length, target = store.sum('runs', (r) => Number(r.target)), good = store.sum('runs', (r) => Number(r.good)), reject = store.sum('runs', (r) => Number(r.reject));
    const meter = (label: string, value: number, of: number, text: string) => h('div', { className: 'meter' }, h('span', {}, label), h('progress', { value: of ? Math.min(1, value / of) : 0, max: 1, ariaLabel: label }), h('b', {}, text));
    const percent = (a: number, b: number) => (b ? `${number.format(Math.round((a / b) * 1000) / 10)}%` : 'Belum ada data');
    const alerts = MODULE_NAMES.flatMap((name) => store.alerts(name).map(({ row, reason }) => {
      const open = h('button', { type: 'button', className: 'line' }, h('b', {}, reason), h('span', {}, `${MODULES[name].title}: ${row.machine || row.product}`));
      open.addEventListener('click', () => this.open(name, row));
      return h('li', {}, open);
    }));
    this.body.replaceChildren(
      h('section', {}, h('h3', {}, 'Kemajuan'),
        meter('Rencana selesai', done, plans.length, `${done} dari ${plans.length}`),
        meter('Pencapaian target', good, target, percent(good, target)), meter('Tingkat reject', reject, good + reject, percent(reject, good + reject))),
      h('section', {}, h('h3', {}, 'Perlu perhatian'), alerts.length ? h('ul', { className: 'alerts' }, ...alerts) : h('p', {}, 'Tidak ada yang terlambat, kurang, atau berhenti.')),
    );
    this.show('Laporan');
  }

  private show(title: string): void {
    this.title.textContent = title;
    if (!this.dialog.open) this.dialog.showModal();
    this.body.scrollTop = 0;
  }

  private list(name: ModuleName): void {
    const module = MODULES[name], rows = this.store.rows(name);
    const add = h('button', { type: 'button', className: 'gold' }, module.add);
    add.addEventListener('click', () => this.form(name));
    if (!rows.length) { this.body.replaceChildren(h('div', { className: 'empty' }, h('p', {}, module.empty), add)); return; }
    const save = h('button', { type: 'button', className: 'plain' }, 'Unduh CSV');
    save.addEventListener('click', () => download(module, rows));
    const cells = (row: Row) => module.fields.map((f, i) => {
      const cell = h('td', { className: f.type === 'number' ? 'figure' : '' }, i ? display(f, row[f.key]) : '');
      cell.dataset.label = f.label;
      if (i) return cell;
      const open = h('button', { type: 'button', className: 'open', title: 'Ubah' }, display(f, row[f.key])), reason = module.alert(row);
      open.addEventListener('click', () => this.form(name, row));
      cell.append(open, ...(reason ? [h('em', {}, reason)] : []));
      return cell;
    });
    this.body.replaceChildren(
      h('div', { className: 'tools' }, add, save),
      h('table', {}, h('thead', {}, h('tr', {}, ...module.fields.map((f) => h('th', { scope: 'col', className: f.type === 'number' ? 'figure' : '' }, f.label)))), h('tbody', {}, ...rows.map((row) => h('tr', {}, ...cells(row))))),
      h('p', { className: 'note' }, this.store.persistent ? 'Data tersimpan di browser ini saja. Unduh CSV untuk cadangan.' : 'Browser menolak menyimpan data. Unduh CSV sebelum menutup halaman.'),
    );
  }

  private form(name: ModuleName, row?: Row): void {
    const module = MODULES[name], options = new Set<string>();
    const inputs = module.fields.map((f) => {
      const value = row?.[f.key] ?? (f.type === 'choice' ? f.choices![0] : '');
      const input = f.type === 'choice'
        ? h('select', { name: f.key }, ...f.choices!.map((c) => h('option', { value: c, selected: c === value }, c)))
        : h('input', { name: f.key, value: String(value), type: f.type, required: !f.optional, maxLength: 120, autocomplete: 'off' });
      if (input instanceof HTMLInputElement && input.type === 'number') { input.min = '0'; input.step = 'any'; input.inputMode = 'decimal'; }
      if (f.suggest) { for (const r of this.store.rows(f.suggest)) options.add(String(r.product)); input.setAttribute('list', 'products'); }
      return h('label', {}, h('span', {}, f.optional ? `${f.label} (opsional)` : f.label), input);
    });
    const back = h('button', { type: 'button', className: 'plain' }, 'Batal'), form = h('form', { className: 'fields' }, ...inputs, h('datalist', { id: 'products' }, ...[...options].map((value) => h('option', { value }))));
    back.addEventListener('click', () => this.list(name));
    const buttons = h('div', { className: 'tools' }, h('button', { className: 'gold' }, 'Simpan'), back);
    if (row) {
      const remove = h('button', { type: 'button', className: 'plain danger' }, 'Hapus');
      remove.addEventListener('click', () => {
        if (remove.dataset.sure) { this.store.remove(name, row.id); this.list(name); return; }
        remove.dataset.sure = '1';
        remove.textContent = 'Yakin hapus?';
      });
      remove.addEventListener('blur', () => { delete remove.dataset.sure; remove.textContent = 'Hapus'; });
      buttons.append(remove);
    }
    form.append(buttons);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const values = new FormData(form), next: Row = { id: row?.id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}` };
      for (const f of module.fields) { const v = String(values.get(f.key) ?? '').trim(); next[f.key] = f.type === 'number' && v !== '' ? Number(v) : v; }
      this.store.save(name, next);
      this.list(name);
    });
    this.body.replaceChildren(form);
    form.querySelector<HTMLElement>('input, select')!.focus();
  }
}

function download(module: Module, rows: readonly Row[]): void {
  // A leading quote stops spreadsheets from running text that looks like a formula.
  const cell = (value: string | number = '') => { const s = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value); return `"${s.replaceAll('"', '""')}"`; };
  const lines = [module.fields.map((f) => cell(f.label)), ...rows.map((r) => module.fields.map((f) => cell(r[f.key])))].map((line) => line.join(';'));
  const url = URL.createObjectURL(new Blob(['\ufeff', lines.join('\r\n')], { type: 'text/csv' }));
  h('a', { href: url, download: `${module.title.toLowerCase()}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
