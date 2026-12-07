# NEXT-TASK — where to resume

## 2026-12-07 — 0.64.0 layout pass (ADR-61) — branch `claude/sleepy-curie-h2taft`, no PR (the owner has not asked)
- After merge: `sudo fuelpro-update` (no migration, service-worker cache v90). On the laptop `git pull`.
- Still to restructure (each its own commit, measured with `node scripts/ui-measure.js [--phone] --only <key> --shots --out <dir>`): #mpost (totals as text), #day/#mtr (strip), #prc/#cur (current values first), #stock/#pur/#cnt (table first, forms in the panel), #vch/#exp (strip and a small empty state with «سند جديد»/«مصروف جديد»; the key `u.newVch` exists, not wired), #box, #acct/#jbook (expandable entries), #stm (account picker in the toolbar), reports #fa #fin #rep #sreg #revrep (sticky header and total), #close/#yc (checklist), #setup/#users (tabs, one save per section), #ana (tables first), customer edit as a side panel, modals with a one-line footer.
- Done in the second batch: #shift, #inv (a table per tank), #msgs/#tg (settings folded), #ana period bar; #bank and #audit already fit (a row per account; the audit shows action + detail). Open, small: the «تفاصيل» column of #pur is clipped by the table's own horizontal scroll at 1366; the customers toolbar still wraps to 4 rows on a 390 px phone.
- Needs the owner's OK first: the «عمل اليوم خطوة خطوة» view; a «آخر سداد» column (needs a query for the last receipt per customer); the dashboard no longer lists the latest sales.
- Not tested: a real phone, the 500-record and billions cases on a real station copy, slow network; the demo has only 6 customers so «9 customers visible» is by arithmetic (row 40 px).

