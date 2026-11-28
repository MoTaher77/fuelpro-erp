/* Server edition in the browser: the shared UI over fetch. The session is an HttpOnly cookie the page never sees;
   every write carries the `x-fp: 1` header the server requires (a page on another site cannot add it). */
import { mount, type Backend } from '@fuelpro/ui';

const root = document.getElementById('app')!;
async function req<T>(method: string, path: string, body?: unknown, query?: Record<string, string>): Promise<T> {
  const qs = query && Object.keys(query).length ? '?' + new URLSearchParams(query) : '';
  let r: Response;
  try {
    r = await fetch('/api/v2' + path + qs, { method, credentials: 'same-origin',
      headers: { ...(method !== 'GET' ? { 'x-fp': '1' } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch { throw { status: 0, code: 'NETWORK', message: 'Network error' }; }
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const err = { status: r.status, ...(j && j.error ? j.error : { code: 'HTTP_' + r.status, message: r.statusText }) };
    // the session ended (another device signed it out, idle for 12 hours): back to the sign-in screen
    if (err.code === 'UNAUTHENTICATED' && path !== '/me') setTimeout(() => { void mount(root, be); }, 1500);
    throw err;
  }
  return j as T;
}
const be: Backend = {
  mode: 'server',
  state: () => req('GET', '/state'),
  login: async (b) => { await req('POST', '/auth/login', b); },
  logout: async () => { await req('POST', '/auth/logout', {}); },
  call: req,
  firstRun: async (b) => { await req('POST', '/first-run', b); }
};
mount(root, be);
