'use strict';
/* FuelPro — Telegram, the second automatic channel beside WhatsApp (0.56.0, ADR-52):
   · the «تيليجرام» screen (setup hub): bot token + «حفظ واختبار الاتصال» (getMe), channel order, when to send, the owner's own link, test;
   · F.tgLinkBtn / F.tgSlot: «رابط تيليجرام» for a customer or supplier (t.me link + QR + copy, linked or not, unlink);
   · F.tgPdfBtn: «إرسال عبر تيليجرام» beside «إرسال عبر واتساب» in every PDF window (disabled with a hint when not linked);
   · F.tgPdfDirect: «تيليجرام PDF» beside «واتساب PDF» on the statement and the reports, sends without opening the window (0.56.1).
   Kept in its own file so app.js / books-ui.js need only a line each. Uses window.FP; the server checks every permission again. */
(function () {
  const F = window.FP; if (!F) return;
  const { h, T, S, D, api, sp, guard, toast, sec, modal } = F;

  /* its words are in public/i18n-erp.js (tg*, tgp.*, ch.*, au.tg.*) */

  const NS = 'http://www.w3.org/2000/svg';
  const tgIcon = () => {
    const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '18'); s.setAttribute('height', '18'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path'); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2'); p.setAttribute('stroke-linejoin', 'round');
    p.setAttribute('d', 'M21 4 3 11l6 2 2 6 3-4 5 4 2-15ZM9 13l8-6'); s.append(p); return s;
  };
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast(T('copied')); } catch { toast(text); } };

  /* the body of a link card: state, QR, link, copy / open / check again / unlink. Used by the dialog and the owner section. */
  function linkCard(type, id, name) {
    const box = h('div', { class: 'stack tg-link', style: 'gap:10px' });
    const draw = (r) => {
      document.dispatchEvent(new CustomEvent('fp-tg-link'));   // PDF buttons on the screen check again
      if (!r.url) return box.replaceChildren(h('p', { class: 'note warn' }, T('tgNoBot')));
      let qr; try { qr = window.QR ? QR.svg(r.url, 200) : null; } catch { qr = null; }
      const state = h('span', { class: 'pill ' + (r.linked ? 'cash' : '') }, r.linked ? T('tgLinked') + (r.tg_name ? ' — ' + r.tg_name : '') : T('tgNotLinked'));
      box.replaceChildren(
        h('div', { class: 'row between' }, h('b', null, name || r.name || ''), state),
        r.linked ? null : h('p', { class: 'hint', style: 'margin:0' }, T('tgLinkHint')),
        r.linked || !qr ? null : h('div', { class: 'qr' }, qr),
        r.linked ? null : h('div', { class: 'key', dir: 'ltr', style: 'overflow-wrap:anywhere' }, r.url),
        h('div', { class: 'row', style: 'margin-top:0' },
          r.linked ? null : h('button', { class: 'btn', type: 'button', onclick: () => copy(r.url) }, T('tgCopy')),
          r.linked ? null : h('a', { class: 'btn ghost', href: r.url, target: '_blank', rel: 'noopener' }, tgIcon(), ' ', T('tgOpen')),
          h('button', { class: 'btn ghost', type: 'button', onclick: load }, T('tgRecheck')),
          r.linked ? h('button', { class: 'btn ghost', type: 'button', onclick: guard(async () => { draw(await api('POST', sp('/tg/unlink'), { party_type: type, party_id: id })); toast(T('tgUnlinked')); }) }, T('tgUnlink')) : null));
    };
    const load = guard(async () => draw(await api('POST', sp('/tg/link'), { party_type: type, party_id: id })));
    load();
    return box;
  }
  /** «رابط تيليجرام» for a customer / supplier */
  F.tgLinkBtn = (type, id, name) => h('button', { class: 'btn ghost sm', type: 'button', onclick: () => modal(T('tgLinkTitle'), linkCard(type, id, name)) }, tgIcon(), ' ', T('tgLinkTitle'));
  /** the statement screen calls this after loading a customer / supplier (books-ui.js) */
  F.tgSlot = (slot, r, make) => {
    if (!r || !r.partyType) return slot.replaceChildren();
    slot.replaceChildren(...[make ? F.tgPdfDirect(r.partyType, r.partyId, make) : null,
      F.cd(r.partyType === 'customer' ? 'customer.edit' : 'supplier.manage') ? F.tgLinkBtn(r.partyType, r.partyId, r.name) : null].filter(Boolean));
  };

  /* enable a Telegram PDF button only when the bot is ready and the party (or the owner) is linked; otherwise say why on hover.
     Checked again whenever a link card changes (event fp-tg-link), so linking from the same screen enables it. */
  function gate(b, party_type, party_id) {
    const q = party_type === 'owner' ? '?party_type=owner' : `?party_type=${party_type}&party_id=${party_id}`;
    const check = () => api('GET', sp('/tg/status' + q)).then((s) => {
      b.disabled = !(s.ready && s.linked);
      b.title = !s.ready ? T('tgPdfOff') : !s.linked ? T(party_type === 'owner' ? 'tgPdfNoOwner' : 'tgPdfNoLink') : '';
    }, () => { b.disabled = true; b.title = T('tgPdfOff'); });
    const on = () => { if (!b.isConnected) return document.removeEventListener('fp-tg-link', on); check(); };
    document.addEventListener('fp-tg-link', on);
    check();
    return b;
  }
  /* the upload has its own limit: on a weak mobile network a fetch can wait for ever, and the button turned for minutes with no word (0.56.3) */
  async function sendBlob({ blob, fileName, caption, party_type, party_id }, onStage, t0) {
    const t1 = Date.now(); if (onStage) onStage(T('tgPdfSending', { kb: Math.max(1, Math.round(blob.size / 1024)) }));
    const data = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = () => no(fr.error); fr.readAsDataURL(blob); });
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 60000);
    let res;
    try {
      res = await fetch(sp('/tg/document'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify({ party_type, party_id: party_id || undefined, file_name: fileName, caption: caption || '', data }) });
    } catch (e) { throw new Error(T(e && e.name === 'AbortError' ? 'tgPdfSlow' : 'tgPdfNet'), { cause: e }); } finally { clearTimeout(timer); }
    const text = await res.text(); let j; try { j = text ? JSON.parse(text) : {}; } catch { j = {}; }
    if (!res.ok) { const e = (j && j.error) || {}; const err = new Error(D['err.' + e.code] ? T('err.' + e.code) : (e.message || res.statusText)); err.code = e.code; throw err; }
    const t2 = Date.now(), tg = +j.tg_ms || 0, sec = (ms) => (ms / 1000).toFixed(1);
    /* the time is shown after every send; when it was slow, where it went: preparing the file (make), the trip to the server, Telegram itself */
    const total = (t2 - (t0 || t1)) , slow = total >= 4000;
    toast(T('tgPdfSent') + ' · ' + T('tgPdfTook', { s: sec(total) }) + (slow ? ' — ' + T('tgPdfBreak', { a: sec(t1 - (t0 || t1)), b: sec(Math.max(0, t2 - t1 - tg)), c: sec(tg) }) : ''));
  }
  /* while one of these buttons works, its label says which step it is on, then it comes back */
  const staged = (b, run) => guard(async () => {
    const keep = [...b.childNodes]; const say = (t) => b.replaceChildren(t);
    try { await run(say); } finally { b.replaceChildren(...keep); }
  });
  /** «إرسال عبر تيليجرام» in a PDF window. party_type 'owner' = the reports (to the linked owner). */
  F.tgPdfBtn = ({ blob, fileName, caption, party_type, party_id }) => {
    if (!F.cd('report.read')) return null;
    const b = h('button', { class: 'btn ghost', type: 'button', disabled: true }, tgIcon(), ' ', T('tgSendPdf'));
    b.onclick = staged(b, (say) => sendBlob({ blob, fileName, caption, party_type, party_id }, say, Date.now()));
    return gate(b, party_type, party_id);
  };
  /** «تيليجرام PDF» beside «واتساب PDF» (0.56.1): make() builds the PDF → {blob, fileName, caption}; it goes straight to the party, or the owner */
  F.tgPdfDirect = (party_type, party_id, make) => {
    if (!F.cd('report.read')) return null;
    const icon = tgIcon(); icon.style.color = 'var(--accent)';
    const b = h('button', { class: 'btn wa-btn', type: 'button', disabled: true }, icon, ' ', T('tgPdf'));
    b.onclick = staged(b, async (say) => { const t0 = Date.now(); say(T('tgPdfMaking')); const p = await make(); if (p && p.blob) await sendBlob({ ...p, party_type, party_id }, say, t0); });
    return gate(b, party_type, party_id);
  };

  /* ================================ «الإعداد ← تيليجرام» ================================ */
  F.VIEWS.tg = async (main) => {
    const own = ['owner', 'admin'].includes(S.user && S.user.role);
    let t = await api('GET', '/api/tg/settings');
    const w = await api('GET', '/api/wa/settings');
    const tok = h('input', { id: 'tgTok', type: 'password', dir: 'ltr', autocomplete: 'off', disabled: !own || t.token_from_env, style: 'width:100%' });
    const out = h('p', { class: 'hint', style: 'margin:0' });
    const botLine = () => {
      tok.placeholder = t.token_set ? T('tgTokSet', { x: t.token_last4 }) : '123456789:AA…';
      if (t.bot) { out.className = 'hint good'; out.textContent = T('tgOk', { name: t.bot.name, user: t.bot.username, id: t.bot.id }); }
      else { out.className = 'hint'; out.textContent = T('tgNone'); }
    };
    botLine();
    const saveTest = guard(async () => {
      const b = {}; if (tok.value.trim()) b.token = tok.value.trim();
      t = await api('PUT', '/api/tg/settings', b); tok.value = ''; botLine();
      if (t.check && !t.check.ok) { out.className = 'hint bad'; out.textContent = T('tgBad') + ' ' + (t.check.error || ''); }
      ownerBox.replaceChildren(t.ready ? linkCard('owner', null, S.user && S.user.name) : h('p', { class: 'note warn' }, T('tgNoBot')));
    });
    const pref = F.sel('tgPrefer', t.prefers.map(k => [k, T('tgp.' + k)]), t.prefer);
    pref.disabled = !own; pref.style.width = '100%';
    pref.onchange = guard(async () => { t = await api('PUT', '/api/tg/settings', { prefer: pref.value }); toast(T('saved')); });
    /* when to send: the switches already on the WhatsApp settings (shared by both channels) */
    const kinds = Object.fromEntries(w.auto_kinds.map(k => [k, h('input', { type: 'checkbox', checked: !!w.kinds[k], disabled: !own })]));
    const hour = F.sel('tgHour', [['', '—'], ...Array.from({ length: 24 }, (_, i) => [String(i), String(i).padStart(2, '0') + ':00'])], w.day_hour == null ? '' : String(w.day_hour));
    hour.disabled = !own;
    const saveWhen = guard(async () => {
      await api('PUT', '/api/wa/settings', { kinds: Object.fromEntries(Object.entries(kinds).map(([k, c]) => [k, c.checked])), day_hour: hour.value === '' ? null : +hour.value });
      toast(T('saved'));
    });
    const ownerBox = h('div', null, t.ready ? linkCard('owner', null, S.user && S.user.name) : h('p', { class: 'note warn' }, T('tgNoBot')));
    const tOut = h('p', { class: 'hint', style: 'margin:0' });
    const testBtn = h('button', { class: 'btn ghost', type: 'button', onclick: guard(async () => { const r = await api('POST', '/api/tg/test'); tOut.className = 'hint ' + (r.ok ? 'good' : 'bad'); tOut.textContent = r.ok ? T('tgTestOk', { n: r.sent }) : T('tgBad') + ' ' + (r.error || ''); }) }, tgIcon(), ' ', T('tgTest'));

    main.append(
      sec(T('tgBot'), h('p', { class: 'hint' }, T('tgHelp')),
        !t.sealed && !t.token_from_env ? h('p', { class: 'note warn' }, T('tgNotSealed')) : null,
        t.token_from_env ? h('p', { class: 'hint' }, T('tgEnv')) : null,
        h('div', { class: 'stack' }, F.field(T('tgToken'), tok)),
        own ? h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: saveTest }, T('tgSaveTest'))) : h('p', { class: 'hint' }, T('waOwnerOnly')), out),
      sec(T('tgPrefer'), h('p', { class: 'hint' }, T('tgPreferHint')), h('div', { class: 'stack' }, F.field(T('tgPrefer'), pref))),
      sec(T('tgWhen'), h('p', { class: 'hint' }, T('tgWhenHint')),
        h('div', { class: 'msg-vars' }, w.auto_kinds.map(k => h('label', { class: 'chk' }, kinds[k], ' ', T('mk.' + k)))),
        h('div', { class: 'grid' }, F.field(T('waDayHour'), hour)),
        own ? h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: saveWhen }, T('save'))) : null),
      own ? sec(T('tgOwner'), ownerBox, h('div', { class: 'row' }, testBtn), tOut) : null);
  };
})();
