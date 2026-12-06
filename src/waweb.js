'use strict';
/* «واتساب عبر QR» — an UNOFFICIAL WhatsApp route (0.59.0, ADR-55): a phone is linked to the server by scanning a QR code, like
   WhatsApp Web, and the server sends from that number with the optional library @whiskeysockets/baileys (required lazily: absent,
   or WA_WEB=off, and everything else works as before). It needs no Meta payment and no templates, but it is NOT Meta's API:
   WhatsApp may ban a number that sends like a robot. So:
   · one message at a time per organisation, 4–9 s apart, and a daily cap (wa_settings.web_daily, 150 by default);
   · a number is checked to be on WhatsApp before anything is sent to it;
   · it is a route chosen by the owner (wa_settings.route), never switched on by itself.
   The session (the keys of the linked device) lives in <data>/waweb/<org>/ beside the database (mode 700, outside Git), like
   telegram.json: removing that folder, or «فصل» on the screen, unlinks the phone. Nothing here touches the books. */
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
  const m = STATES.get(db); if (!m.has(orgId)) m.set(orgId, { status: 'off', qr: null, me: null, error: null, sock: null, tries: 0, chain: Promise.resolve(), timer: null });
  return m.get(orgId);
}
const hasSession = (db, orgId) => { const d = dirOf(db, orgId); return !!(d && fs.existsSync(path.join(d, 'creds.json'))); };
/** linked = a session exists (open, or reconnecting after a drop) */
const linked = (db, orgId) => available() && (st(db, orgId).status === 'open' || hasSession(db, orgId));

/* Baileys wants a pino-like logger; nothing of it is kept (it would log message contents) */
const SILENT = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, child() { return SILENT; } };
const later = (ms) => new Promise(r => setTimeout(r, ms));
const within = (p, ms) => Promise.race([p, later(ms).then(() => { throw new Error('timeout'); })]);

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
  const sock = makeSocket({ auth, logger: SILENT, printQRInTerminal: false, browser: ['FuelPro', 'Chrome', '1.0'], markOnlineOnConnect: false, syncFullHistory: false, ...(version ? { version } : {}) });
  s.sock = sock;
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (u) => {
    if (s.sock !== sock) return;   // an older socket
    if (u.qr) { s.qr = u.qr; s.status = 'qr'; }
    if (u.connection === 'open') {
      s.status = 'open'; s.qr = null; s.tries = 0; s.error = null;
      s.me = String((sock.user && sock.user.id) || '').split(/[:@]/)[0] || null;
    }
    if (u.connection === 'close') {
      const code = u.lastDisconnect && u.lastDisconnect.error && u.lastDisconnect.error.output && u.lastDisconnect.error.output.statusCode;
      s.sock = null;
      if (code === (L.DisconnectReason && L.DisconnectReason.loggedOut)) {   // unlinked from the phone: the keys are useless now
        s.status = 'logged_out'; s.qr = null; s.me = null; wipe(db, orgId);
      } else if (!s.stopping) {                                                // a drop: try again, waiting longer each time (max 1 min)
        s.status = hasSession(db, orgId) ? 'connecting' : 'off'; s.error = code ? String(code) : 'closed';
        if (hasSession(db, orgId)) { const wait = Math.min(60000, 1000 * 2 ** Math.min(6, s.tries++)); s.timer = setTimeout(() => { s.timer = null; start(db, orgId).catch(() => {}); }, wait); if (s.timer.unref) s.timer.unref(); }
      }
    }
  });
  return status(db, orgId);
}
function wipe(db, orgId) { const d = dirOf(db, orgId); if (d) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* already gone */ } } }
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
  return { available: available(), reason: reason(), status: s.status === 'off' && hasSession(db, orgId) ? 'connecting' : s.status, qr: s.status === 'qr' ? s.qr : null, me: s.me, error: s.error, store: !!base(db) };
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
    if (s.status !== 'open' || !s.sock) return { ok: false, error: 'WEB_NOT_LINKED', retry: hasSession(db, orgId) };   // reconnecting: later
    if (sentToday(db, orgId) >= daily) return { ok: false, error: 'WEB_DAILY_CAP', retry: false };
    const digits = String(to || '').replace(/\D/g, ''); if (!digits) return { ok: false, error: 'NO_PHONE', retry: false };
    try {
      const [r] = (await within(s.sock.onWhatsApp(digits), 15000)) || [];
      if (!r || !r.exists) return { ok: false, error: 'NOT_ON_WHATSAPP', retry: false };
      const m = await within(s.sock.sendMessage(r.jid || digits + '@s.whatsapp.net', content), 120000);
      return { ok: true, id: (m && m.key && m.key.id) || null };
    } catch (e) { return { ok: false, error: String(e && e.message || e).slice(0, 300), retry: true }; }
    finally { const [a, b] = opts.gapMs; if (b > 0) await later(a + Math.random() * (b - a)); }   // a human pace, even after a failure
  };
  const p = s.chain.then(run, run); s.chain = p.catch(() => {});
  return p;
}
const sendText = (db, orgId, daily, to, text) => send(db, orgId, daily, to, { text: String(text).slice(0, 4096) });
const sendDoc = (db, orgId, daily, to, buf, fileName, caption) => send(db, orgId, daily, to, { document: buf, mimetype: 'application/pdf', fileName, ...(caption ? { caption: String(caption).slice(0, 1024) } : {}) });

module.exports = { init, available, reason, start, logout, status, resume, stopAll, linked, sendText, sendDoc, sentToday, _setLib };
