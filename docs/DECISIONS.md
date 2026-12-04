# DECISIONS — Architecture Decision Records
Dates are when the decision is first visible in the CHANGELOG or sessions (REPORTED unless noted). Add new ADRs at the end.

### ADR-01 Zero dependencies, Node built-ins only (0.1, 2026-11)
- **Decision:** `node:http`, `node:sqlite`, `node:crypto`; own SMTP, TOTP, QR. **Why:** installable on any laptop with just Node; nothing to break or audit. **Alternatives:** Express/Prisma/React. **Consequences:** more hand-written code; Node ≥22.5 required. **Evidence:** `package.json` has no dependencies.

### ADR-02 SQLite (WAL) on one file (0.1)
- **Why:** zero admin, atomic transactions, easy backup (`VACUUM INTO`). **Alternative:** PostgreSQL (planned for multi-server). **Consequence:** one server process per DB. **Evidence:** `src/db.js`.

### ADR-03 Integer money, BigInt arithmetic (0.1)
- **Why:** no rounding drift. **Evidence:** `src/money.js`, `test/money.test.js`.

### ADR-04 Balances derived from documents; immutability enforced by DB triggers (0.4)
- **Why:** trustworthy books; a bug or manual SQL can't silently change history. **Consequence:** corrections only by void/reversal. **Evidence:** triggers in `src/db.js`.

### ADR-05 Perpetual stock at weighted-average cost (0.4)
- **Alternative:** periodic stock (what M7 used). **Consequence:** accounts 33807/411005 differ from M7 after import (accepted). **Evidence:** `L.stockMove`.

### ADR-06 Seven roles, server-side checks, station assignment (0.4)
- **Evidence:** `PERMS` in `src/auth.js`, `erp.test.js`.

### ADR-07 Vanilla JS SPA without a build step (0.1–0.6)
- **Why:** ships as static files in the zip; works offline as a PWA shell. **Consequence:** large hand-written UI files.

### ADR-08 Import the real M7 year into a NEW database (2026-11-22)
- **Decision:** `scripts/import-m7.js` builds a fresh DB from the SQLite copy of the Oracle export; nothing is written to the source; verified with `reconcile-m7.js`. **Consequence:** the imported DB became the real `fuelpro.db`.

### ADR-09 Code-only delivery once real work starts (2026-11-22)
- **Decision:** never replace `data\fuelpro.db`; ship only the program zip; check `audit` for user activity before any data operation. **Why:** the owner now enters real transactions.

### ADR-10 Year close as a reversible journal (0.6.0, 2026-11-22)
- **Decision:** one `year_close` journal per station into 3900, optional period lock; income statement ignores it. **Alternative:** closing by zeroing accounts. **Evidence:** `src/reports.js`, `test/reports.test.js`.

### ADR-11 Automatic column fit + unified print letterhead, Dubai font (0.6.1, 2026-11-22)
- **Why:** owner asked for formal, error-free statements. **Consequence:** Dubai only on Windows; fallbacks Segoe UI/Tahoma. **Evidence:** `fitTable` and `printNode` in `public/app.js`, print block in `public/app.css`.

### ADR-12 Project knowledge lives in the repo (`CLAUDE.md` + `docs/` + `.claude/skills/`) (2026-11-23)
- **Why:** sessions should resume without re-explaining; cloud containers are temporary. **Consequence:** every task ends by updating PROGRESS/NEXT-TASK/SESSION-HISTORY. **Alternative:** relying on chat history (lost and expensive to re-read).

### ADR-13 Cash-flow statement by the direct method, classified by account (0.7.0, 2026-11-23)
- **Decision:** derive flows from journals that touch a box, attributing each box movement to the other accounts of its journal; classify by system account, fixed-asset register, imported group code (11/214 investing; 216/217/224/227 financing), then account type. No schema change.
- **Why:** exact integer reconciliation with the boxes, works for both the FuelPro chart and the imported M7 tree. **Alternative:** indirect method from net profit and balance-sheet changes (needs a reliable current/non-current split the imported tree does not give). **Evidence:** `src/ops.js` `cashFlow`, `test/reports.test.js`; checked read-only on the real books: reconciled, 56 ms for 11 months.

### ADR-14 Old-system history goes into the normal tables and screens; earlier years only as results (0.8.0, 2026-11-23)
- **Decision:** edit copies, approvals, closing runs and the sign-in log become `audit` rows (actions `m7.*`, old local time converted to UTC, linked to the journal by document number); old users become inactive `users` (placeholder e-mail `@old-system.invalid`, activation needs a real e-mail); old rates go into `exchange_rates`. Only data with no FuelPro table is kept apart: `m7_results` (shown in «الأرباح الشهرية») and `m7_stock_month` (shown in «الجرد الشهري»). Every row has a source key, so a second run adds nothing.
- **Why:** the owner rejected a separate archive screen ("same screens and tables"). He chose monthly summary journals for 2020–2025, but analysis showed BAL_ACC is not a full balance sheet (17–58 accounts per date, 0 of 30 balances match the 2026 opening entry): such journals would give wrong books, so earlier years are shown as the old system's results instead. **Evidence:** `src/m7archive.js`, `test/m7-history.test.js`, trial on a copy (books unchanged, second run adds 0).

### ADR-15 Sale discount as a contra-revenue line; bank reconciliation as marks beside the books (0.9.0, 2026-11-23)
Discounts post to a separate account 4050 so list sales and discounts stay visible; VAT follows the amount paid. Bank reconciliation stores only cleared flags (`bank_cleared`), so immutable journals stay untouched and reopening is possible without reversals.

