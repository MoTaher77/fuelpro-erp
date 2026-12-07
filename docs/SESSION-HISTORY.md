# SESSION-HISTORY — FuelPro
Short dated summaries. Newest last. 3–6 lines each.

## 2026-11-21 — v0.1 → 0.5.0 (REPORTED from CHANGELOG)
Core server, 3-language UI, password reset + 2FA, roles, stock ledger, shifts, suppliers, double entry, demo year,
Render/Docker/CI configs, emerald/gold visual identity. 47 tests at 0.4.0. Windows start scripts.

## 2026-11-22 — real data import and ERP books (REPORTED)
Imported محطة التميز's year from the Oracle M7 export (`scripts/import-m7.js`), reconciled balances (all match except
33807/411005). Added account tree, boxes, vouchers, currencies/FX, fixed assets, sales register, purchases, price history,
branding. Owner began real work → code-only delivery from now on.

## 2026-11-22 — 0.6.0 reports and year close (REPORTED)
Daily station report, box/bank report, collections, journal book, year close/reopen (`src/reports.js`, `public/more-ui.js`). Delivered as v16.

## 2026-11-22 — 0.6.1 formatting and printing (REPORTED)
Column auto-fit, unified print letterhead, landscape for wide tables, Dubai font, Arabic integrity names. 59 tests.
Checked in the owner's Chrome: 39 screens, no overflow. Delivered as v17 (`Downloads\fuelpro.zip`, sha256 verified). Waiting for print photos.

## 2026-11-23 — documentation system (VERIFIED)
Created `CLAUDE.md`, `docs/*` (17 files), `.claude/skills/fuelpro-*` (6 skills), `scripts/schema-doc.js`; added legacy notes
to the old root docs. No application code changed. `npm test` 59/59. Laptop code = cloud code except `scripts/reconcile-m7.js`.
Resume at `docs/NEXT-TASK.md` Task A.

## 2026-11-23 — work moves to Claude on Windows
`Downloads\fuelpro.zip` renamed to `fuelpro-v18.zip` (KI-02 mitigated). Development continues directly in `C:\Users\Moham\FuelPro`. Data untouched.

## 2026-11-23 — housekeeping (Task B1, B4) (VERIFIED)
Checked reality: no `Downloads\fuelpro.zip` (in-place edits are safe), `npm test` 59/59. Set `package.json` version 0.6.1 (KI-03 closed);
README now points to `docs/` and marks root docs as legacy. No application code or data touched.
Resume: Task A (owner's print photos) and Task B3 (`git init`, needs the owner's OK), then Task C (owner picks a feature).

## 2026-11-23 — Git repository (VERIFIED)
With the owner's OK: `git init -b main`, `.gitignore` extended (whole `data/`, `*.db*`, `.env*` except `.env.example`, `بيانات-الدخول.txt`,
`.claude/settings.local.json`, `*.zip`, `*.log`), `core.autocrlf=false`. Checked with `git check-ignore`: real DB, `.env` and the login file are excluded. KI-01 closed.

