/** The JOB tab (gid 0) as CSV. The sheet must stay readable by anyone with the link; an Apps Script /exec link works here too. */
const SOURCE = 'https://docs.google.com/spreadsheets/d/1N_QhM1VOaU7sdil2cC9IKoho-zGmHqeRn4LUgVfq4X4/export?format=csv&gid=0', TIMEOUT = 60_000;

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
  private listeners: (() => void)[] = [];

  onChange(listener: () => void): void { this.listeners.push(listener); }

  async load(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.changed();
    try {
      Object.assign(this, shape(parse(await this.download())));
      this.updated = new Date();
    } catch (error) {
      this.error = error instanceof Problem ? error.message : 'Data tidak bisa diunduh. Periksa internet dan pastikan akses sheet-nya "Siapa saja yang memiliki link", lalu tekan Perbarui.';
    } finally {
      this.busy = false;
      this.changed();
    }
  }

  private async download(): Promise<string> {
    const response = await fetch(SOURCE, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(TIMEOUT) });
    if (response.status === 404) throw new Problem('Sheet tidak ditemukan.');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text(), type = response.headers.get('content-type') ?? '';
    if (type.startsWith('text/plain')) throw new Problem(text);
    if (!type.startsWith('text/csv')) throw new Error(type);
    return text;
  }

  private changed(): void { for (const listener of this.listeners) listener(); }
}
