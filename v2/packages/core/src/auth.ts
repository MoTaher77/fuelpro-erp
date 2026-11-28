/* Users & sign-in (v2 phase 7): password sign-in with an optional authenticator code (TOTP) or a one-time recovery code,
   sessions (only the SHA-256 of a token is kept; 12 h idle, 7 days at most), throttling, sign-out, the owner's user
   management (roles, stations, active, password, 2FA reset, «sign out everywhere») and the sign-in history.
   Port of v1 src/auth.js, src/services.js (login … recoveryLeft) and src/logins.js. Same rules and the same answers.
   Hashing, randomness and HMAC come from ctx.secrets (the run mode's crypto); the core imports none. */
import { sql } from 'kysely';
import { audit, need } from './access.ts';
import { tx, type Ctx, type Q, type Secrets, type User } from './ctx.ts';
import { AppError, bad, conflict, forbidden, notFound } from './errors.ts';
import { ORG_WIDE, PERMS, can } from './perms.ts';
import { listStations } from './finance.ts';
import { b32encode, hashCode, newRecoveryCodes, normCode, verifyTotp } from './totp.ts';
import * as V from './validate.ts';

export const SESSION_IDLE_MS = 12 * 3600 * 1000;
const SESSION_MAX_MS = 7 * 24 * 3600 * 1000;
const KEEP_DAYS = 365, ONLINE_MS = 10 * 60 * 1000;
/** the signed-in user as the operation table receives it (sid = the session's hash, to keep it when others are ended) */
export interface SessionUser extends User { email: string; name: string; totp: boolean; sid: string }

const unauthorized = (msg?: string) => new AppError(401, 'UNAUTHENTICATED', msg || 'Sign in required');
const sec = (ctx: Ctx): Secrets => { if (!ctx.secrets) throw new Error('This run mode has no Secrets: sign-in is not available'); return ctx.secrets; };
const dummy = new WeakMap<Secrets, Promise<string>>();
const dummyHash = (s: Secrets) => dummy.get(s) || (dummy.set(s, s.hashPassword('dummy-password-for-timing')), dummy.get(s)!);

export function checkPasswordPolicy(pw: unknown): asserts pw is string {
  if (typeof pw !== 'string' || pw.length < 10) throw new AppError(400, 'WEAK_PASSWORD', 'Password must be at least 10 characters');
  if (pw.length > 200) throw new AppError(400, 'WEAK_PASSWORD', 'Password is too long');
  if (/^(.)\1+$/.test(pw)) throw new AppError(400, 'WEAK_PASSWORD', 'Password is too simple');
}

/* ---- throttling (in memory, per server process; as v1) ---- */
const fails = new Map<string, { n: number; until: number }>();
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;
const tKey = (ip: string | null, email: string) => `${ip}|${String(email).toLowerCase()}`;
const locked = () => new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many failed sign-in attempts. Try again later.');
function assertNotLocked(ip: string | null, email: string) { const f = fails.get(tKey(ip, email)); if (f && f.until > Date.now()) throw locked(); }
function recordFail(ip: string | null, email: string) {
  const k = tKey(ip, email), f = fails.get(k) || { n: 0, until: 0 };
  f.n += 1; if (f.n >= MAX_FAILS) { f.until = Date.now() + LOCK_MS; f.n = 0; }
  fails.set(k, f); if (fails.size > 10000) fails.clear();
}
const clearFails = (ip: string | null, email: string) => fails.delete(tKey(ip, email));
const tfFails = new Map<number, { n: number; until: number }>();
function assertTfNotLocked(uid: number) { const f = tfFails.get(uid); if (f && f.until > Date.now()) throw locked(); }
function recordTfFail(uid: number) { const f = tfFails.get(uid) || { n: 0, until: 0 }; f.n += 1; if (f.n >= 10) { f.until = Date.now() + LOCK_MS; f.n = 0; } tfFails.set(uid, f); if (tfFails.size > 10000) tfFails.clear(); }
/** tests only: forget every throttle (each test file starts clean) */
export function resetThrottles() { fails.clear(); tfFails.clear(); }

