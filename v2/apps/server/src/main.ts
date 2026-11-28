/* FuelPro v2 — server edition. PostgreSQL when V2_DB is a postgres:// URL, otherwise a SQLite file. Serves the shared UI
   and the core's operation table at /api/v2.
   Sign-in (phase 7): e-mail + password (+ an authenticator code when the user turned it on), as v1. The session token
   travels in an HttpOnly, SameSite=Strict cookie (or an `Authorization: Bearer` header for tools); a write must also
   carry the `x-fp: 1` header, which a page on another site cannot send. Behind Caddy set TRUST_PROXY=1 (client address
   from X-Forwarded-For, Secure cookies). HOST defaults to 127.0.0.1. */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { api, auth, setup, type Ctx } from '@fuelpro/core';
import { openPostgres, openSqlite } from '@fuelpro/db';

const dir = fileURLToPath(new URL('../dist/', import.meta.url));
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const SEC = {
  'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer'
};

export async function openFromEnv(spec = process.env.V2_DB || './v2-data/fuelpro-v2.db'): Promise<Ctx & { close(): Promise<void> }> {
  if (/^postgres(ql)?:\/\//.test(spec)) return openPostgres(spec, { max: Number(process.env.V2_PG_POOL || 20) });
  if (spec !== ':memory:') { const { mkdirSync } = await import('node:fs'); mkdirSync(join(spec, '..'), { recursive: true }); }
  return openSqlite(spec);
}

const COOKIE = 'fp2s';
export function createServer(ctx: Ctx, opts: { trustProxy?: boolean } = {}) {
  const trust = opts.trustProxy ?? process.env.TRUST_PROXY === '1';
  const tokenOf = (req: http.IncomingMessage) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || ''); if (m) return m[1];
    const c = /(?:^|;\s*)fp2s=([\w-]+)/.exec(req.headers.cookie || ''); return c ? c[1] : null;
  };
  const ipOf = (req: http.IncomingMessage) => (trust && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || null;
  const secure = (req: http.IncomingMessage) => trust && String(req.headers['x-forwarded-proto'] || '') === 'https';
  const cookie = (req: http.IncomingMessage, token: string | null) => `${COOKIE}=${token || ''}; Path=/api/v2; HttpOnly; SameSite=Strict${secure(req) ? '; Secure' : ''}; Max-Age=${token ? 7 * 24 * 3600 : 0}`;
  const extraHeaders = new WeakMap<http.ServerResponse, Record<string, string>>();
  const gz = (req: http.IncomingMessage) => /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  const wantsGz = new WeakMap<http.ServerResponse, boolean>();   // per response: concurrent requests never share it
  const send = (res: http.ServerResponse, status: number, body: unknown) => {
    const s = Buffer.from(JSON.stringify(body));
    const more = extraHeaders.get(res); if (more) for (const [k, v] of Object.entries(more)) res.setHeader(k, v);
    // answers above 1 KB go compressed when the browser accepts it (lists of sales, reconciliation)
    if (s.length > 1024 && wantsGz.get(res)) {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-encoding': 'gzip', vary: 'accept-encoding', ...SEC });
      return res.end(gzipSync(s, { level: 6 }));
    }
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SEC }); res.end(s);
  };
  /* static files are read and compressed once, then served from memory */
  const statics = new Map<string, { raw: Buffer; gz: Buffer | null }>();
  const staticFile = async (file: string) => {
    let f = statics.get(file);
    if (!f) {
      const raw = await readFile(file).catch(() => null); if (!raw) return null;
      f = { raw, gz: /\.(js|css|html|svg)$/.test(file) ? gzipSync(raw, { level: 9 }) : null }; statics.set(file, f);
    }
    return f;
  };
  const readBody = (req: http.IncomingMessage, max = 64 * 1024) => new Promise<unknown>((ok, fail) => {
    let n = 0; const parts: Buffer[] = [];
    req.on('data', (c: Buffer) => { n += c.length; if (n > max) { fail({ status: 413, code: 'TOO_LARGE' }); req.destroy(); } else parts.push(c); });
    req.on('end', () => { if (!n) return ok({}); try { ok(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch { fail({ status: 400, code: 'BAD_JSON' }); } });
    req.on('error', fail);
  });
  return http.createServer(async (req, res) => {
    wantsGz.set(res, gz(req));
    const url = new URL(req.url || '/', 'http://x');
    try {
      if (url.pathname.startsWith('/api/v2/')) {
        const path = url.pathname.slice('/api/v2'.length), method = req.method || 'GET';
        if (method !== 'GET' && req.headers['x-fp'] !== '1') return send(res, 403, { error: { code: 'CSRF', message: 'Missing x-fp header' } });
        // the letterhead carries its logo (up to 600 KB as a data: URL); every other request stays under 64 KB
        const body = method === 'GET' ? {} : await readBody(req, path === '/brand' ? 700 * 1024 : 64 * 1024);
        const token = tokenOf(req), ip = ipOf(req), ua = String(req.headers['user-agent'] || '') || null;
        if (path === '/state') {
          const setUp = !!(await setup.firstOwner(ctx));
          let signedIn = false; if (setUp && token) { try { await auth.loadSession(ctx, token); signedIn = true; } catch { /* signed out */ } }
          return send(res, 200, { set_up: setUp, signed_in: signedIn });
        }
        if (path === '/first-run' && method === 'POST') {
          const b = body as Record<string, unknown>;
          await setup.firstRun(ctx, b);
          const l = await auth.login(ctx, { email: b.email, password: b.password }, ip, ua);
          extraHeaders.set(res, { 'set-cookie': cookie(req, l.token) });
          return send(res, 200, { user: l.user });
        }
        if (path === '/auth/login' && method === 'POST') {
          const l = await auth.login(ctx, body, ip, ua);
          extraHeaders.set(res, { 'set-cookie': cookie(req, l.token) });
          return send(res, 200, { user: l.user });
        }
        if (path === '/auth/logout' && method === 'POST') {
          await auth.logout(ctx, token, ip, ua);
          extraHeaders.set(res, { 'set-cookie': cookie(req, null) });
          return send(res, 200, { ok: true });
        }
        const user = await auth.loadSession(ctx, token);
        const out = await api.call(ctx, user, method, path, body, Object.fromEntries(url.searchParams));
        return send(res, 200, out ?? null);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: { code: 'METHOD', message: 'Method not allowed' } });
      const rel = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
      const file = join(dir, rel);
      if (!file.startsWith(dir)) return send(res, 404, { error: { code: 'NOT_FOUND', message: 'Not found' } });
      const f = await staticFile(file);
      if (!f) return send(res, 404, { error: { code: 'NOT_FOUND', message: 'Not found' } });
      const z = f.gz && gz(req);
      res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': rel === '/index.html' ? 'no-cache' : 'public, max-age=86400',
        ...(z ? { 'content-encoding': 'gzip', vary: 'accept-encoding' } : {}), ...SEC });
      res.end(req.method === 'HEAD' ? undefined : z ? f.gz : f.raw);
    } catch (e) {
      const x = e as { status?: number; code?: string };
      if (x && x.status && x.code && !(e instanceof Error)) return send(res, x.status, { error: { code: x.code, message: x.code } });
      const { status, body } = api.errorBody(e);
      if (status === 500) console.error('[v2]', e);
      send(res, status, body);
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ctx = await openFromEnv();
  const port = Number(process.env.PORT || 3100), host = process.env.HOST || '127.0.0.1';
  createServer(ctx).listen(port, host, () => { console.log(`FuelPro v2 (${ctx.dialect}) on http://${host}:${port}/`); });
}
