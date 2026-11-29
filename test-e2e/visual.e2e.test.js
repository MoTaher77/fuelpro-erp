'use strict';
/* global document, Image */   // used inside page.evaluate (runs in the browser)
/* Visual regression of the design system (docs/UI-AUDIT.md): one gallery page holds every component in its states — buttons
   (primary, secondary, danger, small, disabled, busy), fields (empty, filled, error with its message, focused), a table (zebra,
   numbers, a voided row, totals), pills, tabs, a toast and a dialog — styled by the real public/app.css and print.css.
   It is shot at 360 and 1280 px in the light and the dark theme and compared pixel by pixel with test-e2e/visual-baseline/.
   More than 0.1 % of the pixels different fails. Screens with live demo data are not compared here (their dates and figures
   move every day); scripts/ui-shots.js measures those.
   The baseline belongs to one browser build: on another (CI's own Chromium) the font rendering differs a little, so the test
   says so and skips instead of failing. New baseline after an intended change:  UPDATE_VISUAL=1 npm run test:e2e */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BASE = path.join(__dirname, 'visual-baseline');
const UPDATE = process.env.UPDATE_VISUAL === '1';
const LIMIT = 0.001;   // 0.1 % of the pixels

const GALLERY = (theme) => `<!doctype html><html lang="ar" dir="rtl" data-theme="${theme}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/print.css"></head>
<body><main id="main" style="animation:none">
<section class="card" style="animation:none"><h2>أزرار</h2><div class="row">
  <button class="btn">حفظ</button><button class="btn ghost">إلغاء</button><button class="btn danger">إلغاء السند</button>
  <button class="btn ghost sm">طباعة</button><button class="btn" disabled>معطّل</button><button class="btn" aria-busy="true" disabled>جارٍ الحفظ</button></div></section>
<section class="card" style="animation:none"><h2>حقول</h2><div class="grid">
  <label>الاسم<input value="محطة النور"></label><label>المبلغ<input inputmode="decimal" placeholder="0.00"></label>
  <label>النوع<select><option>نقدي</option></select></label>
  <label>الكمية<input id="bad" aria-invalid="true" aria-describedby="bad-e" value="12x"><span class="fe" id="bad-e">أدخل رقماً صحيحاً</span></label></div></section>
<section class="card" style="animation:none"><h2>جدول</h2><div class="tw"><table>
  <thead><tr><th>التاريخ</th><th>البيان</th><th class="num">مدين</th><th class="num">دائن</th><th></th></tr></thead>
  <tbody><tr><td>2026/11/01</td><td>بيع نقدي</td><td class="num">109,375</td><td class="num"></td><td><span class="pill cash">نقدي</span></td></tr>
  <tr><td>2026/11/02</td><td>سند قبض</td><td class="num"></td><td class="num">96,538</td><td><span class="pill credit">آجل</span></td></tr>
  <tr><td>2026/11/03</td><td><span class="struck">بيع</span></td><td class="num"><span class="struck">5,000</span></td><td class="num"></td><td><span class="pill bad-pill">ملغى</span></td></tr></tbody>
  <tfoot><tr><td colspan="2">الإجمالي</td><td class="num">109,375</td><td class="num">96,538</td><td></td></tr></tfoot></table></div></section>
<div class="tabs" role="tablist"><button role="tab" aria-selected="true">اليوم</button><button role="tab">الشهر</button><button role="tab">السنة</button></div>
<nav class="crumbs" aria-label="مسار التنقل"><span>التشغيل</span><span> / </span><span aria-current="page">المبيعات</span></nav>
<div class="grid"><div class="stat"><div class="k">مبيعات اليوم</div><div class="v">4,776,944</div></div><div class="stat"><div class="k">الكمية</div><div class="v">4,050.02 لتر</div></div></div>
<div class="note">ملاحظة: الفترة مقفلة حتى 31-10-2026</div>
<div class="skel" style="display:grid;gap:8px"><div class="sk" style="height:24px"></div><div class="sk" style="height:60px"></div></div>
<div class="modal" style="position:static;animation:none;padding:16px"><div class="card" style="animation:none"><h2>إلغاء السند</h2><input placeholder="السبب"><div class="row"><button class="btn">تأكيد</button><button class="btn ghost">إلغاء</button></div></div></div>
</main>
<div class="toast" style="position:static"><span>حُفظ السند</span></div>
</body></html>`;

let server, browser, base;
test.before(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/gallery-')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(GALLERY(u.pathname.slice(9))); }
    const f = path.join(ROOT, 'public', path.normalize(u.pathname).replace(/^([/\\])+/, ''));
    if (!f.startsWith(path.join(ROOT, 'public')) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': f.endsWith('.css') ? 'text/css' : f.endsWith('.woff2') ? 'font/woff2' : 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require('playwright');
  const exe = process.env.CHROMIUM_PATH || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
  browser = await chromium.launch(exe ? { executablePath: exe } : {});
});
test.after(async () => { if (browser) await browser.close(); if (server) await new Promise((r) => server.close(r)); });

/* the share of pixels that differ (any channel by more than 8 of 255), compared in the browser itself: no image library needed */
async function diff(page, a, b) {
  return page.evaluate(async ([a, b]) => {
    const load = (b64) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/png;base64,' + b64; });
    const [x, y] = await Promise.all([load(a), load(b)]);
    if (x.width !== y.width || x.height !== y.height) return 1;
    const px = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const p = px(x), q = px(y); let n = 0;
    for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) > 8 || Math.abs(p[i + 1] - q[i + 1]) > 8 || Math.abs(p[i + 2] - q[i + 2]) > 8) n++;
    return n / (p.length / 4);
  }, [a.toString('base64'), b.toString('base64')]);
}

test('design system gallery looks as the baseline (360 / 1280 px × light / dark, ≤ 0.1 % pixels)', async (t) => {
  const meta = path.join(BASE, 'browser.txt'), version = browser.version();
  if (!UPDATE && (!fs.existsSync(meta) || fs.readFileSync(meta, 'utf8').trim() !== version)) {
    t.skip(`baseline made with another browser build (${fs.existsSync(meta) ? fs.readFileSync(meta, 'utf8').trim() : 'none'}; this one ${version})`); return;
  }
  fs.mkdirSync(BASE, { recursive: true });
  const bad = [];
  for (const theme of ['light', 'dark']) for (const width of [360, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto(`${base}/gallery-${theme}`); await page.evaluate(async () => { await document.fonts.ready; });
    await page.focus('#bad');
    const shot = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
    const file = path.join(BASE, `gallery-${theme}-${width}.png`);
    if (UPDATE) fs.writeFileSync(file, shot);
    else { const d = fs.existsSync(file) ? await diff(page, shot, fs.readFileSync(file)) : 1; if (d > LIMIT) { bad.push(`${theme}/${width}: ${(d * 100).toFixed(3)} %`); fs.writeFileSync(file.replace(/\.png$/, '.actual.png'), shot); } }
    await ctx.close();
  }
  if (UPDATE) fs.writeFileSync(meta, version + '\n');
  assert.deepEqual(bad, [], 'differs from the baseline (the new picture is saved next to it as *.actual.png)');
});
