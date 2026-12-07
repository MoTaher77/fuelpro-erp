'use strict';
/* A request id on every answer, and ONE JSON line per request worth a line (0.61.3, KI-40).
   Before this the only line the server wrote was «Unhandled error:» — with no route, no user and no way to tie it to what a person saw —
   and a 409 from a database rule left no trace at all. Now:
   - every answer carries X-Request-Id (the caller's own, if it looks like one, else a fresh id); a 500 also carries it in its body, so
     «ref 3f9c…» on a phone screen leads to one line in the log;
   - one line per request that matters: every write (POST/PUT/PATCH/DELETE), every answer that is not a success, and every answer slower
     than SLOW_MS (the event loop is shared: a slow request is a request that held everybody else). A fast successful read is not logged
     (the screens poll); REQUEST_LOG=all logs those too, REQUEST_LOG=off nothing;
   - what a line holds: when, level, route PATTERN (never the path with ids, never the query), status, ms, user id, organisation id,
     station id, the error code (and, for a database rule, which rule), `replay` for an idempotent repeat (ADR-58), and the address only on
     401/403/429 (who is knocking). Never a body, a password, a token, a name or an amount. */
const crypto = require('node:crypto');

const SANE_ID = /^[A-Za-z0-9._-]{8,64}$/;
/** The caller's own X-Request-Id when it looks like one (a proxy or an app may set it), else a fresh 16-hex-digit id. */
function requestId(headers) {
  const h = headers && headers['x-request-id'];
  return typeof h === 'string' && SANE_ID.test(h) ? h : crypto.randomBytes(8).toString('hex');
}

const oneLine = (s, n) => String(s).replace(/[\r\n\t]+/g, ' ').slice(0, n);
const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

/** mode: 'default' | 'all' | 'off'. write(line) gets one JSON string per request; slowMs: the «held everybody else» threshold. */
function makeRequestLog(write, { mode = 'default', slowMs = 1000 } = {}) {
  if (!write || mode === 'off') return null;
  return function logRequest(rec, res) {
    const status = res.statusCode || 0, ms = Math.round((nowMs() - rec.t0) * 10) / 10;
    const aborted = res.writableFinished === false;   // the caller went away before the answer was complete
    const slow = ms >= slowMs;
    const write_ = rec.method !== 'GET' && rec.method !== 'HEAD';
    if (rec.static && status < 500 && mode !== 'all') return;   // app files: Caddy's access log has them
    if (!(mode === 'all' || write_ || status >= 400 || slow || aborted)) return;
    const level = status >= 500 ? 'error' : (status === 401 || status === 403 || status === 429 || slow || aborted) ? 'warn' : 'info';
    const line = {
      t: new Date().toISOString(), level, event: 'http.request', id: rec.id, method: rec.method, route: rec.route || null,
      status, ms, ...(rec.user ? { user: rec.user } : {}), ...(rec.org ? { org: rec.org } : {}), ...(rec.sid ? { sid: rec.sid } : {}),
      ...(rec.code ? { code: rec.code } : {}), ...(rec.reason ? { reason: oneLine(rec.reason, 160) } : {}),
      ...(rec.replay ? { replay: true } : {}), ...(slow ? { slow: true } : {}), ...(aborted ? { aborted: true } : {}),
      ...((status === 401 || status === 403 || status === 429) && rec.ip ? { ip: oneLine(rec.ip, 64) } : {}),
      ...(!rec.route && rec.path ? { path: oneLine(rec.path, 80) } : {})   // an unmatched route: what was asked for (JSON-escaped, so it cannot forge a line)
    };
    try { write(JSON.stringify(line)); } catch { /* a log that cannot be written must never break an answer */ }
  };
}

module.exports = { requestId, makeRequestLog, nowMs };
