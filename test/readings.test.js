'use strict';
/* Meter readings and the daily posting (0.44.0, src/readings.js, ACCOUNTING-RULES §16): readings change no balance; a posting
   books credit lines + cash rest as sales in one transaction; undoing it restores books, stock, meters and readings exactly. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');
const { openDb, pumpMachines } = require('../src/db');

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
const cid = () => 'cid-' + uniq();
const PW = 'correct horse battery';
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
const fail = (r, status, code) => { assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.error.code, code, JSON.stringify(r.body)); };
const L = (x) => x * 1000;   // litres → ml
const day = (k) => { const d = new Date(Date.now() + 3 * 3600e3); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };   // Asia/Aden

/** A station with one fuel at 1,200 YER/L (cost 1,080), a 20,000 L tank holding 10,000 L, machine 1 with two counters, two customers. */
async function station() {
  const c = client(), email = `o${uniq()}@ex.com`;
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO Org', name: 'Owner', email, password: PW, station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const sid = r.station_id, p = `/api/stations/${sid}`;
  const fuel = ok(await c.post(`${p}/fuels`, { name: 'Gasoline', price_e4: 12_000_000, cost_e4: 10_800_000 }), 201).id;
  const tank = ok(await c.post(`${p}/tanks`, { name: 'T1', fuel_id: fuel, capacity_ml: L(20_000), level_ml: L(10_000) }), 201).id;
  const p1 = ok(await c.post(`${p}/pumps`, { name: 'M1 C1', tank_id: tank, meter_ml: L(1000) }), 201).id;
  const p2 = ok(await c.post(`${p}/pumps`, { name: 'M1 C2', tank_id: tank, meter_ml: L(5000), machine_no: 1, counter_no: 2 }), 201).id;
  const c1 = ok(await c.post(`${p}/customers`, { name: 'Cust One' }), 201).id;
  const c2 = ok(await c.post(`${p}/customers`, { name: 'Cust Two' }), 201).id;
  return { c, sid, p, fuel, tank, p1, p2, c1, c2, email };
}
const integrity = async (s) => { const r = ok(await s.c.get('/api/accounting/integrity')); assert.ok(r.ok, JSON.stringify(r.checks.filter(x => !x.ok))); };
const tb = async (s) => ok(await s.c.get(`/api/accounting/trial-balance?to=${day(0)}&station_id=${s.sid}`));
const tankLevel = async (s) => ok(await s.c.get(`${s.p}/tanks`)).find(t => t.id === s.tank).level_ml;
const pumps = async (s) => Object.fromEntries(ok(await s.c.get(`${s.p}/readings/pumps`)).map(x => [x.id, x]));
const custBal = async (s, id) => ok(await s.c.get(`${s.p}/customers`)).find(x => x.id === id).balance;
const read = (s, date, lines, extra = {}) => s.c.post(`${s.p}/readings`, { client_id: cid(), date, lines, ...extra });
const post = (s, date, lines, extra = {}) => s.c.post(`${s.p}/postings`, { client_id: cid(), date, fuel_id: s.fuel, price_e4: 12_000_000, lines, ...extra });

test('pumps carry machine and counter numbers; old names give them on migration', async () => {
  const s = await station();
  const ps = await pumps(s);
  assert.deepEqual([ps[s.p1].machine_no, ps[s.p1].counter_no, ps[s.p2].machine_no, ps[s.p2].counter_no], [1, 1, 1, 2]);
  assert.equal(ps[s.p1].prev_ml, L(1000));
  fail(await s.c.patch(`${s.p}/pumps/${s.p2}`, { counter_no: 1 }), 409, 'COUNTER_TAKEN');
  ok(await s.c.patch(`${s.p}/pumps/${s.p2}`, { machine_no: 7, counter_no: 2 }));
  assert.equal((await pumps(s))[s.p2].machine_no, 7);

  const db = openDb(':memory:');   // the v20 step on pumps named as the M7 import names them
  db.exec("INSERT INTO orgs(id,name) VALUES(1,'o'); INSERT INTO stations(id,org_id,name,currency,cur_dec,timezone) VALUES(1,1,'s','YER',0,'Asia/Aden');");
  db.exec("INSERT INTO fuels(id,station_id,name) VALUES(1,1,'f'); INSERT INTO tanks(id,station_id,fuel_id,name,capacity_ml) VALUES(1,1,1,'t',1000);");
  for (const nm of ['Pump 2 — عداد 1', 'Pump 2 — عداد 2', 'Gas', 'Pump 9 — عداد 2']) db.prepare('INSERT INTO pumps(station_id,name,tank_id,fuel_id) VALUES(1,?,1,1)').run(nm);
  pumpMachines(db);
  assert.deepEqual(db.prepare('SELECT machine_no m, counter_no c FROM pumps ORDER BY id').all().map(r => [r.m, r.c]), [[1, 1], [1, 2], [2, 1], [3, 2]]);
});

