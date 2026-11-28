/* The fixed rules, checked on both engines: integer money, one transaction per operation, derived balances,
   no edits/deletes of posted data, isolation (foreign id = 404), permissions in the core, concurrency on PostgreSQL. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { openSqlite, openPostgres, openBridge } from '@fuelpro/db';
import { nodeBridge } from './bridge-fake.ts';
import { setup, sales, shifts, reports, type Ctx, type User } from '@fuelpro/core';
import { withPgDatabase } from './pg-temp.ts';

async function station(ctx: Ctx, email: string) {
  const r = await setup.createOrg(ctx, { org_name: 'Org ' + email, name: 'Owner', email, currency: 'YER', timezone: 'Asia/Aden' });
  const u: User = { id: r.user_id, org_id: r.org_id, role: 'owner' }, sid = r.station_id;
  const f = await setup.createFuel(ctx, u, sid, { name: 'Petrol', price_e4: 5_000_000_000, cost_e4: 4_000_000_000 });
  const t = await setup.createTank(ctx, u, sid, { name: 'T', fuel_id: f.id, capacity_ml: 50_000_000, level_ml: 20_000_000 });
  const p = await setup.createPump(ctx, u, sid, { name: 'P', tank_id: t.id });
  return { u, sid, pump: p.id, tank: t.id };
}
const engines: Array<[string, (fn: (ctx: Ctx) => Promise<void>) => Promise<void>, string | false]> = [
  ['SQLite', async (fn) => { const c = await openSqlite(':memory:'); try { await fn(c); } finally { await c.close(); } }, false],
  ['SQLite bridge (desktop/phone)', async (fn) => { const c = await openBridge(nodeBridge()); try { await fn(c); } finally { await c.close(); } }, false],
  ['PostgreSQL', (fn) => withPgDatabase(process.env.V2_PG_URL!, async (url) => { const c = await openPostgres(url, { max: 12 }); try { await fn(c); } finally { await c.close(); } }),
    !process.env.V2_PG_URL && 'set V2_PG_URL to run']
];
const rejects = async (p: Promise<unknown>, re: RegExp) => { await assert.rejects(p, (e: Error) => re.test(e.message)); };

for (const [name, withDb, skip] of engines) {
  test(`${name}: posted journals and stock moves cannot be changed or deleted`, { skip }, async () => withDb(async (ctx) => {
    const s = await station(ctx, 'a@example.test');
    await sales.createSale(ctx, s.u, s.sid, { client_id: 'inv-sale-001', pump_id: s.pump, quantity_ml: 10_000 });
    const j = await ctx.db.selectFrom('journals').select('id').where('source', '=', 'sale').executeTakeFirstOrThrow();
    await rejects(ctx.db.updateTable('journal_lines').set({ debit: 1 }).where('journal_id', '=', j.id).execute(), /immutable/);
    await rejects(ctx.db.deleteFrom('journals').where('id', '=', j.id).execute(), /cannot be deleted/);
    await rejects(ctx.db.updateTable('journals').set({ business_date: '2000-01-01' }).where('id', '=', j.id).execute(), /immutable/);
    await rejects(ctx.db.updateTable('journals').set({ status: 'draft' }).where('id', '=', j.id).execute(), /un-posted/);
    await rejects(ctx.db.updateTable('stock_moves').set({ qty_ml: 1 }).execute(), /append-only/);
    await rejects(ctx.db.deleteFrom('sales').execute(), /never deleted/);
  }));
  test(`${name}: an unbalanced journal is refused by the database itself`, { skip }, async () => withDb(async (ctx) => {
    const s = await station(ctx, 'b@example.test');
    const acc = await ctx.db.selectFrom('accounts').select('id').where('org_id', '=', s.u.org_id).where('sys', '=', 'cash').executeTakeFirstOrThrow();
    const j = await ctx.db.insertInto('journals').values({ org_id: s.u.org_id, station_id: s.sid, business_date: '2026-01-01', created_at: 'x', source: 'test' }).returning('id').executeTakeFirstOrThrow();
    await ctx.db.insertInto('journal_lines').values({ journal_id: j.id, account_id: acc.id, debit: 5, credit: 0 }).execute();
    await rejects(ctx.db.updateTable('journals').set({ status: 'posted' }).where('id', '=', j.id).execute(), /not balanced/);
  }));
  test(`${name}: a failed operation leaves nothing behind (one transaction)`, { skip }, async () => withDb(async (ctx) => {
    const s = await station(ctx, 'c@example.test');
    await ctx.db.updateTable('orgs').set({ locked_through: '9999-01-01' }).where('id', '=', s.u.org_id).execute();
    const before = await ctx.db.selectFrom('stock_moves').select(sql<number>`count(*)`.as('n')).executeTakeFirstOrThrow();
    await assert.rejects(sales.createSale(ctx, s.u, s.sid, { client_id: 'locked-0001', pump_id: s.pump, quantity_ml: 1000 }), { code: 'PERIOD_LOCKED' });
    const after = await ctx.db.selectFrom('stock_moves').select(sql<number>`count(*)`.as('n')).executeTakeFirstOrThrow();
    assert.equal(Number(after.n), Number(before.n));
    assert.equal((await ctx.db.selectFrom('sales').selectAll().execute()).length, 0);
  }));
  test(`${name}: another organisation's ids are not found; permissions are checked in the core`, { skip }, async () => withDb(async (ctx) => {
    const a = await station(ctx, 'd@example.test'), b = await station(ctx, 'e@example.test');
    await assert.rejects(sales.createSale(ctx, a.u, b.sid, { client_id: 'foreign-001', pump_id: b.pump, quantity_ml: 1000 }), { status: 404 });
    await assert.rejects(sales.createSale(ctx, a.u, a.sid, { client_id: 'foreign-002', pump_id: b.pump, quantity_ml: 1000 }), { status: 404 });
    await assert.rejects(sales.listSales(ctx, a.u, b.sid), { status: 404 });
    const cashier: User = { ...a.u, role: 'cashier' };
    await assert.rejects(sales.createSale(ctx, cashier, a.sid, { client_id: 'cashier-001', pump_id: a.pump, quantity_ml: 1000 }), { status: 404 });   // not assigned to the station
    await ctx.db.insertInto('user_stations').values({ user_id: a.u.id, station_id: a.sid }).execute();
    await assert.rejects(sales.createSale(ctx, cashier, a.sid, { client_id: 'cashier-002', pump_id: a.pump, quantity_ml: 1000, discount: 5 }), { status: 403 });
    await assert.rejects(shifts.approveShift(ctx, cashier, a.sid, 1), { status: 403 });
    const ok = await sales.createSale(ctx, cashier, a.sid, { client_id: 'cashier-003', pump_id: a.pump, quantity_ml: 1000 });
    assert.equal(ok.gross, 500_000);   // 1 L at 500.000 YER, 3 stored decimals
  }));
  test(`${name}: 40 sales at once on one pump — no lost meter, stock or ledger update`, { skip }, async () => withDb(async (ctx) => {
    const s = await station(ctx, 'f@example.test');
    const n = 40, qty = 1234;
    const res = await Promise.all(Array.from({ length: n }, (_, i) =>
      sales.createSale(ctx, s.u, s.sid, { client_id: 'race-' + String(i).padStart(6, '0'), pump_id: s.pump, quantity_ml: qty })));
    // the same client_id from two devices at once is still one sale
    const twice = await Promise.all([0, 1].map(() => sales.createSale(ctx, s.u, s.sid, { client_id: 'race-dup-0001', pump_id: s.pump, quantity_ml: qty })));
    assert.equal(twice.filter((x) => 'duplicate' in x && x.duplicate).length, 1);
    const pump = await ctx.db.selectFrom('pumps').selectAll().where('id', '=', s.pump).executeTakeFirstOrThrow();
    assert.equal(pump.meter_ml, (n + 1) * qty);
    const meters = res.map((r) => [r.open_ml, r.close_ml]).sort((x, y) => x[0] - y[0]);
    meters.forEach(([o, c], i) => { assert.equal(o, i * qty); assert.equal(c, (i + 1) * qty); });
    const tank = await ctx.db.selectFrom('tanks').selectAll().where('id', '=', s.tank).executeTakeFirstOrThrow();
    assert.equal(tank.level_ml, 20_000_000 - (n + 1) * qty);
    const tb = await reports.trialBalance(ctx, s.u, s.sid);
    assert.equal(tb.reduce((t, r) => t + r.debit, 0), tb.reduce((t, r) => t + r.credit, 0));
    const inv = tb.find((r) => r.code === '1200')!;
    assert.equal(inv.debit - inv.credit, tank.value, 'inventory account = stock value');
  }));
}

/* ---------- phase 2: stock & deliveries ---------- */
import { stock } from '@fuelpro/core';
for (const [name, withDb, skip] of engines) {
  test(`${name}: deliveries, counts and transfers are never deleted; another org's tanks are not found`, { skip }, async () => withDb(async (ctx) => {
    const a = await station(ctx, 'stk-a@example.test'), b = await station(ctx, 'stk-b@example.test');
    await stock.createDelivery(ctx, a.u, a.sid, { tank_id: a.tank, quantity_ml: 1_000_000, cost_e4: 4_000_000_000 });
    await stock.createAdjustment(ctx, a.u, a.sid, { tank_id: a.tank, after_ml: 20_500_000, note: 'جرد' });
    const t2 = await setup.createTank(ctx, a.u, a.sid, { name: 'T2', fuel_id: (await ctx.db.selectFrom('tanks').select('fuel_id').where('id', '=', a.tank).executeTakeFirstOrThrow()).fuel_id, capacity_ml: 9_000_000 });
    await stock.createTransfer(ctx, a.u, a.sid, { from_tank_id: a.tank, to_tank_id: t2.id, quantity_ml: 10_000 });
    for (const t of ['deliveries', 'adjustments', 'transfers'] as const) await rejects(ctx.db.deleteFrom(t).execute(), /never deleted/);
    await assert.rejects(stock.createDelivery(ctx, a.u, a.sid, { tank_id: b.tank, quantity_ml: 1000, cost_e4: 1 }), { status: 404 });
    await assert.rejects(stock.createTransfer(ctx, a.u, a.sid, { to_station_id: b.sid, from_tank_id: a.tank, to_tank_id: b.tank, quantity_ml: 1000 }), { status: 404 });
    const cashier: User = { ...a.u, role: 'cashier' };
    await ctx.db.insertInto('user_stations').values({ user_id: a.u.id, station_id: a.sid }).execute();
    await assert.rejects(stock.createDelivery(ctx, cashier, a.sid, { tank_id: a.tank, quantity_ml: 1000, cost_e4: 1 }), { status: 403 });
    await assert.rejects(stock.createAdjustment(ctx, cashier, a.sid, { tank_id: a.tank, after_ml: 1, note: 'سرقة' }), { status: 403 });
  }));
  test(`${name}: deliveries, sales and opposite transfers at the same moment keep every tank exact`, { skip }, async () => withDb(async (ctx) => {
    const s = await station(ctx, 'stk-race@example.test');
    const fuelId = (await ctx.db.selectFrom('tanks').select('fuel_id').where('id', '=', s.tank).executeTakeFirstOrThrow()).fuel_id;
    const t2 = (await setup.createTank(ctx, s.u, s.sid, { name: 'T2', fuel_id: fuelId, capacity_ml: 40_000_000, level_ml: 10_000_000, cost_e4: 3_000_000_000 })).id;
    const jobs: Promise<unknown>[] = [];
    for (let i = 0; i < 15; i++) {
      jobs.push(stock.createDelivery(ctx, s.u, s.sid, { tank_id: s.tank, quantity_ml: 100_000, cost_e4: 4_500_000_000 }));
      jobs.push(sales.createSale(ctx, s.u, s.sid, { client_id: 'mix-race-' + String(i).padStart(4, '0'), pump_id: s.pump, quantity_ml: 50_000 }));
      jobs.push(stock.createTransfer(ctx, s.u, s.sid, { from_tank_id: s.tank, to_tank_id: t2, quantity_ml: 7_000 }));
      jobs.push(stock.createTransfer(ctx, s.u, s.sid, { from_tank_id: t2, to_tank_id: s.tank, quantity_ml: 3_000 }));
    }
    const res = await Promise.allSettled(jobs);
    assert.deepEqual(res.filter((r) => r.status === 'rejected').map((r) => String((r as PromiseRejectedResult).reason)), [], 'no deadlock, no error');
    for (const id of [s.tank, t2]) {
      const t = await ctx.db.selectFrom('tanks').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
      const m = await ctx.db.selectFrom('stock_moves').select([sql<number>`sum(qty_ml)`.as('q'), sql<number>`sum(value)`.as('v')]).where('tank_id', '=', id).executeTakeFirstOrThrow();
      assert.equal(Number(m.q), t.level_ml, 'tank level = Σ moves'); assert.equal(Number(m.v), t.value, 'tank value = Σ moves');
    }
    const t1 = await ctx.db.selectFrom('tanks').select('level_ml').where('id', '=', s.tank).executeTakeFirstOrThrow();
    assert.equal(t1.level_ml, 20_000_000 + 15 * (100_000 - 50_000 - 7_000 + 3_000));
    const tb = await reports.trialBalance(ctx, s.u, s.sid);
    assert.equal(tb.reduce((t, r) => t + r.debit, 0), tb.reduce((t, r) => t + r.credit, 0));
    const inv = tb.find((r) => r.code === '1200')!;
    const tv = await ctx.db.selectFrom('tanks').select(sql<number>`sum(value)`.as('v')).where('station_id', '=', s.sid).executeTakeFirstOrThrow();
    assert.equal(inv.debit - inv.credit, Number(tv.v), 'inventory account = value of all tanks');
  }));
}

