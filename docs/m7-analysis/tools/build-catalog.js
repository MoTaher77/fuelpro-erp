'use strict';
// Builds the forms/reports catalog CSV + JSON from modules_scan.json (output of scan-binaries.js). Read-only on inputs.
const fs = require('fs'), path = require('path');
const D = process.argv[2];
const scan = JSON.parse(fs.readFileSync(path.join(D, 'modules_scan.json'), 'utf8'));
const esc = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csv = (file, rows, cols) => { fs.writeFileSync(path.join(D, file), '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n')); console.log(file, rows.length); };
const clean = l => !/[À-ÿے]|[!"#$%&'()*+<>@\\^`{|}~]{1}.{0,2}[!"#$%&'()*+<>@\\^`{|}~]/.test(l) && /[ء-ي]{2,}/.test(l);
const isMsg = l => /(يجب|لا يمكن|لايمكن|خطا|خطأ|خطاء|تجاوز|غير موجود|غير متوفر|ليس لديك|لا يوجد|لا توجد|تم الحفظ|هل تريد|اكبر من|أكبر من|اقل من|أقل من)/.test(l);
const isTitle = l => /^\s*(شـ*ا*ـ*شـ*ة|شاشه|شاشة)/.test(l) || /^ ?(تقرير|كشف)/.test(l);
const menuCalls = new Set(); for (const r of scan) if (/^(MAIN_PROGRAM|MAIN_MENU)/i.test(r.file)) r.calls.forEach(c => menuCalls.add(c));
const tableSet = new Set(JSON.parse(JSON.stringify(scan)).flatMap(r => r.tables));

const forms = scan.filter(r => r.kind === 'form').map(r => {
  const base = r.file.replace(/\.[^.]+$/, '').replace(/[‎‪-‮‏‬‫]/g, '').trim();
  const labels = r.labels.filter(clean);
  const title = labels.find(l => isTitle(l) && !/^ ?(كشف حساب|شاشة عمل اخرى|شاشه رقم)/.test(l.trim())) || '';
  const msgs = [...new Set(labels.filter(isMsg))];
  const real = r.calls.filter(c => !tableSet.has(c));   // module names that are not also table names
  return { form: base, file: r.file, bytes: r.bytes, compiled: r.mtime, title: title.replace(/\s+/g, ' ').trim(),
    in_main_menu: menuCalls.has(base.toUpperCase()) ? 'yes' : '', n_tables: r.tables.length, tables: r.tables.slice(0, 25).join(' '),
    writes_insert: r.insert.join(' '), writes_update: r.update.join(' '), writes_delete: r.delete.join(' '),
    calls_modules: real.join(' '), builtins: r.builtins.join(' '), n_messages: msgs.length, messages: msgs.slice(0, 40).join(' | '),
    sample_labels: labels.filter(l => !isMsg(l)).slice(0, 40).join(' | ') };
}).sort((a, b) => a.form.localeCompare(b.form));
csv('forms_catalog.csv', forms, Object.keys(forms[0]));
fs.writeFileSync(path.join(D, 'forms_catalog.json'), JSON.stringify(forms, null, 1));

const reps = scan.filter(r => r.kind === 'rdf' || r.kind === 'rep').map(r => ({ report: r.file.replace(/\.[^.]+$/, ''), kind: r.kind, bytes: r.bytes, compiled: r.mtime,
  title: (r.labels.filter(clean).find(isTitle) || r.labels.filter(clean)[0] || '').replace(/\s+/g, ' ').trim().slice(0, 80), tables: r.tables.slice(0, 15).join(' ') }));
// one row per report name (RDF source + REP compiled), keep the RDF title when present
const byName = new Map();
for (const r of reps) { const k = r.report.toUpperCase(); const o = byName.get(k) || { report: r.report, has_rdf: '', has_rep: '', bytes: 0, compiled: '', title: '', tables: '' };
  o['has_' + r.kind] = 'yes'; if (!o.title && r.title) o.title = r.title; if (!o.tables && r.tables) o.tables = r.tables; if (r.compiled > o.compiled) o.compiled = r.compiled; o.bytes = Math.max(o.bytes, r.bytes); byName.set(k, o); }
csv('reports_files_catalog.csv', [...byName.values()].sort((a, b) => a.report.localeCompare(b.report)), ['report', 'has_rdf', 'has_rep', 'bytes', 'compiled', 'title', 'tables']);