test('readings: no effect on the books; rules of the old screen; the pump waits for its posting', async () => {
  const s = await station();
  const before = await tb(s), lvl = await tankLevel(s);
  fail(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1000) }]), 400, 'READING_UNCHANGED');
  fail(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(900) }]), 400, 'READING_BELOW_PREVIOUS');
  fail(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1100) }, { pump_id: s.p1, curr_ml: L(1200) }]), 400, 'DUPLICATE_COUNTER');
  fail(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1100), expected_prev_ml: L(999) }]), 409, 'METER_MISMATCH');
  fail(await read(s, day(1), [{ pump_id: s.p1, curr_ml: L(1100) }]), 400, 'FUTURE_DATE');
  const r = ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1100), expected_prev_ml: L(1000) }, { pump_id: s.p2, curr_ml: L(5050) }], { ref: 'R-1', note: 'day' }), 201);
  assert.equal(r.no, 1); assert.equal(r.status, 'pending'); assert.equal(r.lines.length, 2);
  assert.equal(r.qty_ml, L(150)); assert.equal(r.amount, 180_000);   // 150 L × 1,200
  assert.deepEqual(await tb(s), before, 'readings post nothing');
  assert.equal(await tankLevel(s), lvl, 'readings move no stock');
  assert.equal((await pumps(s))[s.p1].prev_ml, L(1100), 'the next reading starts where this one ends');
  fail(await s.c.post(`${s.p}/sales`, { client_id: cid(), pump_id: s.p1, quantity_ml: L(5) }), 409, 'READINGS_PENDING');
  fail(await s.c.post(`${s.p}/pumps/${s.p1}/meter`, { meter_ml: L(2000), note: 'fix it' }), 409, 'READINGS_PENDING');
  const again = ok(await s.c.post(`${s.p}/readings`, { client_id: 'same-client-id-1', date: day(0), lines: [{ pump_id: s.p1, curr_ml: L(1150) }] }), 201);
  assert.equal(ok(await s.c.post(`${s.p}/readings`, { client_id: 'same-client-id-1', date: day(0), lines: [{ pump_id: s.p1, curr_ml: L(1150) }] }), 201).id, again.id, 'a retried save is not a second document');
  fail(await read(s, day(-1), [{ pump_id: s.p1, curr_ml: L(1200) }]), 409, 'READING_DATE_BEFORE_LAST');
});

