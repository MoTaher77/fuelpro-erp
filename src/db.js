'use strict';
const { DatabaseSync } = require('node:sqlite');

const MIGRATIONS = [
`
CREATE TABLE orgs(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE users(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, pw_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN('owner','manager','cashier')),
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE sessions(
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, ip TEXT
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE stations(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), name TEXT NOT NULL,
  currency TEXT NOT NULL, cur_dec INTEGER NOT NULL, timezone TEXT NOT NULL,
  vat_bp INTEGER NOT NULL DEFAULT 0 CHECK(vat_bp BETWEEN 0 AND 10000),
  vat_included INTEGER NOT NULL DEFAULT 1, allow_negative INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE fuels(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), name TEXT NOT NULL,
  price_e4 INTEGER NOT NULL DEFAULT 0 CHECK(price_e4>=0), cost_e4 INTEGER NOT NULL DEFAULT 0 CHECK(cost_e4>=0),
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE tanks(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), name TEXT NOT NULL,
  fuel_id INTEGER NOT NULL REFERENCES fuels(id),
  capacity_ml INTEGER NOT NULL CHECK(capacity_ml>0), level_ml INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  CHECK(level_ml>=0 AND level_ml<=capacity_ml)
);
CREATE TABLE pumps(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), name TEXT NOT NULL,
  tank_id INTEGER NOT NULL REFERENCES tanks(id), fuel_id INTEGER NOT NULL REFERENCES fuels(id),
  meter_ml INTEGER NOT NULL DEFAULT 0 CHECK(meter_ml>=0), active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE customers(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), name TEXT NOT NULL,
  phone TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE sales(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id),
  client_id TEXT NOT NULL, pump_id INTEGER NOT NULL REFERENCES pumps(id),
  fuel_id INTEGER NOT NULL, tank_id INTEGER NOT NULL,
  business_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  quantity_ml INTEGER NOT NULL CHECK(quantity_ml>0), price_e4 INTEGER NOT NULL CHECK(price_e4>0), cost_e4 INTEGER NOT NULL,
  net INTEGER NOT NULL, vat INTEGER NOT NULL, gross INTEGER NOT NULL,
  vat_bp INTEGER NOT NULL, vat_included INTEGER NOT NULL,
  pay_type TEXT NOT NULL CHECK(pay_type IN('cash','credit')),
  customer_id INTEGER REFERENCES customers(id),
  open_ml INTEGER NOT NULL, close_ml INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id),
  UNIQUE(station_id, client_id),
  CHECK(pay_type='cash' OR customer_id IS NOT NULL)
);
CREATE INDEX sales_day ON sales(station_id, business_date);
CREATE TABLE deliveries(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id),
  tank_id INTEGER NOT NULL REFERENCES tanks(id), fuel_id INTEGER NOT NULL,
  business_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  quantity_ml INTEGER NOT NULL CHECK(quantity_ml>0), cost_e4 INTEGER NOT NULL CHECK(cost_e4>=0),
  net INTEGER NOT NULL, vat INTEGER NOT NULL DEFAULT 0, supplier TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id)
);
CREATE INDEX deliveries_day ON deliveries(station_id, business_date);
CREATE TABLE expenses(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id),
  business_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  category TEXT NOT NULL, gross INTEGER NOT NULL CHECK(gross>0), vat INTEGER NOT NULL DEFAULT 0,
  note TEXT, user_id INTEGER NOT NULL REFERENCES users(id),
  voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id),
  CHECK(vat>=0 AND vat<=gross)
);
CREATE INDEX expenses_day ON expenses(station_id, business_date);
CREATE TABLE payments(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  business_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  amount INTEGER NOT NULL CHECK(amount>0), note TEXT, user_id INTEGER NOT NULL REFERENCES users(id),
  voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id)
);
CREATE TABLE adjustments(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id),
  tank_id INTEGER NOT NULL REFERENCES tanks(id), business_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  before_ml INTEGER NOT NULL, after_ml INTEGER NOT NULL, note TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id)
);
CREATE TABLE audit(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, station_id INTEGER, user_id INTEGER,
  action TEXT NOT NULL, entity TEXT, entity_id INTEGER, detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX audit_org ON audit(org_id, id DESC);
`,
/* v2: password reset + two-factor authentication */
`
ALTER TABLE users ADD COLUMN totp_secret TEXT;
ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0;
CREATE TABLE recovery_codes(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), code_hash TEXT NOT NULL, used_at TEXT
);
CREATE INDEX recovery_user ON recovery_codes(user_id);
CREATE TABLE reset_tokens(
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER, ip TEXT
);
CREATE INDEX reset_user ON reset_tokens(user_id);
`,
/* v3: roles + station access, inventory ledger, shifts, suppliers, general ledger. Rebuilds users (needs foreign_keys OFF). */
{ fkOff: true, sql: `
CREATE TABLE users_new(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, pw_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN('owner','admin','manager','accountant','supervisor','cashier','viewer')),
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  totp_secret TEXT, totp_enabled INTEGER NOT NULL DEFAULT 0, totp_last_step INTEGER NOT NULL DEFAULT 0
);
INSERT INTO users_new(id,org_id,email,name,pw_hash,role,active,created_at,totp_secret,totp_enabled,totp_last_step)
  SELECT id,org_id,email,name,pw_hash,role,active,created_at,totp_secret,totp_enabled,totp_last_step FROM users;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
CREATE TABLE user_stations(
  user_id INTEGER NOT NULL REFERENCES users(id), station_id INTEGER NOT NULL REFERENCES stations(id), PRIMARY KEY(user_id, station_id)
);
INSERT INTO user_stations SELECT u.id, s.id FROM users u JOIN stations s ON s.org_id=u.org_id WHERE u.role<>'owner';

ALTER TABLE orgs ADD COLUMN locked_through TEXT;
ALTER TABLE stations ADD COLUMN require_shift INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tanks ADD COLUMN min_ml INTEGER NOT NULL DEFAULT 0 CHECK(min_ml>=0);
ALTER TABLE tanks ADD COLUMN value INTEGER NOT NULL DEFAULT 0 CHECK(value>=0);
ALTER TABLE tanks ADD COLUMN avg_cost_e4 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN credit_limit INTEGER NOT NULL DEFAULT 0 CHECK(credit_limit>=0);
ALTER TABLE customers ADD COLUMN terms_days INTEGER NOT NULL DEFAULT 30;
ALTER TABLE customers ADD COLUMN opening_balance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN created_on TEXT;

CREATE TABLE shifts(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), business_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN('open','closed','approved')),
  float_amount INTEGER NOT NULL DEFAULT 0 CHECK(float_amount>=0),
  opened_by INTEGER NOT NULL REFERENCES users(id), opened_at TEXT NOT NULL DEFAULT (datetime('now')),
  closed_by INTEGER REFERENCES users(id), closed_at TEXT, counted_cash INTEGER, expected_cash INTEGER, variance INTEGER, close_note TEXT,
  approved_by INTEGER REFERENCES users(id), approved_at TEXT,
  CHECK(status='open' OR (counted_cash IS NOT NULL AND expected_cash IS NOT NULL AND variance=counted_cash-expected_cash))
);
CREATE UNIQUE INDEX shifts_one_open ON shifts(station_id) WHERE status='open';
CREATE INDEX shifts_station ON shifts(station_id, id DESC);
CREATE TABLE shift_meters(
  shift_id INTEGER NOT NULL REFERENCES shifts(id), pump_id INTEGER NOT NULL REFERENCES pumps(id),
  open_ml INTEGER NOT NULL, close_ml INTEGER, PRIMARY KEY(shift_id, pump_id)
);
CREATE TABLE cash_moves(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), shift_id INTEGER NOT NULL REFERENCES shifts(id),
  business_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  kind TEXT NOT NULL CHECK(kind IN('withdrawal','deposit')), counterpart TEXT NOT NULL CHECK(counterpart IN('bank','owner')),
  amount INTEGER NOT NULL CHECK(amount>0), note TEXT, user_id INTEGER NOT NULL REFERENCES users(id),
  voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id)
);
ALTER TABLE sales ADD COLUMN cogs INTEGER;
ALTER TABLE sales ADD COLUMN shift_id INTEGER REFERENCES shifts(id);
ALTER TABLE payments ADD COLUMN shift_id INTEGER REFERENCES shifts(id);
ALTER TABLE payments ADD COLUMN method TEXT NOT NULL DEFAULT 'cash' CHECK(method IN('cash','bank'));
ALTER TABLE expenses ADD COLUMN shift_id INTEGER REFERENCES shifts(id);
ALTER TABLE expenses ADD COLUMN method TEXT NOT NULL DEFAULT 'cash' CHECK(method IN('cash','bank'));
CREATE INDEX sales_shift ON sales(shift_id);
CREATE INDEX sales_customer ON sales(customer_id);
CREATE INDEX payments_customer ON payments(customer_id);

CREATE TABLE suppliers(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), name TEXT NOT NULL, phone TEXT,
  opening_balance INTEGER NOT NULL DEFAULT 0, terms_days INTEGER NOT NULL DEFAULT 30, created_on TEXT, active INTEGER NOT NULL DEFAULT 1
);
ALTER TABLE deliveries ADD COLUMN shift_id INTEGER REFERENCES shifts(id);
ALTER TABLE deliveries ADD COLUMN supplier_id INTEGER REFERENCES suppliers(id);
ALTER TABLE deliveries ADD COLUMN pay_type TEXT NOT NULL DEFAULT 'cash' CHECK(pay_type IN('cash','bank','credit'));
ALTER TABLE deliveries ADD COLUMN due_date TEXT;
CREATE TABLE supplier_payments(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  shift_id INTEGER REFERENCES shifts(id), business_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  amount INTEGER NOT NULL CHECK(amount>0), method TEXT NOT NULL DEFAULT 'cash' CHECK(method IN('cash','bank')), note TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id), voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id)
);
CREATE INDEX deliveries_supplier ON deliveries(supplier_id);
CREATE INDEX supplier_payments_sup ON supplier_payments(supplier_id);

CREATE TABLE transfers(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id),
  from_station_id INTEGER NOT NULL REFERENCES stations(id), to_station_id INTEGER NOT NULL REFERENCES stations(id),
  from_tank_id INTEGER NOT NULL REFERENCES tanks(id), to_tank_id INTEGER NOT NULL REFERENCES tanks(id),
  business_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  quantity_ml INTEGER NOT NULL CHECK(quantity_ml>0), value INTEGER NOT NULL CHECK(value>=0), note TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id), voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id),
  CHECK(from_tank_id<>to_tank_id)
);
CREATE TABLE stock_moves(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), tank_id INTEGER NOT NULL REFERENCES tanks(id),
  business_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  kind TEXT NOT NULL CHECK(kind IN('opening','sale','delivery','count','transfer_in','transfer_out','void')),
  ref_type TEXT, ref_id INTEGER, qty_ml INTEGER NOT NULL, value INTEGER NOT NULL,
  balance_ml INTEGER NOT NULL, balance_value INTEGER NOT NULL, avg_cost_e4 INTEGER NOT NULL, user_id INTEGER
);
CREATE INDEX stock_moves_tank ON stock_moves(tank_id, id);
CREATE INDEX stock_moves_day ON stock_moves(station_id, business_date);
CREATE TRIGGER stock_moves_append_only_u BEFORE UPDATE ON stock_moves BEGIN SELECT RAISE(ABORT, 'stock ledger is append-only'); END;
CREATE TRIGGER stock_moves_append_only_d BEFORE DELETE ON stock_moves BEGIN SELECT RAISE(ABORT, 'stock ledger is append-only'); END;

CREATE TABLE accounts(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), code TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN('asset','liability','equity','income','expense')),
  name_ar TEXT NOT NULL, name_en TEXT NOT NULL, sys TEXT, active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(org_id, code), UNIQUE(org_id, sys)
);
CREATE TABLE journals(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), station_id INTEGER NOT NULL REFERENCES stations(id),
  business_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','posted')), posted_at TEXT,
  source TEXT NOT NULL, source_id INTEGER, memo TEXT, user_id INTEGER REFERENCES users(id),
  reversal_of INTEGER REFERENCES journals(id), reversed_by INTEGER REFERENCES journals(id)
);
CREATE INDEX journals_day ON journals(org_id, station_id, business_date);
CREATE INDEX journals_src ON journals(org_id, source, source_id);
CREATE TABLE journal_lines(
  id INTEGER PRIMARY KEY, journal_id INTEGER NOT NULL REFERENCES journals(id), account_id INTEGER NOT NULL REFERENCES accounts(id),
  debit INTEGER NOT NULL DEFAULT 0, credit INTEGER NOT NULL DEFAULT 0, party_type TEXT, party_id INTEGER, memo TEXT,
  CHECK(debit>=0 AND credit>=0 AND (debit=0 OR credit=0) AND debit+credit>0)
);
CREATE INDEX jl_journal ON journal_lines(journal_id);
CREATE INDEX jl_account ON journal_lines(account_id);
CREATE INDEX jl_party ON journal_lines(party_type, party_id);
CREATE TRIGGER journal_post_balanced BEFORE UPDATE OF status ON journals WHEN OLD.status='draft' AND NEW.status='posted'
BEGIN
  SELECT RAISE(ABORT, 'journal is not balanced') WHERE
    (SELECT COALESCE(SUM(debit),0) - COALESCE(SUM(credit),0) FROM journal_lines WHERE journal_id=NEW.id) <> 0
    OR (SELECT COUNT(*) FROM journal_lines WHERE journal_id=NEW.id) < 2;
END;
CREATE TRIGGER journal_no_unpost BEFORE UPDATE OF status ON journals WHEN OLD.status='posted' AND NEW.status<>'posted'
BEGIN SELECT RAISE(ABORT, 'posted journals cannot be un-posted'); END;
CREATE TRIGGER journal_no_edit BEFORE UPDATE OF business_date, station_id, org_id ON journals WHEN OLD.status='posted'
BEGIN SELECT RAISE(ABORT, 'posted journals are immutable'); END;
CREATE TRIGGER journal_no_delete BEFORE DELETE ON journals WHEN OLD.status='posted'
BEGIN SELECT RAISE(ABORT, 'posted journals cannot be deleted'); END;
CREATE TRIGGER jl_no_insert_posted BEFORE INSERT ON journal_lines WHEN (SELECT status FROM journals WHERE id=NEW.journal_id)='posted'
BEGIN SELECT RAISE(ABORT, 'posted journals are immutable'); END;
CREATE TRIGGER jl_no_update_posted BEFORE UPDATE ON journal_lines WHEN (SELECT status FROM journals WHERE id=OLD.journal_id)='posted'
BEGIN SELECT RAISE(ABORT, 'posted journals are immutable'); END;
CREATE TRIGGER jl_no_delete_posted BEFORE DELETE ON journal_lines WHEN (SELECT status FROM journals WHERE id=OLD.journal_id)='posted'
BEGIN SELECT RAISE(ABORT, 'posted journals are immutable'); END;
`, after: (db) => require('./ledger').migrateV3(db) },
/* v4: account tree (groups), cash & bank boxes, receipt / payment vouchers, legacy reference numbers for imported data */
`
ALTER TABLE accounts ADD COLUMN parent_id INTEGER REFERENCES accounts(id);
ALTER TABLE accounts ADD COLUMN is_group INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN box TEXT CHECK(box IN('cash','bank'));
CREATE INDEX accounts_parent ON accounts(parent_id);
UPDATE accounts SET box='cash' WHERE sys='cash';
UPDATE accounts SET box='bank' WHERE sys='bank';
ALTER TABLE customers ADD COLUMN ref TEXT;
ALTER TABLE suppliers ADD COLUMN ref TEXT;
ALTER TABLE deliveries ADD COLUMN payable INTEGER;
CREATE TABLE vouchers(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id),
  kind TEXT NOT NULL CHECK(kind IN('receipt','payment')), ref_no TEXT,
  business_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  box_account_id INTEGER NOT NULL REFERENCES accounts(id), amount INTEGER NOT NULL CHECK(amount>0),
  memo TEXT, shift_id INTEGER REFERENCES shifts(id), user_id INTEGER NOT NULL REFERENCES users(id),
  voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id)
);
CREATE INDEX vouchers_day ON vouchers(station_id, business_date);
CREATE TABLE voucher_lines(
  id INTEGER PRIMARY KEY, voucher_id INTEGER NOT NULL REFERENCES vouchers(id), account_id INTEGER NOT NULL REFERENCES accounts(id),
  party_type TEXT CHECK(party_type IN('customer','supplier')), party_id INTEGER, amount INTEGER NOT NULL CHECK(amount>0), memo TEXT
);
CREATE INDEX voucher_lines_v ON voucher_lines(voucher_id);
`,

/* v5: keep a document's own wording and number (sales statements read exactly like the source documents) */
`
ALTER TABLE sales ADD COLUMN note TEXT;
ALTER TABLE sales ADD COLUMN ref TEXT;
ALTER TABLE journals ADD COLUMN ref TEXT;
`,
/* v6: letterhead — the name, activity, address and logo printed at the head of statements and documents */
`
CREATE TABLE org_brand(
  org_id INTEGER PRIMARY KEY REFERENCES orgs(id), name TEXT, activity TEXT, address TEXT, phones TEXT, footer TEXT, logo TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`,
/* v7: price history (every change of a fuel's selling price, with the cost at that moment) */
`
CREATE TABLE price_history(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), fuel_id INTEGER NOT NULL REFERENCES fuels(id),
  effective_at TEXT NOT NULL, price_e4 INTEGER NOT NULL, cost_e4 INTEGER, old_price_e4 INTEGER, user_id INTEGER REFERENCES users(id), note TEXT
);
CREATE INDEX price_history_fuel ON price_history(fuel_id, effective_at);
`,
/* v8: purchase invoices carry their own number and wording */
`
ALTER TABLE deliveries ADD COLUMN ref TEXT;
ALTER TABLE deliveries ADD COLUMN note TEXT;
CREATE INDEX deliveries_supplier_day ON deliveries(supplier_id, business_date);
CREATE INDEX sales_ref ON sales(station_id, ref);
`,
/* v9: currencies & exchange rates (foreign-currency boxes, banks and lines), fixed assets & depreciation */
`
CREATE TABLE currencies(
  org_id INTEGER NOT NULL REFERENCES orgs(id), code TEXT NOT NULL, name_ar TEXT NOT NULL, name_en TEXT NOT NULL, decimals INTEGER NOT NULL DEFAULT 2, active INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(org_id, code)
);
CREATE TABLE exchange_rates(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), code TEXT NOT NULL, rate_date TEXT NOT NULL, rate_e6 INTEGER NOT NULL CHECK(rate_e6>0),
  user_id INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(org_id, code, rate_date)
);
ALTER TABLE accounts ADD COLUMN currency TEXT;
ALTER TABLE journal_lines ADD COLUMN fc_code TEXT;
ALTER TABLE journal_lines ADD COLUMN fc_amount INTEGER;
ALTER TABLE journal_lines ADD COLUMN fc_rate_e6 INTEGER;
ALTER TABLE vouchers ADD COLUMN fc_code TEXT;
ALTER TABLE vouchers ADD COLUMN fc_rate_e6 INTEGER;
ALTER TABLE vouchers ADD COLUMN fc_amount INTEGER;
ALTER TABLE voucher_lines ADD COLUMN fc_amount INTEGER;
CREATE TABLE fixed_assets(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), station_id INTEGER NOT NULL REFERENCES stations(id), name TEXT NOT NULL, ref TEXT,
  account_id INTEGER NOT NULL REFERENCES accounts(id), accum_account_id INTEGER NOT NULL REFERENCES accounts(id), expense_account_id INTEGER NOT NULL REFERENCES accounts(id),
  acquired_on TEXT NOT NULL, cost INTEGER NOT NULL CHECK(cost>=0), salvage INTEGER NOT NULL DEFAULT 0 CHECK(salvage>=0), life_months INTEGER NOT NULL DEFAULT 0 CHECK(life_months>=0),
  opening_accum INTEGER NOT NULL DEFAULT 0, disposed_on TEXT, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX fixed_assets_station ON fixed_assets(station_id);
`,
/* v10: allowed evaporation / handling loss per station (basis points of litres sold) */
`
ALTER TABLE stations ADD COLUMN loss_tolerance_bp INTEGER NOT NULL DEFAULT 50 CHECK(loss_tolerance_bp BETWEEN 0 AND 2000);
`,
/* v11: documents keep their kind and reference as the source printed them (نوع الحركة / المرجع) */
`
ALTER TABLE journals ADD COLUMN doc_type TEXT;
ALTER TABLE journals ADD COLUMN doc_ref TEXT;
ALTER TABLE sales ADD COLUMN bill TEXT;
`,
/* v12: amounts may be kept more precisely than they are shown (the old books kept rials to the thousandth, printed to the fils) */
`
ALTER TABLE stations ADD COLUMN disp_dec INTEGER CHECK(disp_dec IS NULL OR disp_dec BETWEEN 0 AND 4);
`,
/* v13: history carried over from the old M7 system that has no FuelPro table of its own:
   the old system's saved period results (trading account / profit & loss, 2020 onwards) and its monthly store values.
   src_key = the source row, so loading twice never duplicates. Everything else from M7 goes into the normal tables
   (journals, audit, users, exchange_rates). Nothing here is a posting. */
`
CREATE TABLE m7_results(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), station_id INTEGER NOT NULL REFERENCES stations(id),
  account_id INTEGER REFERENCES accounts(id), acno TEXT NOT NULL, acname TEXT, as_of TEXT, kind INTEGER, status INTEGER,
  debit INTEGER NOT NULL DEFAULT 0, credit INTEGER NOT NULL DEFAULT 0, made_at TEXT, src_key TEXT NOT NULL, UNIQUE(org_id, src_key)
);
CREATE INDEX m7_results_asof ON m7_results(station_id, as_of);
CREATE TABLE m7_stock_month(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), station_id INTEGER NOT NULL REFERENCES stations(id),
  tank_id INTEGER REFERENCES tanks(id), store_no INTEGER, store_name TEXT, month_end TEXT NOT NULL, value INTEGER NOT NULL, entered_at TEXT,
  src_key TEXT NOT NULL, UNIQUE(org_id, src_key)
);
CREATE INDEX audit_entity ON audit(org_id, entity, entity_id);
CREATE INDEX audit_time ON audit(org_id, created_at);
`,
/* v14: sale discounts (amount taken off the price; posted to 4050 «خصومات المبيعات») and bank reconciliation.
   Reconciliation marks journal lines as cleared in a side table — posted lines themselves stay untouched. */
`
ALTER TABLE sales ADD COLUMN discount INTEGER NOT NULL DEFAULT 0 CHECK(discount>=0);
CREATE TABLE bank_recs(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), station_id INTEGER NOT NULL REFERENCES stations(id),
  account_id INTEGER NOT NULL REFERENCES accounts(id), statement_date TEXT NOT NULL, statement_balance INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','final')), note TEXT,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')), finalized_by INTEGER REFERENCES users(id), finalized_at TEXT
);
CREATE UNIQUE INDEX bank_recs_one_draft ON bank_recs(station_id, account_id) WHERE status='draft';
CREATE INDEX bank_recs_acct ON bank_recs(station_id, account_id, statement_date);
CREATE TABLE bank_cleared(line_id INTEGER PRIMARY KEY REFERENCES journal_lines(id), rec_id INTEGER NOT NULL REFERENCES bank_recs(id));
CREATE INDEX bank_cleared_rec ON bank_cleared(rec_id);
`,
/* v15 (0.13.0): speed. The latest M7 result per account and date is read by one index probe instead of a scan,
   and the planner gets table statistics (without them it walked every journal of a station to total one account). */
`CREATE INDEX m7_results_latest ON m7_results(station_id, acno, as_of, kind, made_at, id);
ANALYZE;
`,
/* v16 (0.26.0): covering indexes for the books (docs/PERFORMANCE.md). Every report adds up journal lines by account, by
   journal or by party; with the amounts inside the index SQLite never has to read the table row itself.
   The three replaced indexes are exact prefixes of the new ones, so no query loses an index. No data changes. */
`CREATE INDEX jl_journal_cover ON journal_lines(journal_id, account_id, debit, credit);
CREATE INDEX jl_account_cover ON journal_lines(account_id, journal_id, debit, credit);
CREATE INDEX jl_party_cover ON journal_lines(party_type, party_id, account_id, journal_id, debit, credit);
DROP INDEX jl_journal;
DROP INDEX jl_account;
DROP INDEX jl_party;
CREATE INDEX journals_post_day ON journals(org_id, station_id, status, business_date, source);
CREATE INDEX sales_tank_day ON sales(tank_id, business_date);
ANALYZE;
`,
/* v17 (0.28.0): employees, advances and salary payments, monthly payroll (src/payroll.js, ACCOUNTING-RULES §15).
   Balances are not stored: they come from journal lines with party_type='employee'. Documents are voided, never deleted. */
`CREATE TABLE employees(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), station_id INTEGER NOT NULL REFERENCES stations(id),
  name TEXT NOT NULL, job_title TEXT, phone TEXT, salary INTEGER NOT NULL DEFAULT 0 CHECK(salary>=0), hired_on TEXT,
  active INTEGER NOT NULL DEFAULT 1, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX employees_station ON employees(station_id, active);
CREATE TABLE employee_moves(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), employee_id INTEGER NOT NULL REFERENCES employees(id),
  kind TEXT NOT NULL CHECK(kind IN('advance','salary_pay')), business_date TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
  method TEXT NOT NULL DEFAULT 'cash' CHECK(method IN('cash','bank')), shift_id INTEGER REFERENCES shifts(id), note TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id)
);
CREATE INDEX employee_moves_emp ON employee_moves(employee_id, business_date);
CREATE INDEX employee_moves_shift ON employee_moves(shift_id);
CREATE TABLE payroll_runs(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), station_id INTEGER NOT NULL REFERENCES stations(id),
  month TEXT NOT NULL, business_date TEXT NOT NULL, total_expense INTEGER NOT NULL, total_recovered INTEGER NOT NULL, total_net INTEGER NOT NULL,
  note TEXT, user_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id)
);
CREATE UNIQUE INDEX payroll_runs_one ON payroll_runs(station_id, month) WHERE voided_at IS NULL;
CREATE TABLE payroll_lines(
  id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES payroll_runs(id), employee_id INTEGER NOT NULL REFERENCES employees(id),
  base INTEGER NOT NULL, allowances INTEGER NOT NULL DEFAULT 0, deductions INTEGER NOT NULL DEFAULT 0, recovered INTEGER NOT NULL DEFAULT 0,
  net INTEGER NOT NULL, note TEXT, CHECK(net = base + allowances - deductions - recovered AND net >= 0)
);
CREATE INDEX payroll_lines_run ON payroll_lines(run_id);
CREATE INDEX payroll_lines_emp ON payroll_lines(employee_id);
`,
/* v18 (0.28.1): an employee carried over from an old per-employee ledger account remembers it (payroll.carryOver, KI-20) */
`ALTER TABLE employees ADD COLUMN legacy_account_id INTEGER REFERENCES accounts(id);
CREATE INDEX employees_legacy ON employees(legacy_account_id);
`,
/* v19 (0.35.0): sign-in history — who signed in, out or failed, when, from which device and address (src/logins.js).
   Only attempts on a known account are kept (a stranger's guesses cannot fill the table for an organisation);
   rows older than a year are pruned. sessions.device lets the owner see where each user is signed in. */
`CREATE TABLE login_events(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), user_id INTEGER NOT NULL REFERENCES users(id),
  at TEXT NOT NULL DEFAULT (datetime('now')), kind TEXT NOT NULL CHECK(kind IN('login','logout','failed','signed_out')),
  reason TEXT, ip TEXT, device TEXT
);
CREATE INDEX login_events_org ON login_events(org_id, id);
CREATE INDEX login_events_user ON login_events(user_id, id);
ALTER TABLE sessions ADD COLUMN device TEXT;
`,
/* v20 (0.44.0): meter readings and the daily posting, as the old system worked (docs/M7-GAP-ANALYSIS.md G-01,
   src/readings.js, ACCOUNTING-RULES §16). A pump is one meter (counter) of a machine: machine_no + counter_no let people
   type the machine number as they did. Readings change no balance; a daily posting turns the pending readings of one day,
   fuel and price into that day's credit sales (one per customer line) and cash sales (the rest) in one transaction.
   Existing pumps get their machine and counter from their names («… — عداد 2» = counter 2), machines numbered in order. */
{ sql: `
ALTER TABLE pumps ADD COLUMN machine_no INTEGER;
ALTER TABLE pumps ADD COLUMN counter_no INTEGER NOT NULL DEFAULT 1 CHECK(counter_no BETWEEN 1 AND 9);
CREATE TABLE daily_postings(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), client_id TEXT NOT NULL, no INTEGER NOT NULL,
  business_date TEXT NOT NULL, fuel_id INTEGER NOT NULL REFERENCES fuels(id), price_e4 INTEGER NOT NULL CHECK(price_e4>0),
  quantity_ml INTEGER NOT NULL DEFAULT 0, amount INTEGER NOT NULL DEFAULT 0, credit_ml INTEGER NOT NULL DEFAULT 0, credit_amount INTEGER NOT NULL DEFAULT 0,
  ref TEXT, note TEXT, user_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  voided_at TEXT, void_reason TEXT, void_by INTEGER REFERENCES users(id),
  UNIQUE(station_id, no), UNIQUE(station_id, client_id)
);
CREATE INDEX daily_postings_day ON daily_postings(station_id, business_date);
CREATE TABLE meter_readings(
  id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL REFERENCES stations(id), client_id TEXT NOT NULL, no INTEGER NOT NULL,
  business_date TEXT NOT NULL, ref TEXT, note TEXT, user_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  cancelled_at TEXT, cancel_reason TEXT, cancel_by INTEGER REFERENCES users(id),
  UNIQUE(station_id, no), UNIQUE(station_id, client_id)
);
CREATE INDEX meter_readings_day ON meter_readings(station_id, business_date);
CREATE TABLE meter_reading_lines(
  id INTEGER PRIMARY KEY, reading_id INTEGER NOT NULL REFERENCES meter_readings(id), pump_id INTEGER NOT NULL REFERENCES pumps(id),
  prev_ml INTEGER NOT NULL CHECK(prev_ml>=0), curr_ml INTEGER NOT NULL, quantity_ml INTEGER NOT NULL CHECK(quantity_ml>0 AND quantity_ml=curr_ml-prev_ml),
  price_e4 INTEGER NOT NULL CHECK(price_e4>0), amount INTEGER NOT NULL CHECK(amount>=0), posting_id INTEGER REFERENCES daily_postings(id),
  UNIQUE(reading_id, pump_id)
);
CREATE INDEX meter_reading_lines_pump ON meter_reading_lines(pump_id, posting_id);
CREATE INDEX meter_reading_lines_posting ON meter_reading_lines(posting_id);
ALTER TABLE sales ADD COLUMN posting_id INTEGER REFERENCES daily_postings(id);
CREATE INDEX sales_posting ON sales(posting_id) WHERE posting_id IS NOT NULL;
`, after: pumpMachines },
/* v21 (0.46.0): the paper invoice / card number of a sale (docs/M7-GAP-ANALYSIS.md G-02) in its own column. sales.bill keeps
   what the importer put there (the old system's station bill number, MBMID); the daily posting of 0.44 wrote the paper number
   into bill, so those credit lines move over. A repeated number for the same customer is a warning the user may override. */
`
ALTER TABLE sales ADD COLUMN paper_no TEXT;
UPDATE sales SET paper_no=bill WHERE posting_id IS NOT NULL AND pay_type='credit' AND bill IS NOT NULL AND bill<>'';
CREATE INDEX sales_paper_no ON sales(station_id, customer_id, paper_no) WHERE paper_no IS NOT NULL;
`,
/* v22 (0.47.0): the month-end close cycle (src/close.js). orgs.locked_through stays the lock L.assertOpen reads; period_closes
   records each month's close (who, when, the warnings accepted, the month report as it stood) and its reopening (who, why).
   orgs.close_start = the first month closed with the checks. An organisation already locked gets its months up to the lock
   marked «before the cycle», so the record and the lock agree from the start. */
{ sql: `
ALTER TABLE orgs ADD COLUMN close_start TEXT;
CREATE TABLE period_closes(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), month TEXT NOT NULL CHECK(length(month)=7),
  kind TEXT NOT NULL DEFAULT 'cycle' CHECK(kind IN('cycle','before_cycle')), status TEXT NOT NULL DEFAULT 'closed' CHECK(status IN('closed','reopened')),
  closed_by INTEGER REFERENCES users(id), closed_at TEXT NOT NULL DEFAULT (datetime('now')),
  checks_json TEXT, warnings_json TEXT, report_json TEXT,
  reopened_by INTEGER REFERENCES users(id), reopened_at TEXT, reopen_reason TEXT,
  CHECK(status='closed' OR reopen_reason IS NOT NULL)
);
CREATE UNIQUE INDEX period_closes_one ON period_closes(org_id, month) WHERE status='closed';
CREATE INDEX period_closes_org ON period_closes(org_id, month);
`, after: closesFromLock },
/* v23 (0.50.0): the old system's customer card fields (G-20: kind, region, tax number, notes) and an accepted range for each
   currency's rate (G-15: a rate outside it is a warning the user may override). */
`
ALTER TABLE customers ADD COLUMN kind TEXT;
ALTER TABLE customers ADD COLUMN region TEXT;
ALTER TABLE customers ADD COLUMN tax_no TEXT;
ALTER TABLE customers ADD COLUMN note TEXT;
ALTER TABLE currencies ADD COLUMN min_rate_e6 INTEGER CHECK(min_rate_e6 IS NULL OR min_rate_e6>0);
ALTER TABLE currencies ADD COLUMN max_rate_e6 INTEGER CHECK(max_rate_e6 IS NULL OR max_rate_e6>0);
`,
/* v24 (0.52.0): one user's own grants (allow=1) and refusals (allow=0) on top of the role's permissions (G-18). */
`
CREATE TABLE IF NOT EXISTS user_perms(
  user_id INTEGER NOT NULL REFERENCES users(id), perm TEXT NOT NULL, allow INTEGER NOT NULL CHECK(allow IN(0,1)),
  PRIMARY KEY(user_id, perm)
) WITHOUT ROWID;
`,
/* v25 (0.54.0): WhatsApp / SMS messages — the org's own templates, and a log of messages opened (no text kept). */
`
CREATE TABLE IF NOT EXISTS msg_templates(
  org_id INTEGER NOT NULL REFERENCES orgs(id), key TEXT NOT NULL, body TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')), updated_by INTEGER REFERENCES users(id),
  PRIMARY KEY(org_id, key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS msg_log(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), station_id INTEGER NOT NULL REFERENCES stations(id),
  user_id INTEGER REFERENCES users(id), at TEXT NOT NULL DEFAULT (datetime('now')),
  kind TEXT NOT NULL, channel TEXT NOT NULL CHECK(channel IN('wa','sms')),
  party_type TEXT CHECK(party_type IN('customer','supplier')), party_id INTEGER, ref_id INTEGER
);
CREATE INDEX IF NOT EXISTS msg_log_st ON msg_log(station_id, at);
`,
/* v26 (0.55.0): automatic WhatsApp (Meta Cloud API) — the org's settings (token sealed with APP_SECRET), the outbox the
   sender works through, and a per-party «no automatic messages» flag (ADR-51). */
`
CREATE TABLE IF NOT EXISTS wa_settings(
  org_id INTEGER PRIMARY KEY REFERENCES orgs(id), enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),
  phone_id TEXT, token TEXT, lang TEXT NOT NULL DEFAULT 'ar', kinds TEXT NOT NULL DEFAULT '{}', templates TEXT NOT NULL DEFAULT '{}',
  owner_phone TEXT, day_hour INTEGER CHECK(day_hour IS NULL OR day_hour BETWEEN 0 AND 23),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')), updated_by INTEGER REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS wa_outbox(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), station_id INTEGER NOT NULL REFERENCES stations(id),
  kind TEXT NOT NULL, party_type TEXT CHECK(party_type IN('customer','supplier')), party_id INTEGER, ref_id INTEGER, ref_date TEXT,
  to_number TEXT NOT NULL, template TEXT NOT NULL, lang TEXT NOT NULL, params TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN('queued','sent','failed','cancelled')),
  tries INTEGER NOT NULL DEFAULT 0, next_at TEXT NOT NULL DEFAULT (datetime('now')), last_error TEXT, wa_id TEXT,
  user_id INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')), sent_at TEXT
);
CREATE INDEX IF NOT EXISTS wa_outbox_due ON wa_outbox(status, next_at);
CREATE INDEX IF NOT EXISTS wa_outbox_st ON wa_outbox(station_id, created_at);
ALTER TABLE customers ADD COLUMN msg_off INTEGER NOT NULL DEFAULT 0;
ALTER TABLE suppliers ADD COLUMN msg_off INTEGER NOT NULL DEFAULT 0;
`,
/* v27 (0.56.0): Telegram as a second automatic channel (ADR-52). A customer / supplier / owner is linked to the station's bot
   by a random one-time code in a t.me link (never the party's id); the chat id the bot sees on /start is kept here. The
   outbox keeps the written text (the Telegram message) and the channel that delivered it; every try on every channel is a
   row in msg_attempts (also the PDF files sent to Telegram). The bot token itself lives in data/telegram.json, not here. */
`
CREATE TABLE IF NOT EXISTS tg_links(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id),
  party_type TEXT NOT NULL CHECK(party_type IN('customer','supplier','owner')), party_id INTEGER NOT NULL,
  code TEXT NOT NULL UNIQUE, chat_id TEXT, tg_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), linked_at TEXT,
  UNIQUE(org_id, party_type, party_id)
);
CREATE INDEX IF NOT EXISTS tg_links_chat ON tg_links(org_id, party_type, chat_id);
ALTER TABLE wa_outbox ADD COLUMN text TEXT;
ALTER TABLE wa_outbox ADD COLUMN channel TEXT CHECK(channel IS NULL OR channel IN('wa','tg'));
CREATE TABLE IF NOT EXISTS msg_attempts(
  id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES orgs(id), station_id INTEGER REFERENCES stations(id),
  outbox_id INTEGER REFERENCES wa_outbox(id), kind TEXT NOT NULL, party_type TEXT, party_id INTEGER,
  channel TEXT NOT NULL CHECK(channel IN('wa','tg')), ok INTEGER NOT NULL CHECK(ok IN(0,1)), error TEXT, file_name TEXT,
  user_id INTEGER REFERENCES users(id), at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS msg_attempts_box ON msg_attempts(outbox_id);
CREATE INDEX IF NOT EXISTS msg_attempts_st ON msg_attempts(station_id, at);
`,
/* v28 (0.58.0): WhatsApp webhooks + PDF files from the station number (ADR-54). Meta tells the server afterwards what became of
   each message it accepted (dlv: sent → delivered → read, or failed with Meta's reason); the webhook is checked with the Meta
   app's secret (sealed like the token) and a random verify token. wa_inbound keeps only WHEN a number last wrote to the station
   (the 24-hour window in which a free-form document may be sent at no template cost) — never what it wrote. */
`
ALTER TABLE wa_settings ADD COLUMN app_secret TEXT;
ALTER TABLE wa_settings ADD COLUMN verify_token TEXT;
ALTER TABLE wa_settings ADD COLUMN hook_at TEXT;
ALTER TABLE wa_outbox ADD COLUMN dlv TEXT CHECK(dlv IS NULL OR dlv IN('sent','delivered','read','failed'));
ALTER TABLE wa_outbox ADD COLUMN dlv_at TEXT;
ALTER TABLE wa_outbox ADD COLUMN dlv_error TEXT;
CREATE INDEX IF NOT EXISTS wa_outbox_waid ON wa_outbox(wa_id);
ALTER TABLE msg_attempts ADD COLUMN wa_id TEXT;
ALTER TABLE msg_attempts ADD COLUMN to_number TEXT;
ALTER TABLE msg_attempts ADD COLUMN dlv TEXT CHECK(dlv IS NULL OR dlv IN('sent','delivered','read','failed'));
ALTER TABLE msg_attempts ADD COLUMN dlv_at TEXT;
ALTER TABLE msg_attempts ADD COLUMN dlv_error TEXT;
CREATE INDEX IF NOT EXISTS msg_attempts_waid ON msg_attempts(wa_id);
CREATE TABLE IF NOT EXISTS wa_inbound(
  org_id INTEGER NOT NULL REFERENCES orgs(id), phone TEXT NOT NULL, last_at TEXT NOT NULL,
  PRIMARY KEY(org_id, phone)
);
`,
/* v29 (0.59.0): WhatsApp without the payment wall (ADR-55). provider = 'meta' (Cloud API direct) | '360dialog' (a Meta partner paid
   with prepaid credit; same message format, its own address and key). route = which WhatsApp the sender tries and in what order:
   'cloud' | 'web' (a phone linked by QR, unofficial) | 'cloud_web' | 'web_cloud'. via = which of the two carried a message.
   no_cloud = Meta reported the message failed after accepting it: the sender passes it to the next way instead. */
`
ALTER TABLE wa_settings ADD COLUMN provider TEXT NOT NULL DEFAULT 'meta' CHECK(provider IN('meta','360dialog'));
ALTER TABLE wa_settings ADD COLUMN route TEXT NOT NULL DEFAULT 'cloud' CHECK(route IN('cloud','web','cloud_web','web_cloud'));
ALTER TABLE wa_settings ADD COLUMN web_daily INTEGER NOT NULL DEFAULT 150 CHECK(web_daily BETWEEN 1 AND 1000);
ALTER TABLE wa_outbox ADD COLUMN via TEXT CHECK(via IS NULL OR via IN('cloud','web'));
ALTER TABLE wa_outbox ADD COLUMN no_cloud INTEGER NOT NULL DEFAULT 0;
ALTER TABLE msg_attempts ADD COLUMN via TEXT CHECK(via IS NULL OR via IN('cloud','web'));
`,
/* v30 (0.62.0): one key per money document (ADR-58). The screen sends `client_id` (one random key per «save», like the sales' own);
   the server remembers, in the same transaction as the document, who used it, for what kind of document, a hash of the request and
   the answer, so a second «save» after a lost reply gets the FIRST answer back instead of a second payment / voucher / expense /
   delivery. Additive only: no existing table changes. A key is forgotten after 60 days (pruned when a new key is stored). */
`
CREATE TABLE IF NOT EXISTS idem_keys(
  station_id INTEGER NOT NULL REFERENCES stations(id),
  client_id  TEXT NOT NULL,
  kind       TEXT NOT NULL,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  req_hash   TEXT NOT NULL,
  response   TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(station_id, client_id)
);
CREATE INDEX IF NOT EXISTS idem_keys_at ON idem_keys(created_at);
`
];

