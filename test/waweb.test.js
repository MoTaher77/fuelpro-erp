'use strict';
/* 0.59.0 (ADR-55): WhatsApp without Meta's payment wall — 360dialog (prepaid Meta partner: same messages, its own address and key,
   an unsigned webhook trusted by the token in its address) and a phone linked by QR (unofficial; the library is replaced by a fake
   here: nothing leaves the machine). Also: a message Meta accepted and later failed to deliver goes again by QR / Telegram. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const WA = require('../src/wa');
const WEB = require('../src/waweb');

/* a stand-in for @whiskeysockets/baileys: one socket per start, events fired by the test */
const sent = [], presence = []; let sock = null, sendFails = null, lastCfg = null;
process.env.WA_WEB_HOURS = '0-24';   // the tests run at any hour; the quiet-hours test sets its own window
const fakeLib = {
  DisconnectReason: { loggedOut: 401 },
  fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 1] }),
  useMultiFileAuthState: async (dir) => ({ state: {}, saveCreds: () => fs.writeFileSync(path.join(dir, 'creds.json'), '{}') }),
  default: (cfg) => {
    lastCfg = cfg;
    const on = {};
    sock = { ev: { on: (e, f) => { on[e] = f; } }, emit: (e, v) => on[e] && on[e](v), user: null,
      onWhatsApp: async (n) => [{ exists: !String(n).endsWith('000'), jid: n + '@s.whatsapp.net' }],
      sendMessage: async (jid, c) => { if (sendFails) throw new Error(sendFails); sent.push({ jid, c }); return { key: { id: 'WEB' + sent.length, remoteJid: jid, fromMe: true }, message: c.text ? { conversation: c.text } : { documentMessage: { fileName: c.fileName } } }; },
      sendPresenceUpdate: async (p, jid) => { presence.push([p, jid]); },
      logout: async () => {}, end: () => {} };
    return sock;
  }
};
const link = async () => { sock.emit('connection.update', { qr: '2@QRDATA,abc,def,1' }); sock.emit('creds.update'); sock.user = { id: '967733000111:5@s.whatsapp.net' }; sock.emit('connection.update', { connection: 'open' }); };

const calls = []; let reply = null;
const fakeFetch = async (url, opt) => {
  const media = /\/media$/.test(url);
  calls.push({ url, headers: opt.headers, body: media ? null : JSON.parse(opt.body) });
  const r = (reply && reply(url)) || (media ? { status: 200, body: { id: 'm1' } } : { status: 200, body: { messages: [{ id: 'wamid.' + calls.length }] } });
  return { ok: r.status < 300, status: r.status, statusText: 'x', json: async () => r.body };
};