test('daily posting: credit lines + cash rest in one transaction; books, stock, meters and statements agree', async () => {
  const s = await station();
  ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1100) }, { pump_id: s.p2, curr_ml: L(5050) }]), 201);
  const pend = ok(await s.c.get(`${s.p}/postings/pending?date=${day(0)}`));
  assert.equal(pend.groups.length, 1); assert.equal(pend.groups[0].quantity_ml, L(150)); assert.equal(pend.groups[0].amount, 180_000);
  fail(await post(s, day(0), [{ customer_id: s.c1, quantity_ml: L(30) }, { customer_id: s.c2, quantity_ml: L(130) }]), 400, 'CREDIT_EXCEEDS_TOTAL');
  fail(await post(s, day(-1), []), 409, 'NO_PENDING_READINGS');
  const lvl = await tankLevel(s);
  const d = ok(await post(s, day(0), [{ customer_id: s.c1, quantity_ml: L(30), paper_no: '42110', note: 'card 42110' }, { customer_id: s.c2, quantity_ml: L(50) }], { ref: 'D-1' }), 201);
  assert.equal(d.quantity_ml, L(150)); assert.equal(d.credit_ml, L(80)); assert.equal(d.cash_ml, L(70));
  assert.equal(d.amount, 180_000); assert.equal(d.credit_amount, 96_000); assert.equal(d.cash_amount, 84_000);
  /* C1 30 L and C2 50 L fit counter 1 (100 L); the cash rest is 20 L on counter 1 and 50 L on counter 2 */
  assert.deepEqual(d.sales.map(x => [x.pay_type, x.pump_id === s.p1 ? 1 : 2, x.quantity_ml / 1000, x.open_ml / 1000, x.close_ml / 1000]),
    [['credit', 1, 30, 1000, 1030], ['credit', 1, 50, 1030, 1080], ['cash', 1, 20, 1080, 1100], ['cash', 2, 50, 5000, 5050]]);
  assert.equal(await custBal(s, s.c1), 36_000); assert.equal(await custBal(s, s.c2), 60_000);
  assert.equal(await tankLevel(s), lvl - L(150));
  const ps = await pumps(s); assert.equal(ps[s.p1].meter_ml, L(1100)); assert.equal(ps[s.p2].meter_ml, L(5050)); assert.equal(ps[s.p1].pending, 0);
  assert.equal(ok(await s.c.get(`${s.p}/readings`))[0].status, 'posted');
  await integrity(s);
  const t = await tb(s); assert.ok(t.balanced);
  /* the customer statement names the paper invoice; the sales register shows the posting as one bill */
  const st = ok(await s.c.get(`${s.p}/customers/${s.c1}/statement`));
  const line = st.entries.find(e => e.kind === 'sale'); assert.equal(line.doc_ref, '42110'); assert.equal(line.ref_no, String(d.no)); assert.equal(line.note, 'card 42110');
  const reg = ok(await s.c.get(`${s.p}/sales-register?from=${day(0)}&to=${day(0)}`));
  assert.equal(reg.bills.length, 1); assert.equal(reg.bills[0].qty_ml, L(150)); assert.equal(reg.bills[0].cash, 84_000); assert.equal(reg.bills[0].credit, 96_000);
  const arch = ok(await s.c.get(`${s.p}/postings?from=${day(0)}&to=${day(0)}`)); assert.equal(arch.totals.n, 1); assert.equal(arch.totals.cash_amount, 84_000);
  /* the pump is free again for the single sale form, and the next readings start at its meter */
  ok(await s.c.post(`${s.p}/sales`, { client_id: cid(), pump_id: s.p1, quantity_ml: L(5) }), 201);
  assert.equal((await pumps(s))[s.p1].prev_ml, L(1105));
});

test('a credit line larger than any counter is split; older readings are posted first; credit limit holds', async () => {
  const s = await station();
  ok(await read(s, day(-1), [{ pump_id: s.p1, curr_ml: L(1040) }, { pump_id: s.p2, curr_ml: L(5040) }]), 201);
  ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1060) }]), 201);
  fail(await post(s, day(0), []), 409, 'OLDER_READINGS_PENDING');
  ok(await s.c.patch(`${s.p}/customers/${s.c2}`, { credit_limit: 50_000 }));
  fail(await post(s, day(-1), [{ customer_id: s.c2, quantity_ml: L(60) }]), 409, 'CREDIT_LIMIT');
  const d = ok(await post(s, day(-1), [{ customer_id: s.c1, quantity_ml: L(60), paper_no: '7' }]), 201);
  assert.deepEqual(d.sales.map(x => [x.pay_type, x.pump_id === s.p1 ? 1 : 2, x.quantity_ml / 1000]), [['credit', 1, 40], ['credit', 2, 20], ['cash', 2, 20]]);
  assert.equal(await custBal(s, s.c1), 72_000);
  ok(await post(s, day(0), []), 201);   // nothing on credit: all cash
  await integrity(s);
});

