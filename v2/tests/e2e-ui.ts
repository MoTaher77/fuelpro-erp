/* Browser check of the shared UI on the server edition: first run, open shift, two sales, void, close.
   node tests/e2e-ui.ts <outdir> [postgres-url]. Throwaway DB, demo values only. */
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { createServer, openFromEnv } from '../apps/server/src/main.ts';
const require = createRequire(import.meta.url);
void require;
const out = process.argv[2] || '.';
const ctx = await openFromEnv(process.argv[3] || ':memory:');
const srv = createServer(ctx).listen(0, '127.0.0.1');
const require2 = createRequire(import.meta.url), TOTP = require2('../../src/totp.js');
const OWNER = { email: 'owner@e2e.test', pw: 'E2e-' + Math.random().toString(36).slice(2, 12) };
let recovery: string[] = [];
await new Promise((r) => srv.once('listening', r));
const port = (srv.address() as { port: number }).port;
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors: string[] = [];
for (const [name, vp] of [['desktop', { width: 1280, height: 860 }], ['phone', { width: 390, height: 844 }]] as const) {
  const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push(name + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) errors.push(name + ': ' + m.text()); });   // 4xx = the rule the test triggers on purpose
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/`);
  if (name === 'desktop') {
    await page.waitForSelector('#fr-st');
    await page.fill('#fr-email', OWNER.email); await page.fill('#fr-pw', OWNER.pw); await page.fill('#fr-pw2', OWNER.pw);
    await page.screenshot({ path: `${out}/1-first-run.png`, fullPage: true });
    await page.click('button[type=submit]');
  } else {
    await page.waitForSelector('#li-email'); await page.fill('#li-email', OWNER.email); await page.fill('#li-pw', OWNER.pw); await page.click('button[type=submit]');
    // the owner turned two-factor on (desktop run): a recovery code completes the sign-in
    await page.waitForSelector('#li-code'); await page.fill('#li-code', recovery[1]); await page.click('button[type=submit]');
  }
  await page.waitForSelector('.tiles .tile');
  console.log(name, 'first screen ms', Date.now() - t0);
  if (name === 'desktop') {
    await page.fill('#sh-float', '1000');
    await page.click('text=فتح وردية'); await page.waitForSelector('#sh-count');
    await page.selectOption('#s-mode', 'qty'); await page.fill('#s-val', '20');
    await page.click('text=تسجيل البيع'); await page.waitForSelector('tbody tr');
    await page.selectOption('#s-mode', 'meter'); await page.fill('#s-val', '35.5');
    await page.click('text=تسجيل البيع'); await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 2);
    page.once('dialog', (d) => d.accept('خطأ إدخال'));
    await page.click('tbody tr:last-child .btn.link:not(.plain)'); await page.waitForSelector('tr.void');
    await page.screenshot({ path: `${out}/2-sales.png`, fullPage: true });
    await page.fill('#sh-count', '13000');
    await page.click('text=إغلاق الوردية'); await page.waitForSelector('#sh-float');
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/3-closed.png`, fullPage: true });
    // stock & deliveries
    await page.click('[data-tab=stock]'); await page.waitForSelector('#d-qty');
    await page.fill('#s-name', 'مورد تجريبي'); await page.fill('#s-open', '1500'); await page.click('text=إضافة'); await page.waitForSelector('td:has-text("مورد تجريبي")');
    await page.fill('#d-qty', '5000'); await page.fill('#d-cost', '512.5'); await page.selectOption('#d-pay', 'credit');
    await page.selectOption('#d-sup', { label: 'مورد تجريبي' }); await page.click('text=تسجيل التوريد'); await page.waitForSelector('text=آخر التوريدات');
    // the first delivery is saved and the screen redrawn (empty form) before the next entry
    await page.waitForSelector('.toast:has-text("سُجّل التوريد")');
    await page.waitForFunction(() => { const q = document.querySelector<HTMLInputElement>('#d-qty'); return !!q && q.value === '' && !document.querySelector('button.busy'); });
    await page.fill('#d-qty', '30000'); await page.fill('#d-cost', '500'); await page.selectOption('#d-pay', 'cash'); await page.click('text=تسجيل التوريد');
    await page.waitForSelector('.toast.err'); const capErr = await page.textContent('.toast.err');
    if (!/المساحة الفارغة/.test(capErr || '')) errors.push('capacity error text: ' + capErr);
    await page.fill('#c-qty', '14900'); await page.click('text=تسجيل الجرد');
    await page.waitForSelector('.toast:has-text("عجز")');
    await page.screenshot({ path: `${out}/6-stock.png`, fullPage: true });
    // customers & suppliers
    await page.click('[data-tab=parties]'); await page.waitForSelector('#n-name');
    await page.fill('#n-name', 'عميل تجريبي'); await page.fill('#n-open', '5000'); await page.click('text=إضافة عميل');
    await page.waitForSelector('#p-amt');
    await page.fill('#p-amt', '1200'); await page.selectOption('#p-method', 'bank'); await page.click('text=تسجيل السداد');
    await page.waitForSelector('.toast:has-text("سُجّل السداد")');
    await page.waitForFunction(() => !document.querySelector('button.busy'));
    await page.fill('#p-amt', '999999'); await page.selectOption('#p-method', 'bank'); await page.click('text=تسجيل السداد');
    await page.waitForSelector('.toast.err:has-text("أكبر من الرصيد")');
    await page.fill('#sp-amt', '1000'); await page.click('text=سداد للمورد'); await page.waitForSelector('.toast:has-text("المتبقي للمورد")');
    await page.waitForFunction(() => !document.querySelector('button.busy'));
    await page.click('text=كشف الحساب'); await page.waitForSelector('text=كشف حساب: عميل تجريبي');
    await page.waitForSelector('dd.strong');
    const bal = await page.textContent('dd.strong');
    if ((bal || '').trim() !== '3,800') errors.push('statement balance ' + bal);
    page.once('dialog', (d) => d.accept('سداد مكرر'));
    await page.click('section.wide:has(h2:has-text("كشف حساب")) .btn.link:has-text("إلغاء")'); await page.waitForSelector('.toast:has-text("أُلغي السداد")');
    await page.waitForFunction(() => !document.querySelector('button.busy'));
    await page.screenshot({ path: `${out}/7-parties.png`, fullPage: true });
    // finance
    const idle = () => page.waitForFunction(() => !document.querySelector('button.busy'));
    await page.click('[data-tab=finance]'); await page.waitForSelector('#e-gross');
    await page.fill('#e-gross', '1500'); await page.selectOption('#e-method', 'bank'); await page.click('text=تسجيل المصروف');
    await page.waitForSelector('.toast:has-text("سُجّل المصروف")'); await idle();
    await page.selectOption('#v-kind', 'receipt'); await page.selectOption('#v-acct', { label: '1100 — ذمم العملاء' });
    await page.waitForSelector('#v-party option', { state: 'attached' }); await page.fill('#v-amt', '1000'); await page.click('text=حفظ السند');
    await page.waitForSelector('.toast:has-text("حُفظ السند")'); await idle();
    await page.fill('#j-amt', '250'); await page.fill('#j-memo', 'قيد تجربة'); await page.click('text=حفظ القيد');
    await page.waitForSelector('.toast:has-text("مسودة")'); await idle();
    await page.click('section:has(h2:has-text("قيد يدوي")) button:has-text("ترحيل")'); await page.waitForSelector('.toast:has-text("رُحّل القيد")'); await idle();
    const tbRow = await page.textContent('section:has(h2:has-text("ميزان المراجعة")) tbody tr:last-child');
    if (!/متوازن ✓/.test(tbRow || '')) errors.push('trial balance not balanced: ' + tbRow);
    await page.screenshot({ path: `${out}/8-finance.png`, fullPage: true });
    // foreign currencies: a currency with its rate, a dollar box, a receipt in dollars, a new rate, then the revaluation
    await page.fill('#c-code', 'usd'); await page.fill('#c-name', 'دولار أمريكي'); await page.fill('#c-rate', '530'); await page.click('text=حفظ العملة');
    await page.waitForSelector('.toast:has-text("حُفظت العملة USD")'); await idle(); await page.waitForSelector('#fb-code');
    await page.fill('#fb-code', '1040'); await page.fill('#fb-name', 'صندوق الدولار'); await page.click('form:has(#fb-code) button[type=submit]');
    await page.waitForSelector('.toast:has-text("أُضيف صندوق الدولار")'); await idle();
    await page.selectOption('#v-kind', 'receipt'); await page.selectOption('#v-box', { label: '1040 — صندوق الدولار' });
    if (await page.isHidden('#v-rate')) errors.push('the rate field stays hidden for a dollar box');
    await page.selectOption('#v-acct', { label: '3010 — رأس المال والأرصدة الافتتاحية' }); await page.fill('#v-amt', '100'); await page.click('text=حفظ السند');
    // 100.00 USD × 530 = 53,000 YER
    try { await page.waitForSelector('.toast:has-text("حُفظ السند بمبلغ 53,000")', { timeout: 8000 }); } catch { errors.push('dollar voucher amount: ' + (await page.textContent('.toasts'))); }
    await idle(); await page.fill('#r-rate', '545.5'); await page.click('text=حفظ السعر'); await page.waitForSelector('.toast:has-text("حُفظ سعر USD")'); await idle();
    const diff = await page.textContent('section:has(h2:has-text("تقييم الصناديق")) tbody tr:first-child td:last-child');
    if ((diff || '').trim() !== '1,550') errors.push('revaluation difference ' + diff);
    await page.click('text=ترحيل فروق التقييم'); await page.waitForSelector('.toast:has-text("رُحّل قيد التقييم")'); await idle();
    await page.waitForSelector('section:has(h2:has-text("إقفال السنة المالية"))');
    await page.screenshot({ path: `${out}/8b-currencies.png`, fullPage: true });
    // reports & printing: every report on screen, then four documents printed to PDF (A4 report, A4 landscape, statement, receipt)
    await page.evaluate(() => {
      window.print = () => { document.body.dataset.printed = String(Number(document.body.dataset.printed || 0) + 1); };
      const st = window.setTimeout; (window as unknown as { setTimeout: unknown }).setTimeout = (f: () => void, ms?: number) => ms === 2500 ? 0 : st(f, ms);   // keep the print view until the PDF is made
    });
    const printed = async (file: string, click: () => Promise<void>) => {
      const n = Number(await page.evaluate(() => document.body.dataset.printed || 0));
      await click(); await page.waitForFunction((k) => Number(document.body.dataset.printed || 0) > k, n);
      await page.pdf({ path: `${out}/${file}`, preferCSSPageSize: true, printBackground: true });
      await page.evaluate(() => document.body.classList.remove('p2-on'));
    };
    await page.waitForFunction(() => !document.querySelector('.toast.err'), undefined, { timeout: 10_000 });   // the refusals shown on purpose above have faded
    await page.click('[data-tab=reports]'); await page.waitForSelector('#r-kind');
    for (const k of ['daily', 'income', 'balance', 'cash', 'months', 'boxes', 'collect', 'meters', 'trial']) {
      await page.selectOption('#r-kind', k); await page.click('#r-kind ~ button[type=submit], form:has(#r-kind) button[type=submit]');
      await page.waitForSelector('#r-out .doc2'); await idle();
      if (await page.$('.toast.err')) errors.push('report ' + k + ': ' + await page.textContent('.toast.err'));
      if (k === 'daily') await page.screenshot({ path: `${out}/9-daily-report.png`, fullPage: true });
      if (k === 'daily' || k === 'income' || k === 'trial') await printed(`print-${k}.pdf`, () => page.click('form:has(#r-kind) button:has-text("طباعة")'));
    }
    await page.selectOption('#r-kind', 'balance'); await page.click('form:has(#r-kind) button[type=submit]'); await page.waitForSelector('#r-out .xtile'); await idle();
    if (!/متوازنة/.test(await page.textContent('#r-out .xtiles') || '') || /غير متوازنة/.test(await page.textContent('#r-out .xtiles') || '')) errors.push('balance sheet not balanced');
    await page.fill('#b-name', 'محطة تجريبية للوقود'); await page.fill('#b-act', 'بيع المشتقات النفطية'); await page.fill('#b-addr', 'عدن'); await page.click('text=حفظ الترويسة');
    await page.waitForSelector('.toast:has-text("حُفظت الترويسة")');
    await page.click('[data-tab=parties]'); await page.waitForSelector('#n-name'); await page.click('text=كشف الحساب'); await page.waitForSelector('dd.strong');
    await printed('print-statement.pdf', () => page.click('section.wide:has(h2:has-text("كشف حساب")) button:has-text("طباعة")'));
    await page.click('[data-tab=sales]'); await page.waitForSelector('tbody tr');
    await printed('print-receipt.pdf', () => page.click('tbody tr:first-child button:has-text("إيصال")'));
    const lh = await page.evaluate(() => document.querySelector('#print .rc-name')?.textContent);
    if (lh !== 'محطة تجريبية للوقود') errors.push('receipt letterhead ' + lh);
    // users & sign-in: add a cashier, see them online after they sign in, the cashier has no users tab; two-factor for the owner
    await page.click('[data-tab=users]'); await page.waitForSelector('#nu-name');
    await page.fill('#nu-name', 'كاشير تجريبي'); await page.fill('#nu-email', 'cashier@e2e.test'); await page.selectOption('#nu-role', 'cashier');
    await page.fill('#nu-pw', 'Cashier-pass-1'); await page.click('text=إضافة مستخدم'); await page.waitForSelector('td:has-text("cashier@e2e.test")');
    const cashier = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await cashier.goto(`http://127.0.0.1:${port}/`); await cashier.waitForSelector('#li-email');
    await cashier.fill('#li-email', 'cashier@e2e.test'); await cashier.fill('#li-pw', 'Cashier-pass-1'); await cashier.click('button[type=submit]');
    await cashier.waitForSelector('.tiles .tile');
    if (await cashier.$('[data-tab=users]')) errors.push('a cashier sees the users tab');
    await page.click('[data-tab=sales]'); await page.click('[data-tab=users]'); await page.waitForSelector('td:has-text("متصل الآن")');
    await page.screenshot({ path: `${out}/11-users.png`, fullPage: true });
    // sign the cashier out everywhere: their next request lands on the sign-in screen
    await page.click('tr:has-text("cashier@e2e.test") button:has-text("تعديل")');
    page.once('dialog', (d) => d.accept()); await page.click('text=إخراج من كل الأجهزة');
    await page.waitForSelector('.toast:has-text("أُنهيت 1 جلسة")');
    await cashier.click('[data-tab=stock]'); await cashier.waitForSelector('#li-email', { timeout: 10_000 });
    await cashier.close();
    await page.click('[data-tab=account]'); await page.waitForSelector('#tf-pw');
    await page.fill('#tf-pw', OWNER.pw); await page.click('text=بدء التفعيل'); await page.waitForSelector('.qr svg');
    const secret = (await page.textContent('#tf-secret') || '').replace(/\s/g, '');
    await page.fill('#tf-code', TOTP.totp(TOTP.b32decode(secret))); await page.click('button:has-text("تفعيل")'); await page.waitForSelector('pre.codes');
    const codes = (await page.textContent('pre.codes') || '').split('\n'); recovery = codes;
    await page.screenshot({ path: `${out}/12-two-factor.png`, fullPage: true });
    await page.click('header .who button:has-text("خروج")'); await page.waitForSelector('#li-email');
    await page.fill('#li-email', OWNER.email); await page.fill('#li-pw', OWNER.pw); await page.click('button[type=submit]');
    await page.waitForSelector('#li-code'); await page.fill('#li-code', codes[0]); await page.click('button[type=submit]'); await page.waitForSelector('.tiles .tile');
  } else {
    await page.screenshot({ path: `${out}/4-phone.png`, fullPage: true });
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    if (sideways) errors.push('phone: page scrolls sideways');
    await page.click('[data-tab=reports]'); await page.waitForSelector('#r-kind'); await page.click('form:has(#r-kind) button[type=submit]'); await page.waitForSelector('#r-out .doc2');
    await page.screenshot({ path: `${out}/10-phone-report.png`, fullPage: true });
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) errors.push('phone: the report screen scrolls sideways');
  }
  await page.close();
}
const dl = await ctx.db.selectFrom('deliveries').selectAll().execute();
console.log('deliveries', dl.map((d) => [d.quantity_ml, d.cost_e4, d.net, d.pay_type, d.ref]));
const adj = await ctx.db.selectFrom('adjustments').selectAll().execute();
console.log('counts', adj.map((a) => [a.before_ml, a.after_ml]));
const pm = await ctx.db.selectFrom('payments').selectAll().execute();
console.log('payments', pm.map((p) => [p.amount, p.method, p.voided_at ? 'void' : 'ok']));
const spm = await ctx.db.selectFrom('supplier_payments').selectAll().execute();
console.log('supplier payments', spm.map((p) => [p.amount, p.method]));
const ex = await ctx.db.selectFrom('expenses').selectAll().execute(), vo = await ctx.db.selectFrom('vouchers').selectAll().execute();
const mj = await ctx.db.selectFrom('journals').selectAll().where('source', '=', 'manual').execute();
console.log('finance', ex.map((e) => [e.gross, e.method]), vo.map((v) => [v.kind, v.amount, v.ref_no]), mj.map((j) => j.status));
const tb = await ctx.db.selectFrom('sales').selectAll().execute();
console.log('sales rows', tb.length, 'gross', tb.map((s) => s.gross), 'voided', tb.filter((s) => s.voided_at).length);
const sh = await ctx.db.selectFrom('shifts').selectAll().execute();
console.log('shift', sh.map((s) => ({ status: s.status, expected: s.expected_cash, counted: s.counted_cash, variance: s.variance })));
console.log(errors.length ? 'ERRORS ' + errors.join(' | ') : 'no page errors');
await browser.close(); srv.close(); await ctx.close();
if (errors.length) process.exit(1);
