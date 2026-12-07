'use strict';
/* FuelPro 0.64 — shared layout pieces (owner's brief): the side panel for adding / editing one record, the «⋯» row menu, a segmented
   filter, the toolbar's Excel button, and the list-screen frame (one scroller: the table fills what is left under the toolbar).
   Display only: nothing here talks to the server or touches an amount. */
(function () {
  const F = window.FP; if (!F) return;
  const { h, T } = F;
  const D = window.FP_I18N;   // added keys live in i18n-erp.js (u.*)

  /* ---------- side panel: 380 px from the left (the end side in RTL), fixed header and footer, the content scrolls ---------- */
  let cur = null;
  F.closePanel = (force) => {
    if (!cur) return true;
    if (!force && cur.dirty() && !confirm(T('unsavedQ'))) return false;
    const c = cur; cur = null; document.removeEventListener('keydown', c.key, true);
    c.host.classList.remove('on'); setTimeout(() => c.host.remove(), 180);
    if (c.opener && c.opener.isConnected) c.opener.focus({ preventScroll: true });
    return true;
  };
  /** F.panel(title, form, { save }) — `form` is a <form>; its own onsubmit saves. The footer's primary button submits it. */
  F.panel = (title, form, o = {}) => {
    F.closePanel(true);
    const opener = document.activeElement;
    if (!form.id) form.id = 'pf-' + Math.random().toString(36).slice(2, 8);
    let dirty = false; form.addEventListener('input', () => { dirty = true; }, true);
    const sub = h('button', { class: 'btn', type: 'submit', form: form.id }, o.save || T('save'));
    const x = () => F.closePanel(false);
    const host = h('div', { class: 'panel-host' }, h('div', { class: 'panel-scrim', onclick: x }),
      h('aside', { class: 'panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('header', null, h('h2', null, title), h('button', { class: 'iconbtn', type: 'button', 'aria-label': T('closeBtn'), onclick: x }, '×')),
        h('div', { class: 'panel-body' }, form),
        h('footer', null, sub, h('button', { class: 'btn ghost', type: 'button', onclick: x }, T('cancel')))));
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); x(); } };
    document.addEventListener('keydown', key, true);
    document.body.append(host); cur = { host, key, opener, dirty: () => dirty };
    requestAnimationFrame(() => { host.classList.add('on'); const f = form.querySelector('input:not([type=hidden]),select,textarea'); if (f) f.focus({ preventScroll: true }); });
    return { close: () => F.closePanel(true), form };
  };

  /* ---------- «⋯»: one visible action in a row, the rest here ---------- */
  F.rowMenu = (items, label) => {
    const list = items.filter(Boolean); if (!list.length) return null;
    const menu = h('div', { class: 'umenu rowmenu', role: 'menu', hidden: true }, list.map(([t, fn, cls]) => h('button', { type: 'button', role: 'menuitem', class: cls || null, onclick: () => { close(); fn(); } }, t)));
    const btn = h('button', { class: 'btn ghost sm more', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': label || T('more'), onclick: (e) => { e.stopPropagation(); if (menu.hidden) open(); else close(); } }, '⋯');
    function close() { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', close); }
    function open() { document.querySelectorAll('.rowmenu:not([hidden])').forEach((m) => { m.hidden = true; }); menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); setTimeout(() => document.addEventListener('click', close), 0); const r = btn.getBoundingClientRect(); menu.classList.toggle('up', innerHeight - r.bottom < 200); menu.querySelector('button').focus(); }
    menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); btn.focus(); } });
    return h('span', { class: 'rm' }, btn, menu);
  };

  /* ---------- segmented filter: [value, label, count] buttons, one pressed ---------- */
  F.seg = (opts, cur0, onPick, label) => {
    const box = h('div', { class: 'seg', role: 'group', 'aria-label': label || '' });
    const draw = (cur1) => box.replaceChildren(...opts.map(([v, l, n]) => h('button', { type: 'button', 'aria-pressed': String(v === cur1), onclick: () => { draw(v); onPick(v); } }, l, n != null ? h('i', null, ' ', F.nfmt(0).format(n)) : null)));
    draw(cur0); box.set = draw; return box;
  };

  /* ---------- a toolbar's Excel button (the same export the header used to hold) ---------- */
  F.xlsBtn = () => h('button', { class: 'btn ghost sm xlsbtn', type: 'button', title: T('xlsxHelp'), onclick: () => F.exportScreen && F.exportScreen() }, '⇩ Excel');

  /* the ageing buckets under a list: folded, one line, opened on request */
  F.agebox = (sec) => { const t = sec.querySelector('h2'), d = h('details', { class: 'agebox' }, h('summary', null, t ? t.textContent : ''), sec); if (t) t.remove(); return d; };

  /* ---------- list-screen frame: header stays, the toolbar stays, the table is the one scroller ---------- */
  F.listFrame = (main) => { main.classList.add('lst'); return main; };

  /* ---------- the same frame for the list screens already written: filters in one compact line, entry forms in a side panel,
     the one big table is the one scroller. It reads the finished screen and rearranges it; no data, no handler and no amount is touched. ---------- */
  const LISTS = new Set(['inv', 'supp', 'emp', 'col', 'pur', 'cnt', 'stock', 'prc', 'cur', 'exp', 'vch', 'box', 'acct', 'jbook', 'fin', 'rep', 'sreg', 'revrep', 'day', 'mtr', 'audit', 'users', 'bank', 'yc', 'close']);
  const ENTRY = new Set(['sales', 'shift', 'mpost']);
  const PANELS = new Set(['supp', 'emp', 'cnt', 'stock', 'prc', 'cur', 'exp', 'users']);
  const REPORTS = new Set(['fin', 'rep', 'sreg', 'revrep', 'acct', 'jbook', 'stm', 'day', 'mtr', 'audit', 'cnt', 'box']);
  F.autoLayout = (main, tab) => {
    main.dataset.screen = tab; if (REPORTS.has(tab)) main.classList.add('rep');
    const kids = [...main.children];
    kids.forEach((c, i) => { if (c.matches('section.card') && c.querySelector('input,select') && !c.querySelector('form') && kids.slice(i + 1).some((n) => n.querySelector('.tw'))) c.classList.add('filt'); });
    const title = T(tab);
    main.querySelectorAll(':scope > section.card > h2').forEach((x) => { if (x.textContent.trim() === title) x.classList.add('dup'); });
    if (PANELS.has(tab)) {
      const only = { emp: (f) => !!f.querySelector('#emName') };   // staff: only «add an employee» is a panel; the month run and the movements are the screens themselves
      const forms = [...main.querySelectorAll(':scope > form.card, :scope > div > form.card, :scope > div > div > form.card')].filter((f) => !f.closest('.tw') && (!only[tab] || only[tab](f)));
      if (forms.length) {
        const label = { exp: 'u.newExp' };
        const btns = forms.map((f, i) => { const hd = f.querySelector(':scope > h2'), t = (label[tab] && i === 0 ? T(label[tab]) : hd ? hd.textContent : T('add')).trim();
          const holder = f.parentElement; f.remove(); while (holder && holder !== main && !holder.children.length) { const up = holder.parentElement; holder.remove(); if (!up) break; }
          return h('button', { class: 'btn' + (i ? ' ghost' : ' push'), type: 'button', onclick: () => F.panel(t, f) }, (i ? '' : '+ ') + t); });
        const host = main.querySelector('.party-fr > .tb');
        const ordered = btns.length > 1 ? [...btns.slice(1), btns[0]] : btns;
        if (host) host.append(...ordered);
        else { const tb = h('div', { class: 'tb autotb' }, F.xlsBtn(), ...ordered); const first = main.firstElementChild; if (first && first.classList.contains('tabs')) first.after(tb); else main.prepend(tb); }
      }
    }
    if (tab === 'msgs' || tab === 'tg') {   // history and status first; the settings are folded under their own headings
      const secs = [...main.querySelectorAll(':scope > section.card')];
      const isLog = (x) => /تر|queue|log|historique|file|سجل|طابور/i.test((x.querySelector('h2') || {}).textContent || '') && !!x.querySelector('.tw,table,.empty');
      const logs = tab === 'msgs' ? secs.filter((x, i) => i >= secs.length - 2) : [];
      logs.forEach((x) => main.append(x));
      secs.filter((x, i) => !logs.includes(x) && !(tab === 'tg' && i === 0) && !(tab === 'msgs' && i > 0)).forEach((x) => { const hd = x.querySelector('h2,h3'); if (!hd) return;
        const d = h('details', { class: 'card fold' }, h('summary', null, hd.textContent.trim())); if (hd.parentElement === x) hd.remove(); else hd.classList.add('dup'); d.append(...x.childNodes); x.replaceWith(d); });
      if (tab === 'msgs') { const folds = [...main.querySelectorAll(':scope > details.fold')]; folds.forEach((x) => main.append(x)); }
      void isLog;
    }
    if (tab === 'shift') {   // the open shift: figures first, «cash movement» in a side panel, «close shift» as the bar at the bottom
      const sum = main.querySelector(':scope > section.card .grid > .stat'); if (sum) sum.closest('section.card').classList.add('shiftsum');
      const cf = main.querySelector('#shCount') && main.querySelector('#shCount').closest('form'), mf = main.querySelector('#cmAmt') && main.querySelector('#cmAmt').closest('form');
      if (mf) { const hd = mf.querySelector(':scope > h2'), t = hd ? hd.textContent.trim() : T('cashMove'); mf.remove();
        const tb = h('div', { class: 'tb autotb' }, F.xlsBtn(), h('button', { class: 'btn ghost push', type: 'button', onclick: () => F.panel(t, mf) }, t));
        const first = main.firstElementChild; if (first && first.classList.contains('tabs')) first.after(tb); else main.prepend(tb); }
      if (cf) { cf.remove(); cf.classList.add('shiftclose'); main.append(cf); }
      main.querySelectorAll(':scope > .grid2:empty').forEach((g) => g.remove());
    }
    if (ENTRY.has(tab) && tab !== 'shift') {   // entry pages: the save button lives in a bar that stays at the bottom of the screen
      main.querySelectorAll('form.card').forEach((f) => { const r = [...f.children].reverse().find((c) => c.classList.contains('row') && c.querySelector('button[type=submit],button:not([type])'));
        if (r && r === f.lastElementChild) { r.classList.add('savebar'); f.classList.add('entry'); } });
    }
    if (LISTS.has(tab) && !main.classList.contains('lst')) {
      const tws = [...main.querySelectorAll('.tw')].filter((t) => !t.closest('details,.modal,.panel,.card.filt'));
      if (tws.length === 1 && tws[0].querySelectorAll('tbody tr').length > 0) {
        const t = tws[0]; t.classList.add('fill'); for (let p = t.parentElement; p && p !== main; p = p.parentElement) p.classList.add('fillchain'); main.classList.add('lst');
      }
    }
  };
  void D;
})();