test('undoing a posting restores books, stock, meters and readings exactly; then it can be posted again', async () => {
  const s = await station();
  ok(await read(s, day(-1), [{ pump_id: s.p1, curr_ml: L(1100) }, { pump_id: s.p2, curr_ml: L(5050) }]), 201);
  const before = await tb(s), lvl = await tankLevel(s);
  const d = ok(await post(s, day(-1), [{ customer_id: s.c1, quantity_ml: L(30) }]), 201);
  ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1200) }]), 201);
  const d2 = ok(await post(s, day(0), []), 201);
  fail(await s.c.post(`${s.p}/postings/${d.id}/void`, { reason: 'wrong customer' }), 409, 'LATER_SALES');
  ok(await s.c.post(`${s.p}/postings/${d2.id}/void`, { reason: 'typed wrong' }));
  ok(await s.c.post(`${s.p}/postings/${d.id}/void`, { reason: 'wrong customer' }));
  fail(await s.c.post(`${s.p}/postings/${d.id}/void`, { reason: 'again' }), 409, 'ALREADY_VOIDED');
  const after = await tb(s);
  assert.deepEqual(after.rows.map(r => [r.code, r.closing_dr - r.closing_cr]).filter(r => r[1]), before.rows.map(r => [r.code, r.closing_dr - r.closing_cr]).filter(r => r[1]), 'every balance back');
  assert.equal(await tankLevel(s), lvl); assert.equal(await custBal(s, s.c1), 0);
  const ps = await pumps(s); assert.equal(ps[s.p1].meter_ml, L(1000)); assert.equal(ps[s.p2].meter_ml, L(5000)); assert.equal(ps[s.p1].pending, 2);
  const v = ok(await s.c.get(`${s.p}/postings/${d.id}`)); assert.ok(v.voided_at); assert.equal(v.void_reason, 'wrong customer'); assert.ok(v.sales.every(x => x.voided_at));
  await integrity(s);
  const d3 = ok(await post(s, day(-1), [{ customer_id: s.c2, quantity_ml: L(30) }]), 201);
  assert.ok(d3.no > d2.no, 'numbers are never reused');
  assert.equal(await custBal(s, s.c2), 36_000);
  await integrity(s);
});

test('cancelling readings: only unposted, latest first, with a reason; the pump is then free', async () => {
  const s = await station();
  const r1 = ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1100) }]), 201);
  const r2 = ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1150) }]), 201);
  fail(await s.c.post(`${s.p}/readings/${r1.id}/cancel`, { reason: 'typo' }), 409, 'LATER_READINGS');
  fail(await s.c.post(`${s.p}/readings/${r2.id}/cancel`, {}), 400, 'VALIDATION');
  ok(await s.c.post(`${s.p}/readings/${r2.id}/cancel`, { reason: 'typo' }));
  assert.equal(ok(await s.c.get(`${s.p}/readings/${r2.id}`)).status, 'cancelled');
  ok(await post(s, day(0), []), 201);
  fail(await s.c.post(`${s.p}/readings/${r1.id}/cancel`, { reason: 'late' }), 409, 'READINGS_POSTED');
  const r3 = ok(await read(s, day(0), [{ pump_id: s.p2, curr_ml: L(5010) }]), 201);
  ok(await s.c.post(`${s.p}/readings/${r3.id}/cancel`, { reason: 'not sold' }));
  ok(await s.c.post(`${s.p}/sales`, { client_id: cid(), pump_id: s.p2, quantity_ml: L(5) }), 201);
  await integrity(s);
});

