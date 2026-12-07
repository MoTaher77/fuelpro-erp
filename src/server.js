'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('./db');
const { createMailer } = require('./mailer');
const S = require('./services');
const O = require('./ops');
const B = require('./books');
const R = require('./reports');
const C = require('./close');
const RR = require('./review-reports');
const M7 = require('./m7archive');
const AN = require('./analytics');
const AL = require('./alerts');
const MS = require('./messages');
const WA = require('./wa');
const WH = require('./wahook');
const WEB = require('./waweb');
const TG = require('./telegram');
const BR = require('./bankrec');
const PR = require('./payroll');
const RD = require('./readings');
const auth = require('./auth');
const { HttpError, notFound } = require('./errors');
const { requestId, makeRequestLog, nowMs } = require('./reqlog');

const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const COOKIE = 'sid';
const zlib = require('node:zlib');
const HAS_ZLIB = typeof zlib.gzip === 'function' && typeof zlib.brotliCompress === 'function';   // the Artifact page has no zlib
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest']);

/** The host of an Origin header, or null when it is not a URL at all (`Origin: null` is sent by sandboxed pages and some redirects: it is cross-origin, not an error). */
function hostOf(origin) { try { return new URL(origin).host; } catch { return null; } }
/** A route parameter, percent-decoded; a malformed «%» is the caller's mistake (400), not the server's (it used to be a 500). */
function decodeParam(v) { try { return decodeURIComponent(v); } catch { throw new HttpError(400, 'BAD_REQUEST', 'Malformed URL'); } }

