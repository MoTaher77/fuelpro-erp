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
