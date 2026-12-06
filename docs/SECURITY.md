# SECURITY — FuelPro
Verified 2026-11-23 against `src/auth.js`, `src/server.js`, `src/services.js`, `src/backup.js`.

## Roles and permissions (`PERMS` in `src/auth.js`)
| Role | Scope | Can do |
|---|---|---|
| `owner`, `admin` | whole org (`ORG_WIDE`) | everything (`*`), incl. users, backups, year close |
| `manager` | assigned stations | operations + void, back-date, deliveries, expenses, transfers, prices, config, suppliers, cash moves, shift approval, vouchers, journal read, reports, audit |
| `accountant` | assigned stations | customers, payments, expenses, suppliers, shift approval, journals (create/post/reverse), period lock, account edit, vouchers, reports, audit |
| `supervisor` | assigned stations | operations + void sale, deliveries, expenses, stock count, cash moves, reports |
| `cashier` | assigned stations | read, sell, add customer, take payment, open/close shift |
| `viewer` | assigned stations | read + reports |
Base operations `OPS` = read, sale.create, customer.create, payment.create, shift.open, shift.close.
Every route checks `need(user, perm)` on the server; the menu (`NAV` in `public/app.js`) only hides what the user can't use.
- **Reads of payroll and suppliers (0.61.2, ADR-57):** employees, advances, payroll runs, suppliers, what is owed to them and their statements need one of `payroll.manage` / `payroll.pay` / `report.read` (payroll) or `supplier.manage` / `supplier.pay` / `report.read` (suppliers), through `S.needAny` — the same «or» as the screens (`SCREEN_PERMS`). Plain `read`, which every role has, is not enough. Boxes, deliveries, expenses, transfers and stock moves still are (KI-41).
- **Own permissions per user (0.52.0, ADR-48):** table `user_perms(user_id, perm, allow)`. A grant (1) or refusal (0) on one user wins over the role for any name in `auth.GRANTABLE`, which is every role permission except `read`. Owner/admin are not adjustable, and `users.manage` is never grantable. Rows are read in `loadSession` on each request, so changes apply at once. Changes are audited with before/after. `GET /api/users/perms` gives the catalogue. `copy_from` copies role and rows.
- **Control permissions (G-19):** `doc.backdate` (vouchers/expenses/deliveries before today), `sale.backdate` (sales), `sale.belowcost` (a discount or list price under the average stock cost: warning with it, refusal without).

## Isolation
- Every query is scoped by `org_id`; station routes go through `scoped()` (`src/services.js`) using `user_stations`. A station or record from another org/station answers **404** (existence is not revealed). Tested in `api.test.js` and `erp.test.js`.
- Mixed-currency stations are never summed together.

## Authentication
- Passwords: scrypt (`hashPassword`/`verifyPassword`), policy ≥10 chars (`checkPasswordPolicy`); dummy hash for unknown users (timing).
- Sessions: random token in cookie `sid` (HttpOnly, SameSite=Strict, `Secure` when `COOKIE_SECURE=1`), stored **hashed** in `sessions`, 7 days. Password change/reset signs out other devices.
- Login throttling (`assertNotLocked`/`recordFail`, ADR-57): 5 wrong sign-ins per (address, e-mail) and **30 per address whatever the e-mail** lock for 15 minutes, checked before the (synchronous) password hash; a success does not refill the address's budget; IPv6 is keyed by its /64; the tables never lift a lock in force. Separate throttling for 2FA codes (10 per account) and reset requests.
- 2FA: TOTP RFC 6238 with replay guard (`totp_last_step`), recovery codes stored hashed, secrets sealed with AES-256-GCM using `APP_SECRET`. `scripts/reset-2fa.js` for lock-outs.
- Password reset: single-use, expiring token; link built from `APP_URL`, never the Host header; same answer for unknown e-mails.

- Sign-in history (0.35.0, `src/logins.js`, table `login_events`): every sign-in, sign-out and failed attempt (wrong password, wrong 2FA code, locked, disabled account) on a **known** account, with UTC time, IP and a short device label (never the raw User-Agent). Attempts on unknown e-mails are not stored. Readable only by owner/admin of the same organisation; kept 365 days. Owner/admin can end all sessions of another user (`POST /api/users/:id/signout`, audited `user.signout`).

## Request protection (`src/server.js`)
CSRF: writes must be same-origin and JSON. Static files: path-traversal check. Security headers via `secHeaders()`: CSP `default-src 'self'; script-src 'self'; style-src 'self'` (no inline scripts or styles), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, HSTS when `COOKIE_SECURE=1`. Parameterised SQL only.

## Audit
`audit` table: org, station, user, action, entity, id, detail, time. Written in the same transaction as the operation. Screen «سجل التدقيق» (`audit.read`).

## Secrets and private data
- Secrets come from the environment (`.env`, never committed; `.env.example` has placeholders only). Keep `APP_SECRET` stable — changing it breaks existing 2FA secrets.
- `بيانات-الدخول.txt` in the laptop project folder holds login details: never read, copy or publish it.
- `data/*.db` contains real customer and financial data: never upload, publish or paste into chats/docs.
- Backups can only be listed/downloaded by owner/admin (`backup.can`).

## Known risks / gaps
- Running on `http://localhost` on the laptop: fine locally; anyone reaching port 3000 on the LAN could reach the login page (VERIFIED: `server.listen(port, process.env.HOST || '0.0.0.0')`). Prefer `HOST=127.0.0.1` unless LAN access is wanted.
- No independent penetration test; no error monitoring.
- Backups live on the same disk as the DB — copy them off the laptop regularly.

## Behind a tunnel (0.11.0)
HOST=127.0.0.1, Secure cookies, HSTS, TRUST_PROXY with CF-Connecting-IP, APP_SECRET from data\app-secret.txt. Recommend two-factor sign-in for every account before sharing the public address.