test('readings and postings: permissions and isolation', async () => {
  const s = await station(), other = await station();
  const r = ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1100) }]), 201);
  fail(await other.c.get(`${s.p}/readings/${r.id}`), 404, 'NOT_FOUND');
  fail(await other.c.post(`${other.p}/readings`, { client_id: cid(), date: day(0), lines: [{ pump_id: s.p1, curr_ml: L(1200) }] }), 404, 'NOT_FOUND');
  const viewer = client(); const vEmail = `v${uniq()}@ex.com`;
  ok(await s.c.post('/api/users', { name: 'Viewer', email: vEmail, password: PW, role: 'viewer', station_ids: [s.sid] }), 201);
  ok(await viewer.post('/api/auth/login', { email: vEmail, password: PW }));
  fail(await viewer.post(`${s.p}/readings`, { client_id: cid(), date: day(0), lines: [{ pump_id: s.p2, curr_ml: L(5010) }] }), 403, 'FORBIDDEN');
  fail(await viewer.post(`${s.p}/postings`, { client_id: cid(), date: day(0), fuel_id: s.fuel, price_e4: 12_000_000 }), 403, 'FORBIDDEN');
  assert.equal(ok(await viewer.get(`${s.p}/readings`)).length, 1, 'a viewer may look');
  const cashier = client(); const cEmail = `c${uniq()}@ex.com`;
  ok(await s.c.post('/api/users', { name: 'Cashier', email: cEmail, password: PW, role: 'cashier', station_ids: [s.sid] }), 201);
  ok(await cashier.post('/api/auth/login', { email: cEmail, password: PW }));
  fail(await cashier.post(`${s.p}/readings`, { client_id: cid(), date: day(-1), lines: [{ pump_id: s.p2, curr_ml: L(5010) }] }), 403, 'FORBIDDEN');   // an earlier day needs sale.backdate
  ok(await cashier.post(`${s.p}/readings`, { client_id: cid(), date: day(0), lines: [{ pump_id: s.p2, curr_ml: L(5010) }] }), 201);
  fail(await cashier.post(`${s.p}/readings/${r.id}/cancel`, { reason: 'mine' }), 403, 'FORBIDDEN');
});

test('review fixes: a posting sale is undone only with its posting; a void never moves a meter under readings; reserved ids; limit on booked amounts', async () => {
  const s = await station();
  ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1100) }]), 201);
  const d = ok(await post(s, day(0), [{ customer_id: s.c1, quantity_ml: L(30) }]), 201);
  fail(await s.c.post(`${s.p}/sales/${d.sales[0].id}/void`, { reason: 'one line' }), 409, 'SALE_IN_POSTING');
  /* an ordinary sale, then readings after it: voiding that sale would move the meter under the readings */
  const sale = ok(await s.c.post(`${s.p}/sales`, { client_id: cid(), pump_id: s.p2, quantity_ml: L(10) }), 201);
  ok(await read(s, day(0), [{ pump_id: s.p2, curr_ml: L(5100) }]), 201);
  fail(await s.c.post(`${s.p}/sales/${sale.id}/void`, { reason: 'typo' }), 409, 'READINGS_PENDING');
  fail(await s.c.post(`${s.p}/sales`, { client_id: 'post-1-1', pump_id: s.p1, quantity_ml: L(5) }), 400, 'VALIDATION');
  fail(await s.c.post(`${s.p}/pumps`, { name: 'dup', tank_id: s.tank, machine_no: 1, counter_no: 2 }), 409, 'COUNTER_TAKEN');
  ok(await s.c.post(`${s.p}/postings/${d.id}/void`, { reason: 'whole posting' }));
  assert.equal(ok(await s.c.get(`${s.p}/readings?status=pending`)).length, 2);
  await integrity(s);
});

test('a split credit line is checked against the limit with the amounts actually booked', async () => {
  const s = await station();
  ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: 1_000_003 }, { pump_id: s.p2, curr_ml: 5_000_004 }]), 201);
  ok(await s.c.patch(`${s.p}/customers/${s.c1}`, { credit_limit: 8 }));
  fail(await post(s, day(0), [{ customer_id: s.c1, quantity_ml: 7 }]), 409, 'CREDIT_LIMIT');   // 3 ml + 4 ml book 4 + 5 = 9 > 8
});

