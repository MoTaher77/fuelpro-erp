'use strict';
/* «تيليجرام» — a second automatic channel beside WhatsApp Cloud (src/wa.js), not a replacement (0.56.0, ADR-52).
   · The bot token lives in data/telegram.json beside the database (outside Git, file mode 600), sealed with APP_SECRET
     like the WhatsApp token; TELEGRAM_BOT_TOKEN in the environment wins. The API never returns it: only its last 4 characters.
   · A bot cannot start a chat, so each customer / supplier / owner gets a t.me link with a random one-time code
     (tg_links.code, never the party's id). Pressing Start sends «/start <code>»; the chat id is then kept on that link.
   · No public address is needed (the station runs on a laptop): the server asks Telegram for new messages with long
     polling (getUpdates, the offset kept in the same file). No token → it waits quietly; no internet → it retries with a
     growing wait. The server never falls because of it.
   · The outbox in src/wa.js tries the channels in the order chosen here (wa_tg | tg_wa | tg) and writes every try in
     msg_attempts. PDF files (statements, reports) are sent at once with sendDocument.
   · «تيليجرام PDF» (0.57.0, ADR-53): the phone sends a small description of the document and the server draws the PDF itself
     (src/pdfdoc.js, same drawing code as the browser); without the optional engine the browser makes the file and uploads it.
   Nothing here writes to the books. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const S = require('./services');
const auth = require('./auth');
const V = require('./validate');
const MS = require('./messages');
const B = require('./books');
const PD = require('./pdfdoc');
const { seal, unseal } = require('./totp');
const { HttpError, forbidden, conflict, bad } = require('./errors');
const { need, station } = S;

const API = 'https://api.telegram.org';
const PREFER = ['wa_tg', 'tg_wa', 'tg'];
const ORDER = { wa_tg: ['wa', 'tg'], tg_wa: ['tg', 'wa'], tg: ['tg'] };
const TYPES = ['customer', 'supplier', 'owner'];
const TG_MAX = 50 * 1000 * 1000;    // Telegram's limit for a file a bot sends
const MAX_PDF = 20 * 1024 * 1024;   // Telegram takes up to 50 MB from a bot; a statement is far smaller

/* ---------------- the settings file (one per database) ---------------- */
const STORES = new WeakMap();
/** remember where this database's telegram.json lives (':memory:' → kept in memory only, for the tests) */
function init(db, dbPath) {
  const file = dbPath && dbPath !== ':memory:' ? path.join(path.dirname(path.resolve(dbPath)), 'telegram.json') : null;
  let data = { orgs: {}, offsets: {} };
  if (file) { try { data = { orgs: {}, offsets: {}, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* first run: no file yet */ } }
  STORES.set(db, { file, data });
}
const store = (db) => { if (!STORES.has(db)) init(db, null); return STORES.get(db).data; };
function save(db) {
  const s = STORES.get(db); if (!s || !s.file) return;
  try {
    const tmp = s.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(s.data, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, s.file);
  } catch (e) { console.warn('[tg] could not save telegram.json:', e && e.message); }
}
const orgRec = (db, orgId) => store(db).orgs[String(orgId)] || {};
const envToken = () => String(process.env.TELEGRAM_BOT_TOKEN || '').trim() || null;
function tokenOf(db, orgId) {
  if (envToken()) return envToken();
  const t = orgRec(db, orgId).token; if (!t) return null;
  try { return unseal(t).toString('utf8'); } catch { return null; }
}
const botOf = (db, orgId) => (envToken() ? store(db).envBot : orgRec(db, orgId).bot) || null;
/** the bot is usable: a token and its name (from getMe) */
const ready = (db, orgId) => !!(tokenOf(db, orgId) && botOf(db, orgId));
const prefer = (db, orgId) => (PREFER.includes(orgRec(db, orgId).prefer) ? orgRec(db, orgId).prefer : 'wa_tg');
/** the channels the outbox tries, in order; Telegram only when the bot is set up */
const order = (db, orgId) => (ready(db, orgId) ? ORDER[prefer(db, orgId)] : ['wa']);

/* ---------------- one call to the Bot API ---------------- */
/* a token must never reach a log, an error message or the browser */
const clean = (s, token) => { let t = String(s == null ? '' : s); if (token) t = t.split(token).join('***'); return t.replace(/bot\d+:[\w-]+/g, 'bot***'); };
/** resolves { ok, result } or { ok:false, error, retry } — retry=false for errors a retry cannot fix (bad token, blocked bot…) */
async function call(token, method, payload, fetchImpl, { timeoutMs = 20000, signal } = {}) {
  const f = fetchImpl || globalThis.fetch;
  if (typeof f !== 'function') return { ok: false, error: 'NO_NETWORK', retry: false };
  const form = typeof FormData !== 'undefined' && payload instanceof FormData;
  const timer = AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined;
  const sig = signal && timer && AbortSignal.any ? AbortSignal.any([signal, timer]) : (signal || timer);
  try {
    const res = await f(`${API}/bot${token}/${method}`, { method: 'POST', headers: form ? undefined : { 'Content-Type': 'application/json' }, body: form ? payload : JSON.stringify(payload || {}), signal: sig });
    const j = await res.json().catch(() => ({}));
    if (j && j.ok) return { ok: true, result: j.result };
    const msg = clean([j.error_code || res.status, j.description || res.statusText].filter(Boolean).join(' '), token).slice(0, 300);
    return { ok: false, error: msg || String(res.status), retry: res.status === 429 || res.status >= 500 };
  } catch (e) { return { ok: false, error: clean(e && e.message || e, token).slice(0, 300), retry: true }; }
}

/* ---------------- settings ---------------- */
const ownerOnly = (user) => { if (!auth.ORG_WIDE.has(user.role)) throw forbidden(); };
function getSettings(db, user) {
  need(user, 'config.edit');
  const t = tokenOf(db, user.org_id), bot = botOf(db, user.org_id);
  return { token_set: !!t, token_last4: t ? t.slice(-4) : '', token_from_env: !!envToken(), sealed: !!process.env.APP_SECRET,
    bot: bot ? { id: bot.id, username: bot.username, name: bot.name } : null, ready: ready(db, user.org_id), prefer: prefer(db, user.org_id), prefers: PREFER };
}
const botInfo = (r) => ({ id: r.id, username: r.username, name: r.first_name || r.username });
/** «حفظ واختبار الاتصال»: save what was typed, then ask Telegram who the bot is (getMe) */
async function setSettings(db, user, b, fetchImpl) {
  need(user, 'config.edit'); ownerOnly(user); V.obj(b, 'body');
  const data = store(db), key = String(user.org_id), rec = { ...(data.orgs[key] || {}) }, fields = [];
  if (b.prefer !== undefined) { rec.prefer = V.oneOf(b.prefer, 'prefer', PREFER); fields.push('prefer'); }
  let check = null;
  if (b.token !== undefined && String(b.token || '').trim() === '') { delete rec.token; delete rec.bot; fields.push('token(removed)'); }
  else if (b.token !== undefined) {
    if (envToken()) throw conflict('TG_TOKEN_ENV', 'The token comes from TELEGRAM_BOT_TOKEN on this server');
    const t = V.str(b.token, 'token', { max: 200 });
    if (!/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/.test(t)) throw bad('TG_TOKEN_FORMAT', 'This is not a bot token from @BotFather (digits:letters)');
    const me = await call(t, 'getMe', {}, fetchImpl);
    if (!me.ok) throw bad('TG_TOKEN', 'Telegram refused the token: ' + me.error);
    rec.token = seal(Buffer.from(t, 'utf8')); rec.bot = botInfo(me.result); fields.push('token(changed)');
    check = { ok: true };
  } else {
    const t = tokenOf(db, user.org_id);
    if (t) {
      const me = await call(t, 'getMe', {}, fetchImpl);
      check = me.ok ? { ok: true } : { ok: false, error: me.error };
      if (me.ok) { if (envToken()) data.envBot = botInfo(me.result); else rec.bot = botInfo(me.result); }
    }
  }
  rec.updated_at = new Date().toISOString(); data.orgs[key] = rec; save(db);
  S.audit(db, user, null, 'tg.settings', 'tg_settings', null, { fields });   // never the token
  return { ...getSettings(db, user), check };
}

/* ---------------- links (customer / supplier / owner ↔ a Telegram chat) ---------------- */
const newCode = () => crypto.randomBytes(16).toString('hex');   // 128 random bits: cannot be guessed, says nothing about the party
const linkRow = (db, orgId, type, pid) => db.prepare('SELECT * FROM tg_links WHERE org_id=? AND party_type=? AND party_id=?').get(orgId, type, pid);
function ensureLink(db, orgId, type, pid) {
  let r = linkRow(db, orgId, type, pid);
  if (!r) { db.prepare('INSERT INTO tg_links(org_id,party_type,party_id,code) VALUES(?,?,?,?)').run(orgId, type, pid, newCode()); r = linkRow(db, orgId, type, pid); }
  return r;
}
/** the party a link is about; the owner's link is the signed-in owner/admin's own */
function target(db, user, sid, b, edit) {
  station(db, user, sid);
  const type = V.oneOf(b.party_type || b.type, 'party_type', TYPES);
  if (type === 'owner') { if (edit) ownerOnly(user); return { type, id: user.id, name: user.name }; }
  if (edit) need(user, type === 'customer' ? 'customer.edit' : 'supplier.manage');
  const p = MS.party(db, type, V.int(Number(b.party_id || b.id), 'party_id', { min: 1 }), sid);
  return { type, id: p.id, name: p.name };
}
/* the owner's chats (the day summary, reports): every linked owner/admin of the organisation */
const ownerChats = (db, orgId) => db.prepare("SELECT chat_id FROM tg_links WHERE org_id=? AND party_type='owner' AND chat_id IS NOT NULL ORDER BY id").all(orgId).map(r => r.chat_id);
/** the chats an outbox row goes to (wa_outbox row or {org_id, kind, party_type, party_id}) */
function chatsFor(db, o) {
  if (o.kind === 'owner_day' || o.party_type === 'owner') return ownerChats(db, o.org_id);
  if (!o.party_type || !o.party_id) return [];
  const r = linkRow(db, o.org_id, o.party_type, o.party_id);
  return r && r.chat_id ? [r.chat_id] : [];
}
const linkOut = (db, orgId, r) => {
  const bot = botOf(db, orgId);
  return { linked: !!r.chat_id, tg_name: r.chat_id ? r.tg_name || '' : '', linked_at: r.linked_at || null, ready: ready(db, orgId),
    bot: bot ? bot.username : null, url: bot ? `https://t.me/${bot.username}?start=${r.code}` : null };
};
/** «رابط تيليجرام»: the party's link (made on first ask) and whether it is linked */
function link(db, user, sid, b) {
  V.obj(b, 'body'); const t = target(db, user, sid, b, true);
  return { party_type: t.type, party_id: t.id, name: t.name, ...linkOut(db, user.org_id, ensureLink(db, user.org_id, t.type, t.id)) };
}
/** «فك الربط»: forget the chat and make a new code, so the old link no longer works */
function unlink(db, user, sid, b) {
  V.obj(b, 'body'); const t = target(db, user, sid, b, true);
  const r = ensureLink(db, user.org_id, t.type, t.id);
  db.prepare('UPDATE tg_links SET chat_id=NULL, tg_name=NULL, linked_at=NULL, code=? WHERE id=?').run(newCode(), r.id);
  S.audit(db, user, sid, 'tg.unlink', t.type, t.id, {});
  return { party_type: t.type, party_id: t.id, ...linkOut(db, user.org_id, linkRow(db, user.org_id, t.type, t.id)) };
}
/** for the buttons: is the bot set up, and is this party (or any owner) linked? Reads only. */
function status(db, user, sid, q) {
  station(db, user, sid);
  const type = V.oneOf(q.party_type || q.type, 'party_type', TYPES);
  const ok = ready(db, user.org_id), render = ok && PD.available();   // render: the server can draw the PDF itself (the buttons then send a description, not a file)
  const rows = render ? { render_rows: PD.LIMITS.rows } : {};          // …up to this many table rows; a bigger table is made by the browser
  if (type === 'owner') return { ready: ok, linked: ownerChats(db, user.org_id).length > 0, render, ...rows };
  const p = MS.party(db, type, V.int(Number(q.party_id || q.id), 'party_id', { min: 1 }), sid);
  const r = linkRow(db, user.org_id, type, p.id);
  return { ready: ok, linked: !!(r && r.chat_id), render, ...rows };
}

/* ---------------- what the bot answers on /start ---------------- */
const SAY = {
  linked: (b) => `تم ربط حسابكم لدى ${b} ✅\nستصلكم هنا رسائل حسابكم وكشوفاتكم.`,
  already: (b) => `حسابكم مربوط مسبقاً لدى ${b} ✅`,
  used: 'عذراً، هذا الرابط استُخدم من قبل. اطلبوا من المحطة رابطاً جديداً.',
  bad: 'عذراً، رابط الربط غير صحيح أو انتهى. اطلبوا من المحطة رابطاً جديداً.',
  hello: 'مرحباً بكم. لربط حسابكم افتحوا الرابط الذي ترسله لكم المحطة.'
};
/** one update from getUpdates; orgIds = the organisations that use this bot. Returns what happened (for the tests). */
async function handleUpdate(db, token, orgIds, upd, fetchImpl) {
  const msg = upd && upd.message;
  if (!msg || !msg.chat || msg.chat.type !== 'private' || typeof msg.text !== 'string') return null;
  const m = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/.exec(msg.text.trim()); if (!m) return null;
  const chat = String(msg.chat.id), reply = (text) => call(token, 'sendMessage', { chat_id: chat, text }, fetchImpl);
  if (!m[1]) { await reply(SAY.hello); return 'hello'; }
  const code = /^[a-f0-9]{32}$/.test(m[1]) ? m[1] : null;
  const row = code && orgIds.length ? db.prepare(`SELECT * FROM tg_links WHERE code=? AND org_id IN (${orgIds.map(() => '?').join(',')})`).get(code, ...orgIds) : null;
  if (!row) { await reply(SAY.bad); return 'bad'; }
  const brand = MS.brandOf(db, { org_id: row.org_id }).station;
  if (row.chat_id) { await reply(row.chat_id === chat ? SAY.already(brand) : SAY.used); return row.chat_id === chat ? 'already' : 'used'; }
  const who = [msg.from && msg.from.first_name, msg.from && msg.from.last_name].filter(Boolean).join(' ') || (msg.from && msg.from.username) || '';
  db.prepare("UPDATE tg_links SET chat_id=?, tg_name=?, linked_at=datetime('now') WHERE id=? AND chat_id IS NULL").run(chat, who.slice(0, 80), row.id);
  S.audit(db, { id: null, org_id: row.org_id, role: 'owner' }, null, 'tg.link', row.party_type, row.party_id, {});
  await reply(SAY.linked(brand));
  return 'linked';
}

/* ---------------- long polling ---------------- */
/** the bots to poll: token → the organisations that use it */
function bots(db) {
  if (envToken()) return [{ token: envToken(), env: true, orgs: db.prepare('SELECT id FROM orgs').all().map(r => r.id) }];
  const by = new Map();
  for (const k of Object.keys(store(db).orgs)) {
    const t = tokenOf(db, k); if (!t) continue;
    if (!by.has(t)) by.set(t, { token: t, orgs: [] });
    by.get(t).orgs.push(Number(k));
  }
  return [...by.values()];
}
/** one round of getUpdates for every bot; timeout = Telegram's long-poll seconds. Throws when Telegram cannot be reached. */
async function pollOnce(db, fetchImpl, { timeout = 0, signal } = {}) {
  const data = store(db); let n = 0;
  for (const g of bots(db)) {
    let bot = g.env ? data.envBot : orgRec(db, g.orgs[0]).bot;
    if (!bot) {
      const me = await call(g.token, 'getMe', {}, fetchImpl); if (!me.ok) throw new Error(me.error);
      bot = botInfo(me.result);
      if (g.env) data.envBot = bot; else for (const o of g.orgs) data.orgs[String(o)].bot = bot;
      save(db);
    }
    data.offsets = data.offsets || {};
    const key = String(bot.id);
    const r = await call(g.token, 'getUpdates', { offset: data.offsets[key] || 0, timeout, allowed_updates: ['message'] }, fetchImpl, { timeoutMs: (timeout + 15) * 1000, signal });
    if (!r.ok) throw new Error(r.error);
    for (const u of r.result || []) {
      data.offsets[key] = u.update_id + 1;
      try { await handleUpdate(db, g.token, g.orgs, u, fetchImpl); } catch (e) { console.warn('[tg] update:', clean(e && e.message)); }
      n++;
    }
    if (r.result && r.result.length) save(db);
  }
  return n;
}
/** start polling beside the server. Returns a stop function. */
function start(db, { fetchImpl } = {}) {
  let stopped = false, fails = 0, timer = null;
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  const later = (ms) => { if (stopped) return; timer = setTimeout(loop, ms); if (timer.unref) timer.unref(); };
  async function loop() {
    if (stopped) return;
    if (!bots(db).length) return later(30000);   // no token yet: look again in 30 s
    try { await pollOnce(db, fetchImpl, { timeout: 25, signal: ac ? ac.signal : undefined }); fails = 0; later(300); }
    catch (e) {
      if (stopped) return;
      fails++; if (fails === 1 || fails % 20 === 0) console.warn('[tg] polling paused:', clean(e && e.message));
      later(Math.min(300000, 2000 * 2 ** Math.min(fails - 1, 8)));   // 2 s, 4 s, … up to 5 minutes
    }
  }
  later(1500);
  return () => { stopped = true; if (timer) clearTimeout(timer); if (ac) try { ac.abort(); } catch { /* already */ } };
}

/* ---------------- sending ---------------- */
function attempt(db, a) {
  db.prepare('INSERT INTO msg_attempts(org_id,station_id,outbox_id,kind,party_type,party_id,channel,ok,error,file_name,user_id,wa_id,to_number,via) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(a.org_id, a.station_id || null, a.outbox_id || null, a.kind, a.party_type || null, a.party_id || null, a.channel, a.ok ? 1 : 0, a.error || null, a.file_name || null, a.user_id || null, a.wa_id || null, a.to_number || null, a.via || null);
}
async function sendText(db, orgId, chatId, text, fetchImpl) {
  const t = tokenOf(db, orgId); if (!t) return { ok: false, error: 'TG_OFF', retry: false };
  return call(t, 'sendMessage', { chat_id: chatId, text: String(text).slice(0, 4096) }, fetchImpl);
}
async function sendDocument(db, orgId, chatId, buf, fileName, caption, fetchImpl) {
  const t = tokenOf(db, orgId); if (!t) return { ok: false, error: 'TG_OFF', retry: false };
  const fd = new FormData();
  fd.append('chat_id', String(chatId));
  if (caption) fd.append('caption', String(caption).slice(0, 1024));
  fd.append('document', new Blob([buf], { type: 'application/pdf' }), fileName);
  return call(t, 'sendDocument', fd, fetchImpl, { timeoutMs: 60000 });
}
/** an outbox row by Telegram (called by src/wa.js): every chat of the party; ok when one got it */
async function sendOutbox(db, o, fetchImpl) {
  const chats = chatsFor(db, o);
  if (!chats.length) return { ok: false, error: 'TG_NOT_LINKED', retry: false, skipped: true };
  if (!o.text) return { ok: false, error: 'NO_TEXT', retry: false, skipped: true };
  let last = null;
  for (const c of chats) { const r = await sendText(db, o.org_id, c, o.text, fetchImpl); if (r.ok) return { ok: true, id: String(r.result && r.result.message_id || '') }; last = r; }
  return last;
}
const safeName = (s) => { let n = String(s).replace(/[\\/:*?"<>|\r\n\t]+/g, '-').trim().slice(0, 150) || 'FuelPro'; if (!/\.pdf$/i.test(n)) n += '.pdf'; return n; };
/** who gets a PDF: a customer / supplier (their linked chats) or the owner. Permission, bot and link are checked before any work is done. */
function pdfTarget(db, user, sid, b) {
  station(db, user, sid); V.obj(b, 'body'); need(user, 'report.read');
  const type = V.oneOf(b.party_type, 'party_type', TYPES);
  const p = type === 'owner' ? null : MS.party(db, type, V.int(Number(b.party_id), 'party_id', { min: 1 }), sid);
  if (!ready(db, user.org_id)) throw conflict('TG_OFF', 'Telegram is not set up');
  const chats = type === 'owner' ? ownerChats(db, user.org_id) : chatsFor(db, { org_id: user.org_id, party_type: type, party_id: p.id });
  if (!chats.length) throw conflict('TG_NOT_LINKED', 'Not linked to Telegram yet');
  return { type, p, chats };
}
const pdfMeta = (b) => ({ fileName: safeName(V.str(b.file_name, 'file_name', { max: 200 })), caption: V.str(b.caption, 'caption', { max: 1000, optional: true }) || '' });
/** the file to every chat of the target: one try per chat in msg_attempts, one audit line. via: 'browser' (uploaded) | 'server' (drawn here) */
async function deliver(db, user, sid, t, buf, meta, fetchImpl, via) {
  let sent = 0, last = null; const t0 = Date.now();
  for (const c of t.chats) {
    const r = await sendDocument(db, user.org_id, c, buf, meta.fileName, meta.caption, fetchImpl);
    attempt(db, { org_id: user.org_id, station_id: sid, kind: 'pdf', party_type: t.type, party_id: t.p ? t.p.id : user.id, channel: 'tg', ok: r.ok, error: r.ok ? null : r.error, file_name: meta.fileName, user_id: user.id });
    if (r.ok) sent++; else last = r;
  }
  S.audit(db, user, sid, 'tg.pdf', t.type, t.p ? t.p.id : null, { file: meta.fileName, sent, via, kb: Math.round(buf.length / 1024) });
  if (!sent) throw new HttpError(502, 'TG_FAILED', 'Telegram did not take the file: ' + (last && last.error));
  return { ok: true, sent, tg_ms: Date.now() - t0 };   // how long Telegram itself took: the browser shows it, so a slow send can be told apart (0.56.4)
}
/** «إرسال عبر تيليجرام» in a PDF window: the file the browser made, to the party (or the owner) now */
async function sendPdf(db, user, sid, b, fetchImpl) {
  const t = pdfTarget(db, user, sid, b);
  const buf = Buffer.from(V.str(b.data, 'data', { max: Math.ceil(MAX_PDF * 4 / 3) + 4 }), 'base64');
  if (buf.length < 8 || buf.length > MAX_PDF || buf.subarray(0, 4).toString('latin1') !== '%PDF') throw bad('NOT_PDF', 'The file is not a PDF (or is larger than 20 MB)');
  return deliver(db, user, sid, t, buf, pdfMeta(b), fetchImpl, 'browser');
}
/** «تيليجرام PDF» (0.57.0): the browser sends the rows and totals only (a few KB, gzip); the server draws the PDF and sends it. 
    RENDER_OFF / BAD_DOC / DOC_TOO_BIG / RENDER_FAILED mean nothing was sent: the browser then makes the file itself and uses sendPdf. */
async function sendRender(db, user, sid, b, fetchImpl) {
  const t = pdfTarget(db, user, sid, b), meta = pdfMeta(b);
  const t0 = Date.now();
  const buf = await PD.render(b.doc, B.getBrand(db, user));
  const render_ms = Date.now() - t0;
  if (buf.length > TG_MAX) throw new HttpError(413, 'PDF_TOO_BIG', 'Telegram takes files up to 50 MB: send a shorter period');   // not a fallback code: nothing was sent
  return { ...(await deliver(db, user, sid, t, buf, meta, fetchImpl, 'server')), render_ms };
}
/** «رسالة تجريبية»: to the signed-in owner's own chat, or else every linked owner */
async function test(db, user, fetchImpl) {
  need(user, 'config.edit'); ownerOnly(user);
  if (!ready(db, user.org_id)) throw conflict('TG_OFF', 'Save the bot token first');
  const mine = linkRow(db, user.org_id, 'owner', user.id);
  const chats = mine && mine.chat_id ? [mine.chat_id] : ownerChats(db, user.org_id);
  if (!chats.length) throw conflict('TG_NOT_LINKED', 'Link the owner to the bot first');
  const brand = MS.brandOf(db, user).station;
  let sent = 0, error = null;
  for (const c of chats) {
    const r = await sendText(db, user.org_id, c, `FuelPro ✓\nرسالة تجريبية من ${brand}. الربط مع تيليجرام يعمل.`, fetchImpl);
    attempt(db, { org_id: user.org_id, kind: 'test', party_type: 'owner', party_id: user.id, channel: 'tg', ok: r.ok, error: r.ok ? null : r.error, user_id: user.id });
    if (r.ok) sent++; else error = r.error;
  }
  S.audit(db, user, null, 'tg.test', 'tg_settings', null, { sent });
  return { ok: sent > 0, sent, error: sent ? null : error };
}

/* ---------------- routes (one call from src/server.js) ---------------- */
function routes(route, { db, id, fetchImpl }) {
  const st = (c) => id(c.p.sid);
  route('GET', '/api/tg/settings', (c) => ({ body: getSettings(db, c.user) }));
  route('PUT', '/api/tg/settings', async (c) => ({ body: await setSettings(db, c.user, c.body || {}, fetchImpl) }));
  route('POST', '/api/tg/test', async (c) => ({ body: await test(db, c.user, fetchImpl) }));
  route('GET', '/api/stations/:sid/tg/status', (c) => ({ body: status(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/tg/link', (c) => ({ body: link(db, c.user, st(c), c.body || {}) }));
  route('POST', '/api/stations/:sid/tg/unlink', (c) => ({ body: unlink(db, c.user, st(c), c.body || {}) }));
  route('POST', '/api/stations/:sid/tg/document', async (c) => ({ status: 201, body: await sendPdf(db, c.user, st(c), c.body || {}, fetchImpl) }), { maxBody: 30_000_000 });
  route('POST', '/api/stations/:sid/tg/render', async (c) => ({ status: 201, body: await sendRender(db, c.user, st(c), c.body || {}, fetchImpl) }), { maxBody: 16_000_000 });   // the description (gzip on the wire); a year's statement unpacks to a few MB (0.57.1)
}

module.exports = { sendText, init, routes, start, pollOnce, handleUpdate, ready, order, prefer, chatsFor, ownerChats, sendOutbox, attempt, getSettings, setSettings, link, unlink, status, sendPdf, sendRender, test, PREFER };
