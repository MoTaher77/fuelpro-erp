'use strict';
/* What does synchronous=FULL cost on THIS disk? (KI-42, ADR-59, docs/PERFORMANCE.md §«الحفظ على القرص»)
   FuelPro opens its database with FULL: every commit that was answered is on the disk, so a power cut cannot take back a sale the cashier saw «saved».
   The price is one disk sync per commit, and what that costs depends on the disk: an SSD, a hard disk and a virtual disk are far apart. This script
   measures it where it matters: it opens two scratch databases through the app's own openDb (the real schema, WAL), one with each mode, and times small
   «documents» (BEGIN IMMEDIATE … COMMIT with a few inserts, like a sale). It prints the median / p95 / max time of one saved document and documents per second.
   It writes ONLY into its own scratch folder (made with mkdtemp inside --dir) and removes it; it never opens any other database.
   Usage:  node scripts/bench-sync.js [--dir <a folder on the SAME disk as data\>] [--docs 300] [--rows 6] [--rounds 2]
   Reading it: if FULL's median is a few milliseconds, keep the default. If it is tens of milliseconds and the station feels slow, set DB_SYNC=normal
   in the environment of the server (docs/VPS.md; on the laptop in start-fuelpro.bat) — and accept that a power cut may take back the last saved documents. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb, tx } = require('../src/db');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : d; };
const DOCS = Math.max(20, Number(arg('--docs', 300)) | 0), ROWS = Math.max(1, Number(arg('--rows', 6)) | 0), ROUNDS = Math.max(1, Number(arg('--rounds', 2)) | 0);
const parent = path.resolve(arg('--dir', os.tmpdir()));
if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) { console.error(`--dir ${parent} is not a folder`); process.exit(1); }

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil(p / 100 * sorted.length) - 1)];
const fmt = (x) => (Math.round(x * 100) / 100).toFixed(2).padStart(8);

function run(db) {
  db.exec('CREATE TABLE IF NOT EXISTS bench_docs(id INTEGER PRIMARY KEY, a TEXT NOT NULL, b INTEGER NOT NULL)');
  const ins = db.prepare('INSERT INTO bench_docs(a,b) VALUES(?,?)');
  const one = (i) => tx(db, () => { for (let r = 0; r < ROWS; r++) ins.run(`doc ${i} row ${r}`, i * 1000 + r); });
  for (let i = 0; i < 20; i++) one(i);                                  // warm-up, not counted
  const ms = [], t0 = process.hrtime.bigint();
  for (let i = 0; i < DOCS; i++) { const a = process.hrtime.bigint(); one(i); ms.push(Number(process.hrtime.bigint() - a) / 1e6); }
  const total = Number(process.hrtime.bigint() - t0) / 1e9;
  return { ms, perSec: DOCS / total };
}

const work = fs.mkdtempSync(path.join(parent, 'fuelpro-sync-bench-'));
try {
  const res = { normal: { ms: [], perSec: [] }, full: { ms: [], perSec: [] } };
  let level = {};
  for (let round = 0; round < ROUNDS; round++) {
    for (const mode of round % 2 ? ['full', 'normal'] : ['normal', 'full']) {      // alternate the order so a warming disk does not favour one mode
      const db = openDb(path.join(work, `${mode}-${round}.db`), mode);
      level[mode] = db.prepare('PRAGMA synchronous').get().synchronous;
      const r = run(db); db.close();
      res[mode].ms.push(...r.ms); res[mode].perSec.push(r.perSec);
    }
  }
  const sum = (mode) => { const s = [...res[mode].ms].sort((x, y) => x - y); return { median: pct(s, 50), p95: pct(s, 95), max: s[s.length - 1], perSec: res[mode].perSec.reduce((x, y) => x + y, 0) / res[mode].perSec.length }; };
  const n = sum('normal'), f = sum('full');
  console.log(`FuelPro commit cost · ${DOCS} documents × ${ROUNDS} rounds · ${ROWS} inserts each · disk of ${parent} · node ${process.version}`);
  console.log(`PRAGMA synchronous read back: normal=${level.normal} (1), full=${level.full} (2)`);
  console.log('mode      median ms     p95 ms     max ms   documents/s');
  console.log(`NORMAL ${fmt(n.median)}   ${fmt(n.p95)}   ${fmt(n.max)}   ${n.perSec.toFixed(0).padStart(9)}`);
  console.log(`FULL   ${fmt(f.median)}   ${fmt(f.p95)}   ${fmt(f.max)}   ${f.perSec.toFixed(0).padStart(9)}`);
  console.log(`FULL costs ${(f.median - n.median).toFixed(2)} ms more per saved document at the median (${(f.p95 - n.p95).toFixed(2)} ms at p95).`);
} finally {
  fs.rmSync(work, { recursive: true, force: true });    // only the folder this run made
}