/* ---- sign-in history ---- */
/** "Chrome · Android" from a User-Agent header; the raw header is never stored. */
export function deviceLabel(ua: string | null | undefined): string | null {
  const s = String(ua || ''); if (!s) return null;
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera' : /SamsungBrowser/.test(s) ? 'Samsung Internet' : /Firefox\//.test(s) ? 'Firefox'
    : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : /curl|node|undici|python|Go-http/i.test(s) ? 'Script' : 'Browser';
  const os = /Android/.test(s) ? 'Android' : /iPhone|iPad|iPod/.test(s) ? 'iOS' : /Windows/.test(s) ? 'Windows' : /Mac OS X|Macintosh/.test(s) ? 'macOS' : /Linux/.test(s) ? 'Linux' : '';
  return os ? `${browser} · ${os}` : browser;
}
type Kind = 'login' | 'logout' | 'failed' | 'signed_out';
async function record(ctx: Ctx, q: Q, u: { id: number; org_id: number }, kind: Kind, o: { ip?: string | null; device?: string | null; reason?: string | null } = {}) {
  try {
    await q.insertInto('login_events').values({ org_id: u.org_id, user_id: u.id, at: ctx.clock.now(), kind, reason: o.reason ?? null, ip: o.ip || null, device: o.device || null }).execute();
    if (Math.random() < 0.01) await q.deleteFrom('login_events').where('at', '<', new Date(Date.now() - KEEP_DAYS * 864e5).toISOString().replace('T', ' ').slice(0, 19)).execute();
  } catch { /* the history is informative; a sign-in never fails because of it */ }
}

/* ---- sessions ---- */
const b64url = (u: Uint8Array) => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
async function createSession(ctx: Ctx, q: Q, userId: number, ip: string | null, device: string | null) {
  const token = b64url(sec(ctx).randomBytes(32)), now = Date.now();
  await q.insertInto('sessions').values({ id: await sec(ctx).sha256Hex(token), user_id: userId, created_at: now, expires_at: now + SESSION_IDLE_MS, ip: ip || null, device: device || null }).execute();
  return token;
}
/** The user behind a session token; 401 when it is unknown, expired, older than 7 days or its user is disabled. */
export async function loadSession(ctx: Ctx, token: string | null | undefined): Promise<SessionUser> {
  if (!token) throw unauthorized();
  const id = await sec(ctx).sha256Hex(token), now = Date.now();
  const s = await ctx.db.selectFrom('sessions as s').innerJoin('users as u', 'u.id', 's.user_id')
    .select(['s.id', 's.created_at', 's.expires_at', 'u.id as uid', 'u.org_id', 'u.email', 'u.name', 'u.role', 'u.active', 'u.totp_enabled']).where('s.id', '=', id).executeTakeFirst();
  if (!s || Number(s.expires_at) < now || now - Number(s.created_at) > SESSION_MAX_MS || !s.active) {
    if (s) await ctx.db.deleteFrom('sessions').where('id', '=', id).execute();
    throw unauthorized();
  }
  if (Number(s.expires_at) - now < SESSION_IDLE_MS - 60000) await ctx.db.updateTable('sessions').set({ expires_at: now + SESSION_IDLE_MS }).where('id', '=', id).execute();
  return { id: Number(s.uid), org_id: Number(s.org_id), email: s.email, name: s.name, role: s.role, totp: !!s.totp_enabled, sid: id };
}