/* ---------- phase 3: customers, suppliers & collections ---------- */
import { parties } from '@fuelpro/core';
for (const [name, withDb, skip] of engines) {
  test(`${name}: payments are never deleted; other orgs' customers are not found; a cashier collects but cannot void`, { skip }, async () => withDb(async (ctx) => {
    const a = await station(ctx, 'pty-a@example.test'), b = await station(ctx, 'pty-b@example.test');
    const c = (await setup.createCustomer(ctx, a.u, a.sid, { name: 'C', opening_balance: 1_000_000 })).id;
    const cb = (await setup.createCustomer(ctx, b.u, b.sid, { name: 'CB', opening_balance: 1_000_000 })).id;
    const sup = (await stock.createSupplier(ctx, a.u, a.sid, { name: 'S', opening_balance: 500_000 })).id;
    const p = await parties.createPayment(ctx, a.u, a.sid, { customer_id: c, amount: 1000, method: 'bank' });
    await parties.supplierPayment(ctx, a.u, a.sid, { supplier_id: sup, amount: 1000 });
    for (const t of ['payments', 'supplier_payments'] as const) await rejects(ctx.db.deleteFrom(t).execute(), /never deleted/);
    await assert.rejects(parties.createPayment(ctx, a.u, a.sid, { customer_id: cb, amount: 1000, method: 'bank' }), { status: 404 });
    await assert.rejects(parties.customerStatement(ctx, a.u, a.sid, cb), { status: 404 });
    await assert.rejects(parties.customerStatement(ctx, a.u, b.sid, cb), { status: 404 });
    const cashier: User = { ...a.u, role: 'cashier' };
    await ctx.db.insertInto('user_stations').values({ user_id: a.u.id, station_id: a.sid }).execute();
    await parties.createPayment(ctx, cashier, a.sid, { customer_id: c, amount: 500, method: 'bank' });
    await assert.rejects(parties.voidPayment(ctx, cashier, a.sid, p.id, 'خطأ في الإدخال'), { status: 403 });
    await assert.rejects(parties.supplierPayment(ctx, cashier, a.sid, { supplier_id: sup, amount: 1 }), { status: 403 });
    const st = await parties.customerStatement(ctx, a.u, a.sid, c);
    assert.equal(st.balance, 1_000_000 - 1000 - 500);
    assert.equal(st.balance, (await ctx.db.selectFrom('journal_lines as l').innerJoin('journals as j', 'j.id', 'l.journal_id')
      .select(sql<number>`sum(l.debit - l.credit)`.as('v')).where('l.party_type', '=', 'customer').where('l.party_id', '=', c).where('j.status', '=', 'posted').executeTakeFirstOrThrow()).v, 'statement = ledger');
  }));
  test(`${name}: 20 payments at once can never take a customer below zero`, { skip }, async () => withDb(async (ctx) => {
    const s = await station(ctx, 'pty-race@example.test');
    const c = (await setup.createCustomer(ctx, s.u, s.sid, { name: 'C', opening_balance: 100_000 })).id;
    const res = await Promise.allSettled(Array.from({ length: 20 }, () => parties.createPayment(ctx, s.u, s.sid, { customer_id: c, amount: 7_000, method: 'bank' })));
    const ok = res.filter((r) => r.status === 'fulfilled').length;
    const why = res.filter((r) => r.status === 'rejected').map((r) => (r as PromiseRejectedResult).reason.code);
    assert.equal(ok, 14, 'exactly floor(100000 / 7000) payments go through'); assert.ok(why.every((w) => w === 'OVERPAYMENT'), why.join());
    const st = await parties.customerStatement(ctx, s.u, s.sid, c);
    assert.equal(st.balance, 100_000 - 14 * 7_000);
  }));
}

