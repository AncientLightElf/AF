const KEY = 'jade-spirit-data', TIMEOUT = 60_000;

/** Finds the ID in a link to a Google Sheet or to an Apps Script web app. */
export function readLink(text: string): string | null {
  return /docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{25,})/.exec(text)?.[1] ?? /script\.google\.com\/(?:a\/)?macros\/(?:[\w.-]+\/)?s\/([\w-]{20,})\/exec/.exec(text)?.[1] ?? null;
}

/** Web app IDs start with AKfycb. A sheet is exported from its first tab, JOB. */
const address = (id: string) => (id.startsWith('AKfycb') ? `https://script.google.com/macros/s/${id}/exec` : `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=0`);

export function parse(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  for (const [, quoted, plain, end] of csv.matchAll(/(?:"([^"]*(?:""[^"]*)*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    row.push(quoted === undefined ? plain : quoted.replaceAll('""', '"'));
    if (end === ',') continue;
    rows.push(row);
    row = [];
    if (!end) break;
  }
  return rows;
}

class Problem extends Error {}

/** Splits off the headings, leaving out unnamed columns, the numbering row and lines without a job. */
export function shape(rows: string[][]): { heads: string[]; rows: string[][] } {
  const named = (rows[0] ?? []).flatMap((head, i) => (head ? [i] : [])), heads = named.map((i) => rows[0][i]), key = heads.indexOf('SPK');
  if (key < 0) throw new Problem('Kolom SPK tidak ditemukan di sheet JOB.');
  return { heads, rows: rows.slice(1).map((r) => named.map((i) => r[i] ?? '')).filter((r) => r[key] && r[key] !== '1') };
}

/** Read-only job data, downloaded in one CSV. The rows are not kept after the visit. */
export class JobBook {
  heads: string[] = [];
  rows: string[][] = [];
  updated: Date | null = null;
  busy = false;
  error = '';
  private id: string | null = null;
  private listeners: (() => void)[] = [];

  constructor() {
    const shared = /[#&]data=([\w-]{20,})/.exec(location.hash)?.[1];
    try {
      if (shared) localStorage.setItem(KEY, shared);
      this.id = localStorage.getItem(KEY);
    } catch { /* storage is blocked */ }
    if (shared) {
      this.id = shared;
      // The address stays clean, so copying it does not pass the data on.
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  get linked(): boolean { return !!this.id; }
  onChange(listener: () => void): void { this.listeners.push(listener); }

  link(text: string): boolean {
    const id = readLink(text);
    if (!id) return false;
    this.clear();
    this.id = id;
    try { localStorage.setItem(KEY, id); } catch { /* lasts for this visit */ }
    void this.load();
    return true;
  }

  unlink(): void {
    this.clear();
    this.id = null;
    try { localStorage.removeItem(KEY); } catch { /* storage is blocked */ }
    this.changed();
  }

  async load(): Promise<void> {
    const { id } = this;
    if (this.busy || !id) return;
    this.busy = true;
    this.error = '';
    this.changed();
    try {
      const data = shape(parse(await this.download(id)));
      if (id === this.id) { Object.assign(this, data); this.updated = new Date(); }
    } catch (error) {
      if (id === this.id) this.error = error instanceof Problem ? error.message : 'Data tidak bisa diunduh. Periksa internet dan pastikan aksesnya "Siapa saja yang memiliki link", lalu tekan Perbarui.';
    } finally {
      this.busy = false;
      this.changed();
      if (id !== this.id) void this.load();
    }
  }

  private async download(id: string): Promise<string> {
    const response = await fetch(address(id), { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(TIMEOUT) });
    if (response.status === 404) throw new Problem('Data tidak ditemukan. Periksa link-nya.');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text(), type = response.headers.get('content-type') ?? '';
    if (type.startsWith('text/plain')) throw new Problem(text);
    if (!type.startsWith('text/csv')) throw new Error(type);
    return text;
  }

  private clear(): void { this.heads = []; this.rows = []; this.updated = null; this.error = ''; }
  private changed(): void { for (const listener of this.listeners) listener(); }
}