## 2026-12-07 — 0.63.0 UX/UI pass (ADR-60) — on branch `ccr-1cc9b0ca-13djxj`, PR open, NOT merged until the owner says «ادمج»
- After merge: `sudo fuelpro-update` (no migration; service-worker cache v89, so phones and the laptop pick up the new screens on their next load). On the laptop: ship as usual (KI-02).
- Owner, to try: Ctrl+K on the laptop (or «بحث» in the phone's bottom bar) → type part of a customer's name → Enter opens the statement; the dashboard's week chart now follows the sales; turn the phone's data off for a moment to see the offline strip. On a laptop narrower than 1440 px the light/dark switch is in the side menu's account group («المظهر»); below 1280 px «التفضيلات» and the user's name are there too, and below 1100 px Excel.
- Next UX steps if wanted: sortable column titles with a server order per list (KI-48); a `fuelpro-ui-critic` round on the new screens; try the palette with a real phone keyboard.
- Still the owner's: KI-43, KI-45, ADR-57 (unchanged by this release).

## 2026-12-07 — 0.62.0 server audit, second batch — merged by the owner as PR #69 (09:40 UTC); the steps below are his to do, none was confirmed done when this was written
- 0.62.1 (a separate small PR): KI-47 fixed — `within()` in `src/waweb.js` cancels its timer, `npm test` takes ~26 s instead of ~135 s. After merging, only the usual `sudo fuelpro-update` (no migration, no screen change).
- After merge: `sudo fuelpro-update` — **migration v30** (one new table, additive; the old code still opens the database) and service-worker cache v88 (the screens pick up the one-key-per-save change on their next load). If it prints «!! Caddy's config is older than this code», run once `sudo fuelpro-domain <the same domain>` (re-renders the Caddyfile, keeps the certificate and the redirects; docs/VPS.md §3). On the laptop: ship as usual (KI-02).
- Owner, on the laptop, once: `node scripts/bench-sync.js --dir <the folder that holds data\>`. If «FULL costs» is a few ms keep the default; if it is tens of ms and the station feels slow, set `DB_SYNC=normal` knowing a power cut may take back the last saved documents. Real data was never touched by any of this.
- Owner decisions left open: **KI-43** (a cashier sees stock cost and stock moves through the «الخزانات» screen), **KI-45** (freeze messaging; the QR route's fate before the product is sold), supervisor / viewer salaries (ADR-57).
- Next from the audit if wanted: KI-44 (an owner-only status route: outbox backlog, last backup age, slow-request count), KI-46 (count void rows without a reason in `scripts/check-books.js`)).

## 2026-12-06 — 0.61.2 server audit: sign-in flood + who reads salaries and suppliers — on branch `ccr-1cc9b0ca-13djxj`, NO PR yet (the owner has not asked)
- After merge: `sudo fuelpro-update` (no migration, no front-end change). Nothing else to do.
- Owner decision left open (ADR-57): supervisors and viewers (`report.read`) still read salaries, because their screen opens with it. To hide them: take `report.read` out of `SCREEN_PERMS.emp` (public/app.js, bump `CACHE`) and out of `VIEW` in `src/payroll.js`, together.
- Next from the same audit, in this order: **KI-39** a `client_id` key on payments, vouchers, supplier payments, expenses, deliveries, cash moves, transfers (migration v30, like `sales`); **KI-40** one log line per request with an id (and the two 500s that should be 400/403); **KI-41** the same server-side gate for boxes, deliveries, expenses, transfers, stock moves; **KI-42** `synchronous=FULL` measured with `scripts/bench-api.js`, and compare the live Caddyfile's 2 MB body limit with the 16–30 MB routes.

## 2026-12-06 — 0.60.1 fix for the refused update — PR open, NOT merged until the owner says «ادمج»
- After merge: `sudo fuelpro-update` must now pass the tests and reach 0.60.1 (it installs the QR library at its end); then the 0.60.0 steps below.

## 2026-12-06 — 0.60.0 QR route like a person — PR open, NOT merged until the owner says «ادمج»
- After merge: `sudo fuelpro-update` (no migration; the QR library from 0.59.0 stays).
- Owner: a spare number on WhatsApp Business with the station's name and photo → link by QR → «تجربة» → route «QR فقط» (Meta cannot be paid) → let the warm-up run (20/day, +20/day).
- Watch: Telegram alerts (403 / «too many»); the outbox «وصلت/قُرئت».

## 2026-12-06 — 0.59.0 WhatsApp without the payment wall — PR open, NOT merged until the owner says «ادمج»
- After merge: `sudo fuelpro-update`, then once `sudo bash /opt/fuelpro/deploy/vps/engine.sh` (prints «WhatsApp QR library 6.7.24: installed»).
- Owner: link a SPARE number by QR (not 737 100 070, which is on Meta), «تجربة», then choose the route (e.g. «الرسمي، ثم QR إن فشل»).
- If he opens a 360dialog account: provider «360dialog», its API key, «تسجيل الـ Webhook لدى 360dialog».
- If the QR link fails with 405 again: WhatsApp changed the protocol; check `fetchLatestWaWebVersion` and the library version (KI-37).

## 2026-12-06 — 0.58.0 WhatsApp webhooks + PDF from the station number — PR open, NOT merged until the owner says «ادمج»
- After merge: `sudo fuelpro-update` (migration v28 runs by itself).
- Owner, in Meta: Configuration → Webhook (Callback URL + Verify token from FuelPro) → Verify and save → subscribe «messages»; App Secret into FuelPro; create the `fp_statement` template (Utility, Arabic, Document header) — `docs/WHATSAPP.md` §2ب/§2ج.
- Then resend «رصيد العميل»: the outbox shows Meta's real reason if it does not arrive (expected suspects: 131042 payment, 131049, a paused template).

## 2026-12-04 — 0.57.1 a year's statement drawn by the server — PR open, NOT merged until the owner says «ادمج»
- After merge: `sudo fuelpro-update`, and (if not done yet for 0.57.0) `sudo bash /opt/fuelpro/deploy/vps/engine.sh` — must print «PDF engine 1.2.1 … working». Without the engine every statement still goes the slow way.
- Then the owner sends the same 2026/01/01→12/04 statement: the button must NOT show «(KB 15971)»; expect a few seconds with «رسم الملف» in the stages.
- If it still uploads KBs of file: ask for `GET /api/stations/<sid>/tg/status` → `render` (engine missing or `PDF_ENGINE=off`).

## 2026-12-04 — 0.57.0 «تيليجرام PDF» drawn by the server (ADR-53) — PR open, NOT merged until the owner says «ادمج»
- **After the merge, on the VPS** (the owner runs it; the agent has no SSH):
  ```
  sudo fuelpro-update
  sudo bash /opt/fuelpro/deploy/vps/engine.sh
  ```
  The second command is needed once: the first update after this release still runs the OLD `fuelpro-update`. It prints «PDF engine 1.2.1 installed and working» or the reason. Later updates do it by themselves.
- **Then the owner checks** «تيليجرام PDF» on the phone: the toast should read about 2 s and include «رسم الملف». If it still shows ~28 s without «رسم الملف», the engine is not installed or is off (`docs/TELEGRAM.md` §6).
- **Open (KI-36):** server-drawn files are not pixel-identical (no ☎, Arabic ≈ 6.5 % larger); above 700 rows the browser path stays. Ask the owner to compare one printed statement from each path.
- **Next speed ideas, only if the owner still finds anything slow:** measure each screen on the phone (the 0.56.4 toast pattern), look at the first load over the weak network (service-worker shell, compressed files, a lighter first screen), consider Cloudflare in front of fuelpro-ye.com or a Gulf-region VPS (helps the route, not the uplink).
- Still waiting on the owner: Meta display-name approval, the station number, the 6 Arabic WhatsApp templates (`docs/WHATSAPP.md`), the 6 shift-close questions (ADR-49).

## 2026-12-04 — 0.56.0 Telegram, second channel (ADR-52) — PR open, NOT merged (owner's instruction)
- **The owner** tries it from the PR description: BotFather → paste the token → link himself → test message.
- **Then:**
  - links for customers;
  - decide whether reports should also go to the cashier;
  - reconcile with the laptop's unpushed `wacloud.js` / `wa-cloud.json` before merging.
- **Next:** delivered/read status for Telegram is not needed (sendMessage answers at once). Possible: a /balance command in the bot for linked customers.

## 2026-12-04 — 0.55.0 automatic WhatsApp built (ADR-51)
- **The owner** follows `docs/WHATSAPP.md`: station number, permanent System User token, the 6 templates (Utility, ar). Then in FuelPro → «الرسائل»: Phone Number ID + token, switches, hello_world test.
- **Next:**
  - webhooks for delivered/read status and replies (needs the VPS URL);
  - messages for sales posted by the daily posting (`readings.js`);
  - an SMS gateway fallback if the owner wants it.

## 2026-12-04 — 0.54.0 messages, phase 1 done (ADR-50)
- **Messages phase 2, automatic sending:** waits for the owner to choose a provider. WhatsApp Cloud API is recommended; SMS gateway only as a fallback. Keys go through the environment's secrets. Plan:
  - `src/notify.js` provider adapter;
  - a per-customer «send automatically» flag;
  - a send queue with retries in `msg_log` (add a status column);
  - a daily owner summary.
  - It needs the VPS (always on).
- Phase 2 of the system map (ADR-49) still waits for the owner's answers on the shift close.

## 2026-12-04 — new direction (ADR-49): phase 1 done (0.53.0, the new menu)
- The plan is in the owner's doc «FuelPro — خريطة النظام الجديد» (https://claude.ai/artifact/8wDXURnjHHiW7o6fzNtSL1).
- Next is **phase 2, one shift-close screen.** It needs the owner's answers to the doc's questions first: who closes the shift; whether tanks are dipped every shift or once a day; the loss tolerance (0.3–0.5% is usual); and who types the credit slips.
- Then phase 3 (daily wet-stock reconciliation + approve the day) and phase 4 (the owner's dashboard).
- Paused: the G-04, G-07 and G-21 M7 items.

## 2026-12-02 — 0.52.0 permissions G-18/G-19 (owner: «complete the permissions»)
- Done: ADR-48. Users screen → «تعديل الصلاحيات» → «صلاحيات خاصة بهذا المستخدم» (follow the role / the opposite) and «نسخ صلاحيات مستخدم». `doc.backdate`, `sale.belowcost`. Schema v24. CACHE `fuelpro-shell-v71`.
- Owner: after the update, review the staff at the station and refuse what each should not do (e.g. `doc.backdate` for a supervisor).
- Not done: account secrecy (old 54–55), low priority. Still waiting on the owner: G-04 drafts, G-07 journal templates, G-21 attachments, the Flutter API design draft.

## 2026-12-01 — 0.51.0 signature visual layer (owner: «use ui-ux-pro-max, fabulous and world-class, keep the font»)
- Done: ADR-47 (light, depth, living details on the same emerald & gold and Arial). CACHE `fuelpro-shell-v70`. Design-gallery baseline renewed.
- Owner: look at it on the laptop and the phone; say which details to tone up or down (e.g. the hero rings, the tank waves, the pointer light) — each is one rule in `public/app.css` / `public/motion.css`.
- Still waiting on the owner from before: G-18/G-19, G-04, G-07, G-21; the Flutter API design draft.

## 2026-12-01 — 0.50.0 gap batch 2 done (no owner decision needed)
- Done: G-20, G-15, G-16, G-09, G-13, G-08 (CHANGELOG 0.50.0). **Owner after merge:** `sudo fuelpro-update` (migration v23 adds columns only).
- Left from the M7 gap list, all needing the owner: **G-18/G-19** per-user permissions (security model), **G-04** drafts for the daily posting, **G-07** journal templates / recurring vouchers, **G-21** attachments (storage, backups). Plus the Flutter API design (waiting for approval).

## 2026-12-01 — 0.49.0 UI defects and colours (owner: «keep the font, fix the screens' errors and colours»)
- Done from the ui-critic list: items 1–15 and 17 (see CHANGELOG 0.49.0). Left on purpose: blank vs «0» cells inside some tables (style, low); the dashboard and analytics use different windows for «days of stock» (two definitions; both now whole days); acct/vch «no data» outside a card.
- Next: batch 2 of the gap list (G-08, G-13, G-15, G-16, G-09, G-20); batch 3 waits for the owner (G-18/G-19, G-04, G-07, G-21).

## 2026-12-01 — 0.48.0 review reports + filters (owner: «complete the whole system»)
- Done (no owner decision needed): G-11, G-12, G-17, G-10, G-06. Plan for the rest, in batches:
  - **Batch 2 (no decision):** G-08 batch statements, G-13 monthly stock valuation (comparison only), G-15 FX rate limits (warning), G-16 chart rules (warning), G-09 group statement + search, G-20 customer card fields.
  - **Batch 3 (needs the owner):** G-18/G-19 per-user permissions (security model), G-04 drafts for the daily posting, G-07 journal templates / recurring vouchers, G-21 attachments (storage size, backups).

## 2026-12-01 — 0.47.0 month-end close cycle (ADR-46)
- Done: see CHANGELOG 0.47.0, ACCOUNTING-RULES §17. **Owner after merge:** `sudo fuelpro-update` (migration v22: one table + one column), then «الإقفال الشهري» → «بدء دورة الإقفال» → August 2026. On a snapshot copy August shows only the warning «صندوق سالب» ×2 (KI-06).
- Note: the lock can no longer be set to a day inside a month (whole months only, owner's design).
- Next by the agreed order: permissions per user (G-18/G-19), then the small reports; the Flutter API design still waits.

## 2026-12-01 — 0.46.0 paper invoice number done (G-02)
- Done: see CHANGELOG 0.46.0 and ACCOUNTING-RULES §16 «Paper invoice». **Owner after merge:** `sudo fuelpro-update` (migration v21 adds a column + index; copies the paper numbers typed in daily postings since 0.44).
- Not covered on purpose: paper numbers of the imported year are inside the memo text («كرت96551…»), so the duplicate check starts with new entries (the register search still finds them in the memo).
- Next by the agreed order: permissions per user (G-18/G-19), then the small reports (G-11, G-12, G-08, G-10, G-13, G-14); the Flutter API design still waits for the owner's approval.

## 2026-12-01 — 0.45.0 customer search done (G-03), G-02 waits for the owner
- Done: `public/party-pick.js` in every customer picker (see CHANGELOG 0.45.0). `F.partyPick(list, opts)` behaves like a <select> (`.value`, `.party`, `change`); `F.normAr` is the shared Arabic normaliser — reuse it for any future search (accounts picker `acctPicker` still uses a <datalist>; moving it is a separate change).
- **G-02 next, needs the owner's answer:** duplicate paper number for the same customer = warning with «save anyway» (proposed) or refusal. Finding: imported `sales.bill` holds the old station bill id (MBMID), 2,435 same-day repeats per customer; the posting screen (0.44) writes the paper number into the same column → add `sales.paper_no` (migration v21), move 0.44 postings' values there, search + statement + duplicate check on it.

## 2026-12-01 — owner: stop desktop & Android, develop the main system (ADR-45)
- v2 (desktop, phone, server edition) paused; KI-23, KI-27, KI-34 wait. All new work in v1.
- Next in v1, by the owner's choice: gaps of `docs/M7-GAP-ANALYSIS.md` — proposed G-02 + G-03 (paper invoice number, customer search everywhere), then small reports (G-11, G-12, G-08, G-10, G-13, G-14), then per-user permissions (G-18/G-19). Open question for G-02: a duplicate paper number = warning or refusal.
- **0.44.1 done** (same branch): KI-12 duplicate dictionary keys fixed, unused code removed, eslint 0 warnings. Proposed next (owner's OK needed, a migration not a cleanup): split the big files one PR each, behaviour unchanged, proved by `compare-dump.js` — `src/services.js` (sales / parties / setup / account security), then `public/app.js`, `public/books-ui.js`.
- Still with the owner: `sudo fuelpro-update` for 0.44.0 and typing the old machine numbers; PRINT-CHECKLIST «0.43»/«0.44».

## 2026-11-29 — 0.44.0 meter readings + daily posting (branch `claude/wonderful-pascal-jfuqxu`, PR #39; built on 0.43.1 → merge #38 first)
- Done: the owner chose «اول قراءة العدادات نفس النظام القديم» and answered 4 questions (no book effect until posting; readings + posting together; machine no. + counter like the old screen; saved final at once). Built `src/readings.js`, `public/readings-ui.js` (screens `mread`, `mpost`), migration v20, ADR-44, ACCOUNTING-RULES §16.
- **Owner after merge:** `sudo fuelpro-update` (migration v20 adds tables and two pump columns; existing pumps get machine numbers 1–6 from their names). Then «قراءات المكائن» → «إعداد المكائن»: type the old machine numbers (2, 4, 5, 9, 14, 15) and counters. Try one day: readings → «ترحيل مبيعات المحطة» → compare with the old system's posting of the same day (PRINT-CHECKLIST «0.44»).
- Open: KI-34 (no v2 port yet). Next gaps by the owner's choice: G-02 (customer search everywhere, duplicate paper numbers across days), G-03, reports.

## 2026-11-29 — 0.43.2 old-system analysis + gap list (branch `claude/wonderful-pascal-jfuqxu`, PR open; built on 0.43.1 → merge PR #38 first)
- Done: the owner's read-only MAS/M7 analysis added as `docs/m7-analysis/` (sanitized: amounts, one customer name, one person's name, 3 screenshots masked; 32 MB raw scan left out); `docs/M7-GAP-ANALYSIS.md` = 21 gaps with priority, what FuelPro has today (file:line), proposal, size, and the decision each needs.
- **Waiting for the owner (he asked to be asked before any implementation):** which gaps to build, in which order. Proposed order: G-02 + G-03 (paper invoice number, customer search), then G-01 + G-05 (+ G-04 drafts) daily posting screen per fuel, then small reports (G-11, G-12, G-08, G-10, G-13, G-14), then permissions (G-18/G-19).
- Open design questions for G-01: which pump a credit line belongs to; void the whole day or line by line. For G-02: duplicate number = warning or refusal.

## 2026-11-29 — 0.43.1 (branch `claude/v2-phase4`, PR open; 0.43.0 merged as #37)
- Done: print drops columns empty on every line (print-kit `dropEmptyColumns`), journal document subtitle «المصدر: …», journal book opens at once and fills when its pages arrive (switch 50–96 ms), smaller first batches (jbook 80/50/25, sales register 200/120/60).
- Owner still to check on the laptop: PRINT-CHECKLIST «0.43» (Arial vs an M7 statement — KI-31; phone size — KI-32; thermal 80/58 mm).

## 2026-11-29 — 0.43.0 one face & deeper emerald/gold (branch `claude/v2-phase4`, PR open)
- Done: ADR-43 font stack (local Arial → Arimo + Noto Sans Arabic → system-ui), palette, `public/motion.css` (+ v2 copy), components (ruled tables 15 px bold, quiet buttons, letterhead in the menu, breadcrumb), M7-style print, guards (font-family, italic, motion-prop, motion-file, font-file; print-check other-fonts + Arabic page numbers), `docs/palette.html`, reviewer rounds (UI-AUDIT §9).
- Owner to check on the laptop: PRINT-CHECKLIST «0.43» (Arial look vs an old M7 statement — KI-31, phone size — KI-32).
- Open: KI-28 (legacy Arabic strings), KI-29 (v2 printed documents), KI-30/KI-33 (phone ledgers as cards, server memos in English, screen date format, voided-row shrink), ui-lint does not yet check colours inside app.css `@media print` blocks.

## 2026-11-29 — 0.42.0 UI & print quality (branch `claude/wonderful-pascal-jfuqxu`, PR open)
- Done: tokens + guards (`scripts/ui-lint.js` 9 rules, `scripts/contrast-check.js`, `scripts/ui-shots.js`, CI step), components on the scale in v1 and v2, keyboard/dialogs/unsaved guard (`public/app.js` «keyboard and dialogs»), CLS fix (`fitTables(main)` before first paint), voucher/journal print (original + copy, 4 signatures, stamp, VOID stamp), print-check `split` + `vchVoid`, visual gallery test, `docs/UI-AUDIT.md`, ADR-42, reviewer agent `.claude/agents/fuelpro-ui-critic.md`.
- Open: KI-28 (997 legacy Arabic strings in code, frozen), KI-30 (reviewer 6–8/10: phone ledgers, server memos in English, litre precision), KI-29 (v2 printed documents need a v2 dictionary first; A5/80 mm voucher, expense document, period-lock report; «voided by» name needs an API field).
- Owner checks on the laptop / thermal printer: `docs/PRINT-CHECKLIST.md` § «0.42 vouchers».

## 2026-11-28 — 0.41.0 v2 phase 7 users & sign-in (branch `claude/wonderful-pascal-jfuqxu`, PR open)
- Done: `auth.ts` + `totp.ts` (port of v1 auth/services/logins/totp), `Ctx.secrets` (`secrets-node.ts` scrypt + AES-GCM as v1, `secrets-web.ts` PBKDF2), migration 007, server cookie sessions + `x-fp` header, local editions with in-memory sessions, UI login / first run with owner password / «المستخدمون» / «حسابي» (QR from public/qr.js); parity on 3 engines (84 v2 tests); migrate-v1 `--with-logins`. KI-24 closed, ADR-41.
- Open: password reset by e-mail (v1 has it), passkeys (ADR-37), a v1 database on the desktop edition (scrypt hashes cannot be checked by WebCrypto).
- Next (owner to choose): phase 8 = fixed assets & payroll (last v1 modules) or e-mail password reset. KI-26 still waits.

## 2026-11-28 — 0.40.0 v2 phase 6 foreign currencies & year close (branch `claude/wonderful-pascal-jfuqxu`, PR open)
- Done: `currencies.ts` (currencies, dated rates, revaluation preview/post, year close preview/close/reopen), FC accounts and FC vouchers in `finance.ts`, fc_* on journal lines (post + reverse) in `ledger.ts`, migration 006, finance-tab cards (`ui/src/currency.ts`); parity on 3 engines (75 v2 tests); migrate-v1 29 tables / 17 checks; compare-reports adds revaluation, year-close preview, currencies. Snapshot copy: 22/22 reports equal on both engines. Report `docs/V2-PHASE6.md`.
- Next (owner to choose): phase 7 = v2 users & sign-in (KI-24, recommended) or fixed assets & payroll. KI-26 still waits for the owner's OK (the finance UI already proposes the station's date).

## 2026-11-28 — 0.39.0 v2 phase 5 financial reports & printing (branch `claude/wonderful-pascal-jfuqxu`, PR open)
- Done: `statements.ts` (income statement, balance sheet, cash flow, profit by month, meter sheet, boxes, collections, daily report, letterhead), migration 005 `org_brand`, «التقارير» tab, `print.ts`/`print.css` (v1 print kit ported), statement + receipt printing; parity on 3 engines (66 v2 tests); `tools/compare-reports.ts` 33/33 on the demo year and 18/18 on the snapshot copy, SQLite and PostgreSQL. Report `docs/V2-PHASE5.md`.
- Open: KI-27 (Android WebView cannot print: native print / share-PDF with the APK test), fixed assets in the cash flow (no register in v2 yet), cash flow on SQLite ~15% below v1 under saturation (cause not found).
- Next (owner to choose): phase 6 = currencies & rates (+ year close) or v2 users & sign-in (KI-24). KI-26 still waits for the owner's OK.

## 2026-11-28 — 0.38.0 v2 phase 4 finance (branch `claude/v2-phase4`, PR open)
- Done: `finance.ts` (accounts tree & boxes, expenses, cash moves, vouchers, manual journals, period lock, trial balance, ledger), migration 004, «المالية» tab; parity on 3 engines (57 v2 tests); migrate-v1 24 tables / 14 checks, also on the snapshot copy (113k rows, all equal). Report `docs/V2-PHASE4.md`.
- Deferred: foreign-currency boxes (FOREIGN_CURRENCY until the currencies module). KI-26 (period lock uses the UTC date, v1 too) — fix in both after the owner's OK.
- Next (owner to choose): phase 5 = financial reports & printing, or currencies first.

## 2026-11-28 — 0.37.1 site unreachable after a VPS reboot (KI-25, branch `claude/caddy-port-guard`)
- Cause found with the owner over SSH: nginx (not FuelPro's) held port 80 after a reboot → Caddy failed → no HTTPS; the app was healthy on 127.0.0.1. Owner disabled nginx. Code: update.sh now checks/restarts Caddy and prints the fix; install.sh names only installed web servers; docs/VPS.md row.
- Watch: one burst of `unable to open database file` (yearClose, 2026-11-27 16:22 CET, before the reboot) — not disk (13%) nor permissions (fuelpro:fuelpro 640); not seen after the reboot. Ask the owner if it recurs (journalctl -u fuelpro | grep -c 'unable to open').

## 2026-11-28 — 0.37.0 v2 phase 3 parties & collections (branch `claude/v2-phase3`, PR open)
- Done: `parties.ts` (customer/supplier edit, payments, supplier payments, voids, statements, ageing), migration 003, «العملاء والموردون» tab; parity on 3 engines (45 v2 tests), migrate-v1 22 tables / 12 checks. Report `docs/V2-PHASE3.md`.
- Next (owner to confirm): phase 4 = finance (boxes & banks, receipt/payment vouchers, expenses, manual journals, period lock). Statement paging for very long statements. Still open: KI-23 (owner's device test), KI-24 (users/sign-in before real data).

## 2026-11-27 — 0.36.0 v2 phase 2 stock & deliveries (branch `claude/v2-phase2`, PR open)
- Done: suppliers, deliveries, stock counts, transfers, reconciliation in the v2 core + migration 002 + stock screen; parity on SQLite/bridge/PostgreSQL (33 v2 tests); migrate-v1 covers 20 tables / 10 checks. Report `docs/V2-PHASE2.md`, ADR-40.
- Next (owner to confirm): phase 3 = customers & suppliers & collections (payments, supplier payments, vouchers, statements, ageing), same method. Still waiting: owner's try of the phase-1 APK / Windows installer (KI-23); users/sign-in module before real data (KI-24).

## 2026-11-27 — 0.35.0 sign-in history (branch `claude/user-logins`, PR open)
- Owner asked for user control + who signed in and when. Built on v1 (the live system): `login_events` (migration v19), `src/logins.js`, users screen columns (last sign-in, online now) + «sign out everywhere» + «سجل الدخول» section. 98 unit + 8 e2e + 93 artifact green.
- **Owner after merge:** `sudo fuelpro-update` on the server (migration v19 adds a table only). History starts from that moment (earlier sign-ins were never stored).

## 2026-11-27 — 0.34.0 v2 phase 1 (branch `claude/v2-phase1`, PR open)
- Done: `v2/` core (sales & shifts) on SQLite / PostgreSQL / desktop-phone bridge, parity with v1 to the minor unit, migration tool with proof, server + Tauri + Capacitor editions, CI (`.github/workflows/v2.yml`: core, ui, desktop Windows+Linux, Android APK). Report: `docs/V2-PHASE1.md`.
- **Owner:** try the CI artifacts (APK on the phone, `.exe` on the laptop) and report; choose the phase-2 module (proposal: stock & deliveries, then customers & collections); say when signing is wanted.
- Next session: phase 2 = next module ported the same way (port → parity scenario → invariants → UI screen → migration checks extended). Keep v1 untouched. Users/sign-in module (ADR-37, KI-24) before any real data reaches v2.

## 2026-11-27 — 0.30.0 UI polish (PR open, branch `claude/ui-polish`)
- Owner keeps the original look (ADR-29). Next polish candidates, same style: busy spinner on save buttons, clearer form errors under the field, dashboard small fixes. Ask before anything bigger.
- Printing (KI-07): plan agreed in chat; branch `claude/print-overhaul` has no commits — rebuild it from `main` after this PR (both touch app.js/app.css).
- PR #20 («ليل الياقوت») closed; its branch `claude/ui-sapphire` can be deleted by the owner.

## 2026-11-26 — 0.29.0 off-site backup (PR pending merge)
- Built: `fuelpro-offsite` (deploy/vps/offsite.sh + systemd timer), status in `GET /api/backups`, alert `offsite`, backup screen line + «download a fresh copy» button (ADR-28, KI-10). 94 unit + 7 e2e + 89 artifact green. NOT run against real Google Drive from the cloud (no token): only a stub rclone; the first real run is the owner's.
- **Owner after merge:** `sudo fuelpro-update`, then docs/VPS.md §4 (rclone authorize on the laptop → `sudo fuelpro-offsite setup` on the server). Check Drive shows `FuelPro-backups/…db.gz` and the screen shows the green line. Then try a restore of one copy into a scratch DB (`gunzip`, `node scripts/check-books.js`) once, so the copy is known to be good.
- Still open with the owner: laptop entries after 2026-11-23? (needs `laptop-send-data.ps1`); run `new-org.js`; try the employee carry-over; change root/app passwords; SSH keys.

## 2026-11-26 — own domain live
- **https://fuelpro-ye.com** (GoDaddy DNS: A @ → 212.90.120.15, TTL 600; forwarding removed). Verified from outside: HTTPS 200, HTTP/2, no Alt-Svc, registration closed. Server code at 0.28.1 (PR #17); this PR (0.28.2) only fixes `domain.sh`.
- Owner to do: tell staff the new address (no `www`; each user signs in once again, phones «Add to home screen» again); create the trial org (`new-org.js`); try «نقل حسابات الموظفين القديمة»; change the root password; SSH keys instead of password.

## 2026-11-24 — 0.28.0 employees & payroll (branch, PR pending)
- Built and tested (87 unit + 6 e2e). On the server after merge: `sudo fuelpro-update` (migration v17 adds tables only).
- **Owner chose (a) carry-over (KI-20).** After merge + `sudo fuelpro-update` on the server: الموظفون والرواتب ← «نقل حسابات الموظفين القديمة» ← check the preview (27 accounts, 1,667,517.995 / 26,891) ← تنفيذ. Then enter salaries on each employee card, and stop using vouchers on the old 125xx accounts (they are closed).
- New system accounts 1160/2200 sit at the root of the imported tree; the owner may move them under groups 12/22 from the chart screen.

## State 2026-11-24 — FuelPro LIVE on the owner's VPS
- https://212-90-120-15.sslip.io (Contabo, Ubuntu; installed by the owner with `deploy/vps/install.sh`; HTTPS 200; schema v16).
- Data: محطة التميز from `dev-data/fuelpro-snapshot.db` (to 2026-11-23 ~08:00 Yemen time; 13,857 journals, 11,881 sales; books check all OK), loaded with `fuelpro-restore` at the owner's explicit request. The owner account got a new password generated on the server.
- **Open with the owner:** (1) change the owner password and the root password (both appeared in chat); (2) decide the ONE live system (VPS or laptop) — no sync; (3) if the laptop has entries after 2026-11-23 08:00, send them with `deploy\vps\laptop-send-data.ps1` (replaces the server DB after the books check); (4) a real domain instead of sslip.io (`install.sh --domain`); (5) SSH key login, `PasswordAuthentication no`; (6) daily `laptop-pull-backups.ps1` for an off-server copy; (7) merge PR #14 (0.27.1 kit fixes), then `sudo fuelpro-update` on the server.

## Handoff 2026-11-24 (0.27.0) — VPS kit ready, waiting for the owner's server
- Code: `deploy/vps/` + `docs/VPS.md` (Arabic). 83 tests green. Tried in a container with stubs (install, restore, update incl. rollback); not yet on a real server (KI-19).
- **Owner:** get an Ubuntu 22.04/24.04 or Debian 12 VPS (1–2 GB RAM) and, if possible, a domain (A record → server IP). Then follow `docs/VPS.md` §1. Decide: fresh server (§2أ) or move محطة التميز's data (§2ب: your own step; afterwards enter data on the server only).
- After the first install, tell the next session the address so it can run `scripts/smoke-online.js` against it.

## Handoff 2026-11-24 (0.26.0 on branch `claude/wonderful-pascal-jfuqxu`, PR open) — speed and quality
- State: 81 unit tests + 5 browser tests green, lint 0 errors, typecheck 0 errors, audit 0 vulnerabilities, sql.js suite green. Schema v16, sw `fuelpro-shell-v44`.
- **Owner after merge (laptop):** `git pull` → `npm run backup` → restart FuelPro (migration v16 adds indexes only, a few seconds on the real file; no data change). Then open the journal book, an account statement of the cash box and the analytics screen once on the phone and say if they feel faster.
- Owner to check by eye (cloud cannot): the long lists now show «عرض المزيد / عرض الكل»; printing the journal book or a statement still prints every row (code path unchanged, `classicStatement` / `tbl(true)`).
- Next speed steps (measured, `docs/PERFORMANCE.md` §9): trigger-maintained daily account totals for 7+ years of data (KI-17); heavy reports off the main thread; server-side idempotency key for vouchers/payments/expenses (KI-16 rest); smaller first part of the journal book on phones (2.7 s).
- Earlier open choices still stand (below): more report PDFs, Phase 2 stage B, customer phones, KI-06.

## Handoff 2026-11-23 (after 0.24.0, PR #10 merged) — continue on the owner's laptop
- State: `main` = 0.24.0, 77 tests green, CI green. Demo Artifact page **deleted** (owner's request); only the private station page remains: https://claude.ai/artifact/Dbe4L4cWnvRSbeswvYAENF (build: `node web/build.js --seed-db <snapshot> --out web/dist-station`).
- Laptop: `git pull`, then `npm run backup`, restart FuelPro (sw `fuelpro-shell-v39`).
- 0.25.0: boxes report «واتساب PDF» done. Owner's open choices: (a) more report PDFs (per-box days, stock) via `F.reportPdf` in `public/books-ui.js`; (b) Phase 2 stage B: port the 9 triggers + migration v3 to PostgreSQL, add `FUELPRO_DB=postgres` (`docs/PHASE2-POSTGRES.md`).
- Waiting on owner: customer phones, KI-06, backup-copy folder, WhatsApp Business API decision.

## Next candidates (owner chose the setup wizard first; 0.20.0 done)
1. Off-site automatic backups (KI-10) — needs the owner's choice of destination.
2. Customer phone numbers: 0 of 148 in the real data (add from #col reminders queue).
3. KI-06 negative boxes: owner to confirm the right opening balances.

## Task AF — owner refreshes the station page from his laptop (0.17)
`npm run backup` on the laptop → station page → chip → «تحديث البيانات من نسخة اللابتوب…». Then decide: keep entering data on the laptop only (recommended; the page is for viewing and WhatsApp), or plan a real two-way sync (needs a server both can reach).


## Task 0 (first) — carry the M7 history into the live DB (needs the owner's OK)
0.8.0 adds the code; the live `data\fuelpro.db` does not have it yet. With the owner's OK: stop FuelPro, `npm run backup`,
`node scripts/import-m7-history.js --dmp <M7-SAT.DMP> --db data/fuelpro.db --dry-run`, then without `--dry-run`, start FuelPro.
Tried on a VACUUM copy 2026-11-23: users 6 · edit copies 2,078 (2,057 linked) · approvals 1,263 (990 linked) · runs 54 · log 2,312 · results 8,847 · stock months 27 · rates 19; second run adds 0; books unchanged.
Done in 0.9.0: analytics dashboard, real .xlsx export, bank reconciliation, sale discounts. The owner must restart FuelPro (after `npm run backup`) to get migrations v13/v14 and the new screens.

## Task A — act on the owner's print feedback
**Progress 2026-11-23 (0.11.1):** customer statement print tightened in the cloud (rows no longer wrap). Sales register alignment fixed too (checked on the real-data snapshot copy). Daily report short tables now stay on one page (v30). Still open: owner's real printout on Windows (Dubai font).
**Objective:** the owner prints a customer statement, the daily report and the sales register and sends photos.
Fix whatever looks wrong; if he reports nothing, close this item.
- Files: `public/app.js` (`printNode`, `fitTable`), `public/books-ui.js` (`F.printDoc`, statements, sales register), `public/more-ui.js` (`VIEWS.day`), `public/app.css` (print block at the end, `@page land`).
- Steps: reproduce with the demo DB (`start-fuelpro-demo.bat`, or `seed-demo.js` in a temp DB) → fix CSS/markup → bump `CACHE` in `public/sw.js` → `npm test`.
- Acceptance: A4 portrait for narrow docs, landscape for wide tables, no clipped column, header/letterhead on each page, amounts aligned, Dubai font used.
- Risks: Dubai exists only on Windows; Playwright in the cloud renders a fallback font, so the owner's print preview is the real test.
- Delivery: build `fuelpro.zip` with `src public scripts test` + top-level files → `C:\Users\Moham\Downloads\fuelpro.zip`; **never ship `data\`**.

## Task B — housekeeping (small, safe)
1. ~~Set `package.json` version to 0.6.1 (KI-03)~~ — done 2026-11-23.
2. (KI-04 accepted — `reconcile-m7.js` stays out of the zip.)
3. ~~`git init` (KI-01)~~ — done 2026-11-23 with the owner's OK (branch `main`). No remote yet.
4. ~~Point `README.md` to `docs/`~~ — done 2026-11-23.

## Task C — next feature (owner to choose)
Done 2026-11-23: **cash-flow statement** (0.7.0, ADR-13). Ask the owner to open it on the real data (Financial statements → Cash flow) and say whether the investing/financing split looks right for his accounts.
Remaining candidates: bank reconciliation, sale discounts, native Excel export, cloud deployment. For any accounting feature follow `.claude/skills/fuelpro-accounting/SKILL.md` and add tests first.

## Resume checklist
`CLAUDE.md` → this file → `docs/KNOWN-ISSUES.md` → `npm test` (expect 70 pass) → check whether `Downloads\fuelpro.zip` is newer than the folder files.

## Phase 2 — PostgreSQL (owner chose two phases, 2026-11-23)
Introduce a data-access layer that runs the existing SQL on PostgreSQL (async), keep node:sqlite for tests/offline, port migrations, run all tests on both, then copy the live data after a full reconciliation. Optional: a fixed address via a named tunnel (needs a Cloudflare account and a domain).
