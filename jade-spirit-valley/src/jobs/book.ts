import { GoogleLogin } from './google.ts';

const KEY = 'jade-spirit-sheet', SHEET = 'JOB', TIMEOUT = 45_000;

/** Finds the sheet in a pasted link, even when the link was pasted twice over itself. */
export function readLink(text: string): string | null {
  const ids = [...text.matchAll(/\/d\/([\w-]{25,})/g)].map((m) => m[1]);
  return ids.find((id) => id.length === 44) ?? ids.find((id) => !id.includes('http')) ?? /^[\w-]{25,}$/.exec(text.trim())?.[0] ?? null;
}

/** Splits off the headings, leaving out unnamed columns, the numbering row and lines without a job. */
export function shape(rows: string[][]): { heads: string[]; rows: string[][] } {
  const named = (rows[0] ?? []).flatMap((head, i) => (head ? [i] : [])), heads = named.map((i) => rows[0][i]), key = heads.indexOf('SPK');
  if (key < 0) throw new Error(`Kolom SPK tidak ditemukan di sheet ${SHEET}.`);
  return { heads, rows: rows.slice(1).map((r) => named.map((i) => r[i] ?? '')).filter((r) => r[key] && r[key] !== '1') };
}

class Refusal extends Error {}

/** Read-only job data. Google checks on every download that the signed-in account may open the sheet; nothing is kept after the visit. */
export class JobBook {
  heads: string[] = [];
  rows: string[][] = [];
  updated: Date | null = null;
  busy = false;
  error = '';
  readonly login = new GoogleLogin();
  private id: string | null = null;
  private listeners: (() => void)[] = [];

  constructor() {
    const shared = /[#&]sheet=([\w-]{25,})/.exec(location.hash);
    try {
      if (shared) localStorage.setItem(KEY, shared[1]);
      this.id = readLink(localStorage.getItem(KEY) ?? '');
    } catch { /* storage is blocked */ }
    if (shared) {
      this.id = shared[1];
      // The address stays clean, so copying it does not pass the sheet on.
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

  async signIn(): Promise<void> {
    this.error = '';
    try { await this.login.signIn(); } catch (error) { this.error = (error as Error).message; }
    if (this.login.token) await this.load(); else this.changed();
  }

  signOut(): void {
    this.login.signOut();
    this.clear();
    this.changed();
  }

  async load(): Promise<void> {
    const { id } = this, { token } = this.login;
    if (this.busy) return;
    if (!id || !token) { this.changed(); return; }
    this.busy = true;
    this.error = '';
    this.changed();
    const current = () => id === this.id && token === this.login.token;
    try {
      const data = shape(await this.download(id, token));
      if (current()) { Object.assign(this, data); this.updated = new Date(); }
    } catch (error) {
      if (current()) {
        // An account that lost its access must not keep reading the copy on screen.
        if (error instanceof Refusal) { this.clear(); this.login.signOut(false); }
        this.error = error instanceof Refusal || (error instanceof Error && error.message.startsWith('Kolom SPK')) ? error.message : 'Data tidak bisa diunduh. Periksa internet, lalu tekan Perbarui.';
      }
    } finally {
      this.busy = false;
      this.changed();
      if (this.id && this.login.token && !current()) void this.load();
    }
  }

  private async download(id: string, token: string): Promise<string[][]> {
    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${SHEET}?fields=values`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(TIMEOUT) });
    if (response.ok) return ((await response.json()) as { values?: string[][] }).values ?? [];
    if (response.status === 401) throw new Refusal('Sesi login berakhir. Login lagi.');
    if (response.status === 403) {
      if ((await response.text()).includes('SERVICE_DISABLED')) throw new Refusal('Google Sheets API belum diaktifkan di Google Cloud Console.');
      throw new Refusal('Akun ini tidak punya akses ke sheet. Login dengan email yang terdaftar.');
    }
    if (response.status === 404) throw new Refusal('Sheet tidak ditemukan. Periksa link-nya.');
    if (response.status === 400) throw new Refusal(`Sheet ${SHEET} tidak ada di file ini.`);
    throw new Error(`HTTP ${response.status}`);
  }

  private clear(): void { this.heads = []; this.rows = []; this.updated = null; this.error = ''; }
  private changed(): void { for (const listener of this.listeners) listener(); }
}
