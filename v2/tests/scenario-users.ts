/* Phase 7 parity scenario: users & sign-in. The owner signs in, creates users of every role (with every refusal), they
   sign in or fail to (wrong password, disabled, unknown e-mail, throttling), the owner changes roles, stations, e-mails,
   passwords and access, signs a user out everywhere, a user changes their password and turns two-factor on (with a code
   computed from the key the system gave), signs in with a recovery code, turns it off; then the users list and the
   sign-in history. Tokens, keys and recovery codes are random in both systems, so outcomes keep only their shape;
   times are dropped. `nonce` gives each test pair its own address (v1 keeps its sign-in throttle in memory). */
import { createRequire } from 'node:module';
import type { Outcome } from './scenario.ts';
import type { StockApi } from './scenario-stock.ts';
import { OWNER_PW } from './adapters.ts';
const require = createRequire(import.meta.url);
const TOTP = require('../../src/totp.js');

const UA_PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const UA_PHONE = 'Mozilla/5.0 (Linux; Android 14; SM-A146P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
/* drop what is random (tokens, keys, codes) or a time; keep the shape */
function canon(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(canon);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([k]) => !['at', 'token', 'secret', 'uri', 'sid'].includes(k))
    .map(([k, v]) => [k, k === 'recovery_codes' ? (v as unknown[]).length : k === 'stations' ? (v as Array<{ id: number }>).map((s) => s.id) : canon(v)]));
  return x;
}

