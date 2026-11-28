/* «المالية» › currencies: the organisation's currencies and exchange rates, a cash box or bank kept in a currency,
   revaluation of those accounts at a date's rate, and the year-end close. Part of the finance tab (loaded with it).
   A rate is typed as «1 USD = 530 YER» and sent ×10^6, as the core keeps it. Every rule is checked again by the core. */
import { fmtMinor, parseDec } from './fmt.ts';
import { field, h, type Backend, type Station } from './index.ts';

type Cur = { code: string; name_ar: string; decimals: number; rate_e6: number | null; rate_date: string | null; accounts: Array<{ id: number; code: string; name_ar: string }> };
type Reval = { date: string; rows: Array<{ account_id: number; code: string; name_ar: string; currency: string; fc_balance: number; fc_decimals: number; book: number; rate_e6: number | null; worth: number | null; diff: number | null }> };
type Year = { year: number; locked_through: string | null; stations: Array<{ station_id: number; station_name: string; income: number; expense: number; net_profit: number; rows: unknown[]; closed: { business_date: string } | null }> };
type Run = (ev: Event, btn: HTMLButtonElement, fn: () => Promise<void>) => Promise<void>;

/** «1 USD = 530.25 YER» from a rate ×10^6 */
export const rateText = (e6: number | null) => e6 === null ? '—' : fmtMinor(e6, 6, 6).replace(/\.?0+$/, '');

