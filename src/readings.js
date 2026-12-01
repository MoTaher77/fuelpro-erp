'use strict';
/* Meter readings and the daily posting (0.44.0), as the old system worked (docs/m7-analysis 17 §3–6, docs/M7-GAP-ANALYSIS G-01,
   ACCOUNTING-RULES §16).
   - A reading document holds, for one day, the current reading of some pumps (a pump = one counter of a machine). Each line
     starts where the pump's previous reading ended; the difference is the quantity sold. Readings change no balance.
   - A daily posting takes the pending readings of one day, fuel and price, the credit lines the accountant types (customer,
     quantity, paper invoice number, description) and books, in ONE transaction, a credit sale per line and a cash sale for
     what is left on each pump, through the same code as the single sale form (S.bookSale): journal, stock move at the
     average cost, pump meter. The readings are marked as posted.
   - Undoing a posting voids its sales with a reason (reversing journals and stock), puts the meters back and the readings
     back to «waiting». Nothing is deleted. A reading document is cancelled with a reason, never deleted, and only while no
     line of it is posted. */
const L = require('./ledger');
const V = require('./validate');
const { tx } = require('./db');
const { bad, conflict, notFound, HttpError } = require('./errors');
const S = require('./services');
const { need, audit, scoped, resolveDate, openShift, station, customerBalance, saleMoney, bookSale } = S;
const { amountMinor } = require('./money');

const MAX_READING_ML = 100_000_000;   // 100,000 L on one counter in one document is treated as a typing error
const MAX_LINES = 500;

/* ------------------------------------------------------------------ helpers */
const PENDING = `l.posting_id IS NULL AND mr.cancelled_at IS NULL`;
/** The pending lines of a pump in the order they must be posted (date, then document). */
const pendingOf = (db, pumpId) => db.prepare(`SELECT l.*, mr.business_date d, mr.no reading_no FROM meter_reading_lines l JOIN meter_readings mr ON mr.id=l.reading_id
  WHERE l.pump_id=? AND ${PENDING} ORDER BY mr.business_date, mr.id`).all(pumpId);
/** Where the next reading of a pump starts: the end of its last pending reading, else its meter. */
function chainEnd(db, pump) { const p = pendingOf(db, pump.id); return p.length ? p[p.length - 1].curr_ml : pump.meter_ml; }
const lastReadingDate = (db, pumpId) => (db.prepare(`SELECT MAX(mr.business_date) d FROM meter_reading_lines l JOIN meter_readings mr ON mr.id=l.reading_id
  WHERE l.pump_id=? AND mr.cancelled_at IS NULL`).get(pumpId) || {}).d || null;
const nextNo = (db, table, sid) => 1 + (db.prepare(`SELECT MAX(no) m FROM ${table} WHERE station_id=?`).get(sid).m || 0);
const strOpt = (v, k, max) => V.str(v, k, { max, optional: true }) || null;

/* ------------------------------------------------------------------ readings */
/** The pumps as the readings screen needs them: machine and counter numbers, fuel and its price, the reading to start from. */
function readingPumps(db, user, sid) {
  need(user, 'sale.create'); station(db, user, sid);
  return db.prepare(`SELECT p.id, p.name, p.machine_no, p.counter_no, p.fuel_id, f.name fuel_name, f.price_e4, p.meter_ml, p.tank_id FROM pumps p JOIN fuels f ON f.id=p.fuel_id
    WHERE p.station_id=? AND p.active=1 ORDER BY p.machine_no, p.counter_no, p.id`).all(sid)
    .map((p) => ({ ...p, prev_ml: chainEnd(db, p), last_date: lastReadingDate(db, p.id), pending: pendingOf(db, p.id).length }));
}

