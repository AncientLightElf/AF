import { CLIENT_ID } from './config.ts';

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly', KEY = 'jade-spirit-login';

interface TokenResponse { access_token?: string; expires_in?: string | number; error?: string }
interface OAuth {
  initTokenClient(options: { client_id: string; scope: string; callback(r: TokenResponse): void; error_callback(e: { type: string }): void }): { requestAccessToken(options: { prompt: string }): void };
  hasGrantedAllScopes(response: TokenResponse, scope: string): boolean;
  revoke(token: string): void;
}
const oauth = () => (window as unknown as { google?: { accounts?: { oauth2?: OAuth } } }).google?.accounts?.oauth2;

/** Google sign-in. The access token lives in this tab only and lasts about an hour. */
export class GoogleLogin {
  readonly ready = !!CLIENT_ID || import.meta.env.DEV;
  private session: { token: string; until: number } | null = null;
  private script?: Promise<void>;

  constructor() {
    try {
      const stored = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as typeof this.session;
      if (stored && typeof stored.token === 'string' && stored.until > Date.now()) this.session = stored;
    } catch { /* nothing usable stored */ }
  }

  get token(): string | null { return this.session && this.session.until > Date.now() ? this.session.token : null; }

  /** Fetches Google's script ahead of the click, because browsers block a popup that opens late. */
  prepare(): Promise<void> {
    return this.script ??= new Promise<void>((done, fail) => {
      const script = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true, onload: () => done() });
      script.onerror = () => { script.remove(); this.script = undefined; fail(new Error('Login Google tidak bisa dimuat. Periksa internet, lalu coba lagi.')); };
      document.head.append(script);
    });
  }

  signIn(): Promise<void> {
    const google = oauth();
    if (!google) return this.prepare().then(() => { throw new Error('Login Google sudah siap. Tekan tombolnya sekali lagi.'); });
    return new Promise((done, fail) => {
      google.initTokenClient({
        client_id: CLIENT_ID, scope: SCOPE,
        callback: (r) => {
          if (!r.access_token) { fail(new Error('Login dibatalkan.')); return; }
          if (!google.hasGrantedAllScopes(r, SCOPE)) { fail(new Error('Izin melihat Google Sheet belum dicentang. Login lagi dan centang izinnya.')); return; }
          this.session = { token: r.access_token, until: Date.now() + (Number(r.expires_in) - 60) * 1000 };
          try { sessionStorage.setItem(KEY, JSON.stringify(this.session)); } catch { /* lasts until the page reloads */ }
          done();
        },
        error_callback: (e) => fail(new Error(e.type === 'popup_failed_to_open' ? 'Browser memblokir jendela login. Izinkan pop-up untuk situs ini.' : 'Login dibatalkan.')),
      }).requestAccessToken({ prompt: 'select_account' });
    });
  }

  signOut(revoke = true): void {
    if (revoke && this.session) oauth()?.revoke(this.session.token);
    this.session = null;
    try { sessionStorage.removeItem(KEY); } catch { /* storage is blocked */ }
  }
}
