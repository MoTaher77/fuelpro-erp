'use strict';
/* WhatsApp webhooks (0.58.0, ADR-54): Meta calls the server back with what became of each message it accepted.
   · GET  /api/wa/webhook — Meta's one-time check when the owner saves the Callback URL: hub.verify_token must be the random
     token shown on «واتساب التلقائي»; the answer is hub.challenge as plain text.
   · POST /api/wa/webhook — every later call. It is public (Meta has no session), so it is trusted only when the
     X-Hub-Signature-256 header is the HMAC-SHA256 of the exact body with the Meta app's secret (sealed in wa_settings, or
     WA_APP_SECRET), and only for the organisation whose Phone Number ID the call names.
   What is kept: for each message (wa_outbox / msg_attempts, by Meta's message id) the furthest state reached — sent, delivered,
   read — or failed with Meta's code and reason; and for a number that writes to the station, only the time (it opens Meta's
   24-hour window, when a document may go without a template). Message texts are never stored. Nothing here touches the books. */
const crypto = require('node:crypto');
const { unseal } = require('./totp');
const { HttpError } = require('./errors');

const RANK = { sent: 1, delivered: 2, read: 3, failed: 4 };
let onFailed = null;   // src/wa.js: send a message Meta failed to deliver another way (0.59.0)
const setOnFailed = (fn) => { onFailed = fn; };
const sql = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function secretOf(r) {
  if (process.env.WA_APP_SECRET) return process.env.WA_APP_SECRET;
  if (!r.app_secret) return null;
  try { return unseal(r.app_secret).toString('utf8'); } catch { return null; }
}

/** Meta's subscription check: the challenge back as it is, when the verify token is one of ours */
function verify(db, q) {
  const mode = q['hub.mode'], tok = String(q['hub.verify_token'] || ''), ch = String(q['hub.challenge'] || '');
  if (mode !== 'subscribe' || !tok || !/^[\w.-]{1,200}$/.test(ch)) throw new HttpError(403, 'WEBHOOK_REFUSED', 'Not a valid subscription request');
  const envOk = process.env.WA_VERIFY_TOKEN && same(process.env.WA_VERIFY_TOKEN, tok);
  const rows = db.prepare('SELECT org_id, verify_token FROM wa_settings WHERE verify_token IS NOT NULL').all();
  if (!envOk && !rows.some(r => same(r.verify_token, tok))) throw new HttpError(403, 'WEBHOOK_REFUSED', 'The verify token does not match');
  return ch;
}

/** Meta's text for an error: «131026 Message undeliverable: …» (what the outbox shows) */
function errText(errors) {
  const e = Array.isArray(errors) && errors[0]; if (!e) return null;
  const det = e.error_data && e.error_data.details;
  return [e.code, e.title || e.message, det && det !== e.title ? '— ' + det : null].filter(Boolean).join(' ').slice(0, 300);
}

/** one signed call from Meta. Always quick; a call Meta signed but we cannot place is answered ok (Meta would only retry it).
    360dialog (0.59.0) does not sign its calls: for an organisation on that provider the webhook address carries its verify token
    (?k=…), and only that organisation's messages are touched. */