function createReadings(db, user, sid, b) {
  need(user, 'sale.create'); V.obj(b, 'body'); const st = station(db, user, sid);
  const clientId = V.str(b.client_id, 'client_id', { min: 8, max: 64 });
  const date = resolveDate(st, user, b.date);
  const ref = strOpt(b.ref, 'ref', 30), note = strOpt(b.note, 'note', 200);
  if (!Array.isArray(b.lines) || !b.lines.length) throw bad('VALIDATION', 'Enter at least one reading');
  if (b.lines.length > MAX_LINES) throw bad('VALIDATION', 'Too many lines');
  const lines = b.lines.map((l, i) => { V.obj(l, `lines[${i}]`); return { pump_id: V.int(l.pump_id, `lines[${i}].pump_id`, { min: 1 }), curr_ml: V.int(l.curr_ml, `lines[${i}].curr_ml`, { min: 0, max: 10 ** 13 }),
    expected_prev_ml: V.int(l.expected_prev_ml, `lines[${i}].expected_prev_ml`, { min: 0, max: 10 ** 13, optional: true }) }; });
  return tx(db, () => {
    const dup = db.prepare('SELECT id FROM meter_readings WHERE station_id=? AND client_id=?').get(sid, clientId);
    if (dup) return { ...getReadings(db, user, sid, dup.id), duplicate: true };
    L.assertOpen(db, user.org_id, date);
    const seen = new Set(), rows = [];
    for (const l of lines) {
      const pump = scoped(db, 'pumps', l.pump_id, sid, 'Pump');
      const who = { machine_no: pump.machine_no, counter_no: pump.counter_no, pump: pump.name };
      if (!pump.active) throw conflict('PUMP_INACTIVE', 'This pump is not active', who);
      if (seen.has(pump.id)) throw bad('DUPLICATE_COUNTER', 'The same counter of the same machine is entered twice', who);
      seen.add(pump.id);
      const fuel = db.prepare('SELECT * FROM fuels WHERE id=?').get(pump.fuel_id);
      if (!(fuel.price_e4 > 0)) throw new HttpError(422, 'PRICE_NOT_SET', 'Set the fuel price before recording readings');
      const prev = chainEnd(db, pump);
      if (l.expected_prev_ml !== undefined && l.expected_prev_ml !== prev) throw conflict('METER_MISMATCH', 'The previous reading changed since you opened the form', { ...who, current_prev_ml: prev });
      if (l.curr_ml === prev) throw bad('READING_UNCHANGED', 'The current reading cannot equal the previous reading', who);
      if (l.curr_ml < prev) throw bad('READING_BELOW_PREVIOUS', 'The reading difference is not valid: the current reading is below the previous one', { ...who, prev_ml: prev });
      if (l.curr_ml - prev > MAX_READING_ML) throw bad('QUANTITY_TOO_LARGE', 'Quantity is unusually large. Check the meter reading.', who);
      const lastSale = db.prepare('SELECT MAX(business_date) d FROM sales WHERE pump_id=? AND voided_at IS NULL').get(pump.id).d;
      const last = [lastReadingDate(db, pump.id), lastSale].filter(Boolean).sort().pop();
      if (last && date < last) throw conflict('READING_DATE_BEFORE_LAST', 'This machine already has readings or sales on a later date', { ...who, last_date: last });
      const qty = l.curr_ml - prev;
      rows.push({ pump, prev, curr: l.curr_ml, qty, price: fuel.price_e4, amount: amountMinor(qty, fuel.price_e4) });
    }
    const no = nextNo(db, 'meter_readings', sid);
    const id = Number(db.prepare('INSERT INTO meter_readings(station_id,client_id,no,business_date,ref,note,user_id) VALUES(?,?,?,?,?,?,?)').run(sid, clientId, no, date, ref, note, user.id).lastInsertRowid);
    const ins = db.prepare('INSERT INTO meter_reading_lines(reading_id,pump_id,prev_ml,curr_ml,quantity_ml,price_e4,amount) VALUES(?,?,?,?,?,?,?)');
    for (const r of rows) ins.run(id, r.pump.id, r.prev, r.curr, r.qty, r.price, r.amount);
    audit(db, user, sid, 'readings.create', 'meter_reading', id, { no, date, lines: rows.length, qty_ml: rows.reduce((s, r) => s + r.qty, 0) });
    return getReadings(db, user, sid, id);
  });
}

