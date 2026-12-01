# ACCOUNTING-RULES — FuelPro
Financial invariants. Every rule below is VERIFIED in code (path given) and covered by a test unless marked.
Changing any of them needs an ADR in [DECISIONS](DECISIONS.md) and a new test.

## 1. Numbers
- Amounts are integers in the station currency's minor unit. Stored decimals `stations.cur_dec` (YER at the real station: 3), shown `disp_dec` (2). `src/money.js`: `amountMinor(qty_ml, price_e4, dec)` with BigInt and half-away-from-zero rounding (`divRound`); `vatSplit` guarantees net + vat = gross.
- Quantities: ml. Prices/costs: `*_e4` (×10⁴). FX rates: `rate_e6`. VAT: basis points (`vat_bp`).

## 2. Double entry (`src/ledger.js`)
- `L.post()`: checks the period is open (`assertOpen`), drops zero lines, nets Dr/Cr per line, refuses unbalanced journals (`JOURNAL_UNBALANCED`). Amounts must be safe non-negative integers.
- DB triggers (`src/db.js`): a journal can only become `posted` if balanced; a posted journal cannot be un-posted, edited (date/station/org), deleted; its lines cannot be inserted/updated/deleted.
- Each line may carry a party (`party_type` customer/supplier + `party_id`) and foreign-currency data (`fc_code`, `fc_amount`, `fc_rate_e6`).
- Group accounts (`is_group=1`) cannot be posted to. Receivable lines need a customer; manual journals cannot touch stock accounts (`books.test.js`).
- Journal `source` names the origin: sale, delivery, expense, payment, voucher, shift, cash_move, transfer, supplier_payment, stock_count, stock_fix, depreciation, fx_reval, opening, tank_opening, supplier_opening, manual, year_close, (import sources from `scripts/import-m7.js`).

## 3. Correction = reversal, never edit
- Void of a document (sale, delivery, expense, payment, voucher, transfer, cash move, supplier payment) requires a reason, stamps `voided_at/void_reason/void_by`, reverses its journal (`L.reverseSource`) and its stock move. Double void is refused.
- Operation journals cannot be reversed directly — void the document instead. Manual journals: draft → post → reverse (`reversal_of`/`reversed_by`).
- Voiding a delivery whose fuel has already been sold is refused (stock would go negative).

## 4. Inventory (perpetual, weighted average)
- `stock_moves` is append-only (triggers). Tank `level_ml`/`value`/`avg_cost_e4` always equal the last move's balance.
- `L.stockMove` prices outgoing quantities at the current average; incoming deliveries recompute the average.
  Example in tests: 1000 L @1000 + 1000 L @1200 → sale of 500 L costs 1100/L.
- Each sale posts COGS: Dr 5010 / Cr 1200. Stock count (`adjustments`) posts shortage to 5100 or surplus to 4900. Monthly stock count can charge a shortage to the supplier (`books.test.js`).
- Tanks: `0 ≤ level_ml ≤ capacity_ml` unless the station allows negative stock (`allow_negative`).
- **Old-system difference:** M7 used periodic stock; balances of accounts 33807 and 411005 differ for that reason only (REPORTED, accepted).

## 5. Sales and receivables
- Sale = meter reading: `close_ml` must exceed the pump's meter; a stale form is detected; `client_id` makes retries idempotent.
- Cash sale: Dr box. Credit sale: Dr 1100 with the customer as party; credit limit enforced; overpayment refused.
- VAT per station (`vat_bp`, included or excluded). Output VAT → 2100, input VAT → 1150.

## 6. Cash, boxes, shifts
- Boxes = accounts flagged `box` (cash, bank, cashier), optionally in a foreign currency.
- Shift: one open shift per station (unique partial index); expected cash = float + cash sales + cash receipts − cash payouts (credit and bank excluded). Variance = counted − expected, posted at approval (5200 shortage / 4900 surplus), reversed at un-approval. A closed shift freezes its operations.
- Receipt/payment vouchers move customer and supplier balances and appear on statements, ageing and the shift.
- Foreign-currency boxes keep both amounts; revaluation posts the difference to 4950.

