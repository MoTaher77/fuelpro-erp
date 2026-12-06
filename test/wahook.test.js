'use strict';
/* 0.58.0 (ADR-54): Meta's webhook (verify token, signature with the app secret, delivery states, the 24-hour window) and PDF files
   sent from the station's WhatsApp number (media upload + the fp_statement template, or a plain document inside the window).
   Meta is replaced by a fake fetch: nothing leaves the machine. */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const PD = require('../src/pdfdoc');

const calls = []; let msgReply = null;
const fakeFetch = async (url, opt) => {
  const media = /\/media$/.test(url);
  const body = media ? Object.fromEntries([...opt.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : { size: v.size, type: v.type, name: v.name }])) : JSON.parse(opt.body);
  calls.push({ url, media, body });
  const r = media ? { status: 200, body: { id: 'media-' + calls.length } } : (msgReply ? msgReply(body) : null) || { status: 200, body: { messages: [{ id: 'wamid.' + calls.length }] } };
  return { ok: r.status < 300, status: r.status, statusText: 'x', json: async () => r.body };
};

let base, server, db, n = 0;
test.before(async () => {
  process.env.APP_SECRET = 'test-secret-for-sealing';
  const app = createApp({ dbPath: ':memory:', mailer: { send: async () => {} }, waSender: false, waFetch: fakeFetch }); server = app.server; db = app.db;
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { delete process.env.APP_SECRET; return new Promise(r => server.close(r)); });
function client() {
  let cookie = '';
  const call = async (method, p, body, headers = {}) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await res.text(); let j; try { j = t ? JSON.parse(t) : undefined; } catch { j = t; }
    return { status: res.status, body: j };
  };
  return { get: (p) => call('GET', p), post: (p, b, hd) => call('POST', p, b ?? {}, hd), put: (p, b) => call('PUT', p, b) };
}
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.body)); return r.body; };
const SECRET = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
async function org(phoneId) {
  const c = client();
  const r = ok(await c.post('/api/auth/register', { org_name: 'DEMO H', name: 'Owner', email: `h${Date.now()}-${++n}@ex.com`, password: 'correct horse battery', station: { name: 'A', currency: 'YER', timezone: 'Asia/Aden' } }), 201);
  const p = `/api/stations/${r.station_id}`;
  ok(await c.put('/api/wa/settings', { enabled: true, phone_id: phoneId, token: 'EAAG-token', app_secret: SECRET, owner_phone: '777000111' }));
  const cust = ok(await c.post(`${p}/customers`, { name: 'Client H', phone: '771234567' }), 201).id;
  return { c, p, sid: r.station_id, cust };
}
const sign = (raw, secret = SECRET) => 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
const hook = (pid, value) => JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: pid }, ...value } }] }] });
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2000, 32)]).toString('base64');
const pdfBody = (s, extra = {}) => ({ party_type: 'customer', party_id: s.cust, file_name: 'كشف حساب - Client H', caption: 'كشف حسابكم من 01/01/2026 إلى 05/12/2026', data: PDF, ...extra });

test('settings: a verify token is made once; the app secret is sealed, never returned, never in the audit', async () => {
  const s = await org('111000111');
  const w = ok(await s.c.get('/api/wa/settings'));
  assert.match(w.hook.verify_token, /^fp_[0-9a-f]{32}$/); assert.equal(w.hook.secret_set, true); assert.equal(w.hook.last_at, null);
  assert.equal(ok(await s.c.get('/api/wa/settings')).hook.verify_token, w.hook.verify_token, 'the same token every time');
  assert.equal(JSON.stringify(w).includes(SECRET), false);
  const r = db.prepare("SELECT app_secret FROM wa_settings WHERE phone_id='111000111'").get();
  assert.ok(r.app_secret.startsWith('g:') && !r.app_secret.includes(SECRET), 'sealed with APP_SECRET');
  assert.ok(!db.prepare("SELECT group_concat(detail) d FROM audit WHERE action='wa.settings'").get().d.includes(SECRET));
  assert.equal((await s.c.put('/api/wa/settings', { app_secret: 'not a secret!' })).status, 400);
});

