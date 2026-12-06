'use strict';
/* 0.61.3 (ADR-58): a document that costs money is created ONCE per `client_id` the client sends. Before, only sales, meter readings
   and daily postings had such a key: a payment, voucher, expense, delivery, adjustment, cash move, transfer, supplier payment, employee
   move or payroll posted twice when the reply was lost on a weak connection and the user pressed «save» again. The key, the document
   and its journal commit in one transaction (table idem_keys, migration v30). A request without `client_id` behaves as before. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/server');
const { openDb, MIGRATIONS } = require('../src/db');
const WA = require('../src/wa');

let base, server, db, n = 0, w;
test.before(async () => {
  const app = createApp({ dbPath: ':memory:', mailer: { send: async () => {} } }); server = app.server; db = app.db;
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
  w = await world();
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
const key = () => `k${Date.now().toString(36)}${(++n).toString(36)}${Math.random().toString(36).slice(2, 8)}`;   // 8–64 characters
const PW = 'staff password 12';
const month = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Aden' }).format(new Date()).slice(0, 7);
const count = (table) => db.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c;

async function world() {
  const c = client();
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO Idem', name: 'Owner', email: `i${Date.now()}-${++n}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const sid = r.station_id, p = `/api/stations/${sid}`;
  const fuel = ok(await c.post(`${p}/fuels`, { name: 'Gasoline', price_e4: 12_000_000, cost_e4: 10_800_000 }), 201).id;
  const tank = ok(await c.post(`${p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 10_000_000 }), 201).id;
  const tank2 = ok(await c.post(`${p}/tanks`, { name: 'T2', fuel_id: fuel, capacity_ml: 20_000_000, level_ml: 1_000_000 }), 201).id;
  const cust = ok(await c.post(`${p}/customers`, { name: 'DEMO Fleet', opening_balance: 900_000 }), 201).id;
  const sup = ok(await c.post(`${p}/suppliers`, { name: 'DEMO Oil', opening_balance: 900_000 }), 201).id;
  const emp = ok(await c.post(`${p}/employees`, { name: 'Omar', salary: 5_000 }), 201).id;
  ok(await c.post(`${p}/shifts`, { float_amount: 0 }), 201);
  const accts = ok(await c.get('/api/accounts')), sys = (k) => accts.find((a) => a.sys === k).id;
  return { c, sid, p, tank, tank2, cust, sup, emp, cash: sys('cash'), exp: sys('exp_power') };
}
async function staff(role, stationIds = [w.sid]) {
  const email = `${role}${Date.now()}-${++n}@ex.com`;
  ok(await w.c.post('/api/users', { name: role, email, password: PW, role, station_ids: stationIds }), 201);
  const c = client(); ok(await c.post('/api/auth/login', { email, password: PW })); return c;
}

/* one request for each kind of document: [kind, route, a fresh body, the table that holds the documents] */
const KINDS = [
  ['payment', 'payments', () => ({ customer_id: w.cust, amount: 1_000, method: 'bank' }), 'payments'],
  ['expense', 'expenses', () => ({ category: 'power', gross: 2_000, method: 'bank' }), 'expenses'],
  ['delivery', 'deliveries', () => ({ tank_id: w.tank, quantity_ml: 1_000_000, cost_e4: 12_000_000, pay_type: 'bank' }), 'deliveries'],
  ['adjustment', 'adjustments', () => ({ tank_id: w.tank, after_ml: 9_000_000, note: 'dip reading' }), 'adjustments'],
  ['cash move', 'cash-moves', () => ({ kind: 'deposit', counterpart: 'bank', amount: 5_000 }), 'cash_moves'],
  ['transfer', 'transfers', () => ({ from_tank_id: w.tank, to_tank_id: w.tank2, quantity_ml: 1_000 }), 'transfers'],
  ['supplier payment', 'supplier-payments', () => ({ supplier_id: w.sup, amount: 3_000, method: 'bank' }), 'supplier_payments'],
  ['voucher', 'vouchers', () => ({ kind: 'payment', box_account_id: w.cash, lines: [{ account_id: w.exp, amount: 700 }] }), 'vouchers'],
  ['employee move', 'employee-moves', () => ({ employee_id: w.emp, kind: 'advance', amount: 400, method: 'bank' }), 'employee_moves'],
  ['payroll', 'payroll', () => ({ month: month(), lines: [{ employee_id: w.emp, base: 5_000 }] }), 'payroll_runs']
];

