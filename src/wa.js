'use strict';
/* «الإرسال التلقائي» — WhatsApp through Meta's Cloud API (0.55.0, ADR-51).
   A business-started WhatsApp message must be one of the org's templates approved by Meta, so every automatic message is
   a template (fp_credit_sale, fp_receipt, …) filled with the values compose() reads from the books.
   Flow: a credit sale / collection / payment is saved → queue() writes a row in wa_outbox (after the document's own
   transaction, never inside it, and a failure here never fails the document) → the sender sends due rows, retries a
   failure up to 5 times (1, 2, 4, 8 minutes apart) and records the result. The token is sealed with APP_SECRET and never
   returned by the API. Nothing here writes to the books. */
const S = require('./services');
const auth = require('./auth');
const V = require('./validate');
const MS = require('./messages');
const TG = require('./telegram');   // the second channel (0.56.0, ADR-52): the outbox tries the channels in the order chosen there
const B = require('./books');
const PD = require('./pdfdoc');
const WH = require('./wahook');
const crypto = require('node:crypto');
const { seal, unseal } = require('./totp');
const { HttpError, forbidden, conflict, notFound, bad } = require('./errors');
const { need, station, tzToday } = S;

const API = () => `https://graph.facebook.com/${process.env.WA_API_VERSION || 'v23.0'}`;
const AUTO_KINDS = ['sale', 'receipt', 'supp_pay', 'owner_day'];
const MANUAL_KINDS = ['sale', 'receipt', 'supp_pay', 'balance', 'remind', 'supp_balance'];
/* the template each kind uses, and which compose() values go in {{1}}, {{2}}, … (the texts are in docs/WHATSAPP.md) */
const TEMPLATES = {
  sale: ['fp_credit_sale', ['name', 'date', 'qty', 'fuel', 'amount', 'balance']],
  receipt: ['fp_receipt', ['name', 'amount', 'date', 'doc_no', 'balance']],
  supp_pay: ['fp_supp_pay', ['name', 'amount', 'date', 'doc_no', 'balance']],
  balance: ['fp_balance', ['name', 'date', 'balance']],
  supp_balance: ['fp_balance', ['name', 'date', 'balance']],
  remind: ['fp_remind', ['name', 'balance']],
  owner_day: ['fp_owner_day', ['date', 'sales', 'cash', 'credit', 'expenses']],
  /* a PDF file (statement, report) from the station number (0.58.0): a DOCUMENT header + {{1}} the name, {{2}} what is attached */
  statement: ['fp_statement', ['name', 'title']]
};
const MAX_TRIES = 5;

const json = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
function row(db, orgId) { return db.prepare('SELECT * FROM wa_settings WHERE org_id=?').get(orgId) || null; }
/* the org's settings as the sender needs them; WA_TOKEN / WA_PHONE_ID in the environment win (one-org servers) */
function config(db, orgId) {
  const r = row(db, orgId); if (!r) return null;
  let token = process.env.WA_TOKEN || null;
  if (!token && r.token) { try { token = unseal(r.token).toString('utf8'); } catch { token = null; } }
  return { enabled: !!r.enabled, phoneId: process.env.WA_PHONE_ID || r.phone_id, token, lang: r.lang || 'ar', kinds: json(r.kinds, {}), templates: json(r.templates, {}), ownerPhone: r.owner_phone, dayHour: r.day_hour };
}
/* the language of the words inside the values (currency, «عليكم»): ar | en | fr from Meta's code (ar, en_US, fr) */
const wl = (c) => { const l = String((c && c.lang) || 'ar').slice(0, 2); return ['ar', 'en', 'fr'].includes(l) ? l : 'ar'; };
const ready = (c) => !!(c && c.enabled && c.phoneId && c.token);
const ownerOnly = (user) => { if (!auth.ORG_WIDE.has(user.role)) throw forbidden(); };

