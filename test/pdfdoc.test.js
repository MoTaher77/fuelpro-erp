'use strict';
/* 0.57.0 «تيليجرام PDF» drawn on the server (src/pdfdoc.js, ADR-53): the description the phone sends is copied through a whitelist,
   the letterhead comes from the organisation (never from the request), a missing engine is a clean RENDER_OFF (the browser then makes
   the file itself), and the pages are real JPEG pages. The drawing tests are skipped where the optional engine (@napi-rs/canvas) is not
   installed: SQLite mode must keep running with nothing installed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const PD = require('../src/pdfdoc');

const HAS = PD.available();
const skip = HAS ? false : 'optional PDF engine (@napi-rs/canvas) is not installed';

const BRAND = { name: 'محطة التميز', activity: 'بيع المشتقات النفطية', address: 'صنعاء', phones: '777000111', logo: null };
const cols = [{ k: 'التاريخ', w: 15, center: true }, { k: 'البيان', w: 40 }, { k: 'مدين', w: 15, num: true }, { k: 'دائن', w: 15, num: true }, { k: 'الرصيد', w: 20, num: true, bold: true }];
function doc(n = 3, extra = {}) {
  const rows = [{ cells: ['01/01/2026', 'رصيد افتتاحي', '', '', { t: '1,000.00', pill: 'مدين', kind: 'dr' }], fill: '#fdf8ea', bold: true }];
  for (let i = 0; i < n; i++) rows.push({ cells: ['0' + (1 + (i % 9)) + '/02/2026', 'فاتورة بنزين رقم ' + (1000 + i), '120.50', '', { t: String(1000 + i * 120), pill: 'مدين', kind: 'dr' }], color: [null, null, null, null, '#0b5a44'] });
  return { title: 'كشف حساب عميل', periodText: 'من 01/01/2026   إلى 31/12/2026', party: { name: 'شركة النور', ref: '1042', currency: 'ريال' }, labels: { party: 'العميل', acct: 'رقم الحساب', currency: 'العملة', words: 'المبلغ كتابةً' },
    summary: [{ k: 'الرصيد السابق', v: '1,000.00 مدين' }, { k: 'مدين', v: '361.50' }, { k: 'دائن', v: '0' }, { k: 'الرصيد الختامي', v: '1,361.50 مدين', main: true }],
    cols, rows, total: ['الإجمالي', n + ' حركة', '361.50', '0', { t: '1,361.50', pill: 'مدين', kind: 'dr' }], words: 'فقط ألف وثلاثمائة وواحد وستون ريالاً', note: 'اعتراض خلال 15 يوماً', stamp: '04/12/2026', ...extra };
}
const pagesOf = (pdf) => (pdf.toString('latin1').match(/\/Type \/Page /g) || []).length;
/** the JPEG of every page (the writer puts each as «/DCTDecode /Length n >>\nstream\n<bytes>») */
function jpegs(pdf) {
  const s = pdf.toString('latin1'), re = /\/DCTDecode \/Length (\d+) >>\nstream\n/g, out = []; let m;
  while ((m = re.exec(s))) out.push(pdf.subarray(re.lastIndex, re.lastIndex + Number(m[1])));
  return out;
}
/** what is on a page: pixels that are not white, and the darkest horizontal line (the share of its pixels that are almost black).
    Text lines stay under ~0.2; a black table bar (the 0.56.2 bug) is ~0.9. */
async function ink(jpeg) {
  const { createCanvas, loadImage } = require('@napi-rs/canvas');
  const im = await loadImage(jpeg), cv = createCanvas(im.width, im.height), c = cv.getContext('2d'); c.drawImage(im, 0, 0);
  const d = c.getImageData(0, 0, im.width, im.height).data; let notWhite = 0, darkest = 0;
  for (let y = 0; y < im.height; y++) {
    let dark = 0;
    for (let x = 0; x < im.width; x++) { const i = (y * im.width + x) * 4; if (d[i] < 40 && d[i + 1] < 40 && d[i + 2] < 40) dark++; if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) notWhite++; }
    darkest = Math.max(darkest, dark / im.width);
  }
  return { notWhite, darkest };
}

