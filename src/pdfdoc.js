'use strict';
/* A PDF drawn on the server, for «تيليجرام PDF» (0.57.0, ADR-53).
   Why: the phone built the PDF and uploaded it to the server; on a weak mobile connection that upload was 28 of 28.3 seconds
   (preparing 0.1 s, Telegram 0.2 s). Now the phone sends only a small description of the document (the rows and totals, a few KB,
   gzip) and the server draws the same pages with the very same code (public/stmt-pdf.js, create(env)), then sends the file.
   · The drawing engine is @napi-rs/canvas (Skia, prebuilt, no compiler): an OPTIONAL dependency. SQLite mode still runs with
     nothing installed; without the engine `available()` is false and the browser keeps making the file itself (the old way).
   · Fonts are the app's own open faces (public/fonts: Arimo + Noto Sans Arabic), so Arabic is shaped and laid out right-to-left
     as on the phone. The phone symbol is left out (a server has no symbol font).
   · The letterhead comes from the organisation's record (books.getBrand), never from the request: the description cannot make the
     server load an address or a file. Every field of the description is copied through a whitelist with caps (clean()).
   · One document at a time; each page is encoded as soon as it is finished (a page is 8.7 MB of pixels), so a year's statement of
     LIMITS.rows rows fits; a bigger one is refused with DOC_TOO_BIG and the browser makes it the old way.
   Nothing here touches the database. PDF_ENGINE=off in the environment switches it off without uninstalling anything. */
const fs = require('node:fs');
const path = require('node:path');
const { HttpError, bad } = require('./errors');

const FONT_DIR = path.join(__dirname, '..', 'public', 'fonts');
const FACES = ['arimo-latin-400-normal.woff2', 'arimo-latin-700-normal.woff2', 'noto-sans-arabic-arabic-400-normal.woff2', 'noto-sans-arabic-arabic-700-normal.woff2'];
const FAMILY = 'FP Sans Open';      // the family public/stmt-pdf.js asks for after the machine's own Arial
const LIMITS = { rows: 6000, cols: 10, sections: 5, summary: 6, short: 80, text: 300, long: 500, timeoutMs: 120000 };   // 6000 rows ≈ 170 pages (0.57.1: a year's statement)
const QUALITY = 0.82;               // the file travels server → Telegram on a fast link, so it can be sharper than the phone's 0.72

/* ---------------- the engine (loaded on first use, kept) ---------------- */
let engine = null, lastTry = 0, why = null;
function load() {
  if (engine) return engine;
  if (lastTry && Date.now() - lastTry < 60000) return null;   // not installed: look again at most once a minute (an install can finish while the server runs)
  lastTry = Date.now();
  try {
    const c = require('@napi-rs/canvas');
    for (const f of FACES) if (!c.GlobalFonts.register(fs.readFileSync(path.join(FONT_DIR, f)), FAMILY)) throw new Error('font not accepted: ' + f);
    const lib = require('../public/stmt-pdf.js');
    engine = { pdf: lib.create(envFor(c)) }; why = null;
  } catch (e) { engine = null; why = String(e && e.message || e).split('\n')[0].slice(0, 200); }
  return engine;
}
/** what public/stmt-pdf.js needs from a canvas library, in Node terms */
function envFor({ createCanvas, loadImage }) {
  return {
    phone: '',
    canvas: (w, h) => createCanvas(w, h),
    /* only the organisation's own stored logo (books.setBrand checks its format); never an address */
    loadImg: async (src) => {
      const m = /^data:image\/(?:svg\+xml|png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(src || ''));
      if (!m) return null;
      try { return await loadImage(Buffer.from(m[1], 'base64')); } catch { return null; }
    },
    warm: async () => {},
    jpeg: (cv, q) => cv.encode('jpeg', Math.round(q * 100)),
    jpegSync: (cv, q) => cv.encodeSync('jpeg', Math.round(q * 100)),   // each page is encoded as soon as it is finished: one page of pixels in memory
    blob: (parts) => Buffer.concat(parts),
  };
}
const off = () => String(process.env.PDF_ENGINE || '').toLowerCase() === 'off';
/** the engine is installed and working (and not switched off) */
const available = () => !off() && !!load();
const reason = () => (off() ? 'off' : engine ? null : why || 'not installed');

