'use strict';
// Read-only: pull the readable SQL / PL-SQL text fragments out of a compiled Forms 6i .fmx (bytes are only read).
// Keeps runs that look like code (SQL keywords, :BLOCK.ITEM references, built-ins). Skips Arabic UI labels.
const fs = require('fs'), path = require('path');
const [, , FMX, OUT] = process.argv;
const buf = fs.readFileSync(FMX);
const dec = new TextDecoder('windows-1256');
const ok = b => (b >= 0x20 && b <= 0x7e) || b === 9 || b === 10 || b === 13 || b >= 0xc0;
const runs = []; let st = -1;
for (let i = 0; i <= buf.length; i++) {
  const b = i < buf.length ? buf[i] : 0;
  if (ok(b)) { if (st < 0) st = i; } else if (st >= 0) { if (i - st >= 14) runs.push({ at: st, s: dec.decode(buf.subarray(st, i)).replace(/\r/g, '') }); st = -1; }
}
const CODE = /(\bINSERT\s+INTO\b|\bUPDATE\b[\s\S]{0,40}\bSET\b|\bDELETE\s+FROM\b|\bSELECT\b[\s\S]{0,200}\bFROM\b|:[A-Z_]+\.[A-Z_0-9]+|\bIF\b[\s\S]{0,80}\bTHEN\b|\bGO_BLOCK\b|\bCOMMIT_FORM\b|\bRAISE\b|\bFOR\s+\w+\s+IN\b|\bLOOP\b|\bEXECUTE_QUERY\b|\bMESSAGE\s*\(|:=)/i;
const keep = runs.filter(r => CODE.test(r.s) && !/^[؀-ۿ\s]+$/.test(r.s));
fs.mkdirSync(OUT, { recursive: true });
const name = path.basename(FMX).replace(/\.[^.]+$/, '');
fs.writeFileSync(path.join(OUT, name + '.code.txt'), keep.map(r => `--- @${r.at}\n${r.s.trim()}`).join('\n\n'));
console.log(name, 'runs', runs.length, 'code-like', keep.length, 'chars', keep.reduce((a, r) => a + r.s.length, 0));