function receive(db, raw, headers, q = {}) {
  const sig = String((headers && headers['x-hub-signature-256']) || '');
  if (!raw || !raw.length) throw new HttpError(401, 'BAD_SIGNATURE', 'Unsigned webhook call');
  const rows = db.prepare('SELECT org_id, phone_id, app_secret, verify_token, provider FROM wa_settings').all();
  let signed;
  if (/^sha256=[0-9a-f]{64}$/i.test(sig)) {   // Meta: the organisations whose app secret signed these exact bytes
    signed = rows.filter((r) => { const s = secretOf(r); return s && same('sha256=' + crypto.createHmac('sha256', s).update(raw).digest('hex'), sig.toLowerCase()); });
  } else {
    const k = String((q && q.k) || '');
    signed = k ? rows.filter(r => r.provider === '360dialog' && r.verify_token && same(r.verify_token, k)).map(r => ({ ...r, any: true })) : [];
  }
  if (!signed.length) throw new HttpError(401, 'BAD_SIGNATURE', 'The signature does not match');
  let body; try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'BAD_JSON', 'Body is not valid JSON'); }
  const envPhone = process.env.WA_PHONE_ID || null, now = sql(new Date());
  let statuses = 0, inbound = 0;
  for (const entry of Array.isArray(body && body.entry) ? body.entry : []) {
    for (const ch of Array.isArray(entry && entry.changes) ? entry.changes : []) {
      const v = ch && ch.value; if (!v || typeof v !== 'object') continue;
      const pid = String((v.metadata && v.metadata.phone_number_id) || '');
      /* only the organisation that owns this number (and whose secret signed the call) */
      const org = signed.find(r => r.any || (pid && (r.phone_id === pid || envPhone === pid)));
      if (!org) continue;
      db.prepare('UPDATE wa_settings SET hook_at=? WHERE org_id=?').run(now, org.org_id);
      for (const s of Array.isArray(v.statuses) ? v.statuses : []) {
        if (!s || !RANK[s.status] || !s.id) continue;
        const at = Number(s.timestamp) > 0 ? sql(new Date(Number(s.timestamp) * 1000)) : now, err = s.status === 'failed' ? errText(s.errors) : null;
        statuses += mark(db, 'wa_outbox', org.org_id, String(s.id), s.status, at, err) + mark(db, 'msg_attempts', org.org_id, String(s.id), s.status, at, err);
      }
      for (const m of Array.isArray(v.messages) ? v.messages : []) {
        const from = String((m && m.from) || '').replace(/\D/g, ''); if (!from || from.length > 20) continue;
        const at = Number(m.timestamp) > 0 ? sql(new Date(Number(m.timestamp) * 1000)) : now;
        db.prepare('INSERT INTO wa_inbound(org_id,phone,last_at) VALUES(?,?,?) ON CONFLICT(org_id,phone) DO UPDATE SET last_at=MAX(last_at, excluded.last_at)').run(org.org_id, from, at);
        inbound++;
      }
    }
  }
  return { ok: true, statuses, inbound };
}
/* the furthest state wins (Meta may send «delivered» after «read»); «failed» is final and keeps its reason */
function mark(db, table, orgId, waId, st, at, err) {
  let n = 0;
  for (const r of db.prepare(`SELECT id, dlv FROM ${table} WHERE org_id=? AND wa_id=?`).all(orgId, waId)) {
    if (r.dlv && RANK[r.dlv] >= RANK[st]) continue;
    db.prepare(`UPDATE ${table} SET dlv=?, dlv_at=?, dlv_error=? WHERE id=?`).run(st, at, err, r.id); n++;
    if (st === 'failed' && table === 'wa_outbox' && onFailed) { try { onFailed(db, orgId, r.id, err); } catch (e) { console.warn('[wa] fallback after a failed delivery:', e && e.message); } }
  }
  return n;
}

/** the 24-hour window: this number wrote to the station in the last 23 hours (a margin under Meta's 24) */
function windowOpen(db, orgId, phone, now = new Date()) {
  const r = db.prepare('SELECT last_at FROM wa_inbound WHERE org_id=? AND phone=?').get(orgId, String(phone || ''));
  return !!(r && r.last_at >= sql(new Date(now.getTime() - 23 * 3600 * 1000)));
}

/** a receipt from the QR-linked phone (src/waweb.js, 0.60.0): the same forward-only states as Meta's webhook */
function applyStatus(db, orgId, waId, status, err = null) {
  if (!RANK[status] || !waId) return 0;
  const now = sql(new Date());
  return mark(db, 'wa_outbox', orgId, String(waId), status, now, err) + mark(db, 'msg_attempts', orgId, String(waId), status, now, err);
}
/** a number wrote to the station (official webhook or the QR-linked phone): only the time */
function inbound(db, orgId, phone, at = sql(new Date())) {
  db.prepare('INSERT INTO wa_inbound(org_id,phone,last_at) VALUES(?,?,?) ON CONFLICT(org_id,phone) DO UPDATE SET last_at=MAX(last_at, excluded.last_at)').run(orgId, String(phone), at);
}

module.exports = { verify, receive, windowOpen, errText, setOnFailed, applyStatus, inbound };
