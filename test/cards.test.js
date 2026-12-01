'use strict';
/* 0.50: chart rules as warnings (G-16), a currency's accepted rate range (G-15), the customer card fields (G-20). */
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
const PW = 'correct horse battery';
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
const fail = (r, status, code) => { assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.error.code, code, JSON.stringify(r.body)); return r.body.error; };
async function org() {
  const c = client(), email = `o${Date.now()}-${++n}@ex.com`;
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO Org', name: 'Owner', email, password: PW, station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  return { c, sid: r.station_id, p: `/api/stations/${r.station_id}` };
}

test('G-16 chart rules are warnings: a code outside its group and a type unlike its group; a clean child has none', async () => {
  const s = await org();
  const g = ok(await s.c.post('/api/accounts', { code: '77', type: 'expense', name_ar: 'مجموعة', is_group: true }), 201);
  assert.deepEqual(g.warnings, []);
  assert.deepEqual(ok(await s.c.post('/api/accounts', { code: '7701', type: 'expense', name_ar: 'ابن', parent_id: g.id }), 201).warnings, []);
  const w = ok(await s.c.post('/api/accounts', { code: '8801', type: 'income', name_ar: 'خارج', parent_id: g.id }), 201).warnings.map((x) => x.code).sort();
  assert.deepEqual(w, ['CODE_NOT_UNDER_PARENT', 'TYPE_NOT_PARENT']);
  const leaf = ok(await s.c.post('/api/accounts', { code: '7702', type: 'expense', name_ar: 'ابن 2' }), 201);
  assert.deepEqual(ok(await s.c.patch(`/api/accounts/${leaf.id}`, { parent_id: g.id })).warnings, [], 'moved under its own prefix: no warning');
});

test('G-15 a rate outside the accepted range asks first; limits are kept when a save leaves them out; null clears them', async () => {
  const s = await org();
  ok(await s.c.post('/api/currencies', { code: 'USD', name_ar: 'دولار', rate_e6: 530_000_000, min_rate_e6: 500_000_000, max_rate_e6: 600_000_000 }));
  const e = fail(await s.c.post('/api/currencies/rates', { code: 'USD', rate_e6: 5_300_000_000, date: '2026-11-01' }), 409, 'RATE_OUT_OF_RANGE');
  assert.equal(e.details.max_rate_e6, 600_000_000);
  ok(await s.c.post('/api/currencies/rates', { code: 'USD', rate_e6: 5_300_000_000, date: '2026-11-01', allow_out_of_range: true }));
  ok(await s.c.post('/api/currencies/rates', { code: 'USD', rate_e6: 540_000_000, date: '2026-11-02' }));   // inside: no question
  ok(await s.c.post('/api/currencies', { code: 'USD', name_ar: 'دولار أمريكي' }));
  let usd = ok(await s.c.get('/api/currencies')).find((c) => c.code === 'USD');
  assert.deepEqual([usd.min_rate_e6, usd.max_rate_e6], [500_000_000, 600_000_000], 'a save without limits keeps them');
  fail(await s.c.post('/api/currencies', { code: 'USD', name_ar: 'دولار', min_rate_e6: 700_000_000 }), 400, 'VALIDATION');   // above the highest
  ok(await s.c.post('/api/currencies', { code: 'USD', name_ar: 'دولار', min_rate_e6: null, max_rate_e6: null }));
  usd = ok(await s.c.get('/api/currencies')).find((c) => c.code === 'USD');
  assert.deepEqual([usd.min_rate_e6, usd.max_rate_e6], [null, null]);
  ok(await s.c.post('/api/currencies/rates', { code: 'USD', rate_e6: 9_000_000_000, date: '2026-11-03' }));   // no limits: no question
});

