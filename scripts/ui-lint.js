// @ts-check
'use strict';
/* UI guard (docs/UI-AUDIT.md): fails when the screen look drifts from the design tokens or the dictionary.
   Rules
   1. colour     — a hex / rgb() / hsl() colour written outside a token block (:root and its dark-theme twins) in screen CSS
   2. physical   — margin-left/right, padding-left/right, left:/right:, border-left/right, float, text-align:left/right in screen CSS
   3. font-size  — a size outside the scale 12 / 13 / 15 / 17 / 20 / 24 / 30 px (or var(--fs-*)) in screen CSS
   4. arabic     — Arabic text in code outside the dictionaries (only NEW occurrences fail: legacy counts are frozen in
                   scripts/ui-lint-baseline.json and may only go down)
   5. i18n       — a dictionary entry without all three languages, or a T('key') with no entry
   6. tokens     — the token blocks of public/app.css and v2/packages/ui/src/style.css differ
   7. spacing    — a gap / padding / margin between 3 and 48 px that is not 4 / 8 / 12 / 16 / 24 / 32 / 48 (1–2 px hairline
                   nudges and larger layout offsets such as the phone bar's clearance are geometry, not rhythm)
   8. radius     — a corner radius in px that is not 8 / 12 / 99
   9. motion     — an animation or transition longer than 300 ms (loops that never end — skeleton shimmer, live pulse,
                   spinners, background drift — and the toast's own countdown bar are not motion between states)
   Screen CSS = public/app.css and v2/packages/ui/src/style.css, minus `@media print` blocks. Printed documents (print.css)
   follow docs/PRINT-CHECKLIST.md (pt sizes, physical page boxes) and are checked by scripts/print-check.js.
   Usage: node scripts/ui-lint.js [--json] [--update-baseline]   exit 1 on any violation */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SCREEN_CSS = ['public/app.css', 'v2/packages/ui/src/style.css'];
const SCALE = new Set([12, 13, 15, 17, 20, 24, 30]);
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
    if (inAny(print, m.index) || /infinite|toastBar/.test(m[2])) continue;
    for (const part of m[2].split(',')) { const t = /(?:^|\s)(\d*\.?\d+)(ms|s)\b/.exec(part); if (t && (t[2] === 's' ? Number(t[1]) * 1000 : Number(t[1])) > 300) { add('motion', f, lineOf(css, m.index), m[0].trim().slice(0, 80)); break; } }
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
const t1 = tokens(stripComments(read('public/app.css'))), t2 = tokens(stripComments(read('v2/packages/ui/src/style.css')));
for (const kind of new Set([...Object.keys(t1), ...Object.keys(t2)])) {
  const a = t1[kind] || {}, b = t2[kind] || {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) add('tokens', 'app.css ↔ v2 style.css', 0, `${kind} ${k}: ${a[k] ?? '(missing)'} ≠ ${b[k] ?? '(missing)'}`);
}

/* ---- --sync-v2: copy the token blocks of app.css into v2's style.css (between its markers) ---- */
if (process.argv.includes('--sync-v2')) {
  const app = read('public/app.css'), i = app.indexOf(':root{'), k = app.indexOf('\n:root[data-theme=dark]{'), end = app.indexOf('color-scheme:dark}', k) + 'color-scheme:dark}'.length;
  const f = 'v2/packages/ui/src/style.css', v = read(f), mark = '/* ---- tokens: verbatim from public/app.css ---- */\n';
  const a = v.indexOf(mark) + mark.length, b = v.indexOf('color-scheme:dark}', v.indexOf(':root[data-theme=dark]{', a)) + 'color-scheme:dark}'.length;
  fs.writeFileSync(path.join(ROOT, f), v.slice(0, a) + app.slice(i, end) + v.slice(b));
  console.log('v2 tokens synced from public/app.css'); process.exit(0);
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