/* ---------- phase 4: finance ---------- */
import { finance } from '@fuelpro/core';
for (const [name, withDb, skip] of engines) {
  test(`${name}: finance documents are never deleted; drafts count nowhere until posted; foreign accounts are not found`, { skip }, async () => withDb(async (ctx) => {
    const a = await station(ctx, 'fin-a@example.test'), b = await station(ctx, 'fin-b@example.test');
    const acc = async (u: User, k: string) => (await ctx.db.selectFrom('accounts').select('id').where('org_id', '=', u.org_id).where('sys', '=', k).executeTakeFirstOrThrow()).id;
    await finance.createExpense(ctx, a.u, a.sid, { category: 'power', gross: 1000, method: 'bank' });
    await finance.createVoucher(ctx, a.u, a.sid, { kind: 'payment', box_account_id: await acc(a.u, 'bank'), lines: [{ account_id: await acc(a.u, 'exp_rent'), amount: 500 }] });
    await finance.createVoucher(ctx, a.u, a.sid, { kind: 'payment', box_account_id: await acc(a.u, 'cash'), lines: [{ account_id: await acc(a.u, 'exp_rent'), amount: 1 }] }).catch(() => null);
    for (const t of ['expenses', 'vouchers', 'voucher_lines'] as const) await rejects(ctx.db.deleteFrom(t).execute(), /never deleted/);
    // a draft is invisible to every balance, and can be deleted; once posted it cannot
    const tb0 = await finance.trialBalanceOrg(ctx, a.u, { to: '9999-12-31', station_id: a.sid });
    const d = await finance.createJournal(ctx, a.u, a.sid, { memo: 'مسودة', lines: [{ account_id: await acc(a.u, 'exp_other'), debit: 7 }, { account_id: await acc(a.u, 'bank'), credit: 7 }] });
    assert.deepEqual((await finance.trialBalanceOrg(ctx, a.u, { to: '9999-12-31', station_id: a.sid })).totals, tb0.totals, 'a draft changes no balance');
    await finance.postJournal(ctx, a.u, d.id!);
    await assert.rejects(finance.deleteDraft(ctx, a.u, d.id!), { code: 'NOT_DRAFT' });
    await rejects(ctx.db.deleteFrom('journals').where('id', '=', d.id!).execute(), /cannot be deleted/);
    // isolation: another organisation's accounts, boxes and journals are «not found»
    await assert.rejects(finance.createVoucher(ctx, a.u, a.sid, { kind: 'payment', box_account_id: await acc(b.u, 'bank'), lines: [{ account_id: await acc(a.u, 'exp_rent'), amount: 1 }] }), { code: 'NOT_A_BOX' });
    await assert.rejects(finance.createJournal(ctx, a.u, a.sid, { memo: 'حساب غريب', lines: [{ account_id: await acc(b.u, 'exp_other'), debit: 1 }, { account_id: await acc(a.u, 'bank'), credit: 1 }] }), { status: 404 });
    await assert.rejects(finance.getJournal(ctx, b.u, d.id!), { status: 404 });
    await assert.rejects(finance.accountLedger(ctx, b.u, { account_id: await acc(a.u, 'bank'), to: '9999-12-31' }), { status: 404 });
    // permissions in the core
    const cashier: User = { ...a.u, role: 'cashier' };
    await ctx.db.insertInto('user_stations').values({ user_id: a.u.id, station_id: a.sid }).execute();
    await assert.rejects(finance.createVoucher(ctx, cashier, a.sid, { kind: 'receipt', box_account_id: await acc(a.u, 'bank'), lines: [{ account_id: await acc(a.u, 'capital'), amount: 1 }] }), { status: 403 });
    await assert.rejects(finance.createJournal(ctx, cashier, a.sid, { memo: 'كاشير', lines: [] }), { status: 403 });
    await assert.rejects(finance.lockPeriod(ctx, { ...a.u, role: 'accountant' }, { through: null }), { status: 403 });
    const tb = await finance.trialBalanceOrg(ctx, a.u, { to: '9999-12-31', station_id: a.sid });
    assert.equal(tb.balanced, true);
  }));
  test(`${name}: 10 withdrawals at once never take more than the drawer holds`, { skip }, async () => withDb(async (ctx) => {
    const s = await station(ctx, 'fin-race@example.test');
    await shifts.openShiftCmd(ctx, s.u, s.sid, { float_amount: 100_000 });
    const res = await Promise.allSettled(Array.from({ length: 10 }, () => finance.cashMove(ctx, s.u, s.sid, { kind: 'withdrawal', counterpart: 'bank', amount: 30_000 })));
    const ok = res.filter((r) => r.status === 'fulfilled').length;
    assert.equal(ok, 3, 'floor(100000 / 30000) withdrawals');
    assert.ok(res.filter((r) => r.status === 'rejected').every((r) => (r as PromiseRejectedResult).reason.code === 'CASH_INSUFFICIENT'));
    const cur = await shifts.currentShift(ctx, s.u, s.sid);
    assert.equal(cur!.totals.expected_cash, 10_000);
  }));
}