## 2026-11-23 — 0.7.0 cash-flow statement (VERIFIED)
New `cashFlow` in `src/ops.js` + route `GET /api/accounting/cash-flow` + «التدفقات النقدية» tab in `public/erp.js` (i18n in `public/i18n-erp.js`), `sw.js` → v19.
Direct method, classification in ACCOUNTING-RULES §11 / ADR-13. Test added in `test/reports.test.js`; `npm test` 60/60.
Checked read-only on the real DB (no writes): reconciled, 56 ms. Browser check on a throwaway demo DB (port 8765; 3099 is reserved by Windows, 3000 is the owner's server).
Resume: owner reviews the cash-flow tab on real data; Task A print photos; next feature from NEXT-TASK Task C.

## 2026-11-23 — 0.8.0 old-system history in the normal screens (VERIFIED on a copy)
Owner uploaded `M7-SAT.DMP`; new `scripts/exp2sqlite.js` reads it (<1 s). All 2026 movements (to 2026-11-12) were already in FuelPro.
Owner rejected a separate archive screen; history now goes into audit/users/exchange_rates (+ m7_results, m7_stock_month, migration v13) via `scripts/import-m7-history.js`.
Screens: journal «سجل القيد», audit filters (dates/origin, paging), users «تفعيل», «الأرباح الشهرية» earlier years, «الجرد الشهري» old values. sw v20. Tests 63/63.
Finding: M7 has no detailed movements before 2026, so prior-year journals are impossible (ADR-14). Live DB NOT changed. Resume: NEXT-TASK Task 0, then dashboard → xlsx → bank rec + discounts.

## 2026-11-23 — 0.9.0 analytics, Excel, discounts, bank reconciliation (tests VERIFIED; browser checked for analytics + Excel only)
New: src/analytics.js + public/analytics-ui.js (#ana), public/xlsx.js (topbar Excel, opened in real Excel), sale discount (4050 sales_disc, perm sale.discount), src/bankrec.js + public/bank-ui.js (#bank, perm bank.reconcile), migration v14, sw v23. Tests 68/68.
NOT done: browser check of the discount field and bank screen; docs (MODULES/API/ACCOUNTING-RULES/ADR) not yet updated for 0.9.0; live DB still without M7 history (NEXT-TASK Task 0).

## 2026-11-23 — 0.11.1 print fix for the classic statement (tests VERIFIED 70; Playwright PDF on a demo DB)
Cloud env saved (Default: setup script + DB_PATH/BACKUP_AUTO). Rendered day report, sales register and customer statement to PDF from a throwaway demo DB. Statement: type column and long descriptions wrapped (14 rows/page); CSS-only fix in `public/app.css` (`.cl-tbl td.c/.k` nowrap, `td.d` bidi plaintext, header cells wrap) -> 22 rows/page, 3 pages instead of 4. sw v28.
Not done: sales register still has a wide centred Pumps column and tight Fuel/Date columns; Dubai font + real Chrome preview need the owner's printout (KI-07). Resume: NEXT-TASK Task A.
Follow-up: re-rendered on a throwaway copy of the real-data snapshot (dev-admin.js). Sales register Pumps column aligned (`td.pumps`, `td.fuel`), sw v29. Daily report tank table splits after 1 row (not fixed). Tests 70 pass.

## 2026-11-23 — 0.11.2 cloud hosting authorised
Owner authorised cloud deployment (ADR-19). CLAUDE.md + fuelpro-deployment skill relaxed; `.dockerignore`; `scripts/smoke-online.js` (local demo run: all checks pass incl. post/list/void expense). NOT deployed: the agent has no Render/Railway account access; owner steps are in docs/DEPLOYMENT.md. Resume: after the PR merges, owner connects the Blueprint; then run the smoke test on the URL.

## 2026-11-23 — 0.12.0 Claude Artifact edition (ADR-20)
New `web/` (bundle of unchanged src + shims + sql.js engine + runtime with save/load to Artifact db). Published private page https://claude.ai/artifact/CgLf1pmqcani77JBGVL56N (demo data). Tests: npm test 72 (70 pass + 2 skip without sql.js); on sql.js 70/70 non-backup pass incl. 2 new artifact tests; Chromium e2e on the built page with a storage stand-in: sign-in, expense, save (41 blocks), reload, data + session back, integrity OK, no page errors. NOT verified: the live page's real claude storage (needs the owner to open it and do one operation). Resume: owner opens the page; then read `fpstate` with ArtifactData to confirm the save.
Follow-up: owner approved real data → private page «FuelPro المحطة» https://claude.ai/artifact/Dbe4L4cWnvRSbeswvYAENF from the snapshot + throwaway admin. Chromium e2e on that build: boot 0.8 s, first save 134 blocks, second save 16 blocks, reload keeps data, integrity OK. Fixed: «محفوظ ✓» showed while a second save was pending (e2e caught it).
Follow-up 2: station page sign-in confusion: the page's "create account" form had made an empty org 2 (no operations), so the owner saw no data. Blocked registration on the station page, renamed the admin to admin@fuelpro.local with an easy password, cleared fpstate/main, republished (v2). Local e2e on that build: sign-in, save, reload OK.

## 2026-11-23 — 0.13.0 speed
Profiled all 33 report routes on the station snapshot in the page engine. Fixes: migration v15 (m7_results_latest index + ANALYZE), PRAGMA optimize on open, page uses sql.js WebAssembly (JS fallback). Station data, WASM: analytics 0.34 s (was 3.3-3.9 s), alerts 0.16 s (2.7 s), statements ~0.06 s (0.65 s), every screen 0.17-0.54 s in Chromium. Tests 73. Resume: owner checks the chip menu shows «WebAssembly» on his devices.

## 2026-11-23 — 0.14.0 palettes + responsive
`public/app.css` (end block): data-palette royal/emerald/bordeaux/onyx with light+dark tokens; breakpoints >=1600, 901-1180, 601-900, <=600, <=380, landscape phones, hover:none. `app.js`: P.palette (default royal), swatch picker with live preview in Preferences (reverts if closed unsaved). Fixed «null» under customers/suppliers (ageingSection may return null). Screenshots 390/820/1280/1920 in four palettes: no horizontal overflow, no page errors. Tests 73. sw v31.

## 2026-11-23 — 0.15.0 WhatsApp
`public/books-ui.js`: waNumber (local → international by station currency), waDialog (wa.me link as a real <a target=_blank>, copy, Web Share), statement message builder; customer/supplier statements get a WhatsApp button (cfg.whatsapp). `public/more-ui.js`: payment reminder per customer on #col. Browser-checked on demo data (number 9677…, message text, no page errors). Tests 73. sw v32.

## 2026-11-23 — 0.15.1 page open speed
Owner: page very slow. Cause: every open downloaded seed.js (~5 MB) and read 137 blocks one by one. Fix in web/runtime.js: lazy seed, IndexedDB device copy, parallel block reads (12) and writes (8). Chromium with 150 ms storage latency: reopen same device 21.6 s → 0.4 s, other device 21.6 s → 2.4 s, first save → 4.5 s. Tests 73.

## 2026-11-23 — 0.16.0 statement PDF to WhatsApp
Owner wanted the PDF, not text. New `public/stmt-pdf.js`: canvas-drawn A4 pages (browser shapes Arabic RTL) → JPEG → minimal PDF writer. books-ui `sendPdf`: navigator.share({files}) when supported (Android/iOS/Windows share sheet → WhatsApp), else download (ASCII file name) + wa.me dialog to attach. Checked in Chromium: 3-page PDF of a 59-row demo statement in ~0.2 s, layout reviewed, no page errors. Tests 73. sw v33.

## 2026-11-23 — 0.17.0 station page refresh from a laptop backup
`web/runtime.js` importDb (station builds only, `window.__FP_STATION`): file picker → checks → confirm → save(true, bytes) → reload. Chromium e2e with the demo DB as the 'backup': confirm text correct, reload, sign-in with the file's account, integrity ok, old page admin gone. Tests 73.

## 2026-11-23 — 0.18.0 daily summary on WhatsApp
`public/more-ui.js` waDay on #day (uses F.waDialog with rememberKey `fp.waOwner`). Checked on a station-data copy for 2026-11-12 (message text, number remembered). sw v35. PR #5 merged earlier (0.16-0.17.2).

## 2026-11-23 — 0.19.0 payment reminders queue
`public/more-ui.js` queue() on #col: list of owing customers, wa.me anchors with waReminder text, sent ticks in localStorage `fp.remind.<date>`, inline phone save via PATCH customers/:cid. Finding: the station snapshot has 0 customers with a phone number. Checked in Chromium on a copy: 105 rows, save number → link 9677…, tick persists after reopen. sw v36.

## 2026-11-23 — 0.20.0 station setup wizard
`public/wizard-ui.js` (banner on #dash/#setup while the station has no fuels/tanks/pumps; modal steps VAT → fuels → tanks → pumps → next jobs). Chromium e2e on a fresh org: 5% tax, 2 fuels with price/cost, 2 tanks (25k/10k L), 2 pumps with meter readings, refused a level above capacity before creating anything, banner gone afterwards, no page errors. Bugs found and fixed during the test: parseDec returns scaled integers (VAT), a duplicate tank after a failed retry (now validate-all-then-create), stray 'null' on the last step. sw v37.

## 2026-11-23 — 0.21.0 second backup copy
`src/backup.js` syncMirror (BACKUP_COPY_DIR or data/backup-copy-dir.txt; temp file + rename; 30+30 retention; catch-up each hourly check; failure only reported), `GET /api/backups` returns `mirror`, status line on the backups screen. `test/backup-mirror.test.js` (3). KI-10 mitigated; owner must create the folder file. Tests 76.

## 2026-11-23 — Phase 2 assessment (docs only)
Owner said start Phase 2. Measured instead of rewriting: see docs/PHASE2-POSTGRES.md and ADR-21 (recommendation: postpone; needs an approved always-on host, a driver decision and several sessions). No code changed. Resume: owner decides.

## 2026-11-23 — libraries and tools installed (ADR-22)
Owner asked to install external libraries and dev tools instead of hand-writing them. Removed the half-written src/pg client. `npm i`: pg 8 (dependency), eslint 10 + @eslint/js + globals, sql.js 1.10.3 (exact), playwright (dev). `eslint.config.js` (0 errors, 28 warnings; real finds: duplicate i18n keys KI-12). CI: npm ci + lint + test; artifact job uses npm run test:artifact/build:artifact. Dockerfile runs npm ci --omit=dev. A local PostgreSQL 16 server is runnable in the sandbox (initdb + pg_ctl as user postgres, port 5433) for the next stage.

## 2026-11-23 — 0.23.0 Phase 2 stage A (PostgreSQL bridge)
src/pg/{worker,sync,dialect}.js + test/pg-sync.test.js (live tests need FUELPRO_TEST_PG; CI has a postgres:16 service). Local test server: initdb + pg_ctl as user postgres on port 5433, databases fp (SQL_ASCII, bridge tests) and fp8 (UTF8, schema probe). Schema probe: 127/129 statements port; v3 table rebuild + 9 triggers by hand. SQLite stays the default; nothing changes for the laptop. Resume: stage B in docs/PHASE2-POSTGRES.md.

## 2026-11-23 — 0.24.0 report PDFs on WhatsApp
public/stmt-pdf.js: optional party/summary/total, extra titled `sections`. books-ui: pdfShare + reportPdf (F.reportPdf); sales register button. more-ui: daily report (fuel + expenses + boxes + tanks) and collections PDFs. Checked on a station-data copy: day 2 pages, sales register 2, collections 4, each ~0.7 s, layouts reviewed, no page errors. sw v39.

## 2026-11-23 — 0.24.0 merged, demo page removed, handoff to laptop
- PR #10 merged: daily report / sales register / collections as PDF to WhatsApp (`F.reportPdf`, multi-section `stmt-pdf.js`). 77 tests, CI green.
- Demo Artifact deleted at the owner's request; station page republished (v15).
- Resume: `docs/NEXT-TASK.md` → "Handoff 2026-11-23".

## 2026-11-24 — 0.25.0
- Boxes report (#box) gets «واتساب PDF» (`boxPdf` in `public/more-ui.js`); sw v40. 77 tests. Checked in Chromium on the snapshot: the PDF dialog appears (262 KB).

## 2026-11-24 — 0.26.0 speed and quality (cloud, branch claude/wonderful-pascal-jfuqxu)
- Measured first (snapshot copy + demo DBs up to 100k journals): no compression/ETag (533 KB per reload), alerts after every screen (165 ms blocking), N+1 in ageing/integrity/party lists, 36k `Intl` constructions and up to 300 forced layouts on long screens.
- Fixed: compression + ETag, v16 covering indexes, grouped queries, faster balances/ledger/integrity, FPFMT, batched fitTables, long lists in parts, bell throttle; bugs KI-13..16 (boot race, CSP styles, date paging, double submit).
- Proved: `compare-dump.js` identical answers (snapshot, 100k and 480k journals); stress 20 users PASS (120-day and 20-year demo); 81 unit + 5 e2e tests; sql.js suite; Artifact bundle builds.
- Added: bench/stress scripts, CI jobs (typecheck, audit, e2e, perf), `fuelpro-performance` skill, review agents, ADR-23..25, docs PERFORMANCE.md + DATABASE.md.
- Resume: `docs/NEXT-TASK.md` → "Handoff 2026-11-24".

## 2026-11-24 — 0.27.0 VPS kit (cloud)
- Owner asked to run FuelPro on a real VPS. Built `deploy/vps/` (install/update/restore, systemd unit with hardening, Caddy HTTPS, laptop send/pull PowerShell) and `docs/VPS.md`; ADR-26.
- App: `REGISTRATION=open|first|closed` (+ /api/health `register`, sign-in page hides «create account»); Caddy strips client `CF-Connecting-IP`; `scripts/check-books.js`.
- Verified: 83 tests; smoke-online 14/14 with the VPS settings; scripts run in an Ubuntu 24.04 container with stubbed systemd/ufw/caddy. Not verified: real systemd, Let's Encrypt, firewall (KI-19).
- Resume: `docs/NEXT-TASK.md` → "Handoff 2026-11-24 (0.27.0)".
- 2026-11-24 later: owner ran the kit on his VPS. App + systemd + ufw OK; Caddy stopped on `/var/log/caddy/fuelpro.log: permission denied` (file created by root during `caddy validate`). 0.27.1: log to journald, fix ownership, verify HTTPS at the end. Owner given a one-line fix for his server.
- 2026-11-24 later still: Caddy fixed on the server (HTTPS 200); owner asked to put his real data on the VPS (explicit OK): snapshot copy + new owner password generated on the server, `fuelpro-restore --yes` → live, 13,857 journals, books OK. Kit fixes in PR #14: tolerant confirmation, scripts ignore SIGHUP.

## 2026-11-24 — 0.28.0 employees & payroll + screen audit (cloud)
- Owner: «no mistakes; find the missing screens and build them». Audit of all 30 screens × sub-tabs × ar/en × desktop/phone on the snapshot: no script errors, no failed API calls; 20 untranslated audit actions fixed + test/i18n.test.js.
- Built the only ⛔ module: employees & payroll (src/payroll.js, public/payroll-ui.js, migration v17, ADR-27, ACCOUNTING-RULES §15). 87 unit + 6 e2e; all snapshot API answers identical except 2 new accounts.
- Found: the real station keeps 37 employee accounts under 125 (KI-20) → owner decision. Resume: NEXT-TASK.
- Owner chose to carry the 125 accounts over: preview/carry/undo (src/payroll.js carry*, migration v18), rehearsed on the snapshot copy (27 employees, equity/profit unchanged, integrity OK) + browser check; test for undo → re-carry found and fixed a duplicate-employee bug.

## 2026-11-24 — 0.28.1 (cloud)
- Owner: trial user with no data → `scripts/new-org.js` (empty org + owner, random password printed once). «Failed to fetch» after idle → `api()` retries reads, clear message on saves, boot keeps the session screen; Caddy template h1/h2 only. 7 e2e. Domain: `domain.sh` merged (#16), waiting for the owner's domain.

## 2026-11-26 — 0.29.0 (cloud)
- Owner chose off-site backups on Google Drive + a download-to-device button. Added `deploy/vps/offsite.sh` (+ `.service`/`.timer`, installed by install.sh/update.sh), `BK.offsite()` reader, alert `offsite`, backup-screen status + button, i18n, sw v48; ADR-28, KI-10, VPS.md §4.
- Tests: 94 unit (+6 in test/offsite.test.js with a stub rclone), 7 e2e, 89 artifact, lint 0 errors, tsc clean. Real Google Drive not reachable from the cloud — the owner's first `fuelpro-offsite setup` is the real test.
- Resume: NEXT-TASK.

## 2026-11-27 — 0.30.0 UI polish (cloud, branch `claude/ui-polish`)
- Owner declined both new looks (calm mock-up; «ليل الياقوت», PR #20 closed): keep the original screens and colours, improve only (ADR-29).
- Done: folding menu groups (remembered, current group always open), calmer phone top bar (Excel/theme/sign-out moved into the menu), one-line bottom-bar names, sticky table headers on desktop, tabular figures, total rows, status dots, empty-state cards, «null» under customers fixed. Screen only; print untouched.
- Tests: 94 unit + 1 skipped, 7 e2e, 89 artifact, lint 0 errors; fold/phone-menu behaviour checked in Chromium. Before/after page (demo data) in the owner's private artifacts.
- Then (same PR): spinner + tick on save buttons (guard), errors under the field (`.fe`, `aria-invalid`) and a box beside the button (`.form-err`), toast countdown bar + red error toasts. New e2e test (8 total); the dropped-connection test now reads the box beside the button.

## 2026-11-27 — 0.31.0 every-screen review (cloud, branch `claude/ui-screens`)
- Automated audit of all 30 screens at 1366/768/390 px, light + dark (demo data) + contact sheets reviewed by eye. Fixed: «null» text in sales register and currencies (global guard on append/prepend/replaceChildren/before/after), labels tied to every field (`field()` gives an id), price inputs named, `a.btn` sized like buttons, phone dates ≤2 lines.
- e2e sweep now fails on null/undefined text, page sideways scroll or unlabelled fields. Tests: 94 unit, 8 e2e, 89 artifact, lint 0 errors.

## 2026-11-27 — 0.32.0 printing phase 1 (cloud, branch `claude/print-overhaul`)
- New print engine (`public/print-kit.js`, `public/print.css`, fonts in `public/fonts`): receipt 80/58 mm sized to its content, A4 account statement, journal book; «page X of Y» via @page margin boxes (CSSOM sheet, CSP-safe); waits for fonts.
- `scripts/print-check.js` (Chromium → PDF → pdftoppm/pdffonts/pdftotext): receipts 227×326 pt / 164×306 pt, statement 4 p, journal book 105 p, page numbers yes, 0 overflow, only Plex/Naskh embedded, 30–320 ms. Baseline: receipt printed on A4, no page numbers, Arabic fell back to DejaVu in the container.
- Samples in `docs/print-samples/`; owner to approve before the other documents (day report, boxes, collections, vouchers, payroll) are moved. Tests: 94 unit, 8 e2e, 89 artifact, lint 0 errors.

## 2026-11-27 — 0.33.0 printing phase 2 (cloud, branch `claude/print-phase2`)
- Owner approved the phase-1 samples. `F.printDoc` and `printNode` now go through `F.P2.legacy`: the older builders keep their content, the kit swaps in the formal head, `t2` tables, signatures and the page frame; auto landscape for wide tables; A5 rules; arrows → dash (not in the print faces). Receipt paper + logo in Preferences.
- print-check: 15 documents; all 0 overflow on A4/Letter/A4L/A5L/LetterL, page numbers on every page document, only Plex/Naskh embedded; A5 portrait overflows only for 3 wide registers (documented). en/fr «Page 1 of 4» / «Page 1 sur 4», Arabic-Indic digits OK. Tests: 94 unit, 8 e2e, 89 artifact, lint 0 errors.

## 2026-11-27 — v2 architecture, phase 0 (cloud, branch `claude/arch-v2`)
- Owner asked for a world-class re-foundation (server / desktop-offline / phone-offline, no sync, shared code) with the old tech limits lifted. Phase 0 only: measured comparisons, no product code.
- Measured: 6 backend stacks × SQLite/PostgreSQL (`bench/arch-v2/backend`), 6 front-end builds on a throttled phone (`bench/arch-v2/frontend`), current FuelPro baseline (100 users: common ops p95 250–290 ms behind a 3.1 s ledger; cold first screen 2.4 s on a mid phone).
- Proposed: one TypeScript core with async storage ports (Kysely), PostgreSQL server / SQLite local, vanilla UI + TS + build + virtualization, Tauri desktop, Capacitor phone, reports in worker threads, strangler migration. `docs/ARCHITECTURE-V2.md`, ADR-30..38. Waiting for the owner's review and 3 decisions (§9).

## 2026-11-27 — 0.34.0 v2 phase 1 (cloud, branch `claude/v2-phase1`)
- Owner approved the v2 architecture (merged PR #25) and asked to start phase 1. Built `v2/` (TypeScript, Kysely): core for sales & shifts, migrations with ledger guards for SQLite and PostgreSQL, async SQLite bridge, shared UI, server / Tauri desktop / Capacitor phone editions, `tools/migrate-v1.ts`, `bench/compare.ts`.
- Tests: v2 21 pass (parity v1 = v2 on SQLite, bridge and PostgreSQL; invariants; 40 concurrent sales); v1 94 pass + 1 skipped; lint 0 errors. Browser checks of the server edition (SQLite + PG) and of the local path (sql.js) pass; Tauri .deb built and started under Xvfb (DB migrated in 1.6 s).
- Measured: 100 real users p95 98 → 5.3 (SQLite) / 7.5 ms (PostgreSQL); phone first screen 2.4 → 1.4 s; migration of a demo year 3 s / 13 s with all 7 checks equal.
- Resume: owner feedback on the APK / Windows artifacts (KI-23), then phase 2 (next module) and the users module (KI-24).

## 2026-11-27 — 0.35.0 sign-in history (cloud, branch `claude/user-logins`)
- Owner: «ضيف لي واجهة التحكم بالمستخدمين واعرف من سجل الدخول وفي أي وقت». The users screen already existed; added the history: migration v19 `login_events` + `sessions.device`, recording in `login`/`logout`, `GET /api/users/logins`, `POST /api/users/:id/signout`, presence (last sign-in, online now) in `GET /api/users`.
- Tests: `test/logins.test.js` (4) → 98 pass + 1 skipped; e2e 8; artifact 93; lint 0 errors. Screen checked in Chromium (Arabic, desktop + phone) on a throwaway demo DB.
- Resume: owner runs `sudo fuelpro-update`; history starts then.

## 2026-11-27 — 0.36.0 v2 phase 2 (cloud, branch `claude/v2-phase2`)
- Ported stock & deliveries to the v2 core (`stock.ts`), migration 002, stock screen (lazy-loaded), migrate-v1 extended (20 tables, 10 checks: demo year 3 s SQLite / 12.2 s PostgreSQL, all equal; tamper stops).
- Parity found PostgreSQL id gaps on a failed void → ADR-40 «check before the first write» (`countReversible`, `planMove`). Browser test found a CSP-blocked inline style → CSSOM.
- Tests: v2 33 pass (SQLite + bridge + PostgreSQL); v1 98 pass + 1 skipped. Bench: reconciliation 42 → 183/289 req/s; 100 users p95 25 → 6.5/9.5 ms; first screen 1.48 s.
- Resume: phase 3 (parties & collections) after the owner's OK.

## 2026-11-28 — 0.37.0 v2 phase 3 (cloud, branch `claude/v2-phase3`)
- Ported customers, suppliers & collections to the v2 core (`parties.ts`): payments, supplier payments, voids, statements (periodized), ageing; migration 003; «العملاء والموردون» tab (lazy); migrate-v1 extended (22 tables, 12 checks equal; tamper stops).
- Parity on SQLite/bridge/PostgreSQL incl. statements (compared by lines + totals: same-second line order follows each system's clock) and ageing at 6 dates; invariants incl. 20 concurrent payments → exactly 14 pass. v2 45 tests, v1 98 + 1 skipped.
- Bench: ageing 78 → 173/238 req/s; statement throughput +10–20% but p95 at saturation 160 → 206 ms (whole statement sent; paging planned); 100 users p95 29 → 4.6/6.9 ms.

## 2026-11-28 — 0.37.1 site down after VPS reboot (cloud, branch `claude/caddy-port-guard`)
- Owner's phone: «تعذّر الاتصال بالخادم». Code ruled out (current code on a snapshot copy: v14→v19 migration, healthz 200, login 401 for a wrong password). Over SSH (owner ran the commands): fuelpro active + healthz OK, caddy failed `listen :80 address already in use` — nginx. Owner chose to disable nginx.
- Fix shipped: update.sh Caddy check, install.sh advice per installed server, VPS.md troubleshooting, KI-25. vps tests 2 pass.

## 2026-11-28 — 0.38.0 v2 phase 4 (cloud, branch `claude/v2-phase4`)
- Ported finance to the v2 core (`finance.ts`) + migration 004 + «المالية» tab; generic `voidJournalDoc`; statements now show voucher numbers.
- Parity scenario-finance on SQLite/bridge/PostgreSQL (all rules incl. DRAFTS_PENDING made time-robust); invariants incl. 10 concurrent withdrawals → 3. v2 57 tests, v1 98 + 1 skipped.
- migrate-v1: 24 tables / 14 checks; first run on the password-free snapshot copy: 113,380 rows, all checks equal (counts only saved).
- Perf: found and fixed missing `PRAGMA optimize` on open and slow `{...row}` copies (ledger 12.7 → 8.1 ms = v1). KI-26 recorded.

## 2026-11-28 — 0.39.0 v2 phase 5 (cloud, branch `claude/wonderful-pascal-jfuqxu`)
- Ported the financial reports to the v2 core (`statements.ts`) + migration 005 (letterhead) + «التقارير» tab + print kit (A4 portrait/landscape, receipt 80/58 mm) from v1 `print-kit.js`/`print.css`.
- Parity scenario-reports on SQLite/bridge/PostgreSQL (2 seeds); invariants (read-only, isolation, permissions). v2 66 tests, v1 98 + 1 skipped. Browser: every report on desktop + phone, 5 PDFs.
- New `tools/compare-reports.ts`: demo year 33/33, snapshot copy 18/18 identical on both engines; found and matched v1's choice of «last payment» when one imported journal credits a customer twice.
- Perf: batched per-box/tank/customer queries; `+col` hints only on SQLite (they misled PostgreSQL's planner). Resume: owner's choice of phase 6; KI-27 with the APK test.

## 2026-11-28 — 0.40.0 v2 phase 6 (cloud, branch `claude/wonderful-pascal-jfuqxu`)
- Ported currencies & rates, foreign-currency boxes/vouchers, revaluation and year close/reopen to v2 (`currencies.ts`, migration 006, fc_* lines in `ledger.ts`) + finance-tab cards.
- Parity scenario-currency on SQLite/bridge/PostgreSQL (2 seeds); invariants (org isolation of currencies, permissions, revaluation leaves 0, close zeroes P&L). v2 75 tests, v1 98 + 1 skipped. Browser: currency, dollar box, dollar voucher (100 × 530 = 53,000), new rate, revaluation 1,550.
- Snapshot copy (2 currencies, 587 rates, 728 FC lines): migration 17/17, reports 22/22 on both engines; revaluation entry and a dollar voucher identical when posted on throwaway copies.
- Engine note: deleting the newest draft lets SQLite reuse its id, PostgreSQL never does (scenario deletes a draft that is not the newest). Resume: owner's choice of phase 7.

## 2026-11-28 — 0.41.0 v2 phase 7 (cloud, branch `claude/wonderful-pascal-jfuqxu`)
- Ported users & sign-in to v2 (`auth.ts`, `totp.ts`, migration 007) with crypto per run mode (`Ctx.secrets`: v1-format scrypt + APP_SECRET sealing on the server, PBKDF2 on desktop/phone); server cookie sessions with an `x-fp` write header; local editions sign in too; UI login, users, account/2FA.
- Parity scenario-users on SQLite/bridge/PostgreSQL (2 seeds, throttling per test address); invariants (hashed tokens, idle/max expiry, disabled user, org isolation, one TOTP code = one sign-in under a race). v2 84 tests, v1 98 + 1 skipped. Browser on SQLite and PostgreSQL + local harness.
- migrate-v1 `--with-logins` (default: no passwords); a v1 password signed in to v2 after the move. First screen 1.32 s. KI-24 closed, ADR-41. Resume: owner's choice of phase 8.

## 2026-11-29 — 0.42.0 UI & print quality (cloud, branch `claude/wonderful-pascal-jfuqxu`)
- One token set for v1 and v2 + guards in CI (ui-lint 551 → 0 violations, contrast 19 → 0 failures over 54 pairs); Plex on screen, preloaded; role tokens `--gold-strong`, `--field-line`, `--on-bad`; light muted/warn darkened for 4.5:1 (ADR-42).
- Phone targets 44 px (406 → 0), CLS 2 screens → 0 (columns fitted before first paint), motion ≤ 300 ms, 40/32 px table rows, keyboard shortcuts + accessible dialogs + unsaved guard (e2e), v2 controls on v1's scale.
- Print: vouchers/journal entries with original + copy, 4 signatures, stamp box, black VOID stamp; print-check gained `split` and a voided voucher (15 docs, overflow 0, split 0). Visual gallery baseline test.
- Tests: v1 98 pass + 1 skipped, e2e 10, v2 typecheck + tests green. bench-pages: no slowdown (interleaved jbook 226–236 vs 232–251 ms before). Resume: KI-29 (v2 dictionary, then v2 documents).

## 2026-11-29 — 0.43.0 one face & deeper emerald/gold (cloud, branch `claude/v2-phase4`)
- Owner's decision (ADR-43, asked as «ADR-41», taken): the M7 statements' Arial everywhere — local() only (licence), open fallback Arimo + Noto Sans Arabic with Arial's metrics; Plex/Naskh removed (fonts 193 → 119 KB). The M7 reference image did not reach the session (KI-31).
- Palette deepened (emerald #0a4d3c, menu #063a2d, ivory #faf7f0, gold for details only, emerald night), emerald default (royal moves once); `docs/palette.html`. One motion file with transform/opacity only; the 0.01 ms reduced-motion rule turned out to cause the layout shifts — transitions are now off there.
- Print in the M7 spirit; review fixes (dark-mode gold buttons were unreadable, dark print heads, labels drifting). Tests: v1 98 + 1 skipped, e2e 10, v2 green; bench p95 138–156 ms vs 184–189 before. Resume: owner's laptop check.



## 2026-11-29 — 0.43.1 follow-up (cloud, branch `claude/v2-phase4`)
- After #37 merged (CI green on main): printed tables leave out all-empty columns; journal document subtitle names its source; the journal book no longer waits for all its 200-entry pages before the screen opens (250–310 → 50–96 ms); smaller first batches for jbook and sales register.
- Checks: ui-shots 186 screens (360/768/1280 × light/dark) 0 errors, CLS 0, p95 145 ms; print-check 15 docs clean; v1 98 + 1 skipped, e2e 10 (test reads the first batch size instead of a fixed 150).

## 2026-11-29 — 0.43.2 old-system analysis (cloud, branch `claude/wonderful-pascal-jfuqxu`)
- The owner uploaded `ORACLE-ANALYSIS.zip` (his read-only analysis of MAS/M7 on the station PC: 21 docs, schema, screen/report/permission catalogues, form and report SQL, 31 screenshots) and asked: analyse it, add it to the repo, list what FuelPro lacks, ask before building anything.
- Sanitized copy in `docs/m7-analysis/` (README lists every change): checked against the snapshot's customer/supplier/user names (read-only), no credentials; removed amounts, one customer name, one person's name; masked amounts in screenshots 08–10; left out the 32 MB raw scan and a connection log.
- `docs/M7-GAP-ANALYSIS.md`: G-01..G-21 (daily posting screen per fuel, paper invoice number, customer search, drafts, reports, per-user control permissions, customer fields, attachments), what is already covered, deliberate differences, notes for the parallel run (FuelPro = MAS «الكل» view; MAS posting stopped 2026-10-01).
- No code changed (eslint ignore for the analysis' Windows tools only). Tests: see the PR. Resume: the owner's choice of gaps.

## 2026-11-29 — 0.44.0 meter readings + daily posting (cloud, branch `claude/wonderful-pascal-jfuqxu`)
- Owner: «اول قراءة العدادات نفس النظام القديم»; answered: readings have no book effect until posting, both screens in one PR, entry by machine no. + counter exactly like the old screen, saved final at once.
- Built: migration v20 (readings, postings, pump machine/counter), `src/readings.js` (readings, cancel, posting through `S.bookSale` extracted from createSale, undo by voiding the sales), screens `mread`/`mpost` with archive and prints, import keeps the old machine numbers.
- Checks: 105 unit + 1 skipped (9 new), e2e 11, ui-shots 24 screens clean, print-check `mread`/`mpost` clean, migration on a snapshot copy; ledger-guard review: no journal fault; 1 important + 5 smaller findings fixed with tests. Resume: owner types the old machine numbers and compares one day with the old system.

## 2026-12-01 — v2 editions paused (cloud, branch `claude/wonderful-pascal-jfuqxu`)
- After PRs #40–#42 (phone start fixes) the owner decided to stop the desktop and Android editions and develop the main system (v1). Recorded as ADR-45; CLAUDE.md §7a, KI-23/27/34 and NEXT-TASK updated. No code changed. Resume: the owner's choice of the next v1 gap.
- Same day, 0.44.1: code-quality review of v1 (big files: app.js/books-ui.js ~120 KB, services.js 62 KB with several responsibilities; routes consistent). Fixed KI-12 (duplicate i18n keys showed wrong words in shift cash moves and the vouchers' box column), removed unused code (eslint 29 → 0 warnings), `no-dupe-keys` back to error. Tests: unit 107 + 1 skipped, e2e 11, artifact 102. Resume: owner's OK to split the big files.
- Same day, 0.45.0: G-03 customer search (`public/party-pick.js`, Arabic normalisation, recent first, popover list so cards/tables never clip it) in 6 screens; new e2e test (hamza/yaa variants). Found that imported `sales.bill` is the station bill id, so G-02 needs its own `paper_no` column. Tests: unit 107 + 1 skipped, e2e 12, artifact 102. Resume: owner's answer on duplicate paper numbers (warning vs refusal).
- Same day, 0.46.0: G-02 paper invoice number — owner chose «warning + save anyway». `sales.paper_no` (v21) because imported `bill` is the station bill id; `assertPaperNo` before any write in sale and posting; `F.paperCheck` dialog; register search + statement. Tests: unit 109 + 1 skipped, e2e 13, artifact 104; migration proven on a v20 copy. Resume: G-18/G-19 permissions.
- Same day, 0.47.0: month-end close cycle (owner: organised cycle + month report, one org-wide close, negative box = warning, start at August 2026). `src/close.js` + migration v22 + screen `close-ui.js`; old lock routes go through it; December carries the year close; KI-26 closed. v2 CI made manual-only (owner). ledger-guard: 5 findings fixed with tests (cost adjustment line, station filter on stored reports, outdated year close, mid-month lock release, failing month named). Tests: unit 121 + 1 skipped, e2e 14, artifact 116. Resume: owner starts the cycle on the live system; then G-18/G-19.
- Same day, 0.48.0: owner asked to «complete the whole system». Batch 1 (no decisions): review reports G-11/G-12/G-17 (`src/review-reports.js`, screen `revrep`), G-10 trial balance range + balance-only (client side, beside the existing levels; a server-side duplicate was written then reverted), G-06 register filters. Tests: unit 125 + 1 skipped, e2e 16, artifact 120. Resume: batch 2 (G-08, G-13, G-15, G-16, G-09, G-20), then the owner's decisions for G-18/G-19, G-04, G-07, G-21.
- Same day, 0.49.0: owner «keep the font, fix the screens and colours». fuelpro-ui-critic reviewed 140 screenshots (light/dark, 360/1280); found a real isolation leak in analytics (fuels/pumps of every station and org) — fixed with a failing-first test; 15 screen defects fixed (audit details, WhatsApp/print buttons, phone title, charts, count totals, tiles, decimals, dates, empty tables). Tests: unit 126 + 1 skipped, e2e 16, artifact 121. Resume: batch 2.
- Same day, 0.50.0: gap batch 2 (G-20, G-15, G-16, G-09, G-13, G-08) with migration v23, `test/cards.test.js`, e2e for batch statements; print-kit `statementNode`/`statements`; compare-dump main vs branch shows only the new fields (+ the 0.49 analytics fix). Tests: unit 131 + 1 skipped, e2e 17, artifact 126. Resume: owner's decisions for G-18/G-19, G-04, G-07, G-21.
- Same day, 0.51.0: owner «use ui-ux-pro-max, improve screens, colours and animation — fabulous and world-class, keep the font». Ran the skill's design-system search (it proposed OLED dark + Fira: read as advice, not taken — it would replace the identity). Built ADR-47 «signature layer» on the same emerald & gold and Arial: var-based tokens (`--mesh`, `--grain`, `--hi`, `--edge`, `--card-bg`, `--metal`, `--gold-text`, `--spot`, `--lift`), a new `@media screen` section at the end of `public/app.css`, loops and `lift-in` / `.tab-ink` in `public/motion.css`, `inkTabs` + pointer light in `public/app.js`. Found and fixed: entrance `fill-mode: both` cancelled the tiles' hover lift. Proof: ui-lint 0, contrast 0/58, unit 133+1, e2e 17 (gallery baseline renewed via UPDATE_VISUAL=1), artifact 128, 140 screens with motion CLS 0 / p95 121 ms, print-check 15 docs. Resume: owner's feedback on intensity; then batch 3 decisions.
- Same day, 0.51.0 review: fuelpro-ui-critic 7/10, no blockers. Removed the hero sweep, drifting lights, shift-dot ring and backdrop blur (~400 repaints/s), the figure's glow; hover only under (hover:hover); bar caps clipped; rowspan rows; solid tab line + fonts.ready; rings hidden on phone. Tests: unit 133+1, e2e 17, artifact 128. Resume: owner opens a PR for 0.51.0 (PR #47 merged before it).
- 2026-12-02, 0.52.0: merged 0.51.0 (PR #48, CI green). G-18/G-19 per the gap analysis: `user_perms` (v24) grants/refusals over roles, read per request; `GRANTABLE`, `effectivePerms`, `GET /api/users/perms`, `copy_from`; `doc.backdate` (vouchers/expenses/deliveries), `sale.belowcost` (discount or list price under average cost: 409 confirm / 403); users screen with per-permission selects. Tests: unit 137+1, e2e 17, artifact 132; v24 on a snapshot copy, check-books OK. Resume: owner reviews staff permissions; then G-04/G-07/G-21.
- 2026-12-04, 0.53.0: the owner felt the work was lost and asked for a world-class, logical system, not the old one. Wrote the doc «FuelPro — خريطة النظام الجديد»: the evidence (35 menu lines, 4 ways to sell, shift apart from the meters, monthly-only tank reconciliation), the day cycle, 5 sections, the fate of every screen, and 4 phases (ADR-49). Phase 1: `NAV` became hubs + `nav.subnav` tabs; the e2e menu test walks every hub's tabs. PR #49 (0.52.0) opened. Tests: unit 137+1, e2e 17. Resume: the owner's answers, then phase 2.
- 2026-12-04, 0.54.0: the owner asked to develop WhatsApp and SMS messages (manual + automatic; customers, suppliers, owner; provider unknown). Built phase 1: `src/messages.js` (templates, compose from the books, log; migration v25), SMS button, message buttons after credit sale / receipt / supplier payment and on statements, reminders from the template, alerts to the owner, «الرسائل» screen. Fixed the dialogs' close button that read «الإقفال الشهري» (`closeBtn`). Provider research → ADR-50 (WhatsApp Cloud API recommended). Tests: unit 140+1, e2e 18, artifact 135. Resume: the owner's provider choice.
- 2026-12-04, 0.55.0: the owner set up a Meta app (test message OK); his number was held by another business portfolio, then he got a number ready. Built automatic WhatsApp: `src/wa.js` (sealed token, `wa_outbox`, sender with retries, owner day summary, hello_world test), hooks after credit sale / voucher / payments, send-now/send-all, opt-out, settings + outbox UI, `docs/WHATSAPP.md` with the 6 template texts (migration v26). Tests: unit 144+1, e2e 18, artifact 139. Resume: the owner's real Phone Number ID/token test, then webhooks.
- 2026-12-04, 0.56.0: the owner asked for Telegram as a second channel (spec: settings + getMe, `data/telegram.json`, one-time link codes with QR, long polling, sendMessage/sendDocument, wa_tg/tg_wa/tg fallback with a log of every try, a PDF button, an owner test; a PR, not merged). Built `src/telegram.js`, `public/telegram-ui.js`, migration v27 (`tg_links`, `msg_attempts`), and the outbox's channel loop in `src/wa.js`; `docs/TELEGRAM.md`. Tests: unit 149+1 (new `test/telegram.test.js` with a fake fetch), e2e 18, artifact 144. Resume: the owner tries it on the VPS/laptop, then merges.
- 2026-12-04, 0.56.1–0.56.4: after the owner merged Telegram (#55) he reported no PDF button, then black table rows, then a spinner that never stopped, then slowness. Fixed in turn: the direct «تيليجرام PDF» button (#56), rows given as plain arrays read `Array.prototype.fill` as a colour (#57, lint #58), a 60 s upload limit with stage labels and a smaller file (#59), timings in the toast and a warm-up (#60). The timing toast then showed the cause: 28.1 s of 28.3 s was the phone → server upload.
- 2026-12-04, 0.57.0: owner «احسه بطي اريد كل شي سريع كون مطور محترف». ADR-53: the phone sends a ~3 KB gzip description and the server draws the PDF itself: `public/stmt-pdf.js` became `create(env)` (same drawing code in the browser and Node, browser output byte-identical), `src/pdfdoc.js` (whitelist `clean()`, optional `@napi-rs/canvas`, one document at a time, 700 rows, 45 s), `POST …/tg/render`, gzip bodies (`readBody`, limit after unpacking), client flow with automatic fallback, `deploy/vps/engine.sh` (+ hooks in `install.sh` / `update.sh`). Same 4-page statement at 2 KB/s upload: 1.9 s vs 23.2 s (old path, even at 50 KB/s). A rare timing miss of the owner day summary (`wa.js`) was found when the whole suite ran on sql.js and fixed with a deterministic test. Tests: unit 166+1, e2e 20, artifact 161+1. Resume: the owner merges, runs `sudo fuelpro-update` and `sudo bash /opt/fuelpro/deploy/vps/engine.sh`, then checks the toast on the phone (~2 s with «رسم الملف»).
- 2026-12-04, 0.57.1: the owner's year statement (≈110 pages) went the old way (16 MB upload, 60 s timeout): the server cap was 700 rows. Two-pass layout in `public/stmt-pdf.js` (count, then draw+encode page by page, `jpegSync`), cap 6000 rows, quality 0.7 > 1500, render 120 s / client 180 s, `PDF_TOO_BIG` > 50 MB, sw v83. Byte-identical to 0.57.0 for small statements; 4000 rows = 4.8 s, 19.9 MB, 25 KB description. Unit 167+1, e2e 20, artifact 162+1. Resume: owner confirms engine.sh output and a real year send.
- 2026-12-06, 0.58.0: owner's real WhatsApp number works (test text arrives) but the «fp_balance» template showed «أُرسلت» and never arrived. ADR-54: Meta webhook (`src/wahook.js`, signed with the app secret, delivery states + reason in the outbox) and «PDF من رقم المحطة» (`src/wa.js` media upload; free document inside 24 h, else `fp_statement` template). Migration v28, sw v84. Unit 174+1, e2e 21, artifact 169+1. Resume: owner wires the webhook in Meta, creates fp_statement, reads the real failure reason.
- 2026-12-06, 0.59.0: the webhook showed 131042 (payment restricted); owner chose both ways. 360dialog provider (prepaid, unsigned webhook by URL token) and «واتساب عبر QR» (`src/waweb.js`, optional Baileys 6.7.24: GitHub version list 404 → 405 refusals, fixed by reading the version from web.whatsapp.com; a real QR then came back). Route order + requeue of messages Meta failed to deliver. Migration v29, sw v85. Unit 179+1, e2e 21, artifact 174+1. Resume: owner links a spare number; libsignal GPL-3.0 noted (KI-37).
- 2026-12-06, 0.60.0: owner cannot pay Meta and asked for a QR route «like the official, not banned». ADR-56: warm-up cap, typing presence, adaptive gaps, day hours (rows wait), «توقف» opt-out by reply, WhatsApp receipts → delivered/read, 6 h pause on rate limit, stop on 403/440 with Telegram alerts. No migration, sw v86. Unit 183+1, e2e 21, artifact 178+1. Resume: owner links a spare WhatsApp Business number.
- 2026-12-06, 0.60.1: the owner's `fuelpro-update` rolled back 0.59/0.60 (1 test failed). Cause: test/vps.test.js ran engine.sh in /opt/fuelpro, which tried to install the not-yet-installed QR library as the service user. Fix: `FUELPRO_ENGINE_CHECK=1` check-only mode for the test. Proved on a production-only copy without the library (180/0/4). Resume: owner reruns fuelpro-update.
- 2026-12-06, 0.61.0: owner showed nine send buttons on the statement («ماهو هذه العشوائية»). One «إرسال ▾» popover menu (PDF: station WhatsApp / Telegram / share from phone; text: balance message) + «⋯» (CSV, Telegram link, opt-out), on the statement and four reports; bottom sheet on phones. e2e helpers openItem/pressItem. Unit 183+1, e2e 21, artifact 178+1. Owner had linked the QR number; resume: confirm a real send.
- 2026-12-06, 0.61.1: owner's QR messages showed «في انتظار هذه الرسالة». Cause: no getMessage(), so retry receipts went unanswered (Baileys' own doc). Now sent messages are kept 3 days in waweb/<org>/sent.json and returned on retry; msgRetryCounterCache + cached key store. Unit 184+1. Resume: owner resends, confirms they open on the phone.
- 2026-12-06, 0.61.2: the owner asked for a `backend-design` audit of the whole server, then «ابدأ». Probed all 188 routes as anonymous / viewer / cashier / another organisation (no leak between organisations, no 500) and measured a sign-in flood: 150 wrong sign-ins from one address with different e-mails held `/healthz` 4.4 s (synchronous scrypt; the limit was per address + e-mail only). Fixed: a budget per address spent before the hash, IPv6 /64 keys, tables that never lift a lock (ADR-57); and salaries, advances, payroll runs, suppliers and what is owed to them, readable by a cashier through plain `read`, now follow the screens' own «or» (`S.needAny`). New KI-39..42 from the same audit. Tests: unit 195+1 skip (+11; run against the old code with only the constants exported, 9 of them fail), e2e 21 (20 + 1 skipped), artifact 190 pass + 1 skipped, lint / typecheck / ui-lint / contrast 0. Resume: KI-39 (idempotency keys), then KI-40 (request log).
- 2026-12-07, 0.62.0: «اكمل الكل وفتح pr واحد لكل الإصلاحات» — the rest of the 0.61.2 audit in one release and one PR. KI-39: `idem_keys` + `S.once` on ten creators, the screen keeps a key per save, a browser test loses the reply and saves again. KI-40: request id + one JSON log line; measured that `GET //[` ended the whole server process (now 400). KI-41: delivery / expense / cash-box lists follow their screens. KI-42: `synchronous=FULL` (stress 245 vs 244 req/s here; `scripts/bench-sync.js` for the laptop) and Caddy 32 MB on the four document routes, proved with real Caddy 2.11.2 and 2.8.4 (the update notice itself stopped `set -e` runs when the env file was missing: caught with stub files). ADR-58, ADR-59; KI-43…46 opened; KI-47 recorded (`npm test` is ~135 s not ~15 s: one uncleared 120 s timer in `src/waweb.js`, same on the previous commit, code untouched). Unit 237 (236 + 1), e2e 22 (21 + 1 skipped baseline), artifact 232 (227 + 5 skipped), lint / typecheck / ui-lint / contrast 0. Resume: the owner reviews the PR; after merge `sudo fuelpro-update`, `fuelpro-domain` if it says so, `bench-sync.js` on the laptop.
- 2026-12-07, 0.62.1: the owner merged PR #69 and answered «اصلحه» to the note about KI-47. `within()` in `src/waweb.js` raced each call against a timer it never cleared, so `test/waweb.test.js` held Node open for 121 s and `npm test` took ~135 s; it now cancels the timer (as `limit()` in `src/pdfdoc.js` already did). Measured here: waweb file 121 → 2 s, `npm test` 26 s, page-engine suite 44 s; three tests count the live timers (two fail on the old code: 34 against 31, 37 against 35). Unit 240 (239 + 1), artifact 235 (230 + 5), lint / typecheck / ui-lint 0. Resume: the owner reviews and merges the small 0.62.1 PR; KI-43, KI-45 and ADR-57 are still his decisions.
- 2026-12-07, 0.63.0: the owner asked to load the best front-end design skills and improve the UI/UX. Used `frontend-design`, `ui-ux-pro-max` and `fuelpro-printing` as advice under ADR-24 / ADR-43 (a search for new skills found nothing to add). Before/after demo screenshots showed the week chart's bars all about the same height (a percentage of a shrinking flex column), focus lost after every screen change, bare «no data» lines, and phone cards opening with a counter. Added (ADR-60): quick jump (Ctrl+K, title-bar button, «بحث» in the phone bar; screens in three languages, customers and suppliers → statement; suppliers re-read at each opening), proportional bars with a touch/keyboard tooltip, a focus rule after `render()` with a skip link (the first draw keeps the focus so the first Tab is the skip link), `F.empty` empty states, an offline strip, `data-card` title/skip for phone cards, cash/credit tiles. The «after» screenshots showed the new title-bar button cutting screen titles up to 1280 px (901–1024 px were cut before it too): the bar's tools now give way in steps into the side menu and every title is whole from 901 px in ar/en/fr. Tests: unit 240 (239 + 1), e2e 26 (25 + 1; four new), artifact 235 (230 + 5), lint / typecheck / ui-lint 0, contrast 0 / 70, ui-shots 104 screens clean, print-check unchanged. Resume: the owner reviews the PR; KI-48 (sortable columns) if wanted.
- 2026-12-07, 0.64.0: the owner asked for the whole front end to start data at the top (six reference pictures for layout only) and allowed skipping the design rules. ADR-61: `layout.css` + `layout-ui.js`, one 52 px header, strip/toolbar/side panel/save bar, dashboard and customers/suppliers rebuilt, readings one row per pump; `scripts/ui-measure.js` shows header 123→52, no nested scroll, no horizontal scroll on 390 px. `src/` untouched. lint clean, npm test 239+1, e2e 25+1, contrast 0 failures, print-check ok, test:artifact ok. Resume at the list in docs/NEXT-TASK.md (screens not yet restructured).
