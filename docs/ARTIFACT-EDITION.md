# FuelPro Artifact edition (claude.ai page) — ADR-20

A second way to run FuelPro: a private claude.ai Artifact that opens on phone and laptop. It is **separate from the
laptop system**. It runs on demo data only, never on the station's data.

Live pages (both private to the owner):
- Demo: (deleted 2026-11-23 at the owner's request) (`web/dist`, demo seed).
- Station copy «FuelPro المحطة»: https://claude.ai/artifact/Dbe4L4cWnvRSbeswvYAENF — the owner's OK (2026-11-23) to load the real-data snapshot. Built with `node scripts/dev-admin.js --db <tmp>` (throwaway admin, renamed to `admin@fuelpro.local` with a new password given to the owner in chat only; real users' passwords stay disabled) then `node web/build.js --seed-db <tmp> --out web/dist-station`. It is a copy of `dev-data/fuelpro-snapshot.db`: no sync with the laptop in either direction. "Create account" is blocked on this page (`window.__FP_NO_REGISTER`): on 2026-11-23 it was used by mistake and made an empty second organisation, so the owner saw no data; the saved copy was cleared and the page restarted from the snapshot. Never share it; republishing keeps saved data (the seed is used only while storage is empty).

## How it works (no imitation)
| Layer | Laptop / server | Artifact page |
|---|---|---|
| Business rules, SQL, permissions, validation, journals, audit | `src/*.js` | **the same `src/*.js`, unchanged**, bundled by `web/bundle.js` |
| SQLite engine | `node:sqlite` | sql.js 1.10.3: WebAssembly build (`sql-wasm.js` from cdn.jsdelivr.net + `sql-wasm.wasm` published beside the page, ~10x faster), falling back to the pure-JS build if the page may not compile WebAssembly; the status-chip menu names the engine. Adapter `web/shims/sqlite-sqljs.js` |
| Node built-ins | Node | `web/shims/node-shims.js`: Buffer subset, SHA-1/256, HMAC, scrypt (byte-identical to Node, checked), path, no-file fs, http handler capture |
| HTTP | `node:http` server | the app's `fetch('/api/...')` is answered in the page by the same request handler (`web/runtime.js`) |
| Front end | `public/*` | `public/*` copied as is; only the service-worker line is removed and the one `confirm()` in `bank-ui.js` becomes an in-page dialog |
| Storage | `data/fuelpro.db` file | the database file saved in the Artifact's `db` storage: content-addressed 128 KB gzip blocks (`fpblk/<hash>`) + one state document (`fpstate/main`: generation, block list, size) |

Opening (0.15.1): one read of `fpstate/main`; if this device's IndexedDB copy (`fuelpro-page`/`db`) has the same generation and block list it is used directly, otherwise the blocks are fetched 12 at a time (reusing any block the device already holds). `seed.js` is loaded only when storage is empty. Saves write changed blocks 8 at a time.

Save cycle: after each successful change (and after sign-in, because sessions are rows too) the page waits 1.2 s,
exports the database, writes only the blocks that changed, then switches `fpstate/main` to the new generation and
deletes blocks nobody uses. A half-finished save never corrupts the data: the old state document still points at
complete old blocks. If another device saved a newer generation, the page refuses to overwrite it and asks for a reload.

## Refreshing the station page from the laptop (0.17)
On the laptop: `npm run backup`, then open the station page in the laptop's browser → status chip → «تحديث البيانات من نسخة اللابتوب…» → pick the newest `data\\backups\\*.db`. The page checks the file (SQLite header, FuelPro tables, `PRAGMA quick_check`, at least one active user with a password), shows sales count, last sale date and customers, asks to confirm, drops sessions, saves it as the new generation and reloads. Sign in with the laptop account. One-way only: nothing goes back to the laptop, and entries made only in the page are replaced.

## What works and is stored
Sign-in (scrypt hashes, sessions, lockout, roles and station scoping), sales by pump meter, voids with reason,
customers and payments, suppliers and purchases, tanks and stock moves, shifts and cash boxes, vouchers and manual
journals, expenses, bank reconciliation, daily report, sales register, statements, trial balance, financial
statements, analytics, alerts, audit log, Excel/CSV export (through the viewer's download prompt), a download of the
whole database file.

## What does not work in the page (needs the laptop/server)
- **Printing**: claude.ai pages cannot open the print dialog. Print from the laptop.
- **Server backups** (`VACUUM INTO`, the backups screen's download): no file system. Use the status chip → download the database.
- **Password-reset e-mail and SMTP**: no network sockets; mails are only logged.
- **Server-side PDF and gzip request bodies (0.57.0, ADR-53)**: a page has no `@napi-rs/canvas` and no zlib. `src/pdfdoc.js` loads but reports itself unavailable (`render:false`, `RENDER_OFF`), and a gzip request body gets `415`; the browser makes the file as before (checked in `test/artifact-runtime.test.js`).
- **2FA secret encryption with `APP_SECRET`**: not set in the page (2FA itself works, secrets are stored unencrypted, as on a server without `APP_SECRET`).
- **Several people at the same time on one copy**: one writer at a time; a second device gets "reload" instead of a merge.
- **Size**: built for demo size (about 5 MB, 40 blocks). The station's full data with M7 history would be slow to save; that is the laptop/server's job.
- **Real station data**: only in the private station page above (owner's OK). The demo page's seed is made by `scripts/seed-demo.js`, which refuses non-demo databases.
- **Size**: the station copy is 16.6 MB (134 blocks, 3.5 MB gzip); the first save writes all blocks (~30 s), later saves only changed blocks.

## Rebuild and republish after changing the project
1. `npm test` green, and the page engine checks:
   `npm i --no-save --no-package-lock sql.js@1.10.3`
   `node --test test/artifact-runtime.test.js`
   `node --import ./web/sqljs-hook.mjs --test --test-skip-pattern="[Bb]ackup" test/*.test.js`
2. `DEMO_PASSWORD=<pw> node web/build.js --days 90` → `web/dist/` (git-ignored). The password is only stored as a scrypt hash.
3. From a Claude Code session: publish `web/dist/index.html` with the Artifact tool, `url` = the live page above,
   `files` = every other file in `web/dist/`. Saved data in the page is kept across republishes (it lives in `db`).
   A new seed only matters after "reset demo data" in the chip menu.
4. CI (`.github/workflows/test.yml`, job `artifact`) runs step 1 and 2 on every PR and keeps the built `web/dist`
   as a downloadable workflow artifact for 14 days.

## Files
`web/bundle.js` (src → one script), `web/build.js` (bundle + seed + app → `web/dist`), `web/runtime.js` (boot, API bridge,
save/load), `web/index.html` (page shell), `web/shims/*`, `web/sqljs-hook.mjs` (run Node tests on sql.js),
`test/artifact-runtime.test.js`.