/* ---------- phase 5: financial reports ---------- */
import { statements } from '@fuelpro/core';
for (const [name, withDb, skip] of engines) {
  test(`${name}: reports read only, stay inside the org, and are checked in the core`, { skip }, async () => withDb(async (ctx) => {
    const a = await station(ctx, 'r1@example.test'), b = await station(ctx, 'r2@example.test');
    for (let i = 0; i < 5; i++) await sales.createSale(ctx, a.u, a.sid, { client_id: `rep-inv-a-${i}`, pump_id: a.pump, quantity_ml: 10_000 + i });
    await sales.createSale(ctx, b.u, b.sid, { client_id: 'rep-inv-b-0', pump_id: b.pump, quantity_ml: 99_000 });
    const today = ctx.clock.today('Asia/Aden');
    const count = async () => (await sql<{ n: number }>`select (select count(*) from journals) + (select count(*) from journal_lines) + (select count(*) from stock_moves) + (select count(*) from audit) as n`.execute(ctx.db)).rows[0].n;
    const before = Number(await count());
    const is = await statements.incomeStatement(ctx, a.u, { to: today });
    const bs = await statements.balanceSheet(ctx, a.u, { as_of: today });
    const cf = await statements.cashFlow(ctx, a.u, { to: today });
    await statements.dailyReport(ctx, a.u, a.sid, {}); await statements.boxReport(ctx, a.u, a.sid, {}); await statements.collections(ctx, a.u, a.sid, {});
    await statements.meterSheet(ctx, a.u, a.sid, {}); await statements.profitByMonth(ctx, a.u, { station_id: a.sid });
    assert.equal(Number(await count()), before, 'a report writes nothing');
    // org a's books only: org b's 99 litres never show
    const salesA = await ctx.db.selectFrom('sales').select(sql<number>`sum(gross)`.as('g')).where('station_id', '=', a.sid).executeTakeFirstOrThrow();
    assert.equal(is.revenue, Number(salesA.g), 'revenue = this org\'s sales (no VAT configured)');
    assert.ok(bs.balanced && cf.reconciled);
    assert.equal(cf.net_change, Number(salesA.g), 'cash sales reach the drawer');
    await assert.rejects(statements.dailyReport(ctx, a.u, b.sid, {}), { status: 404 });
    await assert.rejects(statements.incomeStatement(ctx, a.u, { to: today, station_id: b.sid }), { status: 404 });
    await assert.rejects(statements.profitByMonth(ctx, a.u, { station_id: b.sid }), { status: 404 });
    // a cashier sees no reports; a viewer does; only config.edit changes the letterhead
    await assert.rejects(statements.incomeStatement(ctx, { ...a.u, role: 'cashier' }, { to: today }), { status: 403 });
    await assert.rejects(statements.dailyReport(ctx, { ...a.u, role: 'cashier' }, a.sid, {}), { status: 403 });
    await assert.rejects(statements.setBrand(ctx, { ...a.u, role: 'accountant' }, { name: 'x' }), { status: 403 });
    await statements.setBrand(ctx, a.u, { name: 'ترويسة أ' });
    assert.equal((await statements.getBrand(ctx, b.u)).name, 'Org r2@example.test', 'a letterhead belongs to one org');
    assert.equal((await statements.getBrand(ctx, a.u)).name, 'ترويسة أ');
  }));
}

