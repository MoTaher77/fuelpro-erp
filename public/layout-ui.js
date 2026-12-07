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
  void D;
})();
