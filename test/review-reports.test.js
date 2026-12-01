'use strict';
/* Review reports (src/review-reports.js): voided documents (G-11), quantities by customer and fuel (G-12), dormant accounts (G-17). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');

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
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}), patch: (p, b) => call('PATCH', p, b) };
}
const uniq = () => `${Date.now()}-${++n}`;
const PW = 'correct horse battery';
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Aden' }).format(new Date());

async function org() {
  const c = client(), email = `o${uniq()}@ex.com`;
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO Org', name: 'Owner', email, password: PW, station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const sid = r.station_id, p = `/api/stations/${sid}`;
  const mk = async (name) => {
    const fuel = ok(await c.post(`${p}/fuels`, { name, price_e4: 12_000_000, cost_e4: 10_800_000 }), 201).id;
    const tank = ok(await c.post(`${p}/tanks`, { name: 'T ' + name, fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 10_000_000 }), 201).id;
    const pump = ok(await c.post(`${p}/pumps`, { name: 'P ' + name, tank_id: tank, meter_ml: 1_000_000 }), 201).id;
    return { fuel, pump };
  };
  const g = await mk('Gasoline'), d = await mk('Diesel');
  const c1 = ok(await c.post(`${p}/customers`, { name: 'Cust One' }), 201).id, c2 = ok(await c.post(`${p}/customers`, { name: 'Cust Two' }), 201).id;
  return { c, sid, p, g, d, c1, c2 };
}
const sale = (s, pump, qty, customer_id) => s.c.post(`${s.p}/sales`, { client_id: 'cid-' + uniq(), pump_id: pump, quantity_ml: qty, pay_type: customer_id ? 'credit' : 'cash', ...(customer_id ? { customer_id } : {}) });

test('G-11 voided documents: each voided document once, with its amount, reason, who entered and who voided it; nothing that stands', async () => {
  const s = await org(), t = today();
  const keep = ok(await sale(s, s.g.pump, 10_000, s.c1), 201);
  const gone = ok(await sale(s, s.g.pump, 20_000, s.c1), 201); ok(await s.c.post(`${s.p}/sales/${gone.id}/void`, { reason: 'typed twice' }));
  const e = ok(await s.c.post(`${s.p}/expenses`, { category: 'other', gross: 5_000, method: 'cash' }), 201); ok(await s.c.post(`${s.p}/expenses/${e.id}/void`, { reason: 'wrong box' }));
  const accts = ok(await s.c.get('/api/accounts')); const A = (code) => accts.find((a) => a.code === code).id;
  const j = ok(await s.c.post(`${s.p}/journals`, { memo: 'fix', lines: [{ account_id: A('6050'), debit: 700 }, { account_id: A('1020'), credit: 700 }] }), 201);
  ok(await s.c.post(`/api/journals/${j.id}/post`)); ok(await s.c.post(`/api/journals/${j.id}/reverse`, { reason: 'not needed' }));
  const r = ok(await s.c.get(`${s.p}/reports/voided?from=${t}&to=${t}`));
  assert.deepEqual(r.rows.map((x) => x.kind).sort(), ['expense', 'journal', 'sale']);
  const sl = r.rows.find((x) => x.kind === 'sale');
  assert.equal(sl.id, gone.id); assert.equal(sl.amount, gone.gross); assert.equal(sl.reason, 'typed twice'); assert.equal(sl.voided_by, 'Owner'); assert.equal(sl.entered_by, 'Owner');
  assert.equal(r.rows.find((x) => x.kind === 'expense').reason, 'wrong box');
  assert.equal(r.rows.find((x) => x.kind === 'journal').amount, 700); assert.equal(r.rows.find((x) => x.kind === 'journal').reason, 'not needed', 'the bare reason, as for documents');
  assert.ok(!r.rows.some((x) => x.kind === 'sale' && x.id === keep.id));
  assert.equal(r.total, gone.gross + 5_000 + 700); assert.equal(r.by_kind.sale.n, 1);
  assert.equal(ok(await s.c.get(`${s.p}/reports/voided?from=2000-01-01&to=2000-01-31`)).rows.length, 0);
  assert.equal((await s.c.get(`${s.p}/reports/voided?from=${t}&to=2000-01-01`)).status, 400);
  const other = await org();
  assert.equal((await other.c.get(`${s.p}/reports/voided`)).status, 404, 'another organisation\'s station is not found');
});

test('G-12 customer × fuel: credit sales only, voided ones left out; rows, columns and totals agree', async () => {
  const s = await org(), t = today();
  const a = ok(await sale(s, s.g.pump, 30_000, s.c1), 201), b = ok(await sale(s, s.d.pump, 20_000, s.c1), 201), c = ok(await sale(s, s.g.pump, 60_000, s.c2), 201);
  const v = ok(await sale(s, s.g.pump, 99_000, s.c2), 201); ok(await s.c.post(`${s.p}/sales/${v.id}/void`, { reason: 'typed twice' }));
  ok(await sale(s, s.g.pump, 77_000), 201);   // cash: not a customer
  const r = ok(await s.c.get(`${s.p}/reports/customer-fuel?from=${t}&to=${t}`));
  assert.deepEqual(r.fuels.map((f) => f.id).sort(), [s.g.fuel, s.d.fuel].sort());
  const one = r.rows.find((x) => x.customer_id === s.c1), two = r.rows.find((x) => x.customer_id === s.c2);
  assert.equal(one.by_fuel[s.g.fuel].qty_ml, 30_000); assert.equal(one.by_fuel[s.d.fuel].qty_ml, 20_000); assert.equal(one.amount, a.gross + b.gross);
  assert.equal(two.qty_ml, 60_000); assert.equal(two.amount, c.gross);
  assert.equal(r.totals.qty_ml, 110_000); assert.equal(r.totals.amount, a.gross + b.gross + c.gross);
  assert.equal(r.totals.by_fuel[s.g.fuel].qty_ml, 90_000);
  assert.equal(r.rows[0].customer_id, s.c2, 'largest amount first');
});

test('G-17 dormant accounts: postable accounts with no movement after the date, with last date and balance', async () => {
  const s = await org(), t = today();
  ok(await sale(s, s.g.pump, 10_000), 201);
  const r = ok(await s.c.get(`/api/accounting/dormant?since=${t}`));
  const accts = ok(await s.c.get('/api/accounts'));
  const cash = accts.find((a) => a.sys === 'cash'), rent = accts.find((a) => a.code === '6050');
  assert.ok(r.rows.some((x) => x.id === rent.id && x.last_date === null), 'never used');
  assert.ok(r.rows.some((x) => x.id === cash.id && x.last_date === t), 'last moved on the date itself (not after it)');
  const yesterday = new Date(Date.parse(t + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  assert.ok(!ok(await s.c.get(`/api/accounting/dormant?since=${yesterday}`)).rows.some((x) => x.id === cash.id), 'moved after the date: not dormant');
  assert.ok(r.rows.every((x) => !accts.find((a) => a.id === x.id).is_group));
});

test('G-06 sales register: filter by who entered the sale and by unit price; the choices come with the answer; no filter = as before', async () => {
  const s = await org(), t = today();
  const a = ok(await sale(s, s.g.pump, 10_000), 201);
  const accEmail = `acc${uniq()}@ex.com`; ok(await s.c.post('/api/users', { name: 'Cashier', email: accEmail, password: PW, role: 'cashier', station_ids: [s.sid] }), 201);
  const cash = client(); ok(await cash.post('/api/auth/login', { email: accEmail, password: PW }));
  const b = ok(await cash.post(`${s.p}/sales`, { client_id: 'cid-' + uniq(), pump_id: s.g.pump, quantity_ml: 20_000, pay_type: 'cash' }), 201);
  ok(await s.c.patch(`${s.p}/fuels/${s.g.fuel}`, { price_e4: 13_000_000 }));
  const c = ok(await sale(s, s.g.pump, 30_000), 201);
  const all = ok(await s.c.get(`${s.p}/sales-register?from=${t}&to=${t}`));
  assert.equal(all.totals.n, 3); assert.deepEqual(all.users.map((u) => u.name).sort(), ['Cashier', 'Owner']);
  assert.deepEqual(all.prices.map((x) => x.price_e4).sort(), [12_000_000, 13_000_000]);
  const mine = ok(await s.c.get(`${s.p}/sales-register?from=${t}&to=${t}&user_id=${all.users.find((u) => u.name === 'Cashier').id}`));
  assert.equal(mine.totals.n, 1); assert.equal(mine.totals.amount, b.gross);
  const dear = ok(await s.c.get(`${s.p}/sales-register?from=${t}&to=${t}&price_e4=13000000`));
  assert.equal(dear.totals.n, 1); assert.equal(dear.totals.amount, c.gross);
  assert.equal(ok(await s.c.get(`${s.p}/sales-register?from=${t}&to=${t}&price_e4=12000000`)).totals.amount, a.gross + b.gross);
  assert.equal((await s.c.get(`${s.p}/sales-register?user_id=abc`)).status, 400);
});

test('review fixes: a voided delivery shows what it booked (VAT included); a voided sale is not movement for the dormant list', async () => {
  const s = await org(), t = today();
  ok(await s.c.patch(`/api/stations/${s.sid}`, { vat_bp: 500 }));
  const tanks = ok(await s.c.get(`${s.p}/tanks`)); const tank = tanks.find((x) => x.fuel_id === s.g.fuel).id;
  const d = ok(await s.c.post(`${s.p}/deliveries`, { tank_id: tank, quantity_ml: 100_000, cost_e4: 10_000_000 }), 201);
  ok(await s.c.post(`${s.p}/deliveries/${d.id}/void`, { reason: 'wrong tank' }));
  const v = ok(await s.c.get(`${s.p}/reports/voided?from=${t}&to=${t}`)).rows.find((x) => x.kind === 'delivery');
  assert.equal(v.amount, d.net + d.vat); assert.ok(d.vat > 0);
  const x = ok(await sale(s, s.d.pump, 10_000), 201); ok(await s.c.post(`${s.p}/sales/${x.id}/void`, { reason: 'typed twice' }));
  const yesterday = new Date(Date.parse(t + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  const accts = ok(await s.c.get('/api/accounts')), salesAcct = accts.find((a) => a.sys === 'sales');
  assert.ok(ok(await s.c.get(`/api/accounting/dormant?since=${yesterday}`)).rows.some((r) => r.id === salesAcct.id), 'a sale and its void cancel out: still dormant');
});
