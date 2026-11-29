// @ts-check
'use strict';
/* global document, window, location, getComputedStyle  */   // used inside page.evaluate
/* Screen audit (docs/UI-AUDIT.md): every screen of the menu, at each width × theme × language, as a full-page PNG, plus
   the measurable rules of the quality bar:
   - console errors (0), Cumulative Layout Shift while a screen opens (0.00), screen switch time (≤ 220 ms)
   - elements wider than the window at 360 px (0), touch targets under 44×44 px on the phone width (0)
   Usage: node scripts/ui-shots.js --db <demo copy> --password <pw> [--email demo@fuelpro.demo] [--out dir]
          [--widths 360,768,1280,1920] [--themes light,dark] [--langs ar] [--tabs dash,sales] [--root <checkout>] [--no-png] [--motion]
   --root runs another checkout's src/ and public/ (e.g. main, for «before» pictures). Demo data only. */
const path = require('path');
const fs = require('fs');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const dbPath = path.resolve(arg('--db', ''));
if (!dbPath || !fs.existsSync(dbPath)) { console.error('--db <copy of a demo database> is required'); process.exit(1); }
if (/[\\/]data[\\/]fuelpro\.db$/.test(dbPath) || /fuelpro-snapshot\.db$/.test(dbPath)) { console.error('refusing: use a throwaway copy'); process.exit(1); }
const email = arg('--email', 'demo@fuelpro.demo'), password = arg('--password', process.env.DEMO_PASSWORD || '');
const out = path.resolve(arg('--out', 'ui-shots')), root = path.resolve(arg('--root', path.join(__dirname, '..')));
const widths = arg('--widths', '360,768,1280,1920').split(',').map(Number), themes = arg('--themes', 'light,dark').split(','), langs = arg('--langs', 'ar').split(',');
const only = arg('--tabs', '').split(',').filter(Boolean), png = !process.argv.includes('--no-png');
const motion = process.argv.includes('--motion') ? 'no-preference' : 'reduce';   // --motion: with the animations and view transitions on
fs.mkdirSync(out, { recursive: true });

(async () => {
  const { chromium } = require('playwright');
  const { createApp } = require(path.join(root, 'src/server'));
  const { server, db, warmStatic } = createApp({ dbPath, mailer: { kind: 'none', send: async () => {} } });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(null))); warmStatic(); await new Promise((r) => setTimeout(r, 800));
  const base = `http://127.0.0.1:${/** @type {import('net').AddressInfo} */ (server.address()).port}`;
  const exe = fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  const report = [];
  for (const lang of langs) for (const theme of themes) for (const w of widths) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 800 : 900 }, deviceScaleFactor: 1, locale: lang, reducedMotion: motion });
    await ctx.addInitScript(([l, t]) => { try { localStorage.setItem('prefs', JSON.stringify({ lang: l, theme: t })); } catch { /* */ } }, [lang, theme]);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) errors.push(m.text()); });
    const r = await page.request.post(base + '/api/auth/login', { data: { email, password } });
    if (!r.ok()) throw new Error('sign-in failed ' + r.status());
    await page.goto(base + '/#dash'); await page.waitForSelector('main#main');
    const tabs = (await page.$$eval('aside.side a[href^="#"]', (as) => as.map((a) => (a.getAttribute('href') || '').slice(1)).filter((k) => /^[a-z]+$/.test(k))))
      .filter((k) => !only.length || only.includes(k));
    for (const tab of tabs) {
      if ((await page.evaluate(() => location.hash)) === '#' + tab) {   // already on it: step away first, or the switch is never seen
        const other = tabs.find((k) => k !== tab); if (other) { await page.evaluate((k) => { location.hash = '#' + k; }, other); await page.waitForTimeout(600); }
      }
      errors.length = 0;
      await page.evaluate(() => {
        const m = document.getElementById('main'); if (m) m.id = 'old-main';
        /** @type {any} */ (window).__cls = 0;
        try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!/** @type {any} */ (e).hadRecentInput) /** @type {any} */ (window).__cls += /** @type {any} */ (e).value; }).observe({ type: 'layout-shift', buffered: false }); } catch { /* */ }
      });
      const t0 = Date.now();
      await page.evaluate((k) => { location.hash = '#' + k; }, tab);
      await page.waitForSelector('main#main', { timeout: 30000 }).catch(() => null);
      const ms = Date.now() - t0;
      await page.waitForTimeout(350);
      const m = await page.evaluate((vw) => {
        const wide = [], small = [];
        for (const el of Array.from(document.querySelectorAll('main#main *, .top *, .bottom *'))) {
          const b = el.getBoundingClientRect(); if (!b.width || !b.height) continue;
          const st = getComputedStyle(el); if (st.visibility === 'hidden') continue;
          // inside a horizontal scroller (tables) it may be wider: only the page itself must not scroll sideways
          let p = el.parentElement, scroller = false; for (; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') { scroller = true; break; } }
          if (!scroller && (b.right > vw + 1 || b.left < -1)) wide.push(el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''));
          if (vw <= 420 && (el.matches('button, a[href], input:not([type=hidden]), select, [role=button], [role=tab]')) && (b.width < 44 || b.height < 44) && !el.closest('table') && !(/** @type {HTMLInputElement} */ (el).type === 'checkbox' || /** @type {HTMLInputElement} */ (el).type === 'radio' ? (() => { const l = el.closest('label'); if (!l) return false; const lb = l.getBoundingClientRect(); return lb.height >= 44 && lb.width >= 44; })() : false)) small.push(el.tagName.toLowerCase() + ':' + Math.round(b.width) + '×' + Math.round(b.height) + ' ' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20));
        }
        return { cls: Math.round(/** @type {any} */ (window).__cls * 1000) / 1000, sideways: document.documentElement.scrollWidth > vw + 1, wide: [...new Set(wide)].slice(0, 8), small: [...new Set(small)].slice(0, 12), smallCount: small.length };
      }, w);
      const file = `${lang}-${theme}-${w}-${tab}.png`;
      if (png) await page.screenshot({ path: path.join(out, file), fullPage: true });
      report.push({ lang, theme, width: w, tab, ms, errors: [...errors], ...m, file: png ? file : null });
    }
    await ctx.close();
  }
  await browser.close(); server.close(); db.close();
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
  const bad = report.filter((r) => r.errors.length || r.cls > 0 || r.sideways || r.wide.length || r.smallCount);
  const ms = report.map((r) => r.ms).sort((a, b) => a - b);
  console.log(`screens: ${report.length} · console errors: ${report.filter((r) => r.errors.length).length} · CLS>0: ${report.filter((r) => r.cls > 0).length} · sideways: ${report.filter((r) => r.sideways || r.wide.length).length}`
    + ` · small touch targets (phone): ${report.reduce((a, r) => a + (r.width <= 420 ? r.smallCount : 0), 0)} · switch p95: ${ms[Math.floor(ms.length * 0.95)]} ms`);
  for (const r of bad.slice(0, 60)) console.log(`  ${r.lang}/${r.theme}/${r.width} ${r.tab}: ${[r.errors.length && 'errors ' + r.errors[0], r.cls > 0 && 'CLS ' + r.cls, (r.sideways || r.wide.length) && 'wide ' + r.wide.join(' '), r.smallCount && r.smallCount + ' small ' + r.small.slice(0, 3).join(' | ')].filter(Boolean).join(' · ')}`);
})().catch((e) => { console.error(e); process.exit(1); });