/** v22: an organisation that already has a lock gets one «before the cycle» row per whole month up to it (from its first journal);
    the cycle then starts at the month after the last whole month. A lock in the middle of a month stays as it is. */
function closesFromLock(db) {
  for (const o of db.prepare('SELECT id, locked_through FROM orgs WHERE locked_through IS NOT NULL').all()) {
    const first = db.prepare('SELECT MIN(business_date) d FROM journals WHERE org_id=?').get(o.id).d;
    const lockMonth = o.locked_through.slice(0, 7), end = new Date(Date.UTC(+lockMonth.slice(0, 4), +lockMonth.slice(5), 0)).toISOString().slice(0, 10);
    const lastWhole = end === o.locked_through ? lockMonth : new Date(Date.UTC(+lockMonth.slice(0, 4), +lockMonth.slice(5) - 2, 1)).toISOString().slice(0, 7);
    const next = new Date(Date.UTC(+lastWhole.slice(0, 4), +lastWhole.slice(5), 1)).toISOString().slice(0, 7);
    if (first) for (let m = first.slice(0, 7); m <= lastWhole; m = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 1)).toISOString().slice(0, 7))
      db.prepare("INSERT INTO period_closes(org_id,month,kind,status,checks_json) VALUES(?,?,'before_cycle','closed',?)").run(o.id, m, JSON.stringify({ before_cycle: true, from_lock: o.locked_through }));
    db.prepare('UPDATE orgs SET close_start=? WHERE id=?').run(next, o.id);
  }
}

