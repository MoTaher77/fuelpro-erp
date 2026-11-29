'use strict';
// Read-only DDL extraction from an Oracle "exp" dump file (.DMP). Never runs imp, never connects to Oracle.
// exp keeps DDL as text records (2-byte length + text) between binary row data. We start ONLY at DDL
// keywords and stop at the end of the statement, so table rows (names, amounts) are never copied.
// Procedural sources (triggers, procedures, functions, packages, views) are stored in chunks; chunks are
// joined across tiny length-prefix gaps until the next record that is not code. Credentials are redacted.
const fs = require('fs'), path = require('path');
const [, , DMP, OUT] = process.argv;
fs.mkdirSync(OUT, { recursive: true });
const buf = fs.readFileSync(DMP);
const dec = new TextDecoder('windows-1256');
const printable = b => (b >= 0x20 && b <= 0x7e) || b === 9 || b === 10 || b === 13 || b >= 0xc0;

const START = /CREATE FORMAT71 |CREATE (?:UNIQUE )?INDEX |CREATE TABLE |CREATE SEQUENCE |CREATE (?:PUBLIC )?SYNONYM |CREATE (?:FORCE )?VIEW |CREATE FORMAT92TRIG|CREATE (?:OR REPLACE )?(?:PROCEDURE|FUNCTION|PACKAGE BODY|PACKAGE|TRIGGER) |ALTER TABLE |COMMENT ON |GRANT [A-Z]/g;
const PROC = /^(CREATE FORMAT71 |CREATE (?:FORCE )?VIEW|CREATE FORMAT92TRIG|CREATE (?:OR REPLACE )?(?:PROCEDURE|FUNCTION|PACKAGE BODY|PACKAGE|TRIGGER))/;
const STOP = /^(TABLE "|INSERT INTO|ANALSTATS|ENDTABLE|ENDPROC|EXIT|CONNECT |BEGIN  |CREATE |ALTER |COMMENT ON|GRANT |METRIC|EXP|TRIGGERS|PROCACTION)/;

// scan as latin1 (1 byte = 1 char) to find keyword byte offsets
const lat = buf.toString('latin1');
const readRun = (i) => { let j = i; while (j < buf.length && printable(buf[j])) j++; return j; };
const out = []; let m; START.lastIndex = 0; let lastEnd = 0;
while ((m = START.exec(lat))) {
  const s = m.index; if (s < lastEnd) continue;
  let e = readRun(s); let text = dec.decode(buf.subarray(s, e));
  if (PROC.test(text)) {
    // follow code chunks separated by short length prefixes (<= 4 bytes)
    for (let guard = 0; guard < 5000; guard++) {
      let k = e; while (k < buf.length && !printable(buf[k]) && k - e <= 4) k++;
      if (k - e > 4 || k >= buf.length) break;
      const e2 = readRun(k); const chunk = dec.decode(buf.subarray(k, e2));
      const headerOnly = /^CREATE FORMAT(?:71|92TRIG)[^\n]*\n[^\n]{0,4}$/.test(text);   // FORMAT71 sources begin with their own "CREATE"
      if (STOP.test(chunk.trimStart()) && !(headerOnly && /^CREATE /.test(chunk))) break;
      // the record length byte of the next chunk sits right after the line break when it is printable: drop it
      text = text.replace(/\n[^\n]$/, '\n') + chunk; e = e2;
    }
  }
  lastEnd = e; START.lastIndex = e;
  out.push({ at: s, text: text.replace(/\r/g, '').trim() });
}
const redact = s => s
  .replace(/IDENTIFIED\s+BY\s+VALUES\s+'[^']*'/gi, "IDENTIFIED BY VALUES '<redacted>'")
  .replace(/IDENTIFIED\s+BY\s+("[^"]*"|\S+)/gi, 'IDENTIFIED BY <redacted>')
  .replace(/\b[A-Za-z0-9_$#]{1,30}\/[^\s@'"]{1,30}@[A-Za-z0-9_.]{1,40}\b/g, '<user>/<redacted>@<db>');
const stmts = out.map(o => ({ ...o, text: redact(o.text) }));
fs.writeFileSync(path.join(OUT, 'ddl_raw.sql'), stmts.map(s => `-- @offset ${s.at}\n${s.text}\n/`).join('\n\n'));
const kind = t => (t.match(/^(CREATE FORMAT71 (?:PROCEDURE|FUNCTION|PACKAGE BODY|PACKAGE)|CREATE (?:UNIQUE )?INDEX|CREATE TABLE|CREATE SEQUENCE|CREATE (?:PUBLIC )?SYNONYM|CREATE (?:FORCE )?VIEW|CREATE FORMAT92TRIG|CREATE (?:OR REPLACE )?(?:PROCEDURE|FUNCTION|PACKAGE BODY|PACKAGE|TRIGGER)|ALTER TABLE|COMMENT ON|GRANT)/) || ['OTHER'])[0].replace('CREATE OR REPLACE', 'CREATE');
const counts = {}; for (const s of stmts) { const k = kind(s.text); counts[k] = (counts[k] || 0) + 1; }
fs.writeFileSync(path.join(OUT, 'ddl_counts.json'), JSON.stringify({ file: path.basename(DMP), bytes: buf.length, export_version: (lat.match(/EXPORT:V[\d.]+/) || [''])[0], counts }, null, 1));
console.log(path.basename(DMP), counts);
