'use strict';
/* «واتساب عبر QR» — an UNOFFICIAL WhatsApp route (0.59.0, ADR-55): a phone is linked to the server by scanning a QR code, like
   WhatsApp Web, and the server sends from that number with the optional library @whiskeysockets/baileys (required lazily: absent,
   or WA_WEB=off, and everything else works as before). It needs no Meta payment and no templates, but it is NOT Meta's API:
   WhatsApp may ban a number that sends like a robot. So:
   · one message at a time per organisation, 4–9 s apart, and a daily cap (wa_settings.web_daily, 150 by default);
   · a number is checked to be on WhatsApp before anything is sent to it;
   · it is a route chosen by the owner (wa_settings.route), never switched on by itself.
   The session (the keys of the linked device) lives in <data>/waweb/<org>/ beside the database (mode 700, outside Git), like
   telegram.json: removing that folder, or «فصل» on the screen, unlinks the phone. Nothing here touches the books.
   0.60.0 (ADR-56) — to behave like a person at a phone, and to tell the owner what the official API tells:
   · warm-up: a newly linked number sends at most 20 messages its first day, +20 each day after (never above web_daily);
   · «typing…» for a moment before each message; a longer pause when many went out in the last minutes;
   · WhatsApp's own receipts (sent → delivered → read) are kept like the webhook's (src/wahook.js applyStatus);
   · a customer who answers «توقف» / STOP gets no more automatic messages (msg_off), and «تشغيل» / START turns them back on;
   · WhatsApp refusing the number (403), or rate limits, stop sending at once and tell the owner (Telegram), instead of insisting.
   0.61.1 — «في انتظار هذه الرسالة، قد يستغرق ذلك بعض الوقت»: a phone that could not decrypt a message asks the sender for it again
   (a retry receipt). The library can answer only if it is given getMessage(); without it the message stayed «waiting» for ever.
   Every message sent is now kept (its content, as WhatsApp's own encoding) for 3 days in <data>/waweb/<org>/sent.json (mode 600,
   at most 500), so a retry asked after a restart is answered too; with a retry counter and a cached key store, as the library advises. */
const fs = require('node:fs');
const path = require('node:path');

let lib, tried = 0, fixed = false, opts = { gapMs: [4000, 9000] };
/* looked for again at most once a minute while absent: engine.sh can install it on a running server (no restart needed) */
function load() {
  if (lib || fixed || (lib === null && Date.now() - tried < 60000)) return lib || null;
  tried = Date.now();
  try { lib = require('@whiskeysockets/baileys'); } catch { lib = null; }
  return lib;
}
/** the tests put a fake library here, or null for «not installed» (and no wait between messages) */
function _setLib(fake, o = {}) { lib = fake; fixed = true; opts = { gapMs: [4000, 9000], ...o }; }
/* what src/wa.js does with what WhatsApp tells: a receipt, a message from a customer, an alert for the owner */
let H = { status: null, inbound: null, alert: null };
const setHandlers = (h) => { H = { ...H, ...h }; };
const call = (fn, ...a) => { try { if (fn) fn(...a); } catch (e) { console.warn('[waweb]', e && e.message); } };
/* Baileys' message states: 0 error, 2 server, 3 delivered, 4 read, 5 played */
const ACK = { 0: 'failed', 2: 'sent', 3: 'delivered', 4: 'read', 5: 'read' };
const available = () => process.env.WA_WEB !== 'off' && !!load();
const reason = () => (process.env.WA_WEB === 'off' ? 'off' : load() ? null : 'missing');

