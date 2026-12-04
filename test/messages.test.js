'use strict';
/* 0.54.0 WhatsApp / SMS messages: templates (own or default), composing from the books, the log of messages opened. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');
const MS = require('../src/messages');

let base, server, n = 0;
test.before(async () => {
  const app = createApp({ dbPath: ':memory:', mailer: { send: async () => {} } }); server = app.server;
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => new Promise(r => server.close(r)));
function client() {
  let cookie = '';
  const call = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await res.text(); let j; try { j = t ? JSON.parse(t) : undefined; } catch { j = t; }
    return { status: res.status, body: j };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}), put: (p, b) => call('PUT', p, b), patch: (p, b) => call('PATCH', p, b) };
}
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
async function org() {
  const c = client();
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO M', name: 'Owner', email: `m${Date.now()}-${++n}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const sid = r.station_id, p = `/api/stations/${sid}`;
  const fuel = ok(await c.post(`${p}/fuels`, { name: 'Gasoline', price_e4: 5_000_000, cost_e4: 4_000_000 }), 201).id;
  const tank = ok(await c.post(`${p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 10_000_000 }), 201).id;
  const pump = ok(await c.post(`${p}/pumps`, { name: 'P1', tank_id: tank, meter_ml: 1_000_000 }), 201).id;
  const accts = ok(await c.get('/api/accounts')); const sys = (k) => accts.find(a => a.sys === k).id;
  return { c, p, sid, pump, sys };
}

test('fill drops a line whose every {var} is empty; amounts are shown without floats', () => {
  assert.equal(MS.fill('Hi {name}\nNo.: {paper_no}\n\n\n{station}', { name: 'A', paper_no: '', station: 'S' }), 'Hi A\n\nS');
  const st = { cur_dec: 3, disp_dec: 2 };
  assert.equal(MS.amountText(st, 1_234_567_890), '1,234,567.89');
  assert.equal(MS.amountText(st, 5_000_000), '5,000');
  assert.equal(MS.amountText(st, -1_500), '-1.5');
  assert.equal(MS.intlNumber('0771234567', 'YER'), '967771234567');
  assert.equal(MS.intlNumber('771234567', 'YER'), '967771234567');
  assert.equal(MS.intlNumber('+966 50 123 4567', 'YER'), '966501234567');
});

test('compose: credit sale, receipt voucher and reminder read the books; templates can be changed and reset; the log keeps no text', async () => {
  const s = await org();
  const cust = ok(await s.c.post(`${s.p}/customers`, { name: 'Client One', phone: '771234567' }), 201).id;
  const sale = ok(await s.c.post(`${s.p}/sales`, { client_id: 'msg-test-' + (++n), pump_id: s.pump, quantity_ml: 10_000, pay_type: 'credit', customer_id: cust, paper_no: 'P-77' }), 201);
  let m = ok(await s.c.get(`${s.p}/msg/compose?kind=sale&id=${sale.id}`));
  assert.equal(m.to, '967771234567'); assert.equal(m.party_id, cust);
  assert.match(m.text, /Client One/); assert.match(m.text, /P-77/); assert.match(m.text, /عليكم/); assert.match(m.text, /Gasoline: 10 لتر × 500 = \*5,000 ريال\*/);
  /* a cash sale has nobody to tell */
  const cash = ok(await s.c.post(`${s.p}/sales`, { client_id: 'msg-test-' + (++n), pump_id: s.pump, quantity_ml: 10_000, pay_type: 'cash' }), 201);
  assert.equal((await s.c.get(`${s.p}/msg/compose?kind=sale&id=${cash.id}`)).body.error.code, 'NOT_CREDIT');
  /* a receipt voucher: the amount and the balance after it */
  const box = ok(await s.c.get('/api/boxes'))[0].id;
  const v = ok(await s.c.post(`${s.p}/vouchers`, { kind: 'receipt', box_account_id: box, lines: [{ account_id: s.sys('ar'), amount: 1_000_000, party_type: 'customer', party_id: cust }] }), 201);
  m = ok(await s.c.get(`${s.p}/msg/compose?kind=receipt&id=${v.id}`));
  assert.match(m.text, /1,000,000 ريال/); assert.match(m.text, new RegExp('رقم ' + v.id));
  /* a reminder for several customers at once, with the last payment */
  const rem = ok(await s.c.get(`${s.p}/msg/compose?kind=remind&ids=${cust}`));
  assert.equal(rem.length, 1); assert.match(rem[0].text, /آخر دفعة/);
  /* an own template wins; an empty one goes back to the default; English defaults on request */
  ok(await s.c.put('/api/msg/templates/balance', { body: 'Dear {name}: {balance}' }));
  assert.equal(ok(await s.c.get(`${s.p}/msg/compose?kind=balance&id=${cust}`)).text.startsWith('Dear Client One: '), true);
  const t = ok(await s.c.put('/api/msg/templates/balance', { body: '' }));
  assert.equal(t.custom, false);
  assert.match(ok(await s.c.get(`${s.p}/msg/compose?kind=balance&id=${cust}&lang=en`)).text, /^Hello Client One/);
  /* a customer of another org is not found */
  const o = await org();
  assert.equal((await o.c.get(`${o.p}/msg/compose?kind=balance&id=${cust}`)).status, 404);
  /* the log */
  ok(await s.c.post(`${s.p}/msg/log`, { kind: 'sale', channel: 'sms', party_type: 'customer', party_id: cust, ref_id: sale.id }), 201);
  assert.equal((await s.c.post(`${s.p}/msg/log`, { kind: 'sale', channel: 'fax' })).status, 400);
  const log = ok(await s.c.get(`${s.p}/msg/log`));
  assert.equal(log.length, 1); assert.equal(log[0].party_name, 'Client One'); assert.equal(log[0].channel, 'sms'); assert.equal(log[0].text, undefined);
});

test('supplier messages: a payment voucher and the balance; a cashier cannot change templates', async () => {
  const s = await org();
  const sup = ok(await s.c.post(`${s.p}/suppliers`, { name: 'Supplier One', phone: '00967733000111' }), 201).id;
  const box = ok(await s.c.get('/api/boxes'))[0].id;
  const v = ok(await s.c.post(`${s.p}/vouchers`, { kind: 'payment', box_account_id: box, lines: [{ account_id: s.sys('ap'), amount: 2_000_000, party_type: 'supplier', party_id: sup }] }), 201);
  const m = ok(await s.c.get(`${s.p}/msg/compose?kind=supp_pay&id=${v.id}`));
  assert.equal(m.to, '967733000111'); assert.match(m.text, /2,000,000 ريال/); assert.match(m.text, /عليكم/);
  assert.match(ok(await s.c.get(`${s.p}/msg/compose?kind=supp_balance&id=${sup}`)).text, /Supplier One/);
  const email = `cash${Date.now()}-${++n}@ex.com`;
  ok(await s.c.post('/api/users', { name: 'c', email, password: 'staff password 12', role: 'cashier', station_ids: [s.sid] }), 201);
  const c = client(); ok(await c.post('/api/auth/login', { email, password: 'staff password 12' }));
  assert.equal((await c.put('/api/msg/templates/sale', { body: 'x {name}' })).status, 403);
  assert.equal(ok(await c.get('/api/msg/templates')).length, 6);
});
