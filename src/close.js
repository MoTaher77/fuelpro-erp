'use strict';
/* Month-end close cycle (docs/superpowers/specs/2026-12-01-month-close-design.md, ACCOUNTING-RULES §17).
   The lock stays one date per organisation (orgs.locked_through, the only thing L.assertOpen reads); this module decides when
   it may move: months close in order after checks, with a record in period_closes and the month report kept with it; a month
   reopens only with a written reason, taking every later month with it. December's close carries the year-close entries. */
const L = require('./ledger');
const V = require('./validate');
const { tx } = require('./db');
const { bad, conflict, forbidden } = require('./errors');
const S = require('./services');
const O = require('./ops');
const B = require('./books');
const R = require('./reports');
const auth = require('./auth');
const { need, audit, tzToday, listStations } = S;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthOf = (v, name = 'month') => { const m = V.str(v, name, { min: 7, max: 7 }); if (!MONTH.test(m)) throw bad('VALIDATION', `${name} must be YYYY-MM`); return m; };
const monthEnd = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).toISOString().slice(0, 10);
const addMonths = (m, k) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + k, 1)); return d.toISOString().slice(0, 7); };
const orgWide = (user, what) => { if (!auth.ORG_WIDE.has(user.role)) throw forbidden(`Only the owner or an administrator can ${what}`); };
const reasonOf = (v) => V.str(v, 'reason', { min: 3, max: 200 });

/* «today» for the organisation: a month has ended only when it has ended at every station (KI-26: the station's own date, not UTC) */
const orgToday = (db, user) => listStations(db, user).map((s) => tzToday(s.timezone)).sort()[0] || tzToday('UTC');

const closedRows = (db, orgId) => db.prepare("SELECT * FROM period_closes WHERE org_id=? AND status='closed' ORDER BY month").all(orgId);
const cycleStart = (db, orgId) => db.prepare('SELECT close_start FROM orgs WHERE id=?').get(orgId).close_start;
const started = (db, orgId) => !!cycleStart(db, orgId);
/** The month to close next: the one after the last closed month; with none closed, the earliest of the cycle start and any reopened month. */
function nextToClose(db, orgId) {
  const start = cycleStart(db, orgId); if (!start) return null;
  const last = db.prepare("SELECT MAX(month) m FROM period_closes WHERE org_id=? AND status='closed'").get(orgId).m;
  if (last) return addMonths(last, 1);
  const first = db.prepare('SELECT MIN(month) m FROM period_closes WHERE org_id=?').get(orgId).m;
  return first && first < start ? first : start;
}
/** A user limited to some stations sees only their part of a stored report or warning list (CLAUDE.md §4.6). */
const visibleTo = (db, user) => { const ids = new Set(listStations(db, user).map((s) => s.id)); return (x) => x.station_id == null || ids.has(x.station_id); };
/** The lock belongs to the whole organisation, so whoever moves it must see every station. */
const seesAll = (db, user) => { if (listStations(db, user).length !== db.prepare('SELECT COUNT(*) n FROM stations WHERE org_id=?').get(user.org_id).n) throw forbidden('Closing a month needs access to every station of the organisation'); };

