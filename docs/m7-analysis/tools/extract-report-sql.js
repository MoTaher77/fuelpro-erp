'use strict';
// Read-only: print every SELECT ... FROM statement and every PL/SQL formula found as readable text inside a Reports 6i file (.rdf/.rep).
const fs = require('fs'), path = require('path');
const [, , FILE, OUT] = process.argv;
const buf = fs.readFileSync(FILE), dec = new TextDecoder('windows-1256');
const ok = b => (b >= 0x20 && b <= 0x7e) || b === 9 || b === 10 || b === 13 || b >= 0xc0;
const runs = []; let st = -1;
for (let i = 0; i <= buf.length; i++) { const b = i < buf.length ? buf[i] : 0; if (ok(b)) { if (st < 0) st = i; } else if (st >= 0) { if (i - st >= 20) runs.push(dec.decode(buf.subarray(st, i)).replace(/\r/g, '')); st = -1; } }
const keep = runs.filter(s => /\bSELECT\b[\s\S]*\bFROM\b/i.test(s) || /function\s+\w+\s+return|\bbegin\b[\s\S]*\bend\b/i.test(s));
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, path.basename(FILE).replace(/\.[^.]+$/, '') + '.sql.txt'), [...new Set(keep)].join('\n\n-----\n\n'));
console.log(path.basename(FILE), keep.length);
