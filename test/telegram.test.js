'use strict';
/* 0.56.0 Telegram, the second channel beside WhatsApp: the bot token (getMe, never returned), linking a party by /start <code>,
   refusing an unknown or used code, the channel order with fall-back to the other channel, PDF files, the owner's test.
   Telegram and Meta are replaced by a fake fetch: nothing leaves the machine. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');
const WA = require('../src/wa');
const TG = require('../src/telegram');

const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw';
const calls = [];                  // every call to Telegram / Meta
let updates = [];                  // what getUpdates answers next
let meta = () => ({ status: 200, body: { messages: [{ id: 'wamid.1' }] } });
let tgSend = () => ({ ok: true, result: { message_id: 7 } });
let getMe = () => ({ ok: true, result: { id: 999, is_bot: true, first_name: 'Station Bot', username: 'station_bot' } });
const fakeFetch = async (url, opt) => {
  const res = (status, body) => ({ ok: status < 300, status, statusText: 'x', json: async () => body });
  if (url.startsWith('https://graph.facebook.com/')) { calls.push({ ch: 'wa', body: JSON.parse(opt.body) }); const r = meta(); return res(r.status, r.body); }
  const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(url); assert.ok(m, 'only the Bot API: ' + url);
  const form = typeof FormData !== 'undefined' && opt.body instanceof FormData;
  const body = form ? { chat_id: opt.body.get('chat_id'), caption: opt.body.get('caption'), file: opt.body.get('document') } : JSON.parse(opt.body || '{}');
  calls.push({ ch: 'tg', token: m[1], method: m[2], body });
  if (m[1] !== TOKEN) return res(401, { ok: false, error_code: 401, description: 'Unauthorized' });
  if (m[2] === 'getMe') { const r = getMe(); return res(r.ok ? 200 : 401, r); }
  if (m[2] === 'getUpdates') { const u = updates; updates = []; return res(200, { ok: true, result: u }); }
  const r = tgSend(); return res(r.ok ? 200 : (r.error_code || 400), r);
};

let base, server, db, n = 0, upd = 100;
const seen = [];                   // every API answer, to prove the token never leaves the server
test.before(async () => {
  process.env.APP_SECRET = 'test-secret-for-sealing';
  const app = createApp({ dbPath: ':memory:', mailer: { send: async () => {} }, waSender: false, tgPoller: false, waFetch: fakeFetch }); server = app.server; db = app.db;
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { delete process.env.APP_SECRET; return new Promise(r => server.close(r)); });
function client() {
  let cookie = '';
  const call = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await res.text(); seen.push(t); let j; try { j = t ? JSON.parse(t) : undefined; } catch { j = t; }
    return { status: res.status, body: j };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}), put: (p, b) => call('PUT', p, b) };
}
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
async function org() {
  const c = client();
  const r = ok(await c.post('/api/auth/register', { org_name: 'محطة الاختبار', name: 'Owner', email: `t${Date.now()}-${++n}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const sid = r.station_id, p = `/api/stations/${sid}`;
  const fuel = ok(await c.post(`${p}/fuels`, { name: 'Diesel', price_e4: 5_000_000, cost_e4: 4_000_000 }), 201).id;
  const tank = ok(await c.post(`${p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 10_000_000 }), 201).id;
  const pump = ok(await c.post(`${p}/pumps`, { name: 'P1', tank_id: tank, meter_ml: 1_000_000 }), 201).id;
  return { c, p, sid, pump, org: r.org_id };
}
const credit = (s, cust) => s.c.post(`${s.p}/sales`, { client_id: 'tg-test-' + (++n) + '-' + Date.now(), pump_id: s.pump, quantity_ml: 20_000, pay_type: 'credit', customer_id: cust });
const start = (chat, text) => ({ update_id: ++upd, message: { message_id: upd, chat: { id: chat, type: 'private' }, from: { id: chat, first_name: 'Ali' }, text } });
/* one round of getUpdates with these messages; returns the bot's replies */
async function poll(...msgs) { updates = msgs; const from = calls.length; await TG.pollOnce(db, fakeFetch); return calls.slice(from).filter(c => c.method === 'sendMessage').map(c => c.body); }
async function withBot(s) { ok(await s.c.put('/api/tg/settings', { token: TOKEN })); }
async function linkParty(s, type, id, chat) {
  const l = ok(await s.c.post(`${s.p}/tg/link`, { party_type: type, party_id: id }));
  await poll(start(chat, '/start ' + l.url.split('start=')[1]));
  return l;
}