test('G-02 paper invoice number: a repeat for the same customer is a warning the user may override; voided and other customers do not count', async () => {
  const s = await station();
  const sale = (b) => s.c.post(`${s.p}/sales`, { client_id: cid(), pump_id: s.p1, quantity_ml: L(10), pay_type: 'credit', customer_id: s.c1, ...b });
  const first = ok(await sale({ paper_no: '5001' }), 201); assert.equal(first.paper_no, '5001');
  /* the same number for the same customer: refused with the earlier sale named, nothing booked */
  const bal = await custBal(s, s.c1);
  const r = await sale({ paper_no: '5001' }); fail(r, 409, 'DUPLICATE_PAPER_NO');
  assert.equal(r.body.error.details.sale_id, first.id); assert.equal(r.body.error.details.date, first.business_date);
  assert.equal(await custBal(s, s.c1), bal);
  /* «save anyway»: booked, and the audit trail records which sale it repeats */
  const again = ok(await sale({ paper_no: '5001', allow_duplicate_paper: true }), 201); assert.equal(again.paper_no, '5001');
  const log = ok(await s.c.get(`${s.p}/audit`)); const row = (log.rows || log).find((a) => a.action === 'sale.create' && a.entity_id === again.id);
  assert.match(JSON.stringify(row), /duplicate_paper_of/);
  /* another customer may carry the same number; a voided sale frees it; cash without a customer is never checked */
  ok(await sale({ paper_no: '5001', customer_id: s.c2 }), 201);
  ok(await sale({ paper_no: '6001' }), 201);
  const v = ok(await sale({ paper_no: '7001' }), 201); ok(await s.c.post(`${s.p}/sales/${v.id}/void`, { reason: 'typed twice' }));
  ok(await sale({ paper_no: '7001' }), 201);
  fail(await sale({ paper_no: 'x'.repeat(31) }), 400, 'VALIDATION');
  /* the sales register finds the sale by its paper number; the statement shows it */
  const reg = ok(await s.c.get(`${s.p}/sales-register?from=${day(0)}&to=${day(0)}&q=6001`)); assert.equal(reg.bills.length, 1);
  const st = ok(await s.c.get(`${s.p}/customers/${s.c1}/statement`)); assert.ok(st.entries.some((e) => e.doc_ref === '6001'));
  await integrity(s);
});

test('G-02 in the daily posting: a paper number already used, or twice in the same posting, needs «save anyway»', async () => {
  const s = await station();
  ok(await s.c.post(`${s.p}/sales`, { client_id: cid(), pump_id: s.p2, quantity_ml: L(5), pay_type: 'credit', customer_id: s.c1, paper_no: '900' }), 201);
  ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1100) }]), 201);
  const lvl = await tankLevel(s);
  const r = await post(s, day(0), [{ customer_id: s.c1, quantity_ml: L(20), paper_no: '900' }]); fail(r, 409, 'DUPLICATE_PAPER_NO');
  fail(await post(s, day(0), [{ customer_id: s.c2, quantity_ml: L(10), paper_no: '33' }, { customer_id: s.c2, quantity_ml: L(10), paper_no: '33' }]), 409, 'DUPLICATE_PAPER_NO');
  assert.equal(await tankLevel(s), lvl, 'a refused posting books nothing');
  assert.equal(ok(await s.c.get(`${s.p}/postings?from=${day(0)}&to=${day(0)}`)).totals.n, 0);
  const d = ok(await post(s, day(0), [{ customer_id: s.c1, quantity_ml: L(20), paper_no: '900' }], { allow_duplicate_paper: true }), 201);
  assert.equal(d.sales.find((x) => x.pay_type === 'credit').paper_no, '900');
  await integrity(s);
});

test('G-02 posting: a repeat inside the lines and a repeat of an earlier sale are two separate answers; the old «bill» name still lands in paper_no', async () => {
  const s = await station();
  ok(await s.c.post(`${s.p}/sales`, { client_id: cid(), pump_id: s.p2, quantity_ml: L(5), pay_type: 'credit', customer_id: s.c1, paper_no: '900' }), 201);
  ok(await read(s, day(0), [{ pump_id: s.p1, curr_ml: L(1100) }]), 201);
  const lines = [{ customer_id: s.c2, quantity_ml: L(10), paper_no: '33' }, { customer_id: s.c2, quantity_ml: L(10), paper_no: '33' }, { customer_id: s.c1, quantity_ml: L(10), bill: '900' }];
  /* accepting «33 twice» does not accept «900 already used» */
  const r = await post(s, day(0), lines, { allow_repeat_in_posting: true }); fail(r, 409, 'DUPLICATE_PAPER_NO');
  assert.equal(r.body.error.details.paper_no, '900'); assert.ok(!r.body.error.details.in_this_posting);
  const d = ok(await post(s, day(0), lines, { allow_repeat_in_posting: true, allow_duplicate_paper: true }), 201);
  assert.deepEqual(d.sales.filter((x) => x.pay_type === 'credit').map((x) => x.paper_no), ['33', '33', '900']);
  const row = ok(await s.c.get(`${s.p}/audit`)); const a = (row.rows || row).find((x) => x.action === 'posting.create');
  assert.match(JSON.stringify(a), /repeated_in_posting/); assert.match(JSON.stringify(a), /duplicate_paper_of/);
  await integrity(s);
});