function createApp({ registration = String(process.env.REGISTRATION || 'open').toLowerCase(), dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'fuelpro.db'), secureCookie = process.env.COOKIE_SECURE === '1', trustProxy = process.env.TRUST_PROXY === '1', mailer = createMailer(), appUrl = process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`, waSender, waFetch, tgPoller, log = null } = {}) {
  const db = openDb(dbPath);
  /* one JSON line per request that matters (src/reqlog.js); `log` is a function(line) or { write, mode, slowMs }; none = silent (tests, scripts) */
  const reqLog = log ? makeRequestLog(typeof log === 'function' ? log : log.write, typeof log === 'function' ? {} : log) : null;
  const BK = require('./backup');
  const backupTimer = BK.schedule(db, dbPath);
  /* the WhatsApp sender runs beside a real database (not the in-memory test ones unless a test asks) */
  const stopWa = (waSender ?? dbPath !== ':memory:') ? WA.start(db, { fetchImpl: waFetch }) : null;
  WEB.init(db, dbPath);  /* WhatsApp by QR (0.59.0): sessions in data/waweb/<org>/; reconnected at start beside a real database */
  if (dbPath !== ':memory:' && waSender !== false) WEB.resume(db);
  TG.init(db, dbPath);   /* Telegram (0.56): settings in data/telegram.json; the bot listens by long polling beside a real database */
  const stopTg = (tgPoller ?? dbPath !== ':memory:') ? TG.start(db, { fetchImpl: waFetch }) : null;
  appUrl = String(appUrl).replace(/\/+$/, '');   // reset links use this fixed address, never the request's Host header
  const routes = [];
  const route = (method, pattern, handler, opts = {}) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, handler, pattern, public: !!opts.public, maxBody: opts.maxBody, raw: !!opts.raw });
  };
  const id = (v) => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1) throw new HttpError(400, 'VALIDATION', 'Invalid id'); return n; };

  /* ----- auth ----- */
  /* REGISTRATION: 'open' (default: anyone may create an organisation — the laptop's first run), 'first' (only while the
     database has no organisation yet: a fresh public server), 'closed'. Users of an existing organisation are added by its owner. */
  route('POST', '/api/auth/register', (c) => {
    if (registration === 'closed' || (registration === 'first' && db.prepare('SELECT 1 FROM orgs LIMIT 1').get())) throw new HttpError(403, 'REGISTRATION_CLOSED', 'New organisations cannot be registered on this server');
    const r = S.registerOrg(db, c.body, c.ip);
    const l = S.login(db, { email: c.body.email, password: c.body.password }, c.ip, c.ua);
    c.setSession(l.token); return { status: 201, body: { ...r, user: l.user } };
  }, { public: true });
  route('POST', '/api/auth/login', (c) => { const l = S.login(db, c.body, c.ip, c.ua); c.setSession(l.token); return { body: { user: l.user } }; }, { public: true });
  route('POST', '/api/auth/logout', (c) => { S.logout(db, c.token, c.ip, c.ua); c.clearSession(); return { body: { ok: true } }; }, { public: true });
  route('POST', '/api/auth/change-password', (c) => ({ body: S.changePassword(db, c.user, c.body) }));
  route('POST', '/api/auth/forgot', (c) => ({ body: S.forgotPassword(db, c.body, c.ip, { mailer, appUrl }) }), { public: true });
  route('POST', '/api/auth/reset', (c) => ({ body: S.resetPassword(db, c.body, c.ip) }), { public: true });
  route('POST', '/api/auth/2fa/setup', (c) => ({ body: S.twoFactorSetup(db, c.user, c.body) }));
  route('POST', '/api/auth/2fa/enable', (c) => ({ body: S.twoFactorEnable(db, c.user, c.body) }));
  route('POST', '/api/auth/2fa/disable', (c) => ({ body: S.twoFactorDisable(db, c.user, c.body) }));
  route('POST', '/api/auth/2fa/recovery-codes', (c) => ({ body: S.twoFactorNewCodes(db, c.user, c.body) }));
  route('GET', '/api/me', (c) => ({ body: { user: { ...c.user, sid: undefined, recovery_left: c.user.totp ? S.recoveryLeft(db, c.user) : 0 }, perms: auth.effectivePerms(c.user), stations: S.listStations(db, c.user), wa: WA.ready(WA.config(db, c.user.org_id)) } }));

  /* ----- users & stations ----- */
  route('GET', '/api/users', (c) => ({ body: S.listUsers(db, c.user) }));
  route('POST', '/api/users', (c) => ({ status: 201, body: S.createUser(db, c.user, c.body) }));
  route('PATCH', '/api/users/:id', (c) => ({ body: S.updateUser(db, c.user, id(c.p.id), c.body) }));
  route('GET', '/api/users/perms', (c) => ({ body: S.permCatalog(db, c.user) }));
  route('GET', '/api/users/logins', (c) => ({ body: S.loginHistory(db, c.user, c.q) }));
  route('POST', '/api/users/:id/signout', (c) => ({ body: S.signOutUser(db, c.user, id(c.p.id)) }));
  route('POST', '/api/stations', (c) => ({ status: 201, body: S.createStation(db, c.user, c.body) }));
  route('PATCH', '/api/stations/:sid', (c) => ({ body: S.updateStation(db, c.user, id(c.p.sid), c.body) }));
  route('GET', '/api/stations/:sid', (c) => ({ body: S.station(db, c.user, id(c.p.sid)) }));

  /* ----- configuration ----- */
  const st = (c) => id(c.p.sid);
  /* a document that carries a `client_id` and was already created answers 200 with the first answer (`duplicate: true`), like sales */
  const made = (r) => ({ status: r.duplicate ? 200 : 201, body: r });
  route('GET', '/api/stations/:sid/fuels', (c) => ({ body: S.listFuels(db, c.user, st(c)) }));
  route('POST', '/api/stations/:sid/fuels', (c) => ({ status: 201, body: S.createFuel(db, c.user, st(c), c.body) }));
  route('PATCH', '/api/stations/:sid/fuels/:fid', (c) => ({ body: S.updateFuelPrice(db, c.user, st(c), id(c.p.fid), c.body) }));
  route('GET', '/api/stations/:sid/tanks', (c) => ({ body: S.listTanks(db, c.user, st(c)) }));
  route('POST', '/api/stations/:sid/tanks', (c) => ({ status: 201, body: S.createTank(db, c.user, st(c), c.body) }));
  route('GET', '/api/stations/:sid/pumps', (c) => ({ body: S.listPumps(db, c.user, st(c)) }));
  route('POST', '/api/stations/:sid/pumps', (c) => ({ status: 201, body: S.createPump(db, c.user, st(c), c.body) }));
  route('POST', '/api/stations/:sid/pumps/:pid/meter', (c) => ({ body: S.correctMeter(db, c.user, st(c), id(c.p.pid), c.body) }));
  route('PATCH', '/api/stations/:sid/pumps/:pid', (c) => ({ body: S.updatePump(db, c.user, st(c), id(c.p.pid), c.body) }));
  /* meter readings and the daily posting (0.44.0, src/readings.js) */
  route('GET', '/api/stations/:sid/readings/pumps', (c) => ({ body: RD.readingPumps(db, c.user, st(c)) }));
  route('GET', '/api/stations/:sid/readings', (c) => ({ body: RD.listReadings(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/readings', (c) => ({ status: 201, body: RD.createReadings(db, c.user, st(c), c.body) }));
  route('GET', '/api/stations/:sid/readings/:rid', (c) => ({ body: RD.getReadings(db, c.user, st(c), id(c.p.rid)) }));
  route('POST', '/api/stations/:sid/readings/:rid/cancel', (c) => ({ body: RD.cancelReadings(db, c.user, st(c), id(c.p.rid), (c.body || {}).reason) }));
  route('GET', '/api/stations/:sid/postings/pending', (c) => ({ body: RD.pendingPosting(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/postings', (c) => ({ body: RD.listPostings(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/postings', (c) => ({ status: 201, body: RD.createPosting(db, c.user, st(c), c.body) }));
  route('GET', '/api/stations/:sid/postings/:did', (c) => ({ body: RD.getPosting(db, c.user, st(c), id(c.p.did)) }));
  route('POST', '/api/stations/:sid/postings/:did/void', (c) => ({ body: RD.voidPosting(db, c.user, st(c), id(c.p.did), (c.body || {}).reason) }));
  route('GET', '/api/stations/:sid/customers', (c) => ({ body: S.listCustomers(db, c.user, st(c)) }));
  route('GET', '/api/stations/:sid/customers/:cid/statement', (c) => ({ body: S.statement(db, c.user, st(c), id(c.p.cid), c.q) }));
  route('POST', '/api/stations/:sid/customers', (c) => ({ status: 201, body: S.createCustomer(db, c.user, st(c), c.body) }));

  /* ----- operations ----- */
  route('GET', '/api/stations/:sid/sales', (c) => ({ body: S.listSales(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/sales/export', (c) => ({ body: S.exportSales(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/sales', (c) => { const r = S.createSale(db, c.user, st(c), c.body); if (!r.duplicate) WA.afterDoc(db, c.user, st(c), 'sale', r.id); return { status: r.duplicate ? 200 : 201, body: r }; });
  route('POST', '/api/stations/:sid/sales/:id/void', (c) => ({ body: S.voidSale(db, c.user, st(c), id(c.p.id), c.body && c.body.reason) }));
  route('GET', '/api/stations/:sid/deliveries', (c) => ({ body: S.listDeliveries(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/deliveries', (c) => made(S.createDelivery(db, c.user, st(c), c.body)));
  route('POST', '/api/stations/:sid/deliveries/:id/void', (c) => ({ body: S.voidDelivery(db, c.user, st(c), id(c.p.id), c.body && c.body.reason) }));
  route('POST', '/api/stations/:sid/adjustments', (c) => made(S.createAdjustment(db, c.user, st(c), c.body)));
  route('GET', '/api/stations/:sid/expenses', (c) => ({ body: S.listExpenses(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/expenses', (c) => made(S.createExpense(db, c.user, st(c), c.body)));
  route('POST', '/api/stations/:sid/expenses/:id/void', (c) => ({ body: S.voidExpense(db, c.user, st(c), id(c.p.id), c.body && c.body.reason) }));
  route('POST', '/api/stations/:sid/payments', (c) => { const r = S.createPayment(db, c.user, st(c), c.body); if (!r.duplicate) WA.afterDoc(db, c.user, st(c), 'payment', r.id); return made(r); });
  route('POST', '/api/stations/:sid/payments/:id/void', (c) => ({ body: S.voidPayment(db, c.user, st(c), id(c.p.id), c.body && c.body.reason) }));

  route('PATCH', '/api/stations/:sid/tanks/:tid', (c) => ({ body: O.updateTank(db, c.user, st(c), id(c.p.tid), c.body) }));
  route('PATCH', '/api/stations/:sid/customers/:cid', (c) => ({ body: O.updateCustomer(db, c.user, st(c), id(c.p.cid), c.body) }));

  /* ----- inventory ----- */
  route('GET', '/api/stations/:sid/stock/moves', (c) => ({ body: O.stockMoves(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/stock/reconciliation', (c) => ({ body: O.stockReconciliation(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/transfers', (c) => ({ body: O.listTransfers(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/transfers', (c) => made(O.createTransfer(db, c.user, st(c), c.body)));
  route('POST', '/api/stations/:sid/transfers/:id/void', (c) => ({ body: O.voidTransfer(db, c.user, st(c), id(c.p.id), c.body) }));

  /* ----- shifts & cash ----- */
  route('GET', '/api/stations/:sid/shifts', (c) => ({ body: O.listShifts(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/shifts/current', (c) => ({ body: { shift: O.shiftDetail(db, c.user, st(c), 'current') } }));
  route('GET', '/api/stations/:sid/shifts/:id', (c) => ({ body: O.shiftDetail(db, c.user, st(c), id(c.p.id)) }));
  route('POST', '/api/stations/:sid/shifts', (c) => ({ status: 201, body: O.openShiftCmd(db, c.user, st(c), c.body || {}) }));
  route('POST', '/api/stations/:sid/shifts/:id/close', (c) => ({ body: O.closeShift(db, c.user, st(c), id(c.p.id), c.body) }));
  route('POST', '/api/stations/:sid/shifts/:id/approve', (c) => ({ body: O.approveShift(db, c.user, st(c), id(c.p.id)) }));
  route('POST', '/api/stations/:sid/shifts/:id/unapprove', (c) => ({ body: O.unapproveShift(db, c.user, st(c), id(c.p.id), c.body) }));
  route('POST', '/api/stations/:sid/shifts/:id/reopen', (c) => ({ body: O.reopenShift(db, c.user, st(c), id(c.p.id), c.body) }));
  route('POST', '/api/stations/:sid/cash-moves', (c) => made(O.cashMove(db, c.user, st(c), c.body)));
  route('POST', '/api/stations/:sid/cash-moves/:id/void', (c) => ({ body: O.voidCashMove(db, c.user, st(c), id(c.p.id), c.body && c.body.reason) }));

  /* ----- suppliers ----- */
  route('GET', '/api/stations/:sid/suppliers', (c) => ({ body: O.listSuppliers(db, c.user, st(c)) }));
  route('POST', '/api/stations/:sid/suppliers', (c) => ({ status: 201, body: O.createSupplier(db, c.user, st(c), c.body) }));
  route('PATCH', '/api/stations/:sid/suppliers/:id', (c) => ({ body: O.updateSupplier(db, c.user, st(c), id(c.p.id), c.body) }));
  route('GET', '/api/stations/:sid/suppliers/:id/statement', (c) => ({ body: O.supplierStatement(db, c.user, st(c), id(c.p.id), c.q) }));
  route('POST', '/api/stations/:sid/supplier-payments', (c) => { const r = O.supplierPayment(db, c.user, st(c), c.body); if (!r.duplicate) WA.afterDoc(db, c.user, st(c), 'supplier_payment', r.id); return made(r); });
  route('POST', '/api/stations/:sid/supplier-payments/:id/void', (c) => ({ body: O.voidSupplierPayment(db, c.user, st(c), id(c.p.id), c.body && c.body.reason) }));
  route('GET', '/api/stations/:sid/ageing', (c) => ({ body: O.ageing(db, c.user, st(c), c.q) }));

  /* ----- accounting ----- */
  route('GET', '/api/accounts', (c) => ({ body: O.listAccounts(db, c.user) }));
  route('POST', '/api/accounts', (c) => ({ status: 201, body: B.createAccount(db, c.user, c.body) }));
  route('PATCH', '/api/accounts/:id', (c) => ({ body: B.updateAccount(db, c.user, id(c.p.id), c.body) }));
  route('GET', '/api/accounts/tree', (c) => ({ body: B.accountTree(db, c.user, c.q) }));
  route('GET', '/api/backups', (c) => { BK.can(c.user); return { body: { dir: BK.dirFor(dbPath), rows: BK.list(dbPath), mirror: { ...BK.syncMirror(dbPath) }, offsite: BK.offsite(dbPath) } }; });
  route('POST', '/api/backups', (c) => { BK.can(c.user); return { status: 201, body: BK.make(db, dbPath, 'manual') }; });
  route('GET', '/api/backups/:name', (c) => { BK.can(c.user); return { file: BK.file(dbPath, c.p.name) }; });
  route('GET', '/api/stations/:sid/stock/monthly', (c) => ({ body: B.stockMonthly(db, c.user, st(c), c.q) }));
  route('GET', '/api/currencies', (c) => ({ body: B.listCurrencies(db, c.user) }));
  route('POST', '/api/currencies', (c) => ({ body: B.saveCurrency(db, c.user, c.body) }));
  route('POST', '/api/currencies/rates', (c) => ({ body: B.setRate(db, c.user, c.body) }));
  route('GET', '/api/accounting/revaluation', (c) => ({ body: B.revaluation(db, c.user, c.q) }));
  route('POST', '/api/accounting/revaluation', (c) => ({ status: 201, body: B.revaluation(db, c.user, c.body || {}, true) }));
  route('GET', '/api/stations/:sid/assets', (c) => ({ body: B.listAssets(db, c.user, st(c)) }));
  route('POST', '/api/stations/:sid/assets', (c) => ({ status: 201, body: B.saveAsset(db, c.user, st(c), c.body) }));
  route('PATCH', '/api/stations/:sid/assets/:id', (c) => ({ body: B.saveAsset(db, c.user, st(c), c.body, id(c.p.id)) }));
  route('POST', '/api/stations/:sid/assets/depreciate', (c) => ({ status: 201, body: B.runDepreciation(db, c.user, st(c), c.body) }));
  route('GET', '/api/stations/:sid/sales-register', (c) => ({ body: B.salesRegister(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/sales-register/:bill', (c) => ({ body: B.salesBill(db, c.user, st(c), decodeURIComponent(c.p.bill)) }));
  route('GET', '/api/stations/:sid/purchases', (c) => ({ body: B.purchases(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/purchases/:id', (c) => ({ body: B.purchaseDetail(db, c.user, st(c), id(c.p.id)) }));
  route('GET', '/api/accounting/profit-by-month', (c) => ({ body: B.profitByMonth(db, c.user, c.q) }));
  route('GET', '/api/stations/:sid/price-history', (c) => ({ body: B.priceHistory(db, c.user, st(c)) }));
  route('GET', '/api/brand', (c) => ({ body: B.getBrand(db, c.user) }));
  route('PATCH', '/api/brand', (c) => ({ body: B.setBrand(db, c.user, c.body) }));
  route('GET', '/api/boxes', (c) => ({ body: B.listBoxes(db, c.user) }));
  route('GET', '/api/stations/:sid/vouchers', (c) => ({ body: B.listVouchers(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/vouchers/:id', (c) => ({ body: B.getVoucher(db, c.user, st(c), id(c.p.id)) }));
  route('POST', '/api/stations/:sid/vouchers', (c) => { const r = B.createVoucher(db, c.user, st(c), c.body); if (!r.duplicate) WA.afterDoc(db, c.user, st(c), 'voucher', r.id); return made(r); });
  route('POST', '/api/stations/:sid/vouchers/:id/void', (c) => ({ body: B.voidVoucher(db, c.user, st(c), id(c.p.id), c.body && c.body.reason) }));
  route('GET', '/api/stations/:sid/reports/boxes', (c) => ({ body: R.boxReport(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/reports/collections', (c) => ({ body: R.collections(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/reports/daily', (c) => ({ body: R.dailyReport(db, c.user, st(c), c.q) }));
  /* bank reconciliation */
  route('GET', '/api/stations/:sid/bank-recs', (c) => ({ body: BR.overview(db, c.user, st(c)) }));
  route('POST', '/api/stations/:sid/bank-recs', (c) => ({ status: 201, body: BR.create(db, c.user, st(c), c.body) }));
  route('GET', '/api/stations/:sid/bank-recs/:id', (c) => ({ body: BR.detail(db, c.user, st(c), id(c.p.id)) }));
  route('PATCH', '/api/stations/:sid/bank-recs/:id', (c) => ({ body: BR.update(db, c.user, st(c), id(c.p.id), c.body) }));
  route('POST', '/api/stations/:sid/bank-recs/:id/finalize', (c) => ({ body: BR.finalize(db, c.user, st(c), id(c.p.id)) }));
  route('POST', '/api/stations/:sid/bank-recs/:id/reopen', (c) => ({ body: BR.reopen(db, c.user, st(c), id(c.p.id)) }));
  route('DELETE', '/api/stations/:sid/bank-recs/:id', (c) => ({ body: BR.remove(db, c.user, st(c), id(c.p.id)) }));
  /* employees & payroll (0.28.0) */
  route('GET', '/api/stations/:sid/employees', (c) => ({ body: PR.listEmployees(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/employees', (c) => ({ status: 201, body: PR.createEmployee(db, c.user, st(c), c.body) }));
  route('PATCH', '/api/stations/:sid/employees/:id', (c) => ({ body: PR.updateEmployee(db, c.user, st(c), id(c.p.id), c.body) }));
  route('GET', '/api/stations/:sid/employees/:id/statement', (c) => ({ body: PR.statement(db, c.user, st(c), id(c.p.id), c.q) }));
  route('GET', '/api/stations/:sid/employee-moves', (c) => ({ body: PR.listMoves(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/employee-moves', (c) => made(PR.createMove(db, c.user, st(c), c.body)));
  route('POST', '/api/stations/:sid/employee-moves/:id/void', (c) => ({ body: PR.voidMove(db, c.user, st(c), id(c.p.id), c.body && c.body.reason) }));
  route('GET', '/api/stations/:sid/payroll/carry-groups', (c) => ({ body: PR.carryGroups(db, c.user, st(c)) }));
  route('GET', '/api/stations/:sid/payroll/carry', (c) => ({ body: PR.carryPreview(db, c.user, st(c), c.q) }));
  /* carrying old accounts over changes the books: a backup first (not for an in-memory test database) */
  route('POST', '/api/stations/:sid/payroll/carry', (c) => { BK.can(c.user); const pre = dbPath === ':memory:' ? null : BK.make(db, dbPath, 'pre-update'); return { status: 201, body: { ...PR.carryOver(db, c.user, st(c), c.body), backup: pre && pre.name } }; });
  route('POST', '/api/stations/:sid/payroll/carry/undo', (c) => ({ body: PR.carryUndo(db, c.user, st(c), c.body) }));
  route('GET', '/api/stations/:sid/payroll/draft', (c) => ({ body: PR.payrollDraft(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/payroll', (c) => ({ body: PR.listPayrolls(db, c.user, st(c)) }));
  route('POST', '/api/stations/:sid/payroll', (c) => made(PR.createPayroll(db, c.user, st(c), c.body)));
  route('GET', '/api/stations/:sid/payroll/:id', (c) => ({ body: PR.getPayroll(db, c.user, st(c), id(c.p.id)) }));
  route('POST', '/api/stations/:sid/payroll/:id/void', (c) => ({ body: PR.voidPayroll(db, c.user, st(c), id(c.p.id), c.body && c.body.reason) }));
  route('GET', '/api/stations/:sid/analytics', (c) => ({ body: AN.dashboard(db, c.user, st(c), c.q) }));
  /* WhatsApp / SMS messages (0.54.0) */
  route('GET', '/api/msg/templates', (c) => ({ body: MS.listTemplates(db, c.user, c.q) }));
  route('PUT', '/api/msg/templates/:key', (c) => ({ body: MS.setTemplate(db, c.user, c.p.key, c.body || {}) }));
  route('GET', '/api/stations/:sid/msg/compose', (c) => ({ body: MS.compose(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/msg/log', (c) => ({ status: 201, body: MS.logSent(db, c.user, st(c), c.body || {}) }));
  route('GET', '/api/stations/:sid/msg/log', (c) => ({ body: MS.listLog(db, c.user, st(c), c.q) }));
  /* automatic WhatsApp through Meta's Cloud API (0.55.0) */
  route('GET', '/api/wa/settings', (c) => ({ body: WA.getSettings(db, c.user) }));
  route('PUT', '/api/wa/settings', (c) => ({ body: WA.setSettings(db, c.user, c.body || {}) }));
  route('POST', '/api/wa/test', async (c) => ({ body: await WA.test(db, c.user, c.body || {}, waFetch) }));
  route('POST', '/api/stations/:sid/wa/send', (c) => ({ status: 201, body: WA.sendNow(db, c.user, st(c), c.body || {}) }));
  route('GET', '/api/stations/:sid/wa/outbox', (c) => ({ body: WA.listOutbox(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/wa/outbox/:id/retry', (c) => ({ body: WA.retry(db, c.user, st(c), id(c.p.id)) }));
  route('PUT', '/api/stations/:sid/wa/optout', (c) => ({ body: WA.optOut(db, c.user, st(c), c.body || {}) }));
  /* 0.58.0 (ADR-54): Meta's webhook (public: Meta signs every call with the app secret) and PDF files from the station number */
  route('GET', '/api/wa/webhook', (c) => ({ text: WH.verify(db, c.q) }), { public: true });
  route('POST', '/api/wa/webhook', (c) => ({ body: WH.receive(db, c.raw, c.headers, c.q) }), { public: true, raw: true });
  /* 0.59.0 (ADR-55): the phone linked by QR (unofficial route) and the 360dialog webhook */
  route('GET', '/api/wa/web', (c) => ({ body: WA.webStatus(db, c.user) }));
  route('POST', '/api/wa/web/start', async (c) => ({ body: await WA.webStart(db, c.user) }));
  route('POST', '/api/wa/web/logout', async (c) => ({ body: await WA.webLogout(db, c.user) }));
  route('POST', '/api/wa/web/test', async (c) => ({ body: await WA.webTest(db, c.user, c.body || {}) }));
  route('POST', '/api/wa/hook/register', async (c) => ({ body: await WA.registerHook(db, c.user, c.body || {}, waFetch) }));
  route('GET', '/api/stations/:sid/wa/status', (c) => ({ body: WA.pdfStatus(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/wa/document', async (c) => ({ status: 201, body: await WA.sendPdf(db, c.user, st(c), c.body || {}, waFetch) }), { maxBody: 30_000_000 });
  route('POST', '/api/stations/:sid/wa/render', async (c) => ({ status: 201, body: await WA.sendRender(db, c.user, st(c), c.body || {}, waFetch) }), { maxBody: 16_000_000 });
  TG.routes(route, { db, id, fetchImpl: waFetch });   /* Telegram, the second channel (0.56.0) */
  route('GET', '/api/stations/:sid/alerts', (c) => ({ body: AL.alerts(db, c.user, st(c), { offsite: BK.offsite(dbPath) }) }));
  /* history carried over from the old M7 system */
  route('GET', '/api/stations/:sid/reports/old-results', (c) => ({ body: M7.oldResults(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/stock/old-values', (c) => ({ body: M7.oldStockValues(db, c.user, st(c), c.q) }));
  route('GET', '/api/journals/:id/history', (c) => ({ body: M7.journalHistory(db, c.user, id(c.p.id)) }));
  route('GET', '/api/accounting/year-close', (c) => ({ body: R.yearClose(db, c.user, c.q, false) }));
  route('POST', '/api/accounting/year-close', (c) => ({ status: 201, body: R.yearClose(db, c.user, c.body, true) }));
  route('POST', '/api/accounting/year-reopen', (c) => ({ body: R.yearReopen(db, c.user, c.body) }));
  route('GET', '/api/stations/:sid/reports/meters', (c) => ({ body: B.meterSheet(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/journals', (c) => ({ body: O.listJournals(db, c.user, st(c), c.q) }));
  route('POST', '/api/stations/:sid/journals', (c) => ({ status: 201, body: O.createJournal(db, c.user, st(c), c.body) }));
  route('GET', '/api/journals/:id', (c) => ({ body: O.getJournal(db, c.user, id(c.p.id)) }));
  route('POST', '/api/journals/:id/post', (c) => ({ body: O.postJournal(db, c.user, id(c.p.id)) }));
  route('POST', '/api/journals/:id/reverse', (c) => ({ body: O.reverseJournal(db, c.user, id(c.p.id), c.body) }));
  route('DELETE', '/api/journals/:id', (c) => ({ body: O.deleteDraft(db, c.user, id(c.p.id)) }));
  route('GET', '/api/accounting/trial-balance', (c) => ({ body: O.trialBalance(db, c.user, c.q) }));
  route('GET', '/api/accounting/income-statement', (c) => ({ body: O.incomeStatement(db, c.user, c.q) }));
  route('GET', '/api/accounting/balance-sheet', (c) => ({ body: O.balanceSheet(db, c.user, c.q) }));
  route('GET', '/api/accounting/cash-flow', (c) => ({ body: O.cashFlow(db, c.user, c.q) }));
  route('GET', '/api/accounting/ledger', (c) => ({ body: O.accountLedger(db, c.user, c.q) }));
  route('GET', '/api/accounting/lock', (c) => ({ body: { locked_through: require('./ledger').lockedThrough(db, c.user.org_id) } }));
  route('POST', '/api/accounting/lock', (c) => ({ body: O.lockPeriod(db, c.user, c.body) }));
  /* review reports (src/review-reports.js: G-11, G-12, G-17) */
  route('GET', '/api/stations/:sid/reports/voided', (c) => ({ body: RR.voidedDocuments(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/reports/customer-fuel', (c) => ({ body: RR.customerFuel(db, c.user, st(c), c.q) }));
  route('GET', '/api/accounting/dormant', (c) => ({ body: RR.dormantAccounts(db, c.user, c.q) }));
  /* month-end close cycle (src/close.js) */
  route('GET', '/api/accounting/close', (c) => ({ body: C.state(db, c.user, c.q) }));
  route('POST', '/api/accounting/close', (c) => ({ status: 201, body: C.closeMonth(db, c.user, c.body) }));
  route('POST', '/api/accounting/close/start', (c) => ({ status: 201, body: C.startCycle(db, c.user, c.body) }));
  route('POST', '/api/accounting/reopen', (c) => ({ body: C.reopenMonth(db, c.user, c.body) }));
  route('GET', '/api/accounting/closes', (c) => ({ body: C.history(db, c.user) }));
  route('GET', '/api/accounting/close/report', (c) => ({ body: C.closedReport(db, c.user, c.q) }));
  route('GET', '/api/accounting/integrity', (c) => ({ body: O.integrity(db, c.user) }));

  /* ----- reports ----- */
  route('GET', '/api/stations/:sid/dashboard', (c) => ({ body: S.dashboard(db, c.user, st(c)) }));
  route('GET', '/api/stations/:sid/summary', (c) => ({ body: S.summary(db, c.user, st(c), c.q) }));
  route('GET', '/api/stations/:sid/audit', (c) => ({ body: S.auditLog(db, c.user, st(c), c.q) }));
  route('GET', '/api/health', () => ({ body: { ok: true, register: registration === 'open' || (registration === 'first' && !db.prepare('SELECT 1 FROM orgs LIMIT 1').get()) } }), { public: true });
  route('GET', '/healthz', () => { db.prepare('SELECT 1').get(); return { body: { ok: true } }; }, { public: true });

  /* ----- plumbing ----- */
  const parseCookies = (h) => Object.fromEntries((h || '').split(';').map(s => s.trim().split('=')).filter(a => a[0]).map(([k, ...v]) => [k, v.join('=')]));
  function readBody(req, limit = 1_000_000, keepRaw = false) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', (d) => { size += d.length; if (size > limit) { reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large')); req.destroy(); } else chunks.push(d); });
      req.on('end', () => {
        if (!chunks.length) return resolve(undefined);
        const json = (raw) => { try { resolve(JSON.parse(raw.toString('utf8'))); } catch { reject(new HttpError(400, 'BAD_JSON', 'Body is not valid JSON')); } };
        const raw = Buffer.concat(chunks);
        if (keepRaw) return resolve(raw);   // the WhatsApp webhook: its signature is over these exact bytes (0.58.0)
        /* a phone on a weak connection compresses what it uploads (0.57.0): Content-Encoding: gzip. The limit applies to the unpacked size too. */
        if (/^gzip$/i.test(String(req.headers['content-encoding'] || '').trim())) {
          if (!HAS_ZLIB) return reject(new HttpError(415, 'UNSUPPORTED_ENCODING', 'gzip request bodies are not supported here'));
          return zlib.gunzip(raw, { maxOutputLength: limit }, (err, out) => {
            if (!err) return json(out);
            reject(err.code === 'ERR_BUFFER_TOO_LARGE' ? new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large') : new HttpError(400, 'BAD_ENCODING', 'Body is not valid gzip'));
          });
        }
        json(raw);
      });
      req.on('error', reject);
    });
  }
  function send(res, status, body, headers = {}, req) {
    const data = body === undefined ? '' : JSON.stringify(body, (_, v) => typeof v === 'bigint' ? Number(v) : v);
    const head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...secHeaders(), ...headers };
    /* big answers (statements, ledgers, journal books) travel gzip-compressed: ~10x smaller on a phone connection.
       Level 1 on the libuv thread pool, so the server keeps answering others meanwhile. Skipped where zlib is absent (the Artifact page). */
    if (req && data.length >= 1400 && HAS_ZLIB && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
      return zlib.gzip(data, { level: 1 }, (err, gz) => {
        if (err) { res.writeHead(status, head); return res.end(data); }
        res.writeHead(status, { ...head, 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding', 'Content-Length': gz.length }); res.end(gz);
      });
    }
    res.writeHead(status, head);
    res.end(data);
  }
  function secHeaders() {
    return {
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      ...(secureCookie ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {})
    };
  }
  /* App files: kept in memory per version (size + modification time), with an ETag so a revalidation costs a 304 instead of
     the whole 530 KB, and pre-compressed once (brotli, else gzip).
     index.html names every script and style with its content hash (/app.js?v=<hash>); a request that carries the current hash is
     cached as immutable, so a reload asks only for index.html (one round trip instead of 17). index.html itself is 'no-cache':
     after an update it names the new hashes, so the new version shows at once. Without ?v= a file is 'no-cache' as before. */
  const staticCache = new Map();
  const hashOf = (buf) => '"' + require('node:crypto').createHash('sha1').update(buf).digest('base64url').slice(0, 22) + '"';
  function entrySync(file, st) {
    const key = st.size + '-' + Math.floor(st.mtimeMs);
    const hit = staticCache.get(file);
    if (hit && hit.key === key) return hit;
    const raw = fs.readFileSync(file);
    const e = { key, raw, type: MIME[path.extname(file)] || 'application/octet-stream', etag: hashOf(raw) };
    staticCache.set(file, e); return e;
  }
  const INDEX = path.join(PUBLIC, 'index.html');
  function indexEntry(st) {
    const base = entrySync(INDEX, st), html = base.raw.toString('utf8');
    const refs = [...new Set([...html.matchAll(/(?:src|href)="\/([\w.-]+\.(?:js|css))"/g)].map(m => m[1]))];
    const vers = refs.map((n) => { try { const f = path.join(PUBLIC, n); return [n, entrySync(f, fs.statSync(f)).etag.slice(1, -1)]; } catch { return [n, null]; } });
    const key = 'idx|' + base.key + '|' + vers.map(v => v.join('=')).join('|');
    const hit = staticCache.get('index:versioned');
    if (hit && hit.key === key) return hit;
    const map = new Map(vers);
    const raw = Buffer.from(html.replace(/((?:src|href)=")\/([\w.-]+\.(?:js|css))"/g, (m, a, n) => map.get(n) ? `${a}/${n}?v=${map.get(n)}"` : m), 'utf8');
    const e = { key, raw, type: MIME['.html'], etag: hashOf(raw) };
    staticCache.set('index:versioned', e); return e;
  }
  function compressed(e, file, done) {
    if (e.br || e.gz || !HAS_ZLIB || !COMPRESSIBLE.has(path.extname(file)) || e.raw.length < 1024) return done(e);
    zlib.brotliCompress(e.raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: e.raw.length } }, (e1, br) => {
      zlib.gzip(e.raw, { level: 9 }, (e2, gz) => { if (!e1) e.br = br; if (!e2) e.gz = gz; done(e); });
    });
  }
  function serveStatic(req, res, pathname, search) {
    let p; try { p = decodeURIComponent(pathname); } catch { res.writeHead(400, secHeaders()); return res.end(); }
    if (p === '/' || !path.extname(p)) p = '/index.html';
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, secHeaders()); return res.end('Not found'); }
      let e0; try { e0 = file === INDEX ? indexEntry(st) : entrySync(file, st); } catch { res.writeHead(404, secHeaders()); return res.end('Not found'); }
      compressed(e0, file, (e) => {
        const v = new URLSearchParams(search || '').get('v');
        const immutable = v && v === e.etag.slice(1, -1);
        const head = { 'Content-Type': e.type, 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache', 'ETag': e.etag, 'Vary': 'Accept-Encoding', ...secHeaders() };
        if (String(req.headers['if-none-match'] || '').split(/\s*,\s*/).includes(e.etag)) { res.writeHead(304, head); return res.end(); }
        const ae = String(req.headers['accept-encoding'] || '');
        const [body, enc] = e.br && /\bbr\b/.test(ae) ? [e.br, 'br'] : e.gz && /\bgzip\b/.test(ae) ? [e.gz, 'gzip'] : [e.raw, null];
        res.writeHead(200, { ...head, ...(enc ? { 'Content-Encoding': enc } : {}), 'Content-Length': body.length });
        res.end(req.method === 'HEAD' ? undefined : body);
      });
    });
  }

  const server = http.createServer(async (req, res) => {
    /* 0.61.3 (KI-40): every answer carries X-Request-Id and, if it is worth a line, one JSON line is written when the answer is complete.
       (The in-page Artifact edition has a minimal `res` without these methods: both are skipped there.) */
    const rec = { id: requestId(req.headers), t0: nowMs(), method: req.method, route: null };
    if (typeof res.setHeader === 'function') res.setHeader('X-Request-Id', rec.id);
    if (reqLog && typeof res.once === 'function') res.once('close', () => reqLog(rec, res));
    /* behind a proxy: Cloudflare's own CF-Connecting-IP (clients cannot forge it), else the last X-Forwarded-For hop the proxy added */
    const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean);
    const ip = (trustProxy ? (req.headers['cf-connecting-ip'] || xff[xff.length - 1]) : null) || req.socket.remoteAddress || ''; rec.ip = ip;
    try {
      /* this parse used to sit OUTSIDE the try: one unauthenticated request for «//[» threw inside an async handler, nobody caught it, and
         Node ended the whole server process (measured 2026-12-06). Now it is a 400 like any other bad request. */
      let url; try { url = new URL(req.url, 'http://x'); } catch { throw new HttpError(400, 'BAD_REQUEST', 'Malformed request target'); }
      if (!url.pathname.startsWith('/api/') && url.pathname !== '/healthz') {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
        rec.static = true;   // app files: not logged unless the server failed (a bot probing /wp-login.php is Caddy's line, not ours)
        return serveStatic(req, res, url.pathname, url.search);
      }
      let matched = null;
      for (const r of routes) {
        const m = r.re.exec(url.pathname);
        if (m) { if (r.method === req.method) { matched = { r, m }; break; } else matched = matched || { wrongMethod: true }; }
      }
      if (!matched) { rec.path = url.pathname; throw notFound('Route'); }
      if (matched.wrongMethod) { rec.path = url.pathname; throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed'); }
      const { r, m } = matched; rec.route = r.pattern;
      const mutating = req.method !== 'GET' && req.method !== 'HEAD';
      if (mutating) {   // CSRF: same-origin only + JSON only (cookies are SameSite=Strict as well)
        const origin = req.headers.origin;
        if (origin && hostOf(origin) !== req.headers.host) throw new HttpError(403, 'CSRF', 'Cross-origin request blocked');
        const ct = String(req.headers['content-type'] || '');
        if (!ct.startsWith('application/json') && Number(req.headers['content-length'] || 0) > 0) throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use application/json');
      }
      const rawBody = mutating && r.raw ? (await readBody(req, r.maxBody, true)) || Buffer.alloc(0) : null;
      const body = mutating && !r.raw ? await readBody(req, r.maxBody) : undefined;
      const token = parseCookies(req.headers.cookie)[COOKIE];
      const out = { headers: {} };
      const ctx = {
        p: Object.fromEntries(r.keys.map((k, i) => [k, decodeParam(m[i + 1])])),
        q: Object.fromEntries(url.searchParams), body, raw: rawBody, headers: req.headers, ip, token, ua: String(req.headers['user-agent'] || '').slice(0, 300),
        setSession: (t) => { out.headers['Set-Cookie'] = `${COOKIE}=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${7 * 24 * 3600}${secureCookie ? '; Secure' : ''}`; },
        clearSession: () => { out.headers['Set-Cookie'] = `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secureCookie ? '; Secure' : ''}`; }
      };
      if (!r.public) { ctx.user = auth.loadSession(db, token); rec.user = ctx.user.id; rec.org = ctx.user.org_id; }
      if (/^\d{1,12}$/.test(ctx.p.sid || '')) rec.sid = Number(ctx.p.sid);
      let result = r.handler(ctx);
      if (result && typeof result.then === 'function') result = await result;   // the WhatsApp test calls Meta
      if (mutating && result && result.body && result.body.duplicate === true) rec.replay = true;   // an idempotent repeat answered with the first document (ADR-58)
      if (result.text !== undefined) {   // a plain answer (Meta's webhook check echoes hub.challenge as it is)
        res.writeHead(result.status || 200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...secHeaders() });
        return res.end(String(result.text));
      }
      if (result.file) {   // a download (backups): stream the file
        const st = fs.statSync(result.file);
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': st.size, 'Content-Disposition': `attachment; filename="${path.basename(result.file)}"`, 'Cache-Control': 'no-store', ...secHeaders() });
        const rs = fs.createReadStream(result.file); rs.on('error', () => res.destroy()); return rs.pipe(res);   // a file that vanished mid-download must not end the process
      }
      send(res, result.status || 200, result.body, out.headers, req);
    } catch (e) {
      try {   // nothing in here may throw: this handler is async, and a rejection nobody catches ends the process
        if (res.headersSent) return res.destroy();
        if (e instanceof HttpError) { rec.code = e.code; return send(res, e.status, { error: { code: e.code, message: e.message, ...(e.extra ? { details: e.extra } : {}) } }); }
        if (e && /constraint/i.test(String(e.message))) { rec.code = 'CONSTRAINT'; rec.reason = e.message; return send(res, 409, { error: { code: 'CONSTRAINT', message: 'The change violates a data integrity rule', request_id: rec.id } }); }
        rec.code = 'INTERNAL'; rec.reason = `${e && e.name}: ${e && e.message}`;
        console.error(`Unhandled error [${rec.id}]:`, e);
        send(res, 500, { error: { code: 'INTERNAL', message: 'Internal error', request_id: rec.id } });
      } catch { try { res.destroy(); } catch { /* the connection is gone */ } }
    }
  });
  server.on('close', () => { if (backupTimer) clearInterval(backupTimer); if (stopWa) stopWa(); if (stopTg) stopTg(); WEB.stopAll(db); });
  /* compress the app files once in the background, so the first visitor after a start does not wait for it (~0.7 s of brotli) */
  const warmStatic = () => { try { const ix = fs.statSync(INDEX); compressed(indexEntry(ix), INDEX, () => {});
    for (const n of fs.readdirSync(PUBLIC)) { const f = path.join(PUBLIC, n), st = fs.statSync(f); if (st.isFile() && COMPRESSIBLE.has(path.extname(f))) compressed(entrySync(f, st), f, () => {}); } } catch { /* optional */ } };
  return { server, db, warmStatic };
}

