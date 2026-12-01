'use strict';
/* «الإقفال الشهري» — the month-end close cycle (src/close.js): start the cycle once, see what stops the month (✖) and what is
   only reported (⚠) with a link to fix each, read and print the month report, close, and reopen a closed month with a reason. */
(function () {
  const F = window.FP; if (!F) return;
  const { h, T, S, api, guard, toast, sec, cd, dec } = F;

  const nf = (v) => { const d = dec(), dd = Math.min(d, S.st.disp_dec ?? d); return FPFMT.nf('en-US', { minimumFractionDigits: dd, maximumFractionDigits: dd }).format((v || 0) / 10 ** d); };
  const lt = (ml) => FPFMT.nf('en-US', { maximumFractionDigits: 0 }).format(Math.round((ml || 0) / 1000));
  const slash = (d) => String(d || '').replace(/-/g, '/');
  const monthName = (m) => (m ? F.dtf({ month: 'long', year: 'numeric' }).format(new Date(m + '-15T12:00:00Z')) : '—');
  const brand = async () => { if (!S.brand && F.loadBrand) await F.loadBrand(); };
  const foot = () => h('div', { class: 'pf' }, h('span', null, (S.brand && S.brand.footer) || ''), h('span', null, T('printedOn'), ': ', F.fdt(new Date().toISOString().slice(0, 19).replace('T', ' ')), S.user ? ' · ' + S.user.name : ''));
  const signs = (...ks) => h('div', { class: 'signs' }, ks.map((k) => h('div', null, T(k))));
  const grid = (cols, rows, footRow, forPrint) => h('div', { class: forPrint ? 'tw-print' : 'tw' }, h('table', { class: 'stmt' },
    h('thead', null, h('tr', null, cols.map(([k, num]) => h('th', { class: num ? 'num' : '' }, k)))),
    h('tbody', null, rows.map((r) => h('tr', null, r.map((c, i) => h('td', { class: cols[i][1] ? 'num' : '' }, c))))),
    footRow ? h('tfoot', null, h('tr', null, footRow.map((c, i) => h('td', { class: cols[i][1] ? 'num' : '' }, h('b', null, c))))) : null));

  /* where each check is fixed */
  const FIX = { YEAR_CLOSE_OUTDATED: 'yc', DRAFT_JOURNALS: 'acct', SHIFT_OPEN: 'shift', SHIFT_NOT_APPROVED: 'shift', READINGS_NOT_POSTED: 'mpost', BOOKS_CHECK_FAILED: 'fin',
    NEGATIVE_BOX: 'box', FX_NOT_REVALUED: 'cur', DEPRECIATION_NOT_RUN: 'fa', PAYROLL_NOT_POSTED: 'emp', NEGATIVE_TANK: 'cnt', NO_STOCK_COUNT: 'cnt' };
  const checkLine = (c, blocker) => h('li', { class: blocker ? 'bad' : 'warn' },
    h('span', { class: 'mark', 'aria-hidden': 'true' }, blocker ? '✖' : '⚠'), ' ',
    h('b', null, T('cl.' + c.code)), c.station_name ? ' — ' + c.station_name : '', c.count > 1 ? ` (${c.count})` : '',
    c.code === 'EARLIER_MONTH_OPEN' && c.detail ? ' — ' + monthName(c.detail.month) : '',
    FIX[c.code] ? [' ', h('a', { href: '#' + FIX[c.code] }, T('clFix'))] : null);

  /* ---------- the month report (screen and paper share the same sections) ---------- */
  function tradingTable(t, adj, forPrint) {
    const cols = [[T('fuel')], [T('clOpenStock'), 1], [T('clPurchases'), 1], [T('clTransfers'), 1], [T('clCounts'), 1], [T('clCloseStock'), 1], [T('clCostOfSales'), 1], [T('clSales'), 1], [T('clGrossProfit'), 1]];
    const rows = t.map((r) => [r.fuel_name, nf(r.open_value), nf(r.purchases_value), nf(r.transfers_value + r.other_value), nf(r.counts_value), nf(r.close_value), nf(r.cost_of_sales), nf(r.sales_amount), nf(r.gross_profit)]);
    const sum = (k) => t.reduce((s, r) => s + r[k], 0);
    const qty = t.map((r) => [r.fuel_name + ' (' + F.uLbl() + ')', lt(r.open_ml), lt(r.purchases_ml), lt(r.transfers_ml + r.other_ml), lt(r.counts_ml), lt(r.close_ml), lt(r.sold_ml), lt(r.sales_ml), '']);
    /* cost the books booked beyond the stock moves (a voided delivery after the stock was sold, imported purchases, a manual journal) */
    const adjRow = adj ? [[h('span', null, T('clCostAdjust')), '', '', '', '', '', nf(adj), '', nf(-adj)]] : [];
    return grid(cols, [...rows, ...adjRow, ...qty], [T('total'), nf(sum('open_value')), nf(sum('purchases_value')), nf(sum('transfers_value') + sum('other_value')), nf(sum('counts_value')), nf(sum('close_value')), nf(sum('cost_of_sales') + adj), nf(sum('sales_amount')), nf(sum('gross_profit') - adj)], forPrint);
  }
  const incomeTable = (m, y, forPrint) => grid([[''], [T('clThisMonth'), 1], [T('clYearToDate'), 1]], [
    [T('revenue'), nf(m.revenue), nf(y.revenue)], [T('clCostOfSales'), nf(m.cost_of_sales), nf(y.cost_of_sales)], [h('b', null, T('grossProfit')), nf(m.gross_profit), nf(y.gross_profit)],
    [T('opex'), nf(m.operating_expenses), nf(y.operating_expenses)], [T('otherIncome'), nf(m.other_income), nf(y.other_income)]],
  [m.net_profit >= 0 ? T('netProfit') : T('netLoss'), nf(m.net_profit), nf(y.net_profit)], forPrint);
  const balanceTable = (b, forPrint) => grid([[''], [T('amount'), 1]], [
    [T('assets'), nf(b.total_assets)], [T('liabilities'), nf(b.total_liabilities)], [T('equity'), nf(b.total_equity)]],
  [b.balanced ? T('clBalanced') : T('clNotBalanced'), nf(b.total_liabilities + b.total_equity)], forPrint);
  const boxesTable = (x, forPrint) => grid([[T('code')], [T('boxCol')], [T('openingBal'), 1], [T('moneyIn'), 1], [T('moneyOut'), 1], [T('closingBal'), 1]],
    x.boxes.map((b) => [b.code, b.name_ar, nf(b.opening), nf(b.debit), nf(b.credit), b.closing < 0 ? h('b', { class: 'neg' }, nf(b.closing)) : nf(b.closing)]),
    [T('total'), '', nf(x.totals.opening), nf(x.totals.debit), nf(x.totals.credit), nf(x.totals.closing)], forPrint);
  const partiesTable = (p, forPrint) => grid([[''], [T('openingBal'), 1], [T('debit'), 1], [T('creditCol'), 1], [T('closingBal'), 1]], [
    [T('clCustomers'), nf(p.customers.opening), nf(p.customers.debit), nf(p.customers.credit), nf(p.customers.closing)],
    [T('clSuppliers'), nf(-p.suppliers.opening), nf(p.suppliers.debit), nf(p.suppliers.credit), nf(-p.suppliers.closing)]], null, forPrint);
  const stationReport = (st, forPrint) => [
    h('h3', { class: 'xh' }, st.name), h('h4', null, T('clTrading')), tradingTable(st.trading, st.cost_adjustment || 0, forPrint),
    h('h4', null, T('clIncome')), incomeTable(st.income, st.income_ytd, forPrint),
    h('h4', null, T('clBalance'), ' — ', slash(st.balance.as_of)), balanceTable(st.balance, forPrint),
    h('h4', null, T('clBoxes')), boxesTable(st.boxes, forPrint),
    h('h4', null, T('clParties')), partiesTable(st.parties, forPrint)];
  const checksBlock = (c) => h('ul', { class: 'cl-checks' }, !c.blockers.length && !c.warnings.length ? h('li', { class: 'ok' }, h('span', { class: 'mark', 'aria-hidden': 'true' }, '✔'), ' ', T('clAllClear'))
    : [...c.blockers.map((x) => checkLine(x, true)), ...c.warnings.map((x) => checkLine(x, false))]);

  async function printReport(r) {
    await brand();
    F.printDoc(`${T('close')} ${r.month}`, h('div', { class: 'a4 xdoc' }, F.letterhead(T('clReportTitle') + ' — ' + monthName(r.month), slash(r.report.from) + ' — ' + slash(r.report.to)),
      h('h4', null, T('clChecks')), checksBlock(r.checks), ...r.report.stations.flatMap((st) => stationReport(st, true)),
      signs('clPreparer', 'accountantSig', 'managerSig'), foot()));
  }

  /* ---------- the screen ---------- */
  F.VIEWS.close = async (main) => {
    const st0 = await api('GET', '/api/accounting/close' + (S.clMonth ? '?month=' + S.clMonth : ''));
    const hist = await api('GET', '/api/accounting/closes');
    const head = h('p', { class: 'hint' }, T('clHelp'), ' ', st0.locked_through ? [T('lockedThrough'), ': ', h('b', null, slash(st0.locked_through))] : T('notLocked'));

    if (!st0.started) {   /* one-time start of the cycle */
      const m = h('input', { type: 'month', id: 'clStart', value: st0.first_month || F.todayIso().slice(0, 7), max: F.todayIso().slice(0, 7) });
      main.append(sec(T('close'), head, h('form', { class: 'card', onsubmit: guard(async (e) => {
        e.preventDefault(); if (!m.value) return;
        if (!confirm(T('clStartConfirm', { m: monthName(m.value) }))) return;
        await api('POST', '/api/accounting/close/start', { month: m.value }); toast(T('saved')); S.clMonth = null; F.render();
      }) }, h('h2', null, T('clStartTitle')), h('p', null, T('clStartHelp')), F.field(T('clStartMonth'), m),
      h('div', { class: 'row' }, cd('users.manage') ? h('button', { class: 'btn', type: 'submit' }, T('clStart')) : h('p', { class: 'note' }, T('clOwnerOnly'))))));
      return;
    }

    const months = [...new Set([st0.next_month, ...hist.map((x) => x.month)].filter(Boolean))].sort().reverse();
    const pick = h('select', { id: 'clMonth', onchange: () => { S.clMonth = pick.value; F.render(); } }, months.map((m) => h('option', { value: m, selected: m === st0.month }, monthName(m))));
    const isNext = st0.month === st0.next_month, closed = st0.close && st0.close.status === 'closed';
    const blockers = st0.checks ? st0.checks.blockers : [], warnings = st0.checks ? st0.checks.warnings : [];

    const doClose = guard(async () => {
      if (!confirm(T(st0.month.endsWith('-12') ? 'clCloseYearConfirm' : 'clCloseConfirm', { m: monthName(st0.month), n: warnings.length }))) return;
      await api('POST', '/api/accounting/close', { month: st0.month, accept_warnings: true }); toast(T('clClosedOk', { m: monthName(st0.month) })); S.clMonth = null; F.render();
    });
    const reopen = (m) => F.askReason(guard(async (reason) => {
      const later = hist.filter((x) => x.status === 'closed' && x.month > m).length;
      if (later && !confirm(T('clReopenCascade', { n: later }))) return;
      await api('POST', '/api/accounting/reopen', { month: m, reason }); toast(T('saved')); S.clMonth = m; F.render();
    }));

    const state = closed ? h('span', { class: 'pill posted' }, T('clStateClosed'))
      : isNext ? h('span', { class: 'pill draft' }, st0.ended ? T('clStateReady') : T('clNotEnded')) : h('span', { class: 'pill' }, T('clStateOpen'));
    const action = closed ? (cd('users.manage') ? h('button', { class: 'btn danger', type: 'button', onclick: () => reopen(st0.month) }, T('clReopen')) : null)
      : isNext ? h('button', { class: 'btn', type: 'button', disabled: !st0.can_close, onclick: doClose }, st0.month.endsWith('-12') ? T('clCloseYear') : T('clClose'))
      : h('p', { class: 'note' }, T('clOrder', { m: monthName(st0.next_month) }));

    const yearEnd = st0.year_end && !closed ? h('div', { class: 'card' }, h('h3', null, T('clYearEnd')), h('p', { class: 'hint' }, T('clYearEndHelp')),
      grid([[T('station')], [T('incomeTotal'), 1], [T('expenseTotal'), 1], [T('netProfit'), 1]], st0.year_end.stations.map((s) => [s.station_name, nf(s.income), nf(s.expense), nf(s.net_profit)]))) : null;

    const tabs = ['clChecks', 'clReport'];
    S.clTab = tabs.includes(S.clTab) ? S.clTab : 'clChecks';
    const body = h('div', { class: 'stack' });
    const show = () => body.replaceChildren(...(S.clTab === 'clChecks'
      ? [checksBlock(st0.checks), yearEnd]
      : [h('div', { class: 'row end' }, h('button', { class: 'btn gold-btn', type: 'button', onclick: guard(() => printReport(st0)) }, '⎙ ', T('printPdf'))), ...st0.report.stations.flatMap((st) => stationReport(st, false))]));
    const tabBar = h('div', { class: 'tabs', role: 'tablist' }, tabs.map((k) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(S.clTab === k),
      onclick: () => { S.clTab = k; tabBar.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-selected', String(tabs[i] === k))); show(); F.fitTables(body); } }, T(k))));
    show();

    const histRows = hist.map((x) => [monthName(x.month), x.kind === 'before_cycle' ? T('clBeforeCycle') : T('clInCycle'),
      x.status === 'closed' ? h('span', { class: 'pill posted' }, T('clStateClosed')) : h('span', { class: 'pill void' }, T('clStateReopened')),
      [x.closed_by_name || '—', ' · ', x.closed_at ? F.fdt(x.closed_at) : ''], x.warnings.length ? String(x.warnings.length) : '',
      x.status === 'reopened' ? [x.reopened_by_name || '', ' · ', x.reopen_reason || ''] : '']);

    main.append(sec(T('close'), head,
      h('div', { class: 'row' }, F.field(T('clMonth'), pick), state, action),
      blockers.length && isNext && !closed ? h('p', { class: 'note bad' }, T('clBlocked', { n: blockers.length })) : null,
      tabBar, body),
    sec(T('clHistory'), grid([[T('clMonth')], [T('kind')], [T('status')], [T('clClosedBy')], [T('clWarnings'), 1], [T('clReopenedBy')]], histRows)));
  };
})();
