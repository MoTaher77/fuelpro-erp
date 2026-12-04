'use strict';
/* «الرسائل» — WhatsApp / SMS messages to customers and suppliers (0.54.0).
   One place writes every message: the org's own template (or the default one) filled with figures read from the books
   at that moment. FuelPro does not send anything by itself here: the screen opens WhatsApp or the phone's SMS app with
   the text, the user presses Send, and the screen records that it was opened (msg_log, no message text kept).
   The same compose() is what an automatic sender (a provider, later) will call. Read-only on the books. */
const S = require('./services');
const auth = require('./auth');
const V = require('./validate');
const { notFound, conflict, forbidden } = require('./errors');
const { need, station, customerBalance, partyBalances, tzToday, audit } = S;

/* default templates; {var} is replaced, a line whose every {var} is empty is left out */
const DEFAULTS = {
  sale: {
    ar: 'مرحباً {name}\nتم تسجيل فاتورة آجلة على حسابكم بتاريخ {date}:\n{fuel}: {qty} لتر × {price} = *{amount}*\nرقم الفاتورة: {paper_no}\nرصيد حسابكم الآن: *{balance}*\n\n{station}\n☎ {phones}',
    en: 'Hello {name}\nA credit sale was recorded on your account on {date}:\n{fuel}: {qty} L × {price} = *{amount}*\nInvoice no.: {paper_no}\nYour balance now: *{balance}*\n\n{station}\n☎ {phones}',
    fr: 'Bonjour {name}\nUne vente à crédit a été enregistrée sur votre compte le {date} :\n{fuel} : {qty} L × {price} = *{amount}*\nN° de facture : {paper_no}\nVotre solde : *{balance}*\n\n{station}\n☎ {phones}'
  },
  receipt: {
    ar: 'مرحباً {name}\nاستلمنا منكم مبلغ *{amount}* بتاريخ {date}\nسند قبض رقم {doc_no}\nرصيد حسابكم بعد الدفع: *{balance}*\n\nشكراً لكم\n{station}\n☎ {phones}',
    en: 'Hello {name}\nWe received *{amount}* from you on {date}\nReceipt no. {doc_no}\nYour balance after this payment: *{balance}*\n\nThank you\n{station}\n☎ {phones}',
    fr: 'Bonjour {name}\nNous avons reçu *{amount}* le {date}\nReçu n° {doc_no}\nVotre solde après ce paiement : *{balance}*\n\nMerci\n{station}\n☎ {phones}'
  },
  balance: {
    ar: 'مرحباً {name}\nرصيد حسابكم لدينا حتى {date}: *{balance}*\n\n{station}\n☎ {phones}',
    en: 'Hello {name}\nYour account balance with us on {date}: *{balance}*\n\n{station}\n☎ {phones}',
    fr: 'Bonjour {name}\nLe solde de votre compte au {date} : *{balance}*\n\n{station}\n☎ {phones}'
  },
  remind: {
    ar: 'مرحباً {name}\nنذكّركم بلطف بسداد المبلغ المستحق على حسابكم:\n*{balance}*\nآخر دفعة: {last_pay_date} {last_pay_amount}\n\nشكراً لتعاونكم\n{station}\n☎ {phones}',
    en: 'Hello {name}\nA kind reminder of the amount due on your account:\n*{balance}*\nLast payment: {last_pay_date} {last_pay_amount}\n\nThank you\n{station}\n☎ {phones}',
    fr: 'Bonjour {name}\nPetit rappel du montant dû sur votre compte :\n*{balance}*\nDernier paiement : {last_pay_date} {last_pay_amount}\n\nMerci\n{station}\n☎ {phones}'
  },
  supp_pay: {
    ar: 'مرحباً {name}\nتم دفع مبلغ *{amount}* لكم بتاريخ {date}\nسند صرف رقم {doc_no}\nرصيد حسابكم الآن: *{balance}*\n\n{station}\n☎ {phones}',
    en: 'Hello {name}\nWe paid you *{amount}* on {date}\nPayment voucher no. {doc_no}\nYour balance now: *{balance}*\n\n{station}\n☎ {phones}',
    fr: 'Bonjour {name}\nNous vous avons payé *{amount}* le {date}\nBon de paiement n° {doc_no}\nVotre solde : *{balance}*\n\n{station}\n☎ {phones}'
  },
  supp_balance: {
    ar: 'مرحباً {name}\nرصيد حسابكم لدينا حتى {date}: *{balance}*\n\n{station}\n☎ {phones}',
    en: 'Hello {name}\nYour account balance with us on {date}: *{balance}*\n\n{station}\n☎ {phones}',
    fr: 'Bonjour {name}\nLe solde de votre compte au {date} : *{balance}*\n\n{station}\n☎ {phones}'
  }
};
const KINDS = Object.keys(DEFAULTS);
const VARS = {
  sale: ['name', 'date', 'fuel', 'qty', 'price', 'amount', 'paper_no', 'balance', 'station', 'phones'],
  receipt: ['name', 'date', 'amount', 'doc_no', 'balance', 'station', 'phones'],
  balance: ['name', 'date', 'balance', 'station', 'phones'],
  remind: ['name', 'balance', 'last_pay_date', 'last_pay_amount', 'station', 'phones'],
  supp_pay: ['name', 'date', 'amount', 'doc_no', 'balance', 'station', 'phones'],
  supp_balance: ['name', 'date', 'balance', 'station', 'phones']
};
const LANGS = ['ar', 'en', 'fr'];
const WORDS = {
  ar: { owes: 'عليكم', ours: 'لكم', cur: { YER: 'ريال', SAR: 'ريال سعودي', USD: 'دولار', AED: 'درهم' } },
  en: { owes: 'due from you', ours: 'in your favour', cur: {} },
  fr: { owes: 'à votre charge', ours: 'en votre faveur', cur: {} }
};

