'use strict';
/* 0.55.0 automatic WhatsApp (Meta Cloud API): settings with a sealed token, the outbox after documents, the sender's retries,
   opt-out, the owner's day summary. Meta is replaced by a fake fetch: nothing leaves the machine. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');
const WA = require('../src/wa');

const calls = []; let reply = () => ({ status: 200, body: { messages: [{ id: 'wamid.' + calls.length }] } });
const fakeFetch = async (url, opt) => { calls.push({ url, auth: opt.headers.Authorization, body: JSON.parse(opt.body) }); const r = reply(); return { ok: r.status < 300, status: r.status, statusText: 'x', json: async () => r.body }; };

let base, server, db, n = 0;
test.before(async () => {
  process.env.APP_SECRET = 'test-secret-for-sealing';
  const app = createApp({ dbPath: ':memory:', mailer: { send: async () => {} }, waSender: false, waFetch: fakeFetch }); server = app.server; db = app.db;
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { delete process.env.APP_SECRET; return new Promise(r => server.close(r)); });
function client() {
  let cookie = '';
  const call = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await res.text(); let j; try { j = t ? JSON.parse(t) : undefined; } catch { j = t; }
    return { status: res.status, body: j };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}), put: (p, b) => call('PUT', p, b) };
}
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
async function org() {
  const c = client();
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO W', name: 'Owner', email: `w${Date.now()}-${++n}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const sid = r.station_id, p = `/api/stations/${sid}`;
  const fuel = ok(await c.post(`${p}/fuels`, { name: 'Diesel', price_e4: 5_000_000, cost_e4: 4_000_000 }), 201).id;
  const tank = ok(await c.post(`${p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 10_000_000 }), 201).id;
  const pump = ok(await c.post(`${p}/pumps`, { name: 'P1', tank_id: tank, meter_ml: 1_000_000 }), 201).id;
  const accts = ok(await c.get('/api/accounts')); const sys = (k) => accts.find(a => a.sys === k).id;
  return { c, p, sid, pump, sys };
}
const credit = (s, cust) => s.c.post(`${s.p}/sales`, { client_id: 'wa-test-' + (++n) + '-' + Date.now(), pump_id: s.pump, quantity_ml: 20_000, pay_type: 'credit', customer_id: cust });

test('settings: the token is sealed and never returned; only the owner/admin changes them; nothing is queued while off', async () => {
  const s = await org();
  const cust = ok(await s.c.post(`${s.p}/customers`, { name: 'Client W', phone: '771234567' }), 201).id;
  ok(await credit(s, cust), 201);
  assert.equal(ok(await s.c.get(`${s.p}/wa/outbox`)).length, 0, 'automatic sending is off by default');
  const set = ok(await s.c.put('/api/wa/settings', { enabled: true, phone_id: '1579840561884352', token: 'EAAG-secret-token', kinds: { sale: true, receipt: true } }));
  assert.equal(set.token_set, true); assert.equal(set.token, undefined); assert.equal(JSON.stringify(set).includes('EAAG'), false);
  const raw = db.prepare('SELECT token FROM wa_settings').get().token;
  assert.ok(raw.startsWith('g:') && !raw.includes('EAAG'), 'sealed with APP_SECRET');
  const audit = db.prepare("SELECT detail FROM audit WHERE action='wa.settings' ORDER BY id DESC").get().detail;
  assert.ok(!audit.includes('EAAG'));
  assert.equal((await s.c.put('/api/wa/settings', { phone_id: 'abc' })).status, 400);
  const email = `m${Date.now()}-${++n}@ex.com`;
  ok(await s.c.post('/api/users', { name: 'm', email, password: 'staff password 12', role: 'manager', station_ids: [s.sid] }), 201);
  const m = client(); ok(await m.post('/api/auth/login', { email, password: 'staff password 12' }));
  assert.equal((await m.put('/api/wa/settings', { enabled: false })).status, 403);
});

test('a credit sale and a receipt are queued as Meta templates and sent; failures retry, then fail; opt-out and no phone cancel', async () => {
  const s = await org(); calls.length = 0;
  ok(await s.c.put('/api/wa/settings', { enabled: true, phone_id: '1579840561884352', token: 'EAAG-token-2', kinds: { sale: true, receipt: true, supp_pay: true } }));
  const cust = ok(await s.c.post(`${s.p}/customers`, { name: 'Client One', phone: '0771234567' }), 201).id;
  const sale = ok(await credit(s, cust), 201);
  let box = ok(await s.c.get(`${s.p}/wa/outbox`));
  assert.equal(box.length, 1); assert.equal(box[0].status, 'queued'); assert.equal(box[0].to_number, '967771234567'); assert.equal(box[0].template, 'fp_credit_sale'); assert.equal(box[0].ref_id, sale.id);
  await WA.tick(db, fakeFetch);
  assert.equal(calls.length, 1);
  const b = calls[0].body;
  assert.equal(calls[0].url, 'https://graph.facebook.com/v23.0/1579840561884352/messages'); assert.equal(calls[0].auth, 'Bearer EAAG-token-2');
  assert.equal(b.type, 'template'); assert.equal(b.template.name, 'fp_credit_sale'); assert.equal(b.template.language.code, 'ar');
  const params = b.template.components[0].parameters.map(x => x.text);
  assert.deepEqual(params.slice(0, 4), ['Client One', params[1], '20', 'Diesel']); assert.match(params[4], /10,000 ريال/); assert.match(params[5], /عليكم/);
  assert.equal(ok(await s.c.get(`${s.p}/wa/outbox`))[0].status, 'sent');
  /* a receipt voucher; Meta is down (500): retried with a wait, then a 400 ends it as failed; «retry» queues it again */
  const v = ok(await s.c.post(`${s.p}/vouchers`, { kind: 'receipt', box_account_id: ok(await s.c.get('/api/boxes'))[0].id, lines: [{ account_id: s.sys('ar'), amount: 3_000_000, party_type: 'customer', party_id: cust }] }), 201);
  reply = () => ({ status: 500, body: { error: { message: 'down' } } });
  await WA.tick(db, fakeFetch);
  let row = db.prepare('SELECT * FROM wa_outbox WHERE ref_id=? AND kind=?').get(v.id, 'receipt');
  assert.equal(row.status, 'queued'); assert.equal(row.tries, 1); assert.ok(row.next_at > row.created_at);
  reply = () => ({ status: 400, body: { error: { code: 132001, message: 'Template name does not exist in the translation' } } });
  await WA.tick(db, fakeFetch, new Date(Date.now() + 5 * 60000));
  row = db.prepare('SELECT * FROM wa_outbox WHERE id=?').get(row.id);
  assert.equal(row.status, 'failed'); assert.match(row.last_error, /132001/);
  reply = () => ({ status: 200, body: { messages: [{ id: 'wamid.ok' }] } });
  ok(await s.c.post(`${s.p}/wa/outbox/${row.id}/retry`));
  await WA.tick(db, fakeFetch);
  assert.equal(db.prepare('SELECT status FROM wa_outbox WHERE id=?').get(row.id).status, 'sent');
  /* the customer asked for no automatic messages; another one has no phone */
  ok(await s.c.put(`${s.p}/wa/optout`, { party_type: 'customer', party_id: cust, off: true }));
  ok(await credit(s, cust), 201);
  const nophone = ok(await s.c.post(`${s.p}/customers`, { name: 'No Phone' }), 201).id;
  ok(await credit(s, nophone), 201);
  box = ok(await s.c.get(`${s.p}/wa/outbox?status=cancelled`));
  assert.deepEqual(box.map(x => x.last_error).sort(), ['NO_PHONE', 'OPTED_OUT']);
  /* a document from another org's id is not found: the outbox is per station */
  const o = await org();
  assert.equal(ok(await o.c.get(`${o.p}/wa/outbox`)).length, 0);
  assert.equal((await o.c.post(`${o.p}/wa/outbox/${row.id}/retry`)).status, 404);
});