## 7. Periods and year end
- Period lock: `orgs.locked_through` — no posting on or before that date. Reopen needs `period.lock`.
- Year close (`src/reports.js`): needs `period.lock` + an org-wide role, date ≥ 31 Dec of the year, no draft journals. Posts one journal per station (`source='year_close'`, `source_id=<year>`, doc type «قيد إقفال», ref `YC<year>`) moving all income/expense balances into **3900**. Optional lock. Reopen = reverse with a reason.
- The income statement excludes year-close journals (`balances(..., noClose)` in `src/ops.js`), so a closed year still shows its profit; the trial balance has `pre_close=1`.

## 8. Branches
- Each station is its own cost centre; every journal carries `station_id`. Inter-station transfers post through 1190 «جاري الفروع» so each branch balances (`erp.test.js`). Consolidated reports only sum stations with the same currency.

## 9. Integrity check (`GET /api/accounting/integrity`, `src/ops.js`)
Compares stock value in tanks with account 1200, customer balances with 1100, supplier balances with 2010, and checks every journal is balanced. Run it after any import, restore or data fix.

## 10. System chart (`CHART` in `src/ledger.js`)
1010 cash · 1020 bank · 1100 AR · 1150 input VAT · 1190 inter-branch · 1200 fuel inventory · 1290 accumulated depreciation ·
2010 AP · 2100 output VAT · 3010 capital/opening · 3200 drawings · 3900 retained earnings · 4010 fuel sales · 4900 other income ·
4950 FX differences · 5010 COGS · 5100 stock shortage · 5200 cash shortage · 6010–6090 expenses (6070 depreciation).
The real station also has the imported M7 tree (443 accounts) mapped onto these system accounts.

## 11. Cash-flow statement (`cashFlow` in `src/ops.js`, `GET /api/accounting/cash-flow`) — 0.7.0
- Direct method. Cash = accounts with `box` set (cash/bank) plus system 1010/1020.
- For each posted journal that touches a box, each non-box line contributes `credit − debit` to its account's class. A balanced journal makes the contributions equal the box change exactly; `reconciled` proves it on every run.
- Box-to-box journals contribute nothing. Inside `sale` journals the cost pair (5010 / 1200, equal) is left out because it moves no cash.
- Class: sources `*opening*`/`migration` → «opening balances entered in the period»; `fx_reval` → «effect of exchange rates»;
  system capital/drawings/retained/interbranch → financing; accum_dep → investing; other system accounts → operating;
  accounts in the fixed-asset register → investing; under imported groups `11`, `214` → investing, `216`, `217`, `224`, `227` → financing;
  other equity → financing; everything else → operating. Test: `reports.test.js` "cash-flow statement…".

## 12. Sale discounts (0.9.0)
- Journal of a discounted sale: Dr cash/receivable (what the customer pays) · Cr sales (list price net of VAT) · Dr `sales_disc` 4050 «خصومات المبيعات» (net list − net paid) · Cr output VAT (VAT on the amount paid). Revenue = sales − discounts.
- Void reverses the whole journal, discount included. Discount larger than the sale → `DISCOUNT_TOO_LARGE`. Only roles with `sale.discount` (manager, supervisor, owner/admin).
- `ensureChart` picks another code if 4050 is already used by imported accounts.

## 13. Bank reconciliation (0.9.0)
- A reconciliation = one bank/cash account of one station + statement date + statement closing balance. Cleared marks live in `bank_cleared(line_id, rec_id)`; journals are never touched.
- Finalise only when statement balance = Σ every cleared line (earlier final reconciliations + this one) → else `REC_NOT_BALANCED`. Lines already cleared in another reconciliation are not offered again (`LINE_ALREADY_CLEARED`).
- One open draft per account; only the latest reconciliation can be reopened (`NOT_LATEST`); final ones cannot be deleted.
- Foreign-currency accounts reconcile in their own currency using `fc_amount`. Bank charges/interest are recorded with a normal voucher, then ticked.