/** fill a template: {var} → value; a line whose every {var} came out empty is dropped; blank runs collapse */
function fill(body, vars) {
  const out = [];
  for (const line of String(body).split('\n')) {
    const names = [...line.matchAll(/\{(\w+)\}/g)].map(m => m[1]);
    if (names.length && names.every(n => vars[n] == null || String(vars[n]).trim() === '')) continue;
    out.push(line.replace(/\{(\w+)\}/g, (m, n) => (vars[n] == null ? '' : String(vars[n]))).replace(/[ \t]+$/, ''));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* integer division rounding half away from zero (Numbers: every value here is far below 2^53) */
const rdiv = (a, b) => Math.sign(a) * Math.floor((Math.abs(a) + b / 2) / b);
/* money in minor units → text with the station's shown decimals; never a float */
function amountText(st, v) {
  const d = st.cur_dec, dd = Math.min(d, st.disp_dec ?? d);
  const q = d > dd ? rdiv(Math.abs(v), 10 ** (d - dd)) : Math.abs(v);
  const int = Math.trunc(q / 10 ** dd), frac = q % 10 ** dd;
  const s = String(int).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (dd && frac ? '.' + String(frac).padStart(dd, '0').replace(/0+$/, '') : '');
  return (v < 0 ? '-' : '') + s;
}
/* a price per litre (minor units x 10^4) with up to two digits more than the currency's own, trailing zeros dropped */
function priceText(st, e4) {
  const dec = st.cur_dec + 2, q = rdiv(e4, 100), int = Math.trunc(q / 10 ** dec), frac = String(q % 10 ** dec).padStart(dec, '0').replace(/0+$/, '');
  return String(int).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (dec && frac ? '.' + frac : '');
}
const curWord = (st, lang) => (WORDS[lang].cur[st.currency] || st.currency);
const money = (st, lang, v) => `${amountText(st, v)} ${curWord(st, lang)}`;
/* a balance with who owes whom: customer side positive = they owe us; supplier side positive = we owe them */
function balanceText(st, lang, v, side) {
  if (!v) return money(st, lang, 0);
  const theyOwe = side === 'customer' ? v > 0 : v < 0;
  return `${money(st, lang, Math.abs(v))} (${theyOwe ? WORDS[lang].owes : WORDS[lang].ours})`;
}
const dmy = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const qtyText = (ml) => { const l = Math.round(ml / 10) / 100; return l.toLocaleString('en-US', { maximumFractionDigits: 2 }); };

/* a phone number as digits with the country code, from what was typed on the card (same rule as the screen) */
const CC = { YER: '967', SAR: '966', AED: '971', OMR: '968', KWD: '965', QAR: '974', BHD: '973', EGP: '20', JOD: '962' };
function intlNumber(raw, currency) {
  let d = String(raw || '').replace(/[^\d+]/g, ''); if (!d) return '';
  const cc = CC[currency] || '';
  if (d.startsWith('+')) return d.slice(1).replace(/\D/g, '');
  if (d.startsWith('00')) return d.slice(2);
  if (cc && d.startsWith(cc) && d.length > cc.length + 7) return d;
  if (cc && d.startsWith('0')) return cc + d.slice(1);
  if (cc && d.length <= 9) return cc + d;
  return d;
}

function template(db, orgId, kind, lang) {
  const row = db.prepare('SELECT body FROM msg_templates WHERE org_id=? AND key=?').get(orgId, kind);
  return row ? row.body : DEFAULTS[kind][lang];
}
const langOf = (q) => (LANGS.includes(q && q.lang) ? q.lang : 'ar');

function listTemplates(db, user, q) {
  need(user, 'read'); const lang = langOf(q);
  const own = new Map(db.prepare('SELECT key, body, updated_at FROM msg_templates WHERE org_id=?').all(user.org_id).map(r => [r.key, r]));
  return KINDS.map(k => ({ key: k, body: own.has(k) ? own.get(k).body : DEFAULTS[k][lang], default: DEFAULTS[k][lang], custom: own.has(k), vars: VARS[k], updated_at: own.has(k) ? own.get(k).updated_at : null }));
}
function setTemplate(db, user, key, b) {
  need(user, 'config.edit'); V.oneOf(key, 'key', KINDS);
  const body = V.str(b && b.body, 'body', { max: 1000, optional: true }) || '';
  if (!body.trim()) {
    db.prepare('DELETE FROM msg_templates WHERE org_id=? AND key=?').run(user.org_id, key);
  } else {
    db.prepare(`INSERT INTO msg_templates(org_id,key,body,updated_by) VALUES(?,?,?,?)
      ON CONFLICT(org_id,key) DO UPDATE SET body=excluded.body, updated_by=excluded.updated_by, updated_at=datetime('now')`).run(user.org_id, key, body, user.id);
  }
  audit(db, user, null, body.trim() ? 'msg.template' : 'msg.template.reset', 'msg_template', null, { key });
  return listTemplates(db, user, b).find(t => t.key === key);
}

function brandOf(db, user) {
  const b = db.prepare('SELECT name, phones FROM org_brand WHERE org_id=?').get(user.org_id) || {};
  return { station: b.name || db.prepare('SELECT name FROM orgs WHERE id=?').get(user.org_id).name, phones: b.phones || '' };
}
const canSupp = (user) => ['supplier.manage', 'supplier.pay', 'report.read'].some(p => auth.can(user, p));
function party(db, type, id, sid) {
  const row = db.prepare(`SELECT id, name, phone FROM ${type === 'customer' ? 'customers' : 'suppliers'} WHERE id=? AND station_id=?`).get(id, sid);
  if (!row) throw notFound(type === 'customer' ? 'Customer' : 'Supplier');
  return row;
}
/* the customer's last payment (a credit on receivables): date and amount */
function lastPay(db, cid) {
  return db.prepare(`SELECT j.business_date d, l.credit v FROM journal_lines l JOIN journals j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id
    WHERE l.party_type='customer' AND l.party_id=? AND a.sys='ar' AND j.status='posted' AND l.credit>0 ORDER BY j.business_date DESC, j.id DESC LIMIT 1`).get(cid);
}

/**
 * Write one message (or several for kind remind / balance / supp_balance with ids=1,2,3).
 * q: { kind, id (sale / voucher / party), party_id (a voucher with several parties), ids, lang }
 * → { kind, party_type, party_id, name, phone, to, text }  (to = digits with the country code, '' when no number)
 */
function compose(db, user, sid, q) {
  const st = station(db, user, sid); const lang = langOf(q); const kind = V.oneOf(q.kind, 'kind', KINDS);
  const base = brandOf(db, user), today = tzToday(st.timezone), body = template(db, user.org_id, kind, lang);
  /* vars are kept for the automatic sender (src/wa.js), which fills Meta's approved template with them */
  const make = (ptype, p, vars) => { const all = { ...base, name: p.name, ...vars }; return { kind, party_type: ptype, party_id: p.id, name: p.name, phone: p.phone || '', to: intlNumber(p.phone, st.currency), text: fill(body, all), vars: all }; };

  if (kind === 'sale') {
    need(user, 'read');
    const s = db.prepare('SELECT s.*, f.name fuel FROM sales s JOIN fuels f ON f.id=s.fuel_id WHERE s.id=? AND s.station_id=?').get(V.int(Number(q.id), 'id', { min: 1 }), sid);
    if (!s) throw notFound('Sale');
    if (s.pay_type !== 'credit' || !s.customer_id) throw conflict('NOT_CREDIT', 'Only a credit sale has a customer to tell');
    if (s.voided_at) throw conflict('VOIDED', 'This sale is voided');
    const c = party(db, 'customer', s.customer_id, sid);
    return make('customer', c, { date: dmy(s.business_date), fuel: s.fuel, qty: qtyText(s.quantity_ml), price: priceText(st, s.price_e4), amount: money(st, lang, s.gross),
      paper_no: s.paper_no || '', balance: balanceText(st, lang, customerBalance(db, c.id), 'customer') });
  }
  /* a collection typed on the customer screen (payments) or a supplier payment (supplier_payments): src=payment */
  if ((kind === 'receipt' || kind === 'supp_pay') && q.src === 'payment') {
    const cust = kind === 'receipt';
    if (cust) need(user, 'read'); else if (!canSupp(user)) throw forbidden();
    const row = db.prepare(`SELECT * FROM ${cust ? 'payments' : 'supplier_payments'} WHERE id=? AND station_id=?`).get(V.int(Number(q.id), 'id', { min: 1 }), sid);
    if (!row) throw notFound('Payment');
    if (row.voided_at) throw conflict('VOIDED', 'This payment is voided');
    const ptype = cust ? 'customer' : 'supplier', p = party(db, ptype, cust ? row.customer_id : row.supplier_id, sid);
    const bal = cust ? customerBalance(db, p.id) : require('./ops').supplierBalance(db, p.id);
    return make(ptype, p, { date: dmy(row.business_date), amount: money(st, lang, row.amount), doc_no: String(row.id), balance: balanceText(st, lang, bal, ptype) });
  }
  if (kind === 'receipt' || kind === 'supp_pay') {
    need(user, 'journal.read');
    const v = db.prepare('SELECT * FROM vouchers WHERE id=? AND station_id=?').get(V.int(Number(q.id), 'id', { min: 1 }), sid);
    if (!v) throw notFound('Voucher');
    if (v.voided_at) throw conflict('VOIDED', 'This voucher is voided');
    const ptype = kind === 'receipt' ? 'customer' : 'supplier';
    const lines = db.prepare('SELECT party_id, SUM(amount) amount FROM voucher_lines WHERE voucher_id=? AND party_type=? GROUP BY party_id ORDER BY MIN(id)').all(v.id, ptype);
    const pick = q.party_id ? lines.find(l => l.party_id === Number(q.party_id)) : lines[0];
    if (!pick) throw conflict('NO_PARTY', 'This voucher names no ' + ptype);
    const p = party(db, ptype, pick.party_id, sid);
    const bal = ptype === 'customer' ? customerBalance(db, p.id) : require('./ops').supplierBalance(db, p.id);
    return make(ptype, p, { date: dmy(v.business_date), amount: money(st, lang, pick.amount), doc_no: v.ref_no || String(v.id), balance: balanceText(st, lang, bal, ptype) });
  }
  /* balances and reminders: one or many parties */
  const ptype = kind === 'supp_balance' ? 'supplier' : 'customer';
  if (ptype === 'supplier') { if (!canSupp(user)) throw forbidden(); } else need(user, 'read');
  const ids = String(q.ids || q.id || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
  if (!ids.length) V.int(undefined, 'id');
  if (ids.length > 500) throw conflict('TOO_MANY', 'At most 500 at a time');
  const bals = partyBalances(db, ptype, sid);
  const out = ids.map(id => {
    const p = party(db, ptype, id, sid), bal = bals.get(id) || 0;
    const vars = { date: dmy(today), balance: balanceText(st, lang, bal, ptype) };
    if (kind === 'remind') { const lp = lastPay(db, id); if (lp) { vars.last_pay_date = dmy(lp.d); vars.last_pay_amount = '— ' + money(st, lang, lp.v); } }
    return make(ptype, p, vars);
  });
  return q.ids ? out : out[0];
}

/* the screen says a message was opened in WhatsApp / the SMS app (the text itself is not kept) */
function logSent(db, user, sid, b) {
  need(user, 'read'); station(db, user, sid);
  const kind = V.oneOf(b.kind, 'kind', [...KINDS, 'owner_day', 'owner_alerts', 'other']);
  const channel = V.oneOf(b.channel, 'channel', ['wa', 'sms']);
  const ptype = b.party_type ? V.oneOf(b.party_type, 'party_type', ['customer', 'supplier']) : null;
  const pid = ptype ? V.int(Number(b.party_id), 'party_id', { min: 1 }) : null;
  if (ptype) party(db, ptype, pid, sid);
  const refId = b.ref_id ? V.int(Number(b.ref_id), 'ref_id', { min: 1 }) : null;
  const r = db.prepare('INSERT INTO msg_log(org_id,station_id,user_id,kind,channel,party_type,party_id,ref_id) VALUES(?,?,?,?,?,?,?,?)')
    .run(user.org_id, sid, user.id, kind, channel, ptype, pid, refId);
  return { id: Number(r.lastInsertRowid) };
}
function listLog(db, user, sid, q) {
  need(user, 'report.read'); const st = station(db, user, sid);
  const to = V.date(q.to, 'to', { optional: true }) || tzToday(st.timezone), from = V.date(q.from, 'from', { optional: true }) || S.addDays(to, -30);
  return db.prepare(`SELECT m.id, m.at, m.kind, m.channel, m.party_type, m.party_id, m.ref_id, u.name user_name,
      CASE m.party_type WHEN 'customer' THEN (SELECT name FROM customers WHERE id=m.party_id) WHEN 'supplier' THEN (SELECT name FROM suppliers WHERE id=m.party_id) END party_name
    FROM msg_log m LEFT JOIN users u ON u.id=m.user_id WHERE m.station_id=? AND m.at>=? AND m.at<? ORDER BY m.id DESC LIMIT 500`).all(sid, from, S.addDays(to, 1));
}

module.exports = { DEFAULTS, KINDS, fill, amountText, money, intlNumber, party, brandOf, listTemplates, setTemplate, compose, logSent, listLog };
