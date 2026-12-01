# Design — FuelPro for every device: Flutter apps on a versioned API (`/api/v1`)

Status: **DRAFT, waiting for the owner's approval** (2026-12-01). Labels: **[OWNER]** fixed by the owner · **[REC]** recommendation · **[VERIFIED]** read in the code.

## 1. Intent
The owner wants FuelPro to become a global product used on every device (Windows, Android, iPhone, Mac, web), built in a professional environment with the best and fastest tools, continuing from where the system is today rather than starting over. Flutter is the chosen client technology. One language is **not** required [OWNER].

## 2. Goals, non-goals, anti-goals
- Goals: Flutter apps for Windows, Android, iOS (and web) on one stable, versioned, documented API; the server keeps every accounting rule; each step ships as a small PR with tests green.
- Non-goals: offline work, a local database on the device, sync (PowerSync/Drift) — **the app works only while the internet is connected [OWNER, 2026-12-01]**; extending `v2/` (paused, ADR-45); a new queue or service.
- Anti-goals (a failure even if it works): any change to an accounting rule (CLAUDE.md §4); money as `double` anywhere in Dart; a duplicated sale or voucher after a network retry; weakening the web SPA's cookie/CSRF protection; touching `data/fuelpro.db`.

## 3. Constraints
v1 is live at the station and on the VPS (systemd + Caddy) and stays the system of record [OWNER]. SQLite now, PostgreSQL Phase 2 (ADR-25). Load < 50 req/s. `src/` must stay engine-neutral for the Artifact edition. The web SPA in `public/` keeps working during the whole transition.

## 4. Approaches considered
| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Evolve the v1 server (gradually TypeScript) + Flutter clients over a versioned API | No re-write of proven accounting; two languages (TS server, Dart apps) | **Chosen** (the owner left the how to Claude) |
| B | Everything in Dart (server + apps) | One language, but the accounting written a third time; weak server ecosystem | Rejected |
| C | Go/Rust server + Flutter | Fastest languages, but speed is not the bottleneck (p95 ≈ 150 ms, time is in SQL); full rewrite | Rejected |
| D | Resume v2 (Tauri/Capacitor) | Where the phone problems came from; not Flutter | Rejected |
Offline-first with PowerSync + Drift was researched and dropped after the owner chose online-only.

Framework [REC]: **keep the custom router** (`src/server.js`) and add per-route schemas that generate OpenAPI, instead of moving 162 routes to Fastify: same contract benefit, no big-bang migration, handlers stay synchronous (`node:sqlite`). If Fastify is wanted later, the schemas move as they are.

## 5. Design
### 5.1 Surface
- `/api/v1/*` = the apps' contract, frozen once published (additive changes only); breaking changes → `/api/v2` side by side. The existing `/api/*` stays the SPA's surface. Allowlisted routes are registered under both prefixes with one handler [REC].
- `route()` gets an optional 4th argument `{ public, perm, tag, summary, params, query, body, response, idem, download }` (JSON Schema in `src/api/schemas/*.ts`). `scripts/gen-openapi.ts` writes `docs/openapi.v1.json` (committed; CI regenerates and diffs; a breaking-change check against the base branch).
- New code in `src/api/*.ts` (Node 24 type stripping, `tsc --noEmit` in CI, erasable syntax only, no build step); existing `.js` converted only when touched. `src/api/` is never imported by files `web/build.js` bundles.

### 5.2 Wire rules
- Money = integer minor units, quantity = integer ml, prices `*_e4`, rates `*_e6`; every money response carries `currency`, `cur_dec`, `disp_dec`. Schemas mark `x-fuelpro-unit`; a CI lint fails on `number`/`double` for such fields; Dart wraps them in `Money(int minor, int dec)`. A test asserts realistic totals stay below 2^53.
- Errors keep today's `{error:{code,message,details}}` [VERIFIED `server.js:366`] plus `request_id`, `retryable` on `/api/v1`. `code` is the contract; the app holds the ar/en/fr text per code. Registry `src/api/error-codes.ts` + a test that every code literal in `src/` is registered. New codes: `APP_UPDATE_REQUIRED` 426, `IDEMPOTENCY_KEY_REQUIRED` 400, `IDEMPOTENCY_KEY_REUSED` 422, `IDEMPOTENCY_IN_PROGRESS` 409, `TOKEN_EXPIRED`/`TOKEN_REVOKED` 401, `RATE_LIMITED` 429, `BUSY` 503 (reuse existing codes where they exist).
- Pagination: keyset `?limit=50&cursor=…` → `{items, next_cursor}`, max 200, for growing lists; bounded lists plain arrays; reports keep their shapes.
- PDF: phase 1 the app renders statements/reports from JSON with Flutter `pdf` + `printing` (fixes phone printing, KI-27); server-side PDF only by a later owner decision.
- App version: headers `X-App-Version`, `X-App-Platform`; too old → 426 with `min_version`, `latest_version`. `GET /api/v1/version` (public) returns API/server/schema versions, minimum app versions (config file), server time.
- CORS only for `/api/v1`, exact allowlist `API_CORS_ORIGINS`, never `*`; Flutter web hosted on its own origin.
- Rate limits: in-memory token buckets (120 req/min per token, 20 mutating/min per route family); sign-in keeps the existing throttle.