/* ---------------- where the sessions live, and the live state per organisation ---------------- */
const BASES = new WeakMap(), STATES = new WeakMap();
function init(db, dbPath) {
  BASES.set(db, dbPath && dbPath !== ':memory:' ? path.join(path.dirname(path.resolve(dbPath)), 'waweb') : null);
}
const base = (db) => BASES.get(db) || null;
const dirOf = (db, orgId) => (base(db) ? path.join(base(db), String(Number(orgId))) : null);
function st(db, orgId) {
  if (!STATES.has(db)) STATES.set(db, new Map());
  const m = STATES.get(db);
  if (!m.has(orgId)) m.set(orgId, { status: 'off', qr: null, me: null, error: null, sock: null, tries: 0, chain: Promise.resolve(), timer: null, pausedUntil: 0, recent: [], seen: new Map(), sent: null, retries: ttlCache(3600000) });
  return m.get(orgId);
}
/* a small cache with the get/set/del/flushAll the library expects (its retry counter), entries forgotten after ttl ms */
function ttlCache(ttl) {
  const m = new Map();
  return { get: (k) => { const e = m.get(k); if (!e) return undefined; if (Date.now() - e.at > ttl) { m.delete(k); return undefined; } return e.v; },
    set: (k, v) => { m.set(k, { v, at: Date.now() }); if (m.size > 5000) m.delete(m.keys().next().value); }, del: (k) => { m.delete(k); }, flushAll: () => m.clear() };
}
/* ---------------- the messages sent, kept for retries (0.61.1) ---------------- */
const KEEP_MS = 3 * 86400000, KEEP_N = 500;
function sentStore(db, orgId) {
  const s = st(db, orgId); if (s.sent) return s.sent;
  s.sent = new Map();
  const d = dirOf(db, orgId);
  if (d) { try { for (const [id, e] of Object.entries(JSON.parse(fs.readFileSync(path.join(d, 'sent.json'), 'utf8')))) if (Date.now() - e.at < KEEP_MS) s.sent.set(id, e); } catch { /* none yet */ } }
  return s.sent;
}
function keepSent(db, orgId, id, message) {
  if (!id || !message) return;
  const L = load(), store = sentStore(db, orgId);
  let enc;
  try { enc = L && L.proto && L.proto.Message ? { b: Buffer.from(L.proto.Message.encode(message).finish()).toString('base64') } : { j: JSON.stringify(message) }; } catch { return; }
  store.set(String(id), { ...enc, at: Date.now() });
  for (const [k, e] of store) { if (store.size <= KEEP_N && Date.now() - e.at < KEEP_MS) break; store.delete(k); }
  const d = dirOf(db, orgId); if (!d) return;
  try { const f = path.join(d, 'sent.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(Object.fromEntries(store)), { mode: 0o600 }); fs.renameSync(f + '.tmp', f); } catch { /* the copy in memory still answers */ }
}
/** what the library asks when a phone wants a message again */
function sentMessage(db, orgId, id) {
  const e = sentStore(db, orgId).get(String(id || '')); if (!e) return undefined;
  const L = load();
  try { return e.b && L && L.proto ? L.proto.Message.decode(Buffer.from(e.b, 'base64')) : e.j ? JSON.parse(e.j) : undefined; } catch { return undefined; }
}
const hasSession = (db, orgId) => { const d = dirOf(db, orgId); return !!(d && fs.existsSync(path.join(d, 'creds.json'))); };
/* when this number was linked (the warm-up counts days from it), kept beside the keys */
function linkedAt(db, orgId) {
  const d = dirOf(db, orgId); if (!d) return null;
  try { return JSON.parse(fs.readFileSync(path.join(d, 'fuelpro.json'), 'utf8')).linked_at || null; } catch { return null; }
}
function markLinked(db, orgId) {
  const d = dirOf(db, orgId); if (!d || linkedAt(db, orgId)) return;
  try { fs.writeFileSync(path.join(d, 'fuelpro.json'), JSON.stringify({ linked_at: new Date().toISOString() }), { mode: 0o600 }); } catch { /* the cap then stays at day one */ }
}
/** today's cap: 20 the first day, +20 each day after, never above the owner's daily cap */
function capToday(db, orgId, daily, now = Date.now()) {
  const at = linkedAt(db, orgId), days = at ? Math.max(0, Math.floor((now - Date.parse(at)) / 86400000)) : 0;
  return Math.min(daily, 20 + 20 * days);
}
/** linked = a session exists (open, or reconnecting after a drop) */
const linked = (db, orgId) => available() && (st(db, orgId).status === 'open' || hasSession(db, orgId));

/* Baileys wants a pino-like logger; nothing of it is kept (it would log message contents) */
const SILENT = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, child() { return SILENT; } };
const later = (ms) => new Promise(r => setTimeout(r, ms));
/** p's own answer, or Error('timeout') after ms — and the timer is cancelled the moment p settles. It used to be left running: every
    send kept a live 120 s timer, Node could not end for two minutes after the last one, and `npm test` waited for it (0.62.1, KI-47). */
function within(p, ms) {
  let t;
  const late = new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(t));
}