## 14. Smart alerts (0.10.0)
Read-only checks over the live books, no table: stock at/below the tank minimum or ≤ 3 days of sales (critical) and ≤ 7 days (warning); shift open ≥ 16 h (warning) / ≥ 30 h (critical); cash variances in the last 7 days; customers over their credit limit; customer debts > 90 days late; overdue supplier payments; cash/bank accounts in the station currency below zero (critical); no sales yesterday after ≥ 5 selling days in the week before; bank reconciliation draft older than 30 days; failed integrity check (critical). One failing check never hides the others.

## 15. Employees & payroll (0.28.0, `src/payroll.js`, test `test/payroll.test.js`)
- Accounts: `emp_adv` 1160 «سلف الموظفين» (asset), `salaries_payable` 2200 «رواتب مستحقة للموظفين» (liability), expense `exp_salaries` 6010. Every line on 1160/2200 carries `party_type='employee'` + `party_id`; manual journals and vouchers cannot post to them (`USE_PAYROLL_SCREENS`), so per-employee balances always add up to the accounts.
- Advance: Dr 1160 (employee) / Cr cash or bank. Payroll of a month (one per station and month, `PAYROLL_EXISTS`): Dr 6010 Σ(base + allowances − deductions) / Cr 2200 net per employee / Cr 1160 advance recovered per employee. Recovery ≤ the outstanding advance and ≤ what the employee earned; deductions ≤ base + allowances; net ≥ 0 (DB CHECK).
- Salary payment: Dr 2200 (employee) / Cr cash or bank; more than owed → `SALARY_OVERPAID`.
- Cash advances and payments belong to the open shift and reduce its expected cash (`payroll_cash` in `shiftTotals`).
- Void with a reason = reversing journal. A payroll whose salaries were paid cannot be voided (`PAYROLL_PAID`); an advance already deducted by a payroll cannot be voided (`ADVANCE_RECOVERED`); an employee with a balance cannot be deactivated.
- Statement: one running balance over both accounts, credit − debit (+ = the station owes the employee, − = the employee owes the station).
- Carry-over of an imported chart's per-employee accounts (owner's choice 2026-11-24, KI-20): owner/admin only, after a preview, with a backup first. One journal `source='emp_carry'`, `source_id=<station>`: balance > 0 → Dr 1160 (employee) / Cr the old account; balance < 0 → Dr the old account / Cr 2200 (employee). Totals of the books unchanged (a credit balance moves from a negative asset to a liability: assets and liabilities rise by the same amount). Old accounts end at 0, keep their history and are deactivated. Undo (reason) = reverse the journal, reactivate the accounts, deactivate the employees it created — only while no carried employee has a new movement (`CARRY_IN_USE`). Accounts with no balance and no movement in a year are left alone.

