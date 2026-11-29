// @ts-check
'use strict';
/* UI guard (docs/UI-AUDIT.md): fails when the screen look drifts from the design tokens or the dictionary.
   Rules
   1. colour     — a hex / rgb() / hsl() colour written outside a token block (:root and its dark-theme twins) in screen CSS
   2. physical   — margin-left/right, padding-left/right, left:/right:, border-left/right, float, text-align:left/right in screen CSS
   3. font-size  — a size outside the scale 13 / 15 / 17 / 20 / 24 / 30 px (or var(--fs-*)) in screen CSS
   4. arabic     — Arabic text in code outside the dictionaries (only NEW occurrences fail: legacy counts are frozen in
                   scripts/ui-lint-baseline.json and may only go down)
   5. i18n       — a dictionary entry without all three languages, or a T('key') with no entry
   6. tokens     — the token blocks of public/app.css and v2/packages/ui/src/style.css differ
   7. spacing    — a gap / padding / margin between 3 and 48 px that is not 4 / 8 / 12 / 16 / 24 / 32 / 48 (1–2 px hairline
                   nudges and larger layout offsets such as the phone bar's clearance are geometry, not rhythm)
   8. radius     — a corner radius in px that is not 8 / 12 / 99
   9. motion     — an animation or transition longer than 300 ms (loops that never end — skeleton shimmer, live pulse,
                   spinners, background drift — and the toast's own countdown bar are not motion between states)
  10. motion-prop — a transition or a @keyframes step that moves anything but transform / opacity (no width, height, colour…:
                   the browser then repaints on every frame instead of only compositing)
  11. font-family — a face named anywhere but the font tokens (--font, --text, --title) and @font-face (ADR-43)
  12. italic     — italic outside a document title (the M7 statements use it for the title only)
  13. font-file  — a licensed (Microsoft / Monotype …) font file in the repository, or an open one without its LICENSE file
  14. motion-file — @keyframes outside public/motion.css, or v2's verbatim copy of it differs
  15. print-colour — a printed colour outside the printed palette (black, white, greys, and the house emerald / gold / ivory)
   Screen CSS = public/app.css and v2/packages/ui/src/style.css, minus `@media print` blocks. Printed documents (print.css)
   follow docs/PRINT-CHECKLIST.md (pt sizes, physical page boxes) and are checked by scripts/print-check.js.
   Usage: node scripts/ui-lint.js [--json] [--update-baseline]   exit 1 on any violation */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SCREEN_CSS = ['public/app.css', 'v2/packages/ui/src/style.css', ...(fs.existsSync(path.join(ROOT, 'public/motion.css')) ? ['public/motion.css'] : [])];
const PRINT_CSS = ['public/print.css', 'v2/packages/ui/src/print.css'];
const SCALE = new Set([13, 15, 17, 20, 24, 30]);
const out = [];
const add = (rule, file, line, msg) => out.push({ rule, file, line, msg });

/* ---- CSS helpers ---- */
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
/** [start, end) ranges of blocks whose prelude matches `re` (e.g. @media print, :root) */
function blocks(css, re) {
  const ranges = [];
  for (const m of css.matchAll(re)) {
    let i = css.indexOf('{', m.index), depth = 0, j = i;
    for (; j < css.length; j++) { if (css[j] === '{') depth++; else if (css[j] === '}' && --depth === 0) break; }
    ranges.push([m.index, j + 1]);
  }
  return ranges;
}
const inAny = (ranges, i) => ranges.some(([a, b]) => i >= a && i < b);
const lineOf = (s, i) => s.slice(0, i).split('\n').length;
/** the token declarations (--name: value) of the token blocks, keyed by block kind */
function tokens(css) {
  const res = {};
  for (const [kind, re] of [['light', /(^|\n)\s*:root\s*\{/g], ['dark-media', /:root:not\(\[data-theme=light\]\)\s*\{/g], ['dark', /:root\[data-theme=dark\]\s*\{/g]]) {
    for (const [a, b] of blocks(css, re)) {
      const body = css.slice(css.indexOf('{', a) + 1, b - 1);
      for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+?)\s*(?=;|$)/g)) (res[kind] ||= {})[m[1]] = m[2].replace(/\s+/g, ' ').trim();
    }
  }
  return res;
}

