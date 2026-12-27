export type ModuleName = 'plans' | 'stock' | 'runs';
export type Row = { id: string } & Record<string, string | number>;

export interface Field { key: string; label: string; type: 'text' | 'number' | 'date' | 'choice'; choices?: string[]; optional?: boolean; suggest?: ModuleName }
export interface Module { title: string; add: string; empty: string; fields: Field[]; /** Reason a row needs attention, if any. */ alert(row: Row): string | null }

export const today = () => new Date().toLocaleDateString('sv');
const late = (date: string | number, done: boolean) => !done && !!date && String(date) < today();

export const MODULES: Record<ModuleName, Module> = {
  plans: {
    title: 'Perencanaan', add: 'Tambah rencana', empty: 'Belum ada rencana. Tambahkan jadwal produksi untuk pesanan yang masuk.',
    fields: [
      { key: 'product', label: 'Produk', type: 'text', suggest: 'stock' }, { key: 'qty', label: 'Jumlah', type: 'number' }, { key: 'start', label: 'Mulai', type: 'date' }, { key: 'end', label: 'Selesai', type: 'date' },
      { key: 'status', label: 'Status', type: 'choice', choices: ['Direncanakan', 'Berjalan', 'Selesai'] },
    ],
    alert: (r) => (late(r.end, r.status === 'Selesai') ? 'Terlambat' : null),
  },
  stock: {
    title: 'Stok', add: 'Tambah barang', empty: 'Belum ada barang. Tambahkan bahan baku atau produk beserta batas minimumnya.',
    fields: [
      { key: 'product', label: 'Barang', type: 'text' }, { key: 'kind', label: 'Jenis', type: 'choice', choices: ['Bahan baku', 'Barang jadi'] }, { key: 'qty', label: 'Jumlah', type: 'number' },
      { key: 'unit', label: 'Satuan', type: 'text' }, { key: 'min', label: 'Minimum', type: 'number', optional: true },
    ],
    alert: (r) => (Number(r.qty) < Number(r.min) ? 'Di bawah minimum' : null),
  },
  runs: {
    title: 'Produksi', add: 'Tambah produksi', empty: 'Belum ada produksi. Catat mesin yang berjalan, target, dan hasilnya.',
    fields: [
      { key: 'machine', label: 'Mesin', type: 'text' }, { key: 'product', label: 'Produk', type: 'text', suggest: 'stock' }, { key: 'target', label: 'Target', type: 'number' },
      { key: 'good', label: 'Hasil baik', type: 'number', optional: true }, { key: 'reject', label: 'Reject', type: 'number', optional: true }, { key: 'status', label: 'Status', type: 'choice', choices: ['Berjalan', 'Berhenti', 'Selesai'] },
    ],
    alert: (r) => (r.status === 'Berhenti' ? 'Mesin berhenti' : null),
  },
};
export const MODULE_NAMES = Object.keys(MODULES) as ModuleName[];

export interface Profile { name: string; role: string }
type Data = Record<ModuleName, Row[]> & { profile: Profile };

const KEY = 'jade-spirit-ppic';

/** Planning records kept in this browser. */
export class Store {
  private data: Data = { plans: [], stock: [], runs: [], profile: { name: '', role: '' } };
  private listeners: (() => void)[] = [];
  /** False when the browser refuses to store data; changes then last for this visit only. */
  persistent = true;

  constructor() {
    try {
      const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Data>;
      for (const name of MODULE_NAMES) if (Array.isArray(stored[name])) this.data[name] = stored[name].filter((r) => typeof r?.id === 'string');
      if (stored.profile) this.data.profile = { name: String(stored.profile.name ?? ''), role: String(stored.profile.role ?? '') };
    } catch { this.persistent = false; }
  }

  rows(name: ModuleName): readonly Row[] { return this.data[name]; }
  get profile(): Profile { return this.data.profile; }
  set profile(value: Profile) { this.data.profile = value; this.commit(); }

  save(name: ModuleName, row: Row): void {
    const rows = this.data[name], at = rows.findIndex((r) => r.id === row.id);
    if (at < 0) rows.unshift(row); else rows[at] = row;
    this.commit();
  }

  remove(name: ModuleName, id: string): void {
    this.data[name] = this.data[name].filter((r) => r.id !== id);
    this.commit();
  }

  alerts(name: ModuleName): { row: Row; reason: string }[] {
    return this.data[name].flatMap((row) => { const reason = MODULES[name].alert(row); return reason ? [{ row, reason }] : []; });
  }

  sum(name: ModuleName, value: (row: Row) => number): number { return this.data[name].reduce((total, row) => total + (value(row) || 0), 0); }

  onChange(listener: () => void): void { this.listeners.push(listener); }

  private commit(): void {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); this.persistent = true; } catch { this.persistent = false; }
    for (const listener of this.listeners) listener();
  }
}