## 16. Meter readings and the daily posting (0.44.0, `src/readings.js`, test `test/readings.test.js`)
As the old system worked (docs/m7-analysis 17 §3–6), by the owner's choice (2026-11-29): readings first, posting after.
- **Readings** (`meter_readings` + `meter_reading_lines`): one document per entry, saved final at once. A line = one pump (= one counter of a machine, `pumps.machine_no`/`counter_no`): previous reading = where the pump's last pending reading ended, else its meter; current > previous; same counter once per document; date not before the pump's last reading or sale. **No journal, no stock move.** While a pump has pending readings, the single sale form and the meter correction refuse it (`READINGS_PENDING`), so the chain of readings stays whole.
- **Daily posting** (`daily_postings`): one per day × fuel × price (the price copied into the readings). In ONE transaction: a credit sale per customer line (on the first counter that holds its whole quantity, split over counters only if none does) and a cash sale for what is left on each counter, all through `S.bookSale` — the same journal, COGS at the average cost and pump meter as the single sale form. Checks: credit ≤ total (`CREDIT_EXCEEDS_TOTAL`), credit limit per customer over all its lines, stock per tank, period lock, shift rule, older pending readings first, each pump's readings still start at its meter. Sales carry `posting_id`, `ref` = posting number (continues the station's invoice numbers), `bill` = the paper invoice number of the line, `note` = its description.
- **Undo («إلغاء الترحيل»)**: every sale of the posting is voided with the reason (reversing journal + stock back, newest first so each meter steps back), the readings return to «waiting». Refused if a counter has moved since (`LATER_SALES`). Nothing is deleted; posting numbers are never reused.
- **A sale of a posting is undone only with its whole posting** (`SALE_IN_POSTING` on the single void); voiding an ordinary sale that would move a meter under pending readings is refused (`READINGS_PENDING`); the credit limit is checked on the amounts the plan will book (split lines included); `post-…` client ids are kept for the posting. (ledger-guard review, 0.44.0)
- **Paper invoice / card number (G-02, 0.46.0)**: `sales.paper_no`, on a credit sale or a posting credit line. The same number for the same customer on a sale not voided is refused with `DUPLICATE_PAPER_NO` (the earlier sale's id and date) before anything is written; the user may «save anyway» (`allow_duplicate_paper`), and the audit row records `duplicate_paper_of`. Other customers and voided sales do not count. `sales.bill` keeps the old system's station bill number from the import. No journal or stock effect.
- **Cancel readings**: with a reason, only while no line is posted and no later reading of the same counter starts from it.
- **Difference with the old system kept on purpose:** the cash goes straight to the box (no «مبيعات يومية» 128004001 intermediate and daily receipt voucher), stock is perpetual, and a posting is undone by reversal, not by turning it back into a draft.

## 17. Month-end close cycle (0.47.0, `src/close.js`, test `test/close.test.js`, ADR-46)
- **One lock per organisation** stays `orgs.locked_through` (what `L.assertOpen` reads). It now moves only through the cycle: `period_closes` records every month (who closed it and when, the warnings accepted, the month report as it stood; who reopened it and why).
- **Start once** («بدء دورة الإقفال», owner/admin): the months before the chosen month that have entries are marked `before_cycle` (no checks), the lock goes to the end of the month before. The real station starts at **August 2026** (owner).
- **Months close in order**, only after they have ended at every station (station time zone; KI-26), by someone who sees every station. **Blockers** (refuse, `CLOSE_BLOCKED`): draft journals, a shift open or closed-not-approved, meter readings not posted, the books self-check failing, an earlier month open. **Warnings** (close only with `accept_warnings`, stored): box/bank below zero (owner), FX revaluation not posted, depreciation not run, payroll not posted, tank below zero, tank not counted in the month. Checks run again inside the close transaction.
- **Reopen**: owner/admin, written reason; takes every later closed month with it; the lock returns to the last month still closed.
- **December** (owner/admin) posts the year-close entries in the same transaction (not again if the year was closed from the year screen); reopening any month at or before a closed December reverses them, after the lock has moved back.
- **The month report** = trading account per fuel from `stock_moves` (opening + purchases ± transfers ± count differences ± other − closing = cost of sales; equals the cost booked with the sales), income statement month + year to date, balance sheet at month end, boxes and banks, customer/supplier totals — all from the existing report functions. The stored copy is a record only (ADR-23).
- **Review fixes (ledger-guard, 0.47.0):** the trading account shows «cost adjustments in the books» = cost of sales booked (CHART `cogs`) − the stock-move cost (a delivery or transfer voided after its stock was sold, imported purchases, manual journals), so it always adds up to the books; a stored report or warning list shows a station-limited user only their stations; December is blocked (`YEAR_CLOSE_OUTDATED`) when the year was closed from the year screen and entries were added after it; a lock left inside a month by the old date box is released by reopening that month (with a reason and a record); a forward move of the old date box names the month that stopped it (all or nothing).
- The old date box (`POST /api/accounting/lock`) accepts only month ends: forward = each month closed with its checks, back = a reopen with `reason`. `year-close {lock:true}` = closing December.