test('G-20 customer card: kind, region, tax number and notes are saved, listed, edited and cleared; a foreign customer stays out of reach', async () => {
  const s = await org();
  const id = ok(await s.c.post(`${s.p}/customers`, { name: 'شركة النقل', kind: 'شركة', region: 'عدن', tax_no: '123-456', note: 'يدفع نهاية الشهر' }), 201).id;
  let c = ok(await s.c.get(`${s.p}/customers`)).find((x) => x.id === id);
  assert.deepEqual([c.kind, c.region, c.tax_no, c.note], ['شركة', 'عدن', '123-456', 'يدفع نهاية الشهر']);
  ok(await s.c.patch(`${s.p}/customers/${id}`, { region: 'لحج' }));
  c = ok(await s.c.get(`${s.p}/customers`)).find((x) => x.id === id);
  assert.deepEqual([c.kind, c.region], ['شركة', 'لحج'], 'a field left out is kept');
  ok(await s.c.patch(`${s.p}/customers/${id}`, { kind: '', note: '' }));
  c = ok(await s.c.get(`${s.p}/customers`)).find((x) => x.id === id);
  assert.deepEqual([c.kind, c.note], [null, null], 'empty clears');
  fail(await s.c.post(`${s.p}/customers`, { name: 'x', kind: 'k'.repeat(41) }), 400, 'VALIDATION');
  const o = await org();
  assert.equal((await o.c.patch(`${s.p}/customers/${id}`, { kind: 'x' })).status, 404);
});

test('G-09 a group account statement adds up every account under it, each line naming its account; a detail account is as before', async () => {
  const s = await org();
  const g = ok(await s.c.post('/api/accounts', { code: '66', type: 'expense', name_ar: 'مصاريف مجموعة', is_group: true }), 201).id;
  const sub = ok(await s.c.post('/api/accounts', { code: '660', type: 'expense', name_ar: 'مجموعة فرعية', is_group: true, parent_id: g }), 201).id;
  const a1 = ok(await s.c.post('/api/accounts', { code: '6601', type: 'expense', name_ar: 'كهرباء', parent_id: g }), 201).id;
  const a2 = ok(await s.c.post('/api/accounts', { code: '66001', type: 'expense', name_ar: 'ماء', parent_id: sub }), 201).id;
  const accts = ok(await s.c.get('/api/accounts')); const cash = accts.find((a) => a.code === '1020').id;
  for (const [acc, amt] of [[a1, 700], [a2, 300]]) { const j = ok(await s.c.post(`${s.p}/journals`, { memo: 'monthly bill', lines: [{ account_id: acc, debit: amt }, { account_id: cash, credit: amt }] }), 201); ok(await s.c.post(`/api/journals/${j.id}/post`)); }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Aden' }).format(new Date());
  const L = ok(await s.c.get(`/api/accounting/ledger?station_id=${s.sid}&account_id=${g}&from=${today}&to=${today}`));
  assert.equal(L.closing, 1000); assert.equal(L.lines.length, 2);
  assert.deepEqual(L.lines.map((l) => l.account_code).sort(), ['66001', '6601']);
  const one = ok(await s.c.get(`/api/accounting/ledger?station_id=${s.sid}&account_id=${a1}&from=${today}&to=${today}`));
  assert.equal(one.closing, 700); assert.equal(one.lines[0].account_code, undefined, 'a detail account statement keeps its shape');
  const empty = ok(await s.c.post('/api/accounts', { code: '67', type: 'expense', name_ar: 'فارغة', is_group: true }), 201).id;
  assert.equal(ok(await s.c.get(`/api/accounting/ledger?station_id=${s.sid}&account_id=${empty}&from=${today}&to=${today}`)).lines.length, 0);
});

