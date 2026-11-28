/* Foreign currencies (v2 phase 6): the organisation's currencies, dated exchange rates, revaluation of the accounts kept
   in a foreign currency, and the year-end closing entry. Port of v1 src/books.js (rateOn, listCurrencies, saveCurrency,
   setRate, revaluation) and src/reports.js (yearState, yearClose, yearReopen). Same rules, same postings.
   A rate is base-currency minor units' worth of ONE whole foreign unit ×10^6, as in v1 (rate_e6 = 530 000 000 → 1 USD = 530 YER). */
import { sql } from 'kysely';
import { audit, need, station } from './access.ts';
import { tx, type Ctx, type Q, type User } from './ctx.ts';
import { bad, conflict, forbidden, notFound } from './errors.ts';
import { acct, assertOpen, post, reverseSource } from './ledger.ts';
import { listStations } from './finance.ts';
import { ORG_WIDE } from './perms.ts';
import * as V from './validate.ts';

/** foreign minor units → base minor units. The same floating-point expression as v1 (books.js toBase), so both systems
    round every line identically; exact for any amount a station handles (the error is far below one minor unit). */
export const toBase = (fc: number, rate: number, curDec: number, fcDec: number) => Math.round(fc * rate * 10 ** curDec / (1e6 * 10 ** fcDec));

/** The rate in force on `date`: the latest one on or before it. */
export async function rateOn(q: Q, orgId: number, code: string, date?: string | null): Promise<number | null> {
  const r = await q.selectFrom('exchange_rates').select('rate_e6').where('org_id', '=', orgId).where('code', '=', code).where('rate_date', '<=', date || '9999-12-31')
    .orderBy('rate_date', 'desc').limit(1).executeTakeFirst();
  return r ? Number(r.rate_e6) : null;
}

export async function listCurrencies(ctx: Ctx, user: User) {
  need(user, 'read');
  const list = await ctx.db.selectFrom('currencies').selectAll().where('org_id', '=', user.org_id).orderBy('code').execute();
  const out = [];
  for (const c of list) {
    const history = (await ctx.db.selectFrom('exchange_rates').select(['rate_date', 'rate_e6']).where('org_id', '=', user.org_id).where('code', '=', c.code)
      .orderBy('rate_date', 'desc').limit(30).execute()).map((h) => ({ rate_date: h.rate_date, rate_e6: Number(h.rate_e6) }));
    const accounts = await ctx.db.selectFrom('accounts').select(['id', 'code', 'name_ar', 'name_en']).where('org_id', '=', user.org_id).where('currency', '=', c.code).orderBy('code').execute();
    out.push({ ...c, decimals: Number(c.decimals), active: Number(c.active), rate_e6: history[0]?.rate_e6 ?? null, rate_date: history[0]?.rate_date ?? null, history, accounts });
  }
  return out;
}
export async function saveCurrency(ctx: Ctx, user: User, b: Record<string, unknown>) {
  need(user, 'config.edit'); V.obj(b, 'body');
  const code = V.str(b.code, 'code', { min: 3, max: 3 }).toUpperCase(); if (!/^[A-Z]{3}$/.test(code)) throw bad('VALIDATION', 'Currency code must be 3 letters');
  const row = { name_ar: V.str(b.name_ar, 'name_ar', { max: 60 }), name_en: V.str(b.name_en || b.name_ar, 'name_en', { max: 60 }), decimals: V.int(b.decimals ?? 2, 'decimals', { min: 0, max: 3 }) };
  const rate = b.rate_e6 ? checkRate(b) : null;   // every check before the first write (ADR-40)
  return tx(ctx, async (q) => {
    await q.insertInto('currencies').values({ org_id: user.org_id, code, ...row }).onConflict((c) => c.columns(['org_id', 'code']).doUpdateSet(row)).execute();
    if (rate) await writeRate(ctx, q, user, code, rate.date, rate.rate);
    await audit(ctx, q, user, null, 'currency.save', 'currency', null, { code }); return { ok: true };
  });
}
function checkRate(b: Record<string, unknown>) {
  return { date: V.date(b.date, 'date') || new Date().toISOString().slice(0, 10), rate: V.int(b.rate_e6, 'rate_e6', { min: 1, max: 10 ** 13 }) };
}
async function writeRate(ctx: Ctx, q: Q, user: User, code: string, date: string, rate: number) {
  await q.insertInto('exchange_rates').values({ org_id: user.org_id, code, rate_date: date, rate_e6: rate, user_id: user.id, created_at: ctx.clock.now() })
    .onConflict((c) => c.columns(['org_id', 'code', 'rate_date']).doUpdateSet({ rate_e6: rate, user_id: user.id })).execute();
  await audit(ctx, q, user, null, 'currency.rate', 'currency', null, { code, date, rate_e6: rate });
}
export async function setRate(ctx: Ctx, user: User, b: Record<string, unknown>) {
  need(user, 'config.edit'); V.obj(b, 'body');
  const code = V.str(b.code, 'code', { min: 3, max: 3 }).toUpperCase();
  if (!(await ctx.db.selectFrom('currencies').select('code').where('org_id', '=', user.org_id).where('code', '=', code).executeTakeFirst())) throw notFound('Currency');
  const r = checkRate(b);
  return tx(ctx, async (q) => { await writeRate(ctx, q, user, code, r.date, r.rate); return { ok: true }; });
}