test('migration v21: paper numbers typed in daily postings move to paper_no; imported station bill numbers stay in bill only', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-v21-')), f = path.join(dir, 'v.db');
  try {
    const S = require('../src/services');
    let db = openDb(f);
    const reg = S.registerOrg(db, { org_name: 'DEMO', name: 'Owner', email: 'v21@ex.com', password: PW, station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }, '127.0.0.1');
    const u = { id: reg.user_id, org_id: reg.org_id, role: 'owner' }, sid = reg.station_id;
    const fuel = S.createFuel(db, u, sid, { name: 'G', price_e4: 12_000_000, cost_e4: 10_800_000 }).id;
    const tank = S.createTank(db, u, sid, { name: 'T', fuel_id: fuel, capacity_ml: L(1000), level_ml: L(500) }).id;
    const pump = S.createPump(db, u, sid, { name: 'P', tank_id: tank, meter_ml: L(10) }).id;
    const cust = S.createCustomer(db, u, sid, { name: 'C' }).id;
    const sale = (pay) => S.createSale(db, u, sid, { client_id: cid(), pump_id: pump, quantity_ml: L(1), pay_type: pay, ...(pay === 'credit' ? { customer_id: cust } : {}) }).id;
    const posted = sale('credit'), imported = sale('credit'), cash = sale('cash');
    /* back to schema 20 (no paper_no), with what 0.44 and the importer wrote into bill */
    db.exec('DROP TABLE wa_inbound; DROP TABLE wa_settings; DROP TABLE msg_attempts; DROP TABLE tg_links; DROP TABLE wa_outbox; ALTER TABLE customers DROP COLUMN msg_off; ALTER TABLE suppliers DROP COLUMN msg_off; ALTER TABLE customers DROP COLUMN kind; ALTER TABLE customers DROP COLUMN region; ALTER TABLE customers DROP COLUMN tax_no; ALTER TABLE customers DROP COLUMN note; ALTER TABLE currencies DROP COLUMN min_rate_e6; ALTER TABLE currencies DROP COLUMN max_rate_e6; DROP INDEX sales_paper_no; ALTER TABLE sales DROP COLUMN paper_no; DROP TABLE period_closes; ALTER TABLE orgs DROP COLUMN close_start; PRAGMA user_version=20');
    const pid = db.prepare(`INSERT INTO daily_postings(station_id,client_id,no,business_date,fuel_id,price_e4,user_id) VALUES(?,?,1,'2026-11-30',?,1,?)`).run(sid, 'p-v21', fuel, u.id).lastInsertRowid;
    db.prepare('UPDATE sales SET posting_id=?, bill=? WHERE id=?').run(pid, '42110', posted);
    db.prepare('UPDATE sales SET bill=? WHERE id=?').run('952', imported);
    db.prepare('UPDATE sales SET posting_id=?, bill=? WHERE id=?').run(pid, 'X', cash);
    db.close();
    db = openDb(f);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, require('../src/db').MIGRATIONS.length);
    const got = (id) => db.prepare('SELECT bill, paper_no FROM sales WHERE id=?').get(id);
    assert.deepEqual({ ...got(posted) }, { bill: '42110', paper_no: '42110' });
    assert.deepEqual({ ...got(imported) }, { bill: '952', paper_no: null });
    assert.deepEqual({ ...got(cash) }, { bill: 'X', paper_no: null });
    db.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