/* ------------------------------------------------ checks ------------------------------------------------ */
/** What stops the month from closing (blockers) and what is only reported (warnings), per station, for dates up to its end. */
function checks(db, user, month) {
  const end = monthEnd(month), from = month + '-01', blockers = [], warnings = [];
  const add = (list, code, st, count, detail) => { if (count) list.push({ code, station_id: st ? st.id : null, station_name: st ? st.name : null, count, detail: detail || null }); };
  const next = nextToClose(db, user.org_id);
  if (next && month > next) add(blockers, 'EARLIER_MONTH_OPEN', null, 1, { month: next });
  for (const st of listStations(db, user)) {
    add(blockers, 'DRAFT_JOURNALS', st, db.prepare("SELECT COUNT(*) n FROM journals WHERE org_id=? AND station_id=? AND status='draft' AND business_date<=?").get(user.org_id, st.id, end).n);
    add(blockers, 'SHIFT_OPEN', st, db.prepare("SELECT COUNT(*) n FROM shifts WHERE station_id=? AND status='open' AND business_date<=?").get(st.id, end).n);
    add(blockers, 'SHIFT_NOT_APPROVED', st, db.prepare("SELECT COUNT(*) n FROM shifts WHERE station_id=? AND status='closed' AND business_date<=?").get(st.id, end).n);
    add(blockers, 'READINGS_NOT_POSTED', st, db.prepare(`SELECT COUNT(DISTINCT mr.business_date) n FROM meter_reading_lines l JOIN meter_readings mr ON mr.id=l.reading_id
      WHERE mr.station_id=? AND l.posting_id IS NULL AND mr.cancelled_at IS NULL AND mr.business_date<=?`).get(st.id, end).n);

    const negBoxes = R.boxReport(db, user, st.id, { from, to: end }).boxes.filter((b) => b.closing < 0);
    add(warnings, 'NEGATIVE_BOX', st, negBoxes.length, { boxes: negBoxes.map((b) => ({ code: b.code, name_ar: b.name_ar, name_en: b.name_en, closing: b.closing })) });
    const fx = B.revaluation(db, user, { station_id: st.id, date: end }).rows.filter((r) => r.diff);
    add(warnings, 'FX_NOT_REVALUED', st, fx.length);
    const assets = db.prepare(`SELECT COUNT(*) n FROM fixed_assets a WHERE a.station_id=? AND a.life_months>0 AND a.acquired_on<=? AND (a.disposed_on IS NULL OR a.disposed_on>=?)
      AND NOT EXISTS(SELECT 1 FROM journals j WHERE j.source='depreciation' AND j.source_id=a.id AND j.ref=? AND j.reversed_by IS NULL AND j.reversal_of IS NULL)`).get(st.id, end, from, month).n;
    add(warnings, 'DEPRECIATION_NOT_RUN', st, assets);
    const staff = db.prepare("SELECT COUNT(*) n FROM employees WHERE station_id=? AND active=1 AND salary>0 AND (hired_on IS NULL OR hired_on<=?)").get(st.id, end).n;
    const run = db.prepare('SELECT 1 FROM payroll_runs WHERE station_id=? AND month=? AND voided_at IS NULL').get(st.id, month);
    add(warnings, 'PAYROLL_NOT_POSTED', st, staff && !run ? staff : 0);
    const negTanks = db.prepare(`SELECT COUNT(*) n FROM tanks t WHERE t.station_id=? AND (SELECT m.balance_ml FROM stock_moves m WHERE m.tank_id=t.id AND m.business_date<=? ORDER BY m.business_date DESC, m.id DESC LIMIT 1)<0`).get(st.id, end).n;
    add(warnings, 'NEGATIVE_TANK', st, negTanks);
    const uncounted = db.prepare(`SELECT COUNT(*) n FROM tanks t WHERE t.station_id=? AND EXISTS(SELECT 1 FROM stock_moves m WHERE m.tank_id=t.id AND m.business_date BETWEEN ? AND ?)
      AND NOT EXISTS(SELECT 1 FROM stock_moves m WHERE m.tank_id=t.id AND m.kind='count' AND m.business_date BETWEEN ? AND ?)`).get(st.id, from, end, from, end).n;
    add(warnings, 'NO_STOCK_COUNT', st, uncounted);
  }
  if (month.endsWith('-12') && R.yearIsClosed(db, user, +month.slice(0, 4))) {
    const left = db.prepare(`SELECT COUNT(*) n FROM (SELECT l.account_id FROM journal_lines l JOIN journals j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id
      WHERE j.org_id=? AND j.status='posted' AND a.type IN('income','expense') AND j.business_date BETWEEN ? AND ? GROUP BY l.account_id, j.station_id HAVING SUM(l.debit)<>SUM(l.credit))`).get(user.org_id, month.slice(0, 4) + '-01-01', end).n;
    add(blockers, 'YEAR_CLOSE_OUTDATED', null, left);   // entries after the year was closed: reopen the year in its screen, then close December
  }
  const integ = O.integrity(db, user);
  if (!integ.ok) add(blockers, 'BOOKS_CHECK_FAILED', null, integ.checks.filter((c) => !c.ok).length, { failed: integ.checks.filter((c) => !c.ok).map((c) => c.name_ar || c.name) });
  return { blockers, warnings };
}