for (const [name, route, body, table] of KINDS) {
  test(`${name}: the same key twice makes one document, one journal, and the second answer is the first (duplicate: true)`, async () => {
    const k = key(), b = body(), docs = count(table);
    const first = ok(await w.c.post(`${w.p}/${route}`, { ...b, client_id: k }), 201);
    assert.ok(first.id > 0 && first.duplicate === undefined);
    const journals = count('journals'), moves = count('stock_moves'), audits = count('audit');
    const second = await w.c.post(`${w.p}/${route}`, { ...b, client_id: k });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(second.body.id, first.id, 'the same document comes back');
    assert.equal(second.body.duplicate, true);
    assert.equal(count(table), docs + 1, 'one document, not two');
    assert.equal(count('journals'), journals, 'no second journal');
    assert.equal(count('stock_moves'), moves, 'no second stock move');
    assert.equal(count('audit'), audits, 'no second audit line');
  });
}

test('without client_id nothing changes: two identical requests make two documents (the old behaviour)', async () => {
  const docs = count('payments'), b = { customer_id: w.cust, amount: 1_000, method: 'bank' };
  const a = ok(await w.c.post(`${w.p}/payments`, b), 201), c2 = ok(await w.c.post(`${w.p}/payments`, b), 201);
  assert.notEqual(a.id, c2.id); assert.equal(count('payments'), docs + 2);
});

test('the same key with another body is refused (409), never guessed, and nothing is created', async () => {
  const k = key(), docs = count('payments');
  ok(await w.c.post(`${w.p}/payments`, { customer_id: w.cust, amount: 1_000, method: 'bank', client_id: k }), 201);
  const r = await w.c.post(`${w.p}/payments`, { customer_id: w.cust, amount: 2_000, method: 'bank', client_id: k });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'IDEMPOTENCY_KEY_CONFLICT');
  assert.equal(count('payments'), docs + 1);
  /* the order of the fields does not matter: it is the same request */
  const same = await w.c.post(`${w.p}/payments`, { client_id: k, method: 'bank', amount: 1_000, customer_id: w.cust });
  assert.equal(same.status, 200); assert.equal(same.body.duplicate, true);
});

test('the same key for another kind of document is refused (409)', async () => {
  const k = key();
  ok(await w.c.post(`${w.p}/expenses`, { category: 'power', gross: 2_000, method: 'bank', client_id: k }), 201);
  const r = await w.c.post(`${w.p}/payments`, { customer_id: w.cust, amount: 1_000, method: 'bank', client_id: k });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'IDEMPOTENCY_KEY_CONFLICT');
});

test('the key belongs to the user who used it: another user with the same key and body gets 409, not the first answer', async () => {
  const k = key(), b = { customer_id: w.cust, amount: 1_000, method: 'bank', client_id: k };
  ok(await w.c.post(`${w.p}/payments`, b), 201);
  const other = await staff('accountant');                                   // may create payments too
  const r = await other.post(`${w.p}/payments`, b);
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'IDEMPOTENCY_KEY_CONFLICT');
  assert.doesNotMatch(JSON.stringify(r.body), /"id":\d/, 'the first answer is not echoed to someone else');
});

test('who may not create the document cannot probe a key either: 403 before any lookup', async () => {
  const k = key(); ok(await w.c.post(`${w.p}/supplier-payments`, { supplier_id: w.sup, amount: 3_000, method: 'bank', client_id: k }), 201);
  const cashier = await staff('cashier');                                    // no supplier.pay
  const r = await cashier.post(`${w.p}/supplier-payments`, { supplier_id: w.sup, amount: 3_000, method: 'bank', client_id: k });
  assert.equal(r.status, 403);
  assert.doesNotMatch(JSON.stringify(r.body), /"id":\d|IDEMPOTENCY/, 'neither the stored answer nor the existence of the key');
});

test('a key belongs to one station: the same key at another station is a different request', async () => {
  const s2 = ok(await w.c.post('/api/stations', { name: 'B', currency: 'YER', timezone: 'Asia/Aden' }), 201).id, p2 = `/api/stations/${s2}`;
  const c2 = ok(await w.c.post(`${p2}/customers`, { name: 'DEMO Other', opening_balance: 50_000 }), 201).id;
  const k = key();
  const a = ok(await w.c.post(`${w.p}/payments`, { customer_id: w.cust, amount: 1_000, method: 'bank', client_id: k }), 201);
  const b = ok(await w.c.post(`${p2}/payments`, { customer_id: c2, amount: 1_000, method: 'bank', client_id: k }), 201);
  assert.notEqual(a.id, b.id); assert.equal(b.duplicate, undefined);
});

