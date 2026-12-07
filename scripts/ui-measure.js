'use strict';
/* global document, window, getComputedStyle */   // used inside page.evaluate (runs in the browser)
/* Layout meter for every menu screen, on a throwaway DEMO database (never real data).
   Measures what the owner asked for: header height, where the first data row starts, whether one whole row shows without scrolling,
   nested scrolling, horizontal page scroll, touch targets on a phone, and the screen title count.
   Usage: node scripts/ui-measure.js [--out dir] [--shots] [--phone] [--only cust,dash] [--json file]
   Each run builds its own demo database in the temp folder. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const has = (k) => process.argv.includes('--' + k);
const PW = 'meter-' + Math.random().toString(36).slice(2, 12);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fuelpro-meter-'));
  const dbPath = path.join(dir, 'demo.db');
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'scripts', 'seed-demo.js'), '--days', '120'],
    { env: { ...process.env, DB_PATH: dbPath, DEMO_PASSWORD: PW }, stdio: 'ignore' });
  const { createApp } = require('../src/server');
  const { server, db } = createApp({ dbPath, mailer: { send: async () => {} } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require('playwright');
  const exe = process.env.CHROMIUM_PATH || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  const phone = has('phone');
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 585 }, hasTouch: phone, isMobile: phone, locale: 'ar-YE' });
  const page = await ctx.newPage();
  const r = await page.request.post(base + '/api/auth/login', { data: { email: 'demo@fuelpro.demo', password: PW } });
  if (r.status() !== 200) throw new Error('sign-in ' + r.status());
  await page.goto(base + '/#dash'); await page.waitForSelector('main#main');
  const go = async (k) => { await page.goto('about:blank'); await page.goto(base + '/#' + k); await page.waitForSelector('main#main', { timeout: 30000 }); };
  const keys = await page.evaluate(() => [...document.querySelectorAll('.side a[href^="#"]')].map((a) => a.getAttribute('href').slice(1)));
  const all = new Set(keys);
  for (const k of keys) {   // the other screens of each hub are tabs
    await go(k);
    (await page.evaluate(() => [...document.querySelectorAll('.subnav a')].map((a) => a.getAttribute('href').slice(1)))).forEach((x) => all.add(x));
  }
  let list = [...all].filter((k) => /^[a-z]+$/.test(k));
  if (arg('only')) list = arg('only').split(',');
  const out = arg('out'); if (out) fs.mkdirSync(out, { recursive: true });
  const rows = [];
  for (const k of list) {
    try { await go(k); await page.waitForSelector('main#main', { timeout: 30000 }); } catch { rows.push({ k, err: 'no main' }); continue; }
    await page.waitForTimeout(450);   // the entrance animation
    const m = await page.evaluate(() => {
      const vh = window.innerHeight, vw = window.innerWidth;
      const top = document.querySelector('.top'), sub = document.querySelector('.subnav');
      const hdr = top ? Math.round(top.getBoundingClientRect().height + (sub && !top.contains(sub) ? sub.getBoundingClientRect().height : 0)) : 0;
      const main = document.getElementById('main');
      const mt = main ? Math.round(main.getBoundingClientRect().top) : 0;
      const firstTd = [...main.querySelectorAll('tbody tr')].find((tr) => tr.offsetParent !== null && tr.getBoundingClientRect().height > 8);
      const tr = firstTd ? firstTd.getBoundingClientRect() : null;
      const rowsShown = [...main.querySelectorAll('tbody tr')].filter((x) => { const b = x.getBoundingClientRect(); return x.offsetParent !== null && b.height > 8 && b.top >= 0 && b.bottom <= vh; }).length;
      const scrollers0 = [...main.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 40; }).length; const scrollers = Math.max(0, scrollers0 - (main.querySelector(".tw.fill") ? 1 : 0));
      const hscroll = document.documentElement.scrollWidth > vw + 1;
      const small = vw < 700 ? [...main.querySelectorAll('button,a,input,select,textarea')].filter((e) => { const b = e.getBoundingClientRect(); return e.offsetParent !== null && b.width && (b.height < 44 || b.width < 44) && e.type !== 'hidden' && e.type !== 'checkbox' && e.type !== 'radio'; }).length : 0;
      const titles = [...document.querySelectorAll('h1')].length;
      const saveBtn = [...main.querySelectorAll('button[type=submit],button.primary,.btn.primary')].find((b) => b.offsetParent !== null);
      const sb = saveBtn ? saveBtn.getBoundingClientRect() : null;
      return { header: hdr, mainTop: mt, tableTop: tr ? Math.round(tr.top) : null, rowH: tr ? Math.round(tr.height) : null, rowsShown, scrollers, hscroll, small, titles,
        saveVisible: sb ? sb.top >= 0 && sb.bottom <= vh : null };
    });
    rows.push({ k, ...m });
    if (has('shots') && out) await page.screenshot({ path: path.join(out, `${phone ? 'm' : 'd'}-${k}.png`) });
  }
  console.log('screen  header tableTop rowH rows nest hscr small save');
  for (const x of rows) console.log(x.err ? `${x.k} ${x.err}` : [x.k.padEnd(7), String(x.header).padStart(5), String(x.tableTop ?? '-').padStart(8), String(x.rowH ?? '-').padStart(4), String(x.rowsShown).padStart(4), String(x.scrollers).padStart(4), x.hscroll ? 'YES' : '-', String(x.small).padStart(5), x.saveVisible === null ? '-' : x.saveVisible ? 'ok' : 'HID'].join(' '));
  const tbl = rows.filter((x) => x.tableTop != null);
  console.log(`\nscreens ${rows.length}; with a table ${tbl.length}; no whole row visible: ${tbl.filter((x) => x.rowsShown === 0).length}; header≠52: ${rows.filter((x) => x.header !== 52).length}; nested scroll: ${rows.filter((x) => x.scrollers > 0).length}; page h-scroll: ${rows.filter((x) => x.hscroll).length}`);
  if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(rows, null, 1));
  await browser.close(); await new Promise((r2) => server.close(r2)); db.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });
