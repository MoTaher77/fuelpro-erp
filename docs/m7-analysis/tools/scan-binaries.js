'use strict';
// Read-only scan of compiled Oracle Forms 6i files (FMX/MMX) and Reports (RDF/REP).
// Reads bytes, extracts printable runs (ASCII + Windows-1256 Arabic), and matches them against
// the known table list and the list of module files. Nothing is executed, compiled or written back.
const fs = require('fs'), path = require('path');
const [, , GAS, TABLES_CSV, OUT] = process.argv;
fs.mkdirSync(OUT, { recursive: true });
const dec = new TextDecoder('windows-1256');

const tables = new Set(fs.readFileSync(TABLES_CSV, 'utf8').replace(/^﻿/, '').split('\n').slice(1).map(l => l.split(',')[0].toUpperCase()).filter(Boolean));
const listFiles = (dir, re) => { try { return fs.readdirSync(dir).filter(f => re.test(f)).map(f => path.join(dir, f)); } catch { return []; } };
const fmx = listFiles(GAS, /\.fmx$/i);
const mmx = listFiles(GAS, /\.mmx$/i);
const reports = [...listFiles(path.join(GAS, 'REPORT'), /\.(rdf|rep)$/i), ...listFiles(path.join(GAS, 'REPORT_M'), /\.(rdf|rep)$/i), ...listFiles(GAS, /\.(rdf|rep)$/i)];
const moduleNames = new Set([...fmx, ...listFiles(path.join(GAS, 'REPORT'), /\.(rdf|rep|fmx)$/i), ...listFiles(path.join(GAS, 'REPORT_M'), /\.(rdf|rep)$/i)]
  .map(f => path.basename(f).replace(/\.[^.]+$/, '').toUpperCase()));

function runs(buf) {
  // printable bytes: 0x20-0x7E, tab, and the cp1256 Arabic range 0x80-0xFF (excluding a few controls)
  const out = []; let start = -1;
  for (let i = 0; i <= buf.length; i++) {
    const b = i < buf.length ? buf[i] : 0;
    const ok = (b >= 0x20 && b <= 0x7e) || b === 9 || (b >= 0xc1 && b <= 0xff) || b === 0xa1 || b === 0xba || b === 0xbf || b === 0x8e || b === 0x81 || b === 0x8d || b === 0x90 || b === 0x98;
    if (ok) { if (start < 0) start = i; } else if (start >= 0) { if (i - start >= 4) out.push(dec.decode(buf.subarray(start, i))); start = -1; }
  }
  return out;
}
const esc = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csv = (file, rows, cols) => { fs.writeFileSync(path.join(OUT, file), '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n')); console.log(file, rows.length); };

const arabic = s => /[؀-ۿ]/.test(s);
const idents = s => (s.toUpperCase().match(/[A-Z][A-Z0-9_$#]{2,29}/g) || []);
const sqlVerb = /\b(INSERT\s+INTO|UPDATE\s+[A-Z_]+\s+SET|DELETE\s+FROM|SELECT\b|COMMIT|ROLLBACK|CALL_FORM|OPEN_FORM|NEW_FORM|RUN_PRODUCT|HOST\s*\(|EXECUTE_QUERY|COMMIT_FORM|DO_KEY)/i;

function analyse(file, kind) {
  const buf = fs.readFileSync(file);
  const rs = runs(buf);
  const tbl = new Map(), calls = new Set(), labels = new Set(), dml = { INSERT: new Set(), UPDATE: new Set(), DELETE: new Set() }, builtins = new Set();
  for (const s of rs) {
    for (const id of idents(s)) { if (tables.has(id)) tbl.set(id, (tbl.get(id) || 0) + 1); if (moduleNames.has(id) && id !== path.basename(file).replace(/\.[^.]+$/, '').toUpperCase()) calls.add(id); }
    let m; const re = /\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+([A-Z_][A-Z0-9_]*)/gi;
    while ((m = re.exec(s))) { const t = m[2].toUpperCase(); if (tables.has(t)) dml[m[1].split(/\s/)[0].toUpperCase()].add(t); }
    for (const b of ['CALL_FORM', 'OPEN_FORM', 'NEW_FORM', 'RUN_PRODUCT', 'HOST', 'COMMIT_FORM', 'EXECUTE_QUERY', 'SHOW_LOV', 'GO_BLOCK', 'SET_ITEM_PROPERTY', 'MESSAGE', 'SHOW_ALERT', 'FORMS_DDL', 'TEXT_IO', 'OLE2', 'DDE']) if (new RegExp('\\b' + b + '\\b', 'i').test(s)) builtins.add(b);
    if (arabic(s)) { const t = s.trim().replace(/\s+/g, ' '); if (t.length >= 3 && t.length <= 80) labels.add(t); }
  }
  return { file: path.basename(file), kind, bytes: buf.length, mtime: fs.statSync(file).mtime.toISOString().slice(0, 10),
    tables: [...tbl.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t), calls: [...calls].sort(),
    insert: [...dml.INSERT], update: [...dml.UPDATE], delete: [...dml.DELETE], builtins: [...builtins].sort(), labels: [...labels] };
}

const res = [];
for (const f of fmx) res.push(analyse(f, 'form'));
for (const f of mmx) res.push(analyse(f, 'menu'));
for (const f of reports) res.push(analyse(f, path.extname(f).slice(1).toLowerCase()));
fs.writeFileSync(path.join(OUT, 'modules_scan.json'), JSON.stringify(res, null, 1));
csv('modules_scan.csv', res.map(r => ({ ...r, n_tables: r.tables.length, tables: r.tables.join(' '), calls: r.calls.join(' '), insert: r.insert.join(' '), update: r.update.join(' '), delete: r.delete.join(' '), builtins: r.builtins.join(' '), first_labels: r.labels.slice(0, 12).join(' | ') })),
  ['file', 'kind', 'bytes', 'mtime', 'n_tables', 'tables', 'insert', 'update', 'delete', 'calls', 'builtins', 'first_labels']);
// table -> modules
const t2m = new Map(); for (const r of res) for (const t of r.tables) { if (!t2m.has(t)) t2m.set(t, []); t2m.get(t).push(r.file); }
csv('table_usage.csv', [...t2m.entries()].sort((a, b) => b[1].length - a[1].length).map(([t, ms]) => ({ table: t, n_modules: ms.length, forms: ms.filter(m => /fmx$/i.test(m)).join(' '), reports: ms.filter(m => /(rdf|rep)$/i.test(m)).length })), ['table', 'n_modules', 'forms', 'reports']);
console.log('forms', fmx.length, 'menus', mmx.length, 'reports', reports.length);