const READING_TOTALS = `SELECT mr.*, u.name user_name, COUNT(l.id) n, COALESCE(SUM(l.quantity_ml),0) qty_ml, COALESCE(SUM(l.amount),0) amount, COUNT(l.posting_id) posted
  FROM meter_readings mr LEFT JOIN meter_reading_lines l ON l.reading_id=mr.id LEFT JOIN users u ON u.id=mr.user_id`;
const readingStatus = (r) => r.cancelled_at ? 'cancelled' : r.posted === 0 ? 'pending' : r.posted === r.n ? 'posted' : 'partial';

function listReadings(db, user, sid, q) {
  need(user, 'read'); station(db, user, sid);
  const to = V.date(q.to, 'to', { optional: true }) || '9999-12-31', from = V.date(q.from, 'from', { optional: true }) || '0000-01-01';
  const status = q.status ? V.oneOf(q.status, 'status', ['pending', 'posted', 'partial', 'cancelled']) : null;
  const ST = `CASE WHEN mr.cancelled_at IS NOT NULL THEN 'cancelled' WHEN COUNT(l.posting_id)=0 THEN 'pending' WHEN COUNT(l.posting_id)=COUNT(l.id) THEN 'posted' ELSE 'partial' END`;   // = readingStatus
  return db.prepare(`${READING_TOTALS} WHERE mr.station_id=? AND mr.business_date BETWEEN ? AND ? GROUP BY mr.id HAVING ? IS NULL OR ${ST}=? ORDER BY mr.business_date DESC, mr.id DESC LIMIT 500`).all(sid, from, to, status, status)
    .map((r) => ({ ...r, status: readingStatus(r) }));
}

function getReadings(db, user, sid, id) {
  need(user, 'read'); station(db, user, sid);
  const r = db.prepare(`${READING_TOTALS} WHERE mr.id=? AND mr.station_id=? GROUP BY mr.id`).get(id, sid);
  if (!r) throw notFound('Readings');
  const lines = db.prepare(`SELECT l.*, p.name pump_name, p.machine_no, p.counter_no, f.name fuel_name, dp.no posting_no FROM meter_reading_lines l JOIN pumps p ON p.id=l.pump_id
    JOIN fuels f ON f.id=p.fuel_id LEFT JOIN daily_postings dp ON dp.id=l.posting_id WHERE l.reading_id=? ORDER BY l.id`).all(id);
  return { ...r, status: readingStatus(r), lines };
}

function cancelReadings(db, user, sid, id, reason) {
  need(user, 'sale.void'); station(db, user, sid);
  const r = V.str(reason, 'reason', { min: 3, max: 200 });
  return tx(db, () => {
    const doc = scoped(db, 'meter_readings', id, sid, 'Readings');
    if (doc.cancelled_at) throw conflict('ALREADY_CANCELLED', 'These readings are already cancelled');
    const lines = db.prepare('SELECT l.*, p.name pump_name, p.machine_no, p.counter_no FROM meter_reading_lines l JOIN pumps p ON p.id=l.pump_id WHERE l.reading_id=?').all(id);
    if (lines.some((l) => l.posting_id)) throw conflict('READINGS_POSTED', 'These readings are posted; undo the daily posting first');
    for (const l of lines) {   // a later reading of the same counter starts from this one: cancel the later one first
      const p = pendingOf(db, l.pump_id); const later = p.slice(p.findIndex((x) => x.id === l.id) + 1)[0];
      if (later) throw conflict('LATER_READINGS', 'A later reading of this counter starts from this one; cancel the later readings first', { machine_no: l.machine_no, counter_no: l.counter_no, pump: l.pump_name, date: later.d, no: later.reading_no });
    }
    db.prepare("UPDATE meter_readings SET cancelled_at=datetime('now'), cancel_reason=?, cancel_by=? WHERE id=?").run(r, user.id, id);
    audit(db, user, sid, 'readings.cancel', 'meter_reading', id, { no: doc.no, reason: r });
    return { ok: true };
  });
}

