// @ts-check
'use strict';
/* Writes docs/palette.html: every colour token of public/app.css, light and dark, with its value and its contrast on the
   surface it is used on (WCAG 2.2). With --old <git rev> the same tokens from that revision are shown beside the new ones.
   Usage: node scripts/palette-doc.js [--old bc3d6a2] [--out docs/palette.html] */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.join(ROOT, arg('--out', 'docs/palette.html')), OLD = arg('--old', '');

function block(css, re) {
  const m = re.exec(css); if (!m) return {};
  let i = css.indexOf('{', m.index + m[0].length - 1), d = 0, j = i;
  for (; j < css.length; j++) { if (css[j] === '{') d++; else if (css[j] === '}' && --d === 0) break; }
  const o = {}; for (const x of css.slice(i + 1, j).matchAll(/(--[\w-]+)\s*:\s*([^;]+?)\s*(?=;|$)/g)) o[x[1]] = x[2].trim(); return o;
}
function themes(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const light = block(css, /(^|\n):root\{/); return { light, dark: { ...light, ...block(css, /\n:root\[data-theme=dark\]\{/) } };
}
function parse(v, t, n = 0) {
  v = String(v).trim(); let m; if (n > 12) return [0, 0, 0, 1];
  if ((m = /^var\((--[\w-]+)\)$/.exec(v))) return parse(t[m[1]] || 'transparent', t, n + 1);
  if ((m = /^#([0-9a-f]{3,8})$/i.exec(v))) { let h = m[1]; if (h.length <= 4) h = [...h].map((c) => c + c).join(''); const p = (i) => parseInt(h.slice(i, i + 2), 16); return [p(0), p(2), p(4), h.length === 8 ? p(6) / 255 : 1]; }
  if ((m = /^rgba?\(([^)]+)\)$/.exec(v))) { const p = m[1].split(',').map(parseFloat); return [p[0], p[1], p[2], p[3] ?? 1]; }
  if ((m = /^color-mix\(in srgb,\s*(.+)\)$/.exec(v))) {
    const parts = []; let d = 0, cur = ''; for (const c of m[1]) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { parts.push(cur); cur = ''; } else cur += c; } parts.push(cur);
    const pr = (s) => { const q = /^(.*?)\s+([\d.]+)%$/.exec(s.trim()); return q ? [q[1], Number(q[2]) / 100] : [s.trim(), undefined]; };
    const [a, pa] = pr(parts[0]), [b, pb] = pr(parts[1]); const ca = parse(a, t, n + 1), cb = parse(b, t, n + 1);
    const wa = pa ?? (pb !== undefined ? 1 - pb : 0.5), wb = 1 - wa, al = ca[3] * wa + cb[3] * wb; if (!al) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (ca[i] * ca[3] * wa + cb[i] * cb[3] * wb) / al).concat(al);
  }
  return [0, 0, 0, 0];
}
const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hex = (c) => '#' + c.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');

/* [token, what it is, the surface it sits on, minimum] */
const ROLES = [
  ['--bg', 'Page (ivory)', null, 0], ['--surface', 'Cards, tables', null, 0], ['--surface2', 'Fields, table heads', null, 0],
  ['--ink', 'Text (charcoal green)', '--surface', 4.5], ['--muted', 'Secondary text', '--surface', 4.5],
  ['--accent', 'Emerald: buttons, links, table titles', '--surface', 4.5], ['--accent-ink', 'Text on emerald', '--accent', 4.5],
  ['--side1', 'Menu (deep emerald)', null, 0], ['--side-ink', 'Menu text', '--side1', 4.5],
  ['--gold', 'Brushed gold: rules, active mark, details only', '--surface', 3], ['--gold-strong', 'Gold as text / focus ring', '--surface', 4.5], ['--gold2', 'Gold on the menu', '--side1', 4.5],
  ['--ok', 'Success (with a word or an icon)', '--surface', 4.5], ['--warn', 'Warning (with a word or an icon)', '--surface', 4.5], ['--bad', 'Error (with a word or an icon)', '--surface', 4.5],
  ['--line', 'Hairlines', null, 0], ['--field-line', 'Field border', '--surface2', 3]
];
function table(t, label) {
  const bg = parse('var(--bg)', t);
  const rows = ROLES.map(([k, what, on, min]) => {
    const c = over(parse(`var(${k})`, t), on ? over(parse(`var(${on})`, t), bg) : bg), base = on ? over(parse(`var(${on})`, t), bg) : null;
    const r = base ? ratio(c, base) : null;
    return `<tr><td><span class="sw" style="background:${hex(c)}"></span></td><td><code>${k}</code></td><td>${what}</td><td><code>${hex(c)}</code></td>`
      + `<td>${r ? `<span class="${r >= Number(min) ? "ok" : "bad"}">${r.toFixed(2)} : 1</span> <small>on ${on} (≥ ${min})</small>` : '—'}</td></tr>`;
  }).join('\n');
  return `<h3>${label}</h3><table><thead><tr><th></th><th>Token</th><th>Role</th><th>Value</th><th>Contrast (WCAG 2.2)</th></tr></thead><tbody>${rows}</tbody></table>`;
}
const now = themes(fs.readFileSync(path.join(ROOT, 'public/app.css'), 'utf8'));
const old = OLD ? themes(execFileSync('git', ['show', `${OLD}:public/app.css`], { cwd: ROOT, encoding: 'utf8' })) : null;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>FuelPro palette (ADR-43)</title>
<style>body{margin:24px;font:14px/1.5 system-ui,sans-serif;color:#14201c;background:#fff}h1{font-size:22px}h2{font-size:18px;margin-top:28px}h3{font-size:15px;margin:16px 0 6px}
table{border-collapse:collapse;margin-bottom:12px}td,th{border:1px solid #ccc;padding:4px 8px;text-align:left;vertical-align:middle}.sw{display:inline-block;width:44px;height:22px;border:1px solid #999;border-radius:4px}
.ok{color:#1d6b45;font-weight:700}.bad{color:#9e2f26;font-weight:700}.cols{display:flex;gap:32px;flex-wrap:wrap}</style></head><body>
<h1>FuelPro palette — deep emerald, ivory, brushed gold (ADR-43)</h1>
<p>Generated by <code>node scripts/palette-doc.js${OLD ? ' --old ' + OLD : ''}</code> from the tokens in <code>public/app.css</code> (v2 holds the same values; <code>npm run ui-lint</code> fails if they differ).
Gold is a detail colour — rules, the active mark, a key total — never a large fill. Every state colour comes with a word or an icon.</p>
<h2>Now</h2><div class="cols"><div>${table(now.light, 'Light')}</div><div>${table(now.dark, 'Dark')}</div></div>
${old ? `<h2>Before (${OLD})</h2><div class="cols"><div>${table(old.light, 'Light')}</div><div>${table(old.dark, 'Dark')}</div></div>` : ''}
</body></html>
`;
fs.writeFileSync(OUT, html);
console.log('wrote ' + path.relative(ROOT, OUT));
