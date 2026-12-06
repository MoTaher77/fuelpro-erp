'use strict';
/* FuelPro — Telegram, the second automatic channel beside WhatsApp (0.56.0, ADR-52):
   · the «تيليجرام» screen (setup hub): bot token + «حفظ واختبار الاتصال» (getMe), channel order, when to send, the owner's own link, test;
   · F.tgLinkBtn / F.tgSlot: «رابط تيليجرام» for a customer or supplier (t.me link + QR + copy, linked or not, unlink);
   · F.tgPdfBtn: «إرسال عبر تيليجرام» beside «إرسال عبر واتساب» in every PDF window (disabled with a hint when not linked);
   · F.tgPdfDirect: «تيليجرام PDF» beside «واتساب PDF» on the statement and the reports, sends without opening the window (0.56.1).
     Since 0.57.0 (ADR-53) it sends only a description of the document (gzip, a few KB) and the server draws the PDF; the browser draws and
     uploads the file only when the server cannot (no engine, a table over render_rows).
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
    slot.replaceChildren(...[...(make ? F.pdfDirect(r.partyType, r.partyId, make) : []),
      F.cd(r.partyType === 'customer' ? 'customer.edit' : 'supplier.manage') ? F.tgLinkBtn(r.partyType, r.partyId, r.name) : null].filter(Boolean));
  };

  /* enable a Telegram PDF button only when the bot is ready and the party (or the owner) is linked; otherwise say why on hover.
     Checked again whenever a link card changes (event fp-tg-link), so linking from the same screen enables it.
     It also learns whether the server can draw the PDF itself (render_rows = the longest table it takes, 0.57.0, ADR-53): then the
     button sends a few KB describing the document instead of the file, which on a weak connection was nearly all of the waiting. */
  /* the same buttons for WhatsApp from the station number (0.58.0, ADR-54): ch 'wa' uses /wa/… and the wa* words */
  const K = (ch, k) => (ch === 'wa' ? 'wa' + k.slice(2) : k);
  function gate(b, party_type, party_id, ch = 'tg') {
    const q = party_type === 'owner' ? '?party_type=owner' : `?party_type=${party_type}&party_id=${party_id}`;
    const check = () => api('GET', sp(`/${ch}/status` + q)).then((s) => {
      b.disabled = !(s.ready && s.linked);
      if (b.closest('.mn-pop')) b.hidden = !s.ready;   // in the «إرسال» menu a channel that is not set up at all is left out (0.61.0)
      b.title = !s.ready ? T(K(ch, 'tgPdfOff')) : !s.linked ? T(K(ch, party_type === 'owner' ? 'tgPdfNoOwner' : 'tgPdfNoLink')) : '';
      b.dataset.render = s.render ? String(s.render_rows || 0) : '';   // '' = the browser makes the file (as before 0.57.0)
      if (s.ready && !s.render && F.warmPdf) F.warmPdf();              // …and then it needs the letterhead and the fonts ready before the tap
    }, () => { b.disabled = true; b.title = T(K(ch, 'tgPdfOff')); b.dataset.render = ''; if (b.closest('.mn-pop')) b.hidden = true; });
    const on = () => { if (!b.isConnected) return document.removeEventListener('fp-tg-link', on); check(); };
    document.addEventListener('fp-tg-link', on);
    check();
    return b;
  }
  /* one POST with its own limit: on a weak mobile network a fetch can wait for ever, and the button turned for minutes with no word (0.56.3).
     Returns the server's answer; an error carries the server's code (err.code). */
  async function post(path, body, headers, ms = 60000) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
    let res;
    try { res = await fetch(sp(path), { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, signal: ctl.signal, body }); }
    catch (e) { throw new Error(T(e && e.name === 'AbortError' ? 'tgPdfSlow' : 'tgPdfNet'), { cause: e }); } finally { clearTimeout(timer); }
    const text = await res.text(); let j; try { j = text ? JSON.parse(text) : {}; } catch { j = {}; }
    if (!res.ok) { const e = (j && j.error) || {}; const err = new Error(D['err.' + e.code] ? T('err.' + e.code) : (e.message || res.statusText)); err.code = e.code; throw err; }
    return j;
  }
  /* the time is shown after every send; when it was slow, where it went: preparing, the trip to the server, the server drawing the file, Telegram itself */
  function done(j, t0, t1, ch = 'tg') {
    const t2 = Date.now(), tg = +j.tg_ms || 0, rd = +j.render_ms || 0, secs = (ms) => (ms / 1000).toFixed(1);
    const total = t2 - (t0 || t1), slow = total >= 4000, a = secs(t1 - (t0 || t1));
    toast(T(K(ch, 'tgPdfSent')) + ' · ' + T('tgPdfTook', { s: secs(total) }) + (slow ? ' — ' + (rd ? T(K(ch, 'tgPdfBreakR'), { a, b: secs(Math.max(0, t2 - t1 - tg - rd)), r: secs(rd), c: secs(tg) }) : T(K(ch, 'tgPdfBreak'), { a, b: secs(Math.max(0, t2 - t1 - tg)), c: secs(tg) })) : ''));
  }
  /** the file the browser made, uploaded as base64 (the PDF windows, and the old way when the server cannot draw it) */
  async function sendBlob({ blob, fileName, caption, party_type, party_id }, onStage, t0, ch = 'tg') {
    const t1 = Date.now(); if (onStage) onStage(T('tgPdfSending', { kb: Math.max(1, Math.round(blob.size / 1024)) }));
    const data = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = () => no(fr.error); fr.readAsDataURL(blob); });
    done(await post(`/${ch}/document`, JSON.stringify({ party_type, party_id: party_id || undefined, file_name: fileName, caption: caption || '', data }), {}, ch === 'wa' ? 180000 : 60000), t0, t1, ch);
  }
  const gzip = async (text) => {   // null where the browser cannot compress: the description then travels as plain JSON
    if (typeof CompressionStream !== 'function') return null;
    try { return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); } catch { return null; }
  };
  /** the server draws the PDF (0.57.0): only the rows and totals travel, gzip-compressed (a few KB instead of the file) */
  async function sendDoc({ doc, fileName, caption, party_type, party_id }, onStage, t0, ch = 'tg') {
    const t1 = Date.now(), raw = JSON.stringify({ party_type, party_id: party_id || undefined, file_name: fileName, caption: caption || '', doc }), z = await gzip(raw);
    if (onStage) onStage(T('tgPdfSending', { kb: Math.max(1, Math.round((z ? z.length : raw.length) / 1024)) }));
    done(await post(`/${ch}/render`, z || raw, z ? { 'Content-Encoding': 'gzip' } : {}, 180000), t0, t1, ch);   // a year's statement: the server draws ~100 pages (0.57.1)
  }
  /* what the server answers when it did NOT send anything and the browser can make the file itself instead */
  /* …also when something on the way refuses the gzip body (a proxy, the Artifact page): that is answered before anything is sent */
  const MAKE_LOCALLY = ['RENDER_OFF', 'RENDER_FAILED', 'DOC_TOO_BIG', 'BAD_DOC', 'UNSUPPORTED_ENCODING', 'BAD_ENCODING', 'BAD_JSON'];
  const rowCount = (d) => (d.rows ? d.rows.length : 0) + (d.sections || []).reduce((n, s) => n + (s.rows ? s.rows.length : 0), 0);
  /* while one of these buttons works, its label says which step it is on, then it comes back */
  const staged = (b, run) => guard(async () => {
    const keep = [...b.childNodes]; const say = (t) => b.replaceChildren(t);
    try { await run(say); } finally { b.replaceChildren(...keep); }
  });
  /** «إرسال عبر تيليجرام» in a PDF window. party_type 'owner' = the reports (to the linked owner). */
  const pdfBtn = (ch) => ({ blob, fileName, caption, party_type, party_id }) => {
    if (!F.cd('report.read') || (ch === 'wa' && !S.waReady)) return null;
    const b = h('button', { class: 'btn ghost', type: 'button', disabled: true }, ch === 'wa' ? F.waIcon() : tgIcon(), ' ', T(K(ch, 'tgSendPdf')));
    b.onclick = staged(b, (say) => sendBlob({ blob, fileName, caption, party_type, party_id }, say, Date.now(), ch));
    return gate(b, party_type, party_id, ch);
  };
  F.tgPdfBtn = pdfBtn('tg');
  /** «إرسال من رقم المحطة» in a PDF window (0.58.0): only where automatic WhatsApp is set up */
  F.waPdfBtn = pdfBtn('wa');
  /** «تيليجرام PDF» beside «واتساب PDF» (0.56.1): make() → {doc, fileName, caption, local()} describes the PDF (0.57.0: nothing is drawn on the phone);
      it goes straight to the party, or the owner. The server draws it when it can; otherwise local() makes the file here, as before. */
  const pdfDirect = (ch) => (party_type, party_id, make) => {
    if (!F.cd('report.read') || (ch === 'wa' && !S.waReady)) return null;
    const icon = ch === 'wa' ? F.waIcon() : tgIcon(); if (ch === 'tg') icon.style.color = 'var(--accent)';
    const b = h('button', { class: 'btn wa-btn', type: 'button', disabled: true }, icon, ' ', T(ch === 'wa' ? 'waPdfAuto' : 'tgPdf'));   // 'waPdf' is the hand-sent «واتساب PDF»
    b.onclick = staged(b, async (say) => {
      const t0 = Date.now(); say(T('tgPdfMaking')); const p = await make(); if (!p) return;
      const max = +b.dataset.render;
      if (p.doc && max && rowCount(p.doc) <= max) {
        try { return await sendDoc({ ...p, party_type, party_id }, say, t0, ch); }
        catch (e) { if (!MAKE_LOCALLY.includes(e && e.code)) throw e; say(T('tgPdfMaking')); }   // nothing was sent: do it the old way
      }
      const blob = p.blob || (p.local ? await p.local() : null);
      if (blob) await sendBlob({ ...p, blob, party_type, party_id }, say, t0, ch);
    });
    return gate(b, party_type, party_id, ch);
  };
  F.tgPdfDirect = pdfDirect('tg');
  /** «PDF من رقم المحطة» beside «تيليجرام PDF» (0.58.0, ADR-54): the station's own WhatsApp number sends the file */
  F.waPdfDirect = pdfDirect('wa');
  /** both direct buttons for a party or the owner (the reports and the statement use this) */
  F.pdfDirect = (party_type, party_id, make) => [F.tgPdfDirect(party_type, party_id, make), F.waPdfDirect(party_type, party_id, make)].filter(Boolean);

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