/* ------------------------------------------------ the month report ------------------------------------------------ */
const PARTY_SUM = `SELECT COALESCE(SUM(CASE WHEN j.business_date<? THEN l.debit-l.credit END),0) ob, COALESCE(SUM(CASE WHEN j.business_date>=? THEN l.debit END),0) dr,
  COALESCE(SUM(CASE WHEN j.business_date>=? THEN l.credit END),0) cr FROM journal_lines l JOIN journals j ON j.id=l.journal_id
  WHERE l.account_id=? AND j.station_id=? AND j.status='posted' AND j.business_date<=?`;

/** Trading account per fuel (the old system's «متاجرة» layout): opening stock + purchases ± transfers ± counts ± other − closing = cost of sales.
    Every stock move of the month lands on exactly one line, so cost of sales equals the cost booked with each sale. */
function trading(db, st, from, to) {
  const rows = db.prepare(`SELECT f.id fuel_id, f.name fuel_name,
      COALESCE(SUM(CASE WHEN m.business_date<? THEN m.qty_ml END),0) open_ml, COALESCE(SUM(CASE WHEN m.business_date<? THEN m.value END),0) open_value,
      COALESCE(SUM(CASE WHEN m.business_date>=? AND (m.kind='delivery' OR (m.kind='void' AND m.ref_type='delivery')) THEN m.qty_ml END),0) purchases_ml,
      COALESCE(SUM(CASE WHEN m.business_date>=? AND (m.kind='delivery' OR (m.kind='void' AND m.ref_type='delivery')) THEN m.value END),0) purchases_value,
      COALESCE(SUM(CASE WHEN m.business_date>=? AND (m.kind IN('transfer_in','transfer_out') OR (m.kind='void' AND m.ref_type='transfer')) THEN m.qty_ml END),0) transfers_ml,
      COALESCE(SUM(CASE WHEN m.business_date>=? AND (m.kind IN('transfer_in','transfer_out') OR (m.kind='void' AND m.ref_type='transfer')) THEN m.value END),0) transfers_value,
      COALESCE(SUM(CASE WHEN m.business_date>=? AND m.kind='count' THEN m.qty_ml END),0) counts_ml, COALESCE(SUM(CASE WHEN m.business_date>=? AND m.kind='count' THEN m.value END),0) counts_value,
      COALESCE(SUM(CASE WHEN m.business_date>=? AND m.kind='opening' THEN m.qty_ml END),0) other_ml, COALESCE(SUM(CASE WHEN m.business_date>=? AND m.kind='opening' THEN m.value END),0) other_value,
      COALESCE(SUM(CASE WHEN m.business_date>=? AND (m.kind='sale' OR (m.kind='void' AND m.ref_type='sale')) THEN -m.qty_ml END),0) sold_ml,
      COALESCE(SUM(CASE WHEN m.business_date>=? AND (m.kind='sale' OR (m.kind='void' AND m.ref_type='sale')) THEN -m.value END),0) cost_of_sales,
      COALESCE(SUM(m.qty_ml),0) close_ml, COALESCE(SUM(m.value),0) close_value
    FROM fuels f JOIN tanks t ON t.fuel_id=f.id JOIN stock_moves m ON m.tank_id=t.id
    WHERE f.station_id=? AND m.business_date<=? GROUP BY f.id ORDER BY f.id`).all(from, from, from, from, from, from, from, from, from, from, from, from, st.id, to);
  const sales = new Map(db.prepare(`SELECT fuel_id, SUM(quantity_ml) q, SUM(net) amount FROM sales WHERE station_id=? AND voided_at IS NULL AND business_date BETWEEN ? AND ? GROUP BY fuel_id`)
    .all(st.id, from, to).map((r) => [r.fuel_id, r]));
  return rows.map((r) => { const s = sales.get(r.fuel_id) || { q: 0, amount: 0 }; return { ...r, sales_ml: s.q, sales_amount: s.amount, gross_profit: s.amount - r.cost_of_sales }; });
}

