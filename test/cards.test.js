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