### 5.3 Authorization
Principal = a user with a per-device bearer token; the SPA keeps cookies [OWNER]. Only identity resolution changes (`loadSession(cookie)` or `loadApiToken(bearer)` → the same user object); `need()`, `PERMS`, org/station scoping and foreign-id → 404 stay inside the services, unchanged.
- Access token: opaque 256-bit `fpa_…`, sha256 at rest, **30 min**. Refresh token `fpr_…`, sha256 at rest, **30 days sliding, 90-day cap**, rotated on every use; reuse of a used refresh token revokes the whole family [REC, owner may change].
- Login `POST /api/v1/auth/login {email,password,device}` reuses the password check, throttle and 2FA/recovery codes; `/auth/refresh`, `/auth/logout`, device list + revoke. Password change / «sign out everywhere» also revoke tokens. Devices appear in «سجل الدخول».
- CSRF check (`server.js:342-347`) is skipped on `/api/v1` **only** for requests with a valid bearer token.
- Tokens stored in the platform secure storage; Flutter web keeps them in memory (re-sign-in after reload — stated limitation).

### 5.4 Idempotency and concurrency
- `Idempotency-Key` (UUID) **required on every mutating `/api/v1` call** except login/refresh/logout [REC]. Table `idempotency_keys(user_id, key, method, path, request_hash, status, response_body, state, created_at, expires_at, PK(user_id,key))` written **inside the same `tx()`** as the business operation: done → replay with `Idempotent-Replay: true`; other body → 422; in progress → 409. Only committed results stored; 5xx never stored; body cap 256 KB; TTL 72 h, cleaned by the daily backup timer.
- Existing `client_id` uniques (sales, readings, postings — `db.js:61,469,476`) stay as the lifetime business guard; the app derives `client_id` from the command's key.
- SQLite: single writer as today; set `busy_timeout`, map busy to 503 `BUSY`. PostgreSQL (Phase 2): `SELECT … FOR UPDATE` in a fixed order (station → pump → tank → shift → customer), `pg_advisory_xact_lock(station_id)` for daily posting and year close. Commands carry expected state (`expected_open_ml`) so reordered requests fail with 409, never overwrite.

### 5.5 Data (additive migrations only)
v21 `api_tokens`, `api_refresh_tokens`; v22 `idempotency_keys`. Minimum app versions in a config file. Last activity per station computed at request time (never cached, ADR-23); `audit` has no station index today (`audit_time` is `(org_id, created_at)`) — add one if the query needs it. `scripts/dev-snapshot.js` and the Artifact edition strip the new token/idempotency tables; after `fuelpro-restore` all API tokens are revoked.

### 5.6 Observability
One JSON log line per request: `request_id, route pattern, status, duration_ms, user/org/station/device, app_version, platform, idempotency_key, replay, error_code` — never bodies, tokens, passwords or customer names. `X-Request-Id` accepted/echoed. `/metrics` (Prometheus text, localhost or token): RED per route + replays, auth failures, update-required, busy. `/healthz` (exists, `SELECT 1`) extended; `/readyz` checks the schema version. `GET /api/v1/stations/:sid/activity` for «is this station alive».

## 6. Build sequence (one PR each, tests + lint green, CHANGELOG + version)
1. Request id, JSON access log, `busy_timeout` → 503.
2. Error-code registry + completeness test.
3. Route metadata + OpenAPI generator + CI diff (3 routes to prove it).
4. `/api/v1` prefix, version endpoint, app-version gate.
5. Bearer tokens (v21), 2FA, rotation, device revoke, snapshot stripping.
6. Idempotency (v22).
7. Rate limits + CORS.
8. First app slice schemas (sign-in, stations, pumps/tanks, record sale, shift open/close, dashboard) + contract test (ajv) + money lint + generated Dart client in `clients/dart_api/`.
9. Pagination, activity, `/readyz`, `/metrics` (query rewrites proved with `compare-dump.js`).
10. Second slice: readings, daily posting, voids, parties, collections, statements as JSON.
11. Reports slice (the app renders PDFs).
12. PostgreSQL locking (Phase 2).
13. Hardening before the first store release: version header mandatory, `stress-api.js` over bearer tokens, docs + ADR.
The Flutter app itself (project layout, state management, screens, printing, store release) is a **separate design** that starts after step 8.

## 7. Calls left to the owner (defaults in place)
(a) token lifetimes 30 min / 30 days / 90 days; (b) PDFs made on the device (default) or on the server; (c) Flutter web needed? (default yes, re-sign-in after reload); (d) idempotency key required on every write (default yes).

## 8. Checked during design
Handlers are synchronous (no `async` route handlers in `src/server.js`) [VERIFIED]; `sessions.device` added by a migration (`db.js:453`) [VERIFIED]. Still to check in steps 1–3: `src/validate.js` with unknown fields (a strict schema must not reject what the SPA sends), specific codes for «period locked» / «shift closed».
