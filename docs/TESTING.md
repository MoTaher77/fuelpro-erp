# TESTING — FuelPro

## Commands (VERIFIED 2026-11-24)
| Command | What | Result |
|---|---|---|
| `npm test` | `node --test test/*.test.js` — real HTTP server on a random port, in-memory SQLite per test | **239 pass, 1 skipped (PostgreSQL, needs `FUELPRO_TEST_PG`), 0 fail** (2026-12-07), ~26 s in the cloud container. Until 0.62.1 it took ~135 s: `test/waweb.test.js` kept the process open for 121 s after its tests because `within()` in `src/waweb.js` never cancelled its 120 s timer (KI-47, fixed; three tests in that file count the live timers with `process.getActiveResourcesInfo()`) |
| `npm run test:e2e` | `test-e2e/*.test.js` — Playwright + Chromium on a freshly seeded **demo** DB (120 days) | **24 pass + 1 skipped** (the design-system gallery baseline: another Chromium build), ~75 s (2026-12-07) |
| `npm run test:artifact` | the whole suite on sql.js (the Artifact page engine), file backups excluded | **230 pass, 5 skipped**, ~45 s (2026-12-07; the skips are what sql.js cannot do: file backups, the PostgreSQL case, the page engine's missing `synchronous` setting) |
| `npm run lint` | eslint (errors fail CI) | 0 errors |
| `npm run typecheck` | `tsc` on files that start with `// @ts-check` (money, validate, errors, bench/stress scripts) | 0 errors |
| `npm audit --omit=dev --audit-level=high` | runtime dependencies | 0 vulnerabilities |
| `node scripts/stress-api.js --db <demo copy> --password <pw>` | 20 concurrent users, reads + writes + sale retries, then checks the books | PASS (see PERFORMANCE.md) |
| `node scripts/check-books.js <db>` | read-only: SQLite integrity + the books' self-check for every organisation | used by `fuelpro-update` / `fuelpro-restore` |
| `node scripts/bench-api.js` / `bench-pages.js` / `compare-dump.js` | speed + "same answers" proof | see [PERFORMANCE.md](PERFORMANCE.md) |

CI (`.github/workflows/test.yml`): `test` (lint, typecheck, audit, unit + PostgreSQL bridge tests), `e2e` (Playwright), `perf` (seeded 365-day demo → API + page report as a build artifact, informative), `artifact` (sql.js suite + bundle).

## Suites
| File | Covers |
|---|---|
| `test/api.test.js` | register/login, meter sales, stock limits, idempotent `client_id`, VAT, void, cashier limits, org isolation, credit/overpayment, deliveries, stock count, summary, throttling, CSRF, validation, statements, password change/reset, 2FA |
| `test/erp.test.js` | balanced journals + weighted average, void reversal + append-only, stock count, transfers, shifts, suppliers/ageing/credit limit, manual journals + period lock, roles, parallel duplicates, v2→v3 upgrade, backup restore |
| `test/books.test.js` | account tree/boxes, vouchers, manual journal rules, meter sheet, price history, sales register/purchases/profit by month, FX boxes + revaluation, fixed assets, monthly stock, backups API |
| `test/reports.test.js` | daily/box/collections agree with the day's operations; year close + reopen + statements + integrity |
| `test/perf.test.js` | 0.26: brotli/gzip + ETag/304 for app files, content-hashed `?v=` URLs (immutable), gzip for big API answers, journal paging in (date, id) order (back-dated entries not skipped) |
| `test/speed.test.js` | v15 index + planner statistics |
| `test/payroll.test.js` | 0.28: advance → payroll (allowances, deductions, recovery) → payment; balances = GL; shift cash; overpay / duplicate month / paid payroll / recovered advance refused; voids reverse exactly; isolation 404; cashier 403; no manual journal on 1160/2200; carry-over of per-employee accounts + undo + re-carry without duplicates |
| `test/throttle.test.js` | 0.61.2 (ADR-57): `ipKey` (IPv4, mapped, /64); a lock survives a flood of other keys; reset limits survive one; failures older than the window are forgotten; over HTTP: an address trying many e-mails is refused after 30 and costs no hash (counted), another address is unaffected, a success does not refill the budget, 5 wrong for one e-mail still lock the pair |
| `test/read-gates.test.js` | 0.61.2 (ADR-57): a cashier gets 403 on employees, advances, payroll runs, employee statements, suppliers and their statements; manager / accountant / supervisor / viewer still read them; another organisation 404; per-user grants (`payroll.pay`, `supplier.pay`) open their own pages only; **0.62.0 (ADR-59, KI-41)** the same for the delivery, expense and cash-box lists: cashier 403 with no figure in the refusal, the role matrix (manager / accountant / supervisor / viewer / cashier), the box and daily reports still answer `report.read` holders who may not open the vouchers screen, each per-user grant opens exactly one list, another organisation 404 (4 tests; they fail on the old code) |
| `test/idempotency.test.js` | 0.62.0 (ADR-58, KI-39): the ten money documents are made ONCE per `client_id` — for each kind the same key + same body returns the first answer (`duplicate`, 200) with no second document, journal, stock move or audit line, and the WhatsApp/Telegram message is queued once; another body / kind / user → 409 `IDEMPOTENCY_KEY_CONFLICT`; who may not create the document gets 403 before any lookup; a key belongs to one station; `client_id` must be 8–64 characters; a refused attempt leaves no key; keys are forgotten after 60 days; the books balance and the integrity self-check is green; migration v30 on a v29 database; without `client_id` nothing changes (22 tests) |
| `test/reqlog.test.js` | 0.62.0 (ADR-58, KI-40): `X-Request-Id` (own id kept when sane, else generated); one JSON line per write / failure / slow answer and none for a fast read; route pattern only — no body, query, name, amount or password; the database rule behind a CONSTRAINT 409; the address only on 401/403/429; `REQUEST_LOG=all|off`; raw-socket requests that used to end the server (`GET //[`, `GET http://[::1/…`) answer 400, a bad `%` 400, `Origin: null` 403, and the server answers the next request (8 tests) |
| `test/dbsync.test.js` | 0.62.0 (ADR-59, KI-42): `synchronous` is FULL by default; `DB_SYNC=normal` (any case) or the argument gives NORMAL; a typo, an empty value or «off» is never weaker than FULL; WAL, foreign keys, busy timeout and every migration are unchanged (4 tests; skipped on the page engine, which has no such setting) |
| `test/offsite.test.js` | 0.29: `deploy/vps/offsite.sh` against a stub rclone (valid gzip'd SQLite copy uploaded + size-verified; failing upload keeps the last success time; retention keeps young + 1st-of-month copies; token paste with text around it; app status states + alert, owner only) |
| `test/i18n.test.js` | every audit action has an ar/en/fr label |
| `test/vps.test.js` | 0.27: `REGISTRATION=first` (first organisation only, then 403 `REGISTRATION_CLOSED`), `closed`, `open`; `/api/health` tells the sign-in page; 0.57.0 deploy scripts are valid bash and the engine step is wired; **0.62.0 (KI-42)** the Caddyfile lets through exactly the routes whose server limit (`maxBody`) is above the general 2 MB and covers the largest, the two matchers are one rule, and `fuelpro-update` says so when the live Caddyfile is the old single-limit one without stopping the update (3 tests; the first two fail on the old Caddyfile) |
| others | money, auth units, alerts, discounts + bank reconciliation, M7 history, xlsx, proxy, backup mirror, PostgreSQL bridge, Artifact runtime |
| `test-e2e/ui.e2e.test.js` | every menu screen at 1366 px and 390 px without script errors; long statement / journal book / journal list in parts with «show all»; Excel export expands first; compressed app files + 304 on reload; a triple-submitted expense is saved once; staff & payroll flow; a dropped connection: reads retried, a failed save shows a message beside the button and is not re-sent; form errors under the field + spinner while saving (0.30); a lost reply and a second «save» post the payment ONCE — the screen keeps one key per save (0.62.0, ADR-58); **0.63 (ADR-60):** quick jump (Ctrl+K: arrows, a screen by its French name, a customer typed without hamza → Enter opens the statement, suppliers incl. one added since the last opening, Esc), the first Tab is the skip link, a screen opened from the menu puts the focus on its title, the vouchers' empty state leads to the form, the offline strip comes and goes with `setOffline`, and at 390 px: the bottom bar's «بحث» opens the palette at the top, each day's bar is its sales' share of the week's best day (±2 px), a customer card is headed by the name with no counter line; at 901–1440 px in ar / en / fr every screen title fits whole in the title bar, no tool of the bar wraps, and what left the bar (light/dark, Excel, preferences, the account) is in the side menu |

## Financial correctness — what a new accounting change must test
Balanced journal per operation · exact reversal on void · stock value = account 1200 · customers = 1100 · suppliers = 2010 ·
trial balance balances · `GET /api/accounting/integrity` all green. Copy the pattern from `test/erp.test.js`.
For a query rewrite: `scripts/compare-dump.js` before/after on the snapshot copy must print **all responses identical**.

## Not testable from the cloud
- **Print preview** and the Dubai font (Windows only): the owner's printouts are the acceptance test (KI-07).

## Known failures
None as of 2026-11-24.