function getSettings(db, user) {
  need(user, 'config.edit');
  let r = row(db, user.org_id) || {};
  /* the webhook's verify token: random, made once the owner first opens the settings (Meta asks for it with the Callback URL) */
  if (!r.verify_token && auth.ORG_WIDE.has(user.role)) {
    db.prepare("INSERT INTO wa_settings(org_id,verify_token) VALUES(?,?) ON CONFLICT(org_id) DO UPDATE SET verify_token=COALESCE(verify_token, excluded.verify_token)").run(user.org_id, 'fp_' + crypto.randomBytes(16).toString('hex'));
    r = row(db, user.org_id);
  }
  const c = config(db, user.org_id);
  const tpl = json(r.templates, {});
  return { hook: { verify_token: auth.ORG_WIDE.has(user.role) ? r.verify_token || null : null, secret_set: !!(r.app_secret || process.env.WA_APP_SECRET), secret_from_env: !!process.env.WA_APP_SECRET, last_at: r.hook_at || null },
    enabled: !!r.enabled, phone_id: r.phone_id || '', token_set: !!(c && c.token), token_from_env: !!process.env.WA_TOKEN, sealed: !!process.env.APP_SECRET,
    lang: r.lang || 'ar', kinds: json(r.kinds, {}), owner_phone: r.owner_phone || '', day_hour: r.day_hour ?? null,
    templates: Object.fromEntries(Object.entries(TEMPLATES).map(([k, [name, vars]]) => [k, { name: tpl[k] || name, default: name, vars }])), auto_kinds: AUTO_KINDS };
}
function setSettings(db, user, b) {
  need(user, 'config.edit'); ownerOnly(user); V.obj(b, 'body');
  const cur = row(db, user.org_id) || {};
  const phoneId = b.phone_id === undefined ? (cur.phone_id ?? null) : (V.str(b.phone_id, 'phone_id', { max: 40, optional: true }) || null);
  if (phoneId && !/^\d{5,30}$/.test(phoneId)) throw bad('VALIDATION', 'phone_id must be the digits of the Phone Number ID');
  let token = cur.token || null;
  if (b.token !== undefined) { const t = V.str(b.token, 'token', { max: 1000, optional: true }) || ''; token = t.trim() ? seal(Buffer.from(t.trim(), 'utf8')) : null; }
  const lang = b.lang === undefined ? (cur.lang || 'ar') : V.str(b.lang, 'lang', { max: 10 });
  const kinds = b.kinds === undefined ? json(cur.kinds, {}) : Object.fromEntries(AUTO_KINDS.map(k => [k, !!(b.kinds && b.kinds[k])]));
  const templates = b.templates === undefined ? json(cur.templates, {}) : Object.fromEntries(Object.keys(TEMPLATES).filter(k => b.templates[k]).map(k => {
    const n = V.str(b.templates[k], 'templates.' + k, { max: 60 }); if (!/^[a-z0-9_]+$/.test(n)) throw bad('VALIDATION', 'A template name is lowercase letters, digits and _'); return [k, n]; }));
  const owner = b.owner_phone === undefined ? (cur.owner_phone ?? null) : (V.str(b.owner_phone, 'owner_phone', { max: 40, optional: true }) || null);
  const hour = b.day_hour === undefined ? (cur.day_hour ?? null) : (b.day_hour === null || b.day_hour === '' ? null : V.int(Number(b.day_hour), 'day_hour', { min: 0, max: 23 }));
  const enabled = b.enabled === undefined ? (cur.enabled || 0) : (V.bool(b.enabled) ? 1 : 0);
  let appSecret = cur.app_secret || null;   // the Meta app's secret: checks that a webhook call really comes from Meta (0.58.0)
  if (b.app_secret !== undefined) {
    const t = (V.str(b.app_secret, 'app_secret', { max: 200, optional: true }) || '').trim();
    if (t && !/^[A-Za-z0-9]{16,128}$/.test(t)) throw bad('VALIDATION', 'The App Secret is the letters and digits shown in the Meta app (Settings → Basic)');
    appSecret = t ? seal(Buffer.from(t, 'utf8')) : null;
  }
  db.prepare(`INSERT INTO wa_settings(org_id,enabled,phone_id,token,lang,kinds,templates,owner_phone,day_hour,updated_by,app_secret) VALUES(?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(org_id) DO UPDATE SET enabled=excluded.enabled, phone_id=excluded.phone_id, token=excluded.token, lang=excluded.lang, kinds=excluded.kinds,
      templates=excluded.templates, owner_phone=excluded.owner_phone, day_hour=excluded.day_hour, updated_by=excluded.updated_by, app_secret=excluded.app_secret, updated_at=datetime('now')`)
    .run(user.org_id, enabled, phoneId, token, lang, JSON.stringify(kinds), JSON.stringify(templates), owner, hour, user.id, appSecret);
  /* the audit says what changed, never the token or the secret */
  S.audit(db, user, null, 'wa.settings', 'wa_settings', null, { fields: Object.keys(b).map(k => (k === 'token' || k === 'app_secret' ? k + '(changed)' : k)) });
  return getSettings(db, user);
}