test('GET webhook: Meta\'s check gets the challenge back as plain text only with our verify token', async () => {
  const s = await org('222000222'), tok = ok(await s.c.get('/api/wa/settings')).hook.verify_token;
  const res = await fetch(`${base}/api/wa/webhook?hub.mode=subscribe&hub.verify_token=${tok}&hub.challenge=1158201444`);
  assert.equal(res.status, 200); assert.equal(await res.text(), '1158201444'); assert.match(res.headers.get('content-type'), /text\/plain/);
  assert.equal((await fetch(`${base}/api/wa/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1`)).status, 403);
  assert.equal((await fetch(`${base}/api/wa/webhook?hub.mode=other&hub.verify_token=${tok}&hub.challenge=1`)).status, 403);
  assert.equal((await fetch(`${base}/api/wa/webhook?hub.mode=subscribe&hub.verify_token=${tok}&hub.challenge=%3Cscript%3E`)).status, 403, 'the challenge is echoed only when it is a plain token');
});

test('POST webhook: only Meta-signed calls for our number are taken; delivery states move forward only and keep Meta\'s reason', async () => {
  const s = await org('333000333'), other = await org('444000444');
  ok(await s.c.put('/api/wa/settings', { kinds: { sale: false } }));
  /* one message of each organisation, as the sender would have left them */
  const mk = (sid, org_id, wa) => db.prepare("INSERT INTO wa_outbox(org_id,station_id,kind,to_number,template,lang,params,status,wa_id) VALUES(?,?,'balance','967771234567','fp_balance','ar','[]','sent',?)").run(org_id, sid, wa).lastInsertRowid;
  const orgOf = (sid) => db.prepare('SELECT org_id FROM stations WHERE id=?').get(sid).org_id;
  const a = mk(s.sid, orgOf(s.sid), 'wamid.A'), b = mk(other.sid, orgOf(other.sid), 'wamid.B');
  const anon = client(), send = (raw, sig) => anon.post('/api/wa/webhook', raw, sig ? { 'X-Hub-Signature-256': sig } : {});
  const st = (id, status, extra = {}) => hook('333000333', { statuses: [{ id, status, timestamp: '1796515800', recipient_id: '967771234567', ...extra }] });

  assert.equal((await send(st('wamid.A', 'delivered'))).status, 401, 'no signature');
  assert.equal((await send(st('wamid.A', 'delivered'), sign(st('wamid.A', 'delivered'), 'f'.repeat(32)))).status, 401, 'signed with another secret');
  let raw = st('wamid.A', 'delivered'); ok(await send(raw, sign(raw)));
  let o = db.prepare('SELECT dlv, dlv_at, dlv_error FROM wa_outbox WHERE id=?').get(a);
  assert.deepEqual([o.dlv, o.dlv_at], ['delivered', '2026-12-06 00:10:00']);
  raw = st('wamid.A', 'sent'); ok(await send(raw, sign(raw)));
  assert.equal(db.prepare('SELECT dlv FROM wa_outbox WHERE id=?').get(a).dlv, 'delivered', 'a late «sent» does not move it back');
  raw = st('wamid.A', 'read'); ok(await send(raw, sign(raw)));
  assert.equal(db.prepare('SELECT dlv FROM wa_outbox WHERE id=?').get(a).dlv, 'read');

  /* failed, with Meta's reason; and a status for another organisation's message is not applied through our number */
  const f = mk(s.sid, orgOf(s.sid), 'wamid.F');
  raw = st('wamid.F', 'failed', { errors: [{ code: 131049, title: 'This message was not delivered to maintain healthy ecosystem engagement.', error_data: { details: 'Meta chose not to deliver.' } }] });
  ok(await send(raw, sign(raw)));
  o = db.prepare('SELECT dlv, dlv_error FROM wa_outbox WHERE id=?').get(f);
  assert.equal(o.dlv, 'failed'); assert.match(o.dlv_error, /^131049 This message was not delivered.*— Meta chose not to deliver\.$/);
  raw = st('wamid.B', 'read'); ok(await send(raw, sign(raw)));
  assert.equal(db.prepare('SELECT dlv FROM wa_outbox WHERE id=?').get(b).dlv, null, 'the other organisation\'s message is untouched');
  raw = hook('444000444', { statuses: [{ id: 'wamid.B', status: 'read', timestamp: '1796515800' }] });
  ok(await send(raw, sign(raw)));
  assert.equal(db.prepare('SELECT dlv FROM wa_outbox WHERE id=?').get(b).dlv, 'read', 'its own number and its own secret (the same here) apply it');

  /* the screen sees it, and the settings say when Meta last called */
  const row = ok(await s.c.get(`${s.p}/wa/outbox`)).find(r => r.id === Number(f));
  assert.equal(row.dlv, 'failed'); assert.match(row.dlv_error, /^131049/);
  assert.ok(ok(await s.c.get('/api/wa/settings')).hook.last_at);

  /* a number writing to the station: only the time is kept */
  raw = hook('333000333', { contacts: [{ wa_id: '967771234567' }], messages: [{ from: '967771234567', id: 'wamid.in', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'private words' } }] });
  assert.equal(ok(await send(raw, sign(raw))).inbound, 1);
  const inb = db.prepare('SELECT * FROM wa_inbound WHERE phone=?').all('967771234567');
  assert.equal(inb.length, 1); assert.ok(!JSON.stringify(inb).includes('private'));
  assert.equal((await send('{bad json', sign('{bad json'))).status, 400);
});

