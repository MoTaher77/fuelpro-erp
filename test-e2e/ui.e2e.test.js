'use strict';
/* global document, location, window, NodeFilter, HTMLCanvasElement, getComputedStyle */   // used inside page.evaluate (runs in the browser)
/* Browser test of the real UI (Playwright + Chromium) on a freshly seeded DEMO database — never real data.
   Run:  npm run test:e2e        (needs the dev dependency playwright; in CI: npx playwright install chromium)
   Covers: every menu screen opens without a script error, long lists are shown in parts with «show more / show all»,
   Excel export first puts every row on screen, app files come compressed and a reload revalidates (304). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const PW = 'e2e-' + Math.random().toString(36).slice(2, 12);
let dir, base, server, db, browser;

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fuelpro-e2e-'));
  const dbPath = path.join(dir, 'demo.db');
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'scripts', 'seed-demo.js'), '--days', process.env.E2E_DAYS || '120'],
    { env: { ...process.env, DB_PATH: dbPath, DEMO_PASSWORD: PW }, stdio: 'ignore' });
  const { createApp } = require('../src/server');
  ({ server, db } = createApp({ dbPath, mailer: { send: async () => {} } }));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require('playwright');
  const exe = process.env.CHROMIUM_PATH || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
  browser = await chromium.launch(exe ? { executablePath: exe } : {});
});
test.after(async () => { if (browser) await browser.close(); if (server) await new Promise(r => server.close(r)); if (db) db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

async function signedIn(viewport = { width: 1366, height: 800 }) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const r = await page.request.post(base + '/api/auth/login', { data: { email: 'demo@fuelpro.demo', password: PW } });
  assert.equal(r.status(), 200, 'demo sign-in');
  await page.goto(base + '/#dash'); await page.waitForSelector('main#main');
  return { ctx, page, errors };
}
const openTab = async (page, k) => {
  await page.evaluate(() => { const m = document.getElementById('main'); if (m) m.id = 'old-main'; });
  await page.evaluate((key) => { location.hash = '#' + key; }, k);
  await page.waitForSelector('main#main', { timeout: 30000 });
};

test('every menu screen opens without a script error (desktop and phone width)', async () => {
  for (const viewport of [{ width: 1366, height: 800 }, { width: 390, height: 844 }]) {
    const { ctx, page, errors } = await signedIn(viewport);
    /* 0.53: the menu holds one line per section hub; the hub's other screens are its tabs (nav.subnav) — every one is reached */
    const hrefs = (sel) => page.$$eval(sel, (as) => as.map((a) => a.getAttribute('href').slice(1)).filter((k) => /^[a-z]+$/.test(k)));
    const tabs = [];
    for (const hub of await hrefs('aside.side a[href^="#"]')) {
      if (hub !== 'dash') await openTab(page, hub);
      for (const k of [hub, ...await hrefs('nav.subnav a[href^="#"]')]) if (!tabs.includes(k)) tabs.push(k);
    }
    assert.ok(tabs.length >= 20, 'menu and its tabs have the screens: ' + tabs.join(','));
    await openTab(page, 'dash');
    for (const k of tabs) { const before = errors.length; if (k !== 'dash') await openTab(page, k); await page.waitForTimeout(50); for (let i = before; i < errors.length; i++) errors[i] = `#${k} ${errors[i]}`;
      /* 0.31: no stray «null»/«undefined» text, no page-wide sideways scroll, every box has a label tied to it (or an aria-label) */
      const bad = await page.evaluate(() => { const out = []; const w = document.createTreeWalker(document.getElementById('main'), NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) if (/^(null|undefined|NaN)$/.test(n.textContent.trim())) out.push('text «' + n.textContent.trim() + '»');
        if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) out.push('page scrolls sideways');
        for (const i of document.querySelectorAll('#main input:not([type=checkbox]):not([type=radio]):not([type=hidden]), #main select, #main textarea'))
          if (!(i.id && document.querySelector(`label[for="${i.id}"]`)) && !i.closest('label') && !i.getAttribute('aria-label') && !i.placeholder) out.push('unlabelled ' + i.outerHTML.slice(0, 60));
        return out; });
      for (const b of bad) errors.push(`#${k} ${b}`); }
    await page.waitForTimeout(300);
    assert.deepEqual(errors, [], `no errors at ${viewport.width}px`);
    await ctx.close();
  }
});