/** The month report: per station, built from the existing reports for the same dates (no figure of its own except the trading account). */
function monthReport(db, user, month) {
  const from = month + '-01', to = monthEnd(month), yearFrom = month.slice(0, 4) + '-01-01';
  const stations = listStations(db, user).map((st) => {
    const q = { station_id: st.id, from, to };
    /* cost of sales in the books (CHART 'cogs') may differ from the stock moves: voiding a delivery or a transfer after the stock
       was sold, imported purchases, a manual journal. The difference is shown on its own line so the trading account adds up to the books. */
    const tr = trading(db, st, from, to);
    const booked = db.prepare(`SELECT COALESCE(SUM(l.debit-l.credit),0) v FROM journal_lines l JOIN journals j ON j.id=l.journal_id
      WHERE l.account_id=? AND j.station_id=? AND j.status='posted' AND j.business_date BETWEEN ? AND ?`).get(L.acct(db, user.org_id, 'cogs'), st.id, from, to).v;
    const party = (sys) => { const r = db.prepare(PARTY_SUM).get(from, from, from, L.acct(db, user.org_id, sys), st.id, to); return { opening: r.ob, debit: r.dr, credit: r.cr, closing: r.ob + r.dr - r.cr }; };
    return {
      station_id: st.id, name: st.name, currency: st.currency, cur_dec: st.cur_dec, disp_dec: st.disp_dec,
      trading: tr, cost_booked: booked, cost_adjustment: booked - tr.reduce((s, r) => s + r.cost_of_sales, 0),
      income: O.incomeStatement(db, user, q), income_ytd: O.incomeStatement(db, user, { station_id: st.id, from: yearFrom, to }),
      balance: O.balanceSheet(db, user, { station_id: st.id, as_of: to }),
      boxes: R.boxReport(db, user, st.id, { from, to }),
      parties: { customers: party('ar'), suppliers: party('ap') }
    };
  });
  return { month, from, to, stations };
}

/* ------------------------------------------------ state, start, close, reopen ------------------------------------------------ */
function state(db, user, q) {
  need(user, 'report.read');
  const next = nextToClose(db, user.org_id), month = q.month ? monthOf(q.month) : next;
  const firstJournal = db.prepare('SELECT MIN(business_date) d FROM journals WHERE org_id=?').get(user.org_id).d;
  const out = { month, next_month: next, started: started(db, user.org_id), locked_through: L.lockedThrough(db, user.org_id), today: orgToday(db, user),
    first_month: firstJournal ? firstJournal.slice(0, 7) : null };
  if (!month) return out;
  const row = db.prepare("SELECT * FROM period_closes WHERE org_id=? AND month=? ORDER BY id DESC LIMIT 1").get(user.org_id, month);
  out.close = row ? histRow(row, visibleTo(db, user)) : null;
  out.ended = monthEnd(month) < out.today;
  out.checks = checks(db, user, month);
  out.can_close = out.started && month === next && out.ended && !out.checks.blockers.length;
  out.year_end = month.endsWith('-12') ? R.yearPreview(db, user, +month.slice(0, 4)) : null;
  out.report = monthReport(db, user, month);
  return out;
}

/** One-time start of the cycle: every month before `month` that has entries is marked closed «before the cycle» (no checks). */
function startCycle(db, user, b) {
  need(user, 'period.lock'); orgWide(user, 'start the close cycle'); V.obj(b, 'body'); seesAll(db, user);
  const month = monthOf(b.month), today = orgToday(db, user);
  if (month > today.slice(0, 7)) throw bad('FUTURE_DATE', 'The cycle cannot start in a month that has not begun');
  const reason = b.reason == null || b.reason === '' ? null : V.str(b.reason, 'reason', { max: 200 });
  return tx(db, () => {
    if (started(db, user.org_id)) throw conflict('CYCLE_ALREADY_STARTED', 'The close cycle has already started');
    const first = db.prepare('SELECT MIN(business_date) d FROM journals WHERE org_id=?').get(user.org_id).d;
    const months = [];
    if (first) for (let m = first.slice(0, 7); m < month; m = addMonths(m, 1)) months.push(m);
    const ins = db.prepare("INSERT INTO period_closes(org_id,month,kind,status,closed_by,closed_at,checks_json) VALUES(?,?,'before_cycle','closed',?,datetime('now'),?)");
    for (const m of months) ins.run(user.org_id, m, user.id, JSON.stringify({ before_cycle: true, reason }));
    const through = months.length ? monthEnd(months[months.length - 1]) : L.lockedThrough(db, user.org_id);
    db.prepare('UPDATE orgs SET locked_through=?, close_start=? WHERE id=?').run(through, month, user.org_id);
    audit(db, user, null, 'period.cycle_start', 'org', user.org_id, { month, closed: months.length, reason });
    return { locked_through: through, months };
  });
}

