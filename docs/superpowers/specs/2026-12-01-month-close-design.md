# Design — Month-end and year-end close as one organised cycle (FuelPro v1)

Status: **for the owner's approval** (2026-12-01; builder check done, starting month answered). Labels: **[OWNER]** decided by the owner · **[REC]** Claude's call · **[VERIFIED]** read in the code.

## 1. Intent
The owner wants monthly and yearly closing «to work professionally»: an organised close cycle with a report of the month [OWNER], the way modern ERPs do it, instead of today's single «locked through» date. The accountant must see what stops a month from closing, fix it from the same screen, close it with a record of who and when, keep the month's report, and reopen only with a written reason.

## 2. Today [VERIFIED]
- Period lock = one date per organisation, `orgs.locked_through` (`src/db.js:138`); `L.assertOpen` (`src/ledger.js:58`) refuses any posting dated on or before it, and is called in every writing path (sales, vouchers, journals, shifts, payroll, readings, postings…). `O.lockPeriod` (`src/ops.js:593`) only checks draft journals; reopening (moving the date back) needs owner/admin but no reason; the «today» check uses UTC (KI-26). UI: a date box in the journals screen (`public/erp.js:227`).
- Year close (`src/reports.js:142`): preview per station, one `source='year_close'` journal per station dated 31 Dec into retained earnings, optional lock, reopen by `reverseSource` with a reason. Only drafts are checked (G-14 open). UI in `public/more-ui.js:254`.
- Old system (docs/m7-analysis/18): three closing entries per month (trading → P&L → balance sheet), FX revaluation, deletion on reopen; year blockers = unposted vouchers, entries after the year end, other users signed in. The accountant closed September on 17–25 October.

