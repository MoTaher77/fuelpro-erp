'use strict';
/* Customer / supplier search box (G-03): type part of the name, the account number or the phone, in any spelling of
   hamza / taa marbuta / alef maqsura, and pick from a short list; the most recently picked come first.
   F.partyPick(list, opts) returns an element used like a <select>: el.value is the picked id ('' when none),
   el.party is the picked row, el.dataset.type is 'customer' | 'supplier'. */
(function () {
  const F = window.FP; if (!F) return;
  const { h, T } = F;
  const MAX_SHOWN = 8, MAX_RECENT = 20;

  /* one spelling for Arabic letters that people type in several ways, Arabic-Indic digits as 0-9, no diacritics */
  const normAr = (s) => String(s ?? '').toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')   // alef with hamza / madda / wasla -> bare alef
    .replace(/\u0629/g, '\u0647').replace(/\u0649/g, '\u064A')   // taa marbuta -> haa, alef maqsura -> yaa
    .replace(/\u0624/g, '\u0648').replace(/\u0626/g, '\u064A')   // waw / yaa with hamza -> bare letter
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6F0))
    .replace(/\s+/g, ' ').trim();

  const label = (p) => `${p.ref || p.id} — ${p.name}`;

  const recentKey = (type) => 'fp.recentParty.' + type;
  const recentIds = (type) => { try { return JSON.parse(localStorage.getItem(recentKey(type)) || '[]'); } catch { return []; } };
  const remember = (type, id) => {
    try { localStorage.setItem(recentKey(type), JSON.stringify([id, ...recentIds(type).filter((x) => x !== id)].slice(0, MAX_RECENT))); } catch { /* private window: no memory, still works */ }
  };

  /* every word typed must appear; exact account number first, then names that start with it, then recent, then by name */
  function matches(list, query, type) {
    const q = normAr(query), words = q ? q.split(' ') : [], recent = recentIds(type);
    const rank = (p) => {
      if (q && (normAr(p.ref) === q || String(p.id) === q)) return 0;
      if (q && normAr(p.name).startsWith(q)) return 1;
      return recent.includes(p.id) ? 2 : 3;
    };
    return list
      .filter((p) => { const hay = [normAr(p.name), normAr(p.ref), normAr(p.phone), String(p.id)].join(' '); return words.every((w) => hay.includes(w)); })
      .map((p) => ({ p, r: rank(p), i: recent.indexOf(p.id) }))
      .sort((a, b) => a.r - b.r || (a.i < 0 ? 1e9 : a.i) - (b.i < 0 ? 1e9 : b.i) || a.p.name.localeCompare(b.p.name, 'ar'))
      .map((x) => x.p);
  }

  function partyPick(list, { type = 'customer', id, cls, initial, onPick, placeholder, ariaLabel } = {}) {
    const lbId = 'pp' + Math.random().toString(36).slice(2);
    const inp = h('input', { id: id || lbId + '-in', type: 'text', autocomplete: 'off', placeholder: placeholder || T('typeToSearch'), role: 'combobox', 'aria-label': ariaLabel,
      'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': lbId });
    /* the list lives in the browser's top layer (popover), so no card, table frame or later section can cover or clip it */
    const box = h('ul', { id: lbId, class: 'pp-list', role: 'listbox', popover: 'manual', hidden: true });
    const layered = typeof box.showPopover === 'function';
    const el = h('span', { class: 'picker party-pick' + (cls ? ' ' + cls : ''), 'data-type': type }, inp, box);
    let picked = null, shown = [], active = -1;

    /* under the box, or above it when the screen has no room below; follows the box while the page scrolls */
    const place = () => {
      const r = inp.getBoundingClientRect(), room = innerHeight - r.bottom, up = room < 240 && r.top > room;
      box.style.left = Math.max(8, Math.min(r.left, innerWidth - Math.max(r.width, 260) - 8)) + 'px';
      box.style.width = Math.max(r.width, 260) + 'px';
      box.style.top = up ? '' : (r.bottom + 4) + 'px'; box.style.bottom = up ? (innerHeight - r.top + 4) + 'px' : '';
      box.style.maxHeight = Math.max(160, Math.min(360, (up ? r.top : room) - 16)) + 'px';
    };
    const follow = () => { if (!box.hidden) place(); };
    const close = () => {
      if (layered && !box.hidden) { box.hidePopover(); removeEventListener('scroll', follow, true); removeEventListener('resize', follow); }
      box.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); active = -1; };
    const highlight = (i) => {
      active = i;
      [...box.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === i)));
      if (i >= 0 && box.children[i]) { inp.setAttribute('aria-activedescendant', box.children[i].id); box.children[i].scrollIntoView({ block: 'nearest' }); }
    };
    const set = (p, fromUser) => {
      const changed = (picked && picked.id) !== (p && p.id);
      picked = p || null; el.party = picked;
      inp.value = picked ? label(picked) : (fromUser ? inp.value : '');
      inp.classList.toggle('invalid', !picked && !!inp.value.trim());
      if (picked && fromUser) remember(type, picked.id);
      if (changed) { onPick && onPick(picked); el.dispatchEvent(new Event('change', { bubbles: true })); }
    };
    const open = () => {
      shown = matches(list, picked && inp.value === label(picked) ? '' : inp.value, type).slice(0, MAX_SHOWN);
      box.replaceChildren(...(shown.length ? shown.map((p, k) => h('li', { id: lbId + '-' + k, role: 'option', 'aria-selected': 'false' },
        h('span', null, h('b', { class: 'ltr-num' }, String(p.ref || p.id)), ' ', p.name, p.phone ? h('small', { class: 'muted' }, ' · ', p.phone) : null)))
        : [h('li', { class: 'muted', role: 'option', 'aria-disabled': 'true' }, T('noMatch'))]));
      if (layered && box.hidden) { box.hidden = false; place(); box.showPopover(); addEventListener('scroll', follow, true); addEventListener('resize', follow); }
      box.hidden = false; inp.setAttribute('aria-expanded', 'true'); highlight(shown.length && inp.value.trim() ? 0 : -1);
    };
    /* leaving the box: a full label, an exact account number or a single match is a pick; empty clears; anything else is marked invalid */
    const resolve = () => {
      const v = inp.value.trim();
      if (!v) return set(null, true);
      if (picked && v === label(picked)) return;
      const m = matches(list, v, type), exact = m.find((p) => label(p) === v || normAr(p.ref) === normAr(v) || String(p.id) === v);
      set(exact || (m.length === 1 ? m[0] : null), true);
    };

    inp.addEventListener('input', () => { if (picked) { picked = null; el.party = null; onPick && onPick(null); el.dispatchEvent(new Event('change', { bubbles: true })); } open(); });
    inp.addEventListener('focus', () => { if (!inp.readOnly) open(); });
    inp.addEventListener('blur', () => { close(); resolve(); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (box.hidden) open(); const n = shown.length, down = e.key === 'ArrowDown';
        if (n) highlight(active < 0 ? (down ? 0 : n - 1) : (active + (down ? 1 : n - 1)) % n); return; }
      if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); e.stopPropagation(); close(); return; }
      /* Enter with the list open only picks (the next Enter moves on, as everywhere else) */
      if (e.key === 'Enter' && !e.isComposing && !box.hidden) { e.preventDefault(); e.stopPropagation(); if (active >= 0 && shown[active]) set(shown[active], true); else resolve(); close(); }
    });
    box.addEventListener('pointerdown', (e) => {   // pick before the input loses focus
      const li = e.target.closest('li[id]'); if (!li) return;
      e.preventDefault(); set(shown[[...box.children].indexOf(li)], true); close();
    });

    Object.defineProperty(el, 'value', {
      get: () => (picked ? String(picked.id) : ''),
      set: (v) => { set(list.find((p) => String(p.id) === String(v)) || null, false); }
    });
    el.focus = () => inp.focus();
    Object.defineProperty(el, 'id', { get: () => inp.id, set: (v) => { inp.id = v; } });   // field() ties its <label> to this id: the text box
    if (initial != null && initial !== '') el.value = initial; else el.party = null;
    return el;
  }

  F.normAr = normAr; F.partyPick = partyPick; F.partyMatches = matches;
})();
