'use strict';
// Read-only export of NON-SENSITIVE metadata from the local SQLite copy of the M7/MAS Oracle export.
// Opens the file readOnly. Never touches customer names, balances, amounts, passwords.
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs'), path = require('path');
const SRC = process.argv[2];
const OUT = process.argv[3];
const db = new DatabaseSync(SRC, { readOnly: true });
fs.mkdirSync(OUT, { recursive: true });

const esc = v => { if (v === null || v === undefined) return ''; const s = String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csv = (file, rows, cols) => {
  cols = cols || (rows[0] ? Object.keys(rows[0]) : []);
  fs.writeFileSync(path.join(OUT, file), '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n'));
  console.log(file, rows.length);
};
const all = (sql, ...a) => db.prepare(sql).all(...a);

// 1. tables: name, rows, columns, oracle type codes (from the converter's own catalogue), dictionary names
const sysTab = new Map(all('SELECT STID, STNA, STNE, STDET, STPK FROM SYS_TAB').map(r => [String(r.STNA).toUpperCase(), r]));
const tabs = all("SELECT name, rows, columns, types FROM _tables ORDER BY name").map(t => {
  const d = sysTab.get(t.name.toUpperCase()) || {};
  const kind = /_(BAK2?|TMP|CPY|ARC|END|OST|PER)$/.test(t.name) ? t.name.replace(/^.*_/, '') : '';
  return { table: t.name, rows: t.rows, n_columns: t.columns ? t.columns.split(',').length : 0, columns: t.columns, oracle_type_codes: t.types,
    dict_id: d.STID, dict_desc: d.STDET, dict_pk: d.STPK, variant: kind };
});
csv('db_tables.csv', tabs);

// 2. per-column list
const cols = [];
for (const t of tabs) {
  const info = all(`PRAGMA table_info("${t.table}")`);
  const codes = (t.oracle_type_codes || '').split(',');
  info.forEach((c, i) => cols.push({ table: t.table, position: i + 1, column: c.name, sqlite_type: c.type, oracle_type_code: codes[i] || '' }));
}
csv('db_columns.csv', cols);

// 3. system data dictionary (field list maintained by the application itself)
csv('sys_tab.csv', all('SELECT STID, STNA, STNE, STDET, STST, STPK FROM SYS_TAB ORDER BY STID'));
csv('sys_tab_f.csv', all('SELECT f.STID, t.STNA table_name, f.TFID, f.TFNA, f.TFIN, f.TFTY, f.TFST, f.TFUP, f.INBK FROM SYS_TAB_F f LEFT JOIN SYS_TAB t ON t.STID=f.STID ORDER BY f.STID, f.TFID'));

// 4. screens (registry) + form names
csv('screens_registry.csv', all(`SELECT m.STID system, m.SSID, m.SSIN title, m.SSFN file_name, m.SSTY type, m.SSPR, m.SSCP, m.SSCS, m.SSBR branch_flag, m.SSYR year_flag, m.SSCK, m.SSST status, m.SSSP, m.SSVR version, m.SSLV level, m.SSLD loaded
  FROM SYS_SCR_M m ORDER BY m.SSID`));
csv('sys_scr_all_forms.csv', all('SELECT SSID, SSNA, SSNE FROM SYS_SCR ORDER BY SSID'));

// 5. menus
csv('menus_main.csv', all('SELECT SMMID, SMMNA, SMMIN, SMMTY, SMMOR, SMMNAD, SMMST, SMMF FROM SYS_MNU_M ORDER BY SMMOR'));
csv('menus_items.csv', all(`SELECT d.SMMID, m.SMMNA menu, d.SMDID, d.SMDBN, d.SSID, d.SMDNA item, d.SMDST status, d.STID
  FROM SYS_MNU_D d LEFT JOIN SYS_MNU_M m ON m.SMMID=d.SMMID ORDER BY d.SMMID, d.SMDID`));

// 6. reports
csv('reports_registry.csv', all('SELECT STID system, SRID, SMST module, SSFN report_file, SRCD title, SRTY type, SRCP, SRTL, SRHD, SRSG, SRSP, SRLD loaded, DSCR description FROM SYS_REP_M ORDER BY SRID'));
csv('reports_parameters.csv', all('SELECT SRID, SRNO, SRPF, SRPR param, SRST, SPRT, SRPS, SRPC operator, SRTT, SRARC, SRFF, SRFFN, SRMIN FROM SYS_REP_D ORDER BY SRID, SRNO'));

// 7. reference / lookup tables (no personal data)
const look = { BIL_KIN: 'bill_kinds', BON_KIN: 'voucher_kinds', ACC_KIN: 'account_kinds', ACC_GRO: 'account_groups', ACC_TYP: 'account_types',
  IMP_TYP: 'import_types', LCS_TYP: 'lc_types', UNI_KIN: 'unit_kinds', STO_MOV_K: 'stock_move_kinds', FIELD_TYP: 'field_types', SYS_TYP: 'systems', EXL_TYP_M: 'excel_types' };
for (const [t, f] of Object.entries(look)) { try { csv('lookup_' + f + '.csv', all(`SELECT * FROM "${t}"`)); } catch (e) { console.log('skip', t, e.message); } }
csv('number_series.csv', all('SELECT SRID, STID, SRNA, SRLE length, SRFO prefix, STCO1, STCO2 FROM SYS_REF ORDER BY CAST(SRID AS INTEGER)'));
csv('control_accounts.csv', all('SELECT SSID, SSACID, SSACNO, SSACNA FROM SYS_SET ORDER BY SSID'));
csv('alerts.csv', all('SELECT SAID, SANA, DAY_NO, SAST FROM SYS_ALR'));
csv('updates_history.csv', all('SELECT SUID update_no, SUDO date, SURE FROM SYS_UPD ORDER BY SUID'));

// 8. users & permissions: ids and counts only (no names, no passwords)
csv('users_privileges_count.csv', all(`SELECT u.SUST status, u.SUAC active, (SELECT COUNT(*) FROM USE_PRI p WHERE p.SUID=u.SUID) n_privileges FROM SYS_USR u ORDER BY u.SUID`).map((r, i) => ({ user_ref: 'U' + (i + 1), ...r })));
csv('privileges_by_id.csv', all('SELECT PRID, COUNT(*) n_users FROM USE_PRI GROUP BY PRID ORDER BY PRID'));
console.log('done');