test('clean(): only known fields pass, the letterhead is the organisation\'s, colours and kinds are checked, rows are capped', () => {
  const evil = doc(2, { brand: { name: 'EVIL', logo: 'http://169.254.169.254/latest' }, quality: 5, __proto__x: 1,
    labels: { party: 'العميل', acct: 'x'.repeat(500) } });
  evil.rows[0].fill = 'url(javascript:alert(1))'; evil.rows[1].fill = '#abc'; evil.rows[2].color = ['red', '#0b5a44', 7];
  evil.rows.push(['a', 'b', 'c', 'd', 'e', 'too', 'many', 'cells']);
  evil.rows.push({ cells: [{ t: 'x', pill: 'p', kind: '"><script>' }] });
  const d = PD.clean(evil, BRAND);
  assert.equal(d.brand.name, 'محطة التميز', 'the letterhead is read from the organisation, not from the request');
  assert.equal(d.quality, PD.QUALITY, 'the server picks the quality');
  assert.ok(!('__proto__x' in d) && !('brand' in evil && d.brand.name === 'EVIL'));
  assert.equal(d.labels.acct.length, PD.LIMITS.short);
  assert.equal(d.rows[0].fill, null, 'a colour that is not hex is dropped');
  assert.equal(d.rows[1].fill, '#abc');
  assert.deepEqual(d.rows[2].color, [null, '#0b5a44', null]);
  assert.equal(d.rows.at(-2).length, cols.length, 'never more cells than columns (the drawing reads one column per cell)');
  assert.equal(d.rows.at(-1).cells[0].kind, 'dr', 'a pill kind is cr or dr');
  assert.deepEqual(PD.clean({ cols: [{ k: 'A', w: -5 }, { k: 'B', w: 'x', num: 'yes' }], rows: [] }, BRAND).cols, [{ k: 'A', w: 1, num: false, center: false, bold: false }, { k: 'B', w: 10, num: false, center: false, bold: false }]);
});

test('clean(): a description without columns, or with too many rows, is refused before any drawing', () => {
  assert.throws(() => PD.clean(null, BRAND), { code: 'BAD_DOC', status: 400 });
  assert.throws(() => PD.clean([], BRAND), { code: 'BAD_DOC' });
  assert.throws(() => PD.clean({ cols: [], rows: [] }, BRAND), { code: 'BAD_DOC' });
  assert.throws(() => PD.clean(doc(PD.LIMITS.rows + 5), BRAND), { code: 'DOC_TOO_BIG', status: 413 });
  const sections = { sections: [{ title: 's', cols, rows: Array.from({ length: PD.LIMITS.rows }, () => ['a']) }] };
  assert.throws(() => PD.clean(doc(5, sections), BRAND), { code: 'DOC_TOO_BIG' }, 'the sections count too');
  assert.equal(PD.clean(doc(PD.LIMITS.rows - 1), BRAND).rows.length, PD.LIMITS.rows, 'the limit itself is allowed');
});

test('a year\'s statement (0.57.1): thousands of rows are taken, drawn one page at a time, lighter above 1500 rows', async (t) => {
  assert.ok(PD.LIMITS.rows >= 6000, 'a whole year of a busy customer fits');
  assert.ok(PD.clean(doc(1499), BRAND).quality > 0.7, 'up to 1500 rows (doc(n) adds the opening row): the normal quality');
  assert.equal(PD.clean(doc(1500), BRAND).quality, 0.7, 'above: lighter pages keep the file far under Telegram\'s 50 MB');
  if (!HAS) return t.skip('@napi-rs/canvas is not installed here');
  const buf = await PD.render(doc(3000), BRAND);
  const pages = pagesOf(buf);
  assert.ok(pages > 60, 'about 87 pages: ' + pages);
  assert.ok(buf.length < 25e6, 'well under Telegram\'s limit: ' + buf.length);
  assert.match(buf.toString('latin1'), new RegExp('/Count ' + pages + '\\b'), 'every page is in the page tree');
});

