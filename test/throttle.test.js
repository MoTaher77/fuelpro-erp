'use strict';
/* 0.61.2 (ADR-57): sign-in throttling. A password check is a synchronous scrypt (~26 ms in which the single process answers nobody),
   so one address trying many different e-mails used to stop the whole server: the limit was per (address, e-mail) only.
   Now an address has a budget of its own, spent before the hash, and the throttle tables never lift a lock to make room. */
const test = require('node:test');
const assert = require('node:assert/strict');
const auth = require('../src/auth');
const { createApp } = require('../src/server');

const tooMany = (e) => e && e.status === 429 && e.code === 'TOO_MANY_ATTEMPTS';

test('ipKey: IPv4 as it is, IPv4-mapped IPv6 = the IPv4 address, IPv6 by its /64', () => {
  assert.equal(auth.ipKey('203.0.113.9'), '203.0.113.9');
  assert.equal(auth.ipKey('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(auth.ipKey('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2::/64');
  assert.equal(auth.ipKey('2001:DB8:1:2::9'), '2001:db8:1:2::/64', 'compressed and upper-case spellings land on the same key');
  assert.equal(auth.ipKey('2001:db8:1:2:ffff:ffff:ffff:ffff'), auth.ipKey('2001:db8:1:2::1'), 'one subscriber, one budget');
  assert.notEqual(auth.ipKey('2001:db8:1:3::1'), auth.ipKey('2001:db8:1:2::1'), 'another /64 is another subscriber');
  assert.equal(auth.ipKey('fe80::1%eth0'), 'fe80:0:0:0::/64', 'a zone id is not part of the address');
  assert.equal(auth.ipKey('::1'), '0:0:0:0::/64');
  assert.equal(auth.ipKey(undefined), '');
});

test('a locked (address, e-mail) stays locked while the tables are flooded with other keys (the old code emptied them at 10 000)', () => {
  const victim = ['203.0.113.9', 'victim@example.com'];
  for (let i = 0; i < auth.MAX_FAILS; i++) auth.recordFail(...victim);
  assert.throws(() => auth.assertNotLocked(...victim), tooMany);
  for (let i = 0; i < 10_500; i++) auth.recordFail(`10.0.${i >> 8}.${i & 255}`, `u${i}@example.com`);   // 10 500 other addresses, one wrong sign-in each
  assert.throws(() => auth.assertNotLocked(...victim), tooMany, 'the lock survived the flood');
  assert.doesNotThrow(() => auth.assertNotLocked('203.0.113.77', 'victim@example.com'), 'another address is still free');
});

test('password-reset limits survive a flood of other requests too', () => {
  const email = 'reset-victim@example.com';
  for (let i = 0; i < 3; i++) auth.assertResetAllowed(`198.51.100.${i}`, email);
  assert.throws(() => auth.assertResetAllowed('198.51.100.9', email), tooMany, 'the 4th request for one e-mail in an hour is refused');
  for (let i = 0; i < 12_000; i++) auth.assertResetAllowed(`10.1.${i >> 8}.${i & 255}`, `r${i}@example.com`);
  assert.throws(() => auth.assertResetAllowed('198.51.100.10', email), tooMany, 'still refused after the flood');
});

test('failures older than the window are forgotten; five inside it lock', (t) => {
  const t0 = Date.now(); let now = t0; t.mock.method(Date, 'now', () => now);
  const who = ['192.0.2.50', 'slow@example.com'];
  for (let i = 0; i < auth.MAX_FAILS - 1; i++) auth.recordFail(...who);   // 4 wrong
  now = t0 + 16 * 60 * 1000;                                               // 16 minutes later
  auth.recordFail(...who);                                                 // counts as the first again
  for (let i = 0; i < auth.MAX_FAILS - 2; i++) auth.recordFail(...who);    // 3 more: 4 in the new window
  assert.doesNotThrow(() => auth.assertNotLocked(...who));
  auth.recordFail(...who);                                                 // the 5th inside the window
  assert.throws(() => auth.assertNotLocked(...who), tooMany);
  now += 15 * 60 * 1000 + 1;
  assert.doesNotThrow(() => auth.assertNotLocked(...who), 'the lock ends after 15 minutes');
});

/* ---- over HTTP: the address's budget is spent before the hash ---- */
let base, server;
test.before(async () => {
  const app = createApp({ dbPath: ':memory:', mailer: { send: async () => {} }, trustProxy: true }); server = app.server;
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => new Promise((r) => server.close(r)));
const post = async (path, body, ip) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(body) });
  const text = await res.text(); let json; try { json = text ? JSON.parse(text) : undefined; } catch { json = undefined; }
  return { status: res.status, body: json };
};
const PW = 'correct horse battery';
async function owner(ip) {
  const email = `owner${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`;
  const r = await post('/api/auth/register', { org_name: 'T', name: 'Owner', email, password: PW, station: { name: 'S', currency: 'YER', timezone: 'Asia/Aden' } }, ip);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return email;
}
test('one address trying many different e-mails: refused after its budget, before any password check; other addresses unaffected', async () => {
  const email = await owner('198.51.100.1');
  const spam = '198.51.100.7', other = '198.51.100.8', codes = [];
  for (let i = 0; i < auth.IP_MAX_FAILS + 5; i++) codes.push((await post('/api/auth/login', { email: `nobody${i}@example.com`, password: 'wrong password!!' }, spam)).status);
  assert.deepEqual(codes.slice(0, auth.IP_MAX_FAILS), Array(auth.IP_MAX_FAILS).fill(401), 'the budget is spent on real answers');
  assert.deepEqual(codes.slice(auth.IP_MAX_FAILS), Array(5).fill(429), 'then the address is refused');
  /* the right password from the refused address is refused as well, and costs no hash */
  let n = 0; const real = auth.verifyPassword; auth.verifyPassword = (...a) => { n++; return real(...a); };
  try {
    const refused = await post('/api/auth/login', { email, password: PW }, spam);
    assert.equal(refused.status, 429); assert.equal(refused.body.error.code, 'TOO_MANY_ATTEMPTS'); assert.equal(n, 0, 'a refused address never reaches the hash');
    const fine = await post('/api/auth/login', { email, password: PW }, other);
    assert.equal(fine.status, 200, 'another address signs in normally'); assert.equal(n, 1);
  } finally { auth.verifyPassword = real; }
});