/* ---------- phase 6: foreign currencies & the year-end close ---------- */
import { currencies, finance as fin } from '@fuelpro/core';
for (const [name, withDb, skip] of engines) {
  test(`${name}: currencies stay inside the org; revaluation leaves nothing to revalue; only the owner closes a year`, { skip }, async () => withDb(async (ctx) => {
    const a = await station(ctx, 'c1@example.test'), b = await station(ctx, 'c2@example.test');
    await currencies.saveCurrency(ctx, a.u, { code: 'USD', name_ar: 'دولار', rate_e6: 530_000_000, date: '2026-01-01' });
    await assert.rejects(currencies.setRate(ctx, b.u, { code: 'USD', rate_e6: 1 }), { status: 404 });                       // org b has no USD
    assert.equal((await currencies.listCurrencies(ctx, b.u)).length, 0);
    await assert.rejects(fin.createAccount(ctx, b.u, { code: '1040', type: 'asset', name_ar: 'x', box: 'cash', currency: 'USD' }), { status: 404 });
    await assert.rejects(currencies.setRate(ctx, { ...a.u, role: 'cashier' }, { code: 'USD', rate_e6: 1 }), { status: 403 });
    const box = (await fin.createAccount(ctx, a.u, { code: '1040', type: 'asset', name_ar: 'صندوق الدولار', box: 'cash', currency: 'USD' })).id;
    const cap = (await fin.listAccounts(ctx, a.u)).find((x) => x.sys === 'capital')!.id;
    const v = await fin.createVoucher(ctx, a.u, a.sid, { kind: 'receipt', box_account_id: box, lines: [{ account_id: cap, fc_amount: 12_345 }] });
    assert.equal(v.amount, Math.round(12_345 * 530_000_000 / (1e6 * 100)));                                                // 123.45 USD × 530 = 65,428.5 → 65,429 YER (cur_dec 0)
    const fcSum = await ctx.db.selectFrom('journal_lines').select(sql<number>`sum(case when debit > 0 then fc_amount else -fc_amount end)`.as('v')).where('account_id', '=', box).executeTakeFirstOrThrow();
    assert.equal(Number(fcSum.v), 12_345, 'the box holds the dollars received');
    await currencies.setRate(ctx, a.u, { code: 'USD', rate_e6: 545_000_000 });
    const r = await currencies.revaluation(ctx, a.u, { station_id: a.sid }, true);
    assert.ok(r.rows[0].diff! > 0);
    const after = await currencies.revaluation(ctx, a.u, { station_id: a.sid });
    assert.equal(after.rows[0].diff, 0, 'after posting, the book value is the value at today\'s rate');
    await assert.rejects(currencies.revaluation(ctx, a.u, { station_id: a.sid }, true), { code: 'NOTHING_TO_POST' });
    await assert.rejects(currencies.revaluation(ctx, a.u, { station_id: b.sid }), { status: 404 });
    // year close: an accountant may preview but not close; the closing entry zeroes income and expense into retained earnings
    const last = Number(ctx.clock.today('Asia/Aden').slice(0, 4)) - 1;
    await sales.createSale(ctx, a.u, a.sid, { client_id: 'yc-sale-0001', pump_id: a.pump, quantity_ml: 10_000, date: `${last}-12-30` });
    await currencies.yearPreview(ctx, { ...a.u, role: 'accountant' }, { year: last });
    await assert.rejects(currencies.yearClose(ctx, { ...a.u, role: 'accountant' }, { year: last }), { status: 403 });
    await currencies.yearClose(ctx, a.u, { year: last });
    const pl = await ctx.db.selectFrom('journal_lines as l').innerJoin('journals as j', 'j.id', 'l.journal_id').innerJoin('accounts as ac', 'ac.id', 'l.account_id')
      .select(sql<number>`coalesce(sum(l.debit - l.credit), 0)`.as('v')).where('j.station_id', '=', a.sid).where('j.status', '=', 'posted')
      .where('j.business_date', '<=', `${last}-12-31`).where('ac.type', 'in', ['income', 'expense']).executeTakeFirstOrThrow();
    assert.equal(Number(pl.v), 0, 'income and expense are zero after the close');
    assert.equal((await currencies.yearPreview(ctx, b.u, { year: last })).stations[0].rows.length, 0, 'org b sees only its own (empty) year');
  }));
}

