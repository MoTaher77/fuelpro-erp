'use strict';
/* 0.61.2 (ADR-57): who may READ salaries, advances, payroll runs, suppliers and what is owed to them. Plain `read` — which every role
   has, a cashier included — used to be enough, while the screens already hid these pages from the roles that may not open them.
   The server now applies the screens' own «or» (SCREEN_PERMS.emp / .supp in public/app.js).
   0.62.0 (ADR-59, KI-41): the same for the three lists left over — deliveries (the stock screen), expenses (the expenses screen) and
   the cash-box list (the vouchers screen). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');

let base, server, n = 0;
test.before(async () => {
  const app = createApp({ dbPath: ':memory:', mailer: { send: async () => {} } }); server = app.server;
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => new Promise((r) => server.close(r)));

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
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Aden' }).format(new Date());
const PW = 'staff password 12';

async function station() {
  const c = client();
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO Gates', name: 'Owner', email: `g${Date.now()}-${++n}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const p = `/api/stations/${r.station_id}`;
  const emp = ok(await c.post(`${p}/employees`, { name: 'Omar', salary: 123_456 }), 201).id;
  const run = ok(await c.post(`${p}/payroll`, { month: today().slice(0, 7), lines: [{ employee_id: emp, base: 123_456 }] }), 201).id;
  const sup = ok(await c.post(`${p}/suppliers`, { name: 'Oil Co', opening_balance: 777_000 }), 201).id;
  return { c, sid: r.station_id, p, emp, run, sup };
}
async function staff(s, role) {
  const email = `${role}${Date.now()}-${++n}@ex.com`;
  const id = ok(await s.c.post('/api/users', { name: role, email, password: PW, role, station_ids: [s.sid] }), 201).id;
  const c = client(); ok(await c.post('/api/auth/login', { email, password: PW })); return { c, id };
}
const reads = (s) => ({
  payroll: [`${s.p}/employees`, `${s.p}/employees?all=1`, `${s.p}/employee-moves`, `${s.p}/payroll`, `${s.p}/payroll/${s.run}`, `${s.p}/employees/${s.emp}/statement`],
  suppliers: [`${s.p}/suppliers`, `${s.p}/suppliers/${s.sup}/statement`]
});

test('a cashier cannot read salaries, advances, payroll runs, suppliers, what is owed to them or their statements', async () => {
  const s = await station(), cashier = await staff(s, 'cashier'), r = reads(s);
  for (const p of [...r.payroll, ...r.suppliers]) assert.equal((await cashier.c.get(p)).status, 403, `cashier GET ${p}`);
  const refused = await cashier.c.get(`${s.p}/employees`);
  assert.doesNotMatch(JSON.stringify(refused.body), /123456|Omar/, 'the refusal carries no figure and no name');
  /* the owner still reads all of it */
  for (const p of [...r.payroll, ...r.suppliers]) assert.equal((await s.c.get(p)).status, 200, `owner GET ${p}`);
});

test('the roles whose screens open these pages keep reading them (the screens\' own rule: payroll.* / supplier.* / report.read)', async () => {
  const s = await station(), r = reads(s);
  /* supervisor and viewer have report.read: the screens open for them, so the server answers (ADR-57; to hide salaries from them,
     take report.read out of SCREEN_PERMS.emp and out of VIEW in src/payroll.js together). The delivery form of a supervisor needs the supplier list. */
  for (const role of ['manager', 'accountant', 'supervisor', 'viewer']) {
    const u = await staff(s, role);
    for (const p of [...r.payroll, ...r.suppliers]) assert.equal((await u.c.get(p)).status, 200, `${role} GET ${p}`);
  }
  const list = ok(await (await staff(s, 'supervisor')).c.get(`${s.p}/suppliers`));
  assert.equal(list[0].name, 'Oil Co'); assert.equal(list[0].balance, 777_000);
});

test('another organisation still gets 404, and the owner\'s per-user grants decide for a cashier', async () => {
  const s = await station(), other = await station(), cashier = await staff(s, 'cashier'), r = reads(s);
  assert.equal((await other.c.get(`${s.p}/employees`)).status, 404);
  assert.equal((await other.c.get(`${s.p}/suppliers`)).status, 404);
  /* G-18 grants work as everywhere: payroll.pay opens the payroll pages only; supplier.pay the supplier pages only */
  ok(await s.c.patch(`/api/users/${cashier.id}`, { perms: { 'payroll.pay': true } }));
  for (const p of r.payroll) assert.equal((await cashier.c.get(p)).status, 200, `granted payroll.pay: ${p}`);
  for (const p of r.suppliers) assert.equal((await cashier.c.get(p)).status, 403, `payroll.pay does not open ${p}`);
  ok(await s.c.patch(`/api/users/${cashier.id}`, { perms: { 'payroll.pay': null, 'supplier.pay': true } }));
  for (const p of r.suppliers) assert.equal((await cashier.c.get(p)).status, 200, `granted supplier.pay: ${p}`);
  for (const p of r.payroll) assert.equal((await cashier.c.get(p)).status, 403, `supplier.pay does not open ${p}`);
});

