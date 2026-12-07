'use strict';
/* «قراءات المكائن» and «ترحيل مبيعات المحطة» (0.44.0) — the two daily screens of the old system (MACHIN_MOV, MACHIN_BIL,
   MAC_ARC), kept close to how the station's accountant worked in them: type the machine number, pick the counter, the previous
   reading and the price appear, type the current reading; then per day and fuel «جلب» the readings, type the credit lines,
   the rest is cash. Every number that matters is checked and booked by the server (src/readings.js); this file shows and
   collects. Keyboard: Enter moves to the next field and opens a new line at the end of the table. */
(function () {
  const F = window.FP; if (!F) return;
  const { h, T, S, api, sp, guard, toast, field, sel, sec, cd, money, volNum, volMl, priceShow, todayIso, fdate, modal, askReason, uLbl } = F;
  const tabs = (key, list) => { if (!list.some(([k]) => k === S[key])) S[key] = list[0][0]; return h('div', { class: 'tabs', role: 'tablist' }, list.map(([k, label]) => h('button', { role: 'tab', 'aria-selected': S[key] === k ? 'true' : 'false', onclick: () => { S[key] = k; F.render(); } }, label))); };
  const SUFFIX = / — عداد \d$/;   // « — عداد N» at the end of an imported pump name
  const machineName = (p) => p.name.replace(SUFFIX, '');
  const amountOf = (ml, priceE4) => Math.round(ml * priceE4 / 1e7);   // = src/money.js amountMinor for positive amounts
  const dmy = (d) => d ? d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4) : '';
  const lt = (ml) => volNum(ml, 2);
  const th = (x, num) => h('th', { class: num ? 'num' : '' }, x);
  const td = (x, cls) => h('td', { class: cls || '' }, x == null ? '' : x);
  const who = (d) => d && d.machine_no ? ` (${T('rdMachineNo')} ${d.machine_no} / ${T('rdCounter')} ${d.counter_no})` : d && d.customer ? ` (${d.customer})` : '';
  const withDetail = async (fn) => { try { return await fn(); } catch (e) { const d = e.details || {}; const extra = who(d) + (d.date ? ' — ' + dmy(d.date) : '') + (d.last_date ? ' — ' + dmy(d.last_date) : ''); if (extra) e.message += extra; throw e; } };
  /** Enter moves to the next field of the table (and from the last one to a new line), as in the old screens */
  const enterMoves = (body, addRow) => body.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) return;
    e.preventDefault(); e.stopPropagation();   // the app's own Enter handling (forms) would move the focus a second time
    const all = [...body.querySelectorAll('input:not([readonly]),select')].filter((x) => !x.disabled && x.offsetParent !== null);
    const i = all.indexOf(e.target);
    if (i >= 0 && i < all.length - 1) all[i + 1].focus(); else { addRow(); const n = [...body.querySelectorAll('tr:last-child input')][0]; if (n) n.focus(); }
  });
  const brand = async () => { if (!S.brand && F.loadBrand) await F.loadBrand(); };
  const footer = () => h('div', { class: 'pf' }, h('span', null, (S.brand && S.brand.footer) || ''), h('span', null, T('printedOn'), ': ', F.fdt(new Date().toISOString().slice(0, 19).replace('T', ' ')), S.user ? ' · ' + S.user.name : ''));
  const signs = (...k) => h('div', { class: 'signs' }, k.map((x) => h('div', null, T(x))));
  const printA4 = (file, title, sub, ...body) => F.printDoc(file, h('div', { class: 'a4 wide-doc' }, F.letterhead ? F.letterhead(title, sub) : h('h2', null, title), ...body, footer()));

  /* ============================== قراءات المكائن ============================== */
  F.VIEWS.mread = async (main) => {
    const list = []; if (cd('sale.create')) list.push(['entry', T('rdEntry')]); list.push(['list', T('rdList')]); if (cd('config.edit')) list.push(['mach', T('rdMachines')]);
    main.append(tabs('rdTab', list)); const box = h('div', { class: 'stack' }); main.append(box);
    if (S.rdTab === 'list') return readingsList(box);
    if (S.rdTab === 'mach') return machines(box);
    return readingsEntry(box);
  };

  async function readingsEntry(box) {
    const pumps = await api('GET', sp('/readings/pumps'));
    if (!pumps.length) return box.append(sec(null, h('p', { class: 'muted' }, T('addFirst'))));
    const byMachine = new Map(); for (const p of pumps) { if (!byMachine.has(p.machine_no)) byMachine.set(p.machine_no, []); byMachine.get(p.machine_no).push(p); }
    const dl = 'dlMach' + Math.random().toString(36).slice(2);
    const date = h('input', { id: 'rdDate', type: 'date', value: todayIso(), max: todayIso() }), ref = h('input', { id: 'rdRef' }), note = h('input', { id: 'rdNote' });
    const body = h('tbody'), totalV = h('b', { class: 'num' }, money(0)), byFuel = h('span', { class: 'hint' });
    const sbCount = h('b', null), sbMsg = h('span', { class: 'sb-msg', role: 'status' }), sub = h('button', { class: 'btn', type: 'submit' }, T('save'));
    let cid = crypto.randomUUID();
    /* the save bar: how many pumps have a reading, the total, the first mistake — and, while the button is off, why */
    const recalc = () => {
      let v = 0, n = 0, bad = null; const fuels = new Map();
      for (const tr of body.children) { if (tr.q > 0) { n++; v += tr.v; const k = tr.pump.fuel_name; fuels.set(k, (fuels.get(k) || 0) + tr.q); } const fe = tr.querySelector('.fe'); if (!bad && fe && fe.textContent) bad = (tr.pump ? machineName(tr.pump) + ': ' : '') + fe.textContent; }
      totalV.textContent = money(v); byFuel.textContent = [...fuels].map(([k, q]) => `${k}: ${lt(q)} ${uLbl()}`).join(' · ');
      sbCount.textContent = T('u.entered', { a: n, b: body.children.length });
      sbMsg.textContent = bad || (n ? '' : T('rdTypeCurrent')); sbMsg.classList.toggle('bad', !!bad); sub.disabled = !n || !!bad;
    };
    const addRow = (p0) => {
      const mIn = h('input', { class: 'm', inputmode: 'numeric', list: dl, autocomplete: 'off', 'aria-label': T('rdMachineNo') });
      const cnt = h('select', { class: 'cn', 'aria-label': T('rdCounter') }), cur = h('input', { class: 'cu', inputmode: 'decimal', autocomplete: 'off', 'aria-label': T('rdCurrent') });
      const name = td(''), prev = td('', 'num'), diff = td('', 'num'), price = td('', 'num'), val = td('', 'num'), err = h('div', { class: 'fe', role: 'alert' });
      const tr = h('tr', null, td(mIn), name, td(cnt), prev, h('td', null, cur, err), diff, price, val,
        td(h('button', { class: 'btn danger sm', type: 'button', 'aria-label': T('delete'), onclick: () => { if (body.children.length > 1) { tr.remove(); recalc(); } else { mIn.value = ''; pickMachine(); } } }, '✕')));
      tr.pump = null; tr.q = 0; tr.v = 0;
      [T('rdMachineNo'), T('rdMachineName'), T('rdCounter'), T('rdPrev'), T('rdCurrent'), T('rdDiff'), T('rdUnitPrice'), T('rdValue'), ''].forEach((l, i) => { tr.cells[i].dataset.l = l; });   // the phone shows each pump as a card (layout.css)
      const used = () => new Set([...body.children].filter((x) => x !== tr && x.pump).map((x) => x.pump.id));
      const calc = () => {
        err.textContent = ''; cur.removeAttribute('aria-invalid'); tr.q = 0; tr.v = 0; diff.textContent = ''; val.textContent = '';
        if (!tr.pump || !cur.value.trim()) return recalc();
        const c = volMl(cur.value); if (c == null) { err.textContent = T('err.BAD_NUMBER'); cur.setAttribute('aria-invalid', 'true'); return recalc(); }
        const q = c - tr.pump.prev_ml;
        if (q <= 0) { err.textContent = T(q === 0 ? 'err.READING_UNCHANGED' : 'err.READING_BELOW_PREVIOUS'); cur.setAttribute('aria-invalid', 'true'); return recalc(); }
        tr.q = q; tr.v = amountOf(q, tr.pump.price_e4); diff.textContent = lt(q); val.textContent = money(tr.v); recalc();
      };
      const pickCounter = () => {
        tr.pump = pumps.find((p) => p.id === +cnt.value) || null;
        prev.textContent = tr.pump ? volNum(tr.pump.prev_ml, 3) : ''; price.textContent = tr.pump ? priceShow(tr.pump.price_e4) : '';
        if (tr.pump && used().has(tr.pump.id)) { err.textContent = T('err.DUPLICATE_COUNTER'); tr.pump = null; }
        calc();
      };
      const pickMachine = () => {
        const v = mIn.value.trim(), no = parseInt(v, 10), ps = byMachine.get(no) || [];
        name.textContent = ps.length ? machineName(ps[0]) + (machineName(ps[0]).includes(ps[0].fuel_name) ? '' : ' — ' + ps[0].fuel_name) : v ? T('rdNoMachine') : '';
        const taken = used(), free = ps.find((p) => !taken.has(p.id));
        cnt.replaceChildren(...ps.map((p) => h('option', { value: p.id }, String(p.counter_no))));
        if (free) cnt.value = String(free.id);
        pickCounter();
      };
      mIn.addEventListener('change', pickMachine); mIn.addEventListener('input', () => { if (byMachine.has(parseInt(mIn.value, 10))) pickMachine(); });
      cnt.onchange = pickCounter; cur.oninput = calc;
      body.append(tr);
      if (p0) { mIn.value = String(p0.machine_no); pickMachine(); cnt.value = String(p0.id); pickCounter(); }
      return tr;
    };
    /* 0.64: one row per pump, the previous reading already there; only the current reading is typed */
    const fill = () => { const mine = pumps.filter((p) => p.machine_no); if (mine.length) mine.forEach((p) => addRow(p)); else addRow(); recalc(); };
    enterMoves(body, () => addRow());
    fill();
    const clear = () => { body.replaceChildren(); fill(); ref.value = ''; note.value = ''; cid = crypto.randomUUID(); recalc(); body.querySelector('.cu')?.focus(); };
    const save = guard(async () => {
      const rows = [...body.children].filter((tr) => tr.querySelector('.cu').value.trim());
      for (const tr of rows) { if (!tr.pump) throw new Error(T('rdPickMachine')); if (!(tr.q > 0)) throw new Error(tr.querySelector('.fe').textContent || T('rdTypeCurrent')); }
      if (!rows.length) throw new Error(T('rdTypeCurrent'));
      const r = await withDetail(() => api('POST', sp('/readings'), { client_id: cid, date: date.value, ref: ref.value || undefined, note: note.value || undefined,
        lines: rows.map((tr) => ({ pump_id: tr.pump.id, curr_ml: tr.pump.prev_ml + tr.q, expected_prev_ml: tr.pump.prev_ml })) }));
      toast(T('rdSaved', { n: r.no })); S.rdTab = 'entry'; await F.render(); readingsModal(r);
    });
    box.append(h('form', { class: 'card entry', autocomplete: 'off', onsubmit: (e) => { e.preventDefault(); save(e); } },
      h('div', { class: 'tb fields' }, field(T('rdAutoNo'), h('input', { readonly: true, value: T('rdNew'), tabindex: '-1', size: 6 })), field(T('date'), date), field(T('refNo'), ref), field(T('memo'), note), h('p', { class: 'hint tbhint' }, T('rdHelp'))),
      h('div', { class: 'tw lines' }, h('table', null, h('thead', null, h('tr', null, th(T('rdMachineNo')), th(T('rdMachineName')), th(T('rdCounter')), th(T('rdPrev'), 1), th(T('rdCurrent')), th(T('rdDiff'), 1), th(T('rdUnitPrice'), 1), th(T('rdValue'), 1), th(''))), body)),
      h('datalist', { id: dl }, [...byMachine].map(([no, ps]) => h('option', { value: String(no) }, `${no} — ${machineName(ps[0])} (${ps[0].fuel_name})`))),
      h('div', { class: 'savebar' }, h('div', { class: 'sb-sum' }, sbCount, ' · ', T('rdTotalValue'), ': ', totalV, ' ', byFuel), sbMsg,
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { addRow().querySelector('.m').focus(); } }, T('addLine')), h('button', { class: 'btn ghost', type: 'button', onclick: clear }, T('rdNewDoc')), sub)));
    recalc(); (body.querySelector('.cu') || body.querySelector('.m')).focus();
  }


  const rdStatus = (s) => h('span', { class: 'pill ' + (s === 'cancelled' ? 'bad-pill' : s === 'posted' ? 'cash' : 'credit') }, T('rdSt.' + s));
  async function readingsList(box) {
    const from = h('input', { type: 'date', value: S.rdFrom || todayIso().slice(0, 8) + '01', max: todayIso() }), to = h('input', { type: 'date', value: S.rdTo || todayIso(), max: todayIso() });
    const st = sel('rdSt', [['', T('all')], ['pending', T('rdSt.pending')], ['posted', T('rdSt.posted')], ['cancelled', T('rdSt.cancelled')]], S.rdSt || ''), out = h('div');
    const run = guard(async () => {
      S.rdFrom = from.value; S.rdTo = to.value; S.rdSt = st.value;
      const rows = await api('GET', sp(`/readings?from=${from.value}&to=${to.value}${st.value ? '&status=' + st.value : ''}`));
      out.replaceChildren(rows.length ? h('div', { class: 'tw' }, h('table', { class: 'stmt' },
        h('thead', null, h('tr', null, th(T('rdAutoNo')), th(T('date')), th(T('rdCounters'), 1), th(T('qty') + ` (${uLbl()})`, 1), th(T('rdValue'), 1), th(T('refNo')), th(T('memo')), th(T('rdEnteredBy')), th(T('status')), th(''))),
        h('tbody', null, rows.map((r) => h('tr', { class: r.status === 'cancelled' ? 'voided' : '' }, td(String(r.no), 'ref'), td(fdate(r.business_date), 'nowrap'), td(String(r.n), 'num'), td(lt(r.qty_ml), 'num'), td(money(r.amount), 'num'),
          td(r.ref || ''), td(r.note || ''), td(r.user_name || ''), td(rdStatus(r.status)),
          td(h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => readingsModal(await api('GET', sp('/readings/' + r.id))) }, T('open')))))))) : h('p', { class: 'muted' }, T('noData')));
      F.fitTables(out);
    });
    box.append(sec(T('rdList'), h('div', { class: 'row' }, field(T('from'), from), field(T('toDate'), to), field(T('status'), st), h('button', { class: 'btn', type: 'button', onclick: run }, T('rdShow'))), out));
    await run();
  }

  function readingsTable(r, forPrint) {
    return h('div', { class: forPrint ? 'tw-print' : 'tw' }, h('table', { class: 'stmt' },
      h('thead', null, h('tr', null, th(T('rdMachineNo')), th(T('rdMachineName')), th(T('rdCounter')), th(T('rdPrev'), 1), th(T('rdCurrent'), 1), th(T('rdDiff'), 1), th(T('rdUnitPrice'), 1), th(T('rdValue'), 1), forPrint ? null : th(T('dpNo')))),
      h('tbody', null, r.lines.map((l) => h('tr', null, td(String(l.machine_no), 'ref'), td(machineName({ name: l.pump_name }) + ' — ' + l.fuel_name), td(String(l.counter_no), 'ref'),
        td(volNum(l.prev_ml, 3), 'num'), td(volNum(l.curr_ml, 3), 'num'), td(lt(l.quantity_ml), 'num'), td(priceShow(l.price_e4), 'num'), td(money(l.amount), 'num'), forPrint ? null : td(l.posting_no ? String(l.posting_no) : T('rdSt.pending'))))),
      h('tfoot', null, h('tr', null, h('td', { colspan: 5 }, T('total')), td(lt(r.qty_ml), 'num'), td(''), td(money(r.amount), 'num'), forPrint ? null : td('')))));
  }
  function readingsModal(r) {
    const print = async () => { await brand(); printA4(`${T('rdPrintTitle')} ${r.no}`, T('rdPrintTitle'), `${T('rdAutoNo')} ${r.no} · ${dmy(r.business_date)}`,
      h('div', { class: 'vline' }, h('span', null, T('refNo')), h('b', null, r.ref || '—'), h('span', null, T('memo')), h('b', null, r.note || '—'), h('span', null, T('rdEnteredBy')), h('b', null, r.user_name || '')),
      readingsTable(r, true), signs('rdSigEnter', 'accountantSig', 'managerSig')); };
    const cancel = () => askReason(guard(async (reason) => { await withDetail(() => api('POST', sp(`/readings/${r.id}/cancel`), { reason })); toast(T('saved')); F.render(); document.querySelector('.modal.wide')?.remove(); }));
    const m = modal(`${T('rdTitle')} ${r.no} — ${fdate(r.business_date)}`, h('div', null,
      h('p', null, rdStatus(r.status), ' ', r.ref ? T('refNo') + ': ' + r.ref + ' · ' : '', r.note || '', r.cancel_reason ? ' · ' + T('reason') + ': ' + r.cancel_reason : ''),
      readingsTable(r, false),
      h('div', { class: 'row' }, h('button', { class: 'btn gold-btn', type: 'button', onclick: print }, '⎙ ', T('printPdf')),
        r.status === 'pending' && cd('sale.void') ? h('button', { class: 'btn danger', type: 'button', onclick: cancel }, T('rdCancel')) : null)));
    m.classList.add('wide'); F.fitTables(m);
  }

  async function machines(box) {
    const pumps = await api('GET', sp('/readings/pumps'));
    const rows = pumps.map((p) => {
      const no = h('input', { inputmode: 'numeric', value: String(p.machine_no || ''), 'aria-label': T('rdMachineNo') }), c = h('input', { inputmode: 'numeric', value: String(p.counter_no || 1), 'aria-label': T('rdCounter') });
      const nm = h('input', { value: p.name, 'aria-label': T('name') });
      const save = guard(async () => { await api('PATCH', sp('/pumps/' + p.id), { machine_no: +no.value, counter_no: +c.value, name: nm.value }); toast(T('saved')); });
      return h('tr', null, td(no), td(c), td(nm), td(p.fuel_name), td(volNum(p.prev_ml, 3), 'num'), td(p.last_date ? fdate(p.last_date) : ''), td(h('button', { class: 'btn sm', type: 'button', onclick: save }, T('save'))));
    });
    box.append(sec(T('rdMachines'), h('p', { class: 'hint' }, T('rdMachHelp')), h('div', { class: 'tw lines' }, h('table', null,
      h('thead', null, h('tr', null, th(T('rdMachineNo')), th(T('rdCounter')), th(T('name')), th(T('fuel')), th(T('rdPrev'), 1), th(T('rdLastDate')), th(''))), h('tbody', null, rows)))));
  }

  /* ============================== ترحيل مبيعات المحطة ============================== */
  F.VIEWS.mpost = async (main) => {
    const list = []; if (cd('sale.create')) list.push(['post', T('dpTitle')]); list.push(['arch', T('dpArchive')]);
    main.append(tabs('dpTab', list)); const box = h('div', { class: 'stack' }); main.append(box);
    if (S.dpTab === 'arch') return archive(box);
    return posting(box);
  };

  async function posting(box) {
    const [fuels, custs] = await Promise.all([api('GET', sp('/fuels')), api('GET', sp('/customers'))]);
    const date = h('input', { id: 'dpDate', type: 'date', value: S.dpDate || todayIso(), max: todayIso() });
    const fuel = sel('dpFuel', fuels.map((f) => [f.id, f.name]), S.dpFuel || (fuels[0] || {}).id), price = h('select', { id: 'dpPrice' });
    const ref = h('input', { id: 'dpRef' }), note = h('input', { id: 'dpNote' }), waiting = h('div', { class: 'row' });
    const f = { price: h('input', { readonly: true, tabindex: '-1' }), qty: h('input', { readonly: true, tabindex: '-1' }), amt: h('input', { readonly: true, tabindex: '-1' }), cq: h('input', { readonly: true, tabindex: '-1' }), ca: h('input', { readonly: true, tabindex: '-1' }) };
    const body = h('tbody'), credQ = h('b', null, '0'), credA = h('b', null, money(0)), over = h('div', { class: 'note', role: 'alert', hidden: true }, T('err.CREDIT_EXCEEDS_TOTAL'));
    const readBox = h('div'); let pend = null, group = null, cid = crypto.randomUUID();
    const recalc = () => {
      let q = 0, a = 0; for (const tr of body.children) if (tr.q > 0) { q += tr.q; a += tr.a; }
      credQ.textContent = lt(q); credA.textContent = money(a);
      const tq = group ? group.quantity_ml : 0, ta = group ? group.amount : 0;
      f.cq.value = group ? lt(tq - q) : ''; f.ca.value = group ? money(ta - a) : '';
      over.hidden = !(group && q > tq);
    };
    const addRow = () => {
      const acc = F.partyPick(custs, { type: 'customer', cls: 'ac', ariaLabel: T('dpAccountNo'), onPick: (c) => { tr.cust = c; name.textContent = c ? c.name : ''; } });
      const qty = h('input', { class: 'q', inputmode: 'decimal', autocomplete: 'off', 'aria-label': T('qty') }), bill = h('input', { class: 'b', 'aria-label': T('dpPaperNo') }), nt = h('input', { class: 'n', 'aria-label': T('desc') });
      const name = td(''), amt = td('', 'num'), err = h('div', { class: 'fe', role: 'alert' });
      const tr = h('tr', null, td(acc), name, h('td', null, qty, err), amt, td(bill), td(nt),
        td(h('button', { class: 'btn danger sm', type: 'button', 'aria-label': T('delete'), onclick: () => { if (body.children.length > 1) tr.remove(); else { acc.value = ''; qty.value = ''; bill.value = ''; nt.value = ''; calc(); } recalc(); } }, '✕')));
      tr.cust = null; tr.q = 0; tr.a = 0;
      const calc = () => {
        err.textContent = ''; tr.q = 0; tr.a = 0; amt.textContent = '';
        if (qty.value.trim()) { const v = volMl(qty.value); if (v == null || v <= 0) err.textContent = T('err.BAD_NUMBER'); else { tr.q = v; tr.a = group ? amountOf(v, group.price_e4) : 0; amt.textContent = group ? money(tr.a) : ''; } }
        recalc();
      };
      qty.oninput = calc;
      body.append(tr); return tr;
    };
    enterMoves(body, addRow);
    const show = () => {
      const g = group;
      f.price.value = g ? priceShow(g.price_e4) : ''; f.qty.value = g ? lt(g.quantity_ml) : ''; f.amt.value = g ? money(g.amount) : '';
      for (const tr of body.children) tr.querySelector('.q').dispatchEvent(new Event('input'));
      readBox.replaceChildren(g ? h('div', { class: 'tw' }, h('table', { class: 'stmt' },
        h('thead', null, h('tr', null, th(T('rdMachineNo')), th(T('rdMachineName')), th(T('rdCounter')), th(T('rdPrev'), 1), th(T('rdCurrent'), 1), th(T('rdDiff'), 1))),
        h('tbody', null, g.lines.map((l) => h('tr', null, td(String(l.machine_no), 'ref'), td(machineName({ name: l.pump_name })), td(String(l.counter_no), 'ref'), td(volNum(l.prev_ml, 3), 'num'), td(volNum(l.curr_ml, 3), 'num'), td(lt(l.quantity_ml), 'num')))))) : '');
      if (!g) readBox.replaceChildren(h('p', { class: 'muted' }, T('err.NO_PENDING_READINGS')));
      F.fitTables(readBox); recalc();
    };
    const pickGroup = () => { const gs = (pend ? pend.groups : []).filter((g) => g.fuel_id === +fuel.value); group = gs.find((g) => String(g.price_e4) === price.value) || gs[0] || null; show(); };
    /* keepFuel: the person chose this fuel; otherwise (opening, another date) the first fuel that has readings waiting is taken */
    const fetchIt = guard(async (keepFuel) => {
      pend = await api('GET', sp('/postings/pending?date=' + date.value));
      if (keepFuel !== true && pend.groups.length && !pend.groups.some((g) => g.fuel_id === +fuel.value)) fuel.value = String(pend.groups[0].fuel_id);
      S.dpDate = date.value; S.dpFuel = +fuel.value;
      const gs = pend.groups.filter((g) => g.fuel_id === +fuel.value);
      price.replaceChildren(...gs.map((g) => h('option', { value: String(g.price_e4) }, priceShow(g.price_e4)))); price.disabled = gs.length < 2;
      waiting.replaceChildren(pend.dates.length ? h('span', { class: 'hint' }, T('dpWaiting'), ': ') : '', ...pend.dates.map((d) => h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { date.value = d.date; fetchIt(false); } }, `${dmy(d.date)} (${d.n})`)));
      pickGroup();
    });
    price.onchange = pickGroup; fuel.onchange = () => fetchIt(true); date.onchange = () => fetchIt(false);
    const clear = () => { body.replaceChildren(); addRow(); ref.value = ''; note.value = ''; cid = crypto.randomUUID(); recalc(); };
    const save = guard(async () => {
      if (!group) throw new Error(T('err.NO_PENDING_READINGS'));
      const rows = [...body.children].filter((tr) => tr.querySelector('.ac input').value.trim() || tr.querySelector('.q').value.trim());
      for (const tr of rows) { if (!tr.cust) throw new Error(T('dpPickCustomer')); if (!(tr.q > 0)) throw new Error(T('dpTypeQty')); }
      const cq = rows.reduce((s, tr) => s + tr.q, 0); if (cq > group.quantity_ml) throw new Error(T('err.CREDIT_EXCEEDS_TOTAL'));
      const paper = rows.map((tr) => tr.querySelector('.b').value.trim()).filter(Boolean), dupPaper = paper.find((x, i) => paper.indexOf(x) !== i);
      if (dupPaper && !window.confirm(T('dpDupPaper', { n: dupPaper }))) return;
      if (!window.confirm(T('dpConfirm', { f: fuels.find((x) => x.id === +fuel.value).name, d: dmy(date.value), t: lt(group.quantity_ml), c: lt(cq), k: lt(group.quantity_ml - cq) }))) return;
      const req = { client_id: cid, date: date.value, fuel_id: +fuel.value, price_e4: group.price_e4, ref: ref.value || undefined, note: note.value || undefined,
        lines: rows.map((tr) => ({ customer_id: tr.cust.id, quantity_ml: tr.q, paper_no: tr.querySelector('.b').value.trim() || undefined, note: tr.querySelector('.n').value.trim() || undefined })),
        ...(dupPaper ? { allow_repeat_in_posting: true } : {}) };   // a repeat inside these lines was accepted above; a repeat of an earlier sale is asked by paperCheck
      const r = await withDetail(() => F.paperCheck((anyway) => api('POST', sp('/postings'), anyway ? { ...req, allow_duplicate_paper: true } : req)));
      if (!r) return;
      toast(T('dpSaved', { n: r.no })); await F.render(); postingModal(r);
    });
    addRow();
    box.append(h('form', { class: 'card', autocomplete: 'off', onsubmit: (e) => { e.preventDefault(); save(e); } }, h('h2', null, T('dpTitle')), h('p', { class: 'hint' }, T('dpHelp')),
      h('div', { class: 'grid' }, field(T('date'), date), field(T('fuel'), fuel), field(T('rdUnitPrice'), price), h('div', { class: 'row end' }, h('button', { class: 'btn', type: 'button', onclick: () => fetchIt(true) }, T('dpFetch')))), waiting,
      h('div', { class: 'grid' }, field(T('dpTotalQty') + ` (${uLbl()})`, f.qty), field(T('dpTotalAmt'), f.amt), field(T('dpCashQty') + ` (${uLbl()})`, f.cq), field(T('dpCashAmt'), f.ca), field(T('refNo'), ref), field(T('memo'), note)),
      readBox,
      h('h3', null, T('dpCredit')),
      h('div', { class: 'tw lines' }, h('table', null, h('thead', null, h('tr', null, th(T('dpAccountNo')), th(T('dpCustName')), th(T('qty') + ` (${uLbl()})`), th(T('amount'), 1), th(T('dpPaperNo')), th(T('desc')), th(''))), body)),
      h('div', { class: 'row between' }, h('div', null, T('dpCreditQty'), ': ', credQ, ' · ', T('dpCreditAmt'), ': ', credA), h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { addRow().querySelector('.ac').focus(); } }, T('addLine'))),
      over,
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('save')), h('button', { class: 'btn ghost', type: 'button', onclick: clear }, T('rdNewDoc')))));
    await fetchIt(false);
  }

  function creditTable(r, forPrint) {
    const credit = r.sales.filter((s) => s.pay_type === 'credit');
    /* one printed line per credit line typed: a line split over two counters is shown once */
    const lines = []; for (const s of credit) { const last = lines[lines.length - 1]; if (last && last.customer_id === s.customer_id && last.paper_no === s.paper_no && last.note === s.note && last.next === s.id) { last.quantity_ml += s.quantity_ml; last.gross += s.gross; last.next = s.id + 1; } else lines.push({ ...s, next: s.id + 1 }); }
    return h('div', { class: forPrint ? 'tw-print' : 'tw' }, h('table', { class: 'stmt' },
      h('thead', null, h('tr', null, th('#'), th(T('dpAccountNo')), th(T('dpCustName')), th(T('qty') + ` (${uLbl()})`, 1), th(T('amount'), 1), th(T('dpPaperNo')), th(T('desc')))),
      h('tbody', null, lines.map((s, i) => h('tr', { class: s.voided_at ? 'voided' : '' }, td(String(i + 1), 'idx'), td(s.customer_ref || String(s.customer_id), 'ref'), td(s.customer_name || ''), td(lt(s.quantity_ml), 'num'), td(money(s.gross), 'num'), td(s.paper_no || '', 'ref'), td(s.note || '', 'desc')))),
      h('tfoot', null, h('tr', null, h('td', { colspan: 3 }, T('total')), td(lt(r.credit_ml), 'num'), td(money(r.credit_amount), 'num'), td(''), td('')))));
  }
  const postingHead = (r) => h('div', { class: 'grid' }, ...[[T('dpNo'), String(r.no)], [T('date'), dmy(r.business_date)], [T('fuel'), r.fuel_name], [T('rdUnitPrice'), priceShow(r.price_e4)],
    [T('dpTotalQty'), lt(r.quantity_ml)], [T('dpTotalAmt'), money(r.amount)], [T('dpCashQty'), lt(r.cash_ml)], [T('dpCashAmt'), money(r.cash_amount)], [T('dpCreditQty'), lt(r.credit_ml)], [T('dpCreditAmt'), money(r.credit_amount)],
    [T('refNo'), r.ref || '—'], [T('memo'), r.note || '—']].map(([k, v]) => h('div', { class: 'vline' }, h('span', null, k), h('b', null, v))));
  /** the printed head: key/value pairs in ruled cells, three pairs a line (the grid of boxes crowds on paper) */
  const postingHeadPrint = (r) => { const kv = [[T('dpNo'), String(r.no)], [T('date'), dmy(r.business_date)], [T('fuel'), r.fuel_name], [T('rdUnitPrice'), priceShow(r.price_e4)],
    [T('dpTotalQty'), lt(r.quantity_ml)], [T('dpTotalAmt'), money(r.amount)], [T('dpCashQty'), lt(r.cash_ml)], [T('dpCashAmt'), money(r.cash_amount)], [T('dpCreditQty'), lt(r.credit_ml)],
    [T('dpCreditAmt'), money(r.credit_amount)], [T('refNo'), r.ref || '—'], [T('memo'), r.note || '—']];
    const rows = []; for (let i = 0; i < kv.length; i += 3) rows.push(h('tr', null, kv.slice(i, i + 3).map(([k, v]) => [h('th', null, k), td(v, /\d/.test(v) ? 'num' : '')])));
    return h('div', { class: 'tw-print' }, h('table', { class: 'stmt kv' }, h('tbody', null, rows))); };
  function postingModal(r) {
    const print = async (creditOnly) => { await brand(); printA4(`${T(creditOnly ? 'dpPrintCredit' : 'dpPrintTitle')} ${r.no}`, T(creditOnly ? 'dpPrintCredit' : 'dpPrintTitle'), `${T('dpNo')} ${r.no} · ${dmy(r.business_date)} · ${r.fuel_name}`,
      creditOnly ? null : postingHeadPrint(r), creditTable(r, true), h('div', { class: 'vline words' }, h('span', null, T('amountWords')), h('b', null, F.tafqeet ? F.tafqeet(creditOnly ? r.credit_amount : r.amount) : money(r.amount))),
      signs('rdSigEnter', 'accountantSig', 'managerSig')); };
    const undo = () => askReason(guard(async (reason) => { await withDetail(() => api('POST', sp(`/postings/${r.id}/void`), { reason })); toast(T('saved')); document.querySelector('.modal.wide')?.remove(); F.render(); }));
    const m = modal(`${T('dpTitle')} ${r.no} — ${fdate(r.business_date)}`, h('div', null,
      r.voided_at ? h('p', { class: 'note' }, T('dpSt.voided'), ': ', r.void_reason || '', r.void_by_name ? ' · ' + r.void_by_name : '') : null,
      postingHead(r), h('h3', null, T('dpCredit')), creditTable(r, false),
      r.readings && r.readings.length ? h('details', null, h('summary', null, T('dpReadings')), h('div', { class: 'tw' }, h('table', { class: 'stmt' },
        h('thead', null, h('tr', null, th(T('rdAutoNo')), th(T('rdMachineNo')), th(T('rdCounter')), th(T('rdPrev'), 1), th(T('rdCurrent'), 1), th(T('rdDiff'), 1))),
        h('tbody', null, r.readings.map((l) => h('tr', null, td(String(l.reading_no), 'ref'), td(String(l.machine_no), 'ref'), td(String(l.counter_no), 'ref'), td(volNum(l.prev_ml, 3), 'num'), td(volNum(l.curr_ml, 3), 'num'), td(lt(l.quantity_ml), 'num'))))))) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn gold-btn', type: 'button', onclick: () => print(false) }, '⎙ ', T('printPdf')), h('button', { class: 'btn ghost', type: 'button', onclick: () => print(true) }, T('dpPrintCredit')),
        !r.voided_at && cd('sale.void') ? h('button', { class: 'btn danger', type: 'button', onclick: undo }, T('dpVoid')) : null)));
    m.classList.add('wide'); F.fitTables(m);
  }

  async function archive(box) {
    const fuels = await api('GET', sp('/fuels'));
    const from = h('input', { type: 'date', value: S.daFrom || todayIso().slice(0, 8) + '01', max: todayIso() }), to = h('input', { type: 'date', value: S.daTo || todayIso(), max: todayIso() });
    const fu = sel('daFuel', [['', T('all')], ...fuels.map((x) => [x.id, x.name])], S.daFuel || ''), st = sel('daSt', [['', T('all')], ['posted', T('dpSt.posted')], ['voided', T('dpSt.voided')]], S.daSt || ''), out = h('div');
    let last = null;
    const tbl = (forPrint) => h('div', { class: forPrint ? 'tw-print' : 'tw' }, h('table', { class: 'stmt' },
      h('thead', null, h('tr', null, ...[T('dpNo'), T('date'), T('fuel'), T('rdUnitPrice'), T('qty'), T('amount'), T('dpCashQtyS'), T('dpCashAmtS'), T('dpCreditQtyS'), T('dpCreditAmtS'), T('refNo'), T('status')].map((x, i) => th(x, i >= 3 && i <= 9)), forPrint ? null : th(''))),
      h('tbody', null, last.rows.map((r) => h('tr', { class: r.voided_at ? 'voided' : '' }, td(String(r.no), 'ref'), td(forPrint ? dmy(r.business_date) : fdate(r.business_date), 'nowrap'), td(r.fuel_name), td(priceShow(r.price_e4), 'num'),
        td(lt(r.quantity_ml), 'num'), td(money(r.amount), 'num'), td(lt(r.cash_ml), 'num'), td(money(r.cash_amount), 'num'), td(lt(r.credit_ml), 'num'), td(money(r.credit_amount), 'num'), td(r.ref || ''),
        td(T(r.voided_at ? 'dpSt.voided' : 'dpSt.posted')), forPrint ? null : td(h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => postingModal(await api('GET', sp('/postings/' + r.id))) }, T('open')))))),
      h('tfoot', null, h('tr', null, h('td', { colspan: 4 }, T('total'), ' (', String(last.totals.n), ')'), td(lt(last.totals.quantity_ml), 'num'), td(money(last.totals.amount), 'num'), td(lt(last.totals.cash_ml), 'num'), td(money(last.totals.cash_amount), 'num'),
        td(lt(last.totals.credit_ml), 'num'), td(money(last.totals.credit_amount), 'num'), td(''), td(''), forPrint ? null : td('')))));
    const run = guard(async () => {
      S.daFrom = from.value; S.daTo = to.value; S.daFuel = fu.value; S.daSt = st.value;
      last = await api('GET', sp(`/postings?from=${from.value}&to=${to.value}${fu.value ? '&fuel_id=' + fu.value : ''}${st.value ? '&status=' + st.value : ''}`));
      out.replaceChildren(last.rows.length ? tbl(false) : h('p', { class: 'muted' }, T('noData'))); F.fitTables(out);
    });
    const print = async () => { if (!last || !last.rows.length) return; await brand(); printA4(`${T('dpArchive')} ${from.value}_${to.value}`, T('dpArchive'), F.period(from.value, to.value, dmy), tbl(true)); };
    box.append(sec(T('dpArchive'), h('div', { class: 'row' }, field(T('from'), from), field(T('toDate'), to), field(T('fuel'), fu), field(T('status'), st),
      h('button', { class: 'btn', type: 'button', onclick: run }, T('rdShow')), h('button', { class: 'btn gold-btn', type: 'button', onclick: print }, '⎙ ', T('printPdf'))), out));
    await run();
  }
})();
