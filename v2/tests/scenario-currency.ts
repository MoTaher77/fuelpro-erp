/* Phase 6 parity scenario: foreign currencies and the year-end close. Currencies and dated rates (with every refusal),
   cash and bank boxes kept in USD and SAR, receipt and payment vouchers on them (at the rate on file and at a rate typed
   in), a void, revaluation (preview, post, nothing left to post), the boxes report in both currencies, then last year's
   closing entry: preview, drafts in the way, close, close again, reopen, close with the lock. Deterministic, demo data only. */
import type { Outcome } from './scenario.ts';
import type { StockApi } from './scenario-stock.ts';
const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export async function playCurrency(api: StockApi, seed = 61): Promise<Outcome[]> {
  const out: Outcome[] = [];
  const step = async (fn: string, ...args: unknown[]) => {
    try { const r = await api.call(fn, ...args); out.push({ ok: r }); return r as Record<string, number>; }
    catch (e) { const x = e as { status?: number; code?: string }; if (!x.code) throw e; out.push({ err: { status: x.status!, code: x.code } }); return null; }
  };
  const must = async (fn: string, ...args: unknown[]) => { const r = await step(fn, ...args); if (!r) throw new Error(fn + ' failed: ' + JSON.stringify(out[out.length - 1])); return r; };
  const { station_id: s1 } = await api.register();
  const today = (await must('today', s1)).today as unknown as string;
  const year = Number(today.slice(0, 4)), last = year - 1, d0 = addDays(today, -60);
  const f = (await must('createFuel', s1, { name: 'بنزين', price_e4: 6_000_000_000 + seed, cost_e4: 5_000_000_000 })).id;
  const t = (await must('createTank', s1, { name: 'T', fuel_id: f, capacity_ml: 90_000_000, level_ml: 40_000_000 })).id;
  const p = (await must('createPump', s1, { name: 'P', tank_id: t })).id;
  const cust = (await must('createCustomer', s1, { name: 'عميل بالدولار', opening_balance: 50_000_000 })).id;
  const sup = (await must('createSupplier', s1, { name: 'مورد سعودي', opening_balance: 20_000_000 })).id;
  // currencies and rates
  await step('saveCurrency', { code: 'usd', name_ar: 'دولار أمريكي', name_en: 'US dollar', decimals: 2, rate_e6: 530_000_000 + seed, date: d0 });
  await step('saveCurrency', { code: 'SAR', name_ar: 'ريال سعودي', decimals: 2 });
  await step('saveCurrency', { code: 'US', name_ar: 'خطأ' });                                   // VALIDATION
  await step('saveCurrency', { code: 'U1D', name_ar: 'خطأ' });                                  // VALIDATION
  await step('saveCurrency', { code: 'EUR', name_ar: 'يورو', decimals: 5 });                    // VALIDATION
  await step('saveCurrency', { code: 'EUR', name_ar: 'يورو', rate_e6: -1 });                    // VALIDATION (rate): nothing saved
  await step('saveCurrency', { code: 'EUR', name_ar: 'يورو', rate_e6: 0 });                     // saved without a rate (0 = none, as in v1)
  await step('setRate', { code: 'USD', rate_e6: 535_250_000, date: addDays(d0, 20) });
  await step('setRate', { code: 'USD', rate_e6: 541_000_000 + seed * 3, date: today });
  await step('setRate', { code: 'USD', rate_e6: 540_000_000, date: addDays(d0, 20) });          // the same day again: replaced
  await step('setRate', { code: 'SAR', rate_e6: 140_500_000, date: addDays(d0, 30) });
  await step('setRate', { code: 'GBP', rate_e6: 600_000_000 });                                // NOT_FOUND
  await step('setRate', { code: 'SAR', rate_e6: -5, date: today });                            // VALIDATION
  await step('setRate', { code: 'SAR', rate_e6: 1, date: '2026-02-30' });                      // VALIDATION
  // boxes kept in a foreign currency
  const usdBox = (await must('createAccount', { code: '1040', type: 'asset', name_ar: 'صندوق الدولار', box: 'cash', currency: 'usd' })).id;
  const sarBank = (await must('createAccount', { code: '1050', type: 'asset', name_ar: 'بنك بالريال السعودي', box: 'bank', currency: 'SAR' })).id;
  await step('createAccount', { code: '1060', type: 'asset', name_ar: 'صندوق يورو', box: 'cash', currency: 'GBP' });   // NOT_FOUND
  await step('updateAccount', sarBank, { currency: 'XYZ' });                                    // NOT_FOUND
  await step('updateAccount', sarBank, { name_ar: 'بنك الرياض (ريال سعودي)', currency: 'sar' });
  const accts = await must('listAccounts') as unknown as Array<{ id: number; sys: string | null }>;
  const sysId = (k: string) => accts.find((a) => a.sys === k)!.id;
  // vouchers in USD / SAR: amounts typed in the currency, posted in YER at the rate of the day or the rate typed in
  const v1 = await step('createVoucher', s1, { kind: 'receipt', box_account_id: usdBox, date: addDays(d0, 5), memo: 'تحصيل بالدولار', lines: [{ account_id: sysId('ar'), party_id: cust, fc_amount: 12_345 }] });
  await step('createVoucher', s1, { kind: 'receipt', box_account_id: usdBox, date: addDays(d0, 25), lines: [{ account_id: sysId('ar'), party_id: cust, fc_amount: 7_77 }, { account_id: sysId('capital'), fc_amount: 1_000_00, memo: 'رأس مال' }] });
  await step('createVoucher', s1, { kind: 'payment', box_account_id: usdBox, date: addDays(d0, 26), fc_rate_e6: 538_123_456, lines: [{ account_id: sysId('exp_other'), fc_amount: 3_33 }] });
  await step('createVoucher', s1, { kind: 'receipt', box_account_id: sarBank, date: addDays(d0, 10), lines: [{ account_id: sysId('capital'), fc_amount: 500_00 }] });   // NO_RATE (before the first SAR rate)
  await step('createVoucher', s1, { kind: 'receipt', box_account_id: sarBank, date: addDays(d0, 31), lines: [{ account_id: sysId('capital'), fc_amount: 9_000_00 }] });
  await step('createVoucher', s1, { kind: 'payment', box_account_id: sarBank, date: addDays(d0, 40), lines: [{ account_id: sysId('ap'), party_type: 'supplier', party_id: sup, fc_amount: 2_500_00 }] });
  await step('createVoucher', s1, { kind: 'payment', box_account_id: sarBank, lines: [{ account_id: sysId('exp_other'), amount: 1000 }] });   // VALIDATION (fc_amount)
  await step('createVoucher', s1, { kind: 'payment', box_account_id: usdBox, fc_rate_e6: 0, lines: [{ account_id: sysId('exp_other'), fc_amount: 1 }] });   // rate 0 = the rate on file
  await step('createVoucher', s1, { kind: 'payment', box_account_id: usdBox, fc_rate_e6: 10 ** 14, lines: [{ account_id: sysId('exp_other'), fc_amount: 1 }] });   // VALIDATION (rate)
  const v4 = await step('createVoucher', s1, { kind: 'receipt', box_account_id: usdBox, date: addDays(d0, 50), lines: [{ account_id: sysId('ar'), party_id: cust, fc_amount: 99_99 }] });
  if (v4) { await step('getVoucher', s1, v4.id); await step('voidVoucher', s1, v4.id, 'سند مكرر'); }
  if (v1) await step('getVoucher', s1, v1.id);
  await step('listCurrencies');
  // revaluation
  await step('revaluation', { station_id: s1, date: addDays(d0, 30) });
  await step('revaluation', { station_id: s1 });
  await step('revaluation', {});                                                                // VALIDATION
  await step('revalue', { station_id: s1, date: addDays(d0, 45) });
  await step('revalue', { station_id: s1, date: addDays(d0, 45) });                             // NOTHING_TO_POST
  await step('revalue', { station_id: s1 });
  await step('boxReport', s1, { from: d0, to: today });
  await step('boxReport', s1, { from: d0, to: today, box_account_id: usdBox });
  await step('ledger', { account_id: usdBox, from: d0, to: today, station_id: s1 });
  await step('cashFlow', { from: d0, to: today, station_id: s1 });
  // last year's books, then its closing entry
  for (let i = 0; i < 5; i++) await step('createSale', s1, { client_id: `cur-${seed}-${i}`, pump_id: p, quantity_ml: 100_000 + i * 31_000 + seed, date: `${last}-12-${String(10 + i).padStart(2, '0')}` });
  await step('createExpense', s1, { category: 'rent', gross: 300_000 + seed, method: 'bank', date: `${last}-12-20` });
  await step('yearState', { year: last });
  await step('yearState', {});                                                                  // VALIDATION
  const dr = await must('createJournal', s1, { memo: 'مسودة في السنة الماضية', date: `${last}-12-28`, lines: [{ account_id: sysId('exp_other'), debit: 5_000 }, { account_id: sysId('bank'), credit: 5_000 }] });
  await step('yearClose', { year: last });                                                      // DRAFTS_PENDING
  // the draft is not the newest journal when it is deleted: SQLite would reuse the id of a deleted newest row, PostgreSQL never does
  await step('createExpense', s1, { category: 'power', gross: 7_000, method: 'bank' });
  await step('deleteDraft', dr.id);
  await step('yearClose', { year: year + 1 });                                                  // YEAR_NOT_ENDED
  await step('yearClose', { year: last });
  await step('yearClose', { year: last });                                                      // ALREADY_CLOSED
  await step('yearState', { year: last });
  await step('incomeStatement', { from: `${last}-01-01`, to: `${last}-12-31`, station_id: s1 });
  await step('balanceSheet', { as_of: `${last}-12-31`, station_id: s1 });
  await step('trialBalance', { from: `${last}-01-01`, to: `${last}-12-31`, station_id: s1 });
  await step('yearReopen', { year: last, reason: 'لا' });                                        // VALIDATION (reason)
  await step('yearReopen', { year: last, reason: 'قيد ناقص' });
  await step('yearReopen', { year: last, reason: 'مرة أخرى' });                                  // NOT_CLOSED
  await step('yearClose', { year: last, lock: true });
  await step('createExpense', s1, { category: 'fees', gross: 1_000, method: 'bank', date: `${last}-12-30` });   // PERIOD_LOCKED
  await step('yearReopen', { year: last, reason: 'الفترة مقفلة' });                              // PERIOD_LOCKED
  await step('lockPeriod', { through: null });
  await step('yearReopen', { year: last, reason: 'بعد فتح الفترة' });
  await step('trialBalance', { to: today, station_id: s1 });
  return out;
}
