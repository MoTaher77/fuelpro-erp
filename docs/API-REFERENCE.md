# API-REFERENCE — FuelPro
Generated from `src/server.js` on 2026-11-23 (124 routes). VERIFIED route list; request/response shapes are summarised, not exhaustive — read the handler for the exact fields.

## Conventions (VERIFIED in `src/server.js`)
- JSON only. Writes need `Content-Type: application/json` and a same-origin `Origin` (CSRF). Session cookie `sid` (HttpOnly, SameSite=Strict, 7 days).
- All routes need a session unless marked **public**.
- Errors: `{ "error": { "code", "message", "details"? } }` with HTTP status from `HttpError`; DB constraint → 409 `CONSTRAINT`; unknown → 500 `INTERNAL`.
- `:sid` = station id; the station must be in the user's scope or the reply is 404. Permission failures → 403 `FORBIDDEN`.
- Money in replies = integer minor units; quantities in ml; prices `*_e4`. The UI formats them (`money()` in `app.js`).
- Lists accept paging/date filters (`from`, `to`, `limit`, `before` …) via `pageArgs`/`resolveDate` in `services.js` — exact names per handler.
- Sales use an idempotency key `client_id` (unique per station): retrying the same POST returns the same sale.
- **0.62.0 (ADR-58): ten more POST routes take the same optional `client_id`** (8–64 characters, unique per station): `…/deliveries`, `…/adjustments`, `…/expenses`, `…/payments`, `…/transfers`, `…/cash-moves`, `…/supplier-payments`, `…/vouchers`, `…/employee-moves`, `…/payroll`. The same key with the same body returns the first answer again with `duplicate: true` and status **200** (a new document is 201) — no second journal, stock move, audit line or WhatsApp message; the same key with another body, route or user → 409 `IDEMPOTENCY_KEY_CONFLICT`. Permission and station scope are checked before the key is looked up. A failed attempt leaves no key. Without `client_id` nothing changes. Keys are kept 60 days.
- **0.62.0: every reply carries `X-Request-Id`** (the caller's own when it is 8–64 characters of letters, digits, `.`, `_`, `-`; else a generated 16-hex-digit id). A 500 (`INTERNAL`) and a database-rule 409 (`CONSTRAINT`) also carry `request_id` in the error body. A request target that is not a URL, or a `%` in a route parameter that does not decode, → 400 `BAD_REQUEST` (before 0.62.0 the first ended the whole process); an `Origin` that is not a URL is cross-origin → 403.
- **0.62.0 (ADR-59, KI-41) read permissions that follow the screens:** `GET …/deliveries` needs one of `delivery.create` | `adjust.create` | `report.read`; `GET …/expenses` needs `expense.create`; `GET /api/boxes` needs `journal.read` | `voucher.create` (the reports that list the boxes for themselves keep `report.read`). `GET …/transfers`, `…/stock/moves` and `…/stock/reconciliation` still need plain `read` (their screen, «الخزانات», opens for every role: KI-43).
- Body limits: 1 MB by default; 30 MB for `…/wa/document` and `…/tg/document`, 16 MB (unpacked) for `…/wa/render` and `…/tg/render`. In front of the server Caddy lets exactly those four routes through up to 32 MB and every other route up to 2 MB (`deploy/vps/Caddyfile`, kept in step by `test/vps.test.js`).
- 0.26: `limit` (≤ 200) + `before_id` page **in the list's own order**. Journals, vouchers and expenses are ordered by (business_date DESC, id DESC): the next page starts after the `before_id` row in that order (earlier versions used `id < before_id`, which skipped back-dated entries).
- 0.28 employees & payroll (perms `payroll.manage`, `payroll.pay`; reads need one of `payroll.manage` / `payroll.pay` / `report.read` since 0.61.2): `GET|POST /api/stations/:sid/employees` (`?all=1` = with inactive; each row has derived `advance` and `payable`), `PATCH …/employees/:id`, `GET …/employees/:id/statement?from&to`, `GET|POST …/employee-moves` (`kind` advance | salary_pay, `method` cash | bank), `POST …/employee-moves/:id/void {reason}`, `GET …/payroll/draft?month=YYYY-MM`, `GET|POST …/payroll` (`{month, lines:[{employee_id, base, allowances, deductions, recovered, note}]}`), `GET …/payroll/:id`, `POST …/payroll/:id/void {reason}`; carry-over of old per-employee accounts (owner/admin): `GET …/payroll/carry-groups`, `GET …/payroll/carry?group_account_id=` (preview), `POST …/payroll/carry {group_account_id}` (backup first), `POST …/payroll/carry/undo {reason}`.
- 0.27: `POST /api/auth/register` follows `REGISTRATION` (open | first = only while there is no organisation | closed → 403 `REGISTRATION_CLOSED`); `GET /api/health` → `{ ok, register }` so the sign-in page hides «create account».
- 0.26: replies ≥ 1.4 KB are gzip-compressed when the request has `Accept-Encoding: gzip` (browsers always send it); `Cache-Control: no-store` on every API reply.

## Routes by area

### auth
| Method | Path | Handler | |
|---|---|---|---|
| POST | `/api/auth/register` | inline |  |
| POST | `/api/auth/login` | services.js login | public |
| POST | `/api/auth/logout` | auth.js destroySession | public |
| POST | `/api/auth/change-password` | services.js changePassword |  |
| POST | `/api/auth/forgot` | services.js forgotPassword | public |
| POST | `/api/auth/reset` | services.js resetPassword | public |
| POST | `/api/auth/2fa/setup` | services.js twoFactorSetup |  |
| POST | `/api/auth/2fa/enable` | services.js twoFactorEnable |  |
| POST | `/api/auth/2fa/disable` | services.js twoFactorDisable |  |
| POST | `/api/auth/2fa/recovery-codes` | services.js twoFactorNewCodes |  |

### me
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/me` | services.js recoveryLeft |  |

### users
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/users` | services.js listUsers |  |
| GET | `/api/users/perms` | services.js permCatalog | `users.manage`; `{grantable, roles:{role:[perms]}}` (G-18) |
| POST | `/api/users` | services.js createUser | optional `perms` `{name: true/false/null}` or `copy_from` (user id: role + own permissions) |
| PATCH | `/api/users/:id` | services.js updateUser | `perms` merges own grants/refusals (null = follow the role); `copy_from` replaces role + own permissions; applies at once |
| GET | `/api/users/logins` | services.js loginHistory → logins.js list | owner/admin (`users.manage`); `user_id`, `kind` (login/logout/failed/signed_out), `from`, `to`, `limit`≤500, `before` |
| POST | `/api/users/:id/signout` | services.js signOutUser | ends every session of that user; recorded + audited |

### stations
| Method | Path | Handler | |
|---|---|---|---|
| POST | `/api/stations` | services.js createStation |  |

### station: (root)
| Method | Path | Handler | |
|---|---|---|---|
| PATCH | `/api/stations/:sid` | services.js updateStation |  |
| GET | `/api/stations/:sid` | services.js station |  |

### station: fuels
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/fuels` | services.js listFuels |  |
| POST | `/api/stations/:sid/fuels` | services.js createFuel |  |
| PATCH | `/api/stations/:sid/fuels/:fid` | services.js updateFuelPrice |  |

### station: tanks
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/tanks` | services.js listTanks |  |
| POST | `/api/stations/:sid/tanks` | services.js createTank |  |
| PATCH | `/api/stations/:sid/tanks/:tid` | ops.js updateTank |  |

### station: pumps
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/pumps` | services.js listPumps |  |
| POST | `/api/stations/:sid/pumps` | services.js createPump |  |
| POST | `/api/stations/:sid/pumps/:pid/meter` | services.js correctMeter |  |
| PATCH | `/api/stations/:sid/pumps/:pid` | services.js updatePump | machine_no, counter_no, name (0.44) |
| GET | `/api/stations/:sid/readings/pumps` | readings.js readingPumps | counters with the reading to start from |
| GET | `/api/stations/:sid/readings` | readings.js listReadings | ?from&to&status |
| POST | `/api/stations/:sid/readings` | readings.js createReadings | client_id, date, ref, note, lines[{pump_id, curr_ml, expected_prev_ml}] |
| GET | `/api/stations/:sid/readings/:rid` | readings.js getReadings |  |
| POST | `/api/stations/:sid/readings/:rid/cancel` | readings.js cancelReadings | reason |
| GET | `/api/stations/:sid/postings/pending` | readings.js pendingPosting | ?date → groups by fuel and price |
| GET | `/api/stations/:sid/postings` | readings.js listPostings | station archive ?from&to&fuel_id&status |
| POST | `/api/stations/:sid/postings` | readings.js createPosting | client_id, date, fuel_id, price_e4, ref, note, lines[{customer_id, quantity_ml, paper_no, note}], allow_duplicate_paper (repeat of an earlier sale), allow_repeat_in_posting (same customer + number twice in these lines) (0.46) |
| GET | `/api/stations/:sid/postings/:did` | readings.js getPosting | sales + readings |
| POST | `/api/stations/:sid/postings/:did/void` | readings.js voidPosting | reason |

### station: customers
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/customers` | services.js listCustomers |  |
| GET | `/api/stations/:sid/customers/:cid/statement` | services.js statement |  |
| POST | `/api/stations/:sid/customers` | services.js createCustomer |  |
| PATCH | `/api/stations/:sid/customers/:cid` | ops.js updateCustomer |  |

### station: sales
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/sales` | services.js listSales |  |
| GET | `/api/stations/:sid/sales/export` | services.js exportSales |  |
| POST | `/api/stations/:sid/sales` | services.js createSale | client_id, pump_id, close_ml \| quantity_ml, pay_type, customer_id, paper_no, allow_duplicate_paper (0.46: 409 `DUPLICATE_PAPER_NO` with the earlier sale's id and date) |
| POST | `/api/stations/:sid/sales/:id/void` | services.js voidSale |  |

### station: deliveries
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/deliveries` | services.js listDeliveries |  |
| POST | `/api/stations/:sid/deliveries` | services.js createDelivery |  |
| POST | `/api/stations/:sid/deliveries/:id/void` | services.js voidDelivery |  |

### station: adjustments
| Method | Path | Handler | |
|---|---|---|---|
| POST | `/api/stations/:sid/adjustments` | services.js createAdjustment |  |

### station: expenses
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/expenses` | services.js listExpenses |  |
| POST | `/api/stations/:sid/expenses` | services.js createExpense |  |
| POST | `/api/stations/:sid/expenses/:id/void` | services.js voidExpense |  |

### station: payments
| Method | Path | Handler | |
|---|---|---|---|
| POST | `/api/stations/:sid/payments` | services.js createPayment |  |
| POST | `/api/stations/:sid/payments/:id/void` | services.js voidPayment |  |

### station: stock
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/stock/moves` | ops.js stockMoves |  |
| GET | `/api/stations/:sid/stock/reconciliation` | ops.js stockReconciliation |  |
| GET | `/api/stations/:sid/stock/monthly` | books.js stockMonthly |  |

### station: transfers
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/transfers` | ops.js listTransfers |  |
| POST | `/api/stations/:sid/transfers` | ops.js createTransfer |  |
| POST | `/api/stations/:sid/transfers/:id/void` | ops.js voidTransfer |  |

### station: shifts
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/shifts` | ops.js listShifts |  |
| GET | `/api/stations/:sid/shifts/current` | ops.js shiftDetail |  |
| GET | `/api/stations/:sid/shifts/:id` | ops.js shiftDetail |  |
| POST | `/api/stations/:sid/shifts` | ops.js openShiftCmd |  |
| POST | `/api/stations/:sid/shifts/:id/close` | ops.js closeShift |  |
| POST | `/api/stations/:sid/shifts/:id/approve` | ops.js approveShift |  |
| POST | `/api/stations/:sid/shifts/:id/unapprove` | ops.js unapproveShift |  |
| POST | `/api/stations/:sid/shifts/:id/reopen` | ops.js reopenShift |  |

### station: cash-moves
| Method | Path | Handler | |
|---|---|---|---|
| POST | `/api/stations/:sid/cash-moves` | ops.js cashMove |  |
| POST | `/api/stations/:sid/cash-moves/:id/void` | ops.js voidCashMove |  |

### station: suppliers
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/suppliers` | ops.js listSuppliers | `supplier.manage` \| `supplier.pay` \| `report.read` |
| POST | `/api/stations/:sid/suppliers` | ops.js createSupplier |  |
| PATCH | `/api/stations/:sid/suppliers/:id` | ops.js updateSupplier |  |
| GET | `/api/stations/:sid/suppliers/:id/statement` | ops.js supplierStatement | `supplier.manage` \| `supplier.pay` \| `report.read` |

### station: supplier-payments
| Method | Path | Handler | |
|---|---|---|---|
| POST | `/api/stations/:sid/supplier-payments` | ops.js supplierPayment |  |
| POST | `/api/stations/:sid/supplier-payments/:id/void` | ops.js voidSupplierPayment |  |

### station: ageing
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/ageing` | ops.js ageing |  |

### accounts
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/accounts` | ops.js listAccounts |  |
| POST | `/api/accounts` | books.js createAccount |  |
| PATCH | `/api/accounts/:id` | books.js updateAccount |  |
| GET | `/api/accounts/tree` | books.js accountTree |  |

### backups
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/backups` | backup.js can | `{dir, rows, mirror, offsite}` — `offsite` = Google Drive copy state from `offsite-status.json` (`configured`, `state` none/ok/stale/failed, `last_ok_at`, `age_hours`, `error`) |
| POST | `/api/backups` | backup.js can |  |
| GET | `/api/backups/:name` | backup.js can |  |

### currencies
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/currencies` | books.js listCurrencies |  |
| POST | `/api/currencies` | books.js saveCurrency |  |
| POST | `/api/currencies/rates` | books.js setRate |  |

### accounting
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/accounting/revaluation` | books.js revaluation |  |
| POST | `/api/accounting/revaluation` | books.js revaluation |  |
| GET | `/api/accounting/profit-by-month` | books.js profitByMonth |  |
| GET | `/api/accounting/year-close` | reports.js yearClose |  |
| POST | `/api/accounting/year-close` | reports.js yearClose |  |
| POST | `/api/accounting/year-reopen` | reports.js yearReopen |  |
| GET | `/api/accounting/trial-balance` | ops.js trialBalance |  |
| GET | `/api/accounting/income-statement` | ops.js incomeStatement |  |
| GET | `/api/accounting/balance-sheet` | ops.js balanceSheet |  |
| GET | `/api/stations/:sid/reports/old-results?year=` | m7archive.js oldResults | old system's saved monthly results (trading + P&L) for one year, `report.read` |
| GET | `/api/stations/:sid/stock/old-values?year=` | m7archive.js oldStockValues | old monthly store value vs FuelPro value |
| GET | `/api/journals/:id/history` | m7archive.js journalHistory | audit rows of a journal incl. old edit copies and approvals, `journal.read` |
| GET | `/api/accounting/cash-flow` | ops.js cashFlow | `from`, `to`, `station_id` or `currency`; returns opening/closing cash, `operating`/`investing`/`financing`/`opening`/`fx` sections (rows, inflow, outflow, total), `boxes`, `reconciled` |
| GET | `/api/accounting/ledger` | ops.js accountLedger | account_id (0.50: a group account = the lines of every account under it, each with account_code / account_name_ar / account_name_en), from, to, station_id \| currency |
| GET | `/api/accounting/lock` | inline |  |
| POST | `/api/accounting/lock` | ops.js lockPeriod → close.js moveLock | through (a month end) \| null, reason (back), accept_warnings (0.47) |
| GET | `/api/accounting/close` | close.js state | month? → checks, report, can_close, year_end (0.47) |
| POST | `/api/accounting/close` | close.js closeMonth | month, accept_warnings |
| POST | `/api/accounting/close/start` | close.js startCycle | month, reason? (owner/admin, once) |
| POST | `/api/accounting/reopen` | close.js reopenMonth | month, reason (owner/admin) |
| GET | `/api/accounting/closes` | close.js history |  |
| GET | `/api/accounting/close/report` | close.js closedReport | month (the report stored at close) |
| GET | `/api/accounting/integrity` | ops.js integrity |  |

### station: assets
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/assets` | books.js listAssets |  |
| POST | `/api/stations/:sid/assets` | books.js saveAsset |  |
| PATCH | `/api/stations/:sid/assets/:id` | books.js saveAsset |  |
| POST | `/api/stations/:sid/assets/depreciate` | books.js runDepreciation |  |

### station: sales-register
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/sales-register` | books.js salesRegister | from, to, fuel_id, customer_id, pay_type, q, user_id, price_e4 (0.48) → bills, totals, by_fuel, users, prices |
| GET | `/api/stations/:sid/reports/voided` | review-reports.js voidedDocuments | from, to (0.48, G-11) |
| GET | `/api/stations/:sid/reports/customer-fuel` | review-reports.js customerFuel | from, to (0.48, G-12) |
| GET | `/api/accounting/dormant` | review-reports.js dormantAccounts | since, station_id (0.48, G-17) |
| GET | `/api/stations/:sid/sales-register/:bill` | books.js salesBill |  |

### station: purchases
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/purchases` | books.js purchases |  |
| GET | `/api/stations/:sid/purchases/:id` | books.js purchaseDetail |  |

### station: price-history
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/price-history` | books.js priceHistory |  |

### brand
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/brand` | books.js getBrand |  |
| PATCH | `/api/brand` | books.js setBrand |  |

### boxes
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/boxes` | books.js boxes |  |

### station: vouchers
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/vouchers` | books.js listVouchers |  |
| GET | `/api/stations/:sid/vouchers/:id` | books.js getVoucher |  |
| POST | `/api/stations/:sid/vouchers` | books.js createVoucher |  |
| POST | `/api/stations/:sid/vouchers/:id/void` | books.js voidVoucher |  |

### station: reports
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/reports/boxes` | reports.js boxReport |  |
| GET | `/api/stations/:sid/reports/collections` | reports.js collections |  |
| GET | `/api/stations/:sid/reports/daily` | reports.js dailyReport |  |
| GET | `/api/stations/:sid/reports/meters` | books.js meterSheet |  |

### station: journals
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/journals` | ops.js listJournals |  |
| POST | `/api/stations/:sid/journals` | ops.js createJournal |  |

### journals
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/journals/:id` | ops.js getJournal |  |
| POST | `/api/journals/:id/post` | ops.js postJournal |  |
| POST | `/api/journals/:id/reverse` | ops.js reverseJournal |  |
| DELETE | `/api/journals/:id` | ops.js deleteDraft |  |

### station: dashboard
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/dashboard` | services.js dashboard |  |

### station: summary
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/summary` | services.js summary |  |

### station: audit
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/audit` | services.js auditLog |  |

### health
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/health` | inline | public |

### healthz
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/healthz` | inline | public |

### station: analytics and bank reconciliation (0.9.0)
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/analytics` | analytics.js dashboard | report.read |
| GET | `/api/stations/:sid/bank-recs` | bankrec.js overview | report.read |
| POST | `/api/stations/:sid/bank-recs` | bankrec.js create | bank.reconcile |
| GET | `/api/stations/:sid/bank-recs/:id` | bankrec.js detail | report.read |
| PATCH | `/api/stations/:sid/bank-recs/:id` | bankrec.js update (clear/unclear lines, statement date/balance) | bank.reconcile |
| POST | `/api/stations/:sid/bank-recs/:id/finalize` | bankrec.js finalize | bank.reconcile |
| POST | `/api/stations/:sid/bank-recs/:id/reopen` | bankrec.js reopen | bank.reconcile |
| DELETE | `/api/stations/:sid/bank-recs/:id` | bankrec.js remove (draft only) | bank.reconcile |
Sales POST also accepts `discount` (minor units) or `discount_bp`; errors `DISCOUNT_TOO_LARGE`, 403 without `sale.discount`.

### messages (0.54.0, `src/messages.js`)
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/msg/templates?lang=` | messages.js listTemplates | read |
| PUT | `/api/msg/templates/:key` `{body}` (empty = back to default) | messages.js setTemplate | config.edit, audited |
| GET | `/api/stations/:sid/msg/compose?kind=sale\|receipt\|supp_pay\|balance\|remind\|supp_balance&id=&party_id=&ids=&lang=` | messages.js compose → `{to, phone, name, text, party_type, party_id}` (an array with `ids`, ≤500) | read; vouchers journal.read; supplier balance supplier.* or report.read |
| POST | `/api/stations/:sid/msg/log` `{kind, channel: wa\|sms, party_type, party_id, ref_id}` | messages.js logSent (no text kept) | read |
| GET | `/api/stations/:sid/msg/log?from&to` | messages.js listLog | report.read |

### automatic WhatsApp (0.55.0, `src/wa.js`)
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/wa/settings` | wa.js getSettings (no token, only `token_set`) | config.edit |
| PUT | `/api/wa/settings` `{enabled, phone_id, token, lang, kinds, templates, owner_phone, day_hour}` | wa.js setSettings (token sealed) | config.edit + owner/admin, audited |
| POST | `/api/wa/test` `{to}` | wa.js test (Meta's hello_world, en_US) | config.edit + owner/admin |
| POST | `/api/stations/:sid/wa/send` `{kind, id, party_id, src, ids[]}` | wa.js sendNow → queued | as compose for that kind |
| GET | `/api/stations/:sid/wa/outbox?status&from&to` | wa.js listOutbox | report.read |
| POST | `/api/stations/:sid/wa/outbox/:id/retry` | wa.js retry | config.edit |
| PUT | `/api/stations/:sid/wa/optout` `{party_type, party_id, off}` | wa.js optOut | customer.edit / supplier.manage, audited |
`/api/me` also returns `wa: true|false` (automatic WhatsApp ready).

### Telegram (0.56.0, `src/telegram.js`, ADR-52)
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/tg/settings` | getSettings (no token; `token_set`, `token_last4`, `bot`, `prefer`, `ready`) | config.edit |
| PUT | `/api/tg/settings` `{token, prefer}` | setSettings (getMe check, token sealed in `data/telegram.json`) | config.edit + owner/admin, audited (fields only) |
| POST | `/api/tg/test` | test → the caller's linked chat, else every linked owner | config.edit + owner/admin |
| GET | `/api/stations/:sid/tg/status?party_type&party_id` | status (ready, linked) | report.read |
| POST | `/api/stations/:sid/tg/link` `{party_type, party_id}` | link → `{url, linked, tg_name}` (makes a one-time code) | customer.edit / supplier.manage; owner = self |
| POST | `/api/stations/:sid/tg/unlink` `{party_type, party_id}` | unlink (forgets the chat, new code) | as link, audited |
| POST | `/api/stations/:sid/tg/document` `{party_type, party_id, file_name, caption, data(base64)}` | sendPdf (`%PDF`, ≤ 20 MB; body ≤ 30 MB) → `{ok, sent, tg_ms}` | report.read, audited |
| POST | `/api/stations/:sid/tg/render` `{party_type, party_id, file_name, caption, doc}` (body ≤ 2 MB, `Content-Encoding: gzip` allowed) | sendRender (0.57.0, ADR-53): `src/pdfdoc.js` draws `doc` on the server, then the same delivery → 201 `{ok, sent, tg_ms, render_ms}`; `409 RENDER_OFF`, `500 RENDER_FAILED`, `413 DOC_TOO_BIG`, `400 BAD_DOC` mean nothing was sent (the browser then uses `/tg/document`) | report.read, audited (`via: server`) |
**WhatsApp webhook and PDF files (0.58.0, ADR-54).** `GET /api/wa/webhook` (public): Meta's check, `hub.mode=subscribe` + `hub.verify_token` (the org's token from `GET /api/wa/settings` → `hook.verify_token`, or `WA_VERIFY_TOKEN`) → `hub.challenge` as text/plain, else 403. `POST /api/wa/webhook` (public): taken only with `X-Hub-Signature-256` = HMAC-SHA256 of the raw body with the app secret (`PUT /api/wa/settings {app_secret}`, sealed; or `WA_APP_SECRET`), else 401; statuses update `dlv`/`dlv_at`/`dlv_error` of the org's own messages (by `metadata.phone_number_id`), inbound messages keep only the time (`wa_inbound`). `GET …/wa/status?party_type=customer|supplier|owner&party_id=` → `{ready, linked (a number), render, render_rows}`. `POST …/wa/render` (description, gzip allowed, 16 MB) and `POST …/wa/document` (`data` base64 PDF) → 201 `{ok, how: 'template'|'document', wa_id, tg_ms, render_ms?}`; 409 `WA_OFF` / `NO_PHONE` / `WA_NO_OWNER` / `WA_NO_TEMPLATE`, 502 `WA_FAILED`, 403 without `report.read`. `GET …/wa/outbox` rows now carry `src` ('outbox' | 'pdf'), `dlv`, `dlv_at`, `dlv_error`, `file_name`.

**0.59.0 (ADR-55).** `PUT /api/wa/settings` takes `provider` ('meta' | '360dialog'), `route` ('cloud' | 'web' | 'cloud_web' | 'web_cloud'), `web_daily` (1–1000); `GET` returns them with `ready`, `web` (QR status). `GET /api/wa/web` → `{available, reason, status: off|starting|qr|open|connecting|logged_out, qr, me, sent_today}`; `POST /api/wa/web/start`, `/logout` (owner/admin; 409 `WEB_OFF` / `WEB_NO_STORE`); `POST /api/wa/web/test {to}`. `POST /api/wa/hook/register {origin: https://…}` (360dialog only). `POST /api/wa/webhook?k=<verify token>` accepted unsigned for an org on 360dialog. `…/wa/document|render` may answer 409 `NOT_ON_WHATSAPP` / `WEB_DAILY_CAP` / `WEB_NOT_LINKED`; `how: 'web'` when the QR phone sent it. Outbox rows carry `via` ('cloud' | 'web').

**0.60.0 (ADR-56).** `GET /api/wa/web` (and `settings.web`) also returns `cap_today` (warm-up), `hours` («8-21»), `linked_at`, `paused_until`; `status` may be `banned` (403) or `replaced` (440). Outbox rows waiting for the QR phone's hours carry `last_error: 'WEB_LATER'`; QR messages carry `wa_id` and get `dlv` from WhatsApp's receipts. `…/wa/document|render` may answer 409 `WEB_BANNED` / `WEB_PAUSED`.

`GET …/tg/status` also returns `render` (the server can draw PDF files: optional engine installed, not `PDF_ENGINE=off`) and, when true, `render_rows` (largest document, 6000 rows since 0.57.1). `POST …/tg/render` takes bodies up to 16 MB after decompression and answers `413 PDF_TOO_BIG` (not a fallback code) when the drawn file is over Telegram's 50 MB. Request bodies may be gzip (`Content-Encoding: gzip`): the limit applies after decompression (413), `415` where there is no zlib (Artifact edition).
Outbox rows (`/wa/outbox`) now carry `channel` and `attempts`. `POST sales | vouchers | payments | supplier-payments` queue a message after the document when switched on.

### station: alerts (0.10.0)
| Method | Path | Handler | |
|---|---|---|---|
| GET | `/api/stations/:sid/alerts` | alerts.js alerts | report.read |
