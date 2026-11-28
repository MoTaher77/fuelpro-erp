/* «المستخدمون» (owner / admin): users of the organisation with their role, stations, sign-in state and «online now»;
   add a user; change role, stations, e-mail, active, password; reset two-factor; sign out everywhere; the sign-in
   history. «حسابي» (everyone): change my password, turn two-factor on or off, new recovery codes.
   Every rule is checked again by the core (who may change whom, stations of the org only, password policy). */
import { errText, field, h, roleName, type Backend, type Me } from './index.ts';
// the v1 QR encoder (public/qr.js, no dependencies), shared so the setup key can be scanned
import QR from '../../../../public/qr.js';

type U = { id: number; name: string; email: string; role: string; active: number; totp_enabled: number; station_ids: number[]; last_login_at: string | null;
  last_login_device: string | null; sessions: number; last_seen_at: string | null; online: boolean };
type Ev = { id: number; at: string; name: string; kind: string; reason: string | null; ip: string | null; device: string | null };
type Toast = (m: string, k?: 'ok' | 'err') => void;
const ROLES = ['admin', 'manager', 'accountant', 'supervisor', 'cashier', 'viewer'];
const KIND: Record<string, string> = { login: 'دخول', logout: 'خروج', failed: 'محاولة فاشلة', signed_out: 'إخراج من الأجهزة' };
const REASON: Record<string, string> = { password: 'كلمة مرور خاطئة', inactive: 'حساب موقوف', totp: 'رمز تحقق خاطئ', locked: 'محظور مؤقتاً' };
/** UTC "YYYY-MM-DD HH:MM:SS" → the device's local "DD/MM HH:MM" */
const when = (utc: string | null) => { if (!utc) return '—'; const d = new Date(utc.replace(' ', 'T') + 'Z'); return isNaN(+d) ? utc : d.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); };
const table = (head: string[], rows: Array<Array<Node | string>>) => h('div', { class: 'tablewrap' }, h('table', {},
  h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c)))))));

