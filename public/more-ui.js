'use strict';
/* FuelPro extra screens: daily station report, cash & bank boxes, collections follow-up, journal book, year-end closing.
   Uses window.FP from app.js and the print helpers from books-ui.js; the server checks every permission again. */
(function () {
  const F = window.FP; if (!F) return;
  const { h, T, S, api, sp, guard, toast, field, sel, sec, modal, vol, volNum, dec, fdate, todayIso, csv, priceShow } = F;
  const nf = (v) => { const d = dec(), dd = Math.min(d, S.st.disp_dec ?? d); return FPFMT.nf('en-US', { minimumFractionDigits: dd, maximumFractionDigits: dd }).format((v || 0) / 10 ** d); };
  const nf0 = (v, d = 2) => FPFMT.nf('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format((v || 0) / 10 ** d);
  const dateIn = (id, v) => h('input', { id, type: 'date', value: v, max: todayIso() });
  const monthStart = () => todayIso().slice(0, 8) + '01';
  const addDay = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const slash = (d) => String(d || '').replace(/-/g, '/');
  const brand = async () => { if (!S.brand && F.loadBrand) await F.loadBrand(); };
  const foot = () => h('div', { class: 'pf' }, h('span', null, (S.brand && S.brand.footer) || ''), h('span', null, T('printedOn'), ': ', F.fdt(new Date().toISOString().slice(0, 19).replace('T', ' ')), S.user ? ' · ' + S.user.name : ''));
  const signs = (...ks) => h('div', { class: 'signs' }, ks.map(k => h('div', null, T(k))));
  const tile = (k, v, cls) => h('div', { class: 'xtile ' + (cls || '') }, h('span', null, k), h('b', null, v));
  /** A bordered statement-style table: cols = [[label, numeric?]], rows = arrays of cells, foot = array of cells (or null). */
  const grid = (cols, rows, footRow, forPrint, rowCls) => h('div', { class: forPrint ? 'tw-print' + (rows.length <= 14 ? ' keep' : '') : 'tw' }, h('table', { class: 'stmt' },
    h('thead', null, h('tr', null, cols.map(([c, n]) => h('th', { class: n ? 'num' : '' }, c)))),
    h('tbody', null, rows.length ? rows.map((r, i) => h('tr', { class: rowCls ? rowCls(i) || '' : '' }, r.map((c, j) => h('td', { class: cols[j] && cols[j][1] ? 'num' : '' }, c ?? '')))) : h('tr', null, h('td', { colspan: cols.length, class: 'muted' }, T('noData')))),
    footRow ? h('tfoot', null, h('tr', null, footRow.map(c => Array.isArray(c) && c.colspan ? h('td', { colspan: c.colspan }, c[0]) : h('td', { class: 'num' }, c ?? '')))) : null));
  const span = (n, v) => { const a = [v]; a.colspan = n; return a; };
  const goStmt = (accountId) => { S.acctStmt = accountId; location.hash = '#stm'; };
  const goCust = (id) => { S.stmt = id; location.hash = '#cust'; };

  /* the letterhead must be ready before anything is printed */
  let brandTried = false;
  new MutationObserver(() => { if (!brandTried && S.user && !S.brand && F.loadBrand) { brandTried = true; F.loadBrand(); } }).observe(document.body, { childList: true, subtree: true });

  /* ================================ DAILY STATION REPORT (التقرير اليومي) ================================ */
  F.VIEWS.day = async (main) => {
    const d = dateIn('dyDate', S.dyDate || todayIso()); const out = h('div', { class: 'stack' }); let r = null;
    const body = (forPrint) => {
      const t = r.totals, m = r.meters;
      const parts = [
        h('div', { class: 'xtiles' }, tile(T('volSold'), vol(t.qty_ml, 2)), tile(T('sales'), nf(t.amount)), tile(T('cashSales'), nf(t.cash)), tile(T('creditSales'), nf(t.credit)), tile(T('grossProfit'), nf(t.gross_profit), 'gold')),
        h('h3', { class: 'xh' }, T('salesByFuel')),
        grid([[T('fuel')], [T('qty'), 1], [T('price', { u: F.uLbl() }), 1], [T('cashSales'), 1], [T('creditSales'), 1], [T('total'), 1], [T('grossProfit'), 1]],
          r.fuels.map(f => [h('b', null, f.fuel_name), volNum(f.qty_ml, 2), priceShow(f.price_e4), nf(f.cash), f.credit ? nf(f.credit) : '', h('b', null, nf(f.amount)), nf(f.amount - (f.cogs || 0))]),
          r.fuels.length > 1 ? [span(1, T('total')), volNum(t.qty_ml, 2), '', nf(t.cash), nf(t.credit), nf(t.amount), nf(t.gross_profit)] : null, forPrint)
      ];
      if (m && m.pumps.length) parts.push(h('h3', { class: 'xh' }, T('mtr')), grid([[T('pump')], [T('fuel')], [T('openMeter'), 1], [T('closeMeterCol'), 1], [T('qty'), 1], [T('total'), 1]],
        m.pumps.map(p => [p.pump_name, p.fuel_name, volNum(p.open_ml, 3), volNum(p.close_ml, 3), volNum(p.qty_ml, 2), nf(p.amount)]), [span(4, T('total')), volNum(m.qty_ml, 2), nf(m.amount)], forPrint));
      if (r.credit.length) parts.push(h('h3', { class: 'xh' }, T('creditByCust')), grid([['#'], [T('acctNo')], [T('customer')], [T('fuel')], [T('qty'), 1], [T('amount'), 1], [T('note')]],
        r.credit.map((c, i) => [String(i + 1), h('span', { class: 'ltr-num' }, c.ref || ''), h('b', null, c.customer_name), c.fuel_name, volNum(c.qty_ml, 2), nf(c.amount), h('span', { class: 'small' }, (c.note || '').split(',').slice(0, 3).join(' · '))]),
        [span(5, T('total')), nf(t.credit), ''], forPrint));
      if (r.moves.length) parts.push(h('h3', { class: 'xh' }, T('boxMoves')), grid([[T('docType')], [T('docNo')], [T('boxCol')], [T('counterAcct')], [T('memo')], [T('moneyIn'), 1], [T('moneyOut'), 1]],
        r.moves.map(x => [x.doc_type || T('src.' + x.source), h('span', { class: 'ltr-num' }, x.ref || ''), x.box_name || '', h('span', null, x.party_name || x.account_name, x.party_name ? h('small', { class: 'muted' }, ' · ' + x.account_name) : null), h('span', { class: 'small' }, x.memo || ''),
          x.amount_in ? h('b', { class: 'ok' }, nf(x.amount_in)) : '', x.amount_out ? h('b', { class: 'bad' }, nf(x.amount_out)) : '']),
        [span(5, T('total')), nf(t.receipts), nf(t.payments)], forPrint));
      if (r.expenses.length) parts.push(h('h3', { class: 'xh' }, T('exp')), grid([[T('category')], [T('note')], [T('amount'), 1]], r.expenses.map(e => [T('cat.' + e.category), F.memoText(e.memo), nf(e.amount)]), [span(2, T('total')), nf(t.expenses)], forPrint));
      if (r.deliveries.length) parts.push(h('h3', { class: 'xh' }, T('pur')), grid([[T('docNo')], [T('supplierCol')], [T('fuel')], [T('qty'), 1], [T('total'), 1]], r.deliveries.map(x => [x.ref || '', x.supplier_name || '', x.fuel_name, volNum(x.quantity_ml, 2), nf(x.total)]), [span(4, T('total')), nf(t.deliveries)], forPrint));
      if (r.boxes.length) parts.push(h('h3', { class: 'xh' }, T('box')), grid([[T('code')], [T('boxCol')], [T('openingBal'), 1], [T('moneyIn'), 1], [T('moneyOut'), 1], [T('closingBal'), 1]],
        r.boxes.map(b => [h('span', { class: 'ltr-num' }, b.code), h('span', null, b.name_ar, b.fc ? h('small', { class: 'muted' }, ` · ${nf0(b.fc.closing)} ${b.currency}`) : null), nf(b.opening), b.debit ? nf(b.debit) : '', b.credit ? nf(b.credit) : '', h('b', null, nf(b.closing))]), null, forPrint));
      if (r.tanks.length) parts.push(h('h3', { class: 'xh' }, T('tankLevels')), grid([[T('tank')], [T('fuel')], [T('openingQty'), 1], [T('received'), 1], [T('soldQty'), 1], [T('closingQty'), 1]],
        r.tanks.map(k => [k.tank_name, k.fuel_name, volNum(k.opening_ml, 2), k.in_ml ? volNum(k.in_ml, 2) : '', k.out_ml ? volNum(k.out_ml, 2) : '', h('b', null, volNum(k.closing_ml, 2))]), null, forPrint));
      return parts;
    };
    const run = guard(async () => { S.dyDate = d.value; r = await api('GET', sp('/reports/daily?date=' + d.value)); out.replaceChildren(sec(h('span', null, T('dayReport'), ' — ', fdate(r.date)), ...body(false))); });
    /* the day's closing figures as a WhatsApp message to the owner (the number is remembered on this device) */
    const waDay = () => {
      if (!r) return; const t = r.totals, b = S.brand || {}, cur = F.curWord ? F.curWord() : '', dd = String(r.date).split('-').reverse().join('/');
      const L = [`*${b.name || (S.st && S.st.name) || 'FuelPro'}*`, `${T('dayReport')} — ${dd}`, '',
        `${T('volSold')}: ${vol(t.qty_ml, 2)}`, `${T('sales')}: *${nf(t.amount)} ${cur}*`, `${T('cashSales')}: ${nf(t.cash)}`, `${T('creditSales')}: ${nf(t.credit)}`, `${T('grossProfit')}: ${nf(t.gross_profit)}`];
      if (r.fuels.length > 1) { L.push('', `${T('salesByFuel')}:`); for (const f of r.fuels) L.push(`• ${f.fuel_name}: ${volNum(f.qty_ml, 2)} — ${nf(f.amount)}`); }
      if (t.expenses) L.push('', `${T('exp')}: ${nf(t.expenses)}`);
      if (t.receipts || t.payments) L.push(`${T('moneyIn')}: ${nf(t.receipts || 0)} · ${T('moneyOut')}: ${nf(t.payments || 0)}`);
      if (t.deliveries) L.push(`${T('pur')}: ${nf(t.deliveries)}`);
      const boxes = r.boxes.filter(x => x.closing); if (boxes.length) { L.push('', `${T('box')} (${T('closingBal')}):`); for (const x of boxes.slice(0, 8)) L.push(`• ${x.name_ar}: ${nf(x.closing)}`); }
      if (r.tanks.length) { L.push('', `${T('tankLevels')}:`); for (const k of r.tanks) L.push(`• ${k.tank_name}: ${volNum(k.closing_ml, 2)}`); }
      F.waDialog('', L.join('\n'), T('waDayHint'), 'fp.waOwner', { kind: 'owner_day' });
    };
    const dayPdf = (tg) => {
      if (!r || !F.reportPdf) return; const t = r.totals, dd = String(r.date).split('-').reverse().join('-');
      const rows = r.fuels.map(f => [f.fuel_name, volNum(f.qty_ml, 2), priceShow(f.price_e4), nf(f.cash), f.credit ? nf(f.credit) : '', nf(f.amount), nf(f.amount - (f.cogs || 0))]);
      const sections = [];
      if (r.expenses.length) sections.push({ title: T('exp'), cols: [{ k: T('category'), w: 30 }, { k: T('note'), w: 50 }, { k: T('amount'), w: 20, num: true }], rows: r.expenses.map(e => [T('cat.' + e.category), e.memo || '', nf(e.amount)]), total: [T('total'), '', nf(t.expenses)] });
      const bx = r.boxes.filter(b => b.closing || b.debit || b.credit);
      if (bx.length) sections.push({ title: T('box'), cols: [{ k: T('boxCol'), w: 34 }, { k: T('openingBal'), w: 17, num: true }, { k: T('moneyIn'), w: 16, num: true }, { k: T('moneyOut'), w: 16, num: true }, { k: T('closingBal'), w: 17, num: true, bold: true }],
        rows: bx.map(x => ({ cells: [x.name_ar, nf(x.opening), x.debit ? nf(x.debit) : '', x.credit ? nf(x.credit) : '', nf(x.closing)], color: [null, null, null, null, x.closing < 0 ? '#b4372c' : null] })) });
      if (r.tanks.length) sections.push({ title: T('tankLevels'), cols: [{ k: T('tank'), w: 30 }, { k: T('fuel'), w: 16 }, { k: T('openingQty'), w: 14, num: true }, { k: T('received'), w: 13, num: true }, { k: T('soldQty'), w: 13, num: true }, { k: T('closingQty'), w: 14, num: true, bold: true }],
        rows: r.tanks.map(k => [k.tank_name, k.fuel_name, volNum(k.opening_ml, 2), k.in_ml ? volNum(k.in_ml, 2) : '', k.out_ml ? volNum(k.out_ml, 2) : '', volNum(k.closing_ml, 2)]) });
      return F.reportPdf({ tg, title: T('dayReport'), periodText: dd, key: 'day',
        summary: [{ k: T('volSold'), v: vol(t.qty_ml, 2) }, { k: T('cashSales'), v: nf(t.cash) }, { k: T('creditSales'), v: nf(t.credit) }, { k: T('sales'), v: nf(t.amount), main: true }],
        tableTitle: T('salesByFuel'), sections,
        cols: [{ k: T('fuel'), w: 16 }, { k: T('qty'), w: 12, num: true }, { k: T('price', { u: F.uLbl() }), w: 10, num: true }, { k: T('cashSales'), w: 16, num: true }, { k: T('creditSales'), w: 15, num: true }, { k: T('total'), w: 17, num: true, bold: true }, { k: T('grossProfit'), w: 14, num: true }],
        rows, total: [T('total'), volNum(t.qty_ml, 2), '', nf(t.cash), nf(t.credit), nf(t.amount), nf(t.gross_profit)], text: `${T('dayReport')} — ${dd}\n${T('sales')}: ${nf(t.amount)} · ${T('grossProfit')}: ${nf(t.gross_profit)}` });
    };
    const step = (n) => () => { const v = addDay(d.value || todayIso(), n); if (v > todayIso()) return; d.value = v; run(); };
    const doPrint = async () => { if (!r) return; await brand(); F.printDoc(`${T('dayReport')} ${r.date}`, h('div', { class: 'a4 xdoc' }, F.letterhead(T('dayReport'), slash(r.date)), ...body(true), signs('cashierSig', 'accountantSig', 'managerSig'), foot())); };
    main.append(sec(T('day'), h('div', { class: 'row' }, h('button', { class: 'btn ghost sm', onclick: step(-1) }, '→ ', T('prevDay')), field(T('date'), d), h('button', { class: 'btn ghost sm', onclick: step(1) }, T('nextDay'), ' ←'),
      h('button', { class: 'btn', onclick: run }, T('run')), h('button', { class: 'btn gold-btn', onclick: doPrint }, '⎙ ', T('printPdf')), F.waDialog ? h('button', { class: 'btn wa-btn', onclick: waDay }, F.waIcon(), ' ', T('waSend')) : null, F.reportPdf ? h('button', { class: 'btn wa-btn', onclick: guard(dayPdf) }, F.waIcon(), ' ', T('waPdf')) : null, ...(F.pdfDirect ? F.pdfDirect('owner', null, () => dayPdf(true)) : []))), out);
    await run();
  };

  /* ================================ CASH & BANK BOXES (حركة الصناديق والبنوك) ================================ */
  F.VIEWS.box = async (main) => {
    const from = dateIn('bxFrom', S.bxFrom || monthStart()), to = dateIn('bxTo', S.bxTo || todayIso()); const out = h('div', { class: 'stack' }); let r = null;
    const tbl = (forPrint) => grid([[T('code')], [T('boxCol')], [T('openingBal'), 1], [T('moneyIn'), 1], [T('moneyOut'), 1], [T('closingBal'), 1], [T('inCur'), 1], forPrint ? null : ['']].filter(Boolean),
      r.boxes.map(b => [h('span', { class: 'ltr-num' }, b.code), h('b', null, b.name_ar), nf(b.opening), b.debit ? nf(b.debit) : '', b.credit ? nf(b.credit) : '',
        h('b', { class: b.closing < 0 ? 'bad' : '' }, nf(b.closing)), b.fc ? h('span', { class: 'ltr-num' }, nf0(b.fc.closing), ' ', b.currency) : '',
        forPrint ? null : h('span', { class: 'nowrap' }, h('button', { class: 'btn ghost sm', onclick: () => days(b) }, T('byDay')), ' ', h('button', { class: 'btn ghost sm', onclick: () => goStmt(b.account_id) }, T('stmtShort')))].filter(x => x !== null)),
      [span(2, T('total') + ' (' + r.boxes.length + ')'), nf(r.totals.opening), nf(r.totals.debit), nf(r.totals.credit), nf(r.totals.closing), '', forPrint ? null : ''].filter(x => x !== null), forPrint, (i) => r.boxes[i].closing < 0 ? 'over' : '');
    const days = guard(async (b) => {
      const x = await api('GET', sp(`/reports/boxes?from=${from.value}&to=${to.value}&box_account_id=${b.account_id}`));
      const t = (pr) => grid([[T('date')], [T('moneyIn'), 1], [T('moneyOut'), 1], [T('movesN'), 1], [T('balance'), 1]],
        [[T('openingBal'), '', '', '', h('b', null, nf(b.opening))], ...x.days.map(d => [pr ? slash(d.date) : fdate(d.date), d.debit ? nf(d.debit) : '', d.credit ? nf(d.credit) : '', String(d.moves), h('b', null, nf(d.balance))])],
        [span(1, T('total')), nf(b.debit), nf(b.credit), '', nf(b.closing)], pr);
      const m = modal(`${b.code} · ${b.name_ar}`, h('div', { class: 'stack' }, t(false), h('div', { class: 'row' }, h('button', { class: 'btn gold-btn', onclick: async () => { await brand(); m.remove();
        F.printDoc(`${b.name_ar} ${x.from}_${x.to}`, h('div', { class: 'a4 xdoc' }, F.letterhead(T('boxDays') + ': ' + b.name_ar, slash(x.from) + ' — ' + slash(x.to)), t(true), signs('cashierSig', 'accountantSig', 'managerSig'), foot())); } }, '⎙ ', T('printPdf')),
        h('button', { class: 'btn ghost', onclick: () => { m.remove(); goStmt(b.account_id); } }, T('stmt'))))); m.classList.add('wide');
    });
    const run = guard(async () => { S.bxFrom = from.value; S.bxTo = to.value; r = await api('GET', sp(`/reports/boxes?from=${from.value}&to=${to.value}`));
      const cashT = r.boxes.filter(b => b.kind !== 'bank' && !b.currency).reduce((s, b) => s + b.closing, 0), bankT = r.boxes.filter(b => b.kind === 'bank' && !b.currency).reduce((s, b) => s + b.closing, 0);
      out.replaceChildren(h('div', { class: 'xtiles' }, tile(T('openingBal'), nf(r.totals.opening)), tile(T('moneyIn'), nf(r.totals.debit)), tile(T('moneyOut'), nf(r.totals.credit)), tile(T('closingBal'), nf(r.totals.closing), 'gold')),
        h('p', { class: 'hint' }, T('boxKindCash'), ': ', h('b', null, nf(cashT)), ' · ', T('boxKindBank'), ': ', h('b', null, nf(bankT)), ...r.boxes.filter(b => b.fc).map(b => ` · ${b.name_ar}: ${nf0(b.fc.closing)} ${b.currency}`)), tbl(false)); });   // no trailing «·» when there is no foreign-currency box
    const doPrint = async () => { if (!r) return; await brand(); F.printDoc(`${T('boxesReport')} ${r.from}_${r.to}`, h('div', { class: 'a4 xdoc' }, F.letterhead(T('boxesReport'), slash(r.from) + ' — ' + slash(r.to)), tbl(true), signs('cashierSig', 'accountantSig', 'managerSig'), foot())); };
    /* the boxes report as an A4 PDF for WhatsApp (0.25): cash and bank boxes, negative closing balances in red */
    const boxPdf = (tg) => {
      if (!r || !F.reportPdf) return; const per = slash(r.from) + ' — ' + slash(r.to);
      return F.reportPdf({ tg, title: T('boxesReport'), periodText: per, key: 'boxes',
        summary: [{ k: T('openingBal'), v: nf(r.totals.opening) }, { k: T('moneyIn'), v: nf(r.totals.debit) }, { k: T('moneyOut'), v: nf(r.totals.credit) }, { k: T('closingBal'), v: nf(r.totals.closing), main: true }],
        cols: [{ k: T('code'), w: 10 }, { k: T('boxCol'), w: 30 }, { k: T('openingBal'), w: 15, num: true }, { k: T('moneyIn'), w: 15, num: true }, { k: T('moneyOut'), w: 15, num: true }, { k: T('closingBal'), w: 15, num: true, bold: true }],
        rows: r.boxes.map(b => ({ cells: [b.code, b.name_ar, nf(b.opening), b.debit ? nf(b.debit) : '', b.credit ? nf(b.credit) : '', nf(b.closing)], color: [null, null, null, null, null, b.closing < 0 ? '#b4372c' : null] })),
        total: [T('total'), '', nf(r.totals.opening), nf(r.totals.debit), nf(r.totals.credit), nf(r.totals.closing)],
        text: `${T('boxesReport')} — ${per}\n${T('closingBal')}: ${nf(r.totals.closing)}` });
    };
    main.append(sec(T('box'), h('p', { class: 'hint' }, T('boxHelp')), h('div', { class: 'row' }, field(T('from'), from), field(T('to'), to), h('button', { class: 'btn', onclick: run }, T('run')), h('button', { class: 'btn gold-btn', onclick: doPrint }, '⎙ ', T('printPdf')),
      F.reportPdf ? h('button', { class: 'btn wa-btn', onclick: guard(boxPdf) }, F.waIcon(), ' ', T('waPdf')) : null, ...(F.pdfDirect ? F.pdfDirect('owner', null, () => boxPdf(true)) : []))), out);
    await run();
  };

  /* ================================ COLLECTIONS FOLLOW-UP (متابعة التحصيل) ================================ */
  /* a polite payment reminder for one customer (sent from the collections screen through WhatsApp) */
  const waReminder = (c) => {
    const b = S.brand || {}, cur = F.curWord ? F.curWord() : (S.st ? S.st.currency : '');
    return [`${T('waHello')} ${c.name}`, '', `${T('waRemindBody')}`, `*${T('balance')}: ${nf(c.balance)} ${cur}*`,
      c.last_credit ? `${T('lastPay')}: ${String(c.last_credit).slice(0, 10).split('-').reverse().join('/')}${c.last_credit_amount ? ' — ' + nf(c.last_credit_amount) : ''}` : null,
      '', T('waThanks'), `*${b.name || (S.st && S.st.name) || ''}*`, b.phones ? '☎ ' + b.phones : null].filter(x => x !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  };
  F.VIEWS.col = async (main) => {
    const dd = h('input', { type: 'number', min: 0, max: 3650, class: 'yr', value: S.colDays ?? 0 }), q = h('input', { type: 'search', placeholder: T('searchParty'), value: S.colQ || '' });
    const ov = h('input', { type: 'checkbox', checked: !!S.colOver }); const out = h('div', { class: 'stack' }); let r = null;
    const rows = () => r.rows.filter(c => (!q.value.trim() || c.name.includes(q.value.trim()) || (c.ref || '').startsWith(q.value.trim())) && (!ov.checked || c.over_limit));
    const tbl = (forPrint) => { const list = rows();
      const ph = list.some(c => c.phone), lim = list.some(c => c.credit_limit);
      const cols = [['#'], [T('acctNo')], [T('customer')], ph ? [T('phone')] : null, [T('balance'), 1], lim ? [T('creditLimit'), 1] : null, [T('lastSale')], [T('lastPay')], [T('lastPayAmt'), 1], [T('daysSince'), 1], forPrint ? null : ['']];
      const keep = cols.map(c => c !== null);
      const pick = (arr) => arr.filter((_, i) => keep[i]);
      return grid(cols.filter(Boolean),
        list.map((c, i) => pick([String(i + 1), h('span', { class: 'ltr-num' }, c.ref || ''), h('b', null, c.name), h('span', { class: 'ltr-num' }, c.phone || ''), h('b', null, nf(c.balance)), c.credit_limit ? nf(c.credit_limit) : '—',
          c.last_debit ? (forPrint ? slash(c.last_debit) : F.fdate(c.last_debit)) : '', c.last_credit ? (forPrint ? slash(c.last_credit) : F.fdate(c.last_credit)) : h('span', { class: 'bad' }, T('neverPaid')),   /* paper: DD/MM, screen: the reader's date format */ c.last_credit_amount ? nf(c.last_credit_amount) : '',
          h('span', { class: 'nb ' + c.band }, c.days_since_payment ?? '—'), h('div', { class: 'nowrap' }, h('button', { class: 'btn ghost sm nowrap', onclick: () => goCust(c.id) }, T('stmtShort')),
            c.balance > 0 && F.waDialog ? h('button', { class: 'btn ghost sm wa-mini', title: T('waRemind'), 'aria-label': T('waRemind'), onclick: () => (F.sendMsg ? F.sendMsg('remind', c.id) : F.waDialog(c.phone, waReminder(c))) }, F.waIcon()) : null)])),
        [span(3 + (ph ? 1 : 0), T('total') + ' (' + list.length + ')'), nf(list.reduce((s, c) => s + c.balance, 0)), ...Array(4 + (lim ? 1 : 0) + (forPrint ? 0 : 1)).fill('')], forPrint, (i) => list[i].over_limit ? 'over' : '');
    };
    const draw = () => { S.colQ = q.value; S.colOver = ov.checked; out.replaceChildren(
      h('div', { class: 'xtiles' }, tile(T('totalOwed'), nf(r.total), 'gold'), tile(T('band1'), nf(r.bands.b1)), tile(T('band2'), nf(r.bands.b2)), tile(T('band3'), nf(r.bands.b3)), tile(T('band4'), nf(r.bands.b4), r.bands.b4 ? 'red' : ''), tile(T('overLimit'), String(r.over_limit))), tbl(false)); };
    const run = guard(async () => { S.colDays = +dd.value || 0; r = await api('GET', sp('/reports/collections?days=' + (+dd.value || 0))); draw(); });
    q.addEventListener('input', () => r && draw()); ov.onchange = () => r && draw();
    /* reminders queue: every customer of the current list who owes money, one tap each, ticked once opened today */
    const queue = guard(async () => {
      if (!r || !F.waNumber) return;
      const key = 'fp.remind.' + todayIso(); let done = new Set();
      try { done = new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { /* optional */ }
      const mark = (id, row, btn) => { done.add(id); try { localStorage.setItem(key, JSON.stringify([...done])); } catch { /* optional */ } row.classList.add('sent'); btn.textContent = '✓ ' + T('waSent'); };
      const list = rows().filter(c => c.balance > 0).sort((a, b) => b.balance - a.balance);
      /* the texts come from the «payment reminder» template, written by the server from the books (one request for the list) */
      const texts = new Map();
      for (let i = 0; i < list.length; i += 500) {
        const part = list.slice(i, i + 500); if (!part.length) break;
        for (const m of await api('GET', sp(`/msg/compose?kind=remind&lang=${F.P.lang}&ids=${part.map(c => c.id).join(',')}`))) texts.set(m.party_id, m.text);
      }
      const textOf = (c) => texts.get(c.id) || waReminder(c);
      const items = list.map(c => {
        const num = F.waNumber(c.phone), row = h('div', { class: 'qrow' + (done.has(c.id) ? ' sent' : '') });
        const info = h('div', { class: 'qi' }, h('b', null, c.name), h('span', { class: 'muted small' }, nf(c.balance), c.days_since_payment != null ? ` · ${c.days_since_payment} ${T('daysShort')}` : ''));
        let btn;
        if (!num) {
          /* no number on file: type it here once; it is saved on the customer (needs the customer.edit permission) and the row turns into a WhatsApp button */
          const inp = h('input', { type: 'tel', dir: 'ltr', inputmode: 'tel', placeholder: '7XXXXXXXX', 'aria-label': T('phone'), style: 'width:9.5em;min-height:36px' });
          const save = h('button', { class: 'btn ghost sm', type: 'button', onclick: guard(async () => {
            const v = inp.value.trim(); if (!F.waNumber(v)) return toast(T('noPhone'));
            await api('PATCH', sp('/customers/' + c.id), { phone: v }); c.phone = v; if (S.customers) { const k = S.customers.find(x => x.id === c.id); if (k) k.phone = v; }
            toast(T('saved')); queue();
          }) }, T('save'));
          btn = h('div', { class: 'row', style: 'margin:0;gap:6px;flex-wrap:nowrap' }, inp, save);
        } else {
          const wa = h('a', { class: 'btn wa-go sm', target: '_blank', rel: 'noopener', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(textOf(c)) }, F.waIcon(), ' ', done.has(c.id) ? '✓ ' + T('waSent') : T('waSend'));
          const sms = h('a', { class: 'btn ghost sm', href: 'sms:+' + num + '?&body=' + encodeURIComponent(textOf(c)), title: T('smsOpen'), 'aria-label': T('smsOpen') }, F.smsIcon ? F.smsIcon() : 'SMS');
          const log = (ch) => () => { mark(c.id, row, wa); F.logMsg && F.logMsg({ kind: 'remind', party_type: 'customer', party_id: c.id }, ch); };
          wa.addEventListener('click', log('wa')); sms.addEventListener('click', log('sms'));
          btn = h('div', { class: 'row', style: 'margin:0;gap:6px;flex-wrap:nowrap' }, wa, sms);
        }
        row.append(info, btn); return row;
      });
      const n = list.filter(c => F.waNumber(c.phone)).length;
      document.querySelectorAll('.modal').forEach(x => x.remove());
      const autoAll = S.waReady && n ? h('div', { class: 'row', style: 'margin:0' }, h('button', { class: 'btn gold-btn', type: 'button', onclick: guard(async () => {
        if (!confirm(T('waAutoAllQ', { n }))) return;
        const r = await api('POST', sp('/wa/send'), { kind: 'remind', ids: list.filter(c => F.waNumber(c.phone)).map(c => c.id) });
        document.querySelectorAll('.modal').forEach(x => x.remove()); toast(T('waAutoAllDone', { n: r.queued })); }) }, F.waIcon(), ' ', T('waAutoAll', { n }))) : null;
      modal(T('waQueue'), h('div', { class: 'stack', style: 'gap:10px' }, h('p', { class: 'hint', style: 'margin:0' }, T('waQueueHint', { n, m: list.length })), autoAll, h('div', { class: 'qlist' }, items.length ? items : h('p', { class: 'muted' }, T('noData')))));
    });
    const colPdf = (tg) => {
      if (!r || !F.reportPdf) return; const list = rows().filter(c => c.balance > 0).sort((a, b) => b.balance - a.balance), asOf = String(r.as_of).split('-').reverse().join('-');
      return F.reportPdf({ tg, title: T('colReport'), periodText: T('asOf') + ' ' + asOf, key: 'collections',
        summary: [{ k: T('band1'), v: nf(r.bands.b1) }, { k: T('band2'), v: nf(r.bands.b2) }, { k: T('band4'), v: nf(r.bands.b4) }, { k: T('totalOwed'), v: nf(r.total), main: true }],
        cols: [{ k: '#', w: 4, center: true }, { k: T('acctNo'), w: 10, center: true }, { k: T('customer'), w: 28 }, { k: T('balance'), w: 16, num: true, bold: true }, { k: T('lastPay'), w: 13, center: true }, { k: T('lastPayAmt'), w: 17, num: true }, { k: T('daysSince'), w: 9, center: true }],
        rows: list.map((c, i) => ({ cells: [String(i + 1), c.ref || '', c.name, nf(c.balance), c.last_credit ? String(c.last_credit).slice(0, 10).split('-').reverse().join('-') : T('neverPaid'), c.last_credit_amount ? nf(c.last_credit_amount) : '', c.days_since_payment != null ? String(c.days_since_payment) : '—'], color: [null, null, null, c.over_limit ? '#b4372c' : null] })),
        total: [String(list.length), '', T('total'), nf(list.reduce((s, c) => s + c.balance, 0)), '', '', ''] });
    };
    const doPrint = async () => { if (!r) return; await brand(); F.printDoc(`${T('colReport')} ${r.as_of}`, h('div', { class: 'a4 wide-doc xdoc' }, F.letterhead(T('colReport'), T('asOf') + ' ' + slash(r.as_of) + (r.days ? ' · ' + T('noPayFor') + ' ' + r.days : '')), tbl(true), signs('accountantSig', 'managerSig'), foot())); };
    const exp = () => r && csv(`collections-${r.as_of}.csv`, ['ref', 'name', 'phone', 'balance', 'credit_limit', 'last_sale', 'last_payment', 'last_payment_amount', 'days_since'],
      rows().map(c => [c.ref || '', c.name, c.phone || '', (c.balance / 10 ** dec()).toFixed(2), (c.credit_limit / 10 ** dec()).toFixed(2), c.last_debit || '', c.last_credit || '', (c.last_credit_amount / 10 ** dec()).toFixed(2), c.days_since_payment ?? '']));
    main.append(sec(T('col'), h('p', { class: 'hint' }, T('colHelp')), h('div', { class: 'row' }, field(T('noPayFor'), dd), h('button', { class: 'btn', onclick: run }, T('run')), field(T('search'), q), h('label', { class: 'chk' }, ov, ' ', T('overLimit')),
      h('button', { class: 'btn ghost sm', onclick: exp }, 'CSV'), h('button', { class: 'btn gold-btn', onclick: doPrint }, '⎙ ', T('printPdf')), F.waDialog ? h('button', { class: 'btn wa-btn', onclick: queue }, F.waIcon(), ' ', T('waQueue')) : null, F.reportPdf ? h('button', { class: 'btn wa-btn', onclick: guard(colPdf) }, F.waIcon(), ' ', T('waPdf')) : null, ...(F.pdfDirect ? F.pdfDirect('owner', null, () => colPdf(true)) : []))), out);
    await run();
  };

  /* ================================ JOURNAL BOOK (دفتر اليومية) ================================ */
  F.VIEWS.jbook = async (main) => {
    const from = dateIn('jbFrom', S.jbFrom || monthStart()), to = dateIn('jbTo', S.jbTo || todayIso());
    const q = h('input', { type: 'search', placeholder: T('jSearch'), value: S.jbQ || '' }); const out = h('div', { class: 'stack' }); let js = [], capped = false;
    const ty = sel('jbType', [['', T('allTypes')]], S.jbType || '');
    const MAX = 3000;
    const shown = () => js.filter(j => !ty.value || (j.doc_type || T('src.' + j.source)) === ty.value);
    /* on screen: the first STEP entries, then «show more / show all» — a month can hold 2,000+ lines, and laying out that many rows
       took seconds on a phone. The totals still count every entry, and the printed book always holds all of them. */
    const STEP = matchMedia('(max-width:600px)').matches ? 25 : matchMedia('(max-width:900px)').matches ? 50 : 80; let showN = STEP;   // first batch small enough to open within 220 ms; «show more» brings the rest   // the phone shows fewer entries at a time: a long ledger opens fast there too
    const tbl = (forPrint) => { const list = shown(); let td = 0; const hn = list.some(j => j.lines.some(l => l.memo));
      for (const j of list) for (const l of j.lines) td += l.debit;
      const body = (forPrint ? list : list.slice(0, showN)).flatMap((j, n) => {
        return j.lines.map((l, i) => h('tr', { class: (n % 2 ? 'zb ' : '') + (i === 0 ? 'jfirst' : '') },
          i === 0 ? h('td', { rowspan: j.lines.length, class: 'nowrap' }, forPrint ? slash(j.business_date) : fdate(j.business_date)) : null,
          i === 0 ? h('td', { rowspan: j.lines.length, class: 'ltr-num' }, j.ref || '#' + j.id) : null,
          i === 0 ? h('td', { rowspan: j.lines.length, class: 'small' }, j.doc_type || T('src.' + j.source), j.memo ? h('div', { class: 'muted' }, j.memo) : null) : null,
          h('td', { class: 'ltr-num' }, l.code), h('td', null, l.name_ar, l.party_name ? h('small', { class: 'muted' }, ' · ' + l.party_name) : null), hn ? h('td', { class: 'small' }, l.memo || '') : null,
          h('td', { class: 'num' }, l.debit ? nf(l.debit) : ''), h('td', { class: 'num' }, l.credit ? nf(l.credit) : ''))); });
      const rest = forPrint ? 0 : list.length - Math.min(showN, list.length);
      const more = rest > 0 ? h('div', { class: 'row noprint' }, h('span', { class: 'muted small' }, T('shownOf', { n: Math.min(showN, list.length), m: list.length })),
        h('button', { class: 'btn ghost sm', onclick: () => { showN += STEP; draw(true); } }, T('loadMore'), ` (+${Math.min(STEP, rest)})`),
        h('button', { class: 'btn ghost sm', 'data-expand': '1', onclick: () => { showN = list.length; draw(true); } }, T('showAllN', { n: list.length }))) : null;
      return h('div', null, h('div', { class: forPrint ? 'tw-print' : 'tw' }, h('table', { class: 'stmt jbook' },
        h('thead', null, h('tr', null, [T('date'), T('docNo'), T('docType'), T('code'), T('account'), hn ? T('note') : null, T('debit'), T('creditCol')].filter(x => x !== null).map((x, i, a) => h('th', { class: i >= a.length - 2 ? 'num' : '' }, x)))),
        h('tbody', null, body.length ? body : h('tr', null, h('td', { colspan: hn ? 8 : 7, class: 'muted' }, T('noData')))),
        h('tfoot', null, h('tr', null, h('td', { colspan: hn ? 6 : 5 }, T('total'), ' — ', T('entriesN'), ': ', list.length), h('td', { class: 'num' }, nf(td)), h('td', { class: 'num' }, nf(td)))))), more);
    };
    const draw = (keep) => { if (!keep) showN = STEP; S.jbType = ty.value; out.replaceChildren(...(capped ? [h('p', { class: 'note' }, T('tooMany', { n: MAX }))] : []), tbl(false)); if (F.fitTables) F.fitTables(out); };   // columns fitted before the first paint
    const run = guard(async () => {
      S.jbFrom = from.value; S.jbTo = to.value; S.jbQ = q.value; js = []; capped = false; let before = '';
      for (;;) { const page = await api('GET', sp(`/journals?from=${from.value}&to=${to.value}&status=posted&limit=200${before}${q.value.trim() ? '&q=' + encodeURIComponent(q.value.trim()) : ''}`));
        js.push(...page); if (page.length < 200) break; if (js.length >= MAX) { capped = true; break; } before = '&before_id=' + page[page.length - 1].id; }
      js.sort((a, b) => a.business_date.localeCompare(b.business_date) || a.id - b.id);
      const types = [...new Set(js.map(j => j.doc_type || T('src.' + j.source)))].sort((a, b) => a.localeCompare(b, 'ar'));
      ty.replaceChildren(h('option', { value: '' }, T('allTypes')), ...types.map(t => h('option', { value: t, selected: t === S.jbType ? '' : null }, t))); draw();
    });
    ty.onchange = () => draw(); q.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
    const doPrint = async () => { await brand(); if (F.P2) return F.P2.jbook({ from: from.value, to: to.value, type: ty.value, list: shown() }); F.printDoc(`${T('jbook')} ${from.value}_${to.value}`, h('div', { class: 'a4 wide-doc xdoc' }, F.letterhead(T('jbook'), slash(from.value) + ' — ' + slash(to.value) + (ty.value ? ' · ' + ty.value : '')), tbl(true), signs('accountantSig', 'auditorSig', 'managerSig'), foot())); };
    main.append(sec(T('jbook'), h('p', { class: 'hint' }, T('jbookHelp')), h('div', { class: 'row' }, field(T('from'), from), field(T('to'), to), field(T('docType'), ty), field(T('search'), q), h('button', { class: 'btn', onclick: run }, T('run')),
      h('button', { class: 'btn gold-btn', onclick: doPrint }, '⎙ ', T('printPdf')))), out);
    /* the screen opens at once with a placeholder; the book (fetched 200 entries a request) fills it when it has arrived */
    out.replaceChildren(h('div', { class: 'skel', 'aria-busy': 'true' }, h('div', { class: 'sk big' }))); run();
  };

  /* ================================ YEAR-END CLOSING (إقفال السنة المالية) ================================ */
  F.VIEWS.yc = async (main) => {
    const yr = h('input', { type: 'number', class: 'yr', min: 2000, max: 2100, value: S.ycYear || todayIso().slice(0, 4) }); const out = h('div', { class: 'stack' });
    const ended = (y) => todayIso() >= `${y}-12-31`;
    const run = guard(async () => { S.ycYear = yr.value; const r = await api('GET', '/api/accounting/year-close?year=' + yr.value);
      out.replaceChildren(...r.stations.map(s => {
        const inc = s.rows.filter(x => x.type === 'income'), exp = s.rows.filter(x => x.type === 'expense');
        const lines = [...inc, ...exp].map(x => [h('span', { class: 'ltr-num' }, x.code), x.name_ar, x.balance < 0 ? nf(-x.balance) : '', x.balance > 0 ? nf(x.balance) : '']); lines.push(
          [h('span', { class: 'ltr-num' }, s.retained_account.code), h('b', null, s.retained_account.name_ar, ' — ', T('toRetained')), s.net_profit < 0 ? h('b', null, nf(-s.net_profit)) : '', s.net_profit > 0 ? h('b', null, nf(s.net_profit)) : '']);
        return sec(h('span', null, s.station_name, ' — ', s.closed ? h('span', { class: 'pill posted' }, T('ycClosed'), ' #', s.closed.id) : h('span', { class: 'pill draft' }, T('ycOpen'))),
          h('div', { class: 'xtiles' }, tile(T('incomeTotal'), nf(s.income)), tile(T('expenseTotal'), nf(s.expense)), tile(s.net_profit >= 0 ? T('netProfit') : T('netLoss'), nf(Math.abs(s.net_profit)), s.net_profit >= 0 ? 'gold' : 'red')),
          h('h3', { class: 'xh' }, T('ycPreview'), ' — 31/12/', r.year), grid([[T('code')], [T('account')], [T('debit'), 1], [T('creditCol'), 1]], lines, null, false));
      }), r.stations.some(s => s.closed)
        ? h('div', { class: 'card' }, h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => F.askReason(guard(async (reason) => { await api('POST', '/api/accounting/year-reopen', { year: +yr.value, reason }); toast(T('saved')); run(); })) }, T('ycReopen'))))
        : h('div', { class: 'card' }, ended(r.year) ? [h('p', { class: 'hint' }, T('ycViaClose')), h('div', { class: 'row' }, h('a', { class: 'btn', href: '#close' }, T('close')), h('button', { class: 'btn ghost', onclick: () => confirmBox(T('ycConfirm'), guard(async () => {
            const x = await api('POST', '/api/accounting/year-close', { year: +yr.value, lock: false }); toast(T('saved') + ' · ' + x.posted); run(); })) }, T('ycDo')))] : h('p', { class: 'note' }, T('ycNotEnded'))));
    });
    main.append(sec(T('yc'), h('p', { class: 'hint' }, T('ycHelp')), h('div', { class: 'row' }, field(T('year'), yr), h('button', { class: 'btn', onclick: run }, T('run')))), out);
    await run();
  };
  /* ================================ MESSAGES (الرسائل: WhatsApp / SMS templates and the log) ================================ */
  /* the same rule as the server (src/messages.js fill): {var} replaced, a line whose every {var} is empty left out */
  const fillMsg = (body, vars) => String(body).split('\n').filter(l => { const n = [...l.matchAll(/\{(\w+)\}/g)].map(m => m[1]); return !n.length || n.some(k => vars[k]); })
    .map(l => l.replace(/\{(\w+)\}/g, (m, k) => vars[k] || '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  F.VIEWS.msgs = async (main) => {
    const edit = F.cd('config.edit'), b = S.brand || {}, cur = F.curWord ? F.curWord() : '';
    const sample = { name: T('customer') + ' 1', date: slash(todayIso()).split('/').reverse().join('/'), fuel: (S.fuels && S.fuels[0] && S.fuels[0].name) || 'Diesel', qty: '20', price: '500', amount: '10,000 ' + cur,
      paper_no: '1234', balance: '25,000 ' + cur, doc_no: '58', last_pay_date: '01/11/2026', last_pay_amount: '— 5,000 ' + cur, station: b.name || (S.st && S.st.name) || 'FuelPro', phones: b.phones || '' };
    const tpls = await api('GET', '/api/msg/templates?lang=' + F.P.lang);
    if (edit) main.append(await waSection());
    const card = (t) => {
      const ta = h('textarea', { rows: 9, dir: 'auto', 'aria-label': T('mk.' + t.key), readonly: edit ? null : true }); ta.value = t.body;
      const pv = h('pre', { class: 'msg-pv', dir: 'auto' }), state = h('span', { class: 'pill ' + (t.custom ? 'credit' : '') }, T(t.custom ? 'msgCustom' : 'msgDefault'));
      const draw = () => { pv.textContent = fillMsg(ta.value, sample); }; ta.addEventListener('input', draw); draw();
      const put = (v) => { const p = ta.selectionStart ?? ta.value.length; ta.value = ta.value.slice(0, p) + v + ta.value.slice(ta.selectionEnd ?? p); ta.focus(); ta.selectionStart = ta.selectionEnd = p + v.length; draw(); };
      const chips = edit ? h('div', { class: 'msg-vars' }, h('span', { class: 'muted small' }, T('msgVars')), t.vars.map(v => h('button', { class: 'chip', type: 'button', onclick: () => put('{' + v + '}') }, T('mv.' + v)))) : null;
      const save = guard(async (body) => { const r = await api('PUT', '/api/msg/templates/' + t.key, { body, lang: F.P.lang }); ta.value = r.body; state.className = 'pill ' + (r.custom ? 'credit' : ''); state.textContent = T(r.custom ? 'msgCustom' : 'msgDefault'); draw(); toast(T('saved')); });
      return h('section', { class: 'card msg-card' }, h('div', { class: 'row between' }, h('h3', null, T('mk.' + t.key)), state),
        h('div', { class: 'msg-grid' }, h('div', { class: 'stack' }, ta, chips), h('div', { class: 'stack' }, h('span', { class: 'muted small' }, T('msgPreview')), pv)),
        edit ? h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => save(ta.value) }, T('save')), h('button', { class: 'btn ghost', type: 'button', onclick: () => save('') }, T('msgReset'))) : null);
    };
    main.append(sec(T('msgTpl'), h('p', { class: 'hint' }, T('msgsHelp')), h('div', { class: 'stack' }, tpls.map(card))));
    if (!F.cd('report.read')) return;
    const from = dateIn('mgFrom', S.mgFrom || addDay(todayIso(), -30)), to = dateIn('mgTo', S.mgTo || todayIso()), out = h('div');
    const run = guard(async () => { S.mgFrom = from.value; S.mgTo = to.value;
      const rows = await api('GET', sp(`/msg/log?from=${from.value}&to=${to.value}`));
      out.replaceChildren(rows.length ? grid([[F.T('time')], [T('msgKind')], [T('party')], [T('msgChannel')], [T('user')]],
        rows.map(r => [F.fdt(r.at), T('mk.' + r.kind), r.party_name || '—', T('mch.' + r.channel), r.user_name || '']), null, false) : h('p', { class: 'muted' }, T('msgsNone')));
    });
    main.append(await outboxSection());
    main.append(sec(T('msgLog'), h('p', { class: 'hint' }, T('msgLogHint')), h('div', { class: 'row' }, field(T('from'), from), field(T('to'), to), h('button', { class: 'btn', onclick: run }, T('run'))), out));
    await run();
  };

  /* «واتساب التلقائي»: the station's own WhatsApp Business number through Meta's Cloud API (0.55, ADR-51) */
  async function waSection() {
    const w = await api('GET', '/api/wa/settings'), own = ['owner', 'admin'].includes(S.user && S.user.role);
    const en = h('input', { type: 'checkbox', id: 'waEn', checked: w.enabled }), pid = h('input', { id: 'waPid', dir: 'ltr', inputmode: 'tel', autocomplete: 'off', value: w.phone_id, placeholder: '1579840561884352' });
    const tok = h('input', { id: 'waTok', type: 'password', dir: 'ltr', autocomplete: 'off', placeholder: w.token_set ? T('waTokSet') : 'EAAG…' });
    const kinds = Object.fromEntries(w.auto_kinds.map(k => [k, h('input', { type: 'checkbox', checked: !!w.kinds[k] })]));
    const owner = h('input', { id: 'waOwner', type: 'tel', dir: 'ltr', value: w.owner_phone, placeholder: '7XXXXXXXX' });
    const hour = F.sel('waHour', [['', '—'], ...Array.from({ length: 24 }, (_, i) => [String(i), String(i).padStart(2, '0') + ':00'])], w.day_hour == null ? '' : String(w.day_hour));
    const tpl = Object.fromEntries(Object.entries(w.templates).map(([k, t]) => [k, h('input', { dir: 'ltr', value: t.name, 'aria-label': T('mk.' + k) })]));
    const lang = h('input', { id: 'waLang', dir: 'ltr', value: w.lang, style: 'max-width:8em' });
    /* 0.59.0 (ADR-55): Meta direct or 360dialog (prepaid), and which WhatsApp sends: the official API, the phone linked by QR, or both */
    const prov = F.sel('waProv', w.providers.map(k => [k, T('wp.' + k)]), w.provider), route = F.sel('waRoute', w.routes.map(k => [k, T('wr2.' + k)]), w.route);
    const daily = h('input', { id: 'waDaily', type: 'number', min: 1, max: 1000, dir: 'ltr', value: w.web_daily, style: 'max-width:8em' });
    const pidField = F.field(T('waPhoneId'), pid), tokField = F.field(T('waToken'), tok);
    const showProv = () => { const d = prov.value === '360dialog'; pidField.hidden = d; tokField.firstChild.textContent = T(d ? 'waKey360' : 'waToken'); tok.placeholder = w.token_set ? T('waTokSet') : d ? 'API key' : 'EAAG…'; reg.hidden = !d; };
    const regOut = h('span', { class: 'hint' });
    const reg = h('div', { class: 'row', hidden: true }, h('button', { class: 'btn ghost', type: 'button', onclick: guard(async () => {
      const r = await api('POST', '/api/wa/hook/register', { origin: location.origin }); regOut.className = 'hint ' + (r.ok ? 'good' : 'bad'); regOut.textContent = r.ok ? T('waReg360Ok') : T('waTestBad') + ' ' + (r.error || ''); }) }, T('waReg360')), regOut);
    prov.onchange = showProv;
    const isOn = () => !!(w.enabled && w.ready);
    const state = () => h('span', { class: 'pill ' + (isOn() ? 'cash' : '') }, T(isOn() ? 'waOn' : 'waOffState'));
    const head = h('div', { class: 'row between' }, h('h3', null, T('waAutoTitle')), state());
    const save = guard(async () => {
      const b = { enabled: en.checked, phone_id: pid.value.trim(), kinds: Object.fromEntries(Object.entries(kinds).map(([k, c]) => [k, c.checked])), owner_phone: owner.value.trim(), day_hour: hour.value === '' ? null : +hour.value,
        lang: lang.value.trim() || 'ar', templates: Object.fromEntries(Object.entries(tpl).map(([k, i]) => [k, i.value.trim()]).filter(([, v]) => v)),
        provider: prov.value, route: route.value, web_daily: +daily.value || 150 };
      if (tok.value.trim()) b.token = tok.value.trim();
      const secEl = document.getElementById('waSecret'); if (secEl && secEl.value.trim()) b.app_secret = secEl.value.trim();
      Object.assign(w, await api('PUT', '/api/wa/settings', b)); tok.value = ''; tok.placeholder = w.token_set ? T('waTokSet') : 'EAAG…';
      if (secEl) { secEl.value = ''; secEl.placeholder = w.hook && w.hook.secret_set ? T('waSecretSet') : '0123abcd…'; }
      S.waReady = isOn(); head.lastChild.replaceWith(state()); showProv(); toast(T('saved'));
    });
    const tTo = h('input', { type: 'tel', dir: 'ltr', placeholder: '7XXXXXXXX', 'aria-label': T('waTestTo') }), tOut = h('p', { class: 'hint', style: 'margin:0' });
    const testBtn = h('button', { class: 'btn ghost', type: 'button', onclick: guard(async () => {
      const r = await api('POST', '/api/wa/test', { to: tTo.value.trim() }); tOut.textContent = r.ok ? T('waTestOk', { to: r.to }) : r.hint === 'window' ? T('waTestWindow', { to: r.to }) : T('waTestBad') + ' ' + (r.error || ''); tOut.className = 'hint ' + (r.ok ? 'good' : 'bad'); }) }, F.waIcon(), ' ', T('waTest'));
    const kindRow = h('div', { class: 'msg-vars' }, w.auto_kinds.map(k => h('label', { class: 'chk' }, kinds[k], ' ', T('mk.' + (k === 'owner_day' ? 'owner_day' : k)))));
    /* Meta's webhook (0.58.0, ADR-54): the address and token to paste in Meta, the app secret that proves a call is Meta's */
    const hk = w.hook || {}, hookUrl = location.origin + '/api/wa/webhook', local = /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname);
    const sec2 = h('input', { id: 'waSecret', type: 'password', dir: 'ltr', autocomplete: 'off', placeholder: hk.secret_set ? T('waSecretSet') : '0123abcd…', disabled: hk.secret_from_env });
    const copyBtn = (v) => h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(v); toast(T('copied')); } catch { toast(v); } } }, T('tgCopy'));
    const hookBox = own ? h('details', { open: hk.secret_set && hk.last_at ? null : '' }, h('summary', null, T('waHook'), ' ', h('span', { class: 'pill ' + (hk.last_at ? 'cash' : '') }, hk.last_at ? T('waHookLast', { t: F.fdt(hk.last_at) }) : T('waHookNever'))),
      h('p', { class: 'hint' }, T('waHookHelp')), h('ol', { class: 'hint steps' }, ['waHookS1', 'waHookS2', 'waHookS3', 'waHookS4'].map(k => h('li', null, T(k)))), local ? h('p', { class: 'note warn' }, T('waHookLocal')) : null,
      h('div', { class: 'stack' },
        F.field(T('waHookUrl'), h('div', { class: 'row', style: 'margin:0' }, h('code', { class: 'key', dir: 'ltr', style: 'overflow-wrap:anywhere' }, hookUrl), copyBtn(hookUrl))),
        hk.verify_token ? F.field(T('waHookToken'), h('div', { class: 'row', style: 'margin:0' }, h('code', { class: 'key', dir: 'ltr', style: 'overflow-wrap:anywhere' }, hk.verify_token), copyBtn(hk.verify_token))) : null,
        F.field(T('waAppSecret'), sec2))) : null;
    const dis = !own; for (const el of [en, pid, tok, owner, hour, lang, prov, route, daily, ...Object.values(kinds), ...Object.values(tpl)]) el.disabled = dis;
    showProv();
    return sec(null, head, h('p', { class: 'hint' }, T('waAutoHelp')),
      !w.sealed ? h('p', { class: 'note warn' }, T('waNotSealed')) : null,
      w.token_from_env ? h('p', { class: 'hint' }, T('waTokEnv')) : null,
      h('div', { class: 'grid' }, h('label', { class: 'chk' }, en, ' ', T('waEnable')), F.field(T('waRoute'), route), F.field(T('waProvider'), prov), pidField, tokField, F.field(T('waLangCode'), lang)),
      h('p', { class: 'hint' }, T('waRouteHint')), reg,
      h('p', { class: 'muted small', style: 'margin:0' }, T('waKinds')), kindRow,
      h('div', { class: 'grid' }, F.field(T('waOwnerPhone'), owner), F.field(T('waDayHour'), hour)),
      h('details', null, h('summary', null, T('waTplNames')), h('p', { class: 'hint' }, T('waTplHelp')), h('div', { class: 'grid' }, Object.entries(tpl).map(([k, i]) => F.field(T('mk.' + k) + ' (' + w.templates[k].vars.length + ')', i)))),
      hookBox,
      own ? h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: save }, T('save'))) : h('p', { class: 'hint' }, T('waOwnerOnly')),
      own ? h('div', { class: 'row' }, tTo, testBtn) : null, tOut,
      own ? await webBox(w, daily) : null);
  }
  /* «واتساب عبر QR» (0.59.0, ADR-55): link a phone like WhatsApp Web; unofficial, so it says so plainly */
  async function webBox(w, daily) {
    const box = h('div', { class: 'stack' }), qrSlot = h('div', { class: 'qr' }), line = h('p', { class: 'hint', style: 'margin:0' });
    let timer = null;
    const stop = () => { if (timer) { clearTimeout(timer); timer = null; } };
    const draw = (r) => {
      stop();
      const st = r.available ? r.status : 'missing';
      pill.className = 'pill ' + (st === 'open' && !r.paused_until ? 'cash' : ['logged_out', 'banned', 'replaced'].includes(st) || r.paused_until ? 'credit' : '');
      pill.textContent = T('wws.' + st) + (st === 'open' && r.me ? ' — +' + r.me : '');
      let qr = null; if (r.qr) { try { qr = window.QR ? QR.svg(r.qr, 260) : null; } catch { qr = null; } }
      qrSlot.replaceChildren(...(qr ? [qr] : [])); qrSlot.hidden = !qr;
      line.textContent = !r.available ? T(r.reason === 'off' ? 'wwOffEnv' : 'wwMissing') : st === 'qr' ? T('wwScan')
        : st === 'banned' ? T('wwBanned') : st === 'replaced' ? T('wwReplaced') : r.paused_until ? T('wwPaused', { t: F.fdt(r.paused_until.slice(0, 19).replace('T', ' ')) })
        : st === 'open' ? T('wwToday', { n: r.sent_today || 0, m: r.cap_today || daily.value || w.web_daily }) + ' ' + T('wwHours', { h: r.hours || '8-21' }) + (r.cap_today < (+daily.value || w.web_daily) ? ' ' + T('wwWarm') : '')
        : r.error && st !== 'off' ? T('wwErr', { e: r.error }) : '';
      linkBtn.hidden = !r.available || st === 'open' || st === 'qr'; outBtn.hidden = !(['open', 'connecting', 'qr', 'banned', 'replaced'].includes(st));
      testRow.hidden = st !== 'open';
      /* while a QR is shown or the link is being made, look again every 2 s (the QR changes about every 20 s) */
      if (['qr', 'starting', 'connecting'].includes(st) && box.isConnected !== false) timer = setTimeout(() => { if (!box.isConnected) return stop(); api('GET', '/api/wa/web').then(draw, stop); }, 2000);
    };
    const pill = h('span', { class: 'pill' });
    const linkBtn = h('button', { class: 'btn', type: 'button', onclick: guard(async () => draw(await api('POST', '/api/wa/web/start'))) }, F.waIcon(), ' ', T('wwLink'));
    const outBtn = h('button', { class: 'btn ghost', type: 'button', onclick: guard(async () => { if (!confirm(T('wwLogoutQ'))) return; draw(await api('POST', '/api/wa/web/logout')); toast(T('saved')); }) }, T('wwLogout'));
    const to = h('input', { type: 'tel', dir: 'ltr', placeholder: '7XXXXXXXX', 'aria-label': T('waTestTo') }), tOut = h('span', { class: 'hint' });
    const testRow = h('div', { class: 'row' }, to, h('button', { class: 'btn ghost', type: 'button', onclick: guard(async () => {
      const r = await api('POST', '/api/wa/web/test', { to: to.value.trim() }); tOut.className = 'hint ' + (r.ok ? 'good' : 'bad'); tOut.textContent = r.ok ? T('waTestOk', { to: r.to }) : T('waTestBad') + ' ' + (F.D['wwe.' + r.error] ? T('wwe.' + r.error) : r.error || ''); }) }, T('waTest')), tOut);
    box.append(h('div', { class: 'row between' }, h('h3', null, T('wwTitle')), pill), h('p', { class: 'note warn' }, T('wwWarn')), h('p', { class: 'hint' }, T('wwHelp')),
      h('div', { class: 'grid' }, F.field(T('wwDaily'), daily)), qrSlot, line, h('div', { class: 'row' }, linkBtn, outBtn), testRow);
    draw(w.web || { available: false });
    return h('details', { open: w.route !== 'cloud' ? '' : null }, h('summary', null, T('wwTitle')), box);
  }
  /* what the sender did: queued, sent, failed (with Meta's reason), cancelled (no phone / opted out) */
  async function outboxSection() {
    if (!F.cd('report.read')) return '';
    const st = F.sel('obSt', [['', T('all')], ['queued', T('ws.queued')], ['sent', T('ws.sent')], ['failed', T('ws.failed')], ['cancelled', T('ws.cancelled')]], S.obSt || ''), out = h('div');
    const run = guard(async () => { S.obSt = st.value;
      const rows = await api('GET', sp('/wa/outbox' + (st.value ? '?status=' + st.value : '')));
      out.replaceChildren(rows.length ? grid([[T('time')], [T('msgKind')], [T('party')], [T('phone')], [T('status')], [T('note')], ['']],
        rows.map(r => [F.fdt(r.created_at), r.src === 'pdf' ? h('span', null, T('mk.pdf'), r.file_name ? h('div', { class: 'muted small' }, r.file_name) : null) : T('mk.' + r.kind), r.party_name || (r.party_type === 'owner' ? T('owner') : '—'), h('span', { class: 'ltr-num' }, r.to_number),
          h('span', { class: 'stack', style: 'gap:4px' }, h('span', { class: 'pill ' + ({ sent: 'cash', failed: 'credit' })[r.status] || '' }, T('ws.' + r.status), r.channel ? ' · ' + T('ch.' + r.channel) : '', r.channel === 'wa' && r.via === 'web' ? ' (QR)' : ''),
            r.dlv && r.status === 'sent' ? h('span', { class: 'pill ' + ({ delivered: 'cash', read: 'cash', failed: 'credit' })[r.dlv] || '', title: r.dlv_at ? F.fdt(r.dlv_at) : '' }, T('dl.' + r.dlv)) : null),   // what Meta said afterwards (webhook, 0.58.0)
          r.dlv === 'failed' && r.dlv_error ? h('span', { class: 'small ltr bad' }, r.dlv_error)
            : r.last_error ? (D_WR[r.last_error] ? T('wr.' + r.last_error) : h('span', { class: 'small ltr' }, r.last_error)) : r.attempts && r.attempts.includes('|') ? h('span', { class: 'small ltr' }, r.attempts) : (r.tries > 1 ? T('waTries', { n: r.tries }) : ''),
          r.src !== 'pdf' && r.status === 'failed' && F.cd('config.edit') ? h('button', { class: 'btn ghost sm', onclick: guard(async () => { await api('POST', sp(`/wa/outbox/${r.id}/retry`)); toast(T('waQueued')); run(); }) }, T('waRetry')) : '']), null, false)
        : h('p', { class: 'muted' }, T('waOutboxNone')));
    });
    st.onchange = run; await run();
    return sec(T('waOutbox'), h('p', { class: 'hint' }, T('waOutboxHint')), h('div', { class: 'row' }, F.field(T('status'), st), h('button', { class: 'btn ghost', onclick: run }, T('run'))), out);
  }
  const D_WR = { NO_PHONE: 1, OPTED_OUT: 1, WA_OFF: 1, TG_NOT_LINKED: 1, WEB_LATER: 1 };

  function confirmBox(msg, onYes) {
    const m = modal(T('yc'), h('div', { class: 'stack' }, h('p', null, msg), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { m.remove(); onYes(); } }, T('confirmYes')), h('button', { class: 'btn ghost', onclick: () => m.remove() }, T('cancel2')))));
  }
})();