### ADR-16 Alerts are computed on request, never stored (0.10.0, 2026-11-23)
A stored alert can disagree with the books; computing from the live data keeps one source of truth. The bell refreshes every 5 minutes and after each screen; the list links to the screen that fixes it.

### ADR-17 Go online in two phases: laptop + Cloudflare Tunnel now, PostgreSQL later (0.11.0, 2026-11-23)
Owner chose the laptop + tunnel (free, data stays local) and a two-phase database move. Phase 2 replaces the synchronous node:sqlite layer with PostgreSQL behind the same tests, then the data is moved after reconciliation.

### ADR-18 A sign-in-free snapshot of the real data lives in the private repository (2026-11-23)
The owner develops from the cloud and asked for his real data there. `scripts/dev-snapshot.js` makes `dev-data/fuelpro-snapshot.db` (VACUUM INTO) and removes every password hash, session, reset token, recovery code and two-factor secret; business data (customers, suppliers, journals) stays. The repository is private (`MoTaher77/fuelpro-erp`). Refreshing it is a manual step on the laptop (`node scripts/dev-snapshot.js`, then commit). Git keeps old snapshots in history: if a snapshot must ever disappear, the repository history has to be rewritten.

### ADR-19 Cloud hosting is authorised; moving real data stays a separate decision (2026-11-23)
The owner explicitly allowed deploying the full app (Node + SQLite on a persistent disk) to a cloud host, reachable over HTTPS from any device. Rule in `CLAUDE.md` §5 changed from "never without request" to "allowed; real-data copy needs a separate OK". Safeguards kept: separate demo/production disks (`render.yaml`), `.dockerignore` keeps `data/`, `dev-data/`, `*.db`, `.env*` out of the image, secrets only in the host dashboard, backup before any migration, `scripts/smoke-online.js` to verify a deployment. SQLite on one disk fits a single instance; PostgreSQL (Phase 2) is needed for several instances.