let base, server, db, n = 0, dir;
test.before(async () => {
  process.env.APP_SECRET = 'test-secret-for-sealing';
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-waweb-'));
  WEB._setLib(fakeLib, { gapMs: [0, 0] });
  const app = createApp({ dbPath: path.join(dir, 'fp.db'), mailer: { send: async () => {} }, waSender: false, waFetch: fakeFetch }); server = app.server; db = app.db;
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { delete process.env.APP_SECRET; WEB.stopAll(db); await new Promise(r => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); });
function client() {
  let cookie = '';
  const call = async (method, p, body, headers = {}) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await res.text(); let j; try { j = t ? JSON.parse(t) : undefined; } catch { j = t; }
    return { status: res.status, body: j };
  };
  return { get: (p) => call('GET', p), post: (p, b, hd) => call('POST', p, b ?? {}, hd), put: (p, b) => call('PUT', p, b) };
}
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
async function org() {
  const c = client();
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO Q', name: 'Owner', email: `q${Date.now()}-${++n}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const p = `/api/stations/${r.station_id}`;
  const fuel = ok(await c.post(`${p}/fuels`, { name: 'Diesel', price_e4: 5_000_000, cost_e4: 4_000_000 }), 201).id;
  const tank = ok(await c.post(`${p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 10_000_000 }), 201).id;
  const pump = ok(await c.post(`${p}/pumps`, { name: 'P1', tank_id: tank, meter_ml: 1_000_000 }), 201).id;
  const cust = ok(await c.post(`${p}/customers`, { name: 'Client Q', phone: '771234567' }), 201).id;
  const orgId = db.prepare('SELECT org_id FROM stations WHERE id=?').get(r.station_id).org_id;
  return { c, p, sid: r.station_id, pump, cust, orgId };
}
const credit = (s, cust) => s.c.post(`${s.p}/sales`, { client_id: 'q-' + (++n) + '-' + Date.now(), pump_id: s.pump, quantity_ml: 20_000, pay_type: 'credit', customer_id: cust || s.cust });
const lastBox = (s) => db.prepare('SELECT * FROM wa_outbox WHERE station_id=? ORDER BY id DESC').get(s.sid);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2000, 32)]).toString('base64');

test('QR: link by scanning (the QR is shown, then the phone), the session kept on disk; only the owner links; unlink forgets it', async () => {
  const s = await org();
  assert.equal(ok(await s.c.get('/api/wa/web')).status, 'off');
  let r = ok(await s.c.post('/api/wa/web/start'));
  assert.equal(r.status, 'starting');
  sock.emit('connection.update', { qr: '2@QRDATA,abc,def,1' });
  r = ok(await s.c.get('/api/wa/web')); assert.deepEqual([r.status, r.qr], ['qr', '2@QRDATA,abc,def,1']);
  await link();
  r = ok(await s.c.get('/api/wa/web')); assert.deepEqual([r.status, r.me, r.qr], ['open', '967733000111', null]);
  const keys = path.join(dir, 'waweb', String(s.orgId));
  assert.ok(fs.existsSync(path.join(keys, 'creds.json')), 'the link keys live beside the database');
  assert.equal((fs.statSync(keys).mode & 0o777).toString(8), '700');
  /* a manager cannot link or unlink */
  const email = `m${Date.now()}-${++n}@ex.com`;
  ok(await s.c.post('/api/users', { name: 'm', email, password: 'staff password 12', role: 'manager', station_ids: [s.sid] }), 201);
  const m = client(); ok(await m.post('/api/auth/login', { email, password: 'staff password 12' }));
  assert.equal((await m.post('/api/wa/web/start')).status, 403); assert.equal((await m.post('/api/wa/web/logout')).status, 403);
  /* a test message from the linked phone */
  sent.length = 0;
  const t = ok(await s.c.post('/api/wa/web/test', { to: '771234567' }));
  assert.equal(t.ok, true); assert.deepEqual(sent[0], { jid: '967771234567@s.whatsapp.net', c: { text: 'FuelPro ✓ (QR)' } });
  assert.equal(ok(await s.c.post('/api/wa/web/test', { to: '771234000' })).error, 'NOT_ON_WHATSAPP', 'a number not on WhatsApp gets nothing');
  /* unlinked from the phone itself: the keys are useless and removed */
  sock.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } });
  assert.equal(ok(await s.c.get('/api/wa/web')).status, 'logged_out'); assert.equal(fs.existsSync(keys), false);
  /* link again, then «فصل» from the screen */
  ok(await s.c.post('/api/wa/web/start')); await link();
  assert.equal(ok(await s.c.post('/api/wa/web/logout')).status, 'off'); assert.equal(fs.existsSync(keys), false);
  assert.ok(db.prepare("SELECT 1 FROM audit WHERE action='wa.web.logout'").get());
});

test('QR route: the outbox text goes from the linked phone (no template, no Meta); the daily cap and «not on WhatsApp» stop it', async () => {
  const s = await org();
  ok(await s.c.post('/api/wa/web/start')); await link();
  ok(await s.c.put('/api/wa/settings', { enabled: true, route: 'web', web_daily: 2, kinds: { sale: true } }));
  assert.equal(ok(await s.c.get('/api/wa/settings')).ready, true, 'ready with no Meta token at all');
  sent.length = 0; calls.length = 0;
  ok(await credit(s), 201); await WA.tick(db, fakeFetch);
  let o = lastBox(s);
  assert.deepEqual([o.status, o.channel, o.via], ['sent', 'wa', 'web']); assert.equal(calls.length, 0, 'Meta was not called');
  assert.equal(sent.length, 1); assert.match(sent[0].c.text, /Client Q/); assert.equal(sent[0].jid, '967771234567@s.whatsapp.net');
  assert.match(sent[0].c.text, /لإيقاف هذه الرسائل أرسل: توقف$/, 'every message to a customer says how to stop them');
  assert.deepEqual(presence.slice(-2).map(x => x[0]), ['composing', 'paused'], '«typing…» before it, like a person');
  const row = ok(await s.c.get(`${s.p}/wa/outbox`))[0]; assert.equal(row.via, 'web');
  /* «not on WhatsApp»: final, not retried */
  const nobody = ok(await s.c.post(`${s.p}/customers`, { name: 'No WA', phone: '771234000' }), 201).id;
  ok(await credit(s, nobody), 201); await WA.tick(db, fakeFetch);
  o = lastBox(s); assert.deepEqual([o.status, o.last_error], ['failed', 'NOT_ON_WHATSAPP']);
  /* the cap: 2 a day (one sent above, one more allowed) */
  ok(await credit(s), 201); await WA.tick(db, fakeFetch); assert.equal(lastBox(s).status, 'sent');
  ok(await credit(s), 201); await WA.tick(db, fakeFetch);
  o = lastBox(s); assert.deepEqual([o.status, o.last_error], ['failed', 'WEB_DAILY_CAP']);
  /* a PDF by the linked phone: the cap stops it too, until it is raised */
  sent.length = 0;
  assert.equal((await s.c.post(`${s.p}/wa/document`, { party_type: 'customer', party_id: s.cust, file_name: 'كشف', caption: 'كشف حسابكم', data: PDF })).body.error.code, 'WEB_DAILY_CAP');
  ok(await s.c.put('/api/wa/settings', { web_daily: 50 }));
  const d = ok(await s.c.post(`${s.p}/wa/document`, { party_type: 'customer', party_id: s.cust, file_name: 'كشف', caption: 'كشف حسابكم', data: PDF }), 201);
  assert.equal(d.how, 'web');
  const doc = sent.at(-1).c; assert.equal(doc.mimetype, 'application/pdf'); assert.equal(doc.fileName, 'كشف.pdf'); assert.equal(doc.caption, 'كشف حسابكم'); assert.ok(Buffer.isBuffer(doc.document));
  assert.equal(db.prepare("SELECT via FROM msg_attempts WHERE kind='pdf' ORDER BY id DESC").get().via, 'web');
  WEB.stopAll(db);
});

test('Meta accepted, then reported «not delivered» (131042): the message goes again by the linked phone, keeping Meta\'s reason', async () => {
  const s = await org();
  ok(await s.c.post('/api/wa/web/start')); await link();
  const SECRET = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  ok(await s.c.put('/api/wa/settings', { enabled: true, route: 'cloud_web', phone_id: '123123123', token: 'EAAG-x', app_secret: SECRET, kinds: { sale: true } }));
  sent.length = 0;
  ok(await credit(s), 201); await WA.tick(db, fakeFetch);
  let o = lastBox(s); assert.deepEqual([o.status, o.via], ['sent', 'cloud']); assert.equal(sent.length, 0, 'the official API first');
  const raw = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '123123123' }, statuses: [{ id: o.wa_id, status: 'failed', timestamp: '1796515800', errors: [{ code: 131042, title: 'Business eligibility payment issue' }] }] } }] }] });
  ok(await client().post('/api/wa/webhook', raw, { 'X-Hub-Signature-256': 'sha256=' + crypto.createHmac('sha256', SECRET).update(raw).digest('hex') }));
  o = lastBox(s); assert.deepEqual([o.status, o.no_cloud], ['queued', 1]); assert.match(o.last_error, /^cloud: 131042/);
  const before = calls.length;
  await WA.tick(db, fakeFetch);
  o = lastBox(s);
  assert.deepEqual([o.status, o.via, o.channel], ['sent', 'web', 'wa']); assert.equal(calls.length, before, 'Meta is not tried again for it');
  assert.match(o.last_error, /131042/, 'the reason stays as the note'); assert.equal(sent.length, 1);
  /* without another way (no QR, no Telegram), the failure just stays shown */
  WEB.stopAll(db); await WEB.logout(db, s.orgId);
  ok(await credit(s), 201); await WA.tick(db, fakeFetch);
  const o2 = lastBox(s);
  const raw2 = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '123123123' }, statuses: [{ id: o2.wa_id, status: 'failed', timestamp: '1796515800', errors: [{ code: 131042, title: 'x' }] }] } }] }] });
  ok(await client().post('/api/wa/webhook', raw2, { 'X-Hub-Signature-256': 'sha256=' + crypto.createHmac('sha256', SECRET).update(raw2).digest('hex') }));
  assert.deepEqual([lastBox(s).status, lastBox(s).dlv], ['sent', 'failed']);
});

test('360dialog: the same messages to its address with its key; its webhook is trusted by the token in the address; registering it', async () => {
  const s = await org(), meta = await org();
  ok(await s.c.put('/api/wa/settings', { enabled: true, provider: '360dialog', token: 'D360-KEY-123', kinds: { sale: true } }));
  const w = ok(await s.c.get('/api/wa/settings')); assert.equal(w.provider, '360dialog'); assert.equal(w.ready, true, 'no Phone Number ID needed');
  calls.length = 0;
  ok(await credit(s), 201); await WA.tick(db, fakeFetch);
  assert.equal(calls[0].url, 'https://waba-v2.360dialog.io/messages'); assert.equal(calls[0].headers['D360-API-KEY'], 'D360-KEY-123');
  assert.equal(calls[0].headers.Authorization, undefined); assert.equal(calls[0].body.template.name, 'fp_credit_sale');
  const o = lastBox(s); assert.equal(o.status, 'sent');
  /* its webhook: unsigned, trusted by ?k=<verify token> for that organisation only */
  const st = (id) => JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: 'whatever' }, statuses: [{ id, status: 'delivered', timestamp: '1796515800' }] } }] }] });
  assert.equal((await client().post('/api/wa/webhook?k=wrong', st(o.wa_id))).status, 401);
  ok(await client().post('/api/wa/webhook?k=' + w.hook.verify_token, st(o.wa_id)));
  assert.equal(lastBox(s).dlv, 'delivered');
  const mt = ok(await meta.c.get('/api/wa/settings')).hook.verify_token;
  assert.equal((await client().post('/api/wa/webhook?k=' + mt, st(o.wa_id))).status, 401, 'an organisation on Meta direct needs Meta\'s signature');
  /* «تسجيل الـ Webhook لدى 360dialog» */
  calls.length = 0;
  ok(await s.c.post('/api/wa/hook/register', { origin: 'https://fuelpro-ye.com' }));
  assert.equal(calls[0].url, 'https://waba-v2.360dialog.io/v1/configs/webhook');
  assert.equal(calls[0].body.url, 'https://fuelpro-ye.com/api/wa/webhook?k=' + w.hook.verify_token);
  assert.equal((await s.c.post('/api/wa/hook/register', { origin: 'http://insecure.example' })).status, 400);
  assert.equal((await meta.c.post('/api/wa/hook/register', { origin: 'https://x.example' })).status, 409, 'only for 360dialog');
});

test('without the library (or WA_WEB=off): QR says so and everything else works as before', async () => {
  const s = await org();
  WEB._setLib(null);
  try {
    const r = ok(await s.c.get('/api/wa/web')); assert.deepEqual([r.available, r.reason], [false, 'missing']);
    assert.equal((await s.c.post('/api/wa/web/start')).body.error.code, 'WEB_OFF');
    ok(await s.c.put('/api/wa/settings', { enabled: true, route: 'web' }));
    assert.equal(ok(await s.c.get('/api/wa/settings')).ready, false, 'a QR-only route with no QR library is not ready');
  } finally { WEB._setLib(fakeLib, { gapMs: [0, 0] }); }
  process.env.WA_WEB = 'off';
  try { assert.equal(ok(await s.c.get('/api/wa/web')).reason, 'off'); } finally { delete process.env.WA_WEB; }
});

test('0.60: WhatsApp\'s own receipts (delivered, read) reach the outbox like the official webhook\'s; a late «sent» does not move it back', async () => {
  const s = await org();
  ok(await s.c.post('/api/wa/web/start')); await link();
  ok(await s.c.put('/api/wa/settings', { enabled: true, route: 'web', kinds: { sale: true } }));
  ok(await credit(s), 201); await WA.tick(db, fakeFetch);
  const o = lastBox(s); assert.ok(o.wa_id, 'the QR message id is kept');
  sock.emit('messages.update', [{ key: { id: o.wa_id, fromMe: true, remoteJid: '967771234567@s.whatsapp.net' }, update: { status: 3 } }]);
  assert.equal(lastBox(s).dlv, 'delivered');
  sock.emit('messages.update', [{ key: { id: o.wa_id, fromMe: true }, update: { status: 4 } }, { key: { id: o.wa_id, fromMe: true }, update: { status: 2 } }]);
  assert.equal(lastBox(s).dlv, 'read');
  sock.emit('messages.update', [{ key: { id: o.wa_id, fromMe: false }, update: { status: 0 } }]);
  assert.equal(lastBox(s).dlv, 'read', 'only our own messages');
  assert.equal(ok(await s.c.get(`${s.p}/wa/outbox`))[0].dlv, 'read');
  WEB.stopAll(db);
});

test('0.60: a customer who answers «توقف» gets no more automatic messages (and is told); «تشغيل» turns them back on; nothing he wrote is kept', async () => {
  const s = await org();
  ok(await s.c.post('/api/wa/web/start')); await link();
  ok(await s.c.put('/api/wa/settings', { enabled: true, route: 'web', kinds: { sale: true } }));
  sent.length = 0;
  sock.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '967771234567@s.whatsapp.net', fromMe: false }, message: { conversation: 'توقف' } }] });
  await new Promise(r => setTimeout(r, 50));
  assert.equal(db.prepare('SELECT msg_off FROM customers WHERE id=?').get(s.cust).msg_off, 1);
  assert.match(sent.at(-1).c.text, /تم إيقاف الرسائل التلقائية/);
  assert.ok(db.prepare("SELECT 1 FROM audit WHERE action='wa.optout' AND entity_id=? AND detail LIKE '%reply%'").get(s.cust));
  ok(await credit(s), 201); await WA.tick(db, fakeFetch);
  assert.deepEqual([lastBox(s).status, lastBox(s).last_error], ['cancelled', 'OPTED_OUT']);
  sock.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '967771234567@s.whatsapp.net', fromMe: false }, message: { extendedTextMessage: { text: 'تشغيل' } } }] });
  await new Promise(r => setTimeout(r, 50));
  assert.equal(db.prepare('SELECT msg_off FROM customers WHERE id=?').get(s.cust).msg_off, 0);
  /* an ordinary message changes nothing, and only the time is kept */
  sock.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '967771234567@s.whatsapp.net', fromMe: false }, message: { conversation: 'كم رصيدي؟ private words' } }] });
  assert.equal(db.prepare('SELECT msg_off FROM customers WHERE id=?').get(s.cust).msg_off, 0);
  const inb = db.prepare('SELECT * FROM wa_inbound WHERE org_id=?').all(s.orgId); assert.equal(inb.length, 1); assert.ok(!JSON.stringify(inb).includes('private'));
  WEB.stopAll(db);
});

test('0.60: night hours wait for the morning without spending a try; the owner\'s own summary is not held', async () => {
  const s = await org();
  ok(await s.c.post('/api/wa/web/start')); await link();
  ok(await s.c.put('/api/wa/settings', { enabled: true, route: 'web', kinds: { sale: true } }));
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Aden', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  process.env.WA_WEB_HOURS = `${(h + 2) % 24 < 22 ? (h + 2) % 24 : 1}-${(h + 2) % 24 < 22 ? (h + 2) % 24 + 1 : 2}`;   // a one-hour window that is not now
  try {
    sent.length = 0;
    ok(await credit(s), 201); await WA.tick(db, fakeFetch);
    const o = lastBox(s);
    assert.deepEqual([o.status, o.tries, o.last_error], ['queued', 0, 'WEB_LATER']); assert.equal(sent.length, 0);
    assert.ok(o.next_at > new Date().toISOString().slice(0, 19).replace('T', ' '), 'due later: ' + o.next_at);
  } finally { process.env.WA_WEB_HOURS = '0-24'; }
  WEB.stopAll(db);
});

test('0.60: warm-up (20 the first day, +20 a day), WhatsApp refusing the number (403) and «too many» stop sending at once', async () => {
  const s = await org();
  ok(await s.c.post('/api/wa/web/start')); await link();
  assert.equal(WEB.capToday(db, s.orgId, 150), 20, 'the first day');
  const meta = path.join(dir, 'waweb', String(s.orgId), 'fuelpro.json');
  fs.writeFileSync(meta, JSON.stringify({ linked_at: new Date(Date.now() - 3 * 86400000 - 1000).toISOString() }));
  assert.equal(WEB.capToday(db, s.orgId, 150), 80, 'four days in'); assert.equal(WEB.capToday(db, s.orgId, 50), 50, 'never above the owner\'s cap');
  ok(await s.c.put('/api/wa/settings', { enabled: true, route: 'web', kinds: { sale: true } }));
  /* «too many»: this number rests 6 hours, the message waits for it (no try spent) */
  sendFails = 'rate-overlimit';
  try { ok(await credit(s), 201); await WA.tick(db, fakeFetch); } finally { sendFails = null; }
  let o = lastBox(s); assert.deepEqual([o.status, o.tries], ['queued', 0]);
  assert.ok(o.next_at > new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 19).replace('T', ' '), 'after the pause: ' + o.next_at);
  assert.ok(ok(await s.c.get('/api/wa/web')).paused_until);
  /* refused (403): stopped, never retried */
  sock.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 403 } } } });
  assert.equal(ok(await s.c.get('/api/wa/web')).status, 'banned');
  const t = ok(await s.c.post('/api/wa/web/test', { to: '771234567' })); assert.equal(t.error, 'WEB_BANNED');
  WEB.stopAll(db);
});

test('0.61.1: «في انتظار هذه الرسالة» — a phone asking for a message again gets it (getMessage), also after a restart; a retry counter is given', async () => {
  const s = await org();
  ok(await s.c.post('/api/wa/web/start')); await link();
  assert.equal(typeof lastCfg.getMessage, 'function', 'the library is told how to find a sent message');
  for (const f of ['get', 'set', 'del', 'flushAll']) assert.equal(typeof lastCfg.msgRetryCounterCache[f], 'function');
  lastCfg.msgRetryCounterCache.set('x', 2); assert.equal(lastCfg.msgRetryCounterCache.get('x'), 2);
  sent.length = 0;
  const t = ok(await s.c.post('/api/wa/web/test', { to: '771234567' })); assert.equal(t.ok, true);
  const id = 'WEB' + sent.length;
  assert.deepEqual(await lastCfg.getMessage({ id, remoteJid: '967771234567@s.whatsapp.net', fromMe: true }), { conversation: 'FuelPro ✓ (QR)' });
  assert.equal(await lastCfg.getMessage({ id: 'unknown' }), undefined);
  const f = path.join(dir, 'waweb', String(s.orgId), 'sent.json');
  assert.equal((fs.statSync(f).mode & 0o777).toString(8), '600', 'kept beside the keys, readable by the service only');
  /* the server restarts: a retry asked later is still answered from the file */
  WEB.stopAll(db); WEB._forgetMemory(db, s.orgId);
  ok(await s.c.post('/api/wa/web/start'));
  assert.deepEqual(await lastCfg.getMessage({ id }), { conversation: 'FuelPro ✓ (QR)' });
  /* unlinking forgets them with the keys */
  ok(await s.c.post('/api/wa/web/logout')); assert.equal(fs.existsSync(f), false);
  assert.equal(WEB.sentMessage(db, s.orgId, id), undefined);
});

/* ---------- 0.62.1 (KI-47): a timeout nobody needs any more is cancelled ----------
   within(p, ms) used to race p against a setTimeout it never cleared: every send left a live 120 s timer, so this file ran its tests in
   about a second and then kept `npm test` waiting for 121 s. process.getActiveResourcesInfo() lists what keeps the event loop alive (an
   unref'd timer does not count), so «no more timers than before» is exactly «Node can end now». */
const timers = () => process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;
const noneLeft = (before, why) => assert.ok(timers() <= before, `${why}: ${timers()} timers now, ${before} before`);

test('within(): the answer of p wins and its timer is cancelled — after a result, after an error and for a value that is no promise', async () => {
  const before = timers();
  assert.equal(await WEB._within(Promise.resolve('sent'), 120_000), 'sent');
  await assert.rejects(WEB._within(Promise.reject(new Error('socket closed')), 120_000), /socket closed/);
  assert.equal(await WEB._within('plain value', 120_000), 'plain value');
  noneLeft(before, 'a pending timer per call is what kept Node alive for two minutes');
});

test('within(): a call that never answers still ends with Error(«timeout»); its late failure is no unhandled rejection and no timer stays', async () => {
  const before = timers(), unhandled = [], on = (e) => unhandled.push(e);
  process.on('unhandledRejection', on);
  try {
    const hung = new Promise((_, no) => setTimeout(() => no(new Error('failed after the verdict')), 60));
    await assert.rejects(WEB._within(hung, 15), (e) => e instanceof Error && e.message === 'timeout');
    await new Promise((r) => setTimeout(r, 120));   // the late failure arrives after the verdict
    assert.deepEqual(unhandled, [], 'the race had already taken the late failure of p');
  } finally { process.off('unhandledRejection', on); }
  noneLeft(before, 'after the timeout');
});

test('a send through the linked phone leaves no timer behind (the «is it on WhatsApp?» check and the 120 s send each kept one)', async () => {
  const s = await org();
  ok(await s.c.post('/api/wa/web/start')); await link();
  const before = timers();
  const r = await WEB.sendText(db, s.orgId, 100, '771234567', 'FuelPro ✓');
  assert.equal(r.ok, true, JSON.stringify(r));
  noneLeft(before, 'Node can end as soon as the send is answered');
});