test('settings: getMe checks the token, which is sealed and never returned; only the owner/admin changes it', async () => {
  const s = await org();
  assert.equal(ok(await s.c.get('/api/tg/settings')).token_set, false);
  assert.equal((await s.c.put('/api/tg/settings', { token: 'not-a-token' })).body.error.code, 'TG_TOKEN_FORMAT');
  const wrong = await s.c.put('/api/tg/settings', { token: '123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' });
  assert.equal(wrong.status, 400); assert.equal(wrong.body.error.code, 'TG_TOKEN');
  const set = ok(await s.c.put('/api/tg/settings', { token: TOKEN }));
  assert.equal(set.token_set, true); assert.equal(set.token_last4, TOKEN.slice(-4));
  assert.deepEqual(set.bot, { id: 999, username: 'station_bot', name: 'Station Bot' }); assert.equal(set.ready, true); assert.equal(set.check.ok, true);
  assert.equal(set.prefer, 'wa_tg');
  const again = ok(await s.c.put('/api/tg/settings', {}));   // «حفظ واختبار الاتصال» without a new token: getMe on the saved one
  assert.equal(again.check.ok, true);
  assert.equal(ok(await s.c.put('/api/tg/settings', { prefer: 'tg_wa' })).prefer, 'tg_wa');
  assert.equal((await s.c.put('/api/tg/settings', { prefer: 'sms' })).status, 400);
  const audit = db.prepare("SELECT detail FROM audit WHERE action='tg.settings'").all().map(r => r.detail).join();
  assert.ok(!audit.includes(TOKEN.split(':')[1]), 'the audit never holds the token');
  const email = `m${Date.now()}-${++n}@ex.com`;
  ok(await s.c.post('/api/users', { name: 'm', email, password: 'staff password 12', role: 'manager', station_ids: [s.sid] }), 201);
  const m = client(); ok(await m.post('/api/auth/login', { email, password: 'staff password 12' }));
  assert.equal((await m.put('/api/tg/settings', { prefer: 'tg' })).status, 403);
  ok(await s.c.put('/api/tg/settings', { prefer: 'wa_tg' }));
});

test('linking: /start <code> keeps the chat on the party; an unknown or used code is answered politely and links nothing', async () => {
  const s = await org(); await withBot(s);
  const cust = ok(await s.c.post(`${s.p}/customers`, { name: 'Client T', phone: '771234567' }), 201).id;
  const l = ok(await s.c.post(`${s.p}/tg/link`, { party_type: 'customer', party_id: cust }));
  assert.equal(l.linked, false); assert.match(l.url, /^https:\/\/t\.me\/station_bot\?start=[a-f0-9]{32}$/);
  const code = l.url.split('start=')[1];
  assert.equal(ok(await s.c.post(`${s.p}/tg/link`, { party_type: 'customer', party_id: cust })).url, l.url, 'the same link until it is used or unlinked');

  let r = await poll(start(5001, '/start ' + 'f'.repeat(32)));
  assert.match(r[0].text, /غير صحيح/); assert.equal(ok(await s.c.get(`${s.p}/tg/status?party_type=customer&party_id=${cust}`)).linked, false);
  r = await poll(start(5001, '/start'));
  assert.match(r[0].text, /لربط حسابكم/);
  r = await poll(start(5001, '/start ' + code));
  assert.equal(r[0].chat_id, '5001'); assert.match(r[0].text, /تم ربط حسابكم لدى محطة الاختبار/);
  const st = ok(await s.c.post(`${s.p}/tg/link`, { party_type: 'customer', party_id: cust }));
  assert.equal(st.linked, true); assert.equal(st.tg_name, 'Ali');
  r = await poll(start(6002, '/start ' + code));
  assert.match(r[0].text, /استُخدم/); assert.equal(db.prepare("SELECT chat_id FROM tg_links WHERE party_type='customer' AND party_id=?").get(cust).chat_id, '5001', 'a used code links nobody else');
  r = await poll(start(5001, '/start ' + code));
  assert.match(r[0].text, /مربوط مسبقاً/);
  /* the offset moves on: the next getUpdates asks after the last update seen */
  await poll(); assert.equal(calls.filter(c => c.method === 'getUpdates').at(-1).body.offset, upd + 1);
  /* unlink: chat forgotten, a new code, the old link dead */
  const u = ok(await s.c.post(`${s.p}/tg/unlink`, { party_type: 'customer', party_id: cust }));
  assert.equal(u.linked, false); assert.notEqual(u.url, l.url);
  r = await poll(start(5001, '/start ' + code)); assert.match(r[0].text, /غير صحيح/);
  /* another org's customer is not reachable */
  const other = await org();
  assert.equal((await other.c.post(`${other.p}/tg/link`, { party_type: 'customer', party_id: cust })).status, 404);
});