/* ---------- phase 7: users & sign-in ---------- */
import { auth, setup as setup7 } from '@fuelpro/core';
import { createRequire as cr7 } from 'node:module';
const TOTP7 = cr7(import.meta.url)('../../src/totp.js');
for (const [name, withDb, skip] of engines) {
  test(`${name}: sessions are stored hashed, expire, end with the user; users stay inside the org; a TOTP code works once`, { skip }, async () => withDb(async (ctx) => {
    auth.resetThrottles();
    const pw = 'Owner-pass-' + Math.random().toString(36).slice(2), em = (k: string) => `${k}-${name.length}@example.test`;
    const a = await setup7.createOrg(ctx, { org_name: 'A', name: 'A', email: em('a'), currency: 'YER', timezone: 'Asia/Aden', password: pw });
    const b = await setup7.createOrg(ctx, { org_name: 'B', name: 'B', email: em('b'), currency: 'YER', timezone: 'Asia/Aden', password: pw });
    const ta = (await auth.login(ctx, { email: em('a'), password: pw }, '1.1.1.1', null)).token;
    const ua = await auth.loadSession(ctx, ta);
    const row = await ctx.db.selectFrom('sessions').select('id').executeTakeFirstOrThrow();
    assert.notEqual(row.id, ta, 'the token itself is never stored'); assert.equal(row.id.length, 64);
    // another organisation's users are not found
    const ub = (await auth.listUsers(ctx, { id: b.user_id, org_id: b.org_id, role: 'owner' }))[0];
    await assert.rejects(auth.updateUser(ctx, ua, ub.id, { name: 'x' }), { status: 404 });
    await assert.rejects(auth.signOutUser(ctx, ua, ub.id), { status: 404 });
    assert.deepEqual((await auth.listUsers(ctx, ua)).map((u) => u.id), [a.user_id]);
    await assert.rejects(auth.loginHistory(ctx, ua, { user_id: ub.id }), { status: 404 });
    // a disabled user's open session stops working at once; an idle or a week-old session ends
    const c = await auth.createUser(ctx, ua, { email: em('c'), name: 'C', role: 'cashier', station_ids: [a.station_id], password: pw });
    const tc = (await auth.login(ctx, { email: em('c'), password: pw }, '1.1.1.1', null)).token;
    await assert.rejects(auth.listUsers(ctx, await auth.loadSession(ctx, tc)), { status: 403 });
    await ctx.db.updateTable('users').set({ active: 0 }).where('id', '=', c.id).execute();
    await assert.rejects(auth.loadSession(ctx, tc), { status: 401 });
    await ctx.db.updateTable('sessions').set({ expires_at: Date.now() - 1 }).execute();
    await assert.rejects(auth.loadSession(ctx, ta), { status: 401 });
    const t2 = (await auth.login(ctx, { email: em('a'), password: pw }, '1.1.1.1', null)).token;
    await ctx.db.updateTable('sessions').set({ created_at: Date.now() - 8 * 864e5 }).execute();
    await assert.rejects(auth.loadSession(ctx, t2), { status: 401 });
    // two-factor: two sign-ins racing with the same code — only one wins
    const t3 = (await auth.login(ctx, { email: em('a'), password: pw }, '1.1.1.1', null)).token, u3 = await auth.loadSession(ctx, t3);
    const key = TOTP7.b32decode((await auth.twoFactorSetup(ctx, u3, { password: pw })).secret);
    // a code from the previous 30-second step turns 2FA on; the current one is then still unused
    await auth.twoFactorEnable(ctx, u3, { code: TOTP7.totp(key, Date.now() - 30_000) });
    const code = TOTP7.totp(key);
    const r = await Promise.allSettled([1, 2].map(() => auth.login(ctx, { email: em('a'), password: pw, code }, '1.1.1.2', null)));
    assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1, 'one code, one sign-in');
  }));
}
