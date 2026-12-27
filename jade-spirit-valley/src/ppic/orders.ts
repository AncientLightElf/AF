/** Read-only job orders from a Google Sheet shared by link. The link is kept in this browser and never in the code. */
const KEY = 'jade-spirit-sheet', CACHE = 'jade-spirit-orders', TIMEOUT = 45_000;

/** Columns shown, by their heading in the sheet. */
export const COLUMNS = [
  { head: 'SPK', label: 'SPK' }, { head: 'CUSTOMER', label: 'Pelanggan' }, { head: 'ARTICLE', label: 'Artikel' }, { head: 'UKURAN_JADI', label: 'Ukuran jadi' }, { head: 'PO DATE', label: 'Tanggal PO' },
  { head: 'ORDER QTY', label: 'Order', figure: true }, { head: 'UOM', label: 'Satuan' }, { head: 'KIRIM', label: 'Kirim', figure: true }, { head: 'OTS', label: 'OTS', figure: true }, { head: 'RDD', label: 'RDD' }, { head: 'STATUS', label: 'Status' }, { head: 'Keterangan', label: 'Keterangan' },
] as const;
export const STATUS = COLUMNS.findIndex((c) => c.head === 'STATUS');

interface Source { id: string; gid: string }

/** Finds the sheet in a pasted link, even when the link was pasted twice over itself. */
export function readLink(text: string): Source | null {
  const ids = [...text.matchAll(/\/d\/([\w-]{25,})/g)].map((m) => m[1]).filter((id) => !id.includes('http'));
  const bare = /^[\w-]{25,}$/.exec(text.trim())?.[0], id = ids.find((i) => i.length === 44) ?? ids[0] ?? bare;
  return id ? { id, gid: /[?#&]gid=(\d+)/.exec(text)?.[1] ?? '0' } : null;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], from = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (from <= text.length) {
    let cell: string, end: number;
    if (text[from] === '"') {
      end = from;
      do { end = text.indexOf('"', end + 1); if (end < 0) end = text.length; else if (text[end + 1] === '"') { end++; continue; } else break; } while (end < text.length);
      cell = text.slice(from + 1, end).replaceAll('""', '"');
      end++;
    } else {
      end = from;
      while (end < text.length && text[end] !== ',' && text[end] !== '\n' && text[end] !== '\r') end++;
      cell = text.slice(from, end);
    }
    row.push(cell.trim());
    if (text[end] === ',') { from = end + 1; continue; }
    rows.push(row);
    row = [];
    if (end >= text.length) break;
    from = end + (text[end] === '\r' && text[end + 1] === '\n' ? 2 : 1);
    if (from === text.length) break;
  }
  return rows;
}

/** Keeps the columns on show and drops the numbering row and empty lines. */
export function pick(rows: string[][]): string[][] {
  const at = COLUMNS.map((c) => rows[0]?.indexOf(c.head) ?? -1);
  if (at[0] < 0 || at[1] < 0) throw new Error('Kolom SPK dan CUSTOMER tidak ditemukan. Pastikan link mengarah ke sheet JOB.');
  return rows.slice(1).filter((r) => r[at[0]] && r[at[0]] !== '1').map((r) => at.map((i) => r[i] ?? ''));
}

export class OrderBook {
  rows: string[][] = [];
  updated: Date | null = null;
  busy = false;
  error = '';
  private source: Source | null;
  private listeners: (() => void)[] = [];

  constructor() {
    const shared = /[#&]sheet=([\w-]{25,})(?:&gid=(\d+))?/.exec(location.hash);
    let stored: Source | null = null;
    try { stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Source | null; } catch { /* nothing usable stored */ }
    this.source = stored && /^[\w-]{25,}$/.test(stored.id) && /^\d+$/.test(stored.gid) ? stored : null;
    if (shared) {
      this.source = { id: shared[1], gid: shared[2] ?? '0' };
      this.remember();
      // The address stays clean, so copying it does not pass the sheet on.
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  get linked(): boolean { return !!this.source; }
  onChange(listener: () => void): void { this.listeners.push(listener); }

  link(text: string): boolean {
    const source = readLink(text);
    if (!source) return false;
    this.source = source;
    this.rows = [];
    this.updated = null;
    this.remember();
    void this.load();
    return true;
  }

  unlink(): void {
    this.source = null;
    this.rows = [];
    this.updated = null;
    this.error = '';
    try { localStorage.removeItem(KEY); } catch { /* storage is blocked */ }
    void globalThis.caches?.delete(CACHE).catch(() => undefined);
    this.changed();
  }

  /** Shows the copy from the last visit at once, then replaces it with a fresh download. */
  async load(): Promise<void> {
    const source = this.source;
    if (!source || this.busy) return;
    this.busy = true;
    this.error = '';
    this.changed();
    const key = `${location.origin}/orders/${source.id}/${source.gid}`, store = await globalThis.caches?.open(CACHE).catch(() => undefined);
    try {
      if (!this.rows.length) {
        const saved = await store?.match(key).catch(() => undefined);
        if (saved) { this.rows = pick(parseCsv(await saved.text())); this.updated = new Date(Number(saved.headers.get('x-saved'))); this.changed(); }
      }
      const text = await this.download(source), rows = pick(parseCsv(text));
      if (source !== this.source) return;
      this.rows = rows;
      this.updated = new Date();
      void store?.put(key, new Response(text, { headers: { 'x-saved': String(Date.now()) } })).catch(() => undefined);
    } catch (error) {
      this.error = error instanceof Error && error.message.startsWith('Kolom') ? error.message : 'Sheet tidak bisa diunduh. Periksa internet, dan pastikan aksesnya "Siapa saja yang memiliki link".';
    } finally {
      this.busy = false;
      this.changed();
      if (this.source && source !== this.source) void this.load();
    }
  }

  private async download({ id, gid }: Source): Promise<string> {
    const base = `https://docs.google.com/spreadsheets/d/${id}`;
    let failure: unknown;
    // The export keeps every cell as shown; the query service is the fallback.
    for (const url of [`${base}/export?format=csv&gid=${gid}`, `${base}/gviz/tq?tqx=out:csv&headers=1&gid=${gid}`]) {
      try {
        const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(TIMEOUT) });
        const text = await response.text();
        if (response.ok && !text.trimStart().startsWith('<')) return text;
        failure = new Error(`HTTP ${response.status}`);
      } catch (error) { failure = error; }
    }
    throw failure;
  }

  private remember(): void { try { localStorage.setItem(KEY, JSON.stringify(this.source)); } catch { /* lasts for this visit */ } }
  private changed(): void { for (const listener of this.listeners) listener(); }
}
