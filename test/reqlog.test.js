'use strict';
/* 0.62.0 (KI-40): a request id on every answer, one JSON line per request that matters, and a request the server cannot parse is a 400.
   Measured before: «GET //[» (no login needed) threw inside the async request handler, nobody caught it and Node ended the WHOLE process;
   a «%» that does not decode and an «Origin: null» header answered 500 instead of 400/403; a 409 from a database rule left no trace. */
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { createApp } = require('../src/server');
const S = require('../src/services');
const { makeRequestLog, requestId, nowMs } = require('../src/reqlog');

let base, port, server;
const lines = [];
test.before(async () => {
  const app = createApp({ dbPath: ':memory:', mailer: { send: async () => {} }, log: (l) => lines.push(JSON.parse(l)) }); server = app.server;
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); port = server.address().port; base = `http://127.0.0.1:${port}`;
});
test.after(() => new Promise((r) => server.close(r)));

/* a raw TCP request: fetch() would refuse or tidy exactly the malformed things under test */
const raw = (text) => new Promise((resolve) => {
  const s = net.connect(port, '127.0.0.1', () => s.write(text)); let buf = '';
  s.on('data', (d) => { buf += d; }); s.on('close', () => resolve(buf)); s.on('error', () => resolve(buf));
  setTimeout(() => s.destroy(), 2000);
});
const statusOf = (r) => Number((/^HTTP\/1\.1 (\d{3})/.exec(r) || [])[1] || 0);
const bodyOf = (r) => {   // the JSON body of a raw answer (de-chunked when the server streamed it)
  const [head, ...rest] = r.split('\r\n\r\n'); let b = rest.join('\r\n\r\n');
  if (/^transfer-encoding:\s*chunked/im.test(head)) { let out = '', i = 0; for (;;) { const nl = b.indexOf('\r\n', i); if (nl < 0) break; const n = parseInt(b.slice(i, nl), 16); if (!n) break; out += b.slice(nl + 2, nl + 2 + n); i = nl + 2 + n + 2; } b = out; }
  try { return JSON.parse(b); } catch { return undefined; }
};

function client() {
  let cookie = '';
  const call = async (method, p, body, headers = {}) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await res.text(); let j; try { j = t ? JSON.parse(t) : undefined; } catch { j = t; }
    return { status: res.status, body: j, id: res.headers.get('x-request-id') };
  };
  return { get: (p, h) => call('GET', p, undefined, h), post: (p, b) => call('POST', p, b ?? {}) };
}
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
const HEX16 = /^[0-9a-f]{16}$/;