export async function usersView(main: HTMLElement, be: Backend, me: Me, toast: Toast) {
  main.replaceChildren(h('div', { class: 'boot' }, 'جارٍ التحميل…'));
  const [users, events] = await Promise.all([be.call<U[]>('GET', '/users'), be.call<Ev[]>('GET', '/users/logins', undefined, { limit: '50' })]);
  const reload = () => usersView(main, be, me, toast);
  const stName = new Map(me.stations.map((s) => [s.id, s.name]));
  const orgWide = (r: string) => r === 'owner' || r === 'admin';
  const run = async (btn: HTMLButtonElement, fn: () => Promise<void>) => {
    if (btn.disabled) return; btn.disabled = true; btn.classList.add('busy');
    try { await fn(); await reload(); } catch (e) { toast(errText(e), 'err'); btn.disabled = false; btn.classList.remove('busy'); }
  };
  const roleSel = (id: string, v?: string) => h('select', { id }, ...ROLES.filter((r) => r !== 'admin' || me.user.role === 'owner').map((r) => h('option', { value: r, selected: r === v }, roleName(r))));
  const stBoxes = (prefix: string, sel: number[]) => h('div', { class: 'row checks' }, ...me.stations.map((s) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', value: s.id, 'data-st': prefix, checked: sel.includes(s.id) }), ' ' + s.name)));
  const picked = (root: HTMLElement, prefix: string) => [...root.querySelectorAll<HTMLInputElement>(`input[data-st="${prefix}"]:checked`)].map((x) => Number(x.value));

  /* the list */
  const editor = h('section', { class: 'card wide', hidden: true });
  const list = h('section', { class: 'card wide' }, h('h2', {}, 'المستخدمون'), table(['الاسم', 'البريد', 'الدور', 'المحطات', 'الحالة', 'آخر دخول', ''], users.map((u) => [
    u.name, h('span', { dir: 'ltr' }, u.email), roleName(u.role), orgWide(u.role) ? 'كل المحطات' : u.station_ids.map((i) => stName.get(i) || '#' + i).join('، '),
    !u.active ? h('span', { class: 'bad' }, 'موقوف') : u.online ? h('span', { class: 'strong' }, 'متصل الآن') : u.sessions ? `${u.sessions} جلسة · آخر نشاط ${when(u.last_seen_at)}` : 'غير متصل',
    u.last_login_at ? `${when(u.last_login_at)}${u.last_login_device ? ' · ' + u.last_login_device : ''}` : '—',
    u.role === 'owner' || u.id === me.user.id || (u.role === 'admin' && me.user.role !== 'owner') ? '' : h('button', { class: 'btn link plain', type: 'button', onclick: () => edit(u) }, 'تعديل')])));

  function edit(u: U) {
    const role = roleSel('ue-role', u.role), name = h('input', { id: 'ue-name', value: u.name, maxlength: 80 }), email = h('input', { id: 'ue-email', type: 'email', value: u.email, dir: 'ltr' });
    const active = h('input', { id: 'ue-active', type: 'checkbox', checked: !!u.active }), pw = h('input', { id: 'ue-pw', type: 'password', autocomplete: 'new-password', dir: 'ltr', placeholder: 'اتركه فارغاً' });
    const sts = stBoxes('ue', u.station_ids), save = h('button', { class: 'btn primary', type: 'submit' }, 'حفظ');
    editor.hidden = false;
    editor.replaceChildren(h('h2', {}, 'تعديل: ' + u.name), h('form', { class: 'stack', onsubmit: (ev: Event) => { ev.preventDefault(); void run(save, async () => {
      const b: Record<string, unknown> = {};
      if (role.value !== u.role) b.role = role.value;
      const ids = picked(editor, 'ue'); if (!orgWide(role.value) && (b.role || ids.join() !== u.station_ids.join())) b.station_ids = ids;
      if (name.value.trim() !== u.name) b.name = name.value; if (email.value.trim().toLowerCase() !== u.email) b.email = email.value;
      if (active.checked !== !!u.active) b.active = active.checked; if (pw.value) b.password = pw.value;
      if (!Object.keys(b).length) return;
      await be.call('PATCH', `/users/${u.id}`, b); toast('حُفظ المستخدم');
    }); } }, h('div', { class: 'row' }, field('الاسم', name), field('البريد', email)), h('div', { class: 'row' }, field('الدور', role), field('كلمة مرور جديدة', pw)),
      h('div', { class: 'field' }, h('span', {}, 'المحطات'), sts), h('label', { class: 'check', for: 'ue-active' }, active, ' الحساب مفعّل'), save),
      h('div', { class: 'row' },
        u.totp_enabled ? h('button', { class: 'btn', type: 'button', onclick: (ev: Event) => { if (confirm('إلغاء التحقق بخطوتين لهذا المستخدم (هاتف مفقود)؟')) void run(ev.currentTarget as HTMLButtonElement, async () => { await be.call('PATCH', `/users/${u.id}`, { reset_2fa: true }); toast('أُلغي التحقق بخطوتين'); }); } }, 'إلغاء التحقق بخطوتين') : '',
        h('button', { class: 'btn', type: 'button', onclick: (ev: Event) => { if (confirm('إخراج ' + u.name + ' من كل الأجهزة؟')) void run(ev.currentTarget as HTMLButtonElement, async () => { const r = await be.call<{ sessions: number }>('POST', `/users/${u.id}/signout`); toast(`أُنهيت ${r.sessions} جلسة`); }); } }, 'إخراج من كل الأجهزة'),
        h('button', { class: 'btn link', type: 'button', onclick: () => { editor.hidden = true; } }, 'إغلاق')));
    editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* add a user */
  const nName = h('input', { id: 'nu-name', maxlength: 80, required: true }), nEmail = h('input', { id: 'nu-email', type: 'email', required: true, dir: 'ltr' });
  const nRole = roleSel('nu-role', 'cashier'), nPw = h('input', { id: 'nu-pw', type: 'password', autocomplete: 'new-password', required: true, dir: 'ltr' });
  const nSt = stBoxes('nu', me.stations.length === 1 ? [me.stations[0].id] : []), nBtn = h('button', { class: 'btn primary', type: 'submit' }, 'إضافة مستخدم');
  const add = h('section', { class: 'card' }, h('h2', {}, 'مستخدم جديد'), h('form', { class: 'stack', onsubmit: (ev: Event) => { ev.preventDefault(); void run(nBtn, async () => {
    await be.call('POST', '/users', { name: nName.value, email: nEmail.value, role: nRole.value, password: nPw.value, station_ids: orgWide(nRole.value) ? [] : picked(add, 'nu') });
    toast('أُضيف ' + nName.value);
  }); } }, h('div', { class: 'row' }, field('الاسم', nName), field('البريد', nEmail)), h('div', { class: 'row' }, field('الدور', nRole), field('كلمة المرور (10 أحرف على الأقل)', nPw)),
    h('div', { class: 'field' }, h('span', {}, 'المحطات (لغير مدير النظام)'), nSt), nBtn));

  /* the sign-in history */
  const hist = h('section', { class: 'card wide' }, h('h2', {}, 'سجل الدخول (آخر 50)'), table(['الوقت', 'المستخدم', 'الحدث', 'الجهاز', 'العنوان'], events.map((e) => [
    when(e.at), e.name, h('span', { class: e.kind === 'failed' ? 'bad' : '' }, (KIND[e.kind] || e.kind) + (e.reason ? ' — ' + (REASON[e.reason] || e.reason) : '')), e.device || '—', h('span', { dir: 'ltr' }, e.ip || '—')])));
  main.replaceChildren(list, editor, add, hist);
}

export async function accountView(main: HTMLElement, be: Backend, me: Me, toast: Toast, remount: () => Promise<void>) {
  const fresh = await be.call<Me>('GET', '/me'); const u = fresh.user;
  /* my password */
  const cur = h('input', { id: 'pw-cur', type: 'password', autocomplete: 'current-password', required: true, dir: 'ltr' });
  const nw = h('input', { id: 'pw-new', type: 'password', autocomplete: 'new-password', required: true, dir: 'ltr' }), nw2 = h('input', { id: 'pw-new2', type: 'password', autocomplete: 'new-password', required: true, dir: 'ltr' });
  const pBtn = h('button', { class: 'btn primary', type: 'submit' }, 'تغيير كلمة المرور');
  const pwCard = h('section', { class: 'card' }, h('h2', {}, 'كلمة المرور'), h('p', { class: 'muted' }, `${u.name} · ${u.email} · ${roleName(u.role)}`),
    h('form', { class: 'stack', onsubmit: async (ev: Event) => {
      ev.preventDefault(); if (nw.value !== nw2.value) { toast('كلمتا المرور غير متطابقتين', 'err'); return; }
      pBtn.disabled = true;
      try { await be.call('POST', '/auth/change-password', { current: cur.value, new: nw.value }); toast('تغيّرت كلمة المرور، وخرجت أجهزتك الأخرى'); cur.value = nw.value = nw2.value = ''; }
      catch (e) { toast(errText(e), 'err'); } finally { pBtn.disabled = false; }
    } }, field('كلمة المرور الحالية', cur), field('الجديدة (10 أحرف على الأقل)', nw), field('تأكيد الجديدة', nw2), pBtn));
  /* two-factor */
  const tf = h('section', { class: 'card' });
  const codesBox = (codes: string[]) => h('div', { class: 'stack' }, h('p', { class: 'strong' }, 'رموز الاسترداد — احفظها الآن في مكان آمن، كل رمز يعمل مرة واحدة ولن تظهر ثانية:'),
    h('pre', { class: 'codes', dir: 'ltr' }, codes.join('\n')));
  const draw = () => {
    const pw = h('input', { id: 'tf-pw', type: 'password', autocomplete: 'current-password', dir: 'ltr' }), code = h('input', { id: 'tf-code', inputmode: 'numeric', dir: 'ltr', autocomplete: 'one-time-code' });
    if (!u.totp) {
      const go = h('button', { class: 'btn', type: 'submit' }, 'بدء التفعيل');
      tf.replaceChildren(h('h2', {}, 'التحقق بخطوتين'), h('p', { class: 'muted' }, 'غير مفعّل. بعد تفعيله يطلب الدخول رمزاً من تطبيق مثل Google Authenticator.'),
        h('form', { class: 'stack', onsubmit: async (ev: Event) => {
          ev.preventDefault(); go.disabled = true;
          try {
            const s = await be.call<{ secret: string; uri: string }>('POST', '/auth/2fa/setup', { password: pw.value });
            const ok = h('button', { class: 'btn primary', type: 'submit' }, 'تفعيل');
            let qr: Node | null = null; try { qr = QR.svg(s.uri, 180); } catch { /* the key below works without the picture */ }
            tf.replaceChildren(h('h2', {}, 'التحقق بخطوتين'), h('p', {}, 'امسح الرمز بتطبيق المصادقة، أو أدخل المفتاح يدوياً:'), qr ? h('div', { class: 'qr' }, qr) : '',
              h('p', { id: 'tf-secret', dir: 'ltr', class: 'num' }, s.secret.replace(/(.{4})/g, '$1 ').trim()),
              h('form', { class: 'row', onsubmit: async (e2: Event) => {
                e2.preventDefault(); ok.disabled = true;
                try { const r = await be.call<{ recovery_codes: string[] }>('POST', '/auth/2fa/enable', { code: code.value }); u.totp = true; toast('فُعّل التحقق بخطوتين'); tf.replaceChildren(h('h2', {}, 'التحقق بخطوتين مفعّل'), codesBox(r.recovery_codes)); }
                catch (e) { toast(errText(e), 'err'); ok.disabled = false; }
              } }, field('الرمز من التطبيق', code), ok));
          } catch (e) { toast(errText(e), 'err'); go.disabled = false; }
        } }, field('كلمة المرور الحالية', pw), go));
    } else {
      const off = h('button', { class: 'btn', type: 'button' }, 'إيقاف'), more = h('button', { class: 'btn', type: 'button' }, 'رموز استرداد جديدة');
      const both = async (path: string, btn: HTMLButtonElement, done: (r: { recovery_codes?: string[] }) => void) => {
        btn.disabled = true;
        try { done(await be.call<{ recovery_codes?: string[] }>('POST', path, { password: pw.value, code: code.value })); } catch (e) { toast(errText(e), 'err'); } finally { btn.disabled = false; }
      };
      off.addEventListener('click', () => both('/auth/2fa/disable', off, () => { u.totp = false; toast('أُوقف التحقق بخطوتين'); draw(); }));
      more.addEventListener('click', () => both('/auth/2fa/recovery-codes', more, (r) => { tf.append(codesBox(r.recovery_codes || [])); }));
      tf.replaceChildren(h('h2', {}, 'التحقق بخطوتين'), h('p', { class: 'strong' }, `مفعّل · بقي ${u.recovery_left} من رموز الاسترداد`),
        field('كلمة المرور الحالية', pw), field('رمز من التطبيق أو رمز استرداد', code), h('div', { class: 'row' }, off, more));
    }
  };
  draw();
  const out = h('section', { class: 'card' }, h('h2', {}, 'الخروج'), h('p', { class: 'muted' }, 'يُنهي الجلسة على هذا الجهاز.'),
    h('button', { class: 'btn', type: 'button', onclick: async () => { try { await be.logout(); } catch { /* already out */ } await remount(); } }, 'خروج'));
  void me;
  main.replaceChildren(pwCard, tf, out);
}
