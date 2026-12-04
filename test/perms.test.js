'use strict';
/* G-18 per-user grants and refusals on top of the role; G-19 past-dated documents and selling below cost. */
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
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
const PW = 'staff password 12';
async function org() {
  const c = client();
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO P', name: 'Owner', email: `p${Date.now()}-${++n}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const sid = r.station_id, p = `/api/stations/${sid}`;
  const fuel = ok(await c.post(`${p}/fuels`, { name: 'Gasoline', price_e4: 5_000_000, cost_e4: 4_000_000 }), 201).id;
  const tank = ok(await c.post(`${p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 10_000_000 }), 201).id;
  const pump = ok(await c.post(`${p}/pumps`, { name: 'P1', tank_id: tank, meter_ml: 1_000_000 }), 201).id;
  const accts = ok(await c.get('/api/accounts')); const sys = (k) => accts.find(a => a.sys === k).id;
  return { c, p, sid, fuel, tank, pump, sys };
}
async function staff(s, role, extra = {}) {
  const email = `${role}${Date.now()}-${++n}@ex.com`;
  const id = ok(await s.c.post('/api/users', { name: role, email, password: PW, role, station_ids: [s.sid], ...extra }), 201).id;
  const c = client(); ok(await c.post('/api/auth/login', { email, password: PW })); return { c, id };
}
const yesterday = () => new Date(Date.now() - 86400000 * 2).toISOString().slice(0, 10);
const sale = (s, extra) => ({ client_id: 'p-' + Date.now() + '-' + (++n), pump_id: s.pump, quantity_ml: 10_000, pay_type: 'cash', ...extra });

test('G-18: a grant and a refusal on one user win over the role, at once, and are audited; owner/admin cannot be adjusted', async () => {
  const s = await org();
  const cat = ok(await s.c.get('/api/users/perms'));
  assert.ok(cat.grantable.includes('sale.void') && cat.grantable.includes('doc.backdate') && !cat.grantable.includes('users.manage') && !cat.grantable.includes('read'));
  assert.ok(cat.roles.manager.includes('sale.belowcost') && !cat.roles.cashier.includes('sale.void'));
  const cash = await staff(s, 'cashier');
  const sold = ok(await cash.c.post(`${s.p}/sales`, sale(s)), 201);
  assert.equal((await cash.c.post(`${s.p}/sales/${sold.id}/void`, { reason: 'test void' })).status, 403);
  /* grant sale.void, refuse shift.close — the same session sees it on its next request */
  ok(await s.c.patch(`/api/users/${cash.id}`, { perms: { 'sale.void': true, 'shift.close': false } }));
  const me = ok(await cash.c.get('/api/me'));
  assert.ok(me.perms.includes('sale.void') && !me.perms.includes('shift.close') && me.perms.includes('sale.create'));
  ok(await cash.c.post(`${s.p}/sales/${sold.id}/void`, { reason: 'test void' }));
  const u = ok(await s.c.get('/api/users')).find(x => x.id === cash.id);
  assert.deepEqual(u.perms, { 'sale.void': true, 'shift.close': false });
  /* a value equal to the role's default and null both mean «follow the role» */
  ok(await s.c.patch(`/api/users/${cash.id}`, { perms: { 'sale.void': null, 'sale.create': true } }));
  assert.deepEqual(ok(await s.c.get('/api/users')).find(x => x.id === cash.id).perms, { 'shift.close': false });
  assert.equal((await cash.c.post(`${s.p}/sales/${sold.id}/void`, { reason: 'again' })).status, 403);
  /* unknown names, users.manage and adjusting an administrator are refused */
  assert.equal((await s.c.patch(`/api/users/${cash.id}`, { perms: { 'users.manage': true } })).status, 400);
  assert.equal((await s.c.patch(`/api/users/${cash.id}`, { perms: { 'sale.void': 'yes' } })).status, 400);
  const adm = await staff(s, 'admin');
  assert.equal((await s.c.patch(`/api/users/${adm.id}`, { perms: { 'sale.void': false } })).status, 400);
  /* only users.manage may adjust; nobody adjusts themselves */
  const mgr = await staff(s, 'manager');
  assert.equal((await mgr.c.patch(`/api/users/${cash.id}`, { perms: { 'sale.void': true } })).status, 403);
  assert.equal((await mgr.c.get('/api/users/perms')).status, 403);
  /* every change is in the audit with before/after */
  const log = ok(await s.c.get(`${s.p}/audit?limit=200`));
  const rows = (log.rows || log).filter(a => a.action === 'user.update' && a.entity_id === cash.id);
  assert.ok(rows.some(a => /"sale.void":\[null,true\]/.test(a.detail || a.data || JSON.stringify(a))), 'grant audited');
});

test('G-18: becoming an administrator clears own permissions; «copy permissions» takes role and grants, not stations', async () => {
  const s = await org();
  const a = await staff(s, 'supervisor', { perms: { 'sale.void': false, 'journal.read': true } });
  assert.deepEqual(ok(await s.c.get('/api/users')).find(x => x.id === a.id).perms, { 'journal.read': true, 'sale.void': false });
  const st2 = ok(await s.c.post('/api/stations', { name: 'B', currency: 'YER', timezone: 'Asia/Aden' }), 201).id;
  const b = await staff(s, 'cashier');
  ok(await s.c.patch(`/api/users/${b.id}`, { copy_from: a.id, station_ids: [st2] }));
  const ub = ok(await s.c.get('/api/users')).find(x => x.id === b.id);
  assert.equal(ub.role, 'supervisor'); assert.deepEqual(ub.perms, { 'journal.read': true, 'sale.void': false }); assert.deepEqual(ub.station_ids, [st2]);
  const c2 = await staff(s, 'viewer', { copy_from: a.id });
  const uc = ok(await s.c.get('/api/users')).find(x => x.id === c2.id);
  assert.equal(uc.role, 'supervisor'); assert.deepEqual(uc.perms, { 'journal.read': true, 'sale.void': false });
  ok(await s.c.patch(`/api/users/${a.id}`, { role: 'admin' }));
  assert.deepEqual(ok(await s.c.get('/api/users')).find(x => x.id === a.id).perms, {});
  /* a role change keeps grants that still differ and drops the ones the new role already gives */
  ok(await s.c.patch(`/api/users/${b.id}`, { role: 'manager' }));
  assert.deepEqual(ok(await s.c.get('/api/users')).find(x => x.id === b.id).perms, { 'sale.void': false });
});

test('G-19: past-dated vouchers, expenses and deliveries need doc.backdate; the owner can refuse it to one supervisor', async () => {
  const s = await org(); const d = yesterday();
  const sup = await staff(s, 'supervisor');
  ok(await sup.c.post(`${s.p}/expenses`, { category: 'power', gross: 1_000, date: d }), 201);
  ok(await s.c.patch(`/api/users/${sup.id}`, { perms: { 'doc.backdate': false } }));
  assert.equal((await sup.c.post(`${s.p}/expenses`, { category: 'power', gross: 1_000, date: d })).status, 403);
  ok(await sup.c.post(`${s.p}/expenses`, { category: 'power', gross: 1_000 }), 201);   // today is fine
  assert.equal((await sup.c.post(`${s.p}/deliveries`, { tank_id: s.tank, quantity_ml: 1_000, cost_e4: 4_000_000, pay_type: 'cash', date: d })).status, 403);
  /* an accountant may now date a voucher in the past (it used to need the sale permission); refusing it stops that */
  const acc = await staff(s, 'accountant');
  const v = { kind: 'payment', box_account_id: s.sys('cash'), lines: [{ account_id: s.sys('exp_rent'), amount: 500 }], date: d };
  ok(await s.c.post(`${s.p}/vouchers`, { kind: 'receipt', box_account_id: s.sys('cash'), lines: [{ account_id: s.sys('capital'), amount: 100_000 }] }), 201);
  ok(await acc.c.post(`${s.p}/vouchers`, v), 201);
  ok(await s.c.patch(`/api/users/${acc.id}`, { perms: { 'doc.backdate': false } }));
  assert.equal((await acc.c.post(`${s.p}/vouchers`, v)).status, 403);
});

test('G-19: a discount or a new price below the average cost warns a manager, refuses anyone without sale.belowcost', async () => {
  const s = await org();   // price 5,000/L, stock cost 4,000/L, no VAT
  /* 10 L = 5,000; a 1,500 discount sells at 3,500 < cost 4,000 */
  const r1 = await s.c.post(`${s.p}/sales`, sale(s, { discount: 1_500 }));
  assert.equal(r1.status, 409, JSON.stringify(r1.body)); assert.equal(r1.body.error.code, 'BELOW_COST'); assert.equal(r1.body.error.details.cost, 4_000);
  ok(await s.c.post(`${s.p}/sales`, sale(s, { discount: 1_500, allow_below_cost: true })), 201);
  ok(await s.c.post(`${s.p}/sales`, sale(s, { discount: 500 })), 201);   // 4,500 ≥ 4,000: no question
  const sup = await staff(s, 'supervisor');   // has sale.discount, not sale.belowcost
  const r2 = await sup.c.post(`${s.p}/sales`, sale(s, { discount: 1_500, allow_below_cost: true }));
  assert.equal(r2.status, 403); assert.equal(r2.body.error.code, 'BELOW_COST_DENIED');
  ok(await s.c.patch(`/api/users/${sup.id}`, { perms: { 'sale.belowcost': true } }));
  ok(await sup.c.post(`${s.p}/sales`, sale(s, { discount: 1_500, allow_below_cost: true })), 201);
  /* the list price: 3,500/L is under the 4,000 cost */
  const r3 = await s.c.patch(`${s.p}/fuels/${s.fuel}`, { price_e4: 3_500_000 });
  assert.equal(r3.status, 409); assert.equal(r3.body.error.code, 'BELOW_COST');
  ok(await s.c.patch(`${s.p}/fuels/${s.fuel}`, { price_e4: 3_500_000, allow_below_cost: true }));
  /* the cashier keeps selling at the list price although it is under cost: not their decision */
  const cash = await staff(s, 'cashier');
  ok(await cash.c.post(`${s.p}/sales`, sale(s)), 201);
  const log = ok(await s.c.get(`${s.p}/audit?limit=200`)); const rows = log.rows || log;
  assert.ok(rows.some(a => a.action === 'fuel.price' && /below_cost/.test(JSON.stringify(a))));
  assert.ok(rows.some(a => a.action === 'sale.create' && /below_cost/.test(JSON.stringify(a))));
});