/** Foreign-currency accounts of a station: balance in the currency, book value in the base currency, and what it is worth
    at the rate of `date`. With post = true, one journal moves every difference to «فروق أسعار الصرف». */
export async function revaluation(ctx: Ctx, user: User, o: Record<string, unknown>, doPost = false) {
  need(user, doPost ? 'journal.post' : 'report.read');
  const sid = V.int(Number(o.station_id), 'station_id', { min: 1 }); const st = await station(ctx.db, user, sid);
  const date = V.date(o.date, 'date') || ctx.clock.today(st.timezone);
  const run = async (q: Q) => {
    const rows = [];
    const accts = await q.selectFrom('accounts').selectAll().where('org_id', '=', user.org_id).where('currency', 'is not', null).where('currency', '<>', st.currency).where('is_group', '=', 0).orderBy('id').execute();
    for (const a of accts) {
      const r = (await sql<{ base: number; fc: number }>`select coalesce(sum(l.debit - l.credit), 0) base,
          coalesce(sum(case when l.fc_code = ${a.currency} then (case when l.debit > 0 then l.fc_amount else -l.fc_amount end) else 0 end), 0) fc
        from journal_lines l join journals j on j.id = l.journal_id where l.account_id = ${a.id} and j.status = 'posted' and j.station_id = ${sid} and j.business_date <= ${date}`.execute(q)).rows[0];
      const cur = await q.selectFrom('currencies').select('decimals').where('org_id', '=', user.org_id).where('code', '=', a.currency!).executeTakeFirst();
      const dec = cur ? Number(cur.decimals) : 2, rate = await rateOn(q, user.org_id, a.currency!, date), fc = Number(r.fc), base = Number(r.base);
      const worth = rate ? toBase(fc, rate, st.cur_dec, dec) : null;
      rows.push({ account_id: a.id, code: a.code, name_ar: a.name_ar, name_en: a.name_en, currency: a.currency, fc_balance: fc, fc_decimals: dec, book: base, rate_e6: rate, worth, diff: worth === null ? null : worth - base });
    }
    return rows;
  };
  if (!doPost) return { date, currency: st.currency, cur_dec: st.cur_dec, rows: await run(ctx.db) };
  return tx(ctx, async (q) => {
    const rows = await run(q);
    const lines = [];
    for (const r of rows) if (r.diff) lines.push({ a: r.account_id, dr: Math.max(r.diff, 0), cr: Math.max(-r.diff, 0), memo: `${r.currency} @ ${(r.rate_e6! / 1e6)}` }, { a: 'fx', dr: Math.max(-r.diff, 0), cr: Math.max(r.diff, 0) });
    if (!lines.length) throw conflict('NOTHING_TO_POST', 'Every foreign-currency account is already at the rate of this date');
    await assertOpen(q, user.org_id, date);
    const id = await post(ctx, q, { org_id: user.org_id, station_id: sid, date, source: 'fx_reval', memo: 'تقييم العملات بتاريخ ' + date, user_id: user.id, lines, periodChecked: true });
    await audit(ctx, q, user, sid, 'fx.revalue', 'journal', id, { date }); return { id, rows };
  });
}

/* ------------------------------ year-end closing (إقفال السنة المالية) ------------------------------
   The closing entry moves each income and expense balance of the year into retained earnings, one entry per station,
   dated 31 December. Income statements leave it out so a closed year still shows its profit. */