test('PDF from the station number: media upload then the fp_statement template with the file in its header; the webhook then marks it', async () => {
  const s = await org('555000555'); calls.length = 0;
  const st = ok(await s.c.get(`${s.p}/wa/status?party_type=customer&party_id=${s.cust}`));
  assert.equal(st.ready, true); assert.equal(st.linked, true);
  const r = ok(await s.c.post(`${s.p}/wa/document`, pdfBody(s)), 201);
  assert.equal(r.how, 'template');
  assert.equal(calls[0].media, true); assert.match(calls[0].url, /\/555000555\/media$/);
  assert.equal(calls[0].body.messaging_product, 'whatsapp'); assert.equal(calls[0].body.file.type, 'application/pdf'); assert.equal(calls[0].body.file.name, 'كشف حساب - Client H.pdf');
  const t = calls[1].body;
  assert.equal(t.to, '967771234567'); assert.equal(t.type, 'template'); assert.equal(t.template.name, 'fp_statement'); assert.equal(t.template.language.code, 'ar');
  assert.deepEqual(t.template.components[0], { type: 'header', parameters: [{ type: 'document', document: { id: 'media-1', filename: 'كشف حساب - Client H.pdf' } }] });
  assert.deepEqual(t.template.components[1].parameters.map(p => p.text), ['Client H', 'كشف حسابكم من 01/01/2026 إلى 05/12/2026']);
  const a = db.prepare("SELECT * FROM msg_attempts WHERE kind='pdf' AND channel='wa' ORDER BY id DESC").get();
  assert.equal(a.ok, 1); assert.equal(a.wa_id, r.wa_id); assert.equal(a.to_number, '967771234567');
  assert.equal(JSON.parse(db.prepare("SELECT detail FROM audit WHERE action='wa.pdf' ORDER BY id DESC").get().detail).how, 'template');
  /* Meta says afterwards it did not arrive: the outbox screen shows the file with the reason */
  const raw = hook('555000555', { statuses: [{ id: r.wa_id, status: 'failed', timestamp: '1796515800', errors: [{ code: 131042, title: 'Business eligibility payment issue' }] }] });
  ok(await client().post('/api/wa/webhook', raw, { 'X-Hub-Signature-256': sign(raw) }));
  const row = ok(await s.c.get(`${s.p}/wa/outbox`)).find(x => x.src === 'pdf');
  assert.deepEqual([row.kind, row.status, row.dlv, row.file_name], ['pdf', 'sent', 'failed', 'كشف حساب - Client H.pdf']);
  assert.match(row.dlv_error, /^131042 Business eligibility payment issue/);
  assert.equal((await s.c.post(`${s.p}/wa/outbox/${row.id}/retry`)).status, 404, 'a file is not an outbox row: no retry by id');
});

test('PDF: inside the 24-hour window it goes as a plain document (free); without the template and outside the window it says so', async () => {
  const s = await org('666000666');
  /* the customer wrote to the station a moment ago (seen by the webhook) */
  db.prepare("INSERT INTO wa_inbound(org_id,phone,last_at) SELECT org_id, '967771234567', datetime('now','-1 hour') FROM stations WHERE id=?").run(s.sid);
  calls.length = 0;
  let r = ok(await s.c.post(`${s.p}/wa/document`, pdfBody(s)), 201);
  assert.equal(r.how, 'document'); assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body.document, { id: 'media-1', filename: 'كشف حساب - Client H.pdf', caption: 'كشف حسابكم من 01/01/2026 إلى 05/12/2026' });

  /* no fp_statement template at Meta: inside the window the plain document still goes … */
  try {
    db.prepare("UPDATE wa_inbound SET last_at=datetime('now','-30 hours') WHERE org_id=(SELECT org_id FROM stations WHERE id=?)").run(s.sid);
    calls.length = 0;
    msgReply = (b) => (b.type === 'template' ? { status: 400, body: { error: { code: 132001, message: 'Template name does not exist' } } }
      : { status: 400, body: { error: { code: 131047, message: 'Re-engagement message' } } });
    const e = await s.c.post(`${s.p}/wa/document`, pdfBody(s));
    assert.deepEqual([e.status, e.body.error.code], [409, 'WA_NO_TEMPLATE'], '… outside it, the owner is told to make the template');
    assert.deepEqual(calls.map(c => c.media ? 'media' : c.body.type), ['media', 'template', 'document']);
    /* Meta refusing for another reason is reported as it is */
    msgReply = () => ({ status: 400, body: { error: { code: 131026, message: 'Message undeliverable' } } });
    const f = await s.c.post(`${s.p}/wa/document`, pdfBody(s));
    assert.deepEqual([f.status, f.body.error.code], [502, 'WA_FAILED']); assert.match(f.body.error.message, /131026/);
    assert.equal(db.prepare("SELECT count(*) n FROM msg_attempts WHERE kind='pdf' AND channel='wa' AND ok=0").get().n >= 2, true, 'each failed try is recorded');
  } finally { msgReply = null; }
});

