'use strict';
const crypto = require('node:crypto');
const { unauthorized, HttpError } = require('./errors');

const SESSION_IDLE_MS = 12 * 3600 * 1000;
const SESSION_MAX_MS = 7 * 24 * 3600 * 1000;

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const N = 16384, r = 8, p = 1;
  const h = crypto.scryptSync(pw, salt, 64, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${h.toString('base64')}`;
}
function verifyPassword(pw, stored) {
  try {
    const [alg, N, r, p, salt, hash] = stored.split('$');
    if (alg !== 'scrypt') return false;
    const h = crypto.scryptSync(pw, Buffer.from(salt, 'base64'), 64, { N: +N, r: +r, p: +p });
    const want = Buffer.from(hash, 'base64');
    return want.length === h.length && crypto.timingSafeEqual(want, h);
  } catch { return false; }
}
const DUMMY = hashPassword('dummy-password-for-timing');

function checkPasswordPolicy(pw) {
  if (typeof pw !== 'string' || pw.length < 10) throw new HttpError(400, 'WEAK_PASSWORD', 'Password must be at least 10 characters');
  if (pw.length > 200) throw new HttpError(400, 'WEAK_PASSWORD', 'Password is too long');
  if (/^(.)\1+$/.test(pw)) throw new HttpError(400, 'WEAK_PASSWORD', 'Password is too simple');
}

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

function createSession(db, userId, ip, device) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('INSERT INTO sessions(id,user_id,created_at,expires_at,ip,device) VALUES(?,?,?,?,?,?)').run(sha(token), userId, now, now + SESSION_IDLE_MS, ip || null, device || null);
  return token;
}
/** The account behind a session token, or null (used to log a sign-out before the session is removed). */
function sessionUser(db, token) {
  if (!token) return null;
  return db.prepare('SELECT u.id, u.org_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?').get(sha(token)) || null;
}
function loadSession(db, token) {
  if (!token) throw unauthorized();
  const id = sha(token), now = Date.now();
  const s = db.prepare(`SELECT s.id, s.created_at, s.expires_at, u.id uid, u.org_id, u.email, u.name, u.role, u.active, u.totp_enabled, (SELECT json_group_object(perm, allow) FROM user_perms WHERE user_id=u.id) ov
                        FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?`).get(id);
  if (!s || s.expires_at < now || now - s.created_at > SESSION_MAX_MS || !s.active) {
    if (s) db.prepare('DELETE FROM sessions WHERE id=?').run(id);
    throw unauthorized();
  }
  if (s.expires_at - now < SESSION_IDLE_MS - 60000) db.prepare('UPDATE sessions SET expires_at=? WHERE id=?').run(now + SESSION_IDLE_MS, id);
  const ov = s.ov && s.ov !== '{}' ? JSON.parse(s.ov) : null;   // G-18: this user's own grants and refusals, read on every request
  return { id: s.uid, org_id: s.org_id, email: s.email, name: s.name, role: s.role, totp: !!s.totp_enabled, sid: id, ...(ov ? { ov } : {}) };
}
function destroySession(db, token) { if (token) db.prepare('DELETE FROM sessions WHERE id=?').run(sha(token)); }
function destroyUserSessions(db, userId) { db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId); }

/* ---- throttling (in memory; use Redis if you run several instances) ----
   A password check (`scryptSync`) is ~26 ms in which this single process answers nobody. So every limit below is applied BEFORE the
   check, and an address has a budget of its own whatever e-mails it tries (0.61.2: 150 wrong sign-ins from one address, each with a
   different e-mail, held /healthz for 4.4 s because the limit per (address, e-mail) never added up). The check stays synchronous on
   purpose (ADR-57): an asynchronous one would let parallel guesses pass the lock test before the first failure is recorded. */
const LOCK_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;       // wrong sign-ins per (address, e-mail) → 15 min lock
const IP_MAX_FAILS = 30;   // wrong sign-ins per address, whatever the e-mail → 15 min lock (a success does not give them back)
const TABLE_MAX = 10000;   // entries kept per throttle table
const tooMany = (what = 'sign-in attempts') => new HttpError(429, 'TOO_MANY_ATTEMPTS', what === 'sign-in attempts' ? 'Too many failed sign-in attempts. Try again later.' : 'Too many requests. Try again later.');

/** The key of an address: IPv4 as it is; IPv6 by its /64 (a subscriber owns the whole /64, so rotating inside it must not buy fresh budgets). */
function ipKey(ip) {
  const s = String(ip || '').trim().toLowerCase().replace(/%.*$/, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);   // ::ffff:1.2.3.4 is the IPv4 address 1.2.3.4
  if (mapped) return mapped[1];
  if (!s.includes(':')) return s;
  const [head, tail] = s.split('::');                        // tail is undefined when the address has no '::'
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const groups = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '') || '0').join(':') + '::/64';
}
/** One more failure on an entry; at `max` failures inside the window the entry locks for LOCK_MS. Failures older than the window are forgotten. */
function bump(map, key, max, now) {
  const f = map.get(key) || { n: 0, until: 0, at: now };
  if (f.until <= now && now - f.at > LOCK_MS) f.n = 0;
  f.at = now; f.n += 1;
  if (f.n >= max) { f.until = now + LOCK_MS; f.n = 0; }
  map.set(key, f);
}
/** Keep a table bounded without lifting a lock in force: entries that are not locked go first, oldest first. (The old code emptied the
    whole table at 10 000 keys, which freed every locked address at once.) Only when the table has doubled — a flood of fresh keys from
    thousands of addresses — does memory come first and the oldest entries go, locked or not. */
function trim(map, now, isFree = (v) => v.until <= now, max = TABLE_MAX) {
  if (map.size <= max) return;
  for (const [k, v] of map) { if (isFree(v)) { map.delete(k); if (map.size <= max * 0.9) return; } }
  if (map.size > max * 2) for (const k of map.keys()) { map.delete(k); if (map.size <= max) return; }
}

const fails = new Map(), ipFails = new Map();
const throttleKey = (ip, email) => `${ipKey(ip)}|${String(email).toLowerCase()}`;
function assertNotLocked(ip, email) {
  const now = Date.now(), g = ipFails.get(ipKey(ip)), f = fails.get(throttleKey(ip, email));
  if ((g && g.until > now) || (f && f.until > now)) throw tooMany();
}
function recordFail(ip, email) {
  const now = Date.now();
  bump(fails, throttleKey(ip, email), MAX_FAILS, now); bump(ipFails, ipKey(ip), IP_MAX_FAILS, now);
  trim(fails, now); trim(ipFails, now);
}
/** A successful sign-in clears the (address, e-mail) count only: the address's own budget stays spent, or one valid account would refill it. */
function clearFails(ip, email) { fails.delete(throttleKey(ip, email)); }

/* second-factor failures per account (any IP): 10 => 15 min lock. Stops distributed guessing of 6-digit codes. */
const tfFails = new Map();
function assertTfNotLocked(userId) { const f = tfFails.get(userId); if (f && f.until > Date.now()) throw tooMany(); }
function recordTfFail(userId) { const now = Date.now(); bump(tfFails, userId, 10, now); trim(tfFails, now); }
const clearTfFails = (userId) => tfFails.delete(userId);

/* password-reset requests: 5 per IP and 3 per address per hour */
const resetHits = new Map();
function assertResetAllowed(ip, email) {
  const now = Date.now(), hour = 3600_000;
  for (const [k, max] of [['ip|' + ipKey(ip), 5], ['em|' + String(email).toLowerCase(), 3]]) {
    const arr = (resetHits.get(k) || []).filter(t => now - t < hour);
    if (arr.length >= max) throw tooMany('requests');
    arr.push(now); resetHits.set(k, arr);
  }
  trim(resetHits, now, (arr) => arr.every((t) => now - t >= hour), 20000);
}

/* Server-side permissions. Hiding buttons in the UI is a convenience only; every route checks these. */
const OPS = ['read', 'sale.create', 'customer.create', 'payment.create', 'shift.open', 'shift.close'];
const PERMS = {
  owner:      new Set(['*']),
  admin:      new Set(['*']),
  manager:    new Set([...OPS, 'report.read', 'audit.read', 'sale.void', 'sale.backdate', 'delivery.create', 'delivery.void', 'expense.create', 'expense.void',
                       'payment.void', 'adjust.create', 'transfer.create', 'transfer.void', 'config.edit', 'price.edit', 'supplier.manage', 'supplier.pay',
                       'customer.edit', 'cash.move', 'shift.approve', 'journal.read', 'voucher.create', 'voucher.void', 'sale.discount', 'bank.reconcile', 'payroll.manage', 'payroll.pay',
                       'doc.backdate', 'sale.belowcost']),
  accountant: new Set(['read', 'report.read', 'audit.read', 'customer.create', 'customer.edit', 'payment.create', 'payment.void', 'expense.create', 'expense.void',
                       'supplier.manage', 'supplier.pay', 'shift.approve', 'journal.read', 'journal.create', 'journal.post', 'journal.reverse', 'period.lock', 'account.edit', 'voucher.create', 'voucher.void', 'bank.reconcile', 'payroll.manage', 'payroll.pay',
                       'doc.backdate']),
  supervisor: new Set([...OPS, 'report.read', 'sale.void', 'sale.discount', 'delivery.create', 'expense.create', 'adjust.create', 'cash.move', 'doc.backdate']),
  cashier:    new Set(OPS),
  viewer:     new Set(['read', 'report.read'])
};
const ROLES = Object.keys(PERMS);
const ORG_WIDE = new Set(['owner', 'admin']);   // see every station; everyone else sees only assigned stations
/* G-18: the role gives the defaults; the owner or an administrator may grant or refuse any of these to one user (table user_perms).
   Owner and administrator rights are not adjustable, and nobody gets users.manage or backups through a grant. */
const GRANTABLE = [...new Set(Object.values(PERMS).flatMap(p => [...p]))].filter(p => p !== '*' && p !== 'read').sort();
/** May this user (or this role name) do perm? A user's own grant or refusal wins over the role, except for owner/admin. */
function can(who, perm) {
  const role = typeof who === 'string' ? who : who && who.role, p = PERMS[role];
  if (!p) return false;
  if (p.has('*')) return true;
  const ov = typeof who === 'object' && who.ov;
  if (ov && Object.prototype.hasOwnProperty.call(ov, perm)) return ov[perm] === 1;
  return p.has(perm);
}
/** Everything this user may do (for /api/me and the users screen). */
function effectivePerms(user) {
  const p = PERMS[user.role]; if (!p) return [];
  if (p.has('*')) return ['*'];
  const s = new Set(p); for (const [k, v] of Object.entries(user.ov || {})) { if (v === 1) s.add(k); else s.delete(k); }
  return [...s].sort();
}

module.exports = { MAX_FAILS, IP_MAX_FAILS, ipKey, PERMS, ROLES, GRANTABLE, effectivePerms, ORG_WIDE, sha, assertTfNotLocked, recordTfFail, clearTfFails, assertResetAllowed, hashPassword, verifyPassword, DUMMY, checkPasswordPolicy, createSession, sessionUser, loadSession, destroySession, SESSION_IDLE_MS, destroyUserSessions, assertNotLocked, recordFail, clearFails, can };
