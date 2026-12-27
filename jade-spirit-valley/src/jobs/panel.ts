import type { JobBook } from './book.ts';

const ROW = 38, SPARE = 8;
const number = new Intl.NumberFormat('id-ID');

type Child = Node | string | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'dataset'>> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c): c is Node | string => c !== false && c !== ''));
  return node;
}

interface Column { head: string; width: number; figure: boolean }

function measure(heads: string[], rows: string[][]): Column[] {
  return heads.map((head, i) => {
    let longest = head.length, filled = 0, figures = 0;
    for (const row of rows) {
      const value = row[i];
      if (!value) continue;
      filled++;
      longest = Math.max(longest, value.length);
      if (/^-?[\d.,]+%?$/.test(value)) figures++;
    }
    return { head, width: Math.min(320, Math.max(64, Math.round(longest * 8.8 + 28))), figure: figures > filled * 0.8 };
  });
}

/** Every column and row of the JOB sheet, read only. Only the rows in view exist in the page, so thousands scroll smoothly. */
export class JobPanel {
  private body: HTMLElement;
  private search = h('input', { type: 'search', placeholder: 'Cari di semua kolom', ariaLabel: 'Cari di semua kolom' });
  private filter = h('select', { ariaLabel: 'Status' });
  private reload = h('button', { type: 'button', className: 'plain' }, 'Perbarui');
  private info = h('p', { className: 'note', role: 'status' });
  private table = h('table');
  private rows = h('tbody');
  private scroller = h('div', { className: 'grid', tabIndex: 0, ariaLabel: 'Data job' }, this.table);
  private list: HTMLElement;
  private columns: Column[] = [];
  private source?: string[][];
  private texts: string[] = [];
  private found: string[][] = [];
  private from = -1;
  private to = -1;

  constructor(private dialog: HTMLDialogElement, private book: JobBook) {
    this.body = dialog.querySelector('.panel-body')!;
    dialog.querySelector('.close')!.addEventListener('click', () => dialog.close());
    const leave = h('button', { type: 'button', className: 'link' }, 'Keluar');
    leave.addEventListener('click', () => book.signOut());
    this.list = h('div', { className: 'list' }, h('div', { className: 'tools' }, this.search, this.filter, this.reload), h('div', { className: 'status' }, this.info, leave), this.scroller);
    this.search.addEventListener('input', () => this.find());
    this.filter.addEventListener('change', () => this.find());
    this.reload.addEventListener('click', () => void book.load());
    this.scroller.addEventListener('scroll', () => this.draw(), { passive: true });
    new ResizeObserver(() => this.draw()).observe(this.scroller);
    book.onChange(() => { if (dialog.open) this.refresh(); });
  }

  open(): void {
    this.dialog.showModal();
    this.body.replaceChildren();
    this.refresh();
    if (this.book.login.ready) this.book.login.prepare().catch(() => undefined);
    if (!this.book.updated) void this.book.load();
  }

  private refresh(): void {
    const { book } = this;
    if (!book.linked) { this.source = undefined; if (!this.body.querySelector('form')) this.connect(); return; }
    if (!book.login.token && !book.rows.length) { this.source = undefined; this.gate(); return; }
    // An open row stays open while a download finishes behind it.
    if (!this.body.querySelector('.detail') && !this.list.isConnected) this.body.replaceChildren(this.list);
    if (this.source !== book.rows) this.fill();
    this.reload.disabled = book.busy;
    this.describe();
  }

  private fill(): void {
    const { heads, rows } = this.book, status = heads.indexOf('STATUS'), counts = new Map<string, number>(), chosen = this.filter.value;
    this.source = rows;
    this.columns = measure(heads, rows);
    this.texts = rows.map((row) => row.join('\n').toLowerCase());
    for (const row of rows) { const code = row[status]?.toUpperCase(); if (code) counts.set(code, (counts.get(code) ?? 0) + 1); }
    this.filter.replaceChildren(h('option', { value: '' }, 'Semua status'), ...[...counts].sort((a, b) => b[1] - a[1]).map(([code, count]) => h('option', { value: code }, `${code} (${number.format(count)})`)));
    this.filter.value = counts.has(chosen) ? chosen : '';
    const cols = this.columns.map(({ width }) => { const col = h('col'); col.style.width = `${width}px`; return col; });
    this.table.style.width = `${this.columns.reduce((sum, c) => sum + c.width, 0)}px`;
    this.table.replaceChildren(h('colgroup', {}, ...cols), h('thead', {}, h('tr', {}, ...this.columns.map((c) => h('th', { scope: 'col', className: c.figure ? 'figure' : '', title: c.head }, c.head)))), this.rows);
    this.find();
  }