test('a refused attempt leaves no key behind: after the business error, the same key works with a valid body', async () => {
  const k = key(), keys = count('idem_keys'), docs = count('payments');
  const over = await w.c.post(`${w.p}/payments`, { customer_id: w.cust, amount: 99_000_000, method: 'bank', client_id: k });
  assert.equal(over.status, 409); assert.equal(over.body.error.code, 'OVERPAYMENT');
  assert.equal(count('idem_keys'), keys, 'the key was not stored');
  const bad = await w.c.post(`${w.p}/payments`, { customer_id: w.cust, amount: -5, method: 'bank', client_id: k });
  assert.equal(bad.status, 400); assert.equal(count('idem_keys'), keys);
  const good = ok(await w.c.post(`${w.p}/payments`, { customer_id: w.cust, amount: 1_000, method: 'bank', client_id: k }), 201);
  assert.equal(good.duplicate, undefined); assert.equal(count('payments'), docs + 1); assert.equal(count('idem_keys'), keys + 1);
});

test('client_id must be 8–64 characters; a wrong one creates nothing', async () => {
  const docs = count('payments');
  for (const bad of ['short', 'x'.repeat(65), 12345678, '']) {
    const r = await w.c.post(`${w.p}/payments`, { customer_id: w.cust, amount: 1_000, method: 'bank', client_id: bad });
    assert.equal(r.status, 400, `client_id ${JSON.stringify(bad)}: ${JSON.stringify(r.body)}`); assert.equal(r.body.error.code, 'VALIDATION');
  }
  assert.equal(count('payments'), docs);
});

test('the WhatsApp/Telegram message of a document is queued once: a replay does not queue it again', async (t) => {
  const spy = t.mock.method(WA, 'afterDoc', () => {});
  const k = key(), b = { customer_id: w.cust, amount: 1_000, method: 'bank', client_id: k };
  ok(await w.c.post(`${w.p}/payments`, b), 201); assert.equal(spy.mock.callCount(), 1);
  assert.equal((await w.c.post(`${w.p}/payments`, b)).status, 200); assert.equal(spy.mock.callCount(), 1, 'the replay queued nothing');
});

test('a key is remembered for 60 days, then forgotten (and the table stays small)', async () => {
  const day = 24 * 3600 * 1000, old = key(), recent = key();
  const put = db.prepare('INSERT INTO idem_keys(station_id,client_id,kind,user_id,req_hash,response,created_at) VALUES(?,?,?,?,?,?,?)');
  const uid = db.prepare('SELECT id FROM users LIMIT 1').get().id;
  put.run(w.sid, old, 'payment', uid, 'h', '{}', Date.now() - 61 * day); put.run(w.sid, recent, 'payment', uid, 'h', '{}', Date.now() - 59 * day);
  ok(await w.c.post(`${w.p}/expenses`, { category: 'power', gross: 1_000, method: 'bank', client_id: key() }), 201);
  const has = (k) => !!db.prepare('SELECT 1 x FROM idem_keys WHERE client_id=?').get(k);
  assert.equal(has(old), false, '61 days: forgotten'); assert.equal(has(recent), true, '59 days: still remembered');
});

test('the books stay balanced after all of it (integrity check)', async () => {
  const r = ok(await w.c.get('/api/accounting/integrity'));   // journals balance; stock = ledger = tank levels; receivables and payables = the parties' balances
  assert.equal(r.ok, true, JSON.stringify(r.checks.filter((c) => !c.ok)));
  assert.ok(r.checks.length >= 5, 'the checks really ran');
});

test('migration v30 is additive: a v29 database gets idem_keys and keeps everything it had', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'idem-')), 'a.db');
  let d = openDb(f);
  d.exec("INSERT INTO orgs(name) VALUES('DEMO keep me')");
  d.exec('DROP TABLE idem_keys; PRAGMA user_version=29'); d.close();
  d = openDb(f);
  assert.equal(d.prepare('PRAGMA user_version').get().user_version, MIGRATIONS.length);
  assert.ok(MIGRATIONS.length >= 30);
  assert.equal(d.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name='idem_keys'").get().c, 1);
  assert.equal(d.prepare("SELECT COUNT(*) c FROM orgs WHERE name='DEMO keep me'").get().c, 1, 'existing rows untouched');
  d.exec('PRAGMA foreign_keys=OFF');   // this empty database has no station or user: only the key's own uniqueness is under test
  assert.throws(() => { for (let i = 0; i < 2; i++) d.prepare('INSERT INTO idem_keys(station_id,client_id,kind,user_id,req_hash,response,created_at) VALUES(1,?,?,?,?,?,?)').run('same-key-1', 'payment', 1, 'h', '{}', 1); }, /UNIQUE constraint failed: idem_keys/, 'one row per (station, key)');
  d.close(); fs.rmSync(path.dirname(f), { recursive: true, force: true });
});