/* ---- 1–3: screen CSS ---- */
const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g;
const PHYS = /(?<![\w-])(?:margin-(?:left|right)|padding-(?:left|right)|border-(?:left|right)(?:-[a-z]+)?|border-(?:top|bottom)-(?:left|right)-radius|left|right|float)\s*:|text-align\s*:\s*(?:left|right)\b|clear\s*:\s*(?:left|right)\b/g;
for (const f of SCREEN_CSS) {
  const css = stripComments(read(f));
  const print = blocks(css, /@media\s+print\b/g);
  // token blocks: the :root sets and any rule that only declares custom properties (the palettes, e.g. [data-palette=…])
  const tok = [...blocks(css, /(^|\n)\s*:root\s*\{/g), ...blocks(css, /@media\s*\(prefers-color-scheme:\s*dark\)/g), ...blocks(css, /:root\[data-theme=dark\]\s*\{/g)];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = m[2].split(';').map((d) => d.trim()).filter(Boolean);
    if (decls.length && decls.every((d) => d.startsWith('--') || /^color-scheme\s*:/.test(d))) tok.push([m.index, m.index + m[0].length]);
  }
  for (const m of css.matchAll(COLOR)) if (!inAny(print, m.index) && !inAny(tok, m.index)) add('colour', f, lineOf(css, m.index), m[0] + '…');
  for (const m of css.matchAll(PHYS)) if (!inAny(print, m.index)) add('physical', f, lineOf(css, m.index), m[0]);
  for (const m of css.matchAll(/font(?:-size)?\s*:\s*([^;}]+)/g)) {
    if (inAny(print, m.index) || inAny(tok, m.index)) continue;
    const v = m[1];
    // font-size: every length; the `font` shorthand: only its size (the first length, before any /line-height)
    const sizes = [...v.matchAll(/(-?[\d.]+)(px|pt|rem|em)\b/g)].slice(0, m[0].startsWith('font:') ? 1 : undefined);
    for (const n of sizes) if (n[2] !== 'px' || !SCALE.has(Number(n[1]))) { add('font-size', f, lineOf(css, m.index), m[0].trim()); break; }
  }
}

/* ---- 7–8: spacing and radius scales (screen CSS) ---- */
const SPACE = new Set([4, 8, 12, 16, 24, 32, 48]), RADII = new Set([8, 12, 99]);
for (const f of SCREEN_CSS) {
  const css = stripComments(read(f)), print = blocks(css, /@media\s+print\b/g);
  for (const m of css.matchAll(/(?<![\w-])((?:gap|row-gap|column-gap|padding(?:-[a-z-]+)?|margin(?:-[a-z-]+)?)\s*):\s*([^;}]+)/g)) {
    if (inAny(print, m.index)) continue;
    for (const n of m[2].matchAll(/-?([\d.]+)px/g)) { const v = Number(n[1]); if (v > 2 && v <= 48 && !SPACE.has(v)) { add('spacing', f, lineOf(css, m.index), m[0].trim()); break; } }
  }
  for (const m of css.matchAll(/(border-(?:[a-z-]*-)?radius\s*):\s*([^;}]+)/g)) {
    if (inAny(print, m.index)) continue;
    for (const n of m[2].matchAll(/([\d.]+)px/g)) if (!RADII.has(Number(n[1]))) { add('radius', f, lineOf(css, m.index), m[0].trim()); break; }
  }
  for (const m of css.matchAll(/(?<![\w-])(animation|transition)(?:-duration)?\s*:\s*([^;}]+)/g)) {
    if (inAny(print, m.index) || /infinite|toast-bar/.test(m[2])) continue;
    for (const part of m[2].split(',')) { const t = /(?:^|\s)(\d*\.?\d+)(ms|s)\b/.exec(part); if (t && (t[2] === 's' ? Number(t[1]) * 1000 : Number(t[1])) > 300) { add('motion', f, lineOf(css, m.index), m[0].trim().slice(0, 80)); break; } }
  }
}