/** v20: the machine and counter of each existing pump, from its name («… — عداد N» = counter N of the machine «…»);
    machines are numbered in the order they were first added. Also used by test/readings.test.js. */
function pumpMachines(db) {
  const SUFFIX = / \u2014 \u0639\u062f\u0627\u062f (\d)$/;   // « — عداد N» as scripts/import-m7.js names them
  for (const { station_id: sid } of db.prepare('SELECT DISTINCT station_id FROM pumps').all()) {
    const machines = new Map();
    for (const p of db.prepare('SELECT id, name FROM pumps WHERE station_id=? ORDER BY id').all(sid)) {
      const m = SUFFIX.exec(p.name), base = m ? p.name.slice(0, m.index) : p.name;
      if (!machines.has(base)) machines.set(base, machines.size + 1);
      db.prepare('UPDATE pumps SET machine_no=?, counter_no=? WHERE id=?').run(machines.get(base), m ? Number(m[1]) : 1, p.id);
    }
  }
}

/* How hard a commit is pushed to the disk (KI-42, ADR-59). With WAL, NORMAL keeps the file consistent after a power cut but the last answered
   commits can be gone; FULL syncs the log on every commit, so «saved» on the screen is on the disk. DB_SYNC=normal|full — anything else
   (a typo) is FULL: a durability setting must never get weaker by accident. */
