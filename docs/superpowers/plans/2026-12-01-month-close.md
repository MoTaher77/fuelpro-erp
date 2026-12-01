# Month-end and year-end close cycle — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an organised close cycle — pre-close checks, month report, close with history, reasoned reopen, December with the year-close entry, starting at a month the owner picks.

**Architecture:** one new server module `src/close.js` on top of the existing org-wide `orgs.locked_through` (the only thing `L.assertOpen` reads) plus a history table `period_closes`; the month report is assembled from existing report functions and one new trading-account query; one new screen `public/close-ui.js`.

**Tech Stack:** Node ≥ 22.5, `node:sqlite`, vanilla JS SPA, `node:test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-month-close-design.md`

## Global Constraints
- CLAUDE.md §4 invariants; no change to how any document is booked; `L.assertOpen` unchanged.
- Money integers; one `tx()` per close / reopen / cycle start (history row + `locked_through` + journals + audit together).
- Never cache balances (ADR-23): `report_json` is a frozen record only; screens compute live.
- «Today» = `S.tzToday(station.timezone)` (KI-26), never `new Date().toISOString()`.
- Close needs `period.lock`; reopen, cycle start and closing December need `period.lock` + owner/admin (`auth.ORG_WIDE`).
- Front end: i18n `[ar,en,fr]` in `public/i18n-erp.js`, no Arabic literals in code (ui-lint), bump `CACHE` in `public/sw.js`, add the file to `public/index.html`, `public/sw.js` SHELL and `web/build.js` appFiles.
- `src/close.js` must stay engine-neutral (Artifact edition bundles `src/`).

## Review Focus
1. Two people closing the same month at once → the second gets `ALREADY_CLOSED`, one history row (partial UNIQUE index).
2. State changes between preview and close (a draft added) → checks re-run inside the close transaction and refuse.
3. Reopening an earlier month while December of that year is closed → year-close entries reversed in the same transaction.
4. A month with no activity at all → closes with empty report sections, no error.
5. The legacy `POST /api/accounting/lock` with a non-month-end date or a backward date without reason → refused with a code, never a silent lock move.

---

### Task 1: history table, cycle start, close, reopen (server)

**Files:** Create `src/close.js`; modify `src/db.js` (migration v22), `src/server.js` (routes), `src/ops.js` (`lockPeriod` delegates + KI-26), `src/reports.js` (`yearClose` `lock` delegates); Test `test/close.test.js`.

**Interfaces — Produces (`src/close.js`):**
- `monthEnd(month: 'YYYY-MM') -> 'YYYY-MM-DD'`, `nextToClose(db, orgId) -> 'YYYY-MM' | null`
- `checks(db, user, month) -> { blockers: Item[], warnings: Item[] }`, `Item = { code, station_id, station_name, count, detail, link }`
- `state(db, user, q:{month?}) -> { month, locked_through, next_month, started: bool, checks, can_close, report }` (GET)
- `startCycle(db, user, b:{month, reason?}) -> { locked_through, months: string[] }`
- `closeMonth(db, user, b:{month, accept_warnings: true}) -> { month, locked_through, warnings }`
- `reopenMonth(db, user, b:{month, reason}) -> { reopened: string[], locked_through }`
- `history(db, user) -> Row[]`
- Error codes: `CYCLE_NOT_STARTED`, `CYCLE_ALREADY_STARTED`, `MONTH_NOT_ENDED`, `MONTH_OUT_OF_ORDER`, `ALREADY_CLOSED`, `CLOSE_BLOCKED` (409, details `{blockers}`), `WARNINGS_NOT_ACCEPTED`, `NOT_CLOSED`, `VALIDATION` (reason 3–200).
- Routes: `GET /api/accounting/close`, `POST /api/accounting/close`, `POST /api/accounting/close/start`, `POST /api/accounting/reopen`, `GET /api/accounting/closes`.

