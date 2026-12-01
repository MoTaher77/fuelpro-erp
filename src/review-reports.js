'use strict';
/* Review reports from the old system's list (docs/M7-GAP-ANALYSIS.md): voided documents for a period (G-11), quantities by
   customer and fuel (G-12) and accounts with no movement since a date (G-17). Read-only: no figure here is stored. */
const V = require('./validate');
const { bad } = require('./errors');
const S = require('./services');
const { need, station, tzToday, addDays, listStations } = S;

const period = (st, q) => {
  const to = V.date(q.to, 'to', { optional: true }) || tzToday(st.timezone), from = V.date(q.from, 'from', { optional: true }) || to.slice(0, 8) + '01';
  if (from > to) throw bad('VALIDATION', 'from must not be after to');
  if (addDays(from, 1100) < to) throw bad('VALIDATION', 'The period is too long');
  return { from, to };
};

/* every document that can be voided, with its number and the amount it booked (VAT included; payroll = the salary expense) */
const VOIDABLE = [
  /* a sale of a daily posting is voided with its posting, which is listed instead */
  ['sale', `SELECT d.id, COALESCE(d.paper_no, d.ref) ref, d.business_date date, d.gross amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM sales d WHERE d.posting_id IS NULL AND d.station_id=?`],
  ['delivery', `SELECT d.id, d.ref, d.business_date date, d.net + d.vat amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM deliveries d WHERE d.station_id=?`],
  ['expense', `SELECT d.id, NULL ref, d.business_date date, d.gross amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM expenses d WHERE d.station_id=?`],
  ['payment', `SELECT d.id, NULL ref, d.business_date date, d.amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM payments d WHERE d.station_id=?`],
  ['supplier_payment', `SELECT d.id, NULL ref, d.business_date date, d.amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM supplier_payments d WHERE d.station_id=?`],
  ['cash_move', `SELECT d.id, NULL ref, d.business_date date, d.amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM cash_moves d WHERE d.station_id=?`],
  ['transfer', `SELECT d.id, NULL ref, d.business_date date, d.value amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM transfers d WHERE (d.from_station_id=? OR d.to_station_id=?)`],
  ['voucher', `SELECT d.id, d.ref_no ref, d.business_date date, d.amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM vouchers d WHERE d.station_id=?`],
  ['employee_move', `SELECT d.id, NULL ref, d.business_date date, d.amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM employee_moves d WHERE d.station_id=?`],
  ['payroll', `SELECT d.id, d.month ref, d.business_date date, d.total_expense amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM payroll_runs d WHERE d.station_id=?`],
  ['posting', `SELECT d.id, CAST(d.no AS TEXT) ref, d.business_date date, d.amount, d.void_reason reason, d.voided_at, d.void_by, d.user_id FROM daily_postings d WHERE d.station_id=?`]
];

/** G-11: documents voided in a period (by the document's date), newest first, with the reason and who voided it; reversed manual and imported journals too. */
function voidedDocuments(db, user, sid, q) {
  need(user, 'report.read'); const st = station(db, user, sid); const { from, to } = period(st, q);
  const names = new Map(db.prepare('SELECT id, name FROM users WHERE org_id=?').all(user.org_id).map((u) => [u.id, u.name]));
  const rows = [];
  for (const [kind, sql] of VOIDABLE) {
    const args = kind === 'transfer' ? [sid, sid] : [sid];
    for (const r of db.prepare(`${sql} AND d.voided_at IS NOT NULL AND d.business_date BETWEEN ? AND ?`).all(...args, from, to))
      rows.push({ kind, id: r.id, ref: r.ref, date: r.date, amount: r.amount, reason: r.reason, voided_at: r.voided_at, voided_by: names.get(r.void_by) || null, entered_by: names.get(r.user_id) || null });
  }
  for (const j of db.prepare(`SELECT j.id, COALESCE(j.ref, j.doc_ref) ref, j.business_date date, j.memo, r.memo reason, r.posted_at voided_at, r.user_id void_by, j.user_id,
      (SELECT SUM(l.debit) FROM journal_lines l WHERE l.journal_id=j.id) amount
    FROM journals j JOIN journals r ON r.id=j.reversed_by WHERE j.org_id=? AND j.station_id=? AND j.source IN('manual','import') AND j.business_date BETWEEN ? AND ?`).all(user.org_id, sid, from, to))
    rows.push({ kind: 'journal', id: j.id, ref: j.ref, date: j.date, amount: j.amount, reason: String(j.reason || '').replace(/^Reversal: /, ''), voided_at: j.voided_at, voided_by: names.get(j.void_by) || null, entered_by: names.get(j.user_id) || null });
  rows.sort((a, b) => (b.date + b.voided_at).localeCompare(a.date + a.voided_at) || b.id - a.id);
  const by = {}; for (const r of rows) { const k = by[r.kind] || (by[r.kind] = { n: 0, amount: 0 }); k.n++; k.amount += r.amount || 0; }
  return { from, to, currency: st.currency, cur_dec: st.cur_dec, rows, by_kind: by, total: rows.reduce((s, r) => s + (r.amount || 0), 0) };
}