const SYNC_MODES = { normal: 'NORMAL', full: 'FULL' };
const syncMode = (v) => SYNC_MODES[String(v || '').trim().toLowerCase()] || 'FULL';

function openDb(path, sync = process.env.DB_SYNC) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=${syncMode(sync)};`);
  let v = db.prepare('PRAGMA user_version').get().user_version;
  for (; v < MIGRATIONS.length; v++) {
    const m = typeof MIGRATIONS[v] === 'string' ? { sql: MIGRATIONS[v] } : MIGRATIONS[v];
    if (m.fkOff) db.exec('PRAGMA foreign_keys=OFF');          // table rebuilds (SQLite 12-step procedure)
    db.exec('BEGIN');
    try {
      db.exec(m.sql); if (m.after) m.after(db);
      if (m.fkOff) { const bad = db.prepare('PRAGMA foreign_key_check').all(); if (bad.length) throw new Error('Foreign key check failed after migration ' + (v + 1)); }
      db.exec(`PRAGMA user_version=${v + 1}`); db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    finally { if (m.fkOff) db.exec('PRAGMA foreign_keys=ON'); }
  }
  /* keep the planner's statistics fresh as the books grow (cheap: re-analyses only tables that changed a lot) */
  try { db.exec('PRAGMA optimize=0x10002'); } catch { /* statistics are an optimisation only */ }
  return db;
}

/** Run fn inside an IMMEDIATE transaction (writers serialize; no lost updates). Nested calls become savepoints. */
function tx(db, fn) {
  if (db.__inTx) {
    const sp = 'sp' + (db.__sp = (db.__sp || 0) + 1);
    db.exec(`SAVEPOINT ${sp}`);
    try { const r = fn(); db.exec(`RELEASE ${sp}`); return r; }
    catch (e) { try { db.exec(`ROLLBACK TO ${sp}`); db.exec(`RELEASE ${sp}`); } catch {} throw e; }
  }
  db.exec('BEGIN IMMEDIATE'); db.__inTx = true;
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
  finally { db.__inTx = false; }
}

module.exports = { openDb, tx, MIGRATIONS, pumpMachines };
