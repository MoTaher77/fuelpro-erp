'use strict';
/* 0.61.2 (ADR-57): who may READ salaries, advances, payroll runs, suppliers and what is owed to them. Plain `read` — which every role
   has, a cashier included — used to be enough, while the screens already hid these pages from the roles that may not open them.
   The server now applies the screens' own «or» (SCREEN_PERMS.emp / .supp in public/app.js). */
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