test('G-13 month-end stock at the average cost and at the last purchase price (comparison only)', async () => {
  const s = await org();
  const fuel = ok(await s.c.post(`${s.p}/fuels`, { name: 'Gasoline', price_e4: 12_000_000, cost_e4: 10_000_000 }), 201).id;
  const tank = ok(await s.c.post(`${s.p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 1_000_000 }), 201).id;   // 1,000 L at 1,000
  ok(await s.c.post(`${s.p}/deliveries`, { tank_id: tank, quantity_ml: 1_000_000, cost_e4: 12_000_000 }), 201);   // 1,000 L at 1,200: average 1,100
  const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Aden' }).format(new Date()).slice(0, 4);
  const m = ok(await s.c.get(`${s.p}/stock/monthly?year=${year}`)).tanks.find((t) => t.tank_id === tank).months.at(-1);
  assert.equal(m.closing_ml, 2_000_000);
  assert.equal(m.closing_value, 2_200_000, 'average cost: what the books hold');
  assert.equal(m.last_cost_e4, 12_000_000); assert.equal(m.last_cost_value, 2_400_000, '2,000 L × last price 1,200');
});

test('review fixes: a voucher rate outside the range asks first and is marked in the audit; the base amount is whole-number exact; a range change is audited', async () => {
  const s = await org();
  ok(await s.c.post('/api/currencies', { code: 'USD', name_ar: 'دولار', rate_e6: 530_000_000, min_rate_e6: 500_000_000, max_rate_e6: 600_000_000 }));
  const box = ok(await s.c.post('/api/accounts', { code: '1031', type: 'asset', name_ar: 'صندوق دولار', box: 'cash', currency: 'USD' }), 201).id;
  const accts = ok(await s.c.get('/api/accounts')); const income = accts.find((a) => a.code === '4950' || a.type === 'income').id;
  const v = (rate, extra = {}) => s.c.post(`${s.p}/vouchers`, { kind: 'receipt', box_account_id: box, fc_rate_e6: rate, lines: [{ account_id: income, fc_amount: 1_005 }], ...extra });   // 10.05 USD
  const e = fail(await v(5_300_000_000), 409, 'RATE_OUT_OF_RANGE'); assert.equal(e.details.max_rate_e6, 600_000_000);
  const okv = ok(await v(5_300_000_000, { allow_out_of_range: true }), 201);
  const log = ok(await s.c.get(`${s.p}/audit`)); const row = (log.rows || log).find((a) => a.entity === 'voucher' && a.entity_id === okv.id);
  assert.match(JSON.stringify(row), /out_of_range/);
  /* 10.05 USD × 533.335 = 5,360.01675 → this station keeps whole riyals: 5,360 (whole-number conversion, half away from zero) */
  const exact = ok(await v(533_335_000), 201);
  assert.equal(ok(await s.c.get(`${s.p}/vouchers/${exact.id}`)).amount, 5_360);
  const half = ok(await s.c.post(`${s.p}/vouchers`, { kind: 'receipt', box_account_id: box, fc_rate_e6: 550_000_000, lines: [{ account_id: income, fc_amount: 1 }] }), 201);   // 0.01 × 550 = 5.5 → 6
  assert.equal(ok(await s.c.get(`${s.p}/vouchers/${half.id}`)).amount, 6);
  ok(await s.c.post('/api/currencies', { code: 'USD', name_ar: 'دولار', max_rate_e6: 700_000_000 }));
  assert.ok((ok(await s.c.get(`${s.p}/audit`)).rows || []).some((a) => a.action === 'currency.range') || JSON.stringify(ok(await s.c.get(`${s.p}/audit`))).includes('currency.range'));
});

test('review fixes: the last purchase price ignores a voided delivery', async () => {
  const s = await org();
  const fuel = ok(await s.c.post(`${s.p}/fuels`, { name: 'Gasoline', price_e4: 12_000_000, cost_e4: 10_000_000 }), 201).id;
  const tank = ok(await s.c.post(`${s.p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: 90_000_000, level_ml: 1_000_000 }), 201).id;
  ok(await s.c.post(`${s.p}/deliveries`, { tank_id: tank, quantity_ml: 1_000_000, cost_e4: 12_000_000 }), 201);
  const typo = ok(await s.c.post(`${s.p}/deliveries`, { tank_id: tank, quantity_ml: 1_000_000, cost_e4: 120_000_000 }), 201);
  ok(await s.c.post(`${s.p}/deliveries/${typo.id}/void`, { reason: 'price typed wrong' }));
  const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Aden' }).format(new Date()).slice(0, 4);
  const m = ok(await s.c.get(`${s.p}/stock/monthly?year=${year}`)).tanks.find((t) => t.tank_id === tank).months.at(-1);
  assert.equal(m.last_cost_e4, 12_000_000);
});