/* ---- 10–13: quiet motion, one face, italic for titles only, no licensed font files (ADR-43) ---- */
const MOVE_OK = new Set(['transform', 'opacity', 'visibility', 'translate', 'scale', 'rotate', 'none']);
function selectorAt(css, i) { const open = css.lastIndexOf('{', i), close = css.lastIndexOf('}', open); return css.slice(close + 1, open).trim(); }
for (const f of [...SCREEN_CSS, ...PRINT_CSS]) {
  const css = stripComments(read(f)), isPrint = PRINT_CSS.includes(f), print = isPrint ? [[0, css.length]] : blocks(css, /@media\s+print\b/g);
  const faces = blocks(css, /@font-face\s*\{/g), frames = blocks(css, /@keyframes\s+[\w-]+\s*\{/g);
  if (!isPrint) {
    for (const m of css.matchAll(/(?<![\w-])transition(?:-property)?\s*:\s*([^;}]+)/g)) {
      if (inAny(print, m.index)) continue;
      for (const part of m[1].split(/,(?![^(]*\))/)) {
        const first = part.replace(/!important/, '').trim().split(/\s+/)[0];
        const prop = /^[\d.]+m?s$|^var\(|^cubic|^ease|^linear|^step/.test(first) ? 'all' : first;
        if (!MOVE_OK.has(prop)) { add('motion-prop', f, lineOf(css, m.index), m[0].trim().slice(0, 90)); break; }
      }
    }
    for (const [a, b] of frames) {
      const body = css.slice(css.indexOf('{', a) + 1, b - 1), bad = [...body.matchAll(/(?<![\w-])([a-z-]+)\s*:/g)].map((x) => x[1]).filter((p) => !MOVE_OK.has(p));
      if (bad.length) add('motion-prop', f, lineOf(css, a), css.slice(a, css.indexOf('{', a)).trim() + ' animates ' + [...new Set(bad)].join(', '));
    }
  }
  for (const m of css.matchAll(/(?<![\w-])font-family\s*:\s*([^;}]+)/g)) {
    if (inAny(faces, m.index)) continue;
    if (!/^(var\(--(font|text|title)\)|inherit|initial|unset)\s*(!important)?$/.test(m[1].trim())) add('font-family', f, lineOf(css, m.index), m[0].trim().slice(0, 90));
  }
  for (const m of css.matchAll(/(?<![\w-])font\s*:\s*([^;}]+)/g)) {
    if (inAny(faces, m.index)) continue;
    if (!/(var\(--(font|text|title)\)|inherit)\s*(!important)?$/.test(m[1].trim())) add('font-family', f, lineOf(css, m.index), m[0].trim().slice(0, 90));
  }
  for (const m of css.matchAll(/(?<![\w-])(font-style\s*:\s*italic|font\s*:[^;}]*\bitalic\b)/g)) {
    if (inAny(faces, m.index)) continue;
    if (!/title/.test(selectorAt(css, m.index))) add('italic', f, lineOf(css, m.index), selectorAt(css, m.index).slice(0, 60) + ' { ' + m[0].trim() + ' }');
  }
}
{
  const PROPRIETARY = /^(arial|ariblk|times|tahoma|segoe|calibri|cambria|candara|consola|constan|corbel|verdana|georgia|trebuc|cour|comic|impact|simp|trado|majalla|andlso|arabtype|dubai|micross|sakkal|aldhabi|urdtype|msyh|helvetica|futura|frutiger|myriad|gill)/i;
  let files = [];
  try { files = require('child_process').execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n'); }
  catch { const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).forEach((e) => { if (e.name === 'node_modules' || e.name.startsWith('.')) return; const p = d ? d + '/' + e.name : e.name; if (e.isDirectory()) walk(p); else files.push(p); }); walk(''); }
  for (const p of files.filter((x) => /\.(ttf|otf|ttc|woff2?|eot)$/i.test(x))) {
    const base = path.basename(p).toLowerCase(), dir = path.dirname(p);
    if (PROPRIETARY.test(base)) { add('font-file', p, 1, 'a licensed font file may not be shipped (use local() — ADR-43)'); continue; }
    const lic = fs.existsSync(path.join(ROOT, dir)) ? fs.readdirSync(path.join(ROOT, dir)).filter((n) => /^LICENSE-.+\.txt$/i.test(n)).map((n) => n.slice(8, -4).toLowerCase()) : [];
    if (!lic.some((l) => base.startsWith(l))) add('font-file', p, 1, 'no LICENSE-<family>.txt next to it');
  }
}

