# DATABASE-SCHEMA — FuelPro
Engine: SQLite (built-in `node:sqlite`), WAL, foreign keys on. One file per install (`DB_PATH`, default `data/fuelpro.db`).
Migrations: `MIGRATIONS` array in `src/db.js`, applied at startup inside a transaction, tracked by `PRAGMA user_version` (= **30**, VERIFIED 2026-12-07; the generated file below is exact for every table — v20–v29 are listed in CLAUDE.md §3, **v30 (0.62.0) = `idem_keys`**; v17 = employees, employee_moves, payroll_runs, payroll_lines; v18 = employees.legacy_account_id; v19 = `login_events` (sign-in history: org_id, user_id, at UTC, kind login/logout/failed/signed_out, reason, ip, device; kept 365 days) + `sessions.device`).
Migration 3 rebuilt `users` with SQLite's 12-step procedure and opened the books from existing balances (tested: "upgrade from a v2 database").

**Full column list (generated, always exact): [DATABASE-SCHEMA.generated.md](DATABASE-SCHEMA.generated.md)** — refresh with
`node scripts/schema-doc.js > docs/DATABASE-SCHEMA.generated.md` after any migration.

## Tables by area (34)
| Area | Tables |
|---|---|
| Tenancy & identity | `orgs` (`locked_through`), `org_brand`, `users`, `user_stations`, `sessions`, `recovery_codes`, `reset_tokens`, `audit` |
| Station setup | `stations` (currency, `cur_dec`, `disp_dec`, timezone, `vat_bp`, `vat_included`, `allow_negative`, `require_shift`, `loss_tolerance_bp`), `fuels`, `price_history`, `tanks`, `pumps` |
| Operations | `sales`, `deliveries`, `expenses`, `payments`, `adjustments`, `transfers`, `shifts`, `shift_meters`, `cash_moves` |
| Parties | `customers`, `suppliers`, `supplier_payments` |
| Stock ledger | `stock_moves` |
| Accounting | `accounts`, `journals`, `journal_lines`, `vouchers`, `voucher_lines`, `currencies`, `exchange_rates`, `fixed_assets` |
| Idempotency (v30, 0.62.0, ADR-58) | `idem_keys(station_id, client_id, kind, user_id, req_hash, response, created_at)`, PRIMARY KEY (station_id, client_id): one row per money document made with a `client_id` (payment, voucher, supplier payment, expense, delivery, stock count, cash move, transfer, employee move, payroll run); `response` is the first answer, `req_hash` the SHA-256 of the canonical request body; rows older than 60 days are deleted by the next insert. It is not a business table: no balance or report reads it, and sales / meter readings / daily postings keep their own `client_id` column |

## Indexes that carry the reports (v16, 0.26.0 — VERIFIED)
`jl_journal_cover(journal_id, account_id, debit, credit)`, `jl_account_cover(account_id, journal_id, debit, credit)`,
`jl_party_cover(party_type, party_id, account_id, journal_id, debit, credit)` (they replace `jl_journal`, `jl_account`, `jl_party`,
of which they are exact prefixes), `journals_post_day(org_id, station_id, status, business_date, source)`, `sales_tank_day(tank_id, business_date)`.
The amounts are inside the index, so totals never read the table row. Why and how measured: [DATABASE](DATABASE.md), [PERFORMANCE](PERFORMANCE.md).

## Integrity enforced by the database (VERIFIED)
- Triggers: `stock_moves_append_only_u/_d`; `journal_post_balanced`, `journal_no_unpost`, `journal_no_edit`, `journal_no_delete`, `jl_no_insert_posted`, `jl_no_update_posted`, `jl_no_delete_posted`.
- Unique: `users.email` (NOCASE), `sales(station_id, client_id)` idempotency, `accounts(org_id, code)` and `(org_id, sys)`, `exchange_rates(org_id, code, rate_date)`, `shifts_one_open` partial index (one open shift per station).
- Void columns on every document: `voided_at`, `void_reason`, `void_by` (rows are never deleted).

## Core relationships
```mermaid
erDiagram
  orgs ||--o{ stations : has
  orgs ||--o{ users : has
  users }o--o{ stations : "user_stations"
  orgs ||--o{ accounts : chart
  accounts ||--o{ accounts : parent
  stations ||--o{ fuels : sells
  stations ||--o{ tanks : holds
  fuels ||--o{ tanks : stored_in
  tanks ||--o{ pumps : feeds
  pumps ||--o{ sales : meter
  customers ||--o{ sales : credit
  customers ||--o{ payments : pays
  suppliers ||--o{ deliveries : supplies
  suppliers ||--o{ supplier_payments : paid
  tanks ||--o{ deliveries : receives
  tanks ||--o{ stock_moves : ledger
  shifts ||--o{ sales : during
  shifts ||--o{ cash_moves : during
  stations ||--o{ journals : books
  journals ||--o{ journal_lines : lines
  accounts ||--o{ journal_lines : posted_to
  vouchers ||--o{ voucher_lines : lines
  accounts ||--o{ vouchers : box
  stations ||--o{ fixed_assets : owns
```
Journals link back to their documents with `source` + `source_id` (no FK); reversal pairs via `reversal_of`/`reversed_by`.
Parties on journal lines: `party_type` + `party_id` (customer/supplier).

## Transactions
`tx(db, fn)` in `src/db.js`: `BEGIN IMMEDIATE` at the outer level, `SAVEPOINT` when nested; any throw rolls everything back.
Durability (0.62.0, ADR-59): `PRAGMA synchronous=FULL` by default — with WAL it syncs the log on every commit, so a save that was answered survives a power cut (`NORMAL`, used before, keeps the file consistent but may lose the last commits). `DB_SYNC=normal` returns to it; `scripts/bench-sync.js` measures the difference on a given disk.
