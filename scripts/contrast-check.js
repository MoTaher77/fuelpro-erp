// @ts-check
'use strict';
/* Contrast check (WCAG 2.2) for every text / background pair of the design tokens, in the light and the dark theme.
   Reads the token blocks of public/app.css (the same as v2's style.css: scripts/ui-lint.js keeps them equal), resolves
   var(), rgba() and color-mix(in srgb …) over the surface below, and fails a pair under its minimum:
   4.5:1 for text, 3:1 for large text, icons and the borders that show where a field or a control is (WCAG 1.4.11).
   Usage: node scripts/contrast-check.js [--json]   exit 1 on any failure */
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '../public/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function block(re) {
  const m = re.exec(css); if (!m) throw new Error('token block not found: ' + re);
  let i = css.indexOf('{', m.index + m[0].length - 1), d = 0, j = i;
  for (; j < css.length; j++) { if (css[j] === '{') d++; else if (css[j] === '}' && --d === 0) break; }
  const out = {};
  for (const x of css.slice(i + 1, j).matchAll(/(--[\w-]+)\s*:\s*([^;]+?)\s*(?=;|$)/g)) out[x[1]] = x[2].trim();
  return out;
}
const light = block(/(^|\n):root\{/), dark = { ...light, ...block(/\n:root\[data-theme=dark\]\{/) };

/** a colour value → [r,g,b,a] (0–255, alpha 0–1) */
function parse(v, t, depth = 0) {
  v = v.trim(); if (depth > 12) throw new Error('var loop: ' + v);
  let m;
  if ((m = /^var\((--[\w-]+)\)$/.exec(v))) { if (!(m[1] in t)) throw new Error('unknown token ' + m[1]); return parse(t[m[1]], t, depth + 1); }
  if ((m = /^#([0-9a-f]{3,8})$/i.exec(v))) {
    let h = m[1]; if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  if ((m = /^rgba?\(([^)]+)\)$/.exec(v))) { const p = m[1].split(',').map((x) => parseFloat(x)); return [p[0], p[1], p[2], p[3] ?? 1]; }
  if (v === 'transparent') return [0, 0, 0, 0];
  if ((m = /^color-mix\(in srgb,\s*(.+)\)$/.exec(v))) {
    const parts = split(m[1]);
    const [a, pa] = part(parts[0]), [b, pb] = part(parts[1]);
    const ca = parse(a, t, depth + 1), cb = parse(b, t, depth + 1);
    const wa = pa ?? (pb !== undefined ? 1 - pb : 0.5), wb = 1 - wa;
    // premultiplied mix, as browsers do
    const al = ca[3] * wa + cb[3] * wb; if (!al) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (ca[i] * ca[3] * wa + cb[i] * cb[3] * wb) / al).concat(al);
  }
  throw new Error('cannot read colour: ' + v);
}
function split(s) { const out = []; let d = 0, cur = ''; for (const c of s) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out.map((x) => x.trim()); }
function part(s) { const m = /^(.*?)\s+([\d.]+)%$/.exec(s); return m ? [m[1], Number(m[2]) / 100] : [s, undefined]; }
const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/* [what it is, foreground, background, minimum]. Backgrounds are opaque surfaces, or a translucent one laid over the page. */
const PAIRS = [
  ['body text', 'var(--ink)', 'var(--bg)', 4.5], ['text on cards', 'var(--ink)', 'var(--surface)', 4.5], ['text in fields', 'var(--ink)', 'var(--surface2)', 4.5],
  ['secondary text', 'var(--muted)', 'var(--surface)', 4.5], ['secondary text on the page', 'var(--muted)', 'var(--bg)', 4.5], ['labels in fields / table heads', 'var(--muted)', 'var(--surface2)', 4.5],
  ['links, accent text', 'var(--accent)', 'var(--surface)', 4.5], ['accent text on the page', 'var(--accent)', 'var(--bg)', 4.5],
  ['primary button text', 'var(--accent-ink)', 'var(--accent)', 4.5], ['active tab / chip text', 'var(--accent)', 'var(--accent-soft)', 4.5],
  ['error text', 'var(--bad)', 'var(--surface)', 4.5], ['success text', 'var(--ok)', 'var(--surface)', 4.5], ['warning text', 'var(--warn)', 'var(--surface)', 4.5],
  ['error text in fields', 'var(--bad)', 'var(--surface2)', 4.5],
  ['gold labels (large, 600)', 'var(--gold)', 'var(--surface)', 3], ['gold icons and badges on gold-soft', 'var(--gold-strong)', 'var(--gold-soft)', 3], ['gold badge text', 'var(--gold-strong)', 'var(--gold-soft)', 4.5],
  ['menu text', 'var(--side-ink)', 'var(--side1)', 4.5], ['menu secondary text', 'var(--side-muted)', 'var(--side1)', 4.5], ['menu group titles', 'var(--gold2)', 'var(--side1)', 4.5],
  ['toast text', 'var(--bg)', 'var(--ink)', 4.5], ['error toast text', 'var(--on-bad)', 'var(--bad)', 4.5],
  ['field border (where to type)', 'var(--field-line)', 'var(--surface2)', 3], ['field border on cards', 'var(--field-line)', 'var(--surface)', 3],
  ['gold button text (outline buttons)', 'var(--gold-strong)', 'var(--surface)', 4.5], ['cell rules', 'var(--line2)', 'var(--surface)', 1.3], ['focus ring', 'var(--gold-strong)', 'var(--surface)', 3], ['focus ring on the page', 'var(--gold-strong)', 'var(--bg)', 3], ['focus ring in fields', 'var(--gold-strong)', 'var(--surface2)', 3],
  /* 0.63: the offline strip, the quick-jump palette, the empty states */
  ['offline strip text', 'var(--ink)', 'color-mix(in srgb,var(--warn) 14%,var(--surface))', 4.5], ['offline strip icon', 'var(--warn)', 'color-mix(in srgb,var(--warn) 14%,var(--surface))', 3],
  ['quick jump: detail of the marked line', 'var(--muted)', 'var(--accent-soft)', 4.5], ['quick jump: icons', 'var(--accent)', 'var(--surface2)', 3],
  ['empty state: the hint', 'var(--muted)', 'color-mix(in srgb,var(--surface2) 55%,var(--surface))', 4.5], ['empty state: the title', 'var(--ink)', 'color-mix(in srgb,var(--surface2) 55%,var(--surface))', 4.5]
];
const res = [];
for (const [theme, t] of [['light', light], ['dark', dark]]) {
  for (const [what, f, b, min] of PAIRS) {
    try {
      const bg = over(parse(b, t), parse('var(--bg)', t)), fg = over(parse(f, t), bg), r = ratio(fg, bg);
      res.push({ theme, what, fg: f, bg: b, ratio: Math.round(r * 100) / 100, min, ok: r >= Number(min) });
    } catch (e) { res.push({ theme, what, fg: f, bg: b, ratio: 0, min, ok: false, error: String(/** @type {Error} */ (e).message) }); }
  }
}
const bad = res.filter((r) => !r.ok);
if (process.argv.includes('--json')) console.log(JSON.stringify({ pairs: res.length, failures: bad.length, results: res }, null, 2));
else {
  for (const r of res) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.theme.padEnd(5)} ${String(r.ratio).padStart(5)} ≥ ${r.min}  ${r.what}${r.error ? '  (' + r.error + ')' : ''}`);
  console.log(`\ncontrast-check: ${bad.length} failure(s) of ${res.length} pairs`);
}
process.exit(bad.length ? 1 : 0);
