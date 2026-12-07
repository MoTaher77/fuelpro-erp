'use strict';
/* Public-server setting (docs/VPS.md): REGISTRATION=open | first | closed.
   0.57.0: the deploy scripts are valid bash and the optional PDF engine step (deploy/vps/engine.sh, ADR-53) is wired in and behaves. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createApp } = require('../src/server');

async function start(registration) {
  const app = createApp({ dbPath: ':memory:', registration, mailer: { send: async () => {} } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const reg = (email) => fetch(base + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ org_name: 'Org', name: 'Owner', email, password: 'correct horse battery', station: { name: 'S1', currency: 'YER', timezone: 'Asia/Aden' } }) });
  const health = async () => (await (await fetch(base + '/api/health')).json()).register;
  return { reg, health, close: () => new Promise(r => app.server.close(r)) };
}

test('REGISTRATION=first: the first organisation can register, the next one gets 403 REGISTRATION_CLOSED', async () => {
  const s = await start('first');
  assert.equal(await s.health(), true);
  assert.equal((await s.reg('a@example.com')).status, 201);
  assert.equal(await s.health(), false, 'the sign-in page stops offering «create account»');
  const r = await s.reg('b@example.com'); assert.equal(r.status, 403);
  assert.equal((await r.json()).error.code, 'REGISTRATION_CLOSED');
  await s.close();
});

test('REGISTRATION=closed refuses even the first; open (the default) keeps today\'s behaviour', async () => {
  const c = await start('closed'); assert.equal((await c.reg('c@example.com')).status, 403); assert.equal(await c.health(), false); await c.close();
  const o = await start('open'); assert.equal((await o.reg('d@example.com')).status, 201); assert.equal((await o.reg('e@example.com')).status, 201); assert.equal(await o.health(), true); await o.close();
});

/* ---------------- deploy scripts (0.57.0) ---------------- */
const ROOT = path.join(__dirname, '..'), DEPLOY = path.join(ROOT, 'deploy', 'vps');
const HAS_BASH = !spawnSync('bash', ['--version']).error;
const skipBash = HAS_BASH ? false : 'bash is not available here';
const sh = (file, env = {}) => spawnSync('bash', [path.join(DEPLOY, file)], { encoding: 'utf8', timeout: 120000, env: { ...process.env, ...env } });

test('every script in deploy/vps is valid bash', { skip: skipBash }, () => {
  for (const f of fs.readdirSync(DEPLOY).filter(n => n.endsWith('.sh'))) {
    const r = spawnSync('bash', ['-n', path.join(DEPLOY, f)], { encoding: 'utf8' });
    assert.equal(r.status, 0, f + ': ' + r.stderr);
  }
});

test('install.sh and fuelpro-update run the optional PDF engine step, and a failure of it never stops them', () => {
  const upd = fs.readFileSync(path.join(DEPLOY, 'update.sh'), 'utf8'), ins = fs.readFileSync(path.join(DEPLOY, 'install.sh'), 'utf8');
  for (const [name, text] of [['update.sh', upd], ['install.sh', ins]]) {
    assert.match(text, /timeout \d+ bash "\$APP\/deploy\/vps\/engine\.sh" \|\|/, name + ' calls engine.sh with a time limit and « || » so set -e cannot stop it');
  }
  assert.match(upd, /already up to date[^\n]*; engine; exit 0/, 'also when there is nothing new: the first update after 0.57.0 still runs the OLD script, so the engine arrives with the next run');
  assert.match(upd, /scripts\/check-books\.js[^\n]*\nengine\n/, 'and after a real update, once the new code runs and the books are checked');
});