## 3. Goals, non-goals, anti-goals
- Goals: a «الإقفال الشهري» screen with pre-close checks, the month report, close, history and reasoned reopen; December's close includes the year-close entry; KI-26 fixed.
- Non-goals: monthly closing journal entries (the owner chose the cycle, not M7's entries); closing per station [OWNER: approach A]; changing how any document is booked.
- Anti-goals: any change to `L.assertOpen`'s meaning or to a balance; a month closed while a blocker exists; a reopen without a reason or without a trace; a «month report» whose figures differ from the existing reports for the same dates.

## 4. Approaches
| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Organisation-wide, months in order, history table on top of `locked_through` | Every writing path unchanged; one lock for all stations | **Chosen by the owner** |
| B | Independent close per station | Changes the lock check in 20+ writing paths; org-wide reports mix closed and open stations | Rejected |
| C | Monthly closing entries like M7 | Duplicates what perpetual stock and per-sale COGS already give; reopen = more reversals | Rejected (owner chose the cycle) |

## 5. Design
### 5.1 Data (migration v22, additive) [REC]
`period_closes(id, org_id, month TEXT 'YYYY-MM', status 'closed'|'reopened', kind 'cycle'|'before_cycle', closed_by, closed_at, checks_json, warnings_json, report_json, reopened_by, reopened_at, reopen_reason)`, index `(org_id, month)`; at most one row with `status='closed'` per (org, month) (partial UNIQUE index).
- `orgs.locked_through` stays the single source of truth for `assertOpen`. Closing month M sets it to M's last day; reopening M sets it to the last day of M−1 (or NULL) and marks every later closed row `reopened` with the same reason.
- `report_json` = the month report as it stood at close (a frozen copy for the record, never used as a source of balances: ADR-23 forbids caching balances, and every screen keeps computing live). Printing the closed month shows the live report and, if it differs from the frozen one, a line «changed since close» (it can only change after a reopen).
- Existing data: on migration, if `locked_through` is set, one `closed` row per month from the first month with a journal up to `locked_through`'s month, with `closed_by` NULL and a note «before 0.47» (no checks, no report). If `locked_through` is not a month end, those rows stop at the previous month and the lock date is kept as it is.

### 5.2 Order and rules [REC unless marked]
- Months close in order: the month to close is the one after the last closed month; the first ever is the month of the first posted journal.
- A month can close only after it has ended, with the station's own date (`tzToday(station.timezone)`; KI-26 fix — the same fix goes into `O.lockPeriod`).
- Reopen: owner/admin only (as today), written reason 3–200 chars, only the **latest** closed month can be reopened directly; reopening an earlier month asks for confirmation and reopens all later ones with it. Audit `period.close` / `period.reopen`.
- Permission `period.lock` (existing) for close; reopen = `period.lock` + owner/admin.
- **Every other way of moving the lock goes through the same rules [REC, builder check]:** `POST /api/accounting/lock` stays for compatibility but only accepts a month end; moving forward closes each month in turn with the same checks (refused on the first blocker), moving back is a reopen and needs `reason`. The date box in the journals screen is replaced by a link to the new screen. `yearClose({lock:true})` closes December through the same path. No path can set `locked_through` without a history row.

### 5.3 Pre-close checks (per station, for dates ≤ month end) — ✖ blocker / ⚠ warning
| Check | Level | Source |
|---|---|---|
| Draft journals | ✖ | `journals.status='draft'` (as today) |
| Shift not closed (`open`) or closed but not approved | ✖ | `shifts` |
| Meter readings not posted (`PENDING`) | ✖ | `src/readings.js` |
| Books self-check (`O.integrity`) fails | ✖ | `src/ops.js:606` |
| Earlier month still open | ✖ | `period_closes` |
| Box / bank with a negative balance at month end | ⚠ [OWNER] | boxes report |
| FX revaluation not posted for the month though foreign-currency accounts exist | ⚠ | `B.revaluation` diff ≠ 0 at month end |
| Depreciation not run for the month though fixed assets exist | ⚠ | `journals.source='depreciation'`, ref = month |
| Payroll not posted for the month though employees exist | ⚠ | `src/payroll.js` |
| Tank below zero / stock count older than the month | ⚠ | `tanks`, stock counts |
Each line names the station, the count and a link to the screen that fixes it. Warnings accepted at close are stored in `warnings_json`. Checks run read-only and again inside the close transaction (state may change between preview and close).

### 5.4 The month report (one document, screen + print + PDF)
Built only from existing report functions over the month's dates, per station and org total:
1. **Trading account (متاجرة)** per fuel, the M7 layout so the owner can compare with the old system: opening stock (qty, value) + purchases ± transfers ± stock-count gains/losses (own lines) − closing stock = cost of sales; sales; gross profit. Built from `stock_moves` by kind over the month [REC, builder check]; with every move kind on its own line, this cost of sales equals the per-sale COGS in the journals, and the test proves it.
2. **Income statement** for the month and year-to-date (`O.incomeStatement`).
3. **Balance sheet** at month end (`O.balanceSheet`).
4. **Boxes and banks** opening / in / out / closing (`R.boxReport`).
5. **Customers and suppliers**: opening, movement, closing totals (no names on the summary page; detail optional).
6. The checks with their result and the accepted warnings; letterhead, page numbers, signatures (preparer / accountant / manager), through `F.printDoc` like other documents.
Proof: each section's totals equal the same report called directly for the same dates (test).

### 5.5 Year end
- **Closing December needs owner/admin** (it posts the year-close entries, as `yearClose` does today) [REC, builder check]. If the year was already closed from the year screen, December's close does not post again. Reopening any month at or before a closed December (directly or by cascade) also reverses that year's close entries, in the same transaction and with the same reason.
- Closing December runs the month checks plus the year blockers: entries dated after 31 Dec in a closed year are impossible by the lock; **entries dated after the year end that exist while closing** are listed (⚠, they belong to the next year); the year-close preview (existing `yearState`) is shown; one button «إقفال ديسمبر والسنة» posts the existing year-close entries and closes December in one transaction.
- Reopening December reverses the year-close entries (existing `yearReopen`) and reopens the month in one transaction, same reason.
- The year screen in `more-ui.js` stays as the year view (preview, history) and links to the month screen.

### 5.6 API [REC]
`GET /api/accounting/close?month=YYYY-MM` → checks, report, state; `POST /api/accounting/close {month, accept_warnings:true}` → 201; `POST /api/accounting/reopen {month, reason}`; `GET /api/accounting/closes` → history. Errors: `CLOSE_BLOCKED` (409, the blockers), `MONTH_NOT_ENDED`, `MONTH_OUT_OF_ORDER`, `NOT_CLOSED`, `REASON_REQUIRED`.

### 5.7 Screen
New view «الإقفال الشهري» (`F.VIEWS.close`, NAV under accounting, i18n ar/en/fr, icon): month picker (defaults to the next month to close), checks list with fix links, report tabs with print/PDF, close button enabled when no ✖, history table with reopen. Layout as agreed in conversation (sketch in the 2026-12-01 session).

### 5.8 Starting point [OWNER: August 2026]
The real books have no lock yet, journals start in 2026-01 (imported), and 13 fixed assets have no depreciation journal. **The owner chose to start the cycle at August 2026.**
- One-time action «بدء دورة الإقفال» (owner/admin, reason optional, only while no `closed` row exists): pick the first month of the cycle (August 2026 for the real station). Every month before it with a journal gets a row `status='closed'`, `kind='before_cycle'`, `closed_by` = the person who started the cycle, no checks and no report; `locked_through` becomes the last day of the month before (2026-07-31). Audit `period.cycle_start`.
- It is done by the owner in the app on the live data; the code ships the action, never the data change (CLAUDE.md §5). The migration only adds the table (plus the rows described in 5.1 when a lock already exists, which is not the case on the real books).
- From August on, every month closes with the full checks; the depreciation warning will show until depreciation is run for those months (it is a warning, not a blocker).
- Reopening a `before_cycle` month is allowed like any other (owner/admin + reason) and cascades the same way.

## 6. Tests
Unit: order, not-ended, each blocker, warnings stored, close sets `locked_through`, reopen with reason clears later months and restores the date, December + year entry in one tx and its reopen, migration rows for an existing lock, KI-26 near midnight in Aden, report totals = existing reports. e2e: close a month on demo data, print the report, reopen.

## 7. Left to the builder
Exact SQL of the checks, report section layout within the print kit rules, file split (`src/close.js` server, `public/close-ui.js` screen), i18n wording.
