'use strict';
/* «تقارير المراجعة» (src/review-reports.js): voided documents for a period (G-11), quantities by customer and fuel (G-12),
   accounts with no movement since a date (G-17). Each tab shows on screen and prints with the letterhead. */
(function () {
  const F = window.FP; if (!F) return;
  const { h, T, S, api, sp, guard, sec, dec } = F;   // F.P = the viewer's preferences (language)

  const nf = (v) => { const d = dec(), dd = Math.min(d, S.st.disp_dec ?? d); return FPFMT.nf('en-US', { minimumFractionDigits: dd, maximumFractionDigits: dd }).format((v || 0) / 10 ** d); };
  const slash = (d) => String(d || '').replace(/-/g, '/');
  const brand = async () => { if (!S.brand && F.loadBrand) await F.loadBrand(); };
  const foot = () => h('div', { class: 'pf' }, h('span', null, (S.brand && S.brand.footer) || ''), h('span', null, T('printedOn'), ': ', F.fdt(new Date().toISOString().slice(0, 19).replace('T', ' ')), S.user ? ' · ' + S.user.name : ''));
  const signs = (...ks) => h('div', { class: 'signs' }, ks.map((k) => h('div', null, T(k))));
  const grid = (cols, rows, footRow, forPrint) => h('div', { class: forPrint ? 'tw-print' : 'tw' }, h('table', { class: 'stmt' },
    h('thead', null, h('tr', null, cols.map(([k, num]) => h('th', { class: num ? 'num' : '' }, k)))),
    h('tbody', null, rows.map((r) => h('tr', null, r.map((c, i) => h('td', { class: cols[i][1] ? 'num' : '' }, c))))),
    footRow ? h('tfoot', null, h('tr', null, footRow.map((c, i) => h('td', { class: cols[i][1] ? 'num' : '' }, h('b', null, c))))) : null));
  const dateIn = (id, v) => h('input', { id, type: 'date', value: v, max: F.todayIso() });

  /* ---------- the three reports: [title, period text, table] from one answer ---------- */
  const voidedView = (r, pr) => [T('rvVoided'), slash(r.from) + ' — ' + slash(r.to), r.rows.length ? grid(
    [[T('date')], [T('kind')], [T('refNo')], [T('amount'), 1], [T('reason')], [T('rvVoidedBy')], [T('rvEnteredBy')]],
    r.rows.map((x) => [F.fdate(x.date), T('rv.kind.' + x.kind), x.ref || '#' + x.id, nf(x.amount), x.reason || '', [x.voided_by || '', x.voided_at ? ' · ' + F.fdt(x.voided_at) : ''], x.entered_by || '']),
    [T('total') + ` (${r.rows.length})`, '', '', nf(r.total), '', '', ''], pr) : h('p', { class: 'muted' }, T('noData'))];

  const custFuelView = (r, pr) => {
    const cols = [[T('rvCustomer')], ...r.fuels.flatMap((f) => [[f.name + ` (${F.uLbl()})`, 1], [f.name + ' — ' + T('amount'), 1]]), [T('total'), 1]];
    const cell = (x, f) => x.by_fuel[f.id] || { qty_ml: 0, amount: 0 };
    return [T('rvCustFuel'), slash(r.from) + ' — ' + slash(r.to), r.rows.length ? grid(cols,
      r.rows.map((x) => [[x.ref ? h('span', { class: 'ltr-num' }, x.ref + ' ') : '', x.name], ...r.fuels.flatMap((f) => [F.volNum(cell(x, f).qty_ml), nf(cell(x, f).amount)]), nf(x.amount)]),
      [T('total'), ...r.fuels.flatMap((f) => [F.volNum((r.totals.by_fuel[f.id] || {}).qty_ml || 0), nf((r.totals.by_fuel[f.id] || {}).amount || 0)]), nf(r.totals.amount)], pr) : h('p', { class: 'muted' }, T('noData'))];
  };

  const dormantView = (r, pr) => [T('rvDormant'), T('rvSince') + ' ' + slash(r.since), r.rows.length ? grid(
    [[T('code')], [T('account')], [T('rvLastMove')], [T('balance'), 1]],
    r.rows.map((x) => [h('span', { class: 'ltr-num' }, x.code), F.P.lang === 'en' ? x.name_en : x.name_ar, x.last_date ? F.fdate(x.last_date) : T('rvNever'), x.balance ? nf(x.balance) : '']),
    [T('total') + ` (${r.rows.length})`, '', '', ''], pr) : h('p', { class: 'muted' }, T('noData'))];

  F.VIEWS.revrep = async (main) => {
    const tabs = [['voided', 'rvVoided'], ['custfuel', 'rvCustFuel'], ['dormant', 'rvDormant']];
    S.rvTab = tabs.some(([k]) => k === S.rvTab) ? S.rvTab : 'voided';
    const t = F.todayIso(), from = dateIn('rvFrom', S.rvFrom || t.slice(0, 8) + '01'), to = dateIn('rvTo', S.rvTo || t);
    const since = dateIn('rvSince', S.rvSince || new Date(Date.parse(t + 'T12:00:00Z') - 90 * 864e5).toISOString().slice(0, 10));
    const out = h('div', { class: 'stack' }); let last = null;
    const view = (r, pr) => (S.rvTab === 'voided' ? voidedView : S.rvTab === 'custfuel' ? custFuelView : dormantView)(r, pr);
    const run = guard(async () => {
      Object.assign(S, { rvFrom: from.value, rvTo: to.value, rvSince: since.value });
      last = S.rvTab === 'voided' ? await api('GET', sp(`/reports/voided?from=${from.value}&to=${to.value}`))
        : S.rvTab === 'custfuel' ? await api('GET', sp(`/reports/customer-fuel?from=${from.value}&to=${to.value}`))
          : await api('GET', `/api/accounting/dormant?since=${since.value}&station_id=${S.sid}`);
      out.replaceChildren(view(last, false)[2]); F.fitTables(out);
    });
    const print = guard(async () => {
      if (!last) return; await brand(); const [title, per, body] = view(last, true);
      F.printDoc(`${title} ${per}`, h('div', { class: 'a4 xdoc' }, F.letterhead(title, per), body, signs('clPreparer', 'accountantSig', 'managerSig'), foot()));
    });
    const periodRow = h('div', { class: 'row' }, F.field(T('from'), from), F.field(T('to'), to));
    const sinceRow = h('div', { class: 'row' }, F.field(T('rvSince'), since));
    const show = () => { periodRow.hidden = S.rvTab === 'dormant'; sinceRow.hidden = S.rvTab !== 'dormant'; out.replaceChildren(); last = null; run(); };
    const bar = h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(S.rvTab === k),
      onclick: () => { S.rvTab = k; bar.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-selected', String(tabs[i][0] === k))); show(); } }, T(label))));
    main.append(sec(T('revrep'), h('p', { class: 'hint' }, T('rvHelp')), bar, periodRow, sinceRow,
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: run }, T('run')), h('button', { class: 'btn gold-btn', type: 'button', onclick: print }, '⎙ ', T('printPdf'))), out));
    show();
  };
})();