test('engine.sh: a version without the optional engine, and a missing app folder', { skip: skipBash }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-eng-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'x', version: '1.0.0' }));
    const none = sh('engine.sh', { FUELPRO_APP: dir, FUELPRO_USER: os.userInfo().username });
    assert.equal(none.status, 0); assert.match(none.stdout, /does not use the PDF engine/);
    const gone = sh('engine.sh', { FUELPRO_APP: path.join(dir, 'nope'), FUELPRO_USER: os.userInfo().username });
    assert.equal(gone.status, 1); assert.match(gone.stdout, /no .*nope/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('engine.sh: where the engine is installed it draws a real PDF as proof, and says when the owner switched it off', { skip: skipBash || (require('../src/pdfdoc').available() ? false : 'optional PDF engine (@napi-rs/canvas) is not installed') }, () => {
  const me = os.userInfo().username, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-eng-')), envf = path.join(dir, 'fuelpro.env');
  try {
    /* check only: this runs inside /opt/fuelpro during «fuelpro-update», where an install would swap the live server's node_modules (0.60.1) */
    const base = { FUELPRO_APP: ROOT, FUELPRO_USER: me, FUELPRO_ENV: envf, FUELPRO_ENGINE_CHECK: '1' };
    const ok = sh('engine.sh', base);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr); assert.match(ok.stdout, /PDF engine \d+\.\d+\.\d+: working/);
    assert.doesNotMatch(ok.stdout, /PDF_ENGINE=off/);
    fs.writeFileSync(envf, 'PORT=3000\nPDF_ENGINE=off\n');
    const off = sh('engine.sh', { ...base, PDF_ENGINE: 'off' });
    assert.equal(off.status, 0, 'the check measures the engine itself, not the switch');
    assert.match(off.stdout, /PDF_ENGINE=off is set in .*the server does not use it/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

/* ---------------- 0.62.0 (KI-42): Caddy's body limit against the server's own ---------------- */
/* The Caddyfile used to say «max_size 2MB» for every request while four routes accept 16–30 MB (a PDF the browser made, or the description
   of a year's statement): Caddy answered 413 before FuelPro saw the request. Measured with a real Caddy 2.11.2 and 2.8.4 in front of an echo
   server (0.62.0 notes): before, 3 MB to tg/document → 413; after, 3 MB and 31 MB pass, 33 MB and every other route above 2 MB still get 413.
   These tests keep the Caddyfile and the server in step, so the next route with a big body cannot be refused in front of the server again. */
function bodyRoutes() {
  const out = [];
  for (const f of ['server.js', 'telegram.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
    for (const m of src.matchAll(/route\('(?:POST|PUT|PATCH)', '([^']+)'.*?maxBody: ([\d_]+)/g)) out.push({ path: m[1].replace(/:[a-z]+/g, '1'), limit: Number(m[2].replace(/_/g, '')) });
  }
  return out;
}
function caddyLimits() {
  const caddy = fs.readFileSync(path.join(DEPLOY, 'Caddyfile'), 'utf8');
  const big = /@bigdoc path_regexp (\S+)/.exec(caddy), small = /@smalldoc not path_regexp (\S+)/.exec(caddy);
  assert.ok(big && small, 'the Caddyfile names both matchers (@bigdoc, @smalldoc)');
  const mb = (name) => { const m = new RegExp(`request_body @${name} \\{\\s*max_size (\\d+)MB`).exec(caddy); assert.ok(m, `request_body @${name} { max_size …MB }`); return Number(m[1]) * 1_000_000; };
  return { bigRe: big[1], smallRe: small[1], re: new RegExp(big[1]), big: mb('bigdoc'), small: mb('smalldoc') };
}

test('Caddy gives the big limit to exactly the routes whose server limit is above the general one — and covers the largest', () => {
  const c = caddyLimits(), routes = bodyRoutes();
  const heavy = routes.filter(r => r.limit > c.small);
  assert.ok(heavy.length >= 4, 'wa/document, wa/render, tg/document, tg/render were found in the source: ' + JSON.stringify(routes));
  for (const r of heavy) assert.match(r.path, c.re, `${r.path} (server accepts ${r.limit} bytes) must be let through by Caddy`);
  for (const r of routes.filter(r => r.limit <= c.small)) assert.doesNotMatch(r.path, c.re, `${r.path} needs no more than the general limit`);
  assert.ok(c.big >= Math.max(...routes.map(r => r.limit)), `the big limit (${c.big}) is at least the largest server limit`);
});

test('Caddy: the big limit does not leak to other routes, and the two matchers are one rule (a request gets exactly one limit)', () => {
  const c = caddyLimits();
  assert.equal(c.bigRe, c.smallRe, '@bigdoc and the negation in @smalldoc are the same expression');
  for (const p of ['/api/stations/1/expenses', '/api/stations/1/sales', '/api/stations/1/wa/settings', '/api/stations/1/tg/settings', '/api/stations/1/tg/document/x',
    '/api/stations/x/tg/document', '/api/stations/1/tg/document?x=1', '/x/api/stations/1/tg/document', '/api/auth/login']) assert.doesNotMatch(p, c.re, p);
  for (const p of ['/api/stations/1/wa/document', '/api/stations/12/wa/render', '/api/stations/7/tg/document', '/api/stations/7/tg/render']) assert.match(p, c.re, p);
  assert.equal(c.small, 2_000_000, 'the general limit stays 2 MB');
});

test('fuelpro-update says so when the live Caddyfile still holds the single 2 MB limit, and never stops because of it', () => {
  const upd = fs.readFileSync(path.join(DEPLOY, 'update.sh'), 'utf8');
  assert.match(upd, /grep -q '@bigdoc' \/etc\/caddy\/Caddyfile/, 'the marker is the matcher the Caddyfile template names');
  assert.match(upd, /\|\| CUR=""/, 'a missing env file cannot stop the update under set -e / pipefail (measured: it did)');
  assert.match(upd, /sudo fuelpro-domain \$\{CUR:-<your-domain>\}/);
});