/* ------------------------------------------------------------------ daily posting */
/** What waits for posting on a date: one group per fuel and price (the old system's «جلب»), and the other dates that wait. */
function pendingPosting(db, user, sid, q) {
  need(user, 'sale.create'); station(db, user, sid);
  const date = V.date(q.date, 'date');
  const rows = db.prepare(`SELECT l.*, mr.no reading_no, mr.business_date d, p.name pump_name, p.machine_no, p.counter_no, p.fuel_id, f.name fuel_name
    FROM meter_reading_lines l JOIN meter_readings mr ON mr.id=l.reading_id JOIN pumps p ON p.id=l.pump_id JOIN fuels f ON f.id=p.fuel_id
    WHERE mr.station_id=? AND ${PENDING} AND mr.business_date=? ORDER BY f.id, l.price_e4, p.machine_no, p.counter_no, mr.id`).all(sid, date);
  const groups = new Map();
  for (const r of rows) {
    const k = r.fuel_id + ':' + r.price_e4, g = groups.get(k) || { fuel_id: r.fuel_id, fuel_name: r.fuel_name, price_e4: r.price_e4, quantity_ml: 0, amount: 0, lines: [] };
    g.quantity_ml += r.quantity_ml; g.amount += r.amount; g.lines.push(r); groups.set(k, g);
  }
  const dates = db.prepare(`SELECT mr.business_date date, COUNT(*) n, SUM(l.quantity_ml) qty_ml FROM meter_reading_lines l JOIN meter_readings mr ON mr.id=l.reading_id
    WHERE mr.station_id=? AND ${PENDING} GROUP BY mr.business_date ORDER BY mr.business_date`).all(sid);
  return { date, groups: [...groups.values()], dates };
}