### ADR-20 Online demo as a Claude Artifact running the real server code (2026-11-23)
The owner wants FuelPro usable from phone and laptop entirely inside Claude, without Render/Railway/ChatGPT/Codex (supersedes ADR-19's hosting plan). Chosen: bundle the unchanged `src/` into the page with small shims (Buffer, hashes, scrypt, path, fs, http) and sql.js as the SQLite engine; the app's own front end talks to it through `fetch`. The database file is stored in the Artifact's `db` capability as content-addressed gzip blocks plus one state document, so a save is atomic from the reader's view. Rejected: rewriting features for the page (would fork the accounting rules), a fake API (forbidden: no imitation of financial results). Proof: all non-backup tests pass on sql.js (`web/sqljs-hook.mjs`), plus `test/artifact-runtime.test.js` (save → reopen → identical books). Limits: no printing, no file backups or SMTP in the page, one writer at a time, demo data only.
Addendum 2026-11-23: the owner explicitly approved loading the real-data snapshot into a second private Artifact («FuelPro المحطة»). Safeguards: snapshot has no password hashes/sessions/2FA secrets, a throwaway admin is the only working sign-in, the page is private, demo and station pages have separate storage.

### ADR-21 Phase 2 (PostgreSQL) is postponed until a server exists (2026-11-23, proposed — owner to confirm)
Measured scope in `docs/PHASE2-POSTGRES.md`: 361 synchronous prepare calls, no async anywhere, 9 triggers, no driver (zero dependencies), no PostgreSQL server in the sandbox; and no always-on host is allowed by CLAUDE.md §5. The laptop + tunnel + SQLite WAL covers the current need. Revisit on a second paying station, an approved host, or real concurrent branches.

### ADR-22 External libraries and dev tools are allowed (2026-11-23, owner's instruction)
The owner interrupted the hand-written PostgreSQL client and asked for the standard libraries and tools. Installed with a committed `package-lock.json`: runtime `pg` 8 (PostgreSQL driver for Phase 2); dev `eslint` + `@eslint/js` + `globals` (lint, errors fail CI), `sql.js` 1.10.3 exact (the Claude page's SQLite engine, used by tests and the Artifact build), `playwright` (browser checks). Rule kept: the SQLite mode runs with no installed package (`pg` is loaded lazily only when a PostgreSQL URL is set), so the laptop does not have to run `npm install` after `git pull` until it switches to PostgreSQL. CI runs `npm ci`, `npm run lint`, `npm test` and the Artifact job. `npm audit`: 0 vulnerabilities at install time. Supersedes the zero-dependency statement of earlier docs.

### ADR-23 Speed comes from measurement, never from cached balances (0.26.0, 2026-11-24)
Every optimisation in 0.26.0 was measured first (`scripts/bench-api.js`, `scripts/bench-pages.js`, Chrome CPU profiles) and proved harmless with `scripts/compare-dump.js` (every API answer byte-identical before/after, on the real-data snapshot copy and on a 100k-journal demo). Chosen: HTTP compression + ETag, covering indexes (schema v16), grouped queries instead of one per party (N+1), shorter SQL plans, fewer DOM rows and layouts. **Rejected: caching balances, reports or summary tables** — a cached figure can be shown as final while the books have moved (owner's rule); balances stay Σ journal_lines / Σ stock_moves in the same request. The bell's alert badge (a reminder, not a figure) is re-checked at most every 2 minutes; opening the bell always re-reads the books. If a later size needs more (see `docs/PERFORMANCE.md` §Next), the next step is a trigger-maintained daily total table written in the same transaction as the journal, never a time-based cache.

### ADR-24 Front end stays vanilla JS without a build step; React/TypeScript not adopted now (0.26.0, 2026-11-24)
Assessed React + TypeScript + Vite + Tailwind/shadcn + TanStack (owner's candidate list). Measured: the slow screens were slow because of 533 KB uncompressed downloads, 36k `Intl` formatter constructions, up to 300 forced layouts per screen and 2,000-row tables — none of which a framework fixes, and all of which were fixed in place (phone, median of 3 on the snapshot copy: journal book 9.5 s → 2.7 s, accounts 4.8 s → 1.2 s, first open 4.0 s → 2.2 s, reload 3.7 s → 1.1 s). A rewrite would touch ~9,000 lines of UI, every printed document (owner's printouts are the acceptance test, KI-07), the Artifact edition (serves `public/` unchanged, no bundler) and the "runs with nothing installed" rule — high risk to a system in daily use for no measured gain. Kept: plain JS + `FPFMT` cached formatters + "show more / show all" for long lists (printing/PDF/Excel keep every row). TypeScript is adopted as **type checking only** (`npm run typecheck`, `// @ts-check` per file, CI) so files can be typed one by one without a build. Revisit if a second front end (mobile app) or a team of developers appears.

### ADR-25 SQLite stays the production engine; PostgreSQL remains Phase 2 (0.26.0, 2026-11-24)
Compared for the actual operation (one laptop, offline-first, Windows, Artifact edition on sql.js, no always-on host allowed): SQLite (WAL, covering indexes) answers every simple read under 15 ms and the heaviest year reports under 70 ms on one year of real data; at 100k journals (≈ 7 years of the station) simple reads stay under 30 ms and only the analytics dashboard and the alert check exceed 250 ms; at 480k journals (demo, 20 years) lists stay under 65 ms while year-wide reports take 0.3–1.4 s (next step: trigger-maintained totals, PERFORMANCE §9). PostgreSQL would add a server to install, run and back up on the laptop and a round trip per query through the Phase 2 bridge (`src/pg/`), and cannot run inside the Artifact page. D1 is excluded (external host). Decision: keep SQLite; PostgreSQL stays the Phase 2 path of ADR-21 (bridge built, stages B–E open) for the day several stations write to one central server. No migration of the live data was attempted (CLAUDE.md §5).

### ADR-26 FuelPro on the owner's own VPS (0.27.0, 2026-11-24, owner's instruction)
The owner asked to run FuelPro on a real VPS. This is the owner's own server (no platform-as-a-service; Render/Railway/ChatGPT/Codex stay excluded, ADR-20). Chosen: plain Ubuntu/Debian + systemd + Caddy (automatic Let's Encrypt HTTPS), Node 22 from nodejs.org (checksum verified), app on 127.0.0.1 behind Caddy, code read-only from GitHub with a read-only deploy key, data in `/var/lib/fuelpro`, secrets in `/etc/fuelpro/fuelpro.env`. Kit: `deploy/vps/` (install, update with tests + automatic rollback, restore with a books check before replacing anything, laptop send/pull scripts), guide `docs/VPS.md`. Rejected: Docker on the VPS (one more layer for one Node process and one SQLite file; the Dockerfile stays for others), PM2 (systemd already restarts and logs), nginx + certbot (two tools where Caddy does both). Public-server hardening added to the app: `REGISTRATION=open|first|closed` (default open keeps the laptop's first run; the VPS uses `first`), and Caddy drops a client-supplied `CF-Connecting-IP` (the app trusts it first under `TRUST_PROXY=1`). Data rule unchanged: moving the real data from the laptop to the VPS is the owner's own step each time (`laptop-send-data.ps1` → `fuelpro-restore`), and afterwards only one system takes entries (no sync).

### ADR-27 Employees & payroll as a station module with party lines (0.28.0, 2026-11-24)
The owner asked for the missing screens; employees/payroll was the only module marked ⛔. Chosen: employees per station; balances only from journal lines with `party_type='employee'` on two system accounts (1160 advances, 2200 salaries payable), the same pattern as customers (1100) and suppliers (2010), so the integrity rules stay simple and no balance is stored. One payroll journal per station and month; cash moves enter the shift. Rejected: one ledger account per employee (the imported M7 practice under group 125) — it grows the chart for every hire and cannot be checked as one total. KI-20: the owner chose to carry the real station's accounts under 125 over (one journal per station, owner/admin, preview + backup + undo; ACCOUNTING-RULES §15).

### ADR-29 Keep the original look; improve it in place (0.30.0, 2026-11-27, owner)
Two redesigns were shown (a calm «emerald» mock-up, then «ليل الياقوت»: sapphire + gold, new fonts, PR #20). The owner declined both: keep the first screens' layout, colours and fonts, and only improve them. So UI work is incremental: small, screen-only rules appended to `app.css` (inside `@media screen`, printing untouched) and small helpers in `app.js`; no new palette, no new fonts, no new stylesheet. Mock-ups for bigger screen changes are shown before code.

### ADR-28 Off-site backup = Google Drive through rclone, plus a one-tap download (0.29.0, 2026-11-26, owner's choice)
Backups on the VPS lived on the same disk as the database (KI-10). Owner chose «Google Drive، ومحلياً تنزيل نسخة إلى الجهاز». Chosen: a root-run `fuelpro-offsite` (systemd timer, 02:40 UTC) that takes its OWN fresh `VACUUM INTO` copy (independent of the app's 30+30 retention), checks it, gzips, uploads with rclone (`drive.file` scope: only files the program created are visible; token from the owner's own `rclone authorize`, stored 0600 in `/etc/fuelpro/rclone.conf`), verifies the size on Drive and keeps 45 days + every 1st-of-month copy. The result goes to `offsite-status.json`; the app only READS it (backup screen + alert) so the web process never holds the Google token. Rejected: a Google service-account/OAuth flow inside the Node app (a secret in the web process, needs a Google Cloud project); `laptop-pull-backups.ps1` as the only off-site copy (depends on the laptop being on). Not encrypted on Drive: it is the owner's private account; add `rclone crypt` later if the Drive is ever shared. Restore: download the `.db.gz`, `gunzip`, `sudo fuelpro-restore <file>`.

### ADR-30 FuelPro v2: one product, three independent run modes, one TypeScript core (2026-11-27, proposed, phase 0)
Owner asked for server / desktop-offline / phone-offline editions with no sync, sharing as much code as possible, and lifted the earlier tech limits (ADR-24/25). Options: (a) Go or Rust server + separate JS logic in the offline apps; (b) Rust core compiled to WASM for every mode; (c) one TypeScript core with async storage ports. Measured (`bench/arch-v2/backend`): Rust/Go are 1.5–4× faster on reads and use 3–10× less memory, but every stack meets p95 < 60 ms on common reads/writes at 100 connections, and the heavy report is equally slow in all (125–340 ms per request). (a) duplicates the accounting core, so «same numbers to the mil» could only be tested, never guaranteed; (b) rewrites 4,300 tested lines plus the UI bridge. Chosen (c): the accounting core is the same code in all three modes by construction. Details: `docs/ARCHITECTURE-V2.md`.

### ADR-31 Server database PostgreSQL 16; local database SQLite (2026-11-27, proposed)
Measured on one box: SQLite was as fast or faster than PostgreSQL (list ≈ equal, writes 1.3–1.8× faster, heavy report 2.5× faster). PostgreSQL is chosen for the multi-user server for operations, not speed: many concurrent writers, network access, continuous archiving (point-in-time restore), row-level security as a second tenant wall, replicas. SQLite stays for desktop and phone (and for tests / a single-station server).

### ADR-32 Data access: Kysely + async ports + one migration set, tested on both engines (2026-11-27, proposed)
The core calls an async port (`query`, `exec`, `transaction(fn)`) with an explicit transaction handle (the current core is synchronous, 361 calls; PostgreSQL and the Capacitor SQLite plugin are asynchronous). Kysely gives one type-checked query builder for PostgreSQL and SQLite and a migrator; dialect-specific DDL (triggers, identity columns) lives in per-dialect migration files. CI runs every test on both engines plus a parity scenario whose answers must match byte for byte.

### ADR-33 Heavy reports run off the request thread (2026-11-27, proposed)
Measured: one slow report blocks a Node process; under 100 users common operations reach p95 250–290 ms behind the ledger (3.1 s). Reports run in worker threads on read connections with a time limit and cancellation; covering indexes as needed. ADR-23 (no stored balances/totals) is kept; a stored daily-totals table would need the owner's explicit decision.

### ADR-34 Front end stays framework-free, gains TypeScript + a build step + virtualized tables (2026-11-27, proposed; amends ADR-24)
Measured (`bench/arch-v2/frontend`, throttled phone): no framework beat vanilla for the user; frameworks cost +0–66 KB gzip and 4–6× JS memory; React heaviest and worst scrolling. Big tables are slow in every framework (3.2–3.8 s for 5,000 rows) and fast only when virtualized (10,000 rows < 1.1 s). Chosen: keep vanilla, add TypeScript + esbuild (code splitting per screen, to bring the cold first screen from 2.4 s under 2 s), virtualize long lists, keep the separate print path (`print-kit.js`).

### ADR-35 Desktop shell Tauri 2; phone shell Capacitor with native SQLite (2026-11-27, proposed)
Desktop: Tauri uses the system web view (installer in MB, signed updater) — Electron would run today's Node server unchanged but ships 80–250 MB (published comparisons, not yet measured here). Phone: Capacitor keeps the same UI and core; native SQLite instead of browser storage (can be evicted). React Native rejected (UI rewrite). Phase 1 measures installer size, memory and start time of both on real builds.

### ADR-36 Server operations: Docker Compose + Caddy, one-command install, backups with point-in-time restore (2026-11-27, proposed)
App + PostgreSQL + Caddy (automatic HTTPS) in Compose, installed by one script building on `deploy/vps`; daily `pg_dump` + WAL archiving + the existing off-site copy; health and metrics endpoints; rolling update with expand/contract migrations, backup before every update and automatic rollback. Target: full restore under 10 minutes (to be measured).

### ADR-37 Security per mode (2026-11-27, proposed)
Server: passkeys (WebAuthn) + the existing TOTP, tenant checks in the core plus PostgreSQL RLS, audit log unchanged. Local: optional database encryption with a password (SQLCipher), local users with passwords, same permission table in the core.

### ADR-38 Migration path: strangler, module by module, the current system stays live (2026-11-27, proposed)
v2 is built beside v1; each module (sales & shifts → stock → parties → finance → reports & printing → payroll & admin) passes the acceptance criteria before the next. A migration tool moves a v1 SQLite file into v2 and stops on any difference in ledger totals, every account/box/tank balance, journal and sale counts or the trial balance. Real data moves only at the end and only with the owner's explicit OK each time.

### ADR-39 v2 phase 1: how the core is built and run (2026-11-27, accepted — owner approved ADR-30..38 by merging PR #25)
- **Place:** `v2/` beside v1 with its own npm workspaces, lock file and CI (`.github/workflows/v2.yml`); v1's code, tests and CI are untouched (strangler, ADR-38).
- **TypeScript without a server build:** Node ≥ 22.18 runs `.ts` by type stripping (`erasableSyntaxOnly`); `tsc` only checks. The browser editions are bundled with esbuild (`tools/build.ts`).
- **Same schema names as v1** in the v2 migrations, so parity tests and the migration tool compare rows one-to-one. Timestamps come from the core's clock (text, UTC) instead of `datetime('now')`, so both engines write the same thing.
- **Local SQLite through our own small bridge, not `tauri-plugin-sql`:** the plugin uses a connection pool, which can run BEGIN and COMMIT on different connections; our Rust command (rusqlite, one connection, a mutex) and the Kysely `BridgeDialect` (one statement at a time, `BEGIN IMMEDIATE`) keep "one operation = one transaction" on the desktop. The phone uses the same dialect over `@capacitor-community/sqlite`.
- **PostgreSQL concurrency:** pump, tank, shift and customer rows are locked (`FOR UPDATE`) for the write; duplicates of the same `client_id` are stopped by a unique index and answered as "already recorded".
- **Reversal line order** follows v1's covering index (account, debit, credit) so a void writes identical journal lines on every engine.
- **Migration tool** copies and proves inside ONE target transaction; any difference rolls back (exit 2). Measured on a demo year: SQLite 3 s, PostgreSQL 13 s.

### ADR-40 v2 phase 2: check before the first write; split the UI by screen; compress (2026-11-27, accepted)
- **Every command runs all its checks before its first write**, raising errors in v1's order. Reason: PostgreSQL identities are never reused after a rollback (SQLite reuses rowids), so a command that writes and then fails leaves a gap in document and journal numbers. The parity test on PostgreSQL found it (a delivery void that reversed its journal and then hit «already sold»). Helpers: `ledger.countReversible` (how many journals a void would reverse) and `ledger.planMove` (the arithmetic of a stock move without writing). Gaps from two *concurrent* failing commands remain possible on PostgreSQL and are acceptable (numbers are references, not a sequence the law requires here).
- **Screens load on demand** (esbuild code splitting + `modulepreload` for what the first screen needs): the stock screen is fetched when its tab opens. First screen 1.48 s on a mid phone.
- **The v2 server compresses** JS, CSS, HTML (once, kept in memory) and JSON answers above 1 KB (gzip, per request).
- **Covering indexes for the tank reconciliation**: `stock_moves(tank_id, business_date, kind, qty_ml, value)` and `sales(tank_id, business_date, voided_at, quantity_ml)` — 20.7 → 3.8 ms per request on a demo year; the same totals (parity tests).


### ADR-41 v2 sign-in: v1's password + TOTP now, passkeys later; crypto per run mode; logins move only on request (2026-11-28, proposed)
- **What ships:** e-mail + password (+ an authenticator code or a one-time recovery code when the user turned 2FA on), v1's rules unchanged: 10-character policy, 5 failures per address+e-mail lock 15 min, 10 bad codes per account lock 15 min, sessions 12 h idle / 7 days max, only the SHA-256 of a token stored, «sign out everywhere», sign-in history. Passkeys (ADR-37) are left for later: they need HTTPS on a fixed domain and a phone app integration; the v1 rules are proven in daily use.
- **Crypto belongs to the run mode, not the core** (`Ctx.secrets`): the server uses Node's scrypt in v1's exact format and v1's AES-GCM sealing under `APP_SECRET`, so a v1 password and 2FA key keep working after a move; the desktop and phone editions use WebCrypto PBKDF2-SHA256 (310 000 rounds) and keep 2FA keys on the device. A v1 database therefore moves to the **server** edition with its logins; local editions start their own users.
- **Server session = HttpOnly, SameSite=Strict cookie** scoped to `/api/v2`, plus a required `x-fp: 1` header on every write (another site cannot send it). `TRUST_PROXY=1` behind Caddy (client address from X-Forwarded-For, Secure cookie).
- **The migration tool copies password hashes, 2FA keys and unused recovery codes only with `--with-logins`** (never sessions). Without it every user arrives without a password and the owner sets them in «المستخدمون».


### ADR-42 One set of design tokens for v1 and v2, guarded by scripts; Plex on screen; roles instead of new colours (2026-11-29, proposed)
- **Tokens live only in `:root` of `public/app.css`** (light, automatic dark, `data-theme=dark`); `v2/packages/ui/src/style.css` holds a verbatim copy (`node scripts/ui-lint.js --sync-v2`). Screen CSS may use only tokens: `ui-lint` fails CI on a colour literal, a left/right property, a size off 12/13/15/17/20/24/30, spacing off 4/8/12/16/24/32/48, a radius off 8/12/99, motion over 300 ms, a missing dictionary key, new Arabic text in code, or v1/v2 token drift.
- **No new colour (ADR-29 stays):** three *roles* built from the existing palette fill contrast gaps — `--gold-strong` (gold text/focus ring that reads on light and gold-soft), `--field-line` (field border ≥ 3:1), `--on-bad` (text on red). Light `--muted` #6a736d → #5f6862 and `--warn` #a46a06 → #9a6305 to pass 4.5:1. `scripts/contrast-check.js` proves 54 pairs in both themes.
- **IBM Plex Sans Arabic first on screen as well as on paper**, its four woff2 preloaded (+43 KB on the first visit, cached by the service worker); before, the screen used Dubai/Segoe and only paper used Plex.
- **Keyboard and dialogs are app-wide behaviour in `public/app.js`** (Ctrl+S/P, Esc, /, Alt+N, Enter → next field, ?), dialogs get `role=dialog`, a focus trap and Esc; a form with typed entries asks before the screen is left. Display only: nothing new reaches the server.
- **Vouchers print an «original» and a «copy» sheet** with four signatures and a stamp box; voided ones carry a black diagonal VOID stamp with the reason and the date. Conservative choice: two A4 sheets (the owner can print page 1 only); A5 / 80 mm voucher layouts are open (KI-29).
- **Visual regression covers the design-system gallery, not live screens** (their dates and figures move daily); the baseline is tied to one Chromium build and skips elsewhere rather than failing on font anti-aliasing.

### ADR-52 Telegram as a second channel beside WhatsApp: a bot, one-time link codes, long polling, an ordered fallback (2026-12-04, owner's spec)
- **Second channel, not a replacement.** `src/telegram.js` reuses the same outbox (`wa_outbox`) and the same `compose()` texts.
  - The org picks the order: `wa_tg` (default), `tg_wa` or `tg`. `WA.tick` tries each ready channel in that order; the first success marks the row `sent` with its `channel`.
  - Every try is logged in `msg_attempts` (channel, ok, error). `WA_OFF` is skipped, not logged.
- **Token in `data/telegram.json`** beside the database, outside Git (`data/` is ignored). The file is written as mode 600 through a temp file and `rename`.
  - The token is sealed with APP_SECRET like the WhatsApp token. It is never returned (last 4 characters only) and never audited.
  - `TELEGRAM_BOT_TOKEN` in the environment wins.
  - Kept as a file, not a table, per the owner's spec, so a DB restore does not carry the bot token. The polling offset lives in the same file.
- **Linking by one-time code.** A bot cannot start a chat, so each party gets `t.me/<bot>?start=<code>`.
  - The code is 16 random bytes (hex), not the party id. It is stored in `tg_links` with a `UNIQUE (org, party)` row.
  - `/start <code>` saves the chat id. An unknown or already-used code gets a polite reply and links nothing.
  - Unlink forgets the chat and issues a new code. The owner links the same way (`party_type='owner'`, per user).
- **Long polling, not a webhook.** `getUpdates` with a 25 s timeout runs only for a real database. It works behind NAT on the laptop and needs no public URL.
  - With no token it waits quietly (checks every 30 s).
  - On errors it backs off 2 s × 2ⁿ, up to 5 min, and never throws into the server.
  - A 409 means an old webhook or a second copy of the bot.
- **PDFs** are made in the browser as before and posted as base64 to `/tg/document`. The server checks `%PDF` and ≤ 20 MB, then sends them with `sendDocument` (built-in `FormData`/`Blob`, Arabic file name).
- **No new library.** Built-in `fetch`, `FormData` and `Blob` only. No accounting change (migration v27 adds `tg_links`, `msg_attempts`, `wa_outbox.text` and `wa_outbox.channel`).
- **Built on GitHub `main`.** The owner's laptop mentions `wacloud.js`, `wa-cloud.json` and a laptop-only PDF button that are not in the repository. This work extends `src/wa.js` and the existing PDF windows; merging may need a manual pass on the laptop.

### ADR-51 Automatic WhatsApp through Meta's Cloud API: templates, an outbox after the document, a sealed token (2026-12-04, owner: «ابدأ التطوير، الرقم جاهز»)
- **Templates only.** A message the business starts is one of the org's Meta-approved templates: `fp_credit_sale`, `fp_receipt`, `fp_supp_pay`, `fp_balance`, `fp_remind`, `fp_owner_day` (texts in `docs/WHATSAPP.md`). Their `{{n}}` values come from `compose()`, so the same figures go to the screen, the SMS and the template.
- **Outbox, not inline.** `WA.afterDoc` runs in the route after the document's own transaction. It never throws and never touches the books. It writes `wa_outbox`, and `WA.start` (every 15 s, real databases only) sends due rows.
  - A transient error (network, 429, 5xx) is retried 5 times, waiting 1, 2, 4 and 8 minutes.
  - A permanent error (400/401/403) fails at once, with Meta's reason.
  - No phone, or `msg_off` (the party opted out) → `cancelled`.
- **The token** is sealed with APP_SECRET (AES-GCM, like 2FA secrets), never returned, never audited. `WA_TOKEN` / `WA_PHONE_ID` in the environment win, for one-org servers. Only the owner or an admin changes the settings.
- **Owner summary:** once per station per day, after `day_hour` in the station's time zone. It reads `dailyReport` as the org's owner.
- **Not yet:** webhooks for replies and delivered/read status (need the VPS); sales made by the daily posting are not messaged.

### ADR-50 WhatsApp / SMS messages: written by the server from templates, sent by hand first, by a provider later (2026-12-04, owner: «develop WhatsApp and SMS messages», both manual and automatic, to customers, suppliers and the owner)
- **One writer.** `src/messages.js` `compose()` writes every customer and supplier message from the org's template (`msg_templates`, or the default in `DEFAULTS`). The figures are read from the books at that moment. A line whose every `{var}` is empty is left out, and amounts are integer formatting, never floats. The future automatic sender will call the same function.
- **Phase 1 (0.54.0), manual.** The screen opens `wa.me` or `sms:+…?&body=`, and the user presses Send. `msg_log` records that a message was opened (kind, channel, party, user, time), never its text.
  - Owner messages (day summary, alerts) are still built on the screen; they are only logged.
- **Phase 2, automatic (PLANNED, waits for the owner).** A provider adapter, keys kept in the environment's secrets, never in Git. It sends the same `compose()` text after a credit sale or receipt (per-customer opt-in), plus a daily owner summary.
  - **Recommended:** WhatsApp Cloud API (Meta, utility templates ≈ US$0.009 per message to Yemen, secondary sources), about 15–30 times cheaper than international SMS routes to Yemen (≈ US$0.14–0.27 per SMS).
  - **Needs:** a verified Meta business, a dedicated number, approved templates, and a way to pay Meta from Yemen (or a BSP that takes local payment).
  - **SMS** is only a fallback, through any HTTP gateway.
  - **It needs the server always on** (VPS, ADR-26).

### ADR-49 Stop copying the old system item by item; reorganise around one day cycle (2026-12-04, owner: «a world-class, logical, professional system, not the old one»)
The M7 gap list (G-01…G-21) built correct features but left 35 menu lines and four ways to record a sale. The owner approved the plan in his doc «FuelPro — خريطة النظام الجديد»:
- **Five sections:** Today, Stock, Parties, Accounting & reports, Admin, under an owner's dashboard.
- **One day cycle:** open the shift → close it with meters, tank dips, cash and credit slips → automatic reconciliation → approve the day, which posts and locks it.
- **The accounting core stays as it is.**
- **Phases:** (1) the new menu; (2) one shift-close screen; (3) daily wet-stock reconciliation + day approval; (4) the owner's dashboard. Each phase is its own release.
- **Phase 1 (0.53.0):** `NAV` in `public/app.js` is a list of hubs (`[hub, screens, label]`). The menu shows one line per hub. Its screens show as `nav.subnav` links under the title, and every screen keeps its own `#hash`. Permissions per screen are in `SCREEN_PERMS`. No view, route or data changed.
- **Open questions for phase 2** are in the doc: who closes the shift, how often tanks are dipped, the loss tolerance, and who types the credit slips.
- The pending M7 items (G-04, G-07, G-21) wait.

### ADR-48 Per-user permissions on top of the roles; past dates and below-cost selling as their own permissions (2026-12-02, owner: «complete G-18/G-19»)
The old system granted 224 numbered permissions one by one. FuelPro keeps its seven roles (`PERMS` in `src/auth.js`) as the defaults and adds **one user's own grants and refusals** (table `user_perms`, v24), following the recommendation in `docs/M7-GAP-ANALYSIS.md`.
- **Adjustable:** every permission a role can have except `read` (`auth.GRANTABLE`). Not adjustable: owner and administrator, who have `*`, so their own rows are cleared when someone becomes an administrator. Also not adjustable: `users.manage` and backups, which stay owner/admin-only, so a grant can never make a user manager of users. Only `users.manage` may change permissions, never one's own.
- **Effect:** `loadSession` reads the rows on every request, so a change applies at once and needs no new sign-in. `can(user, perm)`: the user's own row wins, otherwise the role decides. A row equal to the role's default is not stored («follow the role»). A role change drops rows the new role already gives.
- **Copy** (`copy_from`) copies the role and the rows, not the stations, which stay a separate choice.
- **Audit:** `user.create` / `user.update` record `perms: {name: [before, after]}`.
- **G-19 past dates:** `doc.backdate` for vouchers, expenses and deliveries. Manager, accountant and supervisor have it by default, so today's work is unchanged; vouchers previously asked for `sale.backdate`. Expenses and deliveries keep no age limit.
- **G-19 below cost:** only a user's own decision is checked: a discount, or a new list price, compared net of VAT with the average cost of the stock. The cashier selling at the list price is never stopped. With `sale.belowcost` (manager by default) the answer is 409 `BELOW_COST`, which the user may confirm with `allow_below_cost`; anyone else gets 403 `BELOW_COST_DENIED`. Audited as `below_cost`.
- **Not done:** secrecy of high-sensitivity accounts (old 54–55), low priority. **Proof:** `test/perms.test.js` (4 tests); migration proven on a snapshot copy, books check passed.

### ADR-47 The signature layer: the same emerald & gold and the same face, with light, depth and living details (2026-12-01, owner's request)
The owner: «استخدم ui-ux-pro-max وحسّن الواجهات والالوان والانميشن، اريد شي خرافي وعالمي — الخط يبقى على ماهو». ADR-43 stays (Arial, emerald & gold); what changes is how the surfaces are lit and how they move.
- **Kept:** the face, the palette family and every palette (royal / bordeaux / onyx follow automatically: the new tokens are built from `var()`), the token scales, motion = transform / opacity with state changes ≤ 300 ms, printing untouched (everything new is `@media screen`). The ui-ux-pro-max design-system output (OLED dark + Fira) was read as advice and not taken: it would replace the identity.
- **Light and depth:** two soft pools of light and a fine paper grain behind the page (`--mesh`, `--grain`, fixed layers, mirrored for Arabic); every card has a lit top edge (`--hi`, `--edge` gold hairline) and a soft paper gradient (`--card-bg`); gold details are brushed metal (`--metal`) — gold stays a detail: edges, rules, rings, the day's figure (`--gold-text`), never a large fill.
- **Answering the hand:** figure tiles have a gold-cornered frame and a soft light that follows the mouse (a pseudo-element moved by a transform); the hovered tile lifts and its icon turns slightly; menu lines lean in; the open tab is marked by one gold line that slides (`inkTabs`, a 1 px line stretched by `scaleX`); emerald buttons are lit from above with a green glow.
- **Living detail (one loop):** only the tank liquid moves (two transformed layers); `prefers-reduced-motion` stops it. A first version also drifted the dashboard and sign-in lights, turned a gold sweep round the day's figure and pulsed the open shift's dot; the independent review (fuelpro-ui-critic, 7/10, no blockers) measured ~400 repaints/s on the dashboard, so they were removed, with the hero panel's backdrop blur. Other review fixes: the day's figure has no glow (contrast), hover lifts only under `(hover:hover)`, bar caps clipped, rowspan journal rows keep no edge, the tab line is solid gold and re-measured after fonts load, the hero rings are hidden on a phone.
- **Fix found on the way:** entrance animations used `fill-mode: both`, whose final `transform:none` kept cancelling the hover lift of the figure tiles; they now use `backwards` (same entrance, hover works).
- **Proof:** ui-lint 0, contrast 0/58, 140 screens with motion on: 0 console errors, CLS 0, switch p95 121 ms; design-system gallery baseline renewed (`UPDATE_VISUAL=1`); print-check 15 documents unchanged.

### ADR-46 Month-end close as a cycle on top of the one organisation lock (2026-12-01, owner's choices)
The owner asked for monthly and yearly closing «that work professionally» and chose an organised cycle with a month report (not M7's monthly closing entries), one close for the whole organisation (approach A; per-station close rejected: it would change the lock check in 20+ writing paths), negative boxes as a warning, and the cycle starting at August 2026. `orgs.locked_through` stays the only lock; `period_closes` records closes and reopenings; every path that moved the lock now goes through the cycle (the old date box moves by whole months; `year-close {lock}` = closing December). Rules: ACCOUNTING-RULES §17; design `docs/superpowers/specs/2026-12-01-month-close-design.md`.

### ADR-45 v2 desktop and Android editions paused; development goes to the main system (v1) (2026-12-01, owner's decision)
The owner: «التطوير على تطبيق الكمبيوتر والاندرويد اوقفه، اريد اطور على النظام الرئيسي». From now on new work is done in v1 (`src/`, `public/`), the live system at the station and on the VPS. `v2/` (core + server, Tauri desktop and Capacitor phone editions) stays in the repository as it is and its CI keeps running, but no new v2 work is started: the device test (KI-23), phone printing (KI-27) and porting new v1 features to v2 (KI-34 and later ones) wait until the owner resumes it. A v1 change that breaks `v2/tests/parity.test.ts` is handled by leaving the new field out of the comparison (as done for `sales.posting_id`), not by porting it. **Addendum 2026-12-01 (owner):** the v2 CI jobs (core, Windows and Ubuntu desktop, Android) are stopped on pushes and pull requests; `v2.yml` runs only by hand. The parity test already fails on v1's `sales.paper_no` (0.46.0) — expected while paused.

### ADR-44 Meter readings and a daily posting per fuel, as the old system worked (2026-11-29, owner's choices)
The owner chose, for the first gap of docs/M7-GAP-ANALYSIS.md (G-01): readings **without** effect on the books until a daily posting; both delivered together; entry **exactly like the old screen** (machine number + counter); readings saved **final at once** (correction = cancel with a reason before posting). Built on the existing sale booking (`S.bookSale`), so a posting makes ordinary sales: the ledger rules (§4–§5) stay one. A credit line is put on one counter whenever one holds it, so statements show one line per paper invoice; the cash goes to the box directly (no intermediate account — the old system's 128004001 step is documented, not copied). Details: ACCOUNTING-RULES §16. v2 does not have it yet (KI-34).

### ADR-43 One face (the M7 statements' Arial) and a deeper emerald & gold, by the owner's decision — supersedes ADR-29's «no new fonts, no new palette» and the Plex/Naskh choice of ADR-42 (2026-11-29, accepted by the owner)
The owner asked for this as «ADR-41»; that number already holds v2 sign-in, so it is recorded here as ADR-43 (KNOWN-ISSUES KI-31).
- **Font:** the whole system — screens, printed documents, the WhatsApp PDF, v1 and v2 — uses the face of the old M7 (Oracle Reports) statements: **Arial, bold** for text and tables, **bold italic** for document titles only. Licensing: Arial is never shipped. It is reached with `local()` (exact on the station's Windows laptop); machines without it get open faces kept in `public/fonts`: **Arimo** (Latin and figures, Arial's metrics) and **Noto Sans Arabic** (Arabic, 93 % so it stands as tall as Arimo), both with Arial's vertical metrics; then `system-ui`. IBM Plex Sans Arabic and Noto Naskh Arabic are removed. `ui-lint` fails on a face named outside the font tokens, on italic outside a title, and on any Microsoft/Monotype font file in the repository; `print-check` fails a PDF that embeds any other face.
- **Palette:** emerald & gold kept as the family, deepened: primary `#0a4d3c`, menu `#063a2d`, ivory page `#faf7f0`, charcoal-green text `#14201c`, brushed gold `#b08d3c` **for details only** (rules, the active mark, one key figure; never a large fill), emerald night `#07120f` in dark mode. State colours are deep and always come with a word or an icon. `emerald` becomes the default palette; the old default `royal` moves to it once (other palettes stay selectable). `docs/palette.html` lists every token with its contrast (`node scripts/palette-doc.js`).
- **Motion:** one file, `public/motion.css` (v2 carries it verbatim): `--ease-out`, `--ease-in-out`, `--dur-1/2/3` = 120/200/280 ms; only transform and opacity move; View Transitions for page changes (old page out in 120 ms, new in 200 ms, the title glides), a gold mark that slides in the menu, sections that rise 8 px 30 ms apart, a one-time 600 ms count-up of the dashboard figures (text, not layout). Under reduced motion transitions are **off** (not 0.01 ms: a tiny duration made every layout change a transition and caused the layout shifts seen in 0.42).
- **Print:** the M7 spirit with fewer faults: bold text, bold-italic title, a dotted black rule under the head, the account in clear boxes (from, to, number, name), every cell ruled, DD-MM-YYYY dates, a space wherever imported memos glue letters to figures; screen-only row heights no longer reach paper.