function closeMonth(db, user, b) {
  need(user, 'period.lock'); V.obj(b, 'body');
  const month = monthOf(b.month), december = month.endsWith('-12');
  if (december) orgWide(user, 'close December (it closes the financial year)');
  seesAll(db, user);
  if (!(monthEnd(month) < orgToday(db, user))) throw bad('MONTH_NOT_ENDED', 'A month can be closed only after it has ended', { month });
  return tx(db, () => {
    if (!started(db, user.org_id)) throw conflict('CYCLE_NOT_STARTED', 'Start the close cycle first');
    if (db.prepare("SELECT 1 FROM period_closes WHERE org_id=? AND month=? AND status='closed'").get(user.org_id, month)) throw conflict('ALREADY_CLOSED', 'This month is already closed', { month });
    const next = nextToClose(db, user.org_id);
    if (month !== next) throw conflict('MONTH_OUT_OF_ORDER', 'Months are closed in order', { next_month: next });
    const c = checks(db, user, month);   // again inside the transaction: things may have changed since the screen was drawn
    if (c.blockers.length) throw conflict('CLOSE_BLOCKED', 'Fix what stops this month from closing first', { blockers: c.blockers });
    if (c.warnings.length && b.accept_warnings !== true) throw conflict('WARNINGS_NOT_ACCEPTED', 'Confirm the warnings to close this month', { warnings: c.warnings });
    let yearPosted = null;
    if (december) yearPosted = R.postYearClose(db, user, +month.slice(0, 4));   // null when the year was already closed from the year screen (and still covers it: see checks)
    const report = monthReport(db, user, month);
    const id = Number(db.prepare("INSERT INTO period_closes(org_id,month,kind,status,closed_by,closed_at,checks_json,warnings_json,report_json) VALUES(?,?,'cycle','closed',?,datetime('now'),?,?,?)")
      .run(user.org_id, month, user.id, JSON.stringify({ blockers: [] }), JSON.stringify(c.warnings), JSON.stringify(report)).lastInsertRowid);
    db.prepare('UPDATE orgs SET locked_through=? WHERE id=?').run(monthEnd(month), user.org_id);
    audit(db, user, null, 'period.close', 'period_close', id, { month, warnings: c.warnings.map((w) => w.code), ...(yearPosted ? { year_close: yearPosted } : {}) });
    return { month, locked_through: monthEnd(month), warnings: c.warnings, year_close: yearPosted };
  });
}

/** Reopen a closed month and every later one, with a reason; a December inside the span takes its year-close entries back. */
function reopenMonth(db, user, b) {
  need(user, 'period.lock'); orgWide(user, 'reopen a closed month'); V.obj(b, 'body');
  const month = monthOf(b.month), reason = reasonOf(b.reason);
  return tx(db, () => {
    const rows = closedRows(db, user.org_id).filter((r) => r.month >= month), cur = L.lockedThrough(db, user.org_id);
    if (!rows.length && cur && cur.slice(0, 7) === month) return releasePartial(db, user, month, reason, cur);
    if (!rows.length || rows[0].month !== month) throw conflict('NOT_CLOSED', 'This month is not closed', { month });
    db.prepare(`UPDATE period_closes SET status='reopened', reopened_by=?, reopened_at=datetime('now'), reopen_reason=? WHERE org_id=? AND status='closed' AND month>=?`).run(user.id, reason, user.org_id, month);
    const prev = db.prepare("SELECT MAX(month) m FROM period_closes WHERE org_id=? AND status='closed'").get(user.org_id).m;
    const through = prev ? monthEnd(prev) : null;
    db.prepare('UPDATE orgs SET locked_through=? WHERE id=?').run(through, user.org_id);
    /* the lock is back before 31 December, so a closed year's entries can be reversed now */
    const years = [];
    for (const r of rows) if (r.month.endsWith('-12') && R.yearIsClosed(db, user, +r.month.slice(0, 4))) { R.reverseYearClose(db, user, +r.month.slice(0, 4), reason); years.push(+r.month.slice(0, 4)); }
    audit(db, user, null, 'period.reopen', 'org', user.org_id, { month, months: rows.map((r) => r.month), reason, ...(years.length ? { year_close_reversed: years } : {}) });
    return { reopened: rows.map((r) => r.month), locked_through: through, year_close_reversed: years };
  });
}