/* a template parameter: one line, no tabs, no runs of spaces, never empty (Meta refuses those) */
const param = (v) => { const t = String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim(); return t || '-'; };
function payload(to, template, lang, params) {
  return { messaging_product: 'whatsapp', to, type: 'template', template: { name: template, language: { code: lang },
    ...(params.length ? { components: [{ type: 'body', parameters: params.map(t => ({ type: 'text', text: t })) }] } : {}) } };
}
/** one HTTPS call to Meta; resolves { ok, id } or { ok:false, error, retry } — retry=false for errors a retry cannot fix */
async function post(cfg, body, fetchImpl) {
  const f = fetchImpl || globalThis.fetch;
  if (typeof f !== 'function') return { ok: false, error: 'NO_NETWORK', retry: false };
  try {
    const res = await f(`${API()}/${cfg.phoneId}/messages`, { method: 'POST', headers: { Authorization: 'Bearer ' + cfg.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.messages && j.messages[0]) return { ok: true, id: j.messages[0].id };
    const e = j.error || {};
    const msg = [e.code, e.error_subcode, e.message || res.statusText].filter(Boolean).join(' ').slice(0, 300);
    /* 401/403 (token), 400 (template / number) will not get better by waiting; 429 and 5xx may */
    return { ok: false, error: msg || String(res.status), retry: res.status === 429 || res.status >= 500 };
  } catch (err) { return { ok: false, error: String(err && err.message || err).slice(0, 300), retry: true }; }
}

/** put one message in the outbox (the values come from compose(), so the books decide what is said) */
function enqueue(db, user, sid, kind, m, extra = {}) {
  const cfg = config(db, user.org_id), [defName, vars] = TEMPLATES[kind];
  const template = (cfg && cfg.templates[kind]) || defName, lang = (cfg && cfg.lang) || 'ar';
  const params = vars.map(v => param(m.vars[v]));
  const off = m.party_type ? db.prepare(`SELECT msg_off FROM ${m.party_type === 'customer' ? 'customers' : 'suppliers'} WHERE id=?`).get(m.party_id) : null;
  /* a channel that can carry it: WhatsApp (set up, and a phone number) or Telegram (set up, and the party linked to the bot) */
  const can = { wa: ready(cfg) && !!m.to, tg: TG.ready(db, user.org_id) && TG.chatsFor(db, { org_id: user.org_id, kind, party_type: m.party_type, party_id: m.party_id }).length > 0 };
  const skip = off && off.msg_off ? 'OPTED_OUT' : TG.order(db, user.org_id).some(ch => can[ch]) ? null : (!m.to && !can.tg ? 'NO_PHONE' : 'TG_NOT_LINKED');
  /* next_at: now, unless the caller says when it is due (the pass that queues the owner's summary: see ownerDays) */
  const r = db.prepare(`INSERT INTO wa_outbox(org_id,station_id,kind,party_type,party_id,ref_id,ref_date,to_number,template,lang,params,status,last_error,user_id,text,next_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,COALESCE(?, datetime('now')))`).run(user.org_id, sid, kind, m.party_type || null, m.party_id || null, extra.ref_id || null, extra.ref_date || null,
    m.to || '-', template, lang, JSON.stringify(params), skip ? 'cancelled' : 'queued', skip, user.id || null, m.text || null, extra.next_at || null);
  return { id: Number(r.lastInsertRowid), status: skip ? 'cancelled' : 'queued', reason: skip };
}

/**
 * After a document is saved: queue the customer's / supplier's message when automatic sending is on for that kind.
 * doc: 'sale' | 'voucher' | 'payment' | 'supplier_payment'. Never throws (the document is already saved).
 */
function afterDoc(db, user, sid, doc, id) {
  try {
    const cfg = config(db, user.org_id); if (!ready(cfg) && !TG.ready(db, user.org_id)) return [];
    const kinds = (cfg && cfg.kinds) || {}, out = [];
    if (doc === 'sale') {
      const s = db.prepare('SELECT pay_type, customer_id FROM sales WHERE id=? AND station_id=?').get(id, sid);
      if (kinds.sale && s && s.pay_type === 'credit' && s.customer_id) out.push(enqueue(db, user, sid, 'sale', MS.compose(db, user, sid, { kind: 'sale', id, lang: wl(cfg) }), { ref_id: id }));
    } else if (doc === 'voucher') {
      const v = db.prepare('SELECT kind FROM vouchers WHERE id=? AND station_id=?').get(id, sid); if (!v) return [];
      const kind = v.kind === 'receipt' ? 'receipt' : 'supp_pay'; if (!kinds[kind]) return [];
      const parties = db.prepare('SELECT DISTINCT party_id FROM voucher_lines WHERE voucher_id=? AND party_type=?').all(id, kind === 'receipt' ? 'customer' : 'supplier');
      for (const p of parties) out.push(enqueue(db, user, sid, kind, MS.compose(db, user, sid, { kind, id, party_id: p.party_id, lang: wl(cfg) }), { ref_id: id }));
    } else if (doc === 'payment' || doc === 'supplier_payment') {
      const kind = doc === 'payment' ? 'receipt' : 'supp_pay'; if (!kinds[kind]) return [];
      out.push(enqueue(db, user, sid, kind, MS.compose(db, user, sid, { kind, id, src: 'payment', lang: wl(cfg) }), { ref_id: id }));
    }
    if (out.length && wake) wake();
    return out;
  } catch (e) { console.warn('[wa] could not queue a message:', e && e.message); return []; }
}

/** «أرسل عبر النظام» from a message dialog: the same compose(), queued now whatever the kind switches say */
function sendNow(db, user, sid, b) {
  station(db, user, sid); V.obj(b, 'body');
  const cfg = config(db, user.org_id); if (!ready(cfg) && !TG.ready(db, user.org_id)) throw conflict('WA_OFF', 'Automatic WhatsApp is not set up');
  const kind = V.oneOf(b.kind, 'kind', MANUAL_KINDS);
  if (['balance', 'remind', 'supp_balance'].includes(kind)) need(user, 'report.read');   // statements and reminders cost money per message: not for every cashier
  const q = { kind, id: b.id, party_id: b.party_id, src: b.src, ids: Array.isArray(b.ids) ? b.ids.join(',') : undefined, lang: wl(cfg) };
  const ms = [].concat(MS.compose(db, user, sid, q));   // compose checks the permission for that kind
  const res = ms.map(m => enqueue(db, user, sid, kind, m, { ref_id: ['sale', 'receipt', 'supp_pay'].includes(kind) ? Number(b.id) : null }));
  if (wake) wake();
  return { queued: res.filter(r => r.status === 'queued').length, skipped: res.filter(r => r.status !== 'queued').map(r => r.reason), ids: res.map(r => r.id) };
}

/* a test message: Meta's own «hello_world» template (every account has it) to the number typed, sent at once */
async function test(db, user, b, fetchImpl) {
  need(user, 'config.edit'); ownerOnly(user);
  const cfg = config(db, user.org_id); if (!cfg || !cfg.phoneId || !cfg.token) throw conflict('WA_OFF', 'Type the Phone Number ID and the token first');
  const st = db.prepare('SELECT currency FROM stations WHERE org_id=? ORDER BY id LIMIT 1').get(user.org_id) || {};
  const to = MS.intlNumber(V.str(b && b.to, 'to', { max: 40 }), st.currency);
  let r = await post(cfg, payload(to, (b && b.template) || 'hello_world', (b && b.lang) || 'en_US', []), fetchImpl), via = 'template', hint = null;
  /* 131058: Meta's sample hello_world goes out only from its public test numbers; a real number is tested with a plain text,
     (also on 131037, a display name still in review: Meta's own setup page then still sends a text into an open chat),
     which Meta delivers only inside the 24-hour window that opens when that phone writes to the station number first (131047) */
  if (!r.ok && !(b && b.template) && /^(131058|131037)\b/.test(r.error || '')) {
    via = 'text'; r = await post(cfg, { messaging_product: 'whatsapp', to, type: 'text', text: { body: 'FuelPro ✓' } }, fetchImpl);
    if (!r.ok && /^131047\b/.test(r.error || '')) hint = 'window';
  }
  S.audit(db, user, null, 'wa.test', 'wa_settings', null, { ok: r.ok, via });
  return { ok: r.ok, to, id: r.id || null, error: r.error || null, via, hint };
}

function listOutbox(db, user, sid, q) {
  need(user, 'report.read'); const st = station(db, user, sid);
  const to = V.date(q.to, 'to', { optional: true }) || tzToday(st.timezone), from = V.date(q.from, 'from', { optional: true }) || S.addDays(to, -30);
  const status = q.status ? V.oneOf(q.status, 'status', ['queued', 'sent', 'failed', 'cancelled']) : null;
  /* the outbox, plus the PDF files sent from the station number (0.58.0: src='pdf', no retry); dlv = what Meta said afterwards (webhook) */
  const PARTY = (t) => `CASE ${t}.party_type WHEN 'customer' THEN (SELECT name FROM customers WHERE id=${t}.party_id) WHEN 'supplier' THEN (SELECT name FROM suppliers WHERE id=${t}.party_id) END`;
  return db.prepare(`SELECT * FROM (
    SELECT 'outbox' src, o.id, o.kind, o.party_type, o.party_id, o.ref_id, o.ref_date, o.to_number, o.template, o.status, o.tries, o.last_error, o.created_at, o.sent_at, o.channel, o.dlv, o.dlv_at, o.dlv_error, u.name user_name,
      (SELECT group_concat(a.channel || ':' || CASE a.ok WHEN 1 THEN 'ok' ELSE coalesce(a.error, 'x') END, ' | ') FROM msg_attempts a WHERE a.outbox_id=o.id) attempts, ${PARTY('o')} party_name, NULL file_name
    FROM wa_outbox o LEFT JOIN users u ON u.id=o.user_id WHERE o.station_id=? AND o.created_at>=? AND o.created_at<? AND (? IS NULL OR o.status=?)
    UNION ALL
    SELECT 'pdf', a.id, 'pdf', a.party_type, a.party_id, NULL, NULL, coalesce(a.to_number, '-'), NULL, CASE a.ok WHEN 1 THEN 'sent' ELSE 'failed' END, 1, a.error, a.at, CASE a.ok WHEN 1 THEN a.at END, 'wa', a.dlv, a.dlv_at, a.dlv_error, u.name,
      NULL, CASE WHEN a.party_type IN ('customer','supplier') THEN ${PARTY('a')} END, a.file_name
    FROM msg_attempts a LEFT JOIN users u ON u.id=a.user_id WHERE a.station_id=? AND a.kind='pdf' AND a.channel='wa' AND a.at>=? AND a.at<? AND (? IS NULL OR (CASE a.ok WHEN 1 THEN 'sent' ELSE 'failed' END)=?)
  ) ORDER BY created_at DESC, id DESC LIMIT 500`)
    .all(sid, from, S.addDays(to, 1), status, status, sid, from, S.addDays(to, 1), status, status);
}
function retry(db, user, sid, id) {
  need(user, 'config.edit'); station(db, user, sid);
  const o = db.prepare('SELECT * FROM wa_outbox WHERE id=? AND station_id=?').get(id, sid); if (!o) throw notFound('Message');
  if (o.status === 'sent') throw conflict('ALREADY_SENT', 'This message was sent');
  if (o.to_number === '-' && !TG.chatsFor(db, o).length) throw conflict('NO_PHONE', 'No phone number');
  db.prepare("UPDATE wa_outbox SET status='queued', tries=0, next_at=datetime('now'), last_error=NULL WHERE id=?").run(id);
  if (wake) wake();
  return { ok: true };
}
/* the per-party «no automatic messages» switch */
function optOut(db, user, sid, b) {
  station(db, user, sid); V.obj(b, 'body');
  const type = V.oneOf(b.party_type, 'party_type', ['customer', 'supplier']);
  need(user, type === 'customer' ? 'customer.edit' : 'supplier.manage');
  const p = MS.party(db, type, V.int(Number(b.party_id), 'party_id', { min: 1 }), sid);
  const off = V.bool(b.off) ? 1 : 0;
  db.prepare(`UPDATE ${type === 'customer' ? 'customers' : 'suppliers'} SET msg_off=? WHERE id=?`).run(off, p.id);
  S.audit(db, user, sid, 'wa.optout', type, p.id, { off: !!off });
  return { ok: true, off: !!off };
}

/* ---------------- PDF files from the station number (0.58.0, ADR-54) ---------------- */
const WA_MAX = 100 * 1000 * 1000;   // Meta's limit for a document
const PTYPES = ['customer', 'supplier', 'owner'];
/** who gets the file and on which number; permission, settings and number are checked before any drawing */
function pdfTarget(db, user, sid, b) {
  const st = station(db, user, sid); V.obj(b, 'body'); need(user, 'report.read');
  const type = V.oneOf(b.party_type, 'party_type', PTYPES);
  const p = type === 'owner' ? null : MS.party(db, type, V.int(Number(b.party_id), 'party_id', { min: 1 }), sid);
  const cfg = config(db, user.org_id); if (!ready(cfg)) throw conflict('WA_OFF', 'Automatic WhatsApp is not set up');
  const to = MS.intlNumber(type === 'owner' ? cfg.ownerPhone : p.phone, st.currency);
  if (!to) throw conflict(type === 'owner' ? 'WA_NO_OWNER' : 'NO_PHONE', type === 'owner' ? 'Type the owner\'s number in the WhatsApp settings' : 'No phone number');
  return { type, p, cfg, to, name: type === 'owner' ? (user.name || MS.brandOf(db, user).station) : p.name };
}
const safeName = (s) => { let n = String(s).replace(/[\\/:*?"<>|\r\n\t]+/g, '-').trim().slice(0, 150) || 'FuelPro'; if (!/\.pdf$/i.test(n)) n += '.pdf'; return n; };
const pdfMeta = (b) => ({ fileName: safeName(V.str(b.file_name, 'file_name', { max: 200 })), caption: V.str(b.caption, 'caption', { max: 1000, optional: true }) || '' });
/** the file to Meta's media store; resolves { ok, id } or { ok:false, error } */
async function upload(cfg, buf, fileName, fetchImpl) {
  const f = fetchImpl || globalThis.fetch;
  if (typeof f !== 'function') return { ok: false, error: 'NO_NETWORK' };
  try {
    const fd = new FormData();
    fd.append('messaging_product', 'whatsapp'); fd.append('type', 'application/pdf');
    fd.append('file', new Blob([buf], { type: 'application/pdf' }), fileName);
    const res = await f(`${API()}/${cfg.phoneId}/media`, { method: 'POST', headers: { Authorization: 'Bearer ' + cfg.token }, body: fd, signal: AbortSignal.timeout ? AbortSignal.timeout(120000) : undefined });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.id) return { ok: true, id: String(j.id) };
    const e = j.error || {};
    return { ok: false, error: [e.code, e.error_subcode, e.message || res.statusText].filter(Boolean).join(' ').slice(0, 300) || String(res.status) };
  } catch (err) { return { ok: false, error: String(err && err.message || err).slice(0, 300) }; }
}
/* the title that goes in {{2}}: the first line of the caption, else the file name */
const titleOf = (meta) => param((meta.caption || '').split('\n')[0] || meta.fileName.replace(/\.pdf$/i, '')).slice(0, 200);
/**
 * Send the file: inside the 24-hour window (the number wrote to the station, seen by the webhook) as a plain document — free and
 * needs no template; otherwise the «fp_statement» template with the file in its header. A template Meta does not have (132001) or
 * whose shape differs (132000, 132012) is retried as a plain document, which Meta takes only inside the window (131047 otherwise).
 */
async function sendFile(db, user, sid, t, buf, meta, fetchImpl, via) {
  const t0 = Date.now();
  if (buf.length > WA_MAX) throw new HttpError(413, 'PDF_TOO_BIG', 'WhatsApp takes files up to 100 MB: send a shorter period');
  const up = await upload(t.cfg, buf, meta.fileName, fetchImpl);
  let r, how = null;
  if (!up.ok) r = up;
  else {
    const doc = { id: up.id, filename: meta.fileName };
    const plain = () => post(t.cfg, { messaging_product: 'whatsapp', to: t.to, type: 'document', document: { ...doc, ...(meta.caption ? { caption: meta.caption.slice(0, 1024) } : {}) } }, fetchImpl);
    if (WH.windowOpen(db, user.org_id, t.to)) { how = 'document'; r = await plain(); }
    if (!r || !r.ok) {
      how = 'template';
      const tpl = t.cfg.templates.statement || TEMPLATES.statement[0];
      r = await post(t.cfg, { messaging_product: 'whatsapp', to: t.to, type: 'template', template: { name: tpl, language: { code: t.cfg.lang || 'ar' }, components: [
        { type: 'header', parameters: [{ type: 'document', document: doc }] },
        { type: 'body', parameters: [param(t.name), titleOf(meta)].map(x => ({ type: 'text', text: x })) }] } }, fetchImpl);
      if (!r.ok && /^(132001|132000|132012)\b/.test(r.error || '')) {
        const why = r.error; how = 'document'; r = await plain();
        if (!r.ok && /^131047\b/.test(r.error || '')) r = { ok: false, error: why, code: 'WA_NO_TEMPLATE' };   // no template and no open window
      }
    }
  }
  TG.attempt(db, { org_id: user.org_id, station_id: sid, kind: 'pdf', party_type: t.type, party_id: t.p ? t.p.id : user.id, channel: 'wa', ok: r.ok, error: r.ok ? null : r.error,
    file_name: meta.fileName, user_id: user.id, wa_id: r.ok ? r.id : null, to_number: t.to });
  S.audit(db, user, sid, 'wa.pdf', t.type, t.p ? t.p.id : null, { file: meta.fileName, ok: r.ok, via, how, kb: Math.round(buf.length / 1024) });
  if (!r.ok) {
    if (r.code === 'WA_NO_TEMPLATE') throw new HttpError(409, 'WA_NO_TEMPLATE', 'Meta has no approved «' + (t.cfg.templates.statement || TEMPLATES.statement[0]) + '» template, and this number has not written to the station in the last 24 hours');
    throw new HttpError(502, 'WA_FAILED', 'WhatsApp did not take the file: ' + r.error);
  }
  return { ok: true, sent: 1, how, wa_id: r.id, tg_ms: Date.now() - t0 };   // tg_ms: the time Meta itself took (the button shows it, like Telegram's)
}
/** the buttons ask first: WhatsApp set up, a number for the party / owner, and whether the server can draw the file */
function pdfStatus(db, user, sid, q) {
  const st = station(db, user, sid);
  const type = V.oneOf(q.party_type || q.type, 'party_type', PTYPES), cfg = config(db, user.org_id), ok = ready(cfg), render = ok && PD.available();
  const rows = render ? { render_rows: PD.LIMITS.rows } : {};
  if (type === 'owner') return { ready: ok, linked: !!(cfg && cfg.ownerPhone), render, ...rows };
  const p = MS.party(db, type, V.int(Number(q.party_id || q.id), 'party_id', { min: 1 }), sid);
  return { ready: ok, linked: !!MS.intlNumber(p.phone, st.currency), render, ...rows };
}
/** a file the browser made (base64) */
async function sendPdf(db, user, sid, b, fetchImpl) {
  const t = pdfTarget(db, user, sid, b);
  const buf = Buffer.from(V.str(b.data, 'data', { max: Math.ceil(20 * 1024 * 1024 * 4 / 3) + 4 }), 'base64');
  if (buf.length < 8 || buf.subarray(0, 4).toString('latin1') !== '%PDF') throw bad('NOT_PDF', 'The file is not a PDF');
  return sendFile(db, user, sid, t, buf, pdfMeta(b), fetchImpl, 'browser');
}
/** the description of the document (a few KB): the server draws the PDF (src/pdfdoc.js) and sends it */
async function sendRender(db, user, sid, b, fetchImpl) {
  const t = pdfTarget(db, user, sid, b), meta = pdfMeta(b), t0 = Date.now();
  const buf = await PD.render(b.doc, B.getBrand(db, user)), render_ms = Date.now() - t0;
  return { ...(await sendFile(db, user, sid, t, buf, meta, fetchImpl, 'server')), render_ms };
}

/* ---------------- the sender ---------------- */
let wake = null;
/** one pass: send what is due; then, once a day per station, the owner's summary. Returns how many were tried. */
async function tick(db, fetchImpl, now = new Date()) {
  const nowSql = now.toISOString().slice(0, 19).replace('T', ' ');
  ownerDays(db, now);   // first, so a summary due now goes out in this same pass
  const due = db.prepare("SELECT * FROM wa_outbox WHERE status='queued' AND next_at<=? ORDER BY id LIMIT 20").all(nowSql);
  const cfgs = new Map();
  for (const o of due) {
    if (!cfgs.has(o.org_id)) cfgs.set(o.org_id, config(db, o.org_id));
    const cfg = cfgs.get(o.org_id);
    /* the channels in the org's order (src/telegram.js): the first that delivers wins; a channel that is not set up, or a
       party without a number / not linked, passes to the next. Every real try is a row in msg_attempts. */
    let done = null, retry = false; const errs = [];
    for (const ch of TG.order(db, o.org_id)) {
      const r = ch === 'wa'
        ? (!ready(cfg) ? { ok: false, error: 'WA_OFF', off: true } : o.to_number === '-' ? { ok: false, error: 'NO_PHONE' } : await post(cfg, payload(o.to_number, o.template, o.lang, json(o.params, [])), fetchImpl))
        : await TG.sendOutbox(db, o, fetchImpl);
      if (!r.off) TG.attempt(db, { org_id: o.org_id, station_id: o.station_id, outbox_id: o.id, kind: o.kind, party_type: o.party_type, party_id: o.party_id, channel: ch, ok: r.ok, error: r.ok ? null : r.error, user_id: o.user_id,
        wa_id: ch === 'wa' && r.ok ? r.id : null, to_number: ch === 'wa' ? o.to_number : null });
      if (r.ok) { done = { ch, id: r.id }; break; }
      errs.push([ch, r.error]); if (r.retry) retry = true;
    }
    const tries = o.tries + 1, err = errs.length === 1 ? errs[0][1] : errs.map(([c, e]) => `${c}: ${e}`).join(' | ').slice(0, 300);
    if (done) db.prepare("UPDATE wa_outbox SET status='sent', tries=?, wa_id=?, channel=?, last_error=NULL, sent_at=? WHERE id=?").run(tries, done.id || null, done.ch, nowSql, o.id);
    else if (!retry || tries >= MAX_TRIES) db.prepare("UPDATE wa_outbox SET status='failed', tries=?, last_error=? WHERE id=?").run(tries, err, o.id);
    else db.prepare('UPDATE wa_outbox SET tries=?, last_error=?, next_at=? WHERE id=?').run(tries, err, new Date(now.getTime() + 60000 * 2 ** (tries - 1)).toISOString().slice(0, 19).replace('T', ' '), o.id);
  }
  return due.length;
}
/* the owner's day summary: after day_hour (station time), once per station and day */
function ownerDays(db, now) {
  for (const r of db.prepare('SELECT org_id FROM wa_settings WHERE day_hour IS NOT NULL').all()) {
    const cfg = config(db, r.org_id); if (!cfg || !cfg.kinds.owner_day) continue;
    /* WhatsApp to the owner's number, or Telegram to the linked owner(s) */
    if (!(ready(cfg) && cfg.ownerPhone) && !(TG.ready(db, r.org_id) && TG.ownerChats(db, r.org_id).length)) continue;
    for (const st of db.prepare('SELECT * FROM stations WHERE org_id=?').all(r.org_id)) {
      try {
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: st.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(p => [p.type, p.value]));
        const today = `${parts.year}-${parts.month}-${parts.day}`;
        if (Number(parts.hour) < cfg.dayHour) continue;
        if (db.prepare("SELECT 1 FROM wa_outbox WHERE station_id=? AND kind='owner_day' AND ref_date=?").get(st.id, today)) continue;
        const sys = { id: null, org_id: r.org_id, role: 'owner' };   // the summary reads the books as the org's owner would
        const d = require('./reports').dailyReport(db, sys, st.id, { date: today }), t = d.totals;
        const v = { date: today.split('-').reverse().join('/') + ' — ' + st.name,
          sales: MS.money(st, wl(cfg), t.amount), cash: MS.money(st, wl(cfg), t.cash), credit: MS.money(st, wl(cfg), t.credit), expenses: MS.money(st, wl(cfg), t.expenses || 0) };
        const m = { to: cfg.ownerPhone ? MS.intlNumber(cfg.ownerPhone, st.currency) : '', vars: v, text: dayText(wl(cfg), v) };
        /* due at the pass's own clock: the report above can take longer than the second the pass started in, and a row stamped
           a second later than that clock was left for the next pass (a rare miss, seen once in the whole suite on the slower page engine) */
        enqueue(db, sys, st.id, 'owner_day', m, { ref_date: today, next_at: now.toISOString().slice(0, 19).replace('T', ' ') });
      } catch (e) { console.warn('[wa] owner summary:', e && e.message); }
    }
  }
}
/* the owner's day summary as plain text (Telegram); WhatsApp sends Meta's fp_owner_day template with the same values */
function dayText(l, v) {
  const L = { ar: ['ملخص يوم', 'المبيعات', 'النقد', 'الآجل', 'المصروفات'], en: ['Day summary', 'Sales', 'Cash', 'Credit', 'Expenses'], fr: ['Résumé du jour', 'Ventes', 'Espèces', 'Crédit', 'Dépenses'] }[l] || [];
  return `${L[0]} ${v.date}\n${L[1]}: ${v.sales}\n${L[2]}: ${v.cash}\n${L[3]}: ${v.credit}\n${L[4]}: ${v.expenses}\n— FuelPro`;
}
/** start the background sender (server only; not in tests unless asked). Returns a stop function. */
function start(db, { everyMs = 15000, fetchImpl } = {}) {
  let busy = false;
  const run = async () => { if (busy) return; busy = true; try { await tick(db, fetchImpl); } catch (e) { console.warn('[wa] sender:', e && e.message); } finally { busy = false; } };
  const t = setInterval(run, everyMs); if (t.unref) t.unref();
  wake = () => setTimeout(run, 50);
  return () => { clearInterval(t); wake = null; };
}

module.exports = { ready, TEMPLATES, AUTO_KINDS, config, getSettings, setSettings, afterDoc, sendNow, test, listOutbox, retry, optOut, tick, start, payload, param, pdfStatus, sendPdf, sendRender };