test('send now from a dialog, the owner day summary once a day after the hour, and the hello_world test', async () => {
  const s = await org(); calls.length = 0;
  assert.equal((await s.c.post(`${s.p}/wa/send`, { kind: 'balance', id: 1 })).body.error.code, 'WA_OFF');
  ok(await s.c.put('/api/wa/settings', { enabled: true, phone_id: '123456789', token: 'EAAG-3', kinds: { owner_day: true }, owner_phone: '777000111', day_hour: 0 }));
  const cust = ok(await s.c.post(`${s.p}/customers`, { name: 'Client R', phone: '771111111' }), 201).id;
  ok(await credit(s, cust), 201);
  assert.equal(ok(await s.c.get(`${s.p}/wa/outbox`)).length, 0, 'sale switch is off');
  const r = ok(await s.c.post(`${s.p}/wa/send`, { kind: 'remind', ids: [cust] }), 201);
  assert.equal(r.queued, 1);
  await WA.tick(db, fakeFetch);
  const sent = calls.find(c => c.body.template.name === 'fp_remind'); assert.ok(sent);
  assert.equal(sent.body.template.components[0].parameters.length, 2);
  const day = calls.find(c => c.body.template.name === 'fp_owner_day'); assert.ok(day, 'the owner summary went out');
  assert.equal(day.body.to, '967777000111'); assert.equal(day.body.template.components[0].parameters.length, 5);
  await WA.tick(db, fakeFetch);
  assert.equal(calls.filter(c => c.body.template.name === 'fp_owner_day' && c.body.to === '967777000111').length, 1, 'once a day');
  const t = ok(await s.c.post('/api/wa/test', { to: '771234567' }));
  assert.equal(t.ok, true); assert.equal(calls.at(-1).body.template.name, 'hello_world'); assert.equal(calls.at(-1).body.template.language.code, 'en_US');
  /* 0.55.2: from a real number Meta refuses hello_world (131058) → the test falls back to a plain text */
  const keep = reply; let n = 0;
  reply = () => (n++ === 0 ? { status: 400, body: { error: { code: 131058, message: 'Hello World templates can only be sent from the Public Test Numbers' } } } : { status: 200, body: { messages: [{ id: 'wamid.t' }] } });
  const t2 = ok(await s.c.post('/api/wa/test', { to: '771234567' }));
  assert.equal(t2.ok, true); assert.equal(t2.via, 'text'); assert.equal(calls.at(-1).body.type, 'text');
  n = 0; reply = () => (n++ === 0 ? { status: 400, body: { error: { code: 131058, message: 'x' } } } : { status: 400, body: { error: { code: 131047, message: 'Re-engagement message' } } });
  const t3 = ok(await s.c.post('/api/wa/test', { to: '771234567' }));
  assert.equal(t3.ok, false); assert.equal(t3.hint, 'window', 'tells the owner to write to the station number first');
  n = 0; reply = () => (n++ === 0 ? { status: 400, body: { error: { code: 131037, message: 'display name approval' } } } : { status: 200, body: { messages: [{ id: 'wamid.t2' }] } });
  const t4 = ok(await s.c.post('/api/wa/test', { to: '771234567' }));
  assert.equal(t4.via, 'text', 'a display name in review still tries a text');
  reply = keep;
});

test('the owner day summary is due in the very pass that queues it, however slowly the report was made (it was left for the next pass when the clock moved a second meanwhile)', async () => {
  const s = await org(); calls.length = 0;
  ok(await s.c.put('/api/wa/settings', { enabled: true, phone_id: '123456789', token: 'EAAG-4', kinds: { owner_day: true }, owner_phone: '777000111', day_hour: 0 }));
  /* a pass that started 5 s ago: the summary is queued now, i.e. later than the pass's own clock */
  await WA.tick(db, fakeFetch, new Date(Date.now() - 5000));
  const row = ok(await s.c.get(`${s.p}/wa/outbox`)).find(o => o.kind === 'owner_day');
  assert.ok(row, 'the summary was queued'); assert.equal(row.status, 'sent', 'and sent in that same pass');
});

test('template parameters are one line and never empty', () => {
  assert.equal(WA.param('a\nb\tc'), 'a b c'); assert.equal(WA.param(''), '-'); assert.equal(WA.param(null), '-'); assert.equal(WA.param('a      b'), 'a   b');
});
