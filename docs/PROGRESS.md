# PROGRESS — FuelPro
Updated 2026-12-01. No percentages: each line is VERIFIED (code + test), REPORTED, or PLANNED.

## Done
| Area | Status | Evidence |
|---|---|---|
| **0.50.0** gap batch 2: G-20 customer card (kind/region/tax no./notes, kind filter, balances by kind), G-15 accepted rate range + «save anyway», G-16 chart warnings, G-09 group-account statement, G-13 month-end valuation at last purchase price (comparison), G-08 batch statements; migration v23 | VERIFIED (unit 131 + 1 skipped incl. `test/cards.test.js` 5, e2e 17, artifact 126, print-check stmt/receipt clean, compare-dump main vs branch: only the new fields and the 0.49 analytics fix differ, snapshot copy migrated + check-books) | `src/books.js`, `src/ops.js` accountLedger, `src/services.js` customerCard, `public/print-kit.js` statements |
| **0.49.0** UI defects and colours (owner: keep the font): analytics isolation fix (fuels/pumps of other stations/orgs), audit details as words, WhatsApp buttons outlined, one print button, phone title on two lines, chart text legible + empty charts, count totals in the right column, balanced tile rows, consistent decimals and dates, «من … إلى …» ranges, empty tables | VERIFIED (unit 126 + 1 skipped, e2e 16, artifact 121, ui-lint 0, contrast 0/58, fuelpro-ui-critic review of 140 screenshots, before/after screenshots) | `public/app.css`, `public/app.js`, `public/analytics-ui.js`, `src/analytics.js` |
| **0.48.0** review reports (G-11 voided documents, G-12 customer × fuel, G-17 dormant accounts; `src/review-reports.js`, screen `revrep`), trial balance range + balance-only (G-10), sales register entered-by + price (G-06) | VERIFIED (unit 126 + 1 skipped incl. 5 in `test/review-reports.test.js`, e2e 16, artifact 121, `compare-dump.js` main vs branch: all answers equal except the register's new `users`/`prices` lists; ledger-guard 6 findings fixed; typecheck, lint 0, ui-lint 0) | `src/review-reports.js`, `public/review-ui.js`, `public/books-ui.js` |
| **0.47.0** month-end close cycle (ADR-46): `src/close.js` (cycle start, checks, month report with trading account, close/reopen with history, December + year close), migration v22, screen `public/close-ui.js`; old lock routes go through it; KI-26 closed, G-14 done | VERIFIED (unit 121 + 1 skipped incl. 10 in `test/close.test.js` (4 for the ledger-guard findings), e2e 14, artifact 116, typecheck, lint 0, ui-lint 0; snapshot copy: start at 2026-08 locks through 2026-07-31, August checks 73 ms, `check-books` passed) | `src/close.js`, `public/close-ui.js`, `src/db.js` v22 |
| **0.46.0** paper invoice / card number (G-02): `sales.paper_no` (migration v21, 0.44 posting values moved), DUPLICATE_PAPER_NO warning per customer with «save anyway» (owner's choice), audit `duplicate_paper_of`, register search, statement | VERIFIED (unit 109 + 1 skipped incl. 2 new, e2e 13 incl. dialog test, artifact 104, migration on a v20 copy + snapshot copy `check-books` passed) | `src/services.js` `assertPaperNo`, `src/readings.js`, `src/db.js` v21, `public/app.js` `paperCheck` |
| **0.45.0** customer search (G-03): one component `public/party-pick.js` (Arabic-normalised match on name / account no. / phone, recent first, keyboard, top-layer list) in sale, payment, vouchers & journal party, sales register filter, daily posting lines | VERIFIED (unit 107 + 1 skipped, e2e 12 incl. new hamza test, artifact 102, ui-lint 0, screenshots phone + dark) | `public/party-pick.js`, `public/app.js`, `public/books-ui.js`, `public/readings-ui.js`, `public/app.css` |
| **0.44.1** duplicate dictionary keys fixed (shift cash moves, vouchers' box column showed the wrong words; KI-12 closed, `no-dupe-keys` is an error), unused code removed (eslint 29 warnings → 0) | VERIFIED (unit 107 + 1 skipped, e2e 11, artifact 102, typecheck, ui-lint 0) | `public/i18n-erp.js`, `public/bank-ui.js`, `public/books-ui.js`, `eslint.config.js` |
| **0.44.0** meter readings (machine no. + counter, as MACHIN_MOV) and the daily posting per fuel (credit lines + cash rest, as MACHIN_BIL) with the station archive, undo and prints; schema v20 | VERIFIED (readings.test 9 + 107 unit total, ledger-guard findings fixed, e2e 11 incl. the full cycle, ui-shots 24 screens 0 errors / CLS 0 / no sideways, print-check `mread` + `mpost` overflow 0 / split 0, migration on a snapshot copy) | `src/readings.js`, `public/readings-ui.js`, ACCOUNTING-RULES §16, ADR-44 |
| **0.43.2** old-system analysis in the repo (sanitized) + gap list G-01..G-21 vs FuelPro | VERIFIED (docs only; private-name check against the snapshot's parties: 0 real names; no credentials; amounts masked in 3 screenshots) — **nothing implemented, waits for the owner's choice** | `docs/m7-analysis/README.md`, `docs/M7-GAP-ANALYSIS.md` |
| **0.43.1** print without all-empty columns; journal book opens before its data (50–96 ms) | VERIFIED (print-check 15 docs, ui-shots 186 screens p95 145 ms, e2e 10) | `public/print-kit.js` `dropEmptyColumns`, `public/more-ui.js` jbook |
| **0.43 one face & deeper emerald/gold** (ADR-43): Arial (local) → Arimo + Noto Sans Arabic (OFL) everywhere, bold, titles bold-italic; deep emerald / ivory / brushed gold palette (v1 = v2); `public/motion.css` (transform/opacity, ≤ 300 ms, View Transitions, sliding menu mark); M7-style print (ruled cells, dotted rule, account boxes, DD-MM-YYYY) | VERIFIED (ui-lint 0 with 5 new rules, contrast 0/58, ui-shots 248 screens 0 errors / CLS 0, print-check 15 docs: overflow 0, split 0, other fonts 0, page numbers on every A4; e2e 10; gallery baseline) | `docs/UI-AUDIT.md` §8–9, `docs/palette.html`, `public/motion.css` |
| **UI & print quality 0.42.0**: one token set v1/v2 (ui-lint 551 → 0, contrast 19 → 0 failures), phone targets ≥ 44 px (406 → 0), CLS 0, keyboard shortcuts + accessible dialogs + unsaved guard, 40 px tables, motion ≤ 300 ms, vouchers original + copy / 4 signatures / stamp / VOID stamp, print «split» check | VERIFIED (ui-lint, contrast, ui-shots 124 screens ar + en/fr, e2e keyboard test, visual gallery, print-check 15 docs) | `docs/UI-AUDIT.md`, `scripts/ui-lint.js`, `scripts/contrast-check.js`, `scripts/ui-shots.js`, `test-e2e/visual.e2e.test.js` |
| **v2 phase 7** users & sign-in (password + TOTP/recovery codes, sessions, throttling, user management, sign-in history; server cookie sessions, local users on desktop/phone) | VERIFIED (parity on 3 engines incl. PBKDF2 on the bridge, invariants, browser on SQLite and PostgreSQL, local-edition harness; a v1 password signs in to v2 after `--with-logins`) | `v2/tests/scenario-users.ts`, `docs/V2-PHASE7.md` |
| **v2 phase 6** foreign currencies (currencies, dated rates, boxes and vouchers in a currency, revaluation) & year close / reopen | VERIFIED (parity on 3 engines, invariants, browser; on the snapshot copy: migration 17/17 checks, 22/22 reports, revaluation entry and a dollar voucher posted identically on throwaway copies) | `v2/tests/scenario-currency.ts`, `docs/V2-PHASE6.md` |
| **v2 phase 5** financial reports & printing (income statement, balance sheet, cash flow, profit by month, daily report, boxes, collections, meter sheet, letterhead; A4 + receipt print kit) | VERIFIED (parity on 3 engines, invariants, browser + PDFs; every report equal after migration on the demo year and the snapshot copy). Android printing not tried (KI-27) | `v2/tests/parity.test.ts`, `v2/tools/compare-reports.ts`, `docs/V2-PHASE5.md` |
| **v2 phase 4** finance (accounts, expenses, cash moves, vouchers, journals, period lock, trial balance, ledger) | VERIFIED (parity on 3 engines, invariants, browser; migration on the snapshot copy) | `v2/tests/parity.test.ts`, `docs/V2-PHASE4.md` |
| **v2 phase 3** customers, suppliers & collections (payments, supplier payments, statements, ageing) | VERIFIED (parity on 3 engines, invariants, browser) | `v2/tests/parity.test.ts`, `docs/V2-PHASE3.md` |
| **v2 phase 2** stock & deliveries (suppliers, deliveries, counts, transfers, reconciliation) | VERIFIED (parity on 3 engines, invariants, browser) | `v2/tests/parity.test.ts`, `docs/V2-PHASE2.md` |
| **v2 phase 1** (`v2/`): TypeScript core for sales & shifts on SQLite + PostgreSQL + desktop/phone bridge; parity with v1 to the minor unit; migration tool with in-transaction proof; server, Tauri desktop, Capacitor phone editions | VERIFIED (tests + browser + Linux desktop build); phone/Windows built by CI, not yet on a device (KI-23) | `v2/tests/*.test.ts`, `docs/V2-PHASE1.md` |
| Core: orgs, users, stations, fuels, tanks, pumps, meter sales, deliveries, expenses, VAT, void with reason | VERIFIED | `test/api.test.js` |
| Sign-in history + «online now» + sign out everywhere (0.35.0) | VERIFIED | `test/logins.test.js` |
| Roles (7) + station isolation + org isolation | VERIFIED | `erp.test.js` "roles and station access…", `api.test.js` |
| Security: CSRF, login throttle, password reset, TOTP 2FA, sealed secrets | VERIFIED | `api.test.js`, `auth-units.test.js` |
| Stock ledger, weighted average, counts, transfers, reconciliation, monthly count | VERIFIED | `erp.test.js`, `books.test.js` |
| Shifts and cash: open/close/approve/unapprove/reopen, variance posting | VERIFIED | `erp.test.js` |
| Customers & suppliers: credit, limits, statements, ageing, payments | VERIFIED | `erp.test.js`, `api.test.js` |
| Double entry: auto journals, manual journals, reversal, ledger, trial balance, P&L, balance sheet, period lock, integrity check | VERIFIED | `erp.test.js` |
| Account tree, boxes, receipt/payment vouchers | VERIFIED | `books.test.js` |
| Multi-currency boxes, exchange rates, revaluation | VERIFIED | `books.test.js` |
| Fixed assets, straight-line depreciation | VERIFIED | `books.test.js` |
| Sales register, purchase invoices, profit by month, price history, meter sheet | VERIFIED | `books.test.js` |
| Daily station report, box report, collections, journal book | VERIFIED | `reports.test.js` |
| Year close / reopen | VERIFIED | `reports.test.js` |
| Old-system (M7) history 0.8.0: DMP converter; edit copies/approvals/runs/log → audit (journal «سجل القيد», audit filters); users inactive + «تفعيل»; rates → exchange_rates; earlier-year results in «الأرباح الشهرية»; old stock value in «الجرد الشهري». Tried on a copy of the real DB | VERIFIED (code + tests + browser on a copy); **not yet loaded into the live DB** | `m7-history.test.js` |
| Cash-flow statement, direct method (0.7.0): operating / investing / financing, reconciles to the boxes; checked read-only on the real books (reconciled) | VERIFIED | `reports.test.js` "cash-flow statement…" |
| Backups (auto daily + manual, VACUUM INTO, restore) | VERIFIED | `erp.test.js`, `books.test.js` |
| Import of the real M7 year for محطة التميز; balances match except 33807/411005 | REPORTED (checked in earlier sessions with `scripts/reconcile-m7.js`) | — |
| UI: 3 languages, dark mode, PWA, phone layout, emerald/gold identity | REPORTED + browser sweeps | — |
| Column auto-fit + unified print + Dubai font (0.6.1): 39 screens with no overflow in the owner's Chrome | REPORTED (checked 2026-11-22 in the owner's Chrome) | — |
| Speed 0.26.0: compression + ETag, schema v16 covering indexes, N+1 removed (ageing, integrity, party lists, dashboard), faster balances/ledger/integrity, cached formatters, batched table fitting, long lists in parts | VERIFIED (identical answers on the snapshot copy and at 100k journals; numbers in PERFORMANCE.md) | `test/perf.test.js`, `test-e2e/ui.e2e.test.js`, `scripts/compare-dump.js` |
| Fixes 0.26.0: boot race (KI-13), CSP-blocked styles (KI-14), (date,id) paging (KI-15), double submit (KI-16) | VERIFIED | `test/perf.test.js`, e2e tests (the double-submit test fails without the fix: 3 expenses) |
| Concurrency: 20 users, reads + writes + sale retries | VERIFIED: 0 5xx, 0 duplicates, retries answered with the first sale, books balanced | `scripts/stress-api.js` |
| Employees & payroll 0.28.0 (`emp` screen, src/payroll.js, v17) | VERIFIED | `test/payroll.test.js`, e2e «staff & payroll» |
| VPS kit 0.27.0 (`deploy/vps/`, docs/VPS.md), `REGISTRATION` setting, `check-books.js` | VERIFIED in a container with stubbed systemd/ufw/caddy + tests; real server pending (KI-19) | `test/vps.test.js`, VPS.md «ما تم التحقق منه» |
| CI: lint, typecheck, audit, unit + PostgreSQL bridge, e2e, perf report, Artifact | VERIFIED locally; GitHub run pending on the PR | `.github/workflows/test.yml` |
| Windows install/run scripts | VERIFIED (scripts exist and are in use) | `Downloads\start-fuelpro.ps1` |

## Open / not built (PLANNED unless noted)
- Printed output check by the owner (statement, daily report, sales register) — **waiting on the owner**.
- Cloud deployment (Render/Railway configs ready, never deployed).
- Sale discounts; bank reconciliation; nozzles as separate units inside a pump (verified absent: no matches in `src/`).
- Native PDF/Excel export (today: browser print/PDF + CSV).
- Offline sale entry (UI shell works offline, saving needs the server).
- PostgreSQL / multi-server; subscriptions/billing; error monitoring.
- Employees/payroll module: UNKNOWN whether wanted; no code exists.
- Notifications module: only low-stock alerts in the UI (REPORTED); no messaging.
- Remote Git hosting (local repo exists since 2026-11-23, no remote) and tagged releases.

- 0.9.0 VERIFIED (68 tests, browser-checked on a copy): analytics dashboard, Excel export, sale discounts, bank reconciliation. Browser check found and fixed a display-scale bug in bank-ui (amounts shown ×10 on a 3-decimal station); sw cache v24.

- 0.10.0 VERIFIED (69 tests, browser-checked on a copy of the live data): smart alerts + bell; 0.9.2 sidebar keeps its scroll position.

- 0.11.0 VERIFIED: online through Cloudflare quick tunnel on the live laptop (HTTPS 200, HSTS + CSP headers, API 401 without sign-in); proxy test added (70 tests).

- 2026-11-26 — 0.29.0 off-site backup to Google Drive (rclone, daily timer) + status/alert + «download a fresh copy»: VERIFIED with a stub rclone (test/offsite.test.js); real Drive upload PLANNED (owner runs `fuelpro-offsite setup`).