/* ---- 4: Arabic in code (legacy counts frozen) ---- */
const AR = /[؀-ۿ]/;
function arabicLiterals(src, file) {
  let s = src;
  if (file === 'public/app.js') { const i = s.indexOf('const D = {'), j = s.indexOf('\n  };', i); if (i > 0 && j > i) s = s.slice(0, i) + s.slice(j); }
  s = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');     // comments may be Arabic
  let n = 0;
  for (const m of s.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) if (AR.test(m[2])) n++;
  return n;
}
const CODE = [...fs.readdirSync(path.join(ROOT, 'public')).filter((f) => f.endsWith('.js') && !['i18n-erp.js', 'xlsx.js'].includes(f)).map((f) => 'public/' + f),
  ...fs.readdirSync(path.join(ROOT, 'v2/packages/ui/src')).filter((f) => f.endsWith('.ts')).map((f) => 'v2/packages/ui/src/' + f)];
const basePath = path.join(__dirname, 'ui-lint-baseline.json');
const base = fs.existsSync(basePath) ? JSON.parse(fs.readFileSync(basePath, 'utf8')) : { arabic: {} };
const now = {};
for (const f of CODE) {
  const n = arabicLiterals(read(f), f); now[f] = n;
  const allowed = base.arabic[f] ?? 0;
  if (n > allowed) add('arabic', f, 0, `${n - allowed} new Arabic string(s) in code (move them to the dictionary)`);
}

/* ---- 5: dictionaries ---- */
const sandbox = { window: {} };
vm.runInNewContext(read('public/i18n-erp.js'), sandbox);
const app = read('public/app.js'), di = app.indexOf('const D = {'), dj = app.indexOf('\n  };', di);
const D = Object.assign(vm.runInNewContext('(' + app.slice(di + 'const D = '.length, dj + 4).trim().replace(/;$/, '') + ')'), sandbox.window.FP_I18N || {});
for (const [k, v] of Object.entries(D)) {
  if (!Array.isArray(v) || v.length < 3 || v.slice(0, 3).some((x) => typeof x !== 'string' || !x.trim())) add('i18n', 'public/app.js|i18n-erp.js', 0, `entry «${k}» needs [ar, en, fr]`);
}
const used = new Set();
for (const f of CODE.filter((x) => x.startsWith('public/'))) for (const m of read(f).matchAll(/\bT\(\s*'([A-Za-z0-9_.]+)'\s*[,)]/g)) used.add(m[1]);   // a whole key, not a prefix ('al.' + x)
for (const k of used) if (!D[k]) add('i18n', 'public', 0, `T('${k}') has no dictionary entry`);

/* ---- 6: same tokens in v1 and v2 ---- */
const MOTION_MARK = '/* ---- motion: verbatim from public/motion.css ---- */\n';
const t1 = tokens(stripComments(read('public/app.css') + '\n' + read('public/motion.css'))), t2 = tokens(stripComments(read('v2/packages/ui/src/style.css')));
for (const kind of new Set([...Object.keys(t1), ...Object.keys(t2)])) {
  const a = t1[kind] || {}, b = t2[kind] || {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) add('tokens', 'app.css ↔ v2 style.css', 0, `${kind} ${k}: ${a[k] ?? '(missing)'} ≠ ${b[k] ?? '(missing)'}`);
}

