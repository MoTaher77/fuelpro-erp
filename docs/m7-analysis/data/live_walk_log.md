# Live walk log (read-only) — 2026-11-28 session 3
Rules: open -> look -> exit via Action>Exit or the screen's own Exit/Back. Never press save/execute/post/delete. Screenshots with amounts are not stored.

| # | Screen (button) | Result |
|---|---|---|
| 1 | السندات اليومية (daily vouchers) | Opens an EMPTY "add voucher" form (title bar: "اضافة قيود اليومية"). Fields: entry type, manual no., amount, currency+rate, reference, statement, attachments count, date; lines: account no./name, cost centre, statement, debit, credit, currency, rate, equivalent. Side box: periodic-entry flag, template load, "bring accounts from chart" range. Totals: debit, credit, difference. Buttons: inquiry, new, print, back, "simple entry". |
| 2 | سندات الصندوق (box vouchers) | First shows a chooser dialog: 1 payment, 2 receipt, 3 exit. I chose Exit. Behind it: cash/cheque radio, amount, currency+rate, "currency exchange" flag, box account, template load. |
| 3 | الاستعلام وحذف السندات | Selector: daily / box / invoice vouchers / stores entries / back. I chose Back. |
| 4 | ترحيل السندات | Selector: post daily / box / invoice vouchers / stores orders / back. Opened "post daily": filters all/voucher/day/period, currency, voucher type; list with post checkbox; buttons: post (greyed, nothing pending), show details, clear, back; counters (total / will post / will not post). Left via Action>Exit. |
| 5 | تقارير الحسابات | Report picker with ~45 radio options (daily movement, box daily, balances to date, end-of-day reports, ageing of debts, payroll statement, ...). No report run. Exit button used. |
| 6 | حسابات ختامية (closing accounts) | Opens a closing console. Left: "فحص" check button and a red panel "موانع الإقفال" (closing blockers) listing **"سندات غير مرحلة" = 246**. Centre: table debit/account/credit, button "تقييم المخزون", "الى تاريخ". Right: scope (all/main/sub accounts), "تقييم الارصدة", "تسوية الحسابات", closing kind (daily / period / year — year selected), execution kind (trading / profit&loss / balance sheet — balance sheet selected). Buttons: show, execute (GREYED because of blockers), print balance sheet, exit, "archive/print closings/cancel closing", "compare periods". Bottom: "ميزانية صحيحة" check = 0.00. Left via Action>Exit; nothing executed. |
| 7 | تهيئة الحسابات | Selector: currencies, voucher types, banks, boxes, periodic vouchers, Excel templates, back. |
| 8 | ... الصناديق | 3 boxes (general / dollar / saudi riyal), chart account nos. 121001-121003, columns: no., name, English name, chart account, currency, symbol, employee, date added, active. Buttons: add, save, print, delete, exit. |
| 9 | ... انواع السندات | Live copy of BON_KIN (types 0-13+ visible: currency change, payment, receipt, purchase bill, sales bill, returns, services, opening, cheque collection, auto, daily, salary, depreciation ...). Buttons add/save/delete/print/exit. |

## New business rules confirmed from the live system
- BR-A: Year closing is blocked while unposted vouchers exist (246 at 2026-11-28); the screen shows them as "closing blockers" and greys out Execute.
- BR-B: Closing kinds = daily / period / year; execution kinds = trading, profit&loss, balance sheet (order matters: trading -> P&L -> balance sheet; see CHK_DAT_F1 LA_CL1..3).
- BR-C: Posting is done per voucher family (daily, box, invoice vouchers, stores orders) from separate screens; posting list supports checkbox selection, select all / clear, details drill-down.
- BR-D: Inquiry/delete is also split per family (daily / box / invoices / stores entries).

## Session 3b (2026-11-28 ~03:30-03:40 pm) — Invoices / Stores / Settings
| # | Screen | Findings |
|---|---|---|
| 10 | فواتير المبيعات (opens empty) | Header: no., payment kind (cash / cheque / credit / pending), "final save" checkbox, date, box, customer no., store, salesperson (المندوب), currency+rate, statement, reference, "bring from sales requests", item search, commission/expenses box, "pay in another currency", barcode options ("available only", "count same item twice"). Lines: group, item, name, unit, store, price (+discount, +free flag), qty, expiry, total. Footer: general discount %, special discount, free-qty discount, tax, net; customer balance in other currencies; last purchase price, min/max/last price, stock per store, reserved qty, qty in sales requests; stock check button. |
| 11 | فواتير المشتريات | Same layout as sales plus supplier fields, price-update and distribution of costs ("التكاليف على الاصناف"). |
| 12 | العملاء | List with filters (number/name/type/status, 4 hierarchy levels), columns: customer no. (6 digits), name, type, rank, address, account no. (1230xxx), area, credit limit, active. Detail: payment method, price list, phone, tax no., points, sales ceiling, notes. Buttons: types, areas, add/edit/delete/print/details. No customer data copied. |
| 13 | تقارير الفواتير | ~40-report picker (sales/purchases by period, employee, customer, supplier, item, profit, ageing, instalments, print-shop work orders). |
| 14 | ملحقات الفواتير | Previous-years tools: search invoice, sales returns, purchase returns, inquiry, statistics. |
| 15 | نظام التقسيط | 9-item menu: enter instalments, edit/delete, settle, cancel settlement, post/unpost, reports, collectors/agents, inquiry, back. |
| 16 | الصرف المخزني | Empty issue form: final-save, cost price, print price, "issue to branch", "bring quantities from a purchase or supply", lines group/item/unit/store/qty/price/expiry. |
| 17 | الجرد | Menu: auto stocktake, auto stocktake for branches, change expiry date, stores stocktake, post/inquire stocktake, mobile stocktake, enter damaged items. |
| 18 | الحسابات الرئيسية (SYS_SET live) | 4 panels: parent accounts for all screens (customers 123, suppliers 221?, boxes 121, banks 122, stores 124, opening/closing stock 128001/128002 ...), intermediate accounts for the invoice system (cash/credit purchases 31101/31102, cash/credit sales 411001/411002, returns 31205/411003, service sales 41301/41302, ...), for the stores system (stock adjustment 33805, shortage 41... etc.), and misc accounts (cheques 128003, currency exchange 41202, P&L 21301...). Matches control_accounts.csv. |
| 19 | السنة المحاسبية | Year table: 7 years; current year 2026 active; columns start/end, trading-closing date, P&L-closing date, balance-closing date, accounts carry-over status, stock carry-over status. 2026 closings executed up to 2026-09-30 for all three. Red box "موانع الاقفال": 246 unposted vouchers. Buttons: create new year, carry accounts, carry stock, close active & activate new, reopen closed, activate new. Nothing pressed. |
| 20 | مسلسل الادخالات | Series table (matches SYS_REF): code, format (ENT), year (2010 = no yearly reset), length 9, last number cash / credit, include-in-sequence checkbox; buttons save, maintenance, exit, "assign auto series". Nothing pressed. |

### Rules confirmed
- BR-E: Numbering is a single running series per voucher family, not reset yearly (year field fixed at 2010).
- BR-F: Closing dates are tracked per closing kind on the year record (LA_CL1..3 in export): trading -> P&L -> balance sheet, executed monthly in 2026 (last 2026-09-30).
- BR-G: Sales invoices carry payment kind (cash / cheque / credit / pending), "final save" vs temporary, salesperson, per-line discount and "free" quantity; permissions 84,91,92,93 gate credit sale, price change, discount, free qty.
- BR-H: Customers have credit limit, sales ceiling, payment method, price list, points; limit is shown as 0.000 for most (not enforced by default).