/* ---------------- the description of the document: copied through a whitelist ---------------- */
const str = (v, max = LIMITS.text) => { const s = typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : ''; return s.length > max ? s.slice(0, max) : s; };
const HEX = /^#[0-9a-fA-F]{3,8}$/;
const color = (v) => (typeof v === 'string' && HEX.test(v) ? v : null);
const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
function cell(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'object') { const o = { t: str(v.t, LIMITS.long) }; if (v.pill) { o.pill = str(v.pill, 40); o.kind = v.kind === 'cr' ? 'cr' : 'dr'; } return o; }
  return str(v, LIMITS.long);
}
const cols = (v) => {
  const c = arr(v, LIMITS.cols).filter(x => x && typeof x === 'object').map(x => ({ k: str(x.k, LIMITS.short), w: Math.min(100, Math.max(1, Number(x.w) || 10)), num: x.num === true, center: x.center === true, bold: x.bold === true }));
  if (!c.length) throw bad('BAD_DOC', 'The document has no columns');
  return c;
};
/** a row is a plain array of cells, or {cells, fill, color, bold}; never more cells than columns (the drawing code reads one column per cell) */
const rows = (v, n) => arr(v, LIMITS.rows + 1).map((r) => (Array.isArray(r) ? arr(r, n).map(cell)
  : { cells: arr(r && r.cells, n).map(cell), fill: color(r && r.fill), color: Array.isArray(r && r.color) ? arr(r.color, n).map(color) : undefined, bold: !!(r && r.bold) }));
/** the description → what stmt-pdf.js draws. brand = the organisation's own letterhead. Throws BAD_DOC / DOC_TOO_BIG. */
function clean(doc, brand) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw bad('BAD_DOC', 'The document description is missing');
  const c = cols(doc.cols), d = {
    quality: QUALITY,   // lowered below for long documents
    brand: { name: str(brand && brand.name, 120), activity: str(brand && brand.activity, 160), address: str(brand && brand.address, 200), phones: str(brand && brand.phones, 120), logo: brand && brand.logo || null },
    title: str(doc.title, 200), periodText: str(doc.periodText, 200), tableTitle: str(doc.tableTitle, 200), words: str(doc.words, LIMITS.long), note: str(doc.note, LIMITS.long), stamp: str(doc.stamp, 40),
    labels: { party: str(doc.labels && doc.labels.party, LIMITS.short), acct: str(doc.labels && doc.labels.acct, LIMITS.short), currency: str(doc.labels && doc.labels.currency, LIMITS.short), words: str(doc.labels && doc.labels.words, LIMITS.short) },
    party: doc.party && typeof doc.party === 'object' ? { name: str(doc.party.name, 160), ref: str(doc.party.ref, 60), currency: str(doc.party.currency, 60) } : null,
    summary: arr(doc.summary, LIMITS.summary).filter(x => x && typeof x === 'object').map(x => ({ k: str(x.k, LIMITS.short), v: str(x.v, LIMITS.short), main: x.main === true })),
    cols: c, rows: rows(doc.rows, c.length), total: Array.isArray(doc.total) ? arr(doc.total, c.length).map(cell) : null,
    sections: arr(doc.sections, LIMITS.sections).filter(x => x && typeof x === 'object').map((s) => { const sc = cols(s.cols); return { title: str(s.title, 200), cols: sc, rows: rows(s.rows, sc.length), total: Array.isArray(s.total) ? arr(s.total, sc.length).map(cell) : null }; }),
  };
  const n = d.rows.length + d.sections.reduce((k, s) => k + s.rows.length, 0);
  if (n > LIMITS.rows) throw new HttpError(413, 'DOC_TOO_BIG', `More than ${LIMITS.rows} rows: the browser makes this one`);
  if (n > 1500) d.quality = 0.7;   // ≈ 45+ pages: lighter pages keep the file well under Telegram's 50 MB
  return d;
}

/* ---------------- drawing, one document at a time ---------------- */
let chain = Promise.resolve();
const limit = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms); })]).finally(() => clearTimeout(t)); };
/** the PDF (a Buffer) for a description. Rejections: RENDER_OFF (no engine: the browser makes it), BAD_DOC / DOC_TOO_BIG, RENDER_FAILED. */
async function render(doc, brand) {
  if (!available()) throw new HttpError(409, 'RENDER_OFF', 'The server cannot draw PDF files here: ' + reason());
  const d = clean(doc, brand);   // checked before it waits its turn: a bad document never holds the line
  const run = async () => {
    try { return await limit(engine.pdf.statement(d), LIMITS.timeoutMs); }
    catch (e) { console.warn('[pdf] drawing failed:', e && e.message); throw new HttpError(500, 'RENDER_FAILED', 'Could not draw the PDF'); }
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}

module.exports = { available, reason, render, clean, LIMITS, QUALITY };