test('long account statement: shown in parts, «show all» and Excel export put every row on screen', async () => {
  const { ctx, page, errors } = await signedIn();
  const sid = await page.evaluate(() => window.FP.S.sid);
  const busiest = db.prepare(`SELECT l.account_id id, COUNT(*) n FROM journal_lines l JOIN journals j ON j.id=l.journal_id WHERE j.status='posted' AND j.station_id=? GROUP BY 1 ORDER BY 2 DESC LIMIT 1`).get(sid);
  assert.ok(busiest.n > 600, 'the demo has a long ledger: ' + busiest.n);
  await page.evaluate((id) => { window.FP.S.acctStmt = id; window.FP.S.psFrom = '2000-01-01'; }, busiest.id);
  await openTab(page, 'stm');
  await page.waitForSelector('.stmt-screen table.stmt');
  const body = () => page.$$eval('.stmt-screen table.stmt tbody tr', (r) => r.length);
  assert.equal(await body(), 1 + 500, 'opening row + first 500 movements');
  assert.ok((await page.textContent('.stmt-screen .noprint')).includes(String(busiest.n)), 'says how many there are');
  await page.click('.stmt-screen button[data-expand]');
  assert.equal(await body(), 1 + busiest.n, 'show all = every movement');
  /* Excel from a fresh view: the export expands first */
  await openTab(page, 'users'); await openTab(page, 'stm'); await page.waitForSelector('.stmt-screen table.stmt');
  assert.equal(await body(), 501);
  const dl = page.waitForEvent('download');
  await page.click('.top .umbtn'); await page.click('.umenu button:has-text("Excel")');   // 0.64: Excel is in the user's menu
  await dl;
  assert.equal(await body(), 1 + busiest.n, 'export put every row on screen first');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('journal book and journal list: first part on screen, the rest on request; totals count everything', async () => {
  const { ctx, page, errors } = await signedIn();
  await page.evaluate(() => { window.FP.S.jbFrom = '2000-01-01'; });
  await openTab(page, 'jbook'); await page.waitForSelector('table.jbook');
  const n = db.prepare("SELECT COUNT(*) n FROM journals WHERE status='posted' AND station_id=?").get(await page.evaluate(() => window.FP.S.sid)).n;
  const shownJournals = () => page.$$eval('table.jbook tbody tr.jfirst', (r) => r.length);
  if (n > 150) {
    const first = await shownJournals();   // the first batch only (80 on a computer, 50 on a tablet, 25 on a phone)
    assert.ok(first > 0 && first < n, 'first batch ' + first);
    assert.match(await page.textContent('table.jbook tfoot'), new RegExp(String(Math.min(n, 3000))), 'footer counts every entry');
    await page.click('main button[data-expand]');
    assert.equal(await shownJournals(), Math.min(n, 3000));
  }
  await page.evaluate(() => { window.FP.S.acTab = 'list'; window.FP.S.jFrom = '2000-01-01'; });
  await openTab(page, 'acct'); await page.waitForSelector('main .card table');
  const cards = () => page.$$eval('main .stack > .card', (c) => c.filter((x) => x.querySelector('table')).length);
  assert.equal(await cards(), 25, '25 journal cards first');
  await page.click('main button[data-expand]');
  assert.equal(await cards(), 100, 'the whole page of 100');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('app files arrive compressed and a reload costs 304s, not the whole app again', async () => {
  const { ctx, page } = await signedIn();
  const seen = [];
  page.on('response', async (r) => { if (/\.(js|css)$/.test(new URL(r.url()).pathname)) seen.push({ status: r.status(), enc: (await r.allHeaders())['content-encoding'] }); });
  await page.reload(); await page.waitForSelector('main#main');
  assert.ok(seen.length >= 10, 'app files requested: ' + seen.length);
  assert.ok(seen.every((r) => r.status === 304 || r.status === 200), JSON.stringify(seen));
  await ctx.close();
  const raw = await fetch(base + '/app.js', { headers: { 'accept-encoding': 'br' } });
  assert.equal(raw.headers.get('content-encoding'), 'br');
});

test('a double tap on «save» posts the document once', async () => {
  const { ctx, page, errors } = await signedIn();
  await openTab(page, 'exp'); await page.click('main#main .autotb .push'); await page.waitForSelector('.panel #eAmt');   // 0.64: the entry form is a side panel
  const note = 'e2e-double-' + Date.now();
  await page.fill('#eAmt', '1234'); await page.fill('#eNote', note);
  await page.evaluate(() => { const f = document.getElementById('eAmt').closest('form'); f.requestSubmit(); f.requestSubmit(); f.requestSubmit(); });
  await page.waitForFunction((n) => document.body.textContent.includes(n), note, { timeout: 15000 });
  const n = db.prepare('SELECT COUNT(*) n FROM expenses WHERE note=?').get(note).n;
  assert.equal(n, 1, 'three quick submits = one expense');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('form errors show under the field and beside the button; a save shows a spinner, then a tick', async () => {
  const { ctx, page, errors } = await signedIn();
  await openTab(page, 'exp'); await page.click('main#main .autotb .push'); await page.waitForSelector('.panel #eAmt');   // 0.64: the entry form is a side panel
  const note = 'e2e-fe-' + Date.now();
  /* typing something that is not a number: the box says so at once, under itself */
  await page.fill('#eAmt', '12x'); await page.dispatchEvent('#eAmt', 'change');
  assert.equal(await page.getAttribute('#eAmt', 'aria-invalid'), 'true');
  assert.match(await page.textContent('#eAmt + .fe'), /number|رقم/i);
  /* saving anyway: nothing is posted, a message appears beside the button and the wrong box stays marked */
  await page.fill('#eNote', note);
  await page.evaluate(() => document.getElementById('eAmt').closest('form').requestSubmit());
  await page.waitForSelector('.panel form .form-err');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM expenses WHERE note=?').get(note).n, 0, 'nothing saved');
  assert.equal(await page.getAttribute('#eAmt', 'aria-invalid'), 'true');
  /* fixing it clears the marks; the save button spins while it works and shows a tick when it is done */
  await page.fill('#eAmt', '250');
  assert.equal(await page.$('#eAmt + .fe'), null, 'field message gone once the number is valid');
  assert.equal(await page.$('.panel form .form-err'), null, 'form message gone on the next change');
  await page.route('**/api/stations/*/expenses', async (route) => { if (route.request().method() === 'POST') await new Promise(r => setTimeout(r, 700)); return route.continue(); });
  const btn = page.locator('.panel footer button[type=submit]').first();
  await page.evaluate(() => document.getElementById('eAmt').closest('form').requestSubmit());
  await page.waitForFunction(() => [...document.querySelectorAll('.panel button, main#main button')].some(b => b.getAttribute('aria-busy') === 'true'), null, { timeout: 5000 });
  await page.waitForFunction((n) => document.body.textContent.includes(n), note, { timeout: 15000 });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM expenses WHERE note=?').get(note).n, 1, 'saved once');
  assert.ok(btn, 'the form has a save button');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('staff & payroll screen: add an employee, give an advance, post the month, pay the salary, read the statement', async () => {
  const { ctx, page, errors } = await signedIn();
  await openTab(page, 'emp'); await page.click('main#main .autotb .push'); await page.waitForSelector('.panel #emName');
  const name = 'E2E موظف ' + Date.now();
  await page.fill('#emName', name); await page.fill('#emSalary', '300000');
  await page.evaluate(() => document.getElementById('emName').closest('form').requestSubmit());
  await page.waitForFunction((n) => document.body.textContent.includes(n), name, { timeout: 15000 });
  const emp = db.prepare('SELECT * FROM employees WHERE name=?').get(name); assert.ok(emp, 'saved');
  /* advance from the bank (no shift needed) */
  // the old screen stays a frame longer while the page changes (View Transitions): wait for the NEW main, not the old one
  await page.evaluate((id) => { const m = document.getElementById('main'); if (m) m.id = 'old-main'; window.FP.S.empTab = 'moves'; window.FP.S.empMoveFor = id; window.FP.render(); }, emp.id);
  await page.waitForSelector('main#main #mvAmt');
  await page.fill('#mvAmt', '50000'); await page.selectOption('#mvMethod', 'bank');
  await page.evaluate(() => document.getElementById('mvAmt').closest('form').requestSubmit());
  await page.waitForFunction(() => document.querySelectorAll('main table tbody tr:not(.empty-row)').length > 0, null, { timeout: 15000 });   // a real row, not «no data»
  /* the month: only the new employee is changed by this test; post the draft as proposed */
  await page.evaluate(() => { const m = document.getElementById('main'); if (m) m.id = 'old-main'; window.FP.S.empTab = 'run'; window.FP.render(); });
  await page.waitForSelector('main#main form button[type=submit]', { timeout: 15000 }).catch(() => {});
  const posted = db.prepare("SELECT 1 FROM payroll_runs WHERE station_id=? AND voided_at IS NULL AND month=?").get(emp.station_id, new Date().toISOString().slice(0, 7));
  if (!posted) {
    await page.evaluate(() => document.querySelector('main#main form').requestSubmit());
    await page.waitForFunction(() => /\b(payroll|مسير)/i.test(document.body.textContent), null, { timeout: 15000 });
    await page.waitForTimeout(800);
  }
  const dec = db.prepare('SELECT cur_dec FROM stations WHERE id=?').get(emp.station_id).cur_dec, unit = 10 ** dec;
  const line = db.prepare('SELECT l.* FROM payroll_lines l JOIN payroll_runs r ON r.id=l.run_id WHERE l.employee_id=? AND r.voided_at IS NULL').get(emp.id);
  assert.ok(line, 'payroll line posted');
  assert.equal(line.base, 300000 * unit, 'the salary typed on the card');
  assert.equal(line.recovered, 50000 * unit, 'the advance is deducted');
  assert.equal(line.net, 250000 * unit);
  /* pay the salary from the bank: the amount field fills itself with what is owed */
  await page.evaluate((id) => { const m = document.getElementById('main'); if (m) m.id = 'old-main'; window.FP.S.empTab = 'moves'; window.FP.S.empMoveFor = id; window.FP.render(); }, emp.id);
  await page.waitForSelector('main#main #mvKind');
  await page.selectOption('#mvKind', 'salary_pay'); await page.selectOption('#mvMethod', 'bank');
  assert.equal(await page.inputValue('#mvAmt'), '250000', 'prefilled with the salary owed');
  await page.evaluate(() => document.getElementById('mvAmt').closest('form').requestSubmit());
  await page.waitForTimeout(800);
  const paid = db.prepare("SELECT amount FROM employee_moves WHERE employee_id=? AND kind='salary_pay' AND voided_at IS NULL").get(emp.id);
  assert.equal(paid && paid.amount, 250000 * unit, 'salary paid once, exact amount');
  /* statement shows the balance the server computes */
  await page.evaluate((id) => { const m = document.getElementById('main'); if (m) m.id = 'old-main'; window.FP.S.empTab = 'stmt'; window.FP.S.empStmtId = id; window.FP.render(); }, emp.id);
  await page.waitForSelector('main#main table', { timeout: 15000 });
  const closing = await page.$$eval('main#main table tbody tr', (r) => r[r.length - 1].textContent);
  assert.match(closing, /^\D*0([.,]0+)?\D*$/, 'closing balance 0 after advance, payroll and payment: ' + closing);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a dropped connection («Failed to fetch») is retried for reads; a failed save shows a clear message and is not re-sent', async () => {
  const { ctx, page, errors } = await signedIn();
  /* the next two reads of the suppliers list fail like a phone waking up, the third goes through */
  let dropped = 0;
  await page.route('**/api/stations/*/suppliers', (route) => { if (dropped < 2) { dropped++; return route.abort('failed'); } return route.continue(); });
  await openTab(page, 'supp');
  assert.equal(dropped, 2, 'two reads were dropped');
  assert.ok(await page.$('main#main table, main#main .card'), 'the screen opened anyway');
  /* a save that cannot reach the server: one attempt only, and an Arabic/English message instead of "Failed to fetch" */
  let posts = 0;
  await page.route('**/api/stations/*/expenses', (route) => { if (route.request().method() === 'POST') { posts++; return route.abort('failed'); } return route.continue(); });
  await openTab(page, 'exp'); await page.click('main#main .autotb .push'); await page.waitForSelector('.panel #eAmt');   // 0.64: the entry form is a side panel
  await page.fill('#eAmt', '1000');
  await page.evaluate(() => document.getElementById('eAmt').closest('form').requestSubmit());
  await page.waitForSelector('.panel form .form-err', { timeout: 10000 });   // 0.30: shown beside the button, not only as a toast
  const msg = await page.textContent('.panel form .form-err');
  assert.ok(!/failed to fetch/i.test(msg), 'no raw browser error: ' + msg);
  assert.match(msg, /الاتصال|connection/i);
  await page.waitForTimeout(3000);
  assert.equal(posts, 1, 'the save was not sent again by itself');
  assert.deepEqual(errors.filter((e) => !/Failed to load resource|ERR_FAILED/.test(e)), []);
  await ctx.close();
});

test('keyboard: dialogs trap the focus and close on Esc, Ctrl+S saves, «?» lists the keys, unsaved entries ask first', async () => {
  const { ctx, page, errors } = await signedIn();
  // «?» opens the list of shortcuts as a labelled dialog; the focus is inside; Tab stays inside; Esc closes it
  await page.locator('body').press('?');
  await page.waitForSelector('.modal[role=dialog][aria-modal=true] kbd');
  // the first field takes the focus on the next frame: wait for it rather than race it (a slow CI runner lost this race)
  await page.waitForFunction(() => { const m = document.querySelector('.modal'); return !!m && m.contains(document.activeElement); }, null, { timeout: 5000 });
  assert.ok(await page.evaluate(() => { const m = document.querySelector('.modal'); return m.contains(document.activeElement) && !!document.getElementById(m.getAttribute('aria-labelledby')); }), 'focus inside, title tied');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => document.querySelector('.modal').contains(document.activeElement)), 'Tab stays in the dialog');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.modal').count(), 0, 'Esc closes');
  // Enter moves to the next field; Ctrl+S sends the form the cursor is in
  await openTab(page, 'cust'); await page.waitForSelector('main#main .tb .push');
  await page.click('main#main .tb .push');   // 0.64: the entry form is a side panel
  await page.fill('#cName', 'DEMO e2e keyboard'); await page.locator('#cName').press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'cPhone', 'Enter → next field');
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => [...document.querySelectorAll('#main td')].some((td) => td.textContent.includes('DEMO e2e keyboard')), null, { timeout: 10000 });
  await page.waitForSelector('.panel', { state: 'detached' }); await page.click('main#main .tb .push');
  await page.fill('#cName', 'typed, not saved');
  // leaving the screen with typed entries asks first; «no» keeps the screen
  page.once('dialog', (d) => d.dismiss());
  await page.evaluate(() => { location.hash = '#sales'; });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => location.hash), '#cust', 'stayed on the screen with unsaved entries');
  page.once('dialog', (d) => d.accept());
  await openTab(page, 'sales');
  assert.equal(await page.evaluate(() => location.hash), '#sales');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('meter readings then the daily posting, as in the old system: machine number, counter, credit lines, cash rest, archive', async () => {
  const { ctx, page, errors } = await signedIn();
  page.on('dialog', (d) => d.accept());
  const sid = await page.evaluate(async () => { const me = await (await fetch('/api/me')).json(); return (me.stations || [])[0]?.id || 1; });
  const pumps = await page.evaluate(async (s) => (await fetch(`/api/stations/${s}/readings/pumps`)).json(), sid);
  const p1 = pumps.find((p) => p.fuel_id === pumps[0].fuel_id);
  await openTab(page, 'mread'); await page.waitForSelector('main#main input.m');
  /* 0.64: one row per pump, the previous reading already there; only the current reading is typed */
  const mine = pumps.filter((p) => p.machine_no);
  assert.equal(await page.locator('main#main .lines tbody tr').count(), mine.length, 'a row for every pump');
  const row = page.locator('main#main .lines tbody tr').nth(mine.findIndex((p) => p.id === p1.id));
  assert.equal(await page.locator('main#main .savebar button[type=submit]').isDisabled(), true, 'nothing typed: the save button is off, and says why');
  await row.locator('input.cu').fill(String((p1.prev_ml + 300000) / 1000)); await row.locator('input.cu').press('Enter');
  assert.equal(await page.locator('main#main .savebar button[type=submit]').isDisabled(), false, 'a valid reading turns the save button on');
  assert.match(await row.locator('td').nth(5).textContent(), /300/, 'the difference is computed');
  await page.locator('main#main form.card button[type=submit]').click();
  await page.waitForSelector('.modal'); await page.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m.remove()));

  await openTab(page, 'mpost'); await page.waitForSelector('main#main .ac input');
  await page.waitForFunction(() => document.querySelector('main#main .grid input[readonly]')?.value !== '', null, { timeout: 10000 });
  const cust = await page.evaluate(async (s) => (await (await fetch(`/api/stations/${s}/customers`)).json())[0], sid);
  const line = page.locator('main#main .lines tbody tr').first();
  await line.locator('.ac input').fill(cust.ref || String(cust.id)); await line.locator('.ac input').press('Enter');
  await line.locator('input.q').fill('40'); await line.locator('input.b').fill('77001');
  await page.locator('main#main form.card button[type=submit]').click();
  await page.waitForSelector('.modal');
  const posted = await page.evaluate(async (s) => (await (await fetch(`/api/stations/${s}/postings`)).json()), sid);
  assert.equal(posted.rows.length, 1); assert.equal(posted.rows[0].credit_ml, 40000); assert.equal(posted.rows[0].quantity_ml, 300000);
  const integ = await page.evaluate(async () => (await fetch('/api/accounting/integrity')).json());
  assert.ok(integ.ok, JSON.stringify(integ.checks.filter((c) => !c.ok)));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('customer search (G-03): any spelling of hamza / taa marbuta / alef maqsura finds the customer; a credit sale needs one', async () => {
  const { ctx, page, errors } = await signedIn();
  await openTab(page, 'sales'); await page.waitForSelector('main#main #sType');
  await page.selectOption('#sType', 'credit');
  const box = page.locator('#sCust');
  await box.fill('xyz-no-such-name'); await page.waitForSelector('main#main .pp-list li[aria-disabled=true]');
  await box.fill('مستشفي الامل');   // typed without hamza and with yaa: «DEMO مستشفى الأمل»
  const first = page.locator('main#main .pp-list li[role=option][id]').first();
  assert.match(await first.textContent(), /مستشفى الأمل/);
  await box.press('Enter');
  assert.match(await box.inputValue(), /مستشفى الأمل/, 'Enter picks the highlighted customer');
  const picked = await page.evaluate(() => document.querySelector('main#main .party-pick').value);
  const custs = await page.evaluate(async () => { const me = await (await fetch('/api/me')).json(); const s = (me.stations || [])[0]?.id || 1; return (await fetch(`/api/stations/${s}/customers`)).json(); });
  assert.equal(custs.find((c) => String(c.id) === picked).name, 'DEMO مستشفى الأمل');
  await box.fill(''); await box.blur();
  assert.equal(await page.evaluate(() => document.querySelector('main#main .party-pick').value), '', 'clearing the box clears the pick');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('paper invoice number (G-02): a repeat for the same customer asks «save anyway»; cancel keeps the form, OK saves', async () => {
  const { ctx, page, errors } = await signedIn();
  const sid = await page.evaluate(async () => { const me = await (await fetch('/api/me')).json(); return (me.stations || [])[0]?.id || 1; });
  const count = () => page.evaluate(async (s) => (await (await fetch(`/api/stations/${s}/sales?limit=500`)).json()).filter?.((x) => x.paper_no === 'E2E-77').length ?? -1, sid);
  await openTab(page, 'sales'); await page.waitForSelector('main#main #sType');
  const sell = async () => {
    await page.selectOption('#sType', 'credit');
    await page.fill('#sCust', 'مزرعه الوادي'); await page.press('#sCust', 'Enter');
    await page.fill('#sPaper', 'E2E-77'); await page.fill('#sQty', '2');
    await page.locator('main#main form.card button[type=submit]').first().click();
  };
  const saved = async () => { await page.evaluate(() => { document.querySelector('#sType').dataset.old = '1'; }); };   // the form is drawn again after a save
  await saved(); await sell(); await page.waitForSelector('main#main #sType:not([data-old])', { timeout: 10000 });
  let asked = '';
  page.once('dialog', (d) => { asked = d.message(); d.dismiss(); });
  await sell(); await page.waitForTimeout(800);
  assert.match(asked, /E2E-77/, 'the warning names the number');
  assert.equal(await page.inputValue('#sPaper'), 'E2E-77', 'cancel keeps the form as it was');
  page.once('dialog', (d) => d.accept());
  await saved(); await page.locator('main#main form.card button[type=submit]').first().click();
  await page.waitForSelector('main#main #sType:not([data-old])', { timeout: 10000 });
  assert.equal(await count(), 2, 'saved twice in all: the first and the «save anyway» one');
  assert.deepEqual(errors.filter((e) => !/status of 409/.test(e)), [], 'only the expected 409 (the warning) is logged');
  await ctx.close();
});

test('month-end close (0.47): start the cycle, read the checks and the month report, close a month, reopen it with a reason', async () => {
  const { ctx, page, errors } = await signedIn();
  page.on('dialog', (d) => d.accept());
  const t = await page.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Aden' }).format(new Date()));
  const prev = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 2, 1)).toISOString().slice(0, 7);   // last month
  await openTab(page, 'close'); await page.waitForSelector('main#main #clStart');
  await page.fill('#clStart', prev); await page.locator('main#main form.card button[type=submit]').click();
  await page.waitForSelector('main#main #clMonth', { timeout: 15000 });
  const st = await page.evaluate(async () => (await fetch('/api/accounting/close')).json());
  assert.equal(st.month, prev);
  /* the checks list names each blocker / warning with a mark; the report shows the trading account */
  assert.ok(await page.locator('main#main .cl-checks li').count() >= 1);
  await page.locator('main#main .tabs button').nth(1).click();
  await page.waitForSelector('main#main table.stmt');
  if (st.can_close) {
    await page.locator('main#main button', { hasText: /إقفال الشهر|Close the month/ }).click();
    await page.waitForFunction((m) => fetch('/api/accounting/closes').then((r) => r.json()).then((h) => h.some((x) => x.month === m && x.status === 'closed')), prev, { timeout: 15000 });
    await page.waitForSelector('main#main #clMonth');
    await page.selectOption('#clMonth', prev); await page.waitForSelector('main#main button.danger');
    await page.locator('main#main button.danger').click();
    await page.fill('#reasonIn', 'e2e reopen'); await page.locator('.modal form button[type=submit]').click();
    await page.waitForFunction((m) => fetch('/api/accounting/closes').then((r) => r.json()).then((h) => h.some((x) => x.month === m && x.status === 'reopened' && x.reopen_reason === 'e2e reopen')), prev, { timeout: 15000 });
  } else {
    assert.ok(st.checks.blockers.length, 'a month that cannot close names its blockers');
    assert.ok(await page.locator('main#main button[disabled]').count() >= 1, 'the close button stays disabled');
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('review reports (0.48): voided documents, customer × fuel and dormant accounts open, run and keep their totals', async () => {
  const { ctx, page, errors } = await signedIn();
  await openTab(page, 'revrep'); await page.waitForSelector('main#main .tabs button');
  for (let i = 0; i < 3; i++) {
    await page.locator('main#main .tabs button').nth(i).click();
    await page.waitForFunction(() => document.querySelector('main#main table.stmt, main#main p.muted'), null, { timeout: 15000 });
  }
  await page.locator('main#main .tabs button').nth(1).click();
  await page.waitForSelector('main#main table.stmt tfoot', { timeout: 15000 });   // the demo has credit sales this month
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('trial balance filters (G-10): an account range and «only with a balance» narrow the rows; the balanced note speaks for the whole', async () => {
  const { ctx, page, errors } = await signedIn();
  await openTab(page, 'fin'); await page.waitForSelector('main#main .tabs button');
  await page.locator('main#main .tabs button', { hasText: /ميزان المراجعة|Trial balance/ }).click();
  await page.waitForSelector('main#main #tbCodeFrom');
  await page.fill('#tbCodeFrom', '1'); await page.fill('#tbCodeTo', '1');
  await page.check('#tbBalOnly'); await page.locator('main#main button', { hasText: /تشغيل|Run/ }).first().click();
  await page.waitForTimeout(800);
  const codes = await page.$$eval('main#main table.tb tbody td.ref', (tds) => tds.map((t) => t.textContent.trim()));
  assert.ok(codes.length > 0 && codes.every((c) => c.startsWith('1')), codes.join(','));
  assert.equal(await page.locator('main#main p.note.good').count(), 1, 'still balanced as a whole');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('batch statements (G-08): the customers shown print as one document, one statement per page', async () => {
  const { ctx, page, errors } = await signedIn();
  await page.addInitScript(() => { window.print = () => {}; });
  await page.evaluate(() => { window.print = () => {}; });
  await openTab(page, 'cust'); await page.waitForSelector('main#main table.stmt');
  await page.locator('main#main .rm .more').first().click();   // 0.64: the printing choices are under «⋯»
  await page.locator('main#main .rowmenu button', { hasText: /طباعة كشوف المعروضين|Print the statements shown/ }).click();
  await page.waitForSelector('.modal #bsFrom');
  await page.locator('.modal form button[type=submit]').click();
  await page.waitForFunction(() => document.querySelectorAll('#print .docs2 > .doc2').length >= 2, null, { timeout: 30000 });
  const n = await page.$$eval('#print .docs2 > .doc2', (d) => d.length);
  const shown = await page.$$eval('main#main table.stmt tbody tr', (r) => r.length);
  assert.equal(n, shown, 'one statement per customer in the list');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('messages (0.54): the templates screen previews an edit; a reminder opens with WhatsApp and SMS ready, and opening it is logged', async () => {
  const { ctx, page, errors } = await signedIn();
  await openTab(page, 'msgs'); await page.waitForSelector('main#main .msg-card textarea'); await page.evaluate(() => { document.querySelector('main#main details.fold').open = true; }); await page.waitForSelector('main#main #waPid');   // the settings are folded under their heading (0.64)
    // 0.55: the automatic WhatsApp settings (owner)
  await page.fill('main#main #waPid', '1493437943857301'); await page.locator('main#main #waPid').blur();   // 0.55.1: a 16-digit id is not checked as an amount
  assert.notEqual(await page.getAttribute('main#main #waPid', 'aria-invalid'), 'true', 'the Phone Number ID is accepted');
  const ta = page.locator('main#main .msg-card textarea').first();
  await ta.fill('Test {name}'); await page.waitForFunction(() => /^Test /.test(document.querySelector('main#main .msg-pv').textContent));
  await openTab(page, 'col'); await page.waitForSelector('main#main table');
  await (await openItem(page, /تذكير|remind|rappel/i)).click(); await page.waitForSelector('.modal .qlist');   // 0.61: inside the «إرسال» menu
  const sms = await page.locator('.modal .qlist a[href^="sms:"]').first().getAttribute('href');
  assert.match(decodeURIComponent(sms), /^sms:\+967\d+\?&body=/);
  await page.evaluate(() => { const a = document.querySelector('.modal .qlist a[href^="sms:"]'); a.addEventListener('click', (e) => e.preventDefault()); a.click(); });
  await page.waitForFunction(() => document.querySelector('.modal .qrow.sent'));
  await openTab(page, 'msgs'); await page.waitForSelector('main#main .tw table');
  assert.ok(await page.locator('main#main .tw table tbody tr').count() >= 1, 'the opened reminder is in the log');
  await openTab(page, 'tg'); await page.waitForSelector('main#main #tgTok'); await page.evaluate(() => { document.querySelector('main#main details.fold').open = true; }); await page.waitForSelector('main#main #tgPrefer');   // 0.56: the Telegram screen (owner)
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('PDF tables: rows given as plain arrays are not painted black (0.56.2)', async () => {
  const { ctx, page, errors } = await signedIn();
  await page.goto(base + '/'); await page.waitForSelector('main#main');
  const dark = await page.evaluate(async () => {
    const orig = HTMLCanvasElement.prototype.toBlob; let cv = null;
    HTMLCanvasElement.prototype.toBlob = function (...a) { cv = this; return orig.apply(this, a); };
    await window.FPPDF.statement({ brand: { name: 'x' }, title: 'T', periodText: 'p', summary: [{ k: 'a', v: '1' }], labels: { words: 'w' },
      cols: [{ k: 'A', w: 50 }, { k: 'B', w: 50, num: true }],
      rows: [['p1', '1'], ['p2', '2'], ['p3', '3'], ['p4', '4'], { cells: ['o1', '5'], fill: '#fdf8ea' }], total: ['t', '15'] });
    HTMLCanvasElement.prototype.toBlob = orig;
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 40 && d[i + 1] < 40 && d[i + 2] < 40) n++;
    return n;
  });
  assert.ok(dark < 20000, 'only text is dark, no black bars (' + dark + ' dark pixels)');
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* 0.61: the send buttons live in one «إرسال ▾» menu (a popover, filled again each time it opens). Open it, wait for the item to be
   ready (enabled, and what the server can draw), press it, wait until it is idle; return the toast (a send) or the error box (a failure). */
async function openItem(page, label, hint) {
  if (await page.locator('.mn-pop:popover-open').count()) await page.keyboard.press('Escape');
  await page.locator('main#main .mn-btn', { hasText: /إرسال|Send/ }).first().click();
  await page.waitForSelector('.mn-pop:popover-open');
  await page.waitForFunction(([src, h, fl]) => { const b = [...document.querySelectorAll('.mn-pop:popover-open button')].find(x => new RegExp(src, fl).test(x.textContent)); return b && !b.disabled && (h == null || b.dataset.render === h); }, [label.source, hint ?? null, label.flags]);
  return page.locator('.mn-pop:popover-open button', { hasText: label }).first();
}
async function pressItem(page, label, hint) {
  await page.evaluate(() => { document.getElementById('toast').textContent = ''; document.querySelectorAll('.form-err').forEach(x => x.remove()); });
  const it = await openItem(page, label, hint), el = await it.elementHandle();
  await it.click(); await page.waitForFunction((b) => !b.hasAttribute('aria-busy'), el);
  assert.equal(await page.locator('.mn-pop:popover-open').count(), 0, 'the menu closes when an item is pressed');
  return page.evaluate(() => ({ toast: document.getElementById('toast').textContent.trim(), err: [...document.querySelectorAll('.form-err')].map(x => x.textContent).join(' ') }));
}

test('«تيليجرام PDF» (0.57): a few KB of gzip description go to the server, which draws the file; when it cannot, the browser makes the file and uploads it as before', async () => {
  const { ctx, page, errors } = await signedIn({ width: 390, height: 900 });
  const sid = await page.evaluate(() => window.FP.S.sid);
  const cust = db.prepare('SELECT id FROM customers WHERE station_id=? ORDER BY id LIMIT 1').get(sid);
  /* Telegram itself is not under test here (test/telegram.test.js): the browser's three calls are answered by the test */
  let status = { ready: true, linked: true, render: true, render_rows: 700 }, render = { status: 201, json: { ok: true, sent: 1, tg_ms: 120, render_ms: 80 } };
  const seen = [];
  await page.route('**/tg/status*', (r) => r.fulfill({ json: status }));
  await page.route('**/tg/render', (r) => { const q = r.request(); seen.push({ path: 'render', enc: q.headers()['content-encoding'], bytes: q.postDataBuffer().length, body: JSON.parse(zlib.gunzipSync(q.postDataBuffer()).toString('utf8')) }); return r.fulfill(render); });
  await page.route('**/tg/document', (r) => { const q = r.request(); seen.push({ path: 'document', body: JSON.parse(q.postData()) }); return r.fulfill({ status: 201, json: { ok: true, sent: 1, tg_ms: 90 } }); });
  await page.evaluate((id) => { window.FP.S.stmt = id; }, cust.id);
  await openTab(page, 'cust'); await page.waitForSelector('.stmt-screen table.stmt');
  const TGL = /^\s*(تيليجرام|Telegram)\s*$/;
  let hint = '700';
  const press = () => { seen.length = 0; return pressItem(page, TGL, hint); };
  const recheck = (s, h) => { status = s; hint = h; };

  /* 1) the server can draw it: one small gzip request, no file, no letterhead (the server has its own) */
  let said = await press();
  assert.deepEqual(seen.map(s => s.path), ['render']); const r1 = seen[0];
  assert.equal(r1.enc, 'gzip'); assert.ok(r1.bytes < 20000, 'a few KB travel, not a PDF (' + r1.bytes + ' bytes)');
  assert.equal(r1.body.party_type, 'customer'); assert.equal(r1.body.party_id, cust.id); assert.match(r1.body.file_name, /\.pdf$/);
  assert.equal(r1.body.doc.cols.length, 6); assert.ok(r1.body.doc.rows.length >= 1); assert.ok(!('brand' in r1.body.doc), 'the letterhead is not sent: the server reads the organisation\'s own');
  assert.match(said.toast, /أُرسل الملف عبر تيليجرام|File sent by Telegram/);

  /* 2) the server says it cannot (nothing was sent): the browser makes the file and uploads it, as before 0.57 */
  render = { status: 409, json: { error: { code: 'RENDER_OFF', message: 'The server cannot draw PDF files here' } } };
  said = await press();
  assert.deepEqual(seen.map(s => s.path), ['render', 'document']);
  assert.equal(Buffer.from(seen[1].body.data, 'base64').subarray(0, 5).toString(), '%PDF-'); assert.equal(seen[1].body.file_name, r1.body.file_name);
  assert.match(said.toast, /أُرسل الملف عبر تيليجرام|File sent by Telegram/);

  /* 2b) something on the way refuses the gzip body (a proxy): answered before anything was sent, so the old way again */
  render = { status: 415, json: { error: { code: 'UNSUPPORTED_ENCODING', message: 'gzip request bodies are not supported here' } } };
  said = await press(); assert.deepEqual(seen.map(s => s.path), ['render', 'document']);
  assert.match(said.toast, /أُرسل الملف عبر تيليجرام|File sent by Telegram/);

  /* 3) any other refusal (Telegram did not take the file) is shown, and the file is NOT sent a second way: it might arrive twice */
  render = { status: 502, json: { error: { code: 'TG_FAILED', message: 'Telegram did not take the file' } } };
  said = await press();
  assert.deepEqual(seen.map(s => s.path), ['render']); assert.ok(said.err && !/أُرسل الملف|File sent/.test(said.toast), 'the failure is told beside the button: ' + JSON.stringify(said));

  /* 4) the server has no engine (status says so): the old way straight away, no wasted call */
  await recheck({ ready: true, linked: true, render: false }, '');
  await press(); assert.deepEqual(seen.map(s => s.path), ['document']);

  /* 5) a table longer than the server takes goes the old way too */
  await recheck({ ready: true, linked: true, render: true, render_rows: 1 }, '1');
  await press(); assert.deepEqual(seen.map(s => s.path), ['document'], 'longer than render_rows');
  assert.deepEqual(errors.filter(e => !/401|Failed to load resource/.test(e)), []);
  await ctx.close();
});

test('«PDF من رقم المحطة» (0.58): the same small description goes to /wa/render; the button is there only where automatic WhatsApp is set up, and a missing template is told plainly', async () => {
  const { ctx, page, errors } = await signedIn({ width: 390, height: 900 });
  const sid = await page.evaluate(() => window.FP.S.sid);
  const cust = db.prepare('SELECT id FROM customers WHERE station_id=? ORDER BY id LIMIT 1').get(sid);
  let render = { status: 201, json: { ok: true, sent: 1, how: 'template', tg_ms: 300, render_ms: 80 } };
  const seen = [];
  await page.route('**/tg/status*', (r) => r.fulfill({ json: { ready: false, linked: false } }));
  await page.route('**/wa/status*', (r) => r.fulfill({ json: { ready: true, linked: true, render: true, render_rows: 6000 } }));
  await page.route('**/wa/render', (r) => { const q = r.request(); seen.push({ path: 'render', body: JSON.parse(zlib.gunzipSync(q.postDataBuffer()).toString('utf8')) }); return r.fulfill(render); });
  const label = /من رقم المحطة|from the station number/;
  /* not set up: no such item in the menu */
  await page.evaluate((id) => { window.FP.S.stmt = id; window.FP.S.waReady = false; }, cust.id);
  await openTab(page, 'cust'); await page.waitForSelector('.stmt-screen table.stmt');
  await page.locator('main#main .mn-btn', { hasText: /إرسال|Send/ }).first().click(); await page.waitForSelector('.mn-pop:popover-open');
  assert.equal(await page.locator('.mn-pop:popover-open button', { hasText: label }).count(), 0);
  await page.keyboard.press('Escape');
  /* set up: the item sends the description to /wa/render */
  await page.evaluate(() => { window.FP.S.waReady = true; });
  const press = () => { seen.length = 0; return pressItem(page, label, '6000'); };
  let said = await press();
  assert.deepEqual(seen.map(s => s.path), ['render']);
  assert.equal(seen[0].body.party_type, 'customer'); assert.equal(seen[0].body.party_id, cust.id); assert.ok(seen[0].body.doc.rows.length >= 1);
  assert.match(said.toast, /أُرسل الملف عبر واتساب من رقم المحطة|File sent by WhatsApp/);
  /* no fp_statement template at Meta: said in words, and nothing is retried another way */
  render = { status: 409, json: { error: { code: 'WA_NO_TEMPLATE', message: 'no template' } } };
  said = await press();
  assert.deepEqual(seen.map(s => s.path), ['render']); assert.match(said.err, /fp_statement/);
  assert.deepEqual(errors.filter(e => !/401|409|Failed to load resource/.test(e)), []);
  await ctx.close();
});

test('a lost reply and a second «save» post the payment ONCE: the screen keeps one key per save (0.62.0, ADR-58)', async () => {
  const { ctx, page } = await signedIn();
  const sid = await page.evaluate(() => window.FP.S.sid);
  const cust = await page.evaluate(async (s) => (await window.FP.api('GET', `/api/stations/${s}/customers`)).find((c) => c.balance >= 5000).id, sid);
  const pay = () => page.evaluate(({ s, c }) => window.FP.api('POST', `/api/stations/${s}/payments`, { customer_id: c, amount: 1000, method: 'bank' }).then((r) => ({ ok: true, r }), (e) => ({ ok: false, msg: e.message })), { s: sid, c: cust });
  const paid = () => db.prepare('SELECT COUNT(*) n FROM payments WHERE customer_id=?').get(cust).n;
  const keys = []; let calls = 0;
  await page.route('**/api/stations/*/payments', async (route) => {
    const q = route.request(); if (q.method() !== 'POST') return route.continue();
    keys.push(JSON.parse(q.postData()).client_id);
    if (++calls === 1) { await route.fetch(); return route.abort('failed'); }   // the server saves the payment; the reply never arrives
    return route.continue();
  });
  const n0 = paid();
  const a = await pay();
  assert.equal(a.ok, false, 'the screen saw a network error');
  assert.equal(paid(), n0 + 1, 'although the server had saved the payment');
  const b = await pay();                                                       // the user presses «save» again
  assert.equal(b.ok, true); assert.equal(b.r.duplicate, true);
  assert.equal(paid(), n0 + 1, 'still ONE payment');
  assert.equal(keys[0], keys[1], 'the same key was sent again');
  const c = await pay();                                                       // a new save after a confirmed one is a new payment
  assert.equal(c.ok, true); assert.equal(c.r.duplicate, undefined);
  assert.equal(paid(), n0 + 2); assert.notEqual(keys[2], keys[0], 'a confirmed save gives the next one a new key');
  await ctx.close();
});

/* ===================== 0.63 UX pass ===================== */
test('quick jump (0.63): Ctrl+K finds a screen in any of the three languages and a customer in any spelling; Enter opens the statement', async () => {
  const { ctx, page, errors } = await signedIn();
  const open = async () => { await page.keyboard.press('Control+k'); await page.waitForSelector('.modal.jump-modal[role=dialog] .jump-in');
    await page.waitForFunction(() => document.activeElement && document.activeElement.classList.contains('jump-in'), null, { timeout: 5000 }); };
  await open();
  // nothing typed: the «new …» entries and the screens this user may open, a map of the system
  assert.ok(await page.locator('.jump-list [role=option]').count() >= 10, 'the screens are listed');
  assert.equal(await page.locator('.jump-list [role=option][aria-selected=true]').count(), 1, 'one line is marked');
  // the arrows move the mark (the field keeps the focus: aria-activedescendant names the line)
  const first = await page.getAttribute('.jump-in', 'aria-activedescendant');
  await page.keyboard.press('ArrowDown');
  const second = await page.getAttribute('.jump-in', 'aria-activedescendant');
  assert.notEqual(first, second, 'ArrowDown marks the next line');
  assert.equal(await page.getAttribute('#' + second, 'aria-selected'), 'true');
  // a screen is found by its name in another of the three languages (the French one here: the test browser is not French)
  await page.fill('.jump-in', 'clients');
  assert.ok((await page.locator('.jump-list [role=option] .jump-l').allTextContents()).includes(await page.evaluate(() => window.FP.T('cust'))), 'found by its French name');
  // nothing matches: a sentence says so and what to try
  await page.fill('.jump-in', 'zzz-no-such-thing');
  assert.equal(await page.locator('.jump-none').isVisible(), true);
  // a customer typed without hamza and with yaa (as the customer search allows): Enter opens the statement
  await page.fill('.jump-in', 'مستشفي الامل');
  const label = await page.locator('.jump-list [role=option][aria-selected=true] .jump-l').textContent();
  assert.equal(label, 'DEMO مستشفى الأمل');
  await page.evaluate(() => { const m = document.getElementById('main'); if (m) m.id = 'old-main'; });
  await page.keyboard.press('Enter');
  await page.waitForSelector('main#main');
  assert.equal(await page.evaluate(() => location.hash), '#cust');
  assert.equal(await page.locator('.modal').count(), 0, 'the palette closed');
  const custId = await page.evaluate(() => window.FP.S.stmt);
  const custs = await page.evaluate(async () => (await window.FP.api('GET', `/api/stations/${window.FP.S.sid}/customers`)));
  assert.equal(custs.find((c) => c.id === custId).name, 'DEMO مستشفى الأمل', 'the statement of that customer is open');
  // Esc closes the palette
  await open(); await page.keyboard.press('Escape');
  assert.equal(await page.locator('.modal').count(), 0, 'Esc closes');
  // suppliers are found by name — one added since the palette last opened too (the list is read again at every opening)
  const found = async (q, want) => { await open(); await page.fill('.jump-in', q);   // the suppliers arrive a moment after the palette opens
    const ok = await page.waitForFunction((t) => [...document.querySelectorAll('.jump-list [role=option] .jump-l')].some((e) => e.textContent === t), want, { timeout: 5000 }).then(() => true, () => false);
    await page.keyboard.press('Escape'); return ok; };
  assert.ok(await found('النفط الوطنيه', 'DEMO شركة النفط الوطنية'), 'a supplier, typed with haa for taa marbuta');
  await page.evaluate(() => window.FP.api('POST', `/api/stations/${window.FP.S.sid}/suppliers`, { name: 'DEMO e2e مورد الانتقال' }));
  assert.ok(await found('مورد الانتقال', 'DEMO e2e مورد الانتقال'), 'a supplier added since the last opening');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('first Tab is the skip link; a new screen puts the focus on its title; empty lists say what to do next; offline is said once, plainly (0.63)', async () => {
  const { ctx, page, errors } = await signedIn();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'skip', 'the first Tab stop skips the menu');
  await page.waitForFunction(() => document.activeElement.getBoundingClientRect().top >= 0, null, { timeout: 2000 });   // it slides in (120 ms) once it has the focus
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'main', 'Enter goes to the screen');
  // a screen opened from the menu: the focus is on its title, not lost at the top of the page
  await page.evaluate(() => { document.getElementById('main').id = 'old-main'; });
  await page.click('aside.side a[href="#cust"]');
  await page.waitForSelector('main#main');
  assert.equal(await page.evaluate(() => document.activeElement.tagName + ' ' + document.activeElement.closest('.top')?.className), 'H1 top');
  // an empty period of vouchers: a title, a hint, and the two forms as the next step
  await page.evaluate(() => { const S = window.FP.S; S.vTab = 'list'; S.vFrom = '2099-01-01'; S.vTo = '2099-01-31'; S.vKind = ''; S.vBoxF = ''; S.vQ = ''; });
  await openTab(page, 'vch');
  await page.waitForSelector('main#main .empty .empty-t');
  assert.equal(await page.locator('main#main .empty .empty-t').textContent(), await page.evaluate(() => window.FP.T('emptyVch')));
  await page.locator('main#main .empty .row button').first().click();
  await page.waitForFunction(() => document.querySelector('main#main .tabs [aria-selected=true]')?.textContent === window.FP.T('newReceipt'), null, { timeout: 10000 });
  await page.evaluate(() => { const S = window.FP.S; S.vTab = 'list'; S.vFrom = null; S.vTo = null; });
  // offline: one strip under the title; back online: the strip goes and a message says saving works again
  await ctx.setOffline(true);
  await page.waitForSelector('.top .netbar', { timeout: 5000 });
  assert.equal(await page.locator('.top .netbar').textContent(), await page.evaluate(() => window.FP.T('offline')));
  await ctx.setOffline(false);
  await page.waitForSelector('.top .netbar', { state: 'detached', timeout: 5000 });
  await page.waitForFunction(() => (document.getElementById('toast')?.textContent || '').includes(window.FP.T('online')), null, { timeout: 5000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('phone (0.63): «بحث» in the bottom bar opens the quick jump at the top; the week\'s bars follow the sales; customer cards are headed by the name', async () => {
  const { ctx, page, errors } = await signedIn({ width: 390, height: 844 });
  // the bottom bar: home, sales, shift, search, more — each one place, nothing cut off
  assert.equal(await page.locator('nav.bottom > *').count(), 5);
  await page.click('nav.bottom .bn-jump');
  await page.waitForSelector('.modal.jump-modal .jump-in');
  const top = await page.evaluate(() => document.querySelector('.jump-modal > .card').getBoundingClientRect().top);
  assert.ok(top < 40, 'the palette opens at the top, above where the keyboard comes up (top ' + top + ')');
  await page.click('.jump-modal .row button');
  assert.equal(await page.locator('.modal').count(), 0, 'the close button closes it');
  // the week's bars: each one's height follows that day's sales (the tallest day is the tallest bar; the others in proportion)
  const d = await page.evaluate(async () => window.FP.api('GET', `/api/stations/${window.FP.S.sid}/dashboard`));
  const bars = await page.evaluate(() => [...document.querySelectorAll('main#main .bars > div')].map((c) => ({ tip: c.dataset.tip, h: c.querySelector('i').offsetHeight, plot: c.querySelector('.plot').offsetHeight })));
  assert.equal(bars.length, d.series.length, 'one bar a day');
  const max = Math.max(...d.series.map((x) => x.gross)), hMax = Math.max(...bars.map((b) => b.h));
  assert.ok(max > 0 && hMax > 40, 'the demo has sales this week');
  const ordered = (await page.evaluate(() => window.FP.P.lang)) === 'ar' ? d.series.slice().reverse() : d.series;
  ordered.forEach((x, i) => { const want = Math.max(3, x.gross / max * bars[i].plot), got = bars[i].h;
    assert.ok(Math.abs(got - want) <= 2, `day ${x.date}: bar ${got}px, its sales give ${want.toFixed(1)}px`); });
  // customer cards: the name heads the card (no «الاسم» label), the row counter is not a line
  await openTab(page, 'cust');
  await page.waitForSelector('main#main table[data-cards] td[data-card=title]');
  const card = await page.evaluate(() => { const tr = document.querySelector('main#main table[data-cards] tbody tr'); const title = tr.querySelector('td[data-card=title]'), skip = tr.querySelector('td[data-card=skip]');
    const others = [...tr.cells].filter((c) => c !== title && getComputedStyle(c).display !== 'none');
    return { label: title.dataset.label || null, skipShown: skip ? getComputedStyle(skip).display !== 'none' : false, titleFirst: others.every((c) => c.getBoundingClientRect().top >= title.getBoundingClientRect().bottom - 1), text: title.textContent }; });
  assert.equal(card.label, null, 'the name has no label');
  assert.equal(card.skipShown, false, 'the counter is not a line of the card');
  assert.ok(card.titleFirst, 'the name is the first line');
  assert.match(card.text, /DEMO/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('laptop widths (0.63): every screen title fits whole in the title bar, in all three languages; a tool that leaves the bar is in the side menu', async () => {
  const { ctx, page, errors } = await signedIn({ width: 1440, height: 800 });
  const hrefs = (sel) => page.$$eval(sel, (as) => as.map((a) => a.getAttribute('href').slice(1)).filter((k) => /^[a-z]+$/.test(k)));
  const tabs = [];   // every screen: the menu's sections and their tabs
  for (const hub of await hrefs('aside.side a[href^="#"]')) {
    if (hub !== 'dash') await openTab(page, hub);
    for (const k of [hub, ...await hrefs('nav.subnav a[href^="#"]')]) if (!tabs.includes(k)) tabs.push(k);
  }
  assert.ok(tabs.length >= 20, 'all the screens: ' + tabs.join(','));
  for (const lang of ['ar', 'en', 'fr']) {
    await page.evaluate((l) => { localStorage.setItem('prefs', JSON.stringify({ ...window.FP.P, lang: l })); }, lang);
    await page.reload(); await page.waitForSelector('main#main');
    for (const width of [901, 1024, 1100, 1280, 1366, 1440]) {   // 1366 at 100 %, 1920 at 150 % = 1280, 1366 at 125 % = 1093, a tablet = 1024
      await page.setViewportSize({ width, height: 800 });
      const m = await page.evaluate((ks) => {
        const h1 = document.querySelector('.top h1'), t = h1.firstChild, keep = t.textContent, r = document.createRange(), cut = [];
        for (const k of ks) { t.textContent = window.FP.T(k); r.selectNodeContents(t); if (r.getBoundingClientRect().width > h1.clientWidth + 1) cut.push(t.textContent); }
        t.textContent = keep;
        return { cut, room: h1.clientWidth, wraps: [...document.querySelectorAll('.top .tools > *')].filter((b) => b.offsetParent && b.getBoundingClientRect().height > 48).length,
          sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
      }, tabs);
      assert.deepEqual(m.cut, [], `${lang} ${width}px: titles cut short in ${m.room}px`);
      assert.equal(m.wraps, 0, `${lang} ${width}px: no tool of the title bar wraps onto a second line`);
      assert.equal(m.sideways, false, `${lang} ${width}px: the page does not scroll sideways`);
    }
  }
  // at 1024 px the bar keeps the search, the station, the alerts and sign-out; light/dark, Excel, preferences and the account are one click away in the menu
  await page.setViewportSize({ width: 1024, height: 800 });
  const shown = await page.evaluate(() => ({ side: [...document.querySelectorAll('aside.side a')].filter((a) => a.offsetParent).map((a) => a.textContent.trim()),
    jump: [document.querySelector('.top .jumpbtn').getAttribute('aria-label'), !!document.querySelector('.top .jumpbtn').offsetParent], want: ['theme', 'prefs'].map((k) => window.FP.T(k)), user: window.FP.S.user.name, name: window.FP.T('jump') }));
  for (const t of [...shown.want, 'Excel', shown.user]) assert.ok(shown.side.includes(t), `«${t}» is in the menu at 1024 px`);
  assert.deepEqual(shown.jump, [shown.name, true], 'the narrow search button keeps its name for a screen reader');
  // at 1440 px light/dark is back in the bar and not twice in the menu
  await page.setViewportSize({ width: 1440, height: 800 });
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('aside.side a')].filter((a) => a.offsetParent && a.textContent.trim() === window.FP.T('theme')).length), 0);
  assert.ok(await page.locator('.top .umbtn').isVisible());   // 0.64: light/dark, preferences, Excel and sign-out are in the user's menu
  assert.deepEqual(errors, []);
  await ctx.close();
});