test('PDF_ENGINE=off: the engine reports itself unavailable and render says RENDER_OFF (nothing is drawn)', async () => {
  const was = process.env.PDF_ENGINE; process.env.PDF_ENGINE = 'off';
  try {
    assert.equal(PD.available(), false); assert.equal(PD.reason(), 'off');
    await assert.rejects(PD.render(doc(), BRAND), { code: 'RENDER_OFF', status: 409 });
  } finally { if (was === undefined) delete process.env.PDF_ENGINE; else process.env.PDF_ENGINE = was; }
  assert.equal(PD.available(), HAS, 'back to normal once the switch is removed');
});

test('a statement is drawn: a real PDF, JPEG pages, text and no black bars', { skip }, async () => {
  const pdf = await PD.render(doc(8), BRAND);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-'); assert.match(pdf.subarray(-8).toString(), /%%EOF/);
  assert.equal(pagesOf(pdf), 1); const pages = jpegs(pdf); assert.equal(pages.length, 1);
  assert.deepEqual([...pages[0].subarray(0, 3)], [0xff, 0xd8, 0xff], 'a JPEG');
  const { notWhite, darkest } = await ink(pages[0]);
  assert.ok(darkest < 0.5, 'no black bars across the table (darkest line ' + darkest.toFixed(2) + ' dark, the 0.56.2 bug)');
  assert.ok(notWhite > 20000, 'the page has its letterhead, table and text (' + notWhite + ' inked pixels)');
});

test('a long statement runs over pages and every page is drawn', { skip }, async () => {
  const pdf = await PD.render(doc(120), BRAND);
  const n = pagesOf(pdf); assert.ok(n >= 3 && n <= 6, n + ' pages for 120 rows');
  assert.equal(jpegs(pdf).length, n); assert.match(pdf.toString('latin1'), new RegExp(`/Count ${n} `));
  for (const p of await Promise.all(jpegs(pdf).map(ink))) assert.ok(p.darkest < 0.5 && p.notWhite > 3000, JSON.stringify(p));
});

test('a report with extra tables and no party box is drawn too', { skip }, async () => {
  const rep = { ...doc(3), party: null, title: 'التقرير اليومي', tableTitle: 'مبيعات', sections: [{ title: 'سندات', cols: cols.slice(0, 3), rows: [['R-1', 'شركة', '1'], { cells: ['R-2', 'مؤسسة', '2'], fill: '#fbecd2' }], total: ['', 'الإجمالي', '3'] }] };
  const pdf = await PD.render(rep, BRAND); assert.equal(pagesOf(pdf), 1);
});

test('the logo is the organisation\'s stored picture: a broken one is skipped, an address is never fetched', { skip }, async () => {
  let hits = 0; const srv = http.createServer((q, r) => { hits++; r.end('x'); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  try {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    assert.equal(pagesOf(await PD.render(doc(), { ...BRAND, logo: png })), 1, 'a stored PNG logo is drawn');
    assert.equal(pagesOf(await PD.render(doc(), { ...BRAND, logo: 'data:image/png;base64,AAAA' })), 1, 'a broken picture leaves the logo out');
    assert.equal(pagesOf(await PD.render(doc(), { ...BRAND, logo: `http://127.0.0.1:${srv.address().port}/logo.png` })), 1);
    assert.equal(hits, 0, 'the server never loaded an address');
  } finally { srv.close(); }
});

test('documents wait for their turn: several at once all come out whole', { skip }, async () => {
  const all = await Promise.all([PD.render(doc(30), BRAND), PD.render(doc(5), BRAND), PD.render(doc(70), BRAND)]);
  assert.deepEqual(all.map(pagesOf).map(n => n >= 1), [true, true, true]);
  assert.ok(all[2].length > all[1].length, 'each answer is its own document');
  await assert.rejects(PD.render({ cols: [] }, BRAND), { code: 'BAD_DOC' }, 'a bad one is refused without blocking the line');
  assert.equal(pagesOf(await PD.render(doc(2), BRAND)), 1);
});
