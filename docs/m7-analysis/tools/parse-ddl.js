'use strict';
// Parses ddl_raw.sql (output of extract-ddl.js) into CSV/JSON catalogs. Pure text processing.
const fs = require('fs'), path = require('path');
const [, , RAW, OUT] = process.argv;
const raw = fs.readFileSync(RAW, 'utf8');
const esc = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csv = (file, rows, cols) => { fs.writeFileSync(path.join(OUT, file), '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n')); console.log(file, rows.length); };
const uniq = (arr, key) => { const m = new Map(); for (const x of arr) if (!m.has(key(x))) m.set(key(x), x); return [...m.values()]; };

// tables + columns
const tables = [], columns = [];
for (const m of raw.matchAll(/CREATE TABLE "([^"]+)" \(([\s\S]*?)\)\s+(?:PCTFREE|TABLESPACE|LOGGING|NOLOGGING|STORAGE|ORGANIZATION|$)/g)) {
  const t = m[1]; const body = m[2]; let pos = 0;
  for (const c of body.matchAll(/"([^"]+)" ([A-Z0-9_]+(?:\([^)]*\))?)([^,"]*)/g)) {
    pos++; columns.push({ table: t, position: pos, column: c[1], type: c[2], not_null: /NOT NULL/.test(c[3]) ? 'Y' : '', default: (c[3].match(/DEFAULT\s+(.+?)(?:\s+NOT NULL|$)/) || [])[1] || '' });
  }
  tables.push({ table: t, n_columns: pos });
}
const T = uniq(tables, x => x.table), C = uniq(columns, x => x.table + '.' + x.column);

// constraints
const cons = [];
for (const m of raw.matchAll(/ALTER TABLE "([^"]+)" ADD\s+(?:CONSTRAINT "([^"]+)"\s+)?(PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK)\s*\(([^)]*)\)(?:\s*REFERENCES "([^"]+)"\s*\(([^)]*)\))?([^\n/]*)/g)) {
  cons.push({ table: m[1], name: m[2] || '', type: m[3], columns: m[4].replace(/"/g, '').replace(/\s+/g, ' ').trim(), ref_table: m[5] || '', ref_columns: (m[6] || '').replace(/"/g, '').trim(), options: (m[7] || '').replace(/USING INDEX.*$/, '').trim() });
}
const K = uniq(cons, x => x.table + '|' + x.name + '|' + x.type + '|' + x.columns);
// inline CHECK/NOT NULL in CREATE TABLE are in columns.not_null

// indexes
const idx = [];
for (const m of raw.matchAll(/CREATE (UNIQUE )?INDEX "([^"]+)" ON "([^"]+)" \(([^)]*)\)/g)) idx.push({ index: m[2], table: m[3], unique: m[1] ? 'Y' : '', columns: m[4].replace(/"/g, '').replace(/\s+/g, ' ').trim() });
const I = uniq(idx, x => x.index);

// views
const views = [];
for (const m of raw.matchAll(/CREATE (?:FORCE )?VIEW "([^"]+)" \(([^)]*)\)\s+AS\s*([\s\S]*?)\n\//g)) views.push({ view: m[1], columns: m[2].replace(/"/g, '').trim(), sql: m[3].replace(/\s+/g, ' ').trim().slice(0, 4000) });
const V = uniq(views, x => x.view);