/** A lock inside a month (set by the old date box before 0.47) goes back to the end of the last closed month, with a record. */
function releasePartial(db, user, month, reason, cur) {
  const prev = db.prepare("SELECT MAX(month) m FROM period_closes WHERE org_id=? AND status='closed'").get(user.org_id).m, through = prev ? monthEnd(prev) : null;
  db.prepare("INSERT INTO period_closes(org_id,month,kind,status,closed_at,checks_json,reopened_by,reopened_at,reopen_reason) VALUES(?,?,'before_cycle','reopened',datetime('now'),?,?,datetime('now'),?)")
    .run(user.org_id, month, JSON.stringify({ partial_lock: cur }), user.id, reason);
  db.prepare('UPDATE orgs SET locked_through=? WHERE id=?').run(through, user.org_id);
  audit(db, user, null, 'period.reopen', 'org', user.org_id, { month, partial_lock: cur, reason });
  return { reopened: [month], locked_through: through, year_close_reversed: [] };
}
function histRow(r, seen) {
  return { id: r.id, month: r.month, kind: r.kind, status: r.status, closed_by: r.closed_by, closed_at: r.closed_at, reopened_by: r.reopened_by, reopened_at: r.reopened_at,
    reopen_reason: r.reopen_reason, warnings: r.warnings_json ? JSON.parse(r.warnings_json).filter(seen) : [], has_report: !!r.report_json };
}
function history(db, user) {
  need(user, 'report.read'); const seen = visibleTo(db, user);
  return db.prepare(`SELECT p.*, cu.name closed_by_name, ru.name reopened_by_name FROM period_closes p LEFT JOIN users cu ON cu.id=p.closed_by LEFT JOIN users ru ON ru.id=p.reopened_by
    WHERE p.org_id=? ORDER BY p.month DESC, p.id DESC`).all(user.org_id).map((r) => ({ ...histRow(r, seen), closed_by_name: r.closed_by_name, reopened_by_name: r.reopened_by_name }));
}
/** The report as it stood when the month was closed (a record, never a source of balances: ADR-23). */
function closedReport(db, user, q) {
  need(user, 'report.read'); const month = monthOf(q.month);
  const r = db.prepare("SELECT report_json FROM period_closes WHERE org_id=? AND month=? AND report_json IS NOT NULL ORDER BY id DESC LIMIT 1").get(user.org_id, month);
  if (!r) return null;
  const rep = JSON.parse(r.report_json), seen = visibleTo(db, user);
  return { ...rep, stations: rep.stations.filter(seen) };
}

/** The old «locked through» date box (POST /api/accounting/lock): only month ends; forward = close each month in turn, back = reopen with a reason. */
function moveLock(db, user, b) {
  need(user, 'period.lock'); V.obj(b, 'body');
  const cur = L.lockedThrough(db, user.org_id);
  if (b.through === null) {
    const first = closedRows(db, user.org_id)[0];
    if (first) return reopenMonth(db, user, { month: first.month, reason: b.reason });
    if (cur) return reopenMonth(db, user, { month: cur.slice(0, 7), reason: b.reason });   // only a lock inside a month is left
    return { locked_through: null };
  }
  const through = V.date(b.through, 'through');
  if (monthEnd(through.slice(0, 7)) !== through) throw bad('MONTH_END_ONLY', 'The lock moves by whole months: choose the last day of a month', { suggestion: monthEnd(through.slice(0, 7)) });
  if (cur && through < cur) return reopenMonth(db, user, { month: addMonths(through.slice(0, 7), 1), reason: b.reason });
  return tx(db, () => {
    let r = { locked_through: cur };
    for (let m = nextToClose(db, user.org_id); m && m <= through.slice(0, 7); m = nextToClose(db, user.org_id)) {
      try { r = closeMonth(db, user, { month: m, accept_warnings: b.accept_warnings === true }); }
      catch (e) { if (e.code) e.extra = { ...(e.extra || {}), month: m }; throw e; }   // all or nothing: say which month stopped it
    }
    if (!started(db, user.org_id)) throw conflict('CYCLE_NOT_STARTED', 'Start the close cycle first');
    return { locked_through: r.locked_through };
  });
}

module.exports = { monthEnd, addMonths, nextToClose, checks, monthReport, trading, state, startCycle, closeMonth, reopenMonth, history, closedReport, moveLock };
