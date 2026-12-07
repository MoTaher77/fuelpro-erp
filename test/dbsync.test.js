'use strict';
/* 0.62.0 (KI-42, ADR-59): how hard a commit is pushed to the disk.
   With WAL, synchronous=NORMAL keeps the file consistent after a power cut, but the last commits that were answered can be gone — a sale the
   cashier saw «saved» before the lights went out. FULL syncs the log on every commit. The default is FULL; DB_SYNC=normal is the way back for a
   disk where it is measured to cost too much (scripts/bench-sync.js). Anything else — a typo — is FULL: a durability setting never gets weaker by accident. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src/db');
const { DatabaseSync } = require('node:sqlite');

/* the Artifact edition's page engine (sql.js, `npm run test:artifact`) drops these pragmas on purpose (web/shims/sqlite-sqljs.js): nothing to prove there */
const hasSync = (() => { const d = new DatabaseSync(':memory:'); d.exec('PRAGMA synchronous=NORMAL'); const v = d.prepare('PRAGMA synchronous').get().synchronous; d.close(); return v === 1; })();
const skip = hasSync ? false : 'this SQLite engine has no synchronous setting (sql.js in the Artifact edition)';

const LEVEL = { off: 0, normal: 1, full: 2, extra: 3 };
let dir;
test.before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-sync-')); });
test.after(() => { fs.rmSync(dir, { recursive: true, force: true }); });
let n = 0;
function level(sync, env) {
  const saved = process.env.DB_SYNC;
  if (env === undefined) delete process.env.DB_SYNC; else process.env.DB_SYNC = env;
  try {
    const db = sync === undefined ? openDb(path.join(dir, `d${++n}.db`)) : openDb(path.join(dir, `d${++n}.db`), sync);
    const v = db.prepare('PRAGMA synchronous').get().synchronous; db.close(); return v;
  } finally { if (saved === undefined) delete process.env.DB_SYNC; else process.env.DB_SYNC = saved; }
}

test('the default is FULL: a commit that was answered is on the disk', { skip }, () => {
  assert.equal(level(undefined, undefined), LEVEL.full);
});

test('DB_SYNC=normal (any case, with stray spaces) and the explicit argument choose NORMAL; full chooses FULL', { skip }, () => {
  assert.equal(level(undefined, 'normal'), LEVEL.normal);
  assert.equal(level(undefined, ' NORMAL '), LEVEL.normal);
  assert.equal(level('normal', undefined), LEVEL.normal);
  assert.equal(level(undefined, 'full'), LEVEL.full);
  assert.equal(level('FULL', 'normal'), LEVEL.full, 'the argument wins over the environment');
});

test('a typo, an empty value or «off» is never weaker than FULL', { skip }, () => {
  for (const v of ['nomral', '', 'off', 'OFF', '0', 'false', 'extra']) {
    assert.equal(level(undefined, v), LEVEL.full, `DB_SYNC=${JSON.stringify(v)}`);
    assert.equal(level(v, undefined), LEVEL.full, `openDb(…, ${JSON.stringify(v)})`);
  }
});

test('the rest of the opening is unchanged: WAL, foreign keys on, a busy timeout, and every migration applied', { skip }, () => {
  const db = openDb(path.join(dir, `d${++n}.db`), 'full');
  assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 5000);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, require('../src/db').MIGRATIONS.length);
  db.close();
});