/** G-12: credit sales by customer and fuel (quantity and amount) for a period, with totals per customer and per fuel. */
function customerFuel(db, user, sid, q) {
  need(user, 'report.read'); const st = station(db, user, sid); const { from, to } = period(st, q);
  const cells = db.prepare(`SELECT s.customer_id, c.name customer_name, c.ref customer_ref, s.fuel_id, SUM(s.quantity_ml) qty_ml, SUM(s.gross) amount, COUNT(*) n
    FROM sales s JOIN customers c ON c.id=s.customer_id WHERE s.station_id=? AND s.voided_at IS NULL AND s.business_date BETWEEN ? AND ?
    GROUP BY s.customer_id, s.fuel_id`).all(sid, from, to);
  const fuels = db.prepare('SELECT id, name FROM fuels WHERE station_id=? ORDER BY id').all(sid).filter((f) => cells.some((c) => c.fuel_id === f.id));
  const custs = new Map();
  for (const c of cells) {
    const row = custs.get(c.customer_id) || { customer_id: c.customer_id, name: c.customer_name, ref: c.customer_ref, by_fuel: {}, qty_ml: 0, amount: 0, n: 0 };
    row.by_fuel[c.fuel_id] = { qty_ml: c.qty_ml, amount: c.amount }; row.qty_ml += c.qty_ml; row.amount += c.amount; row.n += c.n; custs.set(c.customer_id, row);
  }
  const rows = [...custs.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'ar'));
  const totals = { by_fuel: {}, qty_ml: 0, amount: 0 };
  for (const c of cells) { const t = totals.by_fuel[c.fuel_id] || (totals.by_fuel[c.fuel_id] = { qty_ml: 0, amount: 0 }); t.qty_ml += c.qty_ml; t.amount += c.amount; totals.qty_ml += c.qty_ml; totals.amount += c.amount; }
  return { from, to, currency: st.currency, cur_dec: st.cur_dec, fuels, rows, totals };
}

/** G-17: postable accounts with no posted movement after `since` (in the user's stations), with the last movement date and the balance.
    A year-close entry and a voided document (the entry and its reversal) are not movement. */
function dormantAccounts(db, user, q) {
  need(user, 'report.read');
  let sts = listStations(db, user);
  if (q.station_id) { const st = station(db, user, V.int(Number(q.station_id), 'station_id', { min: 1 })); sts = [st]; }
  if (!sts.length) return { since: null, rows: [] };
  if (new Set(sts.map((s) => s.currency)).size > 1) throw bad('MIXED_CURRENCY', 'Your stations use different currencies; choose one station', { currencies: [...new Set(sts.map((s) => s.currency))] });
  const since = V.date(q.since, 'since', { optional: true }) || addDays(tzToday(sts[0].timezone), -90);
  const ids = sts.map((s) => s.id), marks = ids.map(() => '?').join(',');
  const rows = db.prepare(`SELECT a.id, a.code, a.name_ar, a.name_en, a.type,
      (SELECT MAX(j.business_date) FROM journal_lines l JOIN journals j ON j.id=l.journal_id WHERE l.account_id=a.id AND j.status='posted' AND j.source<>'year_close' AND j.reversed_by IS NULL AND j.reversal_of IS NULL AND j.station_id IN (${marks})) last_date,
      (SELECT COALESCE(SUM(l.debit-l.credit),0) FROM journal_lines l JOIN journals j ON j.id=l.journal_id WHERE l.account_id=a.id AND j.status='posted' AND j.station_id IN (${marks})) balance
    FROM accounts a WHERE a.org_id=? AND a.is_group=0 AND a.active=1 ORDER BY a.code`).all(...ids, ...ids, user.org_id)
    .filter((r) => !r.last_date || r.last_date <= since);
  const cur = sts[0];
  return { since, currency: cur.currency, cur_dec: cur.cur_dec, rows, with_balance: rows.filter((r) => r.balance !== 0).length };
}

module.exports = { voidedDocuments, customerFuel, dormantAccounts };