test('a malformed request target is a 400 and the server keeps serving (it used to end the whole process)', async () => {
  for (const target of ['//[', 'http://[::1/api/me']) {
    const r = await raw(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    assert.equal(statusOf(r), 400, target); assert.equal(bodyOf(r).error.code, 'BAD_REQUEST');
  }
  assert.equal((await fetch(base + '/healthz')).status, 200, 'the same process still answers');
});

test('a «%» that does not decode in a route path is a 400, and «Origin: null» is a 403 (both were 500, before sign-in)', async () => {
  const bad = await raw('POST /api/stations/%ZZ/payments HTTP/1.1\r\nHost: x\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{}');
  assert.equal(statusOf(bad), 400); assert.equal(bodyOf(bad).error.code, 'BAD_REQUEST');
  const cross = await raw('POST /api/auth/login HTTP/1.1\r\nHost: x\r\nOrigin: null\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{}');
  assert.equal(statusOf(cross), 403); assert.equal(bodyOf(cross).error.code, 'CSRF');
  /* a real same-origin Origin still passes the check (it reaches the login handler and is refused for its body, not for CSRF) */
  const same = await raw(`POST /api/auth/login HTTP/1.1\r\nHost: x\r\nOrigin: http://x\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{}`);
  assert.notEqual(bodyOf(same).error.code, 'CSRF');
});

test('every answer carries X-Request-Id: a caller\'s own sane one is kept, anything else is replaced, ids are not reused', async () => {
  const seen = new Set();
  for (const [p, want] of [['/healthz', 200], ['/api/me', 401], ['/api/nope', 404], ['/', 200], ['/nope.js', 404]]) {
    const res = await fetch(base + p); assert.equal(res.status, want, p);
    const id = res.headers.get('x-request-id'); assert.match(id, HEX16, p); seen.add(id);
  }
  assert.equal(seen.size, 5, 'a fresh id each time');
  const mine = await fetch(base + '/healthz', { headers: { 'X-Request-Id': 'trace-abc_123.xyz' } });
  assert.equal(mine.headers.get('x-request-id'), 'trace-abc_123.xyz');
  for (const insane of ['x', '<script>alert(1)</script>', 'a'.repeat(65), 'has space in it']) {
    const r = await fetch(base + '/healthz', { headers: { 'X-Request-Id': insane } });
    assert.match(r.headers.get('x-request-id'), HEX16, JSON.stringify(insane));
  }
  assert.match(requestId({}), HEX16); assert.equal(requestId({ 'x-request-id': 'ok-id-12345' }), 'ok-id-12345');
});

test('one JSON line per request that matters: a write carries route PATTERN, status, ms, user, organisation, station and the same id as the answer', async () => {
  const c = client(), n0 = lines.length;
  const reg = ok(await c.post('/api/auth/register', { org_name: 'DEMO Log', name: 'Owner', email: `l${Date.now()}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const p = `/api/stations/${reg.station_id}`;
  const cust = ok(await c.post(`${p}/customers`, { name: 'DEMO Fleet', opening_balance: 900_000 }), 201).id;
  const key = 'log-key-' + Date.now();
  const first = await c.post(`${p}/payments`, { customer_id: cust, amount: 1_000, method: 'bank', client_id: key });
  const again = await c.post(`${p}/payments`, { customer_id: cust, amount: 1_000, method: 'bank', client_id: key });
  const over = await c.post(`${p}/payments`, { customer_id: cust, amount: 99_000_000, method: 'bank' });
  assert.equal(first.status, 201); assert.equal(again.status, 200); assert.equal(over.status, 409);
  const mine = lines.slice(n0), by = (id) => mine.find((l) => l.id === id);

  const l1 = by(first.id);
  assert.deepEqual({ event: l1.event, method: l1.method, route: l1.route, status: l1.status, level: l1.level, sid: l1.sid }, { event: 'http.request', method: 'POST', route: '/api/stations/:sid/payments', status: 201, level: 'info', sid: reg.station_id });
  assert.ok(Number.isInteger(l1.user) && Number.isInteger(l1.org) && typeof l1.ms === 'number' && l1.ms >= 0 && !Number.isNaN(Date.parse(l1.t)));
  assert.equal(l1.replay, undefined); assert.equal(l1.code, undefined);
  assert.equal(by(again.id).replay, true, 'an idempotent repeat is marked');
  assert.equal(by(over.id).code, 'OVERPAYMENT'); assert.equal(by(over.id).level, 'info', 'a refused business rule is not a warning');
  /* nothing but the documented fields, and nothing a person typed: no amount, name, e-mail, password or key */
  const allowed = new Set(['t', 'level', 'event', 'id', 'method', 'route', 'status', 'ms', 'user', 'org', 'sid', 'code', 'reason', 'replay', 'slow', 'aborted', 'ip', 'path']);
  for (const l of mine) for (const k of Object.keys(l)) assert.ok(allowed.has(k), `unexpected field ${k}`);
  const text = JSON.stringify(mine);
  for (const secret of ['correct horse battery', 'DEMO Fleet', '99000000', key, '@ex.com']) assert.ok(!text.includes(secret), `the log must not hold «${secret}»`);
});

test('what is not logged in the default mode: a fast successful read, app files; what is: failures and who is knocking', async () => {
  const c = client(), n0 = lines.length;
  ok(await c.post('/api/auth/register', { org_name: 'DEMO Quiet', name: 'Owner', email: `q${Date.now()}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const n1 = lines.length;
  ok(await c.get('/api/me')); await fetch(base + '/'); await fetch(base + '/nope.js'); await fetch(base + '/healthz');
  assert.equal(lines.length, n1, 'a fast successful read and static files leave no line');
  const anon = await client().get('/api/me?token=hunter2');
  const missing = await client().get('/api/nope?token=hunter2');
  const mine = lines.slice(n1);
  const l401 = mine.find((l) => l.id === anon.id), l404 = mine.find((l) => l.id === missing.id);
  assert.equal(l401.status, 401); assert.equal(l401.level, 'warn'); assert.ok(l401.ip, 'the address is kept for 401/403/429 only'); assert.equal(l401.user, undefined);
  assert.equal(l404.status, 404); assert.equal(l404.route, null); assert.equal(l404.path, '/api/nope');
  assert.ok(!JSON.stringify(mine).includes('hunter2'), 'the query string is never logged');
  assert.ok(lines.slice(n0, n1).every((l) => l.ip === undefined), 'a successful write carries no address');
});

test('a 500 answers «Internal error» with its request id (the same one in the header and in the log line) and says nothing of the cause', async (t) => {
  const printed = []; t.mock.method(console, 'error', (...a) => { printed.push(a.map(String).join(' ')); });
  t.mock.method(S, 'listFuels', () => { throw new Error('boom: secret detail'); });
  const c = client(); const reg = ok(await c.post('/api/auth/register', { org_name: 'DEMO 500', name: 'Owner', email: `e${Date.now()}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const r = await c.get(`/api/stations/${reg.station_id}/fuels`);
  assert.equal(r.status, 500); assert.equal(r.body.error.code, 'INTERNAL'); assert.equal(r.body.error.message, 'Internal error');
  assert.equal(r.body.error.request_id, r.id); assert.match(r.id, HEX16); assert.ok(!JSON.stringify(r.body).includes('boom'));
  const line = lines.find((l) => l.id === r.id);
  assert.equal(line.level, 'error'); assert.equal(line.status, 500); assert.equal(line.code, 'INTERNAL'); assert.match(line.reason, /boom/);
  assert.ok(printed.some((s) => s.includes(r.id)), 'the stack printed for the operator names the same id');
});

test('a database rule that refuses a change answers 409 CONSTRAINT and the log line says WHICH rule (not the answer)', async (t) => {
  t.mock.method(S, 'listFuels', () => { throw new Error('UNIQUE constraint failed: fuels.station_id, fuels.name'); });
  const c = client(); const reg = ok(await c.post('/api/auth/register', { org_name: 'DEMO 409', name: 'Owner', email: `k${Date.now()}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const r = await c.get(`/api/stations/${reg.station_id}/fuels`);
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'CONSTRAINT'); assert.equal(r.body.error.request_id, r.id);
  assert.ok(!JSON.stringify(r.body).includes('fuels.name'), 'the answer does not name the rule');
  const line = lines.find((l) => l.id === r.id);
  assert.equal(line.code, 'CONSTRAINT'); assert.match(line.reason, /UNIQUE constraint failed: fuels\.station_id, fuels\.name/); assert.equal(line.level, 'info');
});

/* ---- the logger on its own ---- */
test('makeRequestLog: modes, slow and aborted answers, app files, and a broken sink', () => {
  assert.equal(makeRequestLog(null), null); assert.equal(makeRequestLog(() => {}, { mode: 'off' }), null);
  const out = []; const log = makeRequestLog((l) => out.push(JSON.parse(l)), { slowMs: 1000 });
  const rec = (o = {}) => ({ id: 'abcdef0123456789', t0: nowMs(), method: 'GET', route: '/api/x', ...o });
  const res = (status = 200, finished = true) => ({ statusCode: status, writableFinished: finished });
  log(rec(), res(200)); assert.equal(out.length, 0, 'a fast successful GET');
  log(rec({ method: 'POST' }), res(201)); assert.equal(out.length, 1, 'any write');
  log(rec(), res(404)); assert.equal(out.length, 2, 'any failure');
  log(rec({ t0: nowMs() - 2500 }), res(200)); assert.equal(out.length, 3); assert.equal(out[2].slow, true); assert.equal(out[2].level, 'warn'); assert.ok(out[2].ms >= 2500);
  log(rec(), res(200, false)); assert.equal(out.length, 4); assert.equal(out[3].aborted, true);
  log(rec({ static: true, route: null }), res(404)); assert.equal(out.length, 4, 'a missing app file is Caddy\'s line');
  log(rec({ static: true, route: null }), res(500)); assert.equal(out.length, 5); assert.equal(out[4].level, 'error');
  const all = []; const logAll = makeRequestLog((l) => all.push(l), { mode: 'all' });
  logAll(rec(), res(200)); logAll(rec({ static: true }), res(200)); assert.equal(all.length, 2, 'REQUEST_LOG=all logs everything');
  for (const l of out) assert.ok(!/\n/.test(JSON.stringify(l)));
  const broken = makeRequestLog(() => { throw new Error('disk full'); }); assert.doesNotThrow(() => broken(rec({ method: 'POST' }), res(201)));
  /* a hostile path cannot forge a second line: it is JSON-escaped, one line, cut to 80 characters */
  const forged = []; makeRequestLog((l) => forged.push(l))(rec({ route: null, path: '/api/x\n{"level":"info","event":"forged"}' + 'a'.repeat(200) }), res(404));
  assert.equal(forged.length, 1); assert.ok(!forged[0].includes('\n')); assert.ok(JSON.parse(forged[0]).path.length <= 80);
});