- [ ] Migration v22: `period_closes(id, org_id, month, kind CHECK IN('cycle','before_cycle'), status CHECK IN('closed','reopened'), closed_by NULL, closed_at, checks_json, warnings_json, report_json, reopened_by, reopened_at, reopen_reason)`; `CREATE UNIQUE INDEX period_closes_one ON period_closes(org_id, month) WHERE status='closed'`; `after:` for each org with `locked_through`, insert `before_cycle` rows for every month from the first journal's month to the last whole month ≤ `locked_through` (closed_by NULL).
- [ ] Tests (fail first): `cycle start marks earlier months and locks through the previous month end`; `months close in order and only after they end (station date, Asia/Aden near midnight)`; `each blocker refuses with CLOSE_BLOCKED: draft journal, open shift, closed-not-approved shift, pending readings`; `warnings (negative box) need accept_warnings and are stored`; `reopen needs owner/admin and a reason, cascades to later months, moves locked_through back`; `two closes of the same month: one row`; `legacy POST /accounting/lock: month end only, forward = close each month with checks, backward = reopen with reason`.
- [ ] Implement; run `node --test test/close.test.js` → all pass; `npm test` green; commit.

### Task 2: month report

**Files:** modify `src/close.js` (`monthReport`), Test `test/close.test.js`.
**Interfaces — Produces:** `monthReport(db, user, month) -> { month, from, to, stations:[{station_id, name, currency, cur_dec, trading:[{fuel_id, fuel_name, open_ml, open_value, purchases_ml, purchases_value, transfers_ml, transfers_value, counts_ml, counts_value, voids_ml, voids_value, close_ml, close_value, cost_of_sales, sales_ml, sales_amount, gross_profit}], income, income_ytd, balance, boxes, parties:{customers:{opening,debit,credit,closing}, suppliers:{…}} }] }` — trading from `stock_moves` by `kind` joined to tanks→fuel; income/balance/boxes = `O.incomeStatement` / `O.balanceSheet` / `R.boxReport` with `station_id`.
- [ ] Test `trading account: cost of sales = journal COGS of the month; gross profit = income statement gross profit` on a station with a delivery, sales, a count and a void; `an empty month gives zero rows, no error`.
- [ ] Implement; `state()` includes `report`; `closeMonth` stores it in `report_json`; tests green; commit.

### Task 3: December and the year

**Files:** modify `src/close.js`, `src/reports.js`; Test `test/close.test.js`.
- [ ] Tests: `closing December needs owner/admin and posts the year-close entries in the same transaction`; `if the year was already closed from the year screen, December does not post again`; `reopening November with December closed reverses the year-close entries`; `yearClose with lock:true goes through closeMonth`.
- [ ] Implement using the existing `yearState`/posting code from `src/reports.js` (export an inner `postYearClose(db, user, year)` used by both); commit.

### Task 4: screen «الإقفال الشهري»

**Files:** create `public/close-ui.js` (`F.VIEWS.close`); modify `public/app.js` (NAV under accounting, icon), `public/i18n-erp.js`, `public/erp.js` (replace the lock date box with a link), `public/more-ui.js` (year screen links to the month screen; its close calls the new path), `public/index.html`, `public/sw.js`, `web/build.js`; Test `test-e2e/ui.e2e.test.js`.
- [ ] Screen: cycle-start card when not started (month picker defaults to 2026-08 only as a placeholder: the next month after the first journal); month picker = next month to close; checks list (✖/⚠ with count, station, link); report tabs (trading, income, balance, boxes, parties) printed with `F.printDoc` (letterhead, signatures preparer / accountant / manager); close button disabled while blockers; history table with reopen (askReason).
- [ ] e2e: `month close: start the cycle, see a blocker, fix it, close, print the report, reopen with a reason` on demo data; screen in the all-screens test has no unlabelled box.
- [ ] Screenshots at 390 px and 1280 px dark; ui-lint 0; commit.

### Task 5: docs, review, release
- [ ] ACCOUNTING-RULES (new § «Month-end close»), API-REFERENCE, KNOWN-ISSUES (KI-26 closed; G-14 done), M7-GAP-ANALYSIS, CHANGELOG 0.47.0, package.json, PROGRESS, NEXT-TASK, SESSION-HISTORY, CLAUDE.md (user_version 22, CACHE).
- [ ] `fuelpro-ledger-guard` review of the branch; fix findings with tests; full suites (unit, e2e, artifact, typecheck, lint, ui-lint); migration on a snapshot copy + `check-books`; PR.