test('channels: WhatsApp first then Telegram falls back; Telegram only; Telegram first; every try is recorded', async () => {
  const s = await org(); await withBot(s);
  const a = ok(await s.c.post(`${s.p}/customers`, { name: 'Linked', phone: '771111111' }), 201).id;
  const b = ok(await s.c.post(`${s.p}/customers`, { name: 'Not linked', phone: '772222222' }), 201).id;
  await linkParty(s, 'customer', a, 7001);
  /* Telegram only works without WhatsApp: the «when» switches are shared (saved on the WhatsApp settings, which stay off) */
  ok(await s.c.put('/api/wa/settings', { enabled: false, kinds: { sale: true } }));
  ok(await s.c.put('/api/tg/settings', { prefer: 'tg' }));
  ok(await credit(s, a), 201); ok(await credit(s, b), 201);
  let box = ok(await s.c.get(`${s.p}/wa/outbox`));
  assert.equal(box.find(x => x.party_id === b).status, 'cancelled'); assert.equal(box.find(x => x.party_id === b).last_error, 'TG_NOT_LINKED');
  let from = calls.length; await WA.tick(db, fakeFetch);
  const sent = calls.slice(from).find(c => c.method === 'sendMessage');
  assert.equal(sent.body.chat_id, '7001'); assert.match(sent.body.text, /Linked/, 'the text written from the «الرسائل» template');
  assert.equal(calls.slice(from).filter(c => c.ch === 'wa').length, 0);
  box = ok(await s.c.get(`${s.p}/wa/outbox`)); const ra = box.find(x => x.party_id === a);
  assert.equal(ra.status, 'sent'); assert.equal(ra.channel, 'tg'); assert.equal(ra.attempts, 'tg:ok');

  /* WhatsApp first: Meta refuses (template not approved) → Telegram carries it */
  ok(await s.c.put('/api/wa/settings', { enabled: true, phone_id: '1579840561884352', token: 'EAAG-x', kinds: { sale: true } }));
  ok(await s.c.put('/api/tg/settings', { prefer: 'wa_tg' }));
  meta = () => ({ status: 400, body: { error: { code: 132001, message: 'Template name does not exist' } } });
  ok(await credit(s, a), 201);
  from = calls.length; await WA.tick(db, fakeFetch);
  assert.deepEqual(calls.slice(from).map(c => c.ch === 'wa' ? 'wa' : c.method), ['wa', 'sendMessage']);
  box = ok(await s.c.get(`${s.p}/wa/outbox`)); let last = box[0];
  assert.equal(last.status, 'sent'); assert.equal(last.channel, 'tg'); assert.match(last.attempts, /^wa:132001 .* \| tg:ok$/);
  /* the party without Telegram still gets WhatsApp when Meta takes it */
  meta = () => ({ status: 200, body: { messages: [{ id: 'wamid.9' }] } });
  ok(await credit(s, b), 201); await WA.tick(db, fakeFetch);
  last = ok(await s.c.get(`${s.p}/wa/outbox`))[0]; assert.equal(last.channel, 'wa'); assert.equal(last.status, 'sent');

  /* Telegram first: WhatsApp is not called when Telegram delivers; when Telegram fails, WhatsApp takes it */
  ok(await s.c.put('/api/tg/settings', { prefer: 'tg_wa' }));
  ok(await credit(s, a), 201); from = calls.length; await WA.tick(db, fakeFetch);
  assert.deepEqual(calls.slice(from).map(c => c.ch === 'wa' ? 'wa' : c.method), ['sendMessage']);
  tgSend = () => ({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' });
  ok(await credit(s, a), 201); from = calls.length; await WA.tick(db, fakeFetch);
  assert.deepEqual(calls.slice(from).map(c => c.ch === 'wa' ? 'wa' : c.method), ['sendMessage', 'wa']);
  last = ok(await s.c.get(`${s.p}/wa/outbox`))[0]; assert.equal(last.channel, 'wa'); assert.match(last.attempts, /^tg:403 Forbidden.* \| wa:ok$/);
  tgSend = () => ({ ok: true, result: { message_id: 8 } });
  const rows = db.prepare('SELECT channel, ok FROM msg_attempts WHERE org_id=? AND outbox_id IS NOT NULL').all(s.org);
  assert.ok(rows.length >= 7, 'every try is a row');
  ok(await s.c.put('/api/tg/settings', { prefer: 'wa_tg' }));
});

test('PDF by Telegram, the owner link and test, the day summary; the token never reaches the browser', async () => {
  const s = await org(); await withBot(s);
  const cust = ok(await s.c.post(`${s.p}/customers`, { name: 'Client P', phone: '773333333' }), 201).id;
  const pdf = Buffer.from('%PDF-1.4\n% FuelPro test\n%%EOF\n').toString('base64');
  assert.equal((await s.c.post(`${s.p}/tg/document`, { party_type: 'customer', party_id: cust, file_name: 'كشف.pdf', data: pdf })).body.error.code, 'TG_NOT_LINKED');
  assert.equal(ok(await s.c.get(`${s.p}/tg/status?party_type=customer&party_id=${cust}`)).linked, false);
  await linkParty(s, 'customer', cust, 8001);
  assert.equal(ok(await s.c.get(`${s.p}/tg/status?party_type=customer&party_id=${cust}`)).linked, true);
  assert.equal((await s.c.post(`${s.p}/tg/document`, { party_type: 'customer', party_id: cust, file_name: 'x.pdf', data: Buffer.from('hello').toString('base64') })).body.error.code, 'NOT_PDF');
  const from = calls.length;
  const sentPdf = ok(await s.c.post(`${s.p}/tg/document`, { party_type: 'customer', party_id: cust, file_name: 'كشف حساب - Client P.pdf', caption: 'الرصيد', data: pdf }), 201);
  assert.ok(Number.isInteger((sentPdf.body || sentPdf).tg_ms), 'the answer says how long Telegram took (shown in the browser)');
  const doc = calls.slice(from).find(c => c.method === 'sendDocument');
  assert.equal(doc.body.chat_id, '8001'); assert.equal(doc.body.file.name, 'كشف حساب - Client P.pdf'); assert.equal(doc.body.caption, 'الرصيد');
  assert.equal(Buffer.from(await doc.body.file.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  assert.ok(db.prepare("SELECT 1 FROM msg_attempts WHERE kind='pdf' AND ok=1 AND file_name LIKE 'كشف%'").get(), 'the PDF try is recorded');

  /* the owner: not linked → the test and the reports say so; linked → the test arrives */
  assert.equal((await s.c.post('/api/tg/test')).body.error.code, 'TG_NOT_LINKED');
  assert.equal(ok(await s.c.get(`${s.p}/tg/status?party_type=owner`)).linked, false);
  await linkParty(s, 'owner', null, 9001);
  const t = ok(await s.c.post('/api/tg/test')); assert.equal(t.ok, true);
  assert.equal(calls.filter(c => c.method === 'sendMessage').at(-1).body.chat_id, '9001');
  ok(await s.c.post(`${s.p}/tg/document`, { party_type: 'owner', file_name: 'التقرير اليومي.pdf', data: pdf }), 201);

  /* the day summary goes to the linked owner by Telegram, without any WhatsApp number */
  ok(await s.c.put('/api/wa/settings', { enabled: false, kinds: { owner_day: true }, day_hour: 0 }));
  const f2 = calls.length; await WA.tick(db, fakeFetch);
  const day = calls.slice(f2).find(c => c.method === 'sendMessage' && c.body.chat_id === '9001');
  assert.ok(day, 'the owner summary went out by Telegram'); assert.match(day.body.text, /ملخص يوم/);

  /* nothing the API answered in this file carries the token */
  assert.ok(!seen.some(t => t.includes(TOKEN) || t.includes(TOKEN.split(':')[1])), 'the token never reaches the browser');
});

test('a Telegram error message never carries the token', async () => {
  const s = await org(); await withBot(s);
  const boom = async (url) => { throw new Error('connect ECONNREFUSED ' + url); };
  await assert.rejects(TG.pollOnce(db, boom), (e) => !String(e.message).includes(TOKEN) && /bot\*\*\*/.test(e.message));
});