test('PDF: checks before any upload — permission, settings, the party\'s number, the owner\'s number, another station\'s customer', async () => {
  const s = await org('777000777'), other = await org('888000888'); calls.length = 0;
  const noPhone = ok(await s.c.post(`${s.p}/customers`, { name: 'No Phone' }), 201).id;
  assert.equal((await s.c.post(`${s.p}/wa/document`, pdfBody(s, { party_id: noPhone }))).body.error.code, 'NO_PHONE');
  assert.equal(ok(await s.c.get(`${s.p}/wa/status?party_type=customer&party_id=${noPhone}`)).linked, false);
  assert.equal((await s.c.post(`${s.p}/wa/document`, pdfBody(s, { party_id: other.cust }))).status, 404);
  assert.equal((await s.c.post(`${s.p}/wa/document`, pdfBody(s, { data: Buffer.from('not a pdf').toString('base64') }))).body.error.code, 'NOT_PDF');
  ok(await s.c.post(`${s.p}/wa/document`, pdfBody(s, { party_type: 'owner', party_id: undefined })), 201);
  assert.equal(calls.filter(c => !c.media).at(-1).body.to, '967777000111', 'the owner\'s number from the settings');
  ok(await s.c.put('/api/wa/settings', { owner_phone: '' }));
  assert.equal((await s.c.post(`${s.p}/wa/document`, pdfBody(s, { party_type: 'owner', party_id: undefined }))).body.error.code, 'WA_NO_OWNER');
  ok(await s.c.put('/api/wa/settings', { enabled: false }));
  assert.equal((await s.c.post(`${s.p}/wa/document`, pdfBody(s))).body.error.code, 'WA_OFF');
  assert.equal(ok(await s.c.get(`${s.p}/wa/status?party_type=owner`)).ready, false);
  const email = `c${Date.now()}-${++n}@ex.com`;
  ok(await s.c.post('/api/users', { name: 'c', email, password: 'staff password 12', role: 'cashier', station_ids: [s.sid] }), 201);
  const cash = client(); ok(await cash.post('/api/auth/login', { email, password: 'staff password 12' }));
  assert.equal((await cash.post(`${s.p}/wa/document`, pdfBody(s))).status, 403, 'statements cost money per message: report.read');
  assert.equal(calls.filter(c => c.media).length, 1, 'only the one good send reached Meta');
});

test('PDF drawn by the server (when the engine is here): a few KB of description become a file sent from the station number', async (t) => {
  if (!PD.available()) return t.skip('@napi-rs/canvas is not installed here');
  const s = await org('999000999'); calls.length = 0;
  const cols = [{ k: 'التاريخ', w: 15, center: true }, { k: 'البيان', w: 45 }, { k: 'الرصيد', w: 20, num: true }];
  const doc = { title: 'كشف حساب', periodText: 'من 01/01/2026', labels: { party: 'العميل' }, party: { name: 'Client H' }, cols, rows: [['01/12/2026', 'فاتورة', '1,000']] };
  const r = ok(await s.c.post(`${s.p}/wa/render`, { party_type: 'customer', party_id: s.cust, file_name: 'كشف.pdf', caption: 'كشف حسابكم', doc }), 201);
  assert.equal(r.how, 'template'); assert.ok(r.render_ms >= 0);
  assert.ok(calls[0].media && calls[0].body.file.size > 1000, 'a real PDF went to Meta');
});