/** start (or restart) the linked device of one organisation; a new link shows a QR in status() */
async function start(db, orgId) {
  const L = load(); const s = st(db, orgId), dir = dirOf(db, orgId);
  if (!L || process.env.WA_WEB === 'off') { s.status = 'off'; s.error = reason(); return status(db, orgId); }
  if (!dir) { s.status = 'off'; s.error = 'no_store'; return status(db, orgId); }
  if (s.sock && ['open', 'qr', 'starting'].includes(s.status)) return status(db, orgId);
  if (s.timer) { clearTimeout(s.timer); s.timer = null; }
  s.stopping = false; s.status = 'starting'; s.error = null;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const makeSocket = L.default || L.makeWASocket;
  const { state: auth, saveCreds } = await L.useMultiFileAuthState(dir);
  /* the protocol version WhatsApp Web itself uses today (an old one is refused with 405); the library's own list as a second source */
  let version = null;
  for (const get of [L.fetchLatestWaWebVersion, L.fetchLatestBaileysVersion]) {
    if (version || typeof get !== 'function') continue;
    try { const r = await within(get({}), 8000); if (r && r.isLatest !== false && Array.isArray(r.version)) version = r.version; } catch { /* the next source */ }
  }
  /* the library's advice for a long-lived sender: cached keys, a retry counter, and getMessage() so a message a phone could not
     decrypt is sent again instead of staying «في انتظار هذه الرسالة» */
  const keys = typeof L.makeCacheableSignalKeyStore === 'function' ? L.makeCacheableSignalKeyStore(auth.keys, SILENT) : auth.keys;
  const sock = makeSocket({ auth: { creds: auth.creds, keys }, logger: SILENT, printQRInTerminal: false, browser: ['FuelPro', 'Chrome', '1.0'], markOnlineOnConnect: false, syncFullHistory: false,
    msgRetryCounterCache: s.retries, getMessage: async (key) => sentMessage(db, orgId, key && key.id), ...(version ? { version } : {}) });
  s.sock = sock;
  sock.ev.on('creds.update', saveCreds);
  /* WhatsApp's receipts for what we sent: the same states the official webhook gives */
  sock.ev.on('messages.update', (list) => {
    for (const u of Array.isArray(list) ? list : []) {
      const k = u && u.key, stt = u && u.update && ACK[u.update.status];
      if (k && k.fromMe && k.id && stt) call(H.status, db, orgId, String(k.id), stt);
    }
  });
  /* a customer writing to the station's number: the time (opens the 24-hour window) and «توقف» / «تشغيل»; nothing is stored */
  sock.ev.on('messages.upsert', (e) => {
    if (!e || e.type !== 'notify') return;
    for (const m of Array.isArray(e.messages) ? e.messages : []) {
      const jid = m && m.key && m.key.remoteJid;
      if (!jid || m.key.fromMe || !/@s\.whatsapp\.net$/.test(jid)) continue;
      const msg = m.message || {}, text = msg.conversation || (msg.extendedTextMessage && msg.extendedTextMessage.text) || '';
      call(H.inbound, db, orgId, jid.split('@')[0].split(':')[0], String(text).slice(0, 200));
    }
  });
  sock.ev.on('connection.update', (u) => {
    if (s.sock !== sock) return;   // an older socket
    if (u.qr) { s.qr = u.qr; s.status = 'qr'; }
    if (u.connection === 'open') {
      s.status = 'open'; s.qr = null; s.tries = 0; s.error = null;
      s.me = String((sock.user && sock.user.id) || '').split(/[:@]/)[0] || null;
      markLinked(db, orgId);
    }
    if (u.connection === 'close') {
      const code = u.lastDisconnect && u.lastDisconnect.error && u.lastDisconnect.error.output && u.lastDisconnect.error.output.statusCode;
      s.sock = null;
      if (code === (L.DisconnectReason && L.DisconnectReason.loggedOut)) {   // unlinked from the phone: the keys are useless now
        s.status = 'logged_out'; s.qr = null; s.me = null; wipe(db, orgId);
        call(H.alert, db, orgId, 'logged_out');
      } else if (code === 403) {                                             // WhatsApp refuses this number: stop, never insist
        s.status = 'banned'; s.qr = null; s.error = '403';
        call(H.alert, db, orgId, 'banned');
      } else if (code === 440) {                                             // opened somewhere else: do not fight over it
        s.status = 'replaced'; s.error = '440';
        call(H.alert, db, orgId, 'replaced');
      } else if (!s.stopping) {                                                // a drop: try again, waiting longer each time (max 1 min)
        s.status = hasSession(db, orgId) ? 'connecting' : 'off'; s.error = code ? String(code) : 'closed';
        if (hasSession(db, orgId)) { const wait = Math.min(60000, 1000 * 2 ** Math.min(6, s.tries++)); s.timer = setTimeout(() => { s.timer = null; start(db, orgId).catch(() => {}); }, wait); if (s.timer.unref) s.timer.unref(); }
      }
    }
  });
  return status(db, orgId);
}
function wipe(db, orgId) { const d = dirOf(db, orgId); st(db, orgId).sent = null; if (d) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* already gone */ } } }
/** «فصل»: unlink the phone and forget the keys */
async function logout(db, orgId) {
  const s = st(db, orgId); s.stopping = true;
  if (s.timer) { clearTimeout(s.timer); s.timer = null; }
  const sock = s.sock; s.sock = null;
  if (sock) { try { await within(sock.logout(), 8000); } catch { /* the keys are removed anyway */ } try { sock.end && sock.end(); } catch { /* closed */ } }
  wipe(db, orgId); Object.assign(s, { status: 'off', qr: null, me: null, error: null });
  return status(db, orgId);
}
/** what the settings screen shows (the QR string is drawn as a QR by the browser) */
function status(db, orgId) {
  const s = st(db, orgId);
  return { available: available(), reason: reason(), status: s.status === 'off' && hasSession(db, orgId) ? 'connecting' : s.status, qr: s.status === 'qr' ? s.qr : null, me: s.me, error: s.error, store: !!base(db),
    linked_at: linkedAt(db, orgId), paused_until: s.pausedUntil > Date.now() ? new Date(s.pausedUntil).toISOString() : null };
}
/** after a server start: reconnect every organisation that has a session (no QR needed) */
function resume(db) {
  if (!available() || !base(db) || !fs.existsSync(base(db))) return;
  for (const n of fs.readdirSync(base(db))) if (/^\d+$/.test(n) && hasSession(db, Number(n))) start(db, Number(n)).catch((e) => console.warn('[waweb]', e && e.message));
}
function stopAll(db) {
  const m = STATES.get(db); if (!m) return;
  for (const s of m.values()) { s.stopping = true; if (s.timer) clearTimeout(s.timer); try { s.sock && s.sock.end && s.sock.end(); } catch { /* closed */ } s.sock = null; }
}