// triggers
const trig = [];
for (const m of raw.matchAll(/CREATE FORMAT92TRIG\s*[\s\S]{0,6}?TRIGGER\s+"?([A-Z0-9_$#]+)"?\s+((?:BEFORE|AFTER|INSTEAD OF))\s+([\s\S]*?)\s+ON\s+"?([A-Z0-9_$#]+)"?\s*([\s\S]*?)\n\/\n/g)) {
  const body = m[5].replace(/^[\s\S]*?(?=REFERENCING|FOR EACH|BEGIN|DECLARE)/, '');
  const msgs = [...body.matchAll(/RAISE_APPLICATION_ERROR\s*\(\s*(-?\d+)\s*,\s*'([^']*)'/g)].map(x => x[1] + ': ' + x[2].trim());
  trig.push({ trigger: m[1], timing: m[2], event: m[3].replace(/\s+/g, ' ').trim(), table: m[4], row_level: /FOR EACH ROW/.test(body) ? 'Y' : '', errors: msgs.join(' | '),
    body: body.replace(/[\u0000-\u0008\u000e-\u001f‎ے]/g, '').trim().slice(0, 6000) });
}
const G = uniq(trig, x => x.trigger);

// stored procedures, functions, packages (exp record "CREATE FORMAT71 <KIND> "NAME"")
const progs = [];
for (const m of raw.matchAll(/CREATE FORMAT71 (PROCEDURE|FUNCTION|PACKAGE BODY|PACKAGE) "([^"]+)"[^\n]*\n([\s\S]*?)\n\/\n/g)) {
  const src = m[3].replace(/^[^C]{0,4}CREATE .?(?=PROCEDURE|FUNCTION|PACKAGE)/i, 'CREATE ').replace(/[‎ے]/g, '').trim();
  const tablesUsed = [...new Set([...src.toUpperCase().matchAll(/\b(?:FROM|INTO|UPDATE|JOIN|DELETE\s+FROM)\s+([A-Z_][A-Z0-9_]*)/g)].map(x => x[1]))].filter(t => !['DUAL', 'SELECT'].includes(t));
  progs.push({ kind: m[1], name: m[2], lines: src.split('\n').length, dynamic_sql: /EXECUTE\s+IMMEDIATE/i.test(src) ? 'Y' : '', writes: /\b(INSERT|UPDATE|DELETE)\b/i.test(src) ? 'Y' : '', tables: tablesUsed.join(' '), src });
}
const Pr = uniq(progs, x => x.kind + x.name);

// sequences, comments
const seq = uniq([...raw.matchAll(/CREATE SEQUENCE "([^"]+)"([^\n]*)/g)].map(m => ({ sequence: m[1], options: m[2].trim() })), x => x.sequence);
const com = uniq([...raw.matchAll(/COMMENT ON (TABLE|COLUMN) "([^"]+)"(?:\."([^"]+)")? IS\s+'([^']*)'/g)].map(m => ({ kind: m[1], table: m[2], column: m[3] || '', comment: m[4] })), x => x.table + '.' + x.column);

fs.mkdirSync(OUT, { recursive: true });
csv('ora_tables.csv', T, ['table', 'n_columns']);
csv('ora_columns.csv', C, ['table', 'position', 'column', 'type', 'not_null', 'default']);
csv('ora_constraints.csv', K, ['table', 'name', 'type', 'columns', 'ref_table', 'ref_columns', 'options']);
csv('ora_indexes.csv', I, ['index', 'table', 'unique', 'columns']);
csv('ora_views.csv', V, ['view', 'columns', 'sql']);
csv('ora_triggers.csv', G.map(({ body, ...r }) => r), ['trigger', 'timing', 'event', 'table', 'row_level', 'errors']);
fs.writeFileSync(path.join(OUT, 'ora_triggers_source.sql'), G.map(g => `-- ${g.trigger}: ${g.timing} ${g.event} ON ${g.table}\n${g.body}\n/`).join('\n\n'));
csv('ora_programs.csv', Pr.map(({ src, ...r }) => r), ['kind', 'name', 'lines', 'dynamic_sql', 'writes', 'tables']);
fs.writeFileSync(path.join(OUT, 'ora_programs_source.sql'), Pr.map(p => `-- ${p.kind} ${p.name}\n${p.src}\n/`).join('\n\n'));
csv('ora_sequences.csv', seq, ['sequence', 'options']);
csv('ora_comments.csv', com, ['kind', 'table', 'column', 'comment']);
const byType = K.reduce((a, k) => (a[k.type] = (a[k.type] || 0) + 1, a), {});
console.log('constraints by type', byType);