  private find(): void {
    const words = this.search.value.toLowerCase().split(/\s+/).filter(Boolean), code = this.filter.value, status = this.book.heads.indexOf('STATUS');
    this.found = this.book.rows.filter((row, i) => (!code || row[status].toUpperCase() === code) && words.every((word) => this.texts[i].includes(word)));
    this.table.ariaRowCount = String(this.found.length + 1);
    this.scroller.scrollTop = 0;
    this.from = -1;
    this.draw();
    this.describe();
  }

  private draw(): void {
    if (!this.scroller.isConnected) return;
    const from = Math.max(0, Math.min(this.found.length, Math.floor(this.scroller.scrollTop / ROW)) - SPARE), to = Math.min(this.found.length, from + Math.ceil(this.scroller.clientHeight / ROW) + 2 * SPARE);
    if (from === this.from && to === this.to) return;
    this.from = from;
    this.to = to;
    const gap = (count: number) => { const row = h('tr', { ariaHidden: 'true' }); row.style.height = `${count * ROW}px`; return row; };
    this.rows.replaceChildren(gap(from), ...this.found.slice(from, to).map((row, i) => {
      const line = h('tr', { ariaRowIndex: String(from + i + 2) }, ...this.columns.map((column, k) => {
        if (k) return h('td', { className: column.figure ? 'figure' : '' }, row[k]);
        return h('th', { scope: 'row' }, h('button', { type: 'button', className: 'link', title: 'Lihat semua kolom' }, row[0] || 'Buka'));
      }));
      line.addEventListener('click', () => { if (!getSelection()?.toString()) this.detail(row); });
      return line;
    }), gap(this.found.length - to));
  }

  private describe(): void {
    const { book } = this, time = book.updated?.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }), count = `${number.format(this.found.length)} dari ${number.format(book.rows.length)} job`;
    this.info.textContent = book.error ? `${book.error}${time ? ` Menampilkan data ${time}.` : ''}`
      : book.busy ? (time ? `${count}. Mengunduh yang terbaru…` : 'Mengunduh data job…')
      : `${count}, diperbarui ${time}.`;
  }

  /** One job with every column written in full. */
  private detail(row: string[]): void {
    const { scrollTop, scrollLeft } = this.scroller, back = h('button', { type: 'button', className: 'plain' }, 'Kembali ke tabel');
    back.addEventListener('click', () => { this.body.replaceChildren(this.list); this.scroller.scrollTo(scrollLeft, scrollTop); this.from = -1; this.draw(); });
    this.body.replaceChildren(h('div', { className: 'detail' }, h('div', { className: 'tools' }, back), h('h3', {}, row[0]), h('dl', {}, ...this.columns.map(({ head }, i) => h('div', {}, h('dt', {}, head), h('dd', {}, row[i] || '–'))))));
    back.focus();
  }

  private gate(): void {
    const { book } = this, enter = h('button', { type: 'button', className: 'gold' }, 'Login dengan Google'), change = h('button', { type: 'button', className: 'link' }, 'Ganti sheet');
    enter.addEventListener('click', () => void book.signIn());
    change.addEventListener('click', () => book.unlink());
    this.body.replaceChildren(h('div', { className: 'gate' },
      h('p', {}, book.login.ready ? 'Data job hanya bisa dilihat oleh email yang punya akses ke Google Sheet-nya.' : 'Login Google belum diaktifkan untuk situs ini. Data job bisa dilihat setelah Client ID dipasang.'),
      book.error && h('p', { role: 'alert' }, book.error), book.login.ready && enter, change));
  }

  private connect(): void {
    const input = h('input', { type: 'url', autocomplete: 'off', placeholder: 'https://docs.google.com/spreadsheets/d/…' }), problem = h('p', { role: 'alert' });
    const form = h('form', { noValidate: true }, h('p', {}, 'Tempel link Google Sheet yang berisi sheet JOB. Setelah itu, login dengan email yang punya akses. Link disimpan di browser ini saja.'), h('label', {}, h('span', {}, 'Link sheet'), input), problem, h('button', { className: 'gold' }, 'Lanjut'));
    form.addEventListener('submit', (e) => { e.preventDefault(); if (!this.book.link(input.value)) problem.textContent = 'Ini bukan link Google Sheet. Salin dari bilah alamat saat sheet terbuka.'; });
    this.body.replaceChildren(form);
  }
}