/* ---------------- sending: one at a time, a pause between, a daily cap ---------------- */
function sentToday(db, orgId) {
  return db.prepare("SELECT count(*) n FROM msg_attempts WHERE org_id=? AND via='web' AND ok=1 AND at>=date('now')").get(orgId).n;
}
/** resolves { ok, id } or { ok:false, error, retry } */
function send(db, orgId, daily, to, content) {
  const s = st(db, orgId);
  const run = async () => {
    if (!available()) return { ok: false, error: 'WEB_OFF', retry: false };
    if (s.status === 'banned') return { ok: false, error: 'WEB_BANNED', retry: false };
    if (s.status !== 'open' || !s.sock) return { ok: false, error: 'WEB_NOT_LINKED', retry: hasSession(db, orgId) && s.status !== 'replaced' };   // reconnecting: later
    if (s.pausedUntil > Date.now()) return { ok: false, error: 'WEB_PAUSED', retry: true, until: s.pausedUntil };
    if (sentToday(db, orgId) >= capToday(db, orgId, daily)) return { ok: false, error: 'WEB_DAILY_CAP', retry: false };
    const digits = String(to || '').replace(/\D/g, ''); if (!digits) return { ok: false, error: 'NO_PHONE', retry: false };
    let wrote = false;
    try {
      /* is it on WhatsApp? (remembered a day, so a statement and a reminder do not ask twice) */
      let r = s.seen.get(digits);
      if (!r || Date.now() - r.at > 86400000) { const [x] = (await within(s.sock.onWhatsApp(digits), 15000)) || []; r = { exists: !!(x && x.exists), jid: x && x.jid, at: Date.now() }; s.seen.set(digits, r); }
      if (!r.exists) return { ok: false, error: 'NOT_ON_WHATSAPP', retry: false };
      const jid = r.jid || digits + '@s.whatsapp.net';
      /* «يكتب…» for a moment, about as long as a person would take */
      const len = String(content.text || content.caption || '').length, typing = opts.gapMs[1] > 0 ? Math.min(6000, 1200 + len * 35) * (0.8 + Math.random() * 0.4) : 0;
      try { if (s.sock.sendPresenceUpdate) { await s.sock.sendPresenceUpdate('composing', jid); if (typing) await later(typing); await s.sock.sendPresenceUpdate('paused', jid); } } catch { /* presence is a courtesy */ }
      wrote = true;
      const m = await within(s.sock.sendMessage(jid, content), 120000);
      if (m && m.key) keepSent(db, orgId, m.key.id, m.message);   // for a phone that asks for it again (0.61.1)
      s.recent.push(Date.now());
      return { ok: true, id: (m && m.key && m.key.id) || null };
    } catch (e) {
      const msg = String(e && e.message || e).slice(0, 300);
      /* WhatsApp says «too many»: stop this number for 6 hours rather than push on (the commonest road to a ban) */
      if (/rate-?overlimit|429|too many/i.test(msg)) { s.pausedUntil = Date.now() + 6 * 3600000; call(H.alert, db, orgId, 'paused'); return { ok: false, error: 'WEB_PAUSED', retry: true, until: s.pausedUntil }; }
      return { ok: false, error: msg, retry: true };
    } finally {
      /* a human pace, even after a failure; slower when many went out in the last 10 minutes */
      s.recent = s.recent.filter(t => Date.now() - t < 600000);
      const [a, b] = s.recent.length >= 8 ? [opts.gapMs[0] * 4, opts.gapMs[1] * 5] : opts.gapMs;
      if (wrote && b > 0) await later(a + Math.random() * (b - a));
    }
  };
  const p = s.chain.then(run, run); s.chain = p.catch(() => {});
  return p;
}
const sendText = (db, orgId, daily, to, text) => send(db, orgId, daily, to, { text: String(text).slice(0, 4096) });
const sendDoc = (db, orgId, daily, to, buf, fileName, caption) => send(db, orgId, daily, to, { document: buf, mimetype: 'application/pdf', fileName, ...(caption ? { caption: String(caption).slice(0, 1024) } : {}) });

/* the tests: forget what is in memory, as a restart would */
const _forgetMemory = (db, orgId) => { st(db, orgId).sent = null; };

module.exports = { sentMessage, _forgetMemory, init, available, reason, start, logout, status, resume, stopAll, linked, sendText, sendDoc, sentToday, capToday, setHandlers, _setLib, _within: within };