/* ---------- 0.62.0 (KI-41, ADR-59): deliveries, expenses and the cash-box list ---------- */
/* what a cashier must not read: purchase cost and supplier of every delivery, every expense with its note, the account list of the vouchers screen */
async function stockData(s) {
  const fuel = ok(await s.c.post(`${s.p}/fuels`, { name: 'Gasoline', price_e4: 5_000_000, cost_e4: 4_000_000 }), 201).id;
  const tank = ok(await s.c.post(`${s.p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 1_000_000 }), 201).id;
  ok(await s.c.post(`${s.p}/deliveries`, { tank_id: tank, quantity_ml: 1_000_000, cost_e4: 4_321_000, pay_type: 'bank', note: 'GATE-DELIVERY' }), 201);
  ok(await s.c.post(`${s.p}/expenses`, { category: 'Rent', gross: 98_765, method: 'bank', note: 'GATE-EXPENSE' }), 201);
}
const lists = (s) => ({ deliveries: `${s.p}/deliveries`, expenses: `${s.p}/expenses`, boxes: '/api/boxes' });
const status = async (u, p) => (await u.c.get(p)).status;

test('a cashier cannot read the delivery list, the expense list or the cash-box list — and the refusal carries none of their content', async () => {
  const s = await station(); await stockData(s); const cashier = await staff(s, 'cashier'), l = lists(s);
  for (const p of Object.values(l)) assert.equal(await status(cashier, p), 403, `cashier GET ${p}`);
  for (const p of [l.deliveries, l.expenses]) assert.doesNotMatch(JSON.stringify((await cashier.c.get(p)).body), /4321000|98765|GATE-/, 'no figure, no note');
  /* the owner reads all three, with their content */
  assert.match(JSON.stringify(ok(await s.c.get(l.deliveries))), /GATE-DELIVERY/);
  assert.match(JSON.stringify(ok(await s.c.get(l.expenses))), /GATE-EXPENSE/);
  assert.ok(ok(await s.c.get(l.boxes)).some((b) => b.sys === 'cash'));
});

test('each role reads exactly the lists whose screens it can open (stock: delivery.create | adjust.create | report.read; expenses: expense.create; vouchers: journal.read)', async () => {
  const s = await station(); await stockData(s); const l = lists(s);
  const want = {   // role → [deliveries, expenses, boxes]
    manager: [200, 200, 200], accountant: [200, 200, 200], supervisor: [200, 200, 403], viewer: [200, 403, 403], cashier: [403, 403, 403]
  };
  for (const [role, [d, e, b]] of Object.entries(want)) {
    const u = await staff(s, role);
    assert.deepEqual([await status(u, l.deliveries), await status(u, l.expenses), await status(u, l.boxes)], [d, e, b], role);
  }
});

test('the reports that list the cash boxes for themselves still answer a report.read holder who may not open the vouchers screen', async () => {
  const s = await station(); await stockData(s);
  for (const role of ['supervisor', 'viewer']) {
    const u = await staff(s, role);
    assert.equal(await status(u, '/api/boxes'), 403, `${role} has no business with the voucher form's list`);
    assert.equal(await status(u, `${s.p}/reports/boxes`), 200, `${role} cash-box report`);
    assert.equal(await status(u, `${s.p}/reports/daily`), 200, `${role} daily report`);
  }
});

test('the owner\'s per-user grants open one list each; another organisation still gets 404', async () => {
  const s = await station(), other = await station(); await stockData(s);
  const cashier = await staff(s, 'cashier'), l = lists(s);
  assert.equal(await status(other, l.deliveries), 404); assert.equal(await status(other, l.expenses), 404);
  const only = async (perm, open) => {
    ok(await s.c.patch(`/api/users/${cashier.id}`, { perms: { [perm]: true } }));
    for (const [k, p] of Object.entries(l)) assert.equal(await status(cashier, p), open.includes(k) ? 200 : 403, `${perm} → ${k}`);
    ok(await s.c.patch(`/api/users/${cashier.id}`, { perms: { [perm]: null } }));
  };
  await only('expense.create', ['expenses']);
  await only('delivery.create', ['deliveries']);
  await only('adjust.create', ['deliveries']);
  await only('report.read', ['deliveries']);
  await only('journal.read', ['boxes']);
  await only('voucher.create', ['boxes']);   // whoever may post a voucher needs the list of boxes to post it into
  for (const p of Object.values(l)) assert.equal(await status(cashier, p), 403, 'every grant taken back: closed again');
});