/** Checks a 6-digit TOTP (replay-safe) or a one-time recovery code. 'totp' | 'recovery' | null. */
async function secondFactor(ctx: Ctx, q: Q, u: { id: number; totp_secret: string | null; totp_last_step: number }, input: unknown) {
  const code = String(input).trim();
  if (/^\d{6}$/.test(code)) {
    if (!u.totp_secret) return null;
    const step = await verifyTotp(sec(ctx), await sec(ctx).unseal(u.totp_secret), code, Number(u.totp_last_step));
    if (step === null) return null;
    // conditional update: two concurrent sign-ins with the same code cannot both win
    const r = await q.updateTable('users').set({ totp_last_step: step }).where('id', '=', u.id).where('totp_last_step', '<', step).executeTakeFirst();
    return Number(r.numUpdatedRows) === 1 ? 'totp' : null;
  }
  if (normCode(code).length !== 10) return null;
  const r = await q.updateTable('recovery_codes').set({ used_at: ctx.clock.now() }).where('user_id', '=', u.id).where('code_hash', '=', await hashCode(sec(ctx), code))
    .where('used_at', 'is', null).executeTakeFirst();
  return Number(r.numUpdatedRows) === 1 ? 'recovery' : null;
}

export async function login(ctx: Ctx, input: unknown, ip: string | null = null, ua: string | null = null) {
  const b = V.obj(input, 'body');
  const email = V.email(b.email), device = deviceLabel(ua);
  const u = await ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst();
  // every outcome on a known account goes to the owner's sign-in history; unknown e-mails are not stored
  const fail = async (reason: string, err: unknown) => { if (u) await record(ctx, ctx.db, u, 'failed', { ip, device, reason }); return err; };
  try { assertNotLocked(ip, email); } catch (e) { throw await fail('locked', e); }
  const ok = await sec(ctx).verifyPassword(String(b.password || ''), u && u.pw_hash ? u.pw_hash : await dummyHash(sec(ctx)));   // about the same time either way
  if (!u || !ok || !u.active) { recordFail(ip, email); throw await fail(u && ok ? 'inactive' : 'password', new AppError(401, 'BAD_CREDENTIALS', 'Email or password is incorrect')); }
  if (u.totp_enabled) {
    try { assertTfNotLocked(u.id); } catch (e) { throw await fail('locked', e); }
    if (b.code == null || String(b.code).trim() === '') throw new AppError(401, 'TOTP_REQUIRED', 'Enter the code from your authenticator app');
    const used = await secondFactor(ctx, ctx.db, u, b.code);
    if (!used) { recordFail(ip, email); recordTfFail(u.id); throw await fail('totp', new AppError(401, 'BAD_TOTP', 'The verification code is incorrect')); }
    tfFails.delete(u.id);
    if (used === 'recovery') await audit(ctx, ctx.db, { id: u.id, org_id: u.org_id, role: u.role }, null, 'user.2fa.recovery_used', 'user', u.id);
  }
  clearFails(ip, email);
  const token = await createSession(ctx, ctx.db, u.id, ip, device);
  await record(ctx, ctx.db, u, 'login', { ip, device });
  return { token, user: { id: u.id, name: u.name, email: u.email, role: u.role } };
}
export async function logout(ctx: Ctx, token: string | null | undefined, ip: string | null = null, ua: string | null = null) {
  if (token) {
    const id = await sec(ctx).sha256Hex(token);
    const u = await ctx.db.selectFrom('sessions as s').innerJoin('users as u', 'u.id', 's.user_id').select(['u.id', 'u.org_id']).where('s.id', '=', id).executeTakeFirst();
    if (u) await record(ctx, ctx.db, u, 'logout', { ip, device: deviceLabel(ua) });
    await ctx.db.deleteFrom('sessions').where('id', '=', id).execute();
  }
  return { ok: true };
}
/** The signed-in user, their permissions and stations (the UI hides what a role cannot do; the core still checks). */
export async function me(ctx: Ctx, user: SessionUser) {
  const recovery_left = user.totp ? await recoveryLeft(ctx, user) : 0;
  const { sid: _sid, ...u } = user;
  const stations = await listStations(ctx.db, user);
  return { user: { ...u, recovery_left }, perms: [...PERMS[user.role]], stations };
}