if (require.main === module) {
  const logMode = String(process.env.REQUEST_LOG || 'default').toLowerCase();   // default: writes, failures and slow answers | all | off
  const { server, warmStatic } = createApp({ log: logMode === 'off' ? null : { write: (line) => process.stdout.write(line + '\n'), mode: logMode === 'all' ? 'all' : 'default', slowMs: Number(process.env.SLOW_MS) || 1000 } });
  if (!process.env.SMTP_HOST) console.warn('[mail] SMTP_HOST is not set: password-reset emails are printed to this log instead of being sent.');
  if (!process.env.APP_URL) console.warn('[mail] APP_URL is not set: reset links will point to http://localhost. Set APP_URL=https://your-domain.');
  if (!['open', 'first', 'closed'].includes(String(process.env.REGISTRATION || 'open').toLowerCase())) console.warn('[auth] REGISTRATION must be open, first or closed; treating an unknown value as open.');
  if (!process.env.APP_SECRET) console.warn('[2fa] APP_SECRET is not set: two-factor secrets are stored unencrypted in the database.');
  const port = Number(process.env.PORT || 3000);
  server.listen(port, process.env.HOST || '0.0.0.0', () => { console.log(`FuelPro listening on :${port}`); warmStatic(); });
  const stop = () => server.close(() => process.exit(0)); process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
module.exports = { createApp };