export async function playUsers(api: StockApi, seed = 71, nonce = 1): Promise<Outcome[]> {
  const out: Outcome[] = [];
  const step = async (fn: string, ...args: unknown[]) => {
    try { const r = await api.call(fn, ...args); out.push({ ok: canon(r) }); return r as Record<string, unknown>; }
    catch (e) { const x = e as { status?: number; code?: string }; if (!x.code) throw e; out.push({ err: { status: x.status!, code: x.code } }); return null; }
  };
  const must = async (fn: string, ...args: unknown[]) => { const r = await step(fn, ...args); if (!r) throw new Error(fn + ' failed: ' + JSON.stringify(out[out.length - 1])); return r; };
  const ip = `10.${seed % 200}.${nonce % 250}.1`, ip2 = `10.${seed % 200}.${nonce % 250}.2`;
  const { station_id: s1 } = await api.register();
  const pw = (k: string) => `Pw-${seed}-${k}-long`;
  const owner = (await must('login', { email: 'OWNER@example.test', password: OWNER_PW }, ip, UA_PC)).token as string;
  const s2 = (await must('createStationAs', owner, { name: 'فرع الشمال', currency: 'YER', timezone: 'Asia/Aden' })).id as number;
  // creating users: every refusal first, then one of each role
  await step('createUser', owner, { email: 'weak@example.test', name: 'ضعيف', role: 'cashier', station_ids: [s1], password: 'short' });            // WEAK_PASSWORD
  await step('createUser', owner, { email: 'same@example.test', name: 'مكرر', role: 'cashier', station_ids: [s1], password: 'aaaaaaaaaaaa' });     // WEAK_PASSWORD (one letter)
  await step('createUser', owner, { email: 'nost@example.test', name: 'بلا محطة', role: 'cashier', password: pw('x') });                          // VALIDATION (stations)
  await step('createUser', owner, { email: 'far@example.test', name: 'محطة غريبة', role: 'cashier', station_ids: [999], password: pw('x') });     // NOT_FOUND
  await step('createUser', owner, { email: 'not-an-email', name: 'خطأ', role: 'cashier', station_ids: [s1], password: pw('x') });                // VALIDATION
  await step('createUser', owner, { email: 'boss@example.test', name: 'مالك ثان', role: 'owner', password: pw('x') });                           // VALIDATION (role)
  await step('createUser', owner, { email: 'owner@example.test', name: 'نفس البريد', role: 'viewer', station_ids: [s1], password: pw('x') });    // EMAIL_TAKEN
  const admin = (await must('createUser', owner, { email: 'admin@example.test', name: 'مدير النظام', role: 'admin', password: pw('admin') })).id as number;
  const mgr = (await must('createUser', owner, { email: 'Manager@Example.test', name: 'مدير المحطة', role: 'manager', station_ids: [s1, s1], password: pw('mgr') })).id as number;
  const cash = (await must('createUser', owner, { email: 'cashier@example.test', name: 'كاشير', role: 'cashier', station_ids: [s1, s2], password: pw('cash') })).id as number;
  const acc = (await must('createUser', owner, { email: 'acc@example.test', name: 'محاسب', role: 'accountant', station_ids: [s2], password: pw('acc') })).id as number;
  const old = (await must('createUser', owner, { email: 'ali@old-system.invalid', name: 'من النظام القديم', role: 'viewer', station_ids: [s1], password: pw('old') })).id as number;
  // signing in
  await step('login', { email: 'nobody@example.test', password: 'whatever-123' }, ip, UA_PC);                       // BAD_CREDENTIALS (no history: unknown e-mail)
  await step('login', { email: 'manager@example.test', password: 'wrong-password' }, ip, UA_PHONE);                 // BAD_CREDENTIALS, failed/password
  const tMgr = (await must('login', { email: 'manager@example.test', password: pw('mgr') }, ip, UA_PHONE)).token as string;
  const tCash = (await must('login', { email: 'cashier@example.test', password: pw('cash') }, ip2, UA_PHONE)).token as string;
  const tAdmin = (await must('login', { email: 'admin@example.test', password: pw('admin') }, ip, UA_PC)).token as string;
  await step('me', tMgr); await step('me', tCash); await step('me', owner);
  await step('listUsers', tMgr);                                                                                   // FORBIDDEN
  await step('createUser', tAdmin, { email: 'admin2@example.test', name: 'مدير ثان', role: 'admin', password: pw('a2') });   // FORBIDDEN (only the owner)
  await step('createUser', tCash, { email: 'c2@example.test', name: 'x', role: 'cashier', station_ids: [s1], password: pw('c2') });   // FORBIDDEN
  // throttling: five wrong passwords lock the address and e-mail for 15 minutes, even with the right password
  for (let i = 0; i < 5; i++) await step('login', { email: 'acc@example.test', password: 'wrong-' + i }, ip2, UA_PC);
  await step('login', { email: 'acc@example.test', password: pw('acc') }, ip2, UA_PC);                              // TOO_MANY_ATTEMPTS
  const tAcc = (await must('login', { email: 'acc@example.test', password: pw('acc') }, ip, UA_PC)).token as string;   // another address: fine
  // the owner manages users
  await step('updateUser', owner, 1, { name: 'x' });                                                               // FORBIDDEN (the owner account)
  await step('updateUser', tAdmin, admin, { name: 'x' });                                                          // FORBIDDEN (admin by an admin)
  await step('updateUser', owner, 999, { name: 'x' });                                                             // NOT_FOUND
  await step('updateUser', owner, mgr, { role: 'supervisor', station_ids: [s1, s2] });
  await step('me', tMgr);                                                                                          // UNAUTHENTICATED (new rights: signed out)
  await step('updateUser', owner, cash, { role: 'viewer', station_ids: [] });                                       // VALIDATION (stations)
  await step('updateUser', owner, cash, { station_ids: [s2] });
  await step('updateUser', owner, acc, { email: 'cashier@example.test' });                                         // EMAIL_TAKEN
  await step('updateUser', owner, acc, { email: 'Accounts@Example.test', name: 'المحاسب الأول' });
  await step('updateUser', owner, acc, { password: 'short' });                                                      // WEAK_PASSWORD
  await step('updateUser', owner, old, { active: true });                                                          // EMAIL_REQUIRED
  await step('updateUser', owner, old, { active: false });
  await step('login', { email: 'ali@old-system.invalid', password: pw('old') }, ip, UA_PC);                          // BAD_CREDENTIALS, failed/inactive
  await step('updateUser', owner, old, { email: 'ali@example.test', active: true, password: pw('old2') });
  await step('login', { email: 'ali@example.test', password: pw('old2') }, ip, UA_PC);
  await step('updateUser', owner, admin, { role: 'manager', station_ids: [s1] });
  await step('signOutUser', owner, owner === '' ? 0 : 1);                                                           // VALIDATION (yourself)
  await step('signOutUser', owner, acc);
  await step('me', tAcc);                                                                                          // UNAUTHENTICATED
  await step('signOutUser', tCash, acc);                                                                           // FORBIDDEN
  // my own password
  const tCash2 = (await must('login', { email: 'cashier@example.test', password: pw('cash') }, ip, UA_PC)).token as string;
  await step('changePassword', tCash2, { current: 'wrong', new: pw('cash2') });                                     // BAD_CREDENTIALS (403)
  await step('changePassword', tCash2, { current: pw('cash'), new: 'short' });                                      // WEAK_PASSWORD
  await step('changePassword', tCash2, { current: pw('cash'), new: pw('cash2') });
  await step('me', tCash);                                                                                         // UNAUTHENTICATED (the other device)
  await step('me', tCash2);
  // two-factor: set up with the key the system gives, turn on with a code from it, sign in with a recovery code
  await step('tfEnable', tCash2, { code: '123456' });                                                               // TOTP_NOT_STARTED
  await step('tfSetup', tCash2, { password: 'wrong' });                                                             // BAD_CREDENTIALS
  const setup = await must('tfSetup', tCash2, { password: pw('cash2') });
  const key = TOTP.b32decode(setup.secret as string);
  await step('tfEnable', tCash2, { code: TOTP.totp(key, Date.now() - 10 * 60_000) });                               // BAD_TOTP (ten minutes old)
  const on = await must('tfEnable', tCash2, { code: TOTP.totp(key) });
  const codes = on.recovery_codes as string[];
  await step('tfSetup', tCash2, { password: pw('cash2') });                                                         // TOTP_ALREADY_ON
  await step('me', tCash2);
  await step('login', { email: 'cashier@example.test', password: pw('cash2') }, ip, UA_PC);                          // TOTP_REQUIRED
  await step('login', { email: 'cashier@example.test', password: pw('cash2'), code: '000000' }, ip, UA_PC);          // BAD_TOTP, failed/totp
  const tCash3 = (await must('login', { email: 'cashier@example.test', password: pw('cash2'), code: codes[0] }, ip, UA_PC)).token as string;
  await step('login', { email: 'cashier@example.test', password: pw('cash2'), code: codes[0] }, ip, UA_PC);          // BAD_TOTP (code used)
  await step('me', tCash3);
  await step('tfCodes', tCash3, { password: pw('cash2'), code: codes[1] });
  await step('tfDisable', tCash3, { password: pw('cash2'), code: codes[2] });                                       // BAD_TOTP (old codes replaced)
  // the owner resets someone's two-factor (lost phone)
  await step('updateUser', owner, cash, { reset_2fa: true });
  await step('me', tCash3);                                                                                        // UNAUTHENTICATED
  const tCash4 = (await must('login', { email: 'cashier@example.test', password: pw('cash2') }, ip, UA_PC)).token as string;
  await step('me', tCash4);
  await step('tfDisable', tCash4, { password: pw('cash2'), code: '123456' });                                       // TOTP_NOT_ON
  // the owner's screens
  await step('listUsers', owner);
  await step('loginHistory', owner, {});
  await step('loginHistory', owner, { kind: 'failed' });
  await step('loginHistory', owner, { user_id: cash, limit: 3 });
  await step('loginHistory', owner, { user_id: 999 });                                                             // NOT_FOUND
  await step('loginHistory', owner, { kind: 'stolen' });                                                           // VALIDATION
  await step('loginHistory', tMgr, {});                                                                            // UNAUTHENTICATED
  await step('logout', tCash4, ip, UA_PC);
  await step('me', tCash4);                                                                                        // UNAUTHENTICATED
  await step('logout', 'not-a-token', ip, UA_PC);
  await step('loginHistory', owner, { kind: 'logout' });
  return out;
}