/** The owner/admin ends every session of another user (lost phone, staff who left). */
export async function signOutUser(ctx: Ctx, user: SessionUser, id: number) {
  need(user, 'users.manage');
  const t = await ctx.db.selectFrom('users').selectAll().where('id', '=', id).where('org_id', '=', user.org_id).executeTakeFirst();
  if (!t) throw notFound('User');
  if (t.id === user.id) throw bad('VALIDATION', 'Use sign out to end your own session');
  if (t.role === 'owner') throw forbidden('The owner account cannot be changed here');
  if (t.role === 'admin' && user.role !== 'owner') throw forbidden('Only the owner can change administrators');
  return tx(ctx, async (q) => {
    const n = Number((await q.selectFrom('sessions').select(sql<number>`count(*)`.as('n')).where('user_id', '=', id).executeTakeFirstOrThrow()).n);
    await q.deleteFrom('sessions').where('user_id', '=', id).execute();
    await record(ctx, q, t, 'signed_out', { reason: user.name });
    await audit(ctx, q, user, null, 'user.signout', 'user', id, { sessions: n });
    return { ok: true, sessions: n };
  });
}

/* ---- the owner's users screen ---- */
async function presence(ctx: Ctx, orgId: number) {
  const now = Date.now();
  const lastIds = await ctx.db.selectFrom('login_events').select(['user_id', sql<number>`max(id)`.as('id')]).where('org_id', '=', orgId).where('kind', '=', 'login').groupBy('user_id').execute();
  const last = new Map<number, { at: string; ip: string | null; device: string | null }>();
  for (const r of lastIds) { const e = await ctx.db.selectFrom('login_events').select(['at', 'ip', 'device']).where('id', '=', Number(r.id)).executeTakeFirstOrThrow(); last.set(Number(r.user_id), e); }
  const sess = await ctx.db.selectFrom('sessions as s').innerJoin('users as u', 'u.id', 's.user_id').select(['s.user_id', sql<number>`count(*)`.as('n'), sql<number>`max(s.expires_at)`.as('exp')])
    .where('u.org_id', '=', orgId).where('s.expires_at', '>', now).groupBy('s.user_id').execute();
  const map = new Map<number, { sessions: number; last_seen_at: string; online: boolean }>();
  for (const r of sess) {
    const seen = Number(r.exp) - SESSION_IDLE_MS;   // sessions are extended on use: expiry − idle window = last activity (±1 min)
    map.set(Number(r.user_id), { sessions: Number(r.n), last_seen_at: new Date(seen).toISOString().slice(0, 19).replace('T', ' '), online: now - seen < ONLINE_MS });
  }
  return (uid: number) => {
    const l = last.get(uid), p = map.get(uid);
    return { last_login_at: l ? l.at : null, last_login_ip: l ? l.ip : null, last_login_device: l ? l.device : null,
      sessions: p ? p.sessions : 0, last_seen_at: p ? p.last_seen_at : null, online: p ? p.online : false };
  };
}
export async function listUsers(ctx: Ctx, user: User) {
  need(user, 'users.manage');
  const rows = await ctx.db.selectFrom('users').select(['id', 'name', 'email', 'role', 'active', 'totp_enabled', 'created_at']).where('org_id', '=', user.org_id).orderBy('id').execute();
  const pres = await presence(ctx, user.org_id), out = [];
  for (const r of rows) {
    const st = await ctx.db.selectFrom('user_stations').select('station_id').where('user_id', '=', r.id).orderBy('station_id').execute();
    out.push({ ...r, active: Number(r.active), totp_enabled: Number(r.totp_enabled), station_ids: st.map((x) => Number(x.station_id)), ...pres(r.id) });
  }
  return out;
}
const ASSIGNABLE = ['admin', 'manager', 'accountant', 'supervisor', 'cashier', 'viewer'] as const;
async function stationIds(q: Q, user: User, v: unknown, role: string) {
  if (ORG_WIDE.has(role)) return [];
  if (!Array.isArray(v) || !v.length) throw bad('VALIDATION', 'Choose at least one station for this user');
  const ids = [...new Set(v.map((x) => V.int(x, 'station_ids', { min: 1 })))];
  for (const id of ids) if (!(await q.selectFrom('stations').select('id').where('id', '=', id).where('org_id', '=', user.org_id).executeTakeFirst())) throw notFound('Station');
  return ids;
}
async function setStations(q: Q, uid: number, ids: number[]) {
  await q.deleteFrom('user_stations').where('user_id', '=', uid).execute();
  if (ids.length) await q.insertInto('user_stations').values(ids.map((s) => ({ user_id: uid, station_id: s }))).execute();
}
export async function createUser(ctx: Ctx, user: User, b: Record<string, unknown>) {
  need(user, 'users.manage'); V.obj(b, 'body');
  const email = V.email(b.email), name = V.str(b.name, 'name'), role = V.oneOf(b.role, 'role', ASSIGNABLE);
  if (role === 'admin' && user.role !== 'owner') throw forbidden('Only the owner can create administrators');
  const sids = await stationIds(ctx.db, user, b.station_ids, role);
  checkPasswordPolicy(b.password);
  const h = await sec(ctx).hashPassword(b.password);
  return tx(ctx, async (q) => {
    if (await q.selectFrom('users').select('id').where('email', '=', email).executeTakeFirst()) throw conflict('EMAIL_TAKEN', 'This email is already registered');
    const id = (await q.insertInto('users').values({ org_id: user.org_id, email, name, pw_hash: h, role, created_at: ctx.clock.now() }).returning('id').executeTakeFirstOrThrow()).id;
    await setStations(q, id, sids);
    await audit(ctx, q, user, null, 'user.create', 'user', id, { role, station_ids: sids });
    return { id, email, name, role, station_ids: sids };
  });
}
export async function updateUser(ctx: Ctx, user: User, id: number, b: Record<string, unknown>) {
  need(user, 'users.manage'); V.obj(b, 'body');
  const t = await ctx.db.selectFrom('users').selectAll().where('id', '=', id).where('org_id', '=', user.org_id).executeTakeFirst();
  if (!t) throw notFound('User');
  if (t.role === 'owner') throw forbidden('The owner account cannot be changed here');
  if (t.role === 'admin' && user.role !== 'owner') throw forbidden('Only the owner can change administrators');
  if (t.id === user.id) throw forbidden('You cannot change your own role or access');
  // every check before the first write (ADR-40)
  const role = b.role === undefined ? t.role : V.oneOf(b.role, 'role', ASSIGNABLE);
  if (role === 'admin' && user.role !== 'owner') throw forbidden('Only the owner can create administrators');
  // the password is hashed before the transaction (slow); a weak one is refused in v1's order, after the other fields
  let pw: string | null = null, weak: unknown = null;
  if (b.password !== undefined) { try { checkPasswordPolicy(b.password); pw = await sec(ctx).hashPassword(b.password); } catch (e) { weak = e; } }
  return tx(ctx, async (q) => {
    const end = () => q.deleteFrom('sessions').where('user_id', '=', id).execute();
    let sids: number[] | null = null;
    if (b.station_ids !== undefined || (b.role !== undefined && ORG_WIDE.has(role))) sids = await stationIds(q, user, b.station_ids, role);
    else if (b.role !== undefined && !ORG_WIDE.has(role) && !(await q.selectFrom('user_stations').select('user_id').where('user_id', '=', id).executeTakeFirst())) throw bad('VALIDATION', 'Choose at least one station for this user');
    const name = b.name !== undefined ? V.str(b.name, 'name', { min: 1, max: 80 }) : null;
    const em = b.email !== undefined ? V.email(b.email, 'email') : null;
    if (em && (await q.selectFrom('users').select('id').where('email', '=', em).where('id', '<>', id).executeTakeFirst())) throw conflict('EMAIL_TAKEN', 'This e-mail is already used');
    const active = b.active !== undefined ? V.bool(b.active) : null;
    if (active && /@old-system.invalid$/i.test(em ?? t.email)) throw bad('EMAIL_REQUIRED', 'Give this user a real e-mail and a password before activating');
    if (weak) throw weak;
    if (b.role !== undefined) await q.updateTable('users').set({ role }).where('id', '=', id).execute();
    if (sids) await setStations(q, id, sids);
    if (b.role !== undefined || b.station_ids !== undefined) await end();   // new rights take effect at the next sign-in
    if (name !== null) await q.updateTable('users').set({ name }).where('id', '=', id).execute();
    if (em !== null) await q.updateTable('users').set({ email: em }).where('id', '=', id).execute();
    if (active !== null) { await q.updateTable('users').set({ active: active ? 1 : 0 }).where('id', '=', id).execute(); if (!active) await end(); }
    if (b.reset_2fa === true) {
      await q.updateTable('users').set({ totp_enabled: 0, totp_secret: null, totp_last_step: 0 }).where('id', '=', id).execute();
      await q.deleteFrom('recovery_codes').where('user_id', '=', id).execute(); await end();
    }
    if (pw !== null) { await q.updateTable('users').set({ pw_hash: pw }).where('id', '=', id).execute(); await end(); }
    await audit(ctx, q, user, null, 'user.update', 'user', id, { fields: Object.keys(b).filter((k) => k !== 'password'), role });
    return { ok: true };
  });
}
/** The history, newest first, filtered by user / kind / dates (UTC days), paged with `before` (an id). */
export async function loginHistory(ctx: Ctx, user: User, q: Record<string, unknown> = {}) {
  if (!can(user.role, 'users.manage')) throw forbidden();
  const uid = V.int(q.user_id === undefined || q.user_id === '' ? undefined : Number(q.user_id), 'user_id', { min: 1, optional: true });
  const kind = q.kind ? V.oneOf(q.kind, 'kind', ['login', 'logout', 'failed', 'signed_out'] as const) : null;
  const from = V.date(q.from, 'from'), to = V.date(q.to, 'to');
  if (from && to && from > to) throw bad('VALIDATION', 'from must not be after to');
  const limit = Math.min(V.int(q.limit === undefined ? 100 : Number(q.limit), 'limit', { min: 1, max: 500 }), 500);
  const before = V.int(q.before === undefined || q.before === '' ? Number.MAX_SAFE_INTEGER : Number(q.before), 'before', { min: 1 });
  if (uid && !(await ctx.db.selectFrom('users').select('id').where('id', '=', uid).where('org_id', '=', user.org_id).executeTakeFirst())) throw notFound('User');
  let qb = ctx.db.selectFrom('login_events as e').innerJoin('users as u', 'u.id', 'e.user_id')
    .select(['e.id', 'e.at', 'e.user_id', 'u.name', 'u.email', 'u.role', 'e.kind', 'e.reason', 'e.ip', 'e.device']).where('e.org_id', '=', user.org_id).where('e.id', '<', before);
  if (uid) qb = qb.where('e.user_id', '=', uid);
  if (kind) qb = qb.where('e.kind', '=', kind);
  if (from) qb = qb.where('e.at', '>=', from);
  if (to) qb = qb.where('e.at', '<', to + ' 99');   // 'YYYY-MM-DD 99' sorts after every time of that day
  return qb.orderBy('e.id', 'desc').limit(limit).execute();
}