test('the hash is not computed once the budget is spent (counted, not timed)', async () => {
  const spam = '198.51.100.40'; let n = 0; const real = auth.verifyPassword; auth.verifyPassword = (...a) => { n++; return real(...a); };
  try {
    for (let i = 0; i < auth.IP_MAX_FAILS + 20; i++) await post('/api/auth/login', { email: `ghost${i}@example.com`, password: 'wrong password!!' }, spam);
    assert.equal(n, auth.IP_MAX_FAILS, 'only the budgeted attempts cost a hash; the other 20 cost none');
  } finally { auth.verifyPassword = real; }
});

test('a successful sign-in does not give the address its budget back', async () => {
  const email = await owner('198.51.100.2'), ip = '198.51.100.20';
  for (let i = 0; i < auth.IP_MAX_FAILS - 1; i++) assert.equal((await post('/api/auth/login', { email: `x${i}@example.com`, password: 'wrong password!!' }, ip)).status, 401);
  assert.equal((await post('/api/auth/login', { email, password: PW }, ip)).status, 200, 'a real account signs in');
  assert.equal((await post('/api/auth/login', { email: 'last@example.com', password: 'wrong password!!' }, ip)).status, 401, 'the last wrong attempt of the budget');
  assert.equal((await post('/api/auth/login', { email, password: PW }, ip)).status, 429, 'the success in between did not refill it');
});

test('five wrong passwords for one e-mail lock that pair even for the right password (unchanged behaviour)', async () => {
  const email = await owner('198.51.100.3'), ip = '198.51.100.30';
  for (let i = 0; i < auth.MAX_FAILS; i++) assert.equal((await post('/api/auth/login', { email, password: 'wrong password!!' }, ip)).status, 401);
  assert.equal((await post('/api/auth/login', { email, password: PW }, ip)).status, 429);
  assert.equal((await post('/api/auth/login', { email, password: PW }, '198.51.100.31')).status, 200, 'from another address the account is reachable');
});