export async function currencyCards(be: Backend, st: Station, toast: (m: string, k?: 'ok' | 'err') => void, run: Run, today: string) {
  const money = (v: number) => h('span', { class: 'num' }, fmtMinor(v, st.cur_dec, st.disp_dec));
  const [curs, reval, year] = await Promise.all([
    be.call<Cur[]>('GET', '/currencies'),
    be.call<Reval>('GET', '/accounting/revaluation', undefined, { station_id: String(st.id) }),
    be.call<Year>('GET', '/accounting/year-close', undefined, { year: String(Number(today.slice(0, 4)) - 1) })]);
  const table = (head: string[], rows: Array<Array<Node | string>>) => h('div', { class: 'tablewrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c)))))));
  const rate = (el: HTMLInputElement) => { const v = parseDec(el.value, 6); if (v === null || v <= 0) throw { code: 'VALIDATION', message: 'أدخل سعر صرف صحيحاً' }; return v; };

  /* currencies & rates */
  const cCode = h('input', { id: 'c-code', maxlength: 3, placeholder: 'USD', required: true }), cName = h('input', { id: 'c-name', maxlength: 60, placeholder: 'دولار أمريكي', required: true });
  const cDec = h('select', { id: 'c-dec' }, ...[2, 0, 1, 3].map((d) => h('option', { value: d }, String(d)))), cRate = h('input', { id: 'c-rate', inputmode: 'decimal', placeholder: 'اختياري' });
  const cBtn = h('button', { class: 'btn', type: 'submit' }, 'حفظ العملة');
  const rSel = h('select', { id: 'r-code' }, ...curs.map((c) => h('option', { value: c.code }, `${c.code} — ${c.name_ar}`)));
  const rVal = h('input', { id: 'r-rate', inputmode: 'decimal', required: true }), rDate = h('input', { id: 'r-date', type: 'date', value: today }), rBtn = h('button', { class: 'btn', type: 'submit' }, 'حفظ السعر');
  const bCode = h('input', { id: 'fb-code', inputmode: 'numeric', maxlength: 12, placeholder: '1040', required: true }), bName = h('input', { id: 'fb-name', maxlength: 120, placeholder: 'صندوق الدولار', required: true });
  const bKind = h('select', { id: 'fb-kind' }, h('option', { value: 'cash' }, 'صندوق'), h('option', { value: 'bank' }, 'بنك'));
  const bCur = h('select', { id: 'fb-cur' }, ...curs.map((c) => h('option', { value: c.code }, c.code))), bBtn = h('button', { class: 'btn', type: 'submit' }, 'إضافة');
  const curCard = h('section', { class: 'card wide' }, h('h2', {}, 'العملات وأسعار الصرف'),
    curs.length ? table(['العملة', `سعر الوحدة (${st.currency})`, 'بتاريخ', 'الصناديق والحسابات'], curs.map((c) => [`${c.code} — ${c.name_ar}`, h('span', { class: 'num' }, rateText(c.rate_e6)),
      h('span', { class: 'num' }, c.rate_date || '—'), c.accounts.map((a) => `${a.code} ${a.name_ar}`).join('، ') || '—'])) : h('p', { class: 'muted' }, 'لا عملات بعد.'),
    h('div', { class: 'grid' },
      h('form', { class: 'stack', onsubmit: (ev: Event) => run(ev, cBtn, async () => {
        const body: Record<string, unknown> = { code: cCode.value.trim(), name_ar: cName.value, decimals: Number(cDec.value) };
        if (cRate.value.trim()) { body.rate_e6 = rate(cRate); body.date = today; }
        await be.call('POST', '/currencies', body); toast('حُفظت العملة ' + cCode.value.trim().toUpperCase());
      }) }, h('h3', {}, 'عملة جديدة'), h('div', { class: 'row' }, field('الرمز', cCode), field('الاسم', cName)),
        h('div', { class: 'row' }, field('الكسور', cDec), field(`سعر الوحدة بـ ${st.currency}`, cRate)), cBtn),
      curs.length ? h('form', { class: 'stack', onsubmit: (ev: Event) => run(ev, rBtn, async () => {
        await be.call('POST', '/currencies/rates', { code: rSel.value, rate_e6: rate(rVal), date: rDate.value || undefined }); toast('حُفظ سعر ' + rSel.value);
      }) }, h('h3', {}, 'سعر صرف'), field('العملة', rSel), h('div', { class: 'row' }, field(`1 وحدة = ? ${st.currency}`, rVal), field('من تاريخ', rDate)), rBtn) : '',
      curs.length ? h('form', { class: 'stack', onsubmit: (ev: Event) => run(ev, bBtn, async () => {
        await be.call('POST', '/accounts', { code: bCode.value.trim(), type: 'asset', name_ar: bName.value, box: bKind.value, currency: bCur.value }); toast('أُضيف ' + bName.value);
      }) }, h('h3', {}, 'صندوق أو بنك بعملة'), h('div', { class: 'row' }, field('رمز الحساب', bCode), field('الاسم', bName)), h('div', { class: 'row' }, field('النوع', bKind), field('العملة', bCur)), bBtn) : ''));

  /* revaluation */
  const vDate = h('input', { id: 'rv-date', type: 'date', value: reval.date }), vBtn = h('button', { class: 'btn', type: 'submit' }, 'ترحيل فروق التقييم');
  const diffs = reval.rows.filter((r) => r.diff);
  const revalCard = reval.rows.length ? h('section', { class: 'card wide' }, h('h2', {}, 'تقييم الصناديق بالعملات'),
    table(['الحساب', 'الرصيد بالعملة', 'القيمة الدفترية', 'السعر', 'القيمة بالسعر', 'الفرق'], reval.rows.map((r) => [`${r.code} ${r.name_ar}`,
      h('span', { class: 'num' }, fmtMinor(r.fc_balance, r.fc_decimals) + ' ' + r.currency), money(r.book), h('span', { class: 'num' }, rateText(r.rate_e6)),
      r.worth === null ? 'لا سعر' : money(r.worth), r.diff === null ? '—' : h('span', { class: 'num' + (r.diff ? ' strong' : '') }, fmtMinor(r.diff, st.cur_dec, st.disp_dec))])),
    h('form', { class: 'row', onsubmit: (ev: Event) => run(ev, vBtn, async () => {
      const r = await be.call<{ id: number }>('POST', '/accounting/revaluation', { station_id: st.id, date: vDate.value || undefined }); toast(`رُحّل قيد التقييم #${r.id}`);
    }) }, field('بسعر يوم', vDate), vBtn),
    h('p', { class: 'muted' }, diffs.length ? 'الفرق يُرحَّل إلى حساب «فروق أسعار الصرف».' : 'كل الحسابات بسعر اليوم.')) : '';

  /* the year-end close */
  const yIn = h('input', { id: 'y-year', inputmode: 'numeric', value: String(year.year) }), yLock = h('input', { id: 'y-lock', type: 'checkbox', checked: true });
  const yBtn = h('button', { class: 'btn', type: 'submit' }, 'إقفال السنة'), closed = year.stations.some((s) => s.closed);
  const yearCard = h('section', { class: 'card' }, h('h2', {}, 'إقفال السنة المالية'),
    table(['المحطة', 'الإيرادات', 'المصروفات', 'صافي الربح', 'الحالة'], year.stations.map((s) => [s.station_name, money(s.income), money(s.expense), money(s.net_profit),
      s.closed ? 'مقفلة' : s.rows.length ? 'مفتوحة' : 'لا حركة'])),
    h('form', { class: 'stack', onsubmit: (ev: Event) => run(ev, yBtn, async () => {
      const y = Number(yIn.value); if (!(y >= 2000 && y <= 2100)) throw { code: 'VALIDATION', message: 'أدخل السنة' };
      if (!confirm(`إقفال السنة ${y}: تُنقل الإيرادات والمصروفات إلى الأرباح المحتجزة بتاريخ 31/12/${y}. متابعة؟`)) return;
      const r = await be.call<{ posted: number }>('POST', '/accounting/year-close', { year: y, lock: yLock.checked }); toast(`أُقفلت السنة ${y} (${r.posted} قيد)`);
    }) }, field('السنة', yIn), h('label', { class: 'check', for: 'y-lock' }, yLock, ' إقفال الفترة حتى 31 ديسمبر أيضاً'), yBtn),
    closed ? h('button', { class: 'btn link', type: 'button', onclick: (ev: Event) => {
      const reason = prompt('سبب إلغاء الإقفال (3 أحرف على الأقل)'); if (!reason) return;
      run(ev, ev.currentTarget as HTMLButtonElement, async () => { await be.call('POST', '/accounting/year-reopen', { year: year.year, reason }); toast('أُلغي إقفال ' + year.year); });
    } }, 'إلغاء إقفال ' + year.year) : '');
  return [curCard, revalCard, yearCard].filter((x): x is HTMLElement => !!x && typeof x !== 'string');
}