/* ---- my own account: password and two-factor ---- */
async function requirePassword(ctx: Ctx, user: User, pw: unknown) {
  const row = await ctx.db.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow();
  if (!row.pw_hash || !(await sec(ctx).verifyPassword(String(pw || ''), row.pw_hash))) throw new AppError(403, 'BAD_CREDENTIALS', 'Current password is incorrect');
  return row;
}
export async function changePassword(ctx: Ctx, user: SessionUser, b: Record<string, unknown>) {
  V.obj(b, 'body');
  await requirePassword(ctx, user, b.current);
  checkPasswordPolicy(b.new);
  const h = await sec(ctx).hashPassword(b.new);
  return tx(ctx, async (q) => {
    await q.updateTable('users').set({ pw_hash: h }).where('id', '=', user.id).execute();
    await q.deleteFrom('sessions').where('user_id', '=', user.id).where('id', '<>', user.sid).execute();   // sign out every other device
    await audit(ctx, q, user, null, 'user.password', 'user', user.id);
    return { ok: true };
  });
}
async function storeRecoveryCodes(ctx: Ctx, q: Q, userId: number) {
  const codes = newRecoveryCodes(sec(ctx));
  await q.deleteFrom('recovery_codes').where('user_id', '=', userId).execute();
  for (const c of codes) await q.insertInto('recovery_codes').values({ user_id: userId, code_hash: await hashCode(sec(ctx), c), used_at: null }).execute();
  return codes;
}
export async function twoFactorSetup(ctx: Ctx, user: SessionUser, b: Record<string, unknown>) {
  V.obj(b, 'body'); const row = await requirePassword(ctx, user, b.password);
  if (row.totp_enabled) throw conflict('TOTP_ALREADY_ON', 'Two-factor authentication is already on');
  const key = sec(ctx).randomBytes(20), secret = b32encode(key);
  await ctx.db.updateTable('users').set({ totp_secret: await sec(ctx).seal(key), totp_last_step: 0 }).where('id', '=', user.id).execute();
  const label = encodeURIComponent('FuelPro:' + row.email);
  return { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=FuelPro&algorithm=SHA1&digits=6&period=30` };
}
export async function twoFactorEnable(ctx: Ctx, user: SessionUser, b: Record<string, unknown>) {
  V.obj(b, 'body');
  const row = await ctx.db.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow();
  if (row.totp_enabled) throw conflict('TOTP_ALREADY_ON', 'Two-factor authentication is already on');
  if (!row.totp_secret) throw bad('TOTP_NOT_STARTED', 'Start the setup first');
  assertTfNotLocked(user.id);
  const step = await verifyTotp(sec(ctx), await sec(ctx).unseal(row.totp_secret), String(b.code || '').trim(), 0);
  if (step === null) { recordTfFail(user.id); throw bad('BAD_TOTP', 'The verification code is incorrect'); }
  return tx(ctx, async (q) => {
    await q.updateTable('users').set({ totp_enabled: 1, totp_last_step: step }).where('id', '=', user.id).execute();
    const codes = await storeRecoveryCodes(ctx, q, user.id);
    await q.deleteFrom('sessions').where('user_id', '=', user.id).where('id', '<>', user.sid).execute();
    await audit(ctx, q, user, null, 'user.2fa.on', 'user', user.id);
    return { recovery_codes: codes };
  });
}
async function checkBoth(ctx: Ctx, user: SessionUser, b: Record<string, unknown>) {
  V.obj(b, 'body'); const row = await requirePassword(ctx, user, b.password);
  if (!row.totp_enabled) throw conflict('TOTP_NOT_ON', 'Two-factor authentication is not on');
  assertTfNotLocked(user.id);
  if (!b.code || !(await secondFactor(ctx, ctx.db, row, b.code))) { recordTfFail(user.id); throw new AppError(403, 'BAD_TOTP', 'The verification code is incorrect'); }
  return row;
}
export async function twoFactorDisable(ctx: Ctx, user: SessionUser, b: Record<string, unknown>) {
  await checkBoth(ctx, user, b);
  return tx(ctx, async (q) => {
    await q.updateTable('users').set({ totp_enabled: 0, totp_secret: null, totp_last_step: 0 }).where('id', '=', user.id).execute();
    await q.deleteFrom('recovery_codes').where('user_id', '=', user.id).execute();
    await audit(ctx, q, user, null, 'user.2fa.off', 'user', user.id);
    return { ok: true };
  });
}
export async function twoFactorNewCodes(ctx: Ctx, user: SessionUser, b: Record<string, unknown>) {
  await checkBoth(ctx, user, b);
  return tx(ctx, async (q) => { const codes = await storeRecoveryCodes(ctx, q, user.id); await audit(ctx, q, user, null, 'user.2fa.codes', 'user', user.id); return { recovery_codes: codes }; });
}
export async function recoveryLeft(ctx: Ctx, user: User) {
  return Number((await ctx.db.selectFrom('recovery_codes').select(sql<number>`count(*)`.as('n')).where('user_id', '=', user.id).where('used_at', 'is', null).executeTakeFirstOrThrow()).n);
}
