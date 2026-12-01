'use strict';
/* Month-end close cycle (0.47.0, src/close.js, ACCOUNTING-RULES §17): the cycle starts at a chosen month, months close in order
   after their checks, a reopen needs owner/admin and a reason and takes later months with it, December carries the year close. */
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
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}) };
}
const uniq = () => `${Date.now()}-${++n}`;
const PW = 'correct horse battery';
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
const fail = (r, status, code) => { assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.error.code, code, JSON.stringify(r.body)); return r.body.error; };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Aden' }).format(new Date());
const month = (k) => { const t = today(); const d = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1 + k, 1)); return d.toISOString().slice(0, 7); };   // k months from this one
const end = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).toISOString().slice(0, 10);

async function org() {
  const c = client(), email = `o${uniq()}@ex.com`;
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO Org', name: 'Owner', email, password: PW, station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const sid = r.station_id, p = `/api/stations/${sid}`;
  const fuel = ok(await c.post(`${p}/fuels`, { name: 'Gasoline', price_e4: 12_000_000, cost_e4: 10_800_000 }), 201).id;
  const tank = ok(await c.post(`${p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 10_000_000 }), 201).id;
  const pump = ok(await c.post(`${p}/pumps`, { name: 'P1', tank_id: tank, meter_ml: 1_000_000 }), 201).id;
  return { c, sid, p, fuel, tank, pump };
}
const sale = (s, date, qty = 100_000) => s.c.post(`${s.p}/sales`, { client_id: 'cid-' + uniq(), pump_id: s.pump, quantity_ml: qty, pay_type: 'cash', date });
async function accountant(s) {
  const a = client(), email = `acc${uniq()}@ex.com`;
  ok(await s.c.post('/api/users', { name: 'Acc', email, password: PW, role: 'accountant', station_ids: [s.sid] }), 201);
  ok(await a.post('/api/auth/login', { email, password: PW })); return a;
}
const lock = async (s) => ok(await s.c.get('/api/accounting/lock')).locked_through;

test('the cycle starts once, at a chosen month: earlier months with entries are marked closed before the cycle', async () => {
  const s = await org(), M = month(-3);
  ok(await sale(s, end(month(-4))), 201); ok(await sale(s, M + '-05'), 201);
  fail(await s.c.post('/api/accounting/close', { month: M, accept_warnings: true }), 409, 'CYCLE_NOT_STARTED');
  fail(await (await accountant(s)).post('/api/accounting/close/start', { month: M }), 403, 'FORBIDDEN');
  fail(await s.c.post('/api/accounting/close/start', { month: month(1) }), 400, 'FUTURE_DATE');
  const r = ok(await s.c.post('/api/accounting/close/start', { month: M }), 201);
  assert.equal(r.locked_through, end(month(-4))); assert.ok(r.months.includes(month(-4)));
  assert.equal(await lock(s), end(month(-4)));
  fail(await s.c.post('/api/accounting/close/start', { month: M }), 409, 'CYCLE_ALREADY_STARTED');
  const h = ok(await s.c.get('/api/accounting/closes'));
  assert.ok(h.some((x) => x.month === month(-4) && x.kind === 'before_cycle' && x.status === 'closed'));
  assert.equal(ok(await s.c.get('/api/accounting/close')).month, M, 'the next month to close');
});

test('months close in order, only after they end, with warnings confirmed; the lock follows; a second close is refused', async () => {
  const s = await org(), M = month(-3);
  ok(await sale(s, M + '-10'), 201);
  ok(await s.c.post('/api/accounting/close/start', { month: M }), 201);
  fail(await s.c.post('/api/accounting/close', { month: month(-2), accept_warnings: true }), 409, 'MONTH_OUT_OF_ORDER');
  fail(await s.c.post('/api/accounting/close', { month: month(0), accept_warnings: true }), 400, 'MONTH_NOT_ENDED');
  const st = ok(await s.c.get(`/api/accounting/close?month=${M}`));
  assert.equal(st.can_close, true, JSON.stringify(st.checks)); assert.ok(st.checks.warnings.some((w) => w.code === 'NO_STOCK_COUNT'));
  const w = fail(await s.c.post('/api/accounting/close', { month: M }), 409, 'WARNINGS_NOT_ACCEPTED'); assert.ok(w.details.warnings.length);
  const c = ok(await s.c.post('/api/accounting/close', { month: M, accept_warnings: true }), 201);
  assert.equal(c.locked_through, end(M)); assert.equal(await lock(s), end(M));
  fail(await s.c.post('/api/accounting/close', { month: M, accept_warnings: true }), 409, 'ALREADY_CLOSED');
  fail(await sale(s, M + '-20'), 409, 'PERIOD_LOCKED');
  const h = ok(await s.c.get('/api/accounting/closes')).find((x) => x.month === M);
  assert.equal(h.kind, 'cycle'); assert.equal(h.closed_by_name, 'Owner'); assert.ok(h.warnings.some((x) => x.code === 'NO_STOCK_COUNT')); assert.equal(h.has_report, true);
  assert.equal(ok(await s.c.get(`/api/accounting/close/report?month=${M}`)).month, M);
  /* the old date box: whole months only; forward closes each month with its checks */
  fail(await s.c.post('/api/accounting/lock', { through: month(-2) + '-15' }), 400, 'MONTH_END_ONLY');
  assert.equal(ok(await s.c.post('/api/accounting/lock', { through: end(month(-1)), accept_warnings: true })).locked_through, end(month(-1)));
  assert.equal(ok(await s.c.get('/api/accounting/closes')).filter((x) => x.status === 'closed' && x.kind === 'cycle').length, 3);
});

test('what stops a month: a draft journal and unposted meter readings dated in it; fixed, it closes', async () => {
  const s = await org(), M = month(-2);
  ok(await s.c.post('/api/accounting/close/start', { month: M }), 201);
  const accts = ok(await s.c.get('/api/accounts')); const A = (code) => accts.find((a) => a.code === code).id;
  const j = ok(await s.c.post(`${s.p}/journals`, { date: M + '-12', memo: 'draft', lines: [{ account_id: A('6050'), debit: 100 }, { account_id: A('1020'), credit: 100 }] }), 201);
  const rd = ok(await s.c.post(`${s.p}/readings`, { client_id: 'r-' + uniq(), date: M + '-12', lines: [{ pump_id: s.pump, curr_ml: 1_050_000 }] }), 201);
  const e = fail(await s.c.post('/api/accounting/close', { month: M, accept_warnings: true }), 409, 'CLOSE_BLOCKED');
  assert.deepEqual(e.details.blockers.map((b) => b.code).sort(), ['DRAFT_JOURNALS', 'READINGS_NOT_POSTED']);
  assert.equal(ok(await s.c.get(`/api/accounting/close?month=${M}`)).can_close, false);
  ok(await s.c.post(`/api/journals/${j.id}/post`));
  ok(await s.c.post(`${s.p}/readings/${rd.id}/cancel`, { reason: 'typed by mistake' }));
  ok(await s.c.post('/api/accounting/close', { month: M, accept_warnings: true }), 201);
});

test('a reopen needs owner/admin and a reason, takes every later month with it and moves the lock back', async () => {
  const s = await org(), M = month(-3);
  ok(await sale(s, M + '-03'), 201);
  ok(await s.c.post('/api/accounting/close/start', { month: M }), 201);
  for (const m of [M, month(-2), month(-1)]) ok(await s.c.post('/api/accounting/close', { month: m, accept_warnings: true }), 201);
  const acc = await accountant(s);
  fail(await acc.post('/api/accounting/close', { month: month(-1), accept_warnings: true }), 409, 'ALREADY_CLOSED');   // an accountant may close (it is closed already)
  fail(await acc.post('/api/accounting/reopen', { month: month(-2), reason: 'wrong price' }), 403, 'FORBIDDEN');
  fail(await s.c.post('/api/accounting/reopen', { month: month(-2) }), 400, 'VALIDATION');
  fail(await s.c.post('/api/accounting/reopen', { month: month(0), reason: 'not closed' }), 409, 'NOT_CLOSED');
  const r = ok(await s.c.post('/api/accounting/reopen', { month: month(-2), reason: 'wrong price' }));
  assert.deepEqual(r.reopened, [month(-2), month(-1)]); assert.equal(r.locked_through, end(M)); assert.equal(await lock(s), end(M));
  const h = ok(await s.c.get('/api/accounting/closes'));
  assert.ok(h.filter((x) => x.status === 'reopened').every((x) => x.reopen_reason === 'wrong price' && x.reopened_by_name === 'Owner'));
  assert.equal(ok(await s.c.get('/api/accounting/close')).month, month(-2), 'the next month to close is the reopened one');
  ok(await sale(s, month(-2) + '-08'), 201);   // open again
});

test('the month report: trading account per fuel adds up, and its cost of sales is the cost booked with the sales', async () => {
  const s = await org(), M = month(-2);
  ok(await sale(s, M + '-03', 200_000), 201); ok(await sale(s, M + '-04', 300_000), 201);
  const v = ok(await sale(s, M + '-05', 50_000), 201); ok(await s.c.post(`${s.p}/sales/${v.id}/void`, { reason: 'typed twice' }));
  ok(await s.c.post(`${s.p}/deliveries`, { tank_id: s.tank, quantity_ml: 1_000_000, cost_e4: 11_000_000, date: M + '-06' }), 201);
  const st = ok(await s.c.get(`/api/accounting/close?month=${M}`)).report.stations[0], t = st.trading[0];
  assert.equal(t.open_ml + t.purchases_ml + t.transfers_ml + t.counts_ml + t.other_ml - t.sold_ml, t.close_ml);
  assert.equal(t.open_value + t.purchases_value + t.transfers_value + t.counts_value + t.other_value - t.cost_of_sales, t.close_value);
  assert.equal(t.sold_ml, 500_000); assert.equal(t.purchases_ml, 1_000_000); assert.equal(t.sales_ml, 500_000);
  const cogsRow = st.income.rows.find((r) => r.code === '5010');   // CHART 'cogs'
  assert.ok(cogsRow); assert.equal(t.cost_of_sales, cogsRow.amount, 'trading cost of sales = cost of sales in the books');
  assert.equal(t.gross_profit, t.sales_amount - t.cost_of_sales);
  /* an empty month: no error, zero movement */
  const empty = ok(await s.c.get(`/api/accounting/close?month=${month(-1)}`)).report.stations[0];
  assert.ok(empty.trading.every((x) => x.purchases_ml === 0 && x.sold_ml === 0));
});

test('December carries the year: owner/admin only, entries posted with the close, reversed when it is reopened; a year closed on its own is not posted twice', async () => {
  const s = await org(), y = +today().slice(0, 4) - 1, D = `${y}-12`;
  ok(await sale(s, `${y}-12-10`), 201);
  ok(await s.c.post('/api/accounting/close/start', { month: D }), 201);
  const acc = await accountant(s);
  fail(await acc.post('/api/accounting/close', { month: D, accept_warnings: true }), 403, 'FORBIDDEN');
  const st = ok(await s.c.get(`/api/accounting/close?month=${D}`)); assert.ok(st.year_end && st.year_end.stations.length);
  const c = ok(await s.c.post('/api/accounting/close', { month: D, accept_warnings: true }), 201); assert.equal(c.year_close, 1);
  assert.ok(ok(await s.c.get(`/api/accounting/year-close?year=${y}`)).stations[0].closed);
  const r = ok(await s.c.post('/api/accounting/reopen', { month: D, reason: 'audit adjustment' })); assert.deepEqual(r.year_close_reversed, [y]);
  assert.equal(ok(await s.c.get(`/api/accounting/year-close?year=${y}`)).stations[0].closed, null);
  /* closed from the year screen first: December's close does not post again */
  ok(await s.c.post('/api/accounting/year-close', { year: y, lock: false }), 201);
  assert.equal(ok(await s.c.post('/api/accounting/close', { month: D, accept_warnings: true }), 201).year_close, null);
  const journals = ok(await s.c.get(`${s.p}/journals?source=year_close`)).filter((j) => !j.reversal_of && !j.reversed_by);
  assert.equal(journals.length, 1);
  const integ = ok(await s.c.get('/api/accounting/integrity')); assert.ok(integ.ok);
});