async function yearState(ctx: Ctx, q: Q, user: User, year: number) {
  const sts = await listStations(q, user);
  const retId = await acct(q, user.org_id, 'retained'), ret = await q.selectFrom('accounts').select(['id', 'code', 'name_ar']).where('id', '=', retId).executeTakeFirstOrThrow();
  const out = [];
  for (const st of sts) {
    const rows = (await sql<{ id: number; code: string; name_ar: string; name_en: string | null; type: string; debit: number; credit: number }>`select a.id, max(a.code) code,
        max(a.name_ar) name_ar, max(a.name_en) name_en, max(a.type) as type, coalesce(sum(l.debit), 0) debit, coalesce(sum(l.credit), 0) credit
      from journal_lines l join journals j on j.id = l.journal_id join accounts a on a.id = l.account_id
      where j.org_id = ${user.org_id} and j.station_id = ${st.id} and j.status = 'posted' and j.source <> 'year_close' and j.business_date between ${`${year}-01-01`} and ${`${year}-12-31`}
        and a.type in ('income', 'expense')
      group by a.id having sum(l.debit) <> sum(l.credit) order by code`.execute(q)).rows
      .map((r) => ({ ...r, id: Number(r.id), debit: Number(r.debit), credit: Number(r.credit), balance: Number(r.debit) - Number(r.credit) }));
    const income = rows.filter((r) => r.type === 'income').reduce((s, r) => s - r.balance, 0), expense = rows.filter((r) => r.type === 'expense').reduce((s, r) => s + r.balance, 0);
    const closed = await q.selectFrom('journals').select(['id', 'business_date', 'posted_at']).where('org_id', '=', user.org_id).where('station_id', '=', st.id).where('source', '=', 'year_close')
      .where('source_id', '=', year).where('status', '=', 'posted').where('reversal_of', 'is', null).where('reversed_by', 'is', null).executeTakeFirst();
    out.push({ station_id: st.id, station_name: st.name, currency: st.currency, cur_dec: st.cur_dec, rows, income, expense, net_profit: income - expense, retained_account: ret, closed: closed || null });
  }
  return out;
}
const lockedThrough = async (q: Q, orgId: number) => (await q.selectFrom('orgs').select('locked_through').where('id', '=', orgId).executeTakeFirstOrThrow()).locked_through;
/** What the closing entry of `year` would move, per station, and whether it is already closed. */
export async function yearPreview(ctx: Ctx, user: User, b: Record<string, unknown>) {
  need(user, 'report.read'); V.obj(b, 'body');
  const year = V.int(Number(b.year), 'year', { min: 2000, max: 2100 });
  return { year, locked_through: await lockedThrough(ctx.db, user.org_id), stations: await yearState(ctx, ctx.db, user, year) };
}
export async function yearClose(ctx: Ctx, user: User, b: Record<string, unknown>) {
  need(user, 'period.lock'); V.obj(b, 'body');
  const year = V.int(Number(b.year), 'year', { min: 2000, max: 2100 });
  if (!ORG_WIDE.has(user.role)) throw forbidden('Only the owner or an administrator can close a financial year');
  const end = `${year}-12-31`;
  const first = (await listStations(ctx.db, user))[0];
  if (ctx.clock.today(first ? first.timezone : 'UTC') < end) throw bad('YEAR_NOT_ENDED', 'A year can be closed on or after 31 December');
  return tx(ctx, async (q) => {
    const sts = await yearState(ctx, q, user, year); let posted = 0;
    if (sts.some((s) => s.closed)) throw conflict('ALREADY_CLOSED', 'This year is already closed');
    const d = await q.selectFrom('journals').select(sql<number>`count(*)`.as('n')).where('org_id', '=', user.org_id).where('status', '=', 'draft').where('business_date', '<=', end).executeTakeFirstOrThrow();
    if (Number(d.n)) throw conflict('DRAFTS_PENDING', 'Post or delete draft journals in this period first', { drafts: Number(d.n) });
    if (sts.some((s) => s.rows.length)) await assertOpen(q, user.org_id, end);
    for (const s of sts) {
      if (!s.rows.length) continue;
      const lines = s.rows.map((r) => ({ a: r.id, dr: r.balance < 0 ? -r.balance : 0, cr: r.balance > 0 ? r.balance : 0, memo: 'إقفال ' + year }));
      const net = s.net_profit;
      if (net) lines.push({ a: s.retained_account.id, dr: net < 0 ? -net : 0, cr: net > 0 ? net : 0, memo: (net > 0 ? 'صافي ربح ' : 'صافي خسارة ') + year });
      const jid = await post(ctx, q, { org_id: user.org_id, station_id: s.station_id, date: end, source: 'year_close', source_id: year, user_id: user.id, memo: 'قيد إقفال السنة المالية ' + year, lines, periodChecked: true });
      await q.updateTable('journals').set({ doc_type: 'قيد إقفال', ref: 'YC' + year }).where('id', '=', jid!).execute(); posted++;
    }
    if (b.lock) { const cur = await lockedThrough(q, user.org_id); if (!cur || cur < end) await q.updateTable('orgs').set({ locked_through: end }).where('id', '=', user.org_id).execute(); }
    await audit(ctx, q, user, null, 'year.close', 'org', user.org_id, { year, stations: posted, lock: !!b.lock });
    return { year, posted, locked_through: await lockedThrough(q, user.org_id) };
  });
}
export async function yearReopen(ctx: Ctx, user: User, b: Record<string, unknown>) {
  need(user, 'period.lock'); V.obj(b, 'body');
  if (!ORG_WIDE.has(user.role)) throw forbidden('Only the owner or an administrator can reopen a financial year');
  const year = V.int(Number(b.year), 'year', { min: 2000, max: 2100 }), r = V.str(b.reason, 'reason', { min: 3, max: 200 });
  return tx(ctx, async (q) => {
    const n = await q.selectFrom('journals').select(sql<number>`count(*)`.as('n')).where('org_id', '=', user.org_id).where('source', '=', 'year_close').where('source_id', '=', year)
      .where('status', '=', 'posted').where('reversal_of', 'is', null).where('reversed_by', 'is', null).executeTakeFirstOrThrow();
    if (!Number(n.n)) throw conflict('NOT_CLOSED', 'This year is not closed');
    await assertOpen(q, user.org_id, `${year}-12-31`);
    await reverseSource(ctx, q, user.org_id, 'year_close', year, user.id, 'إلغاء إقفال ' + year + ': ' + r);
    await audit(ctx, q, user, null, 'year.reopen', 'org', user.org_id, { year, reason: r });
    return { ok: true, year };
  });
}