/* ---- 15: printed colours come from the printed palette (black and white first; ADR-43) ---- */
{
  const PRINT_OK = new Set(['#14201c', '#59635e', '#0a4d3c', '#0f6b53', '#b08d3c', '#7a5f22', '#f3eee2', '#faf7f0', '#f5eedd', '#f7f5ef', '#6f7672', '#d2c7af', '#e6dfcf', '#e2eee8', '#9e2f26', '#875807', '#1d6b45']);
  const grey = (h) => { h = h.slice(1); if (h.length === 3) h = [...h].map((c) => c + c).join(''); return h.length === 6 && h.slice(0, 2) === h.slice(2, 4) && h.slice(2, 4) === h.slice(4, 6); };
  for (const f of ['public/app.css', ...PRINT_CSS]) {
    const css = stripComments(read(f)), zones = PRINT_CSS.includes(f) ? [[0, css.length]] : blocks(css, /@media\s+print\b/g);
    for (const m of css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) { const h = m[0].toLowerCase(); if (inAny(zones, m.index) && !grey(h) && !PRINT_OK.has(h)) add('print-colour', f, lineOf(css, m.index), h + ' is not in the printed palette'); }
  }
}

/* ---- 14: one motion file: v2 carries public/motion.css verbatim at the end of style.css; @keyframes live nowhere else ---- */
{
  const v = read('v2/packages/ui/src/style.css'), at = v.indexOf(MOTION_MARK);
  if (at < 0 || v.slice(at + MOTION_MARK.length) !== read('public/motion.css')) add('motion-file', 'v2/packages/ui/src/style.css', 0, 'the copy of public/motion.css differs (node scripts/ui-lint.js --sync-v2)');
  for (const [f, text] of [['public/app.css', read('public/app.css')], ['v2/packages/ui/src/style.css', at < 0 ? v : v.slice(0, at)]])
    for (const m of stripComments(text).matchAll(/@keyframes\s+([\w-]+)/g)) add('motion-file', f, lineOf(text, m.index), `@keyframes ${m[1]} belongs in public/motion.css`);
}

/* ---- --sync-v2: copy the token blocks of app.css into v2's style.css (between its markers) ---- */
if (process.argv.includes('--sync-v2')) {
  const app = read('public/app.css'), i = app.indexOf(':root{'), k = app.indexOf('\n:root[data-theme=dark]{'), end = app.indexOf('color-scheme:dark}', k) + 'color-scheme:dark}'.length;
  const f = 'v2/packages/ui/src/style.css', v = read(f), mark = '/* ---- tokens: verbatim from public/app.css ---- */\n';
  const a = v.indexOf(mark) + mark.length, b = v.indexOf('color-scheme:dark}', v.indexOf(':root[data-theme=dark]{', a)) + 'color-scheme:dark}'.length;
  let next = v.slice(0, a) + app.slice(i, end) + v.slice(b);
  const at = next.indexOf(MOTION_MARK); next = (at < 0 ? next.replace(/\s*$/, '\n') : next.slice(0, at)) + MOTION_MARK + read('public/motion.css');
  fs.writeFileSync(path.join(ROOT, f), next);
  console.log('v2 tokens and motion synced from public/app.css and public/motion.css'); process.exit(0);
}

/* ---- report ---- */
if (process.argv.includes('--update-baseline')) {
  // only ever lowers the frozen counts (a file that got cleaner); it never raises them
  const next = { arabic: Object.fromEntries(Object.entries(now).map(([f, n]) => [f, Math.min(n, base.arabic[f] ?? n)]).filter(([, n]) => Number(n) > 0)) };
  fs.writeFileSync(basePath, JSON.stringify(next, null, 2) + '\n');
}
const by = {}; for (const v of out) by[v.rule] = (by[v.rule] || 0) + 1;
const legacy = Object.values(now).reduce((a, b) => a + b, 0);
if (process.argv.includes('--json')) console.log(JSON.stringify({ violations: out.length, by_rule: by, legacy_arabic_strings: legacy, list: out }, null, 2));
else {
  for (const v of out.slice(0, 200)) console.log(`${v.rule.padEnd(9)} ${v.file}${v.line ? ':' + v.line : ''}  ${v.msg}`);
  console.log(`\nui-lint: ${out.length} violation(s) ${JSON.stringify(by)} · legacy Arabic strings frozen in ui-lint-baseline.json: ${legacy}`);
}
void rel;
process.exit(out.length ? 1 : 0);