function createPosting(db, user, sid, b) {
  need(user, 'sale.create'); V.obj(b, 'body'); const st = station(db, user, sid);
  const clientId = V.str(b.client_id, 'client_id', { min: 8, max: 64 });
  const date = resolveDate(st, user, b.date);
  const fuelId = V.int(b.fuel_id, 'fuel_id', { min: 1 }), price = V.int(b.price_e4, 'price_e4', { min: 1 });
  const ref = strOpt(b.ref, 'ref', 30), note = strOpt(b.note, 'note', 200), allowDupPaper = b.allow_duplicate_paper === true, allowRepeat = b.allow_repeat_in_posting === true;
  const input = b.lines === undefined ? [] : b.lines;
  if (!Array.isArray(input) || input.length > MAX_LINES) throw bad('VALIDATION', 'lines must be a list of at most ' + MAX_LINES + ' credit lines');
  /* a line's paper number; «bill» is what a page cached before 0.46 still sends */
  const credit = input.map((l, i) => { V.obj(l, `lines[${i}]`); return { customer_id: V.int(l.customer_id, `lines[${i}].customer_id`, { min: 1 }),
    qty: V.int(l.quantity_ml, `lines[${i}].quantity_ml`, { min: 1, max: S.MAX_SALE_ML }), paper_no: strOpt(l.paper_no ?? l.bill, `lines[${i}].paper_no`, 30), note: strOpt(l.note, `lines[${i}].note`, 200) }; });

  return tx(db, () => {
    const dup = db.prepare('SELECT id FROM daily_postings WHERE station_id=? AND client_id=?').get(sid, clientId);
    if (dup) return { ...getPosting(db, user, sid, dup.id), duplicate: true };
    scoped(db, 'fuels', fuelId, sid, 'Fuel');
    L.assertOpen(db, user.org_id, date);
    const shift = openShift(db, st, true);
    const group = db.prepare(`SELECT l.* FROM meter_reading_lines l JOIN meter_readings mr ON mr.id=l.reading_id JOIN pumps p ON p.id=l.pump_id
      WHERE mr.station_id=? AND ${PENDING} AND mr.business_date=? AND p.fuel_id=? AND l.price_e4=? ORDER BY p.machine_no, p.counter_no, p.id, mr.id`).all(sid, date, fuelId, price);
    if (!group.length) throw conflict('NO_PENDING_READINGS', 'There are no unposted readings on this date for this fuel and price');

    /* each pump's readings in this posting must be the first ones waiting on it, and still start at its meter */
    const segs = [];
    for (const pid of [...new Set(group.map((g) => g.pump_id))]) {
      const pump = db.prepare('SELECT * FROM pumps WHERE id=?').get(pid), mine = group.filter((g) => g.pump_id === pid), waiting = pendingOf(db, pid);
      const who = { machine_no: pump.machine_no, counter_no: pump.counter_no, pump: pump.name };
      mine.forEach((l, i) => { if (waiting[i].id !== l.id) throw conflict('OLDER_READINGS_PENDING', 'This counter has older readings waiting; post them first', { ...who, date: waiting[i].d }); });
      let cur = pump.meter_ml;
      for (const l of mine) { if (l.prev_ml !== cur) throw conflict('METER_CHAIN_BROKEN', 'The pump meter no longer matches its readings; cancel the readings and enter them again', { ...who, meter_ml: cur, prev_ml: l.prev_ml }); cur = l.curr_ml; }
      const qty = mine.reduce((s, l) => s + l.quantity_ml, 0);
      segs.push({ pump, cursor: pump.meter_ml, rem: qty, end: cur });
    }
    const total = segs.reduce((s, x) => s + x.rem, 0), creditQty = credit.reduce((s, l) => s + l.qty, 0);
    if (creditQty > total) throw bad('CREDIT_EXCEEDS_TOTAL', 'The credit quantity exceeds the total quantity of the readings', { total_ml: total, credit_ml: creditQty });

    /* the plan: a credit line goes on the first counter that still holds its whole quantity; only when none does is it split;
       what is left on each counter is cash. Planned first, so the credit limit is checked on the amounts that will be booked. */
    const plan = [], rem = new Map(segs.map((s) => [s, s.rem]));
    for (const l of credit) {
      const whole = segs.find((s) => rem.get(s) >= l.qty);
      if (whole) { plan.push({ seg: whole, qty: l.qty, line: l }); rem.set(whole, rem.get(whole) - l.qty); continue; }
      let left = l.qty;
      for (const s of segs) { if (!left) break; const take = Math.min(left, rem.get(s)); if (take > 0) { plan.push({ seg: s, qty: take, line: l }); rem.set(s, rem.get(s) - take); left -= take; } }
    }
    for (const s of segs) if (rem.get(s) > 0) plan.push({ seg: s, qty: rem.get(s), line: null });
    for (const p of plan) p.money = saleMoney(st, p.qty, price);

    /* customers: active, and within their credit limit with everything this posting puts on them */
    const due = new Map();
    for (const p of plan.filter((x) => x.line)) {
      const c = scoped(db, 'customers', p.line.customer_id, sid, 'Customer');
      if (!c.active) throw conflict('CUSTOMER_INACTIVE', 'This customer is not active', { customer: c.name });
      const d = due.get(c.id) || { c, gross: 0 }; d.gross += p.money.gross; due.set(c.id, d);
    }
    /* G-02: a paper number already used for the customer needs «save anyway» (allow_duplicate_paper); the same number twice
       in these lines is a separate question the screen asks first (allow_repeat_in_posting), so one answer never hides the other. */
    const repeated = [], inPosting = [], seen = new Set();
    for (const l of credit) {
      if (!l.paper_no) continue;
      const k = l.customer_id + '\u0000' + l.paper_no;
      if (seen.has(k)) {
        if (!allowRepeat) throw conflict('DUPLICATE_PAPER_NO', 'This paper invoice number is already recorded for this customer', { paper_no: l.paper_no, customer_id: l.customer_id, in_this_posting: true });
        inPosting.push(l.paper_no); continue;
      }
      seen.add(k);
      const earlier = S.assertPaperNo(db, sid, l.customer_id, l.paper_no, allowDupPaper); if (earlier) repeated.push(earlier.id);
    }
    for (const { c, gross } of due.values()) if (c.credit_limit > 0) { const bal = customerBalance(db, c.id); if (bal + gross > c.credit_limit) throw conflict('CREDIT_LIMIT', 'This sale exceeds the customer credit limit', { customer: c.name, balance: bal, credit_limit: c.credit_limit, sale: gross }); }

    /* stock, tank by tank */
    const byTank = new Map(); for (const s of segs) byTank.set(s.pump.tank_id, (byTank.get(s.pump.tank_id) || 0) + s.rem);
    for (const [tid, q] of byTank) { const t = db.prepare('SELECT * FROM tanks WHERE id=?').get(tid); if (q > t.level_ml && !st.allow_negative) throw conflict('INSUFFICIENT_STOCK', 'Quantity exceeds the tank stock', { tank: t.name, available_ml: t.level_ml, needed_ml: q }); }

    /* the posting number follows the station's invoice numbers (imported ones included), so the sales register stays one row per posting */
    const no = 1 + Math.max(db.prepare('SELECT MAX(no) m FROM daily_postings WHERE station_id=?').get(sid).m || 0,
      db.prepare("SELECT MAX(CAST(ref AS INTEGER)) m FROM sales WHERE station_id=? AND ref GLOB '[0-9]*'").get(sid).m || 0);
    const pid = Number(db.prepare('INSERT INTO daily_postings(station_id,client_id,no,business_date,fuel_id,price_e4,ref,note,user_id) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(sid, clientId, no, date, fuelId, price, ref, note, user.id).lastInsertRowid);

    let n = 0, creditAmount = 0, cashAmount = 0;
    for (const p of plan) {   /* sales on one counter follow each other: each opens where the previous one closed */
      const seg = p.seg, open = seg.cursor, close = open + p.qty; seg.cursor = close;
      bookSale(db, user, st, { clientId: `post-${pid}-${++n}`, pump: seg.pump, date, qty: p.qty, open, close, priceE4: price, money: p.money, payType: p.line ? 'credit' : 'cash',
        custId: p.line ? p.line.customer_id : null, shift, note: p.line ? p.line.note : null, ref: String(no), paperNo: p.line ? p.line.paper_no : null, postingId: pid });
      if (p.line) creditAmount += p.money.gross; else cashAmount += p.money.gross;
    }
    for (const s of segs) if (s.cursor !== s.end) throw new Error('posting: counter allocation does not end at the reading');   // cannot happen; guards the books

    db.prepare(`UPDATE meter_reading_lines SET posting_id=? WHERE id IN (${group.map(() => '?').join(',')})`).run(pid, ...group.map((g) => g.id));
    db.prepare('UPDATE daily_postings SET quantity_ml=?, amount=?, credit_ml=?, credit_amount=? WHERE id=?').run(total, creditAmount + cashAmount, creditQty, creditAmount, pid);
    audit(db, user, sid, 'posting.create', 'daily_posting', pid, { no, date, fuel_id: fuelId, qty_ml: total, amount: creditAmount + cashAmount, credit_ml: creditQty, credit_amount: creditAmount, lines: credit.length, ...(repeated.length ? { duplicate_paper_of: repeated } : {}), ...(inPosting.length ? { repeated_in_posting: inPosting } : {}) });
    return getPosting(db, user, sid, pid);
  });
}

const POSTING_ROW = `SELECT dp.*, f.name fuel_name, u.name user_name, vu.name void_by_name FROM daily_postings dp JOIN fuels f ON f.id=dp.fuel_id
  LEFT JOIN users u ON u.id=dp.user_id LEFT JOIN users vu ON vu.id=dp.void_by`;
const withCash = (p) => ({ ...p, cash_ml: p.quantity_ml - p.credit_ml, cash_amount: p.amount - p.credit_amount });

/** The station archive (أرشيف المحطة): postings of a period, with totals of the live ones. */
function listPostings(db, user, sid, q) {
  need(user, 'read'); const st = station(db, user, sid);
  const to = V.date(q.to, 'to', { optional: true }) || '9999-12-31', from = V.date(q.from, 'from', { optional: true }) || '0000-01-01';
  const fuel = q.fuel_id ? V.int(Number(q.fuel_id), 'fuel_id', { min: 1 }) : null;
  const status = q.status ? V.oneOf(q.status, 'status', ['posted', 'voided']) : null;
  const rows = db.prepare(`${POSTING_ROW} WHERE dp.station_id=? AND dp.business_date BETWEEN ? AND ? AND (? IS NULL OR dp.fuel_id=?)
    AND (? IS NULL OR (?='voided') = (dp.voided_at IS NOT NULL)) ORDER BY dp.business_date DESC, dp.no DESC LIMIT 1000`).all(sid, from, to, fuel, fuel, status, status).map(withCash);
  const live = rows.filter((r) => !r.voided_at);
  const totals = live.reduce((t, r) => ({ n: t.n + 1, quantity_ml: t.quantity_ml + r.quantity_ml, amount: t.amount + r.amount, credit_ml: t.credit_ml + r.credit_ml, credit_amount: t.credit_amount + r.credit_amount }),
    { n: 0, quantity_ml: 0, amount: 0, credit_ml: 0, credit_amount: 0 });
  return { currency: st.currency, cur_dec: st.cur_dec, rows, totals: withCash(totals) };
}

function getPosting(db, user, sid, id) {
  need(user, 'read'); const st = station(db, user, sid);
  const p = db.prepare(`${POSTING_ROW} WHERE dp.id=? AND dp.station_id=?`).get(id, sid);
  if (!p) throw notFound('Posting');
  const sales = db.prepare(`SELECT s.id, s.pay_type, s.customer_id, c.name customer_name, c.ref customer_ref, s.quantity_ml, s.gross, s.paper_no, s.note, s.pump_id, pu.name pump_name,
      pu.machine_no, pu.counter_no, s.open_ml, s.close_ml, s.voided_at FROM sales s JOIN pumps pu ON pu.id=s.pump_id LEFT JOIN customers c ON c.id=s.customer_id WHERE s.posting_id=? ORDER BY s.id`).all(id);
  const readings = db.prepare(`SELECT l.*, mr.no reading_no, p.name pump_name, p.machine_no, p.counter_no FROM meter_reading_lines l JOIN meter_readings mr ON mr.id=l.reading_id
    JOIN pumps p ON p.id=l.pump_id WHERE l.posting_id=? ORDER BY p.machine_no, p.counter_no`).all(id);
  return { ...withCash(p), currency: st.currency, cur_dec: st.cur_dec, sales, readings };
}

/** «إلغاء الترحيل»: voids every sale of the posting with the reason (reversing journals and stock), puts each meter back to
    where the readings start, and the readings back to «waiting». Refused when a counter has moved since (a later sale or posting). */
function voidPosting(db, user, sid, id, reason) {
  need(user, 'sale.void'); station(db, user, sid);
  const r = V.str(reason, 'reason', { min: 3, max: 200 });
  return tx(db, () => {
    const p = scoped(db, 'daily_postings', id, sid, 'Posting');
    if (p.voided_at) throw conflict('ALREADY_VOIDED', 'This record is already voided');
    L.assertOpen(db, user.org_id, p.business_date);
    const sales = db.prepare('SELECT * FROM sales WHERE posting_id=? AND voided_at IS NULL ORDER BY id DESC').all(id);
    const lastClose = new Map(); for (const s of sales) lastClose.set(s.pump_id, Math.max(lastClose.get(s.pump_id) || 0, s.close_ml));
    for (const [pumpId, close] of lastClose) {
      const pump = db.prepare('SELECT * FROM pumps WHERE id=?').get(pumpId);
      if (pump.meter_ml !== close) throw conflict('LATER_SALES', 'This counter has later sales or postings; undo those first', { machine_no: pump.machine_no, counter_no: pump.counter_no, pump: pump.name });
    }
    for (const s of sales) S.voidSale(db, user, sid, s.id, r, { fromPosting: true });   // newest first: each puts its meter back to where it opened
    db.prepare('UPDATE meter_reading_lines SET posting_id=NULL WHERE posting_id=?').run(id);
    db.prepare("UPDATE daily_postings SET voided_at=datetime('now'), void_reason=?, void_by=? WHERE id=?").run(r, user.id, id);
    audit(db, user, sid, 'posting.void', 'daily_posting', id, { no: p.no, reason: r });
    return { ok: true };
  });
}

module.exports = { readingPumps, createReadings, listReadings, getReadings, cancelReadings, pendingPosting, createPosting, listPostings, getPosting, voidPosting };
