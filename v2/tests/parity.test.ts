/* v1 (the system in use) and v2 (TypeScript core) must agree to the minor unit on SQLite and PostgreSQL.
   PostgreSQL runs when V2_PG_URL points at a server where the user may create databases (CI service). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { openSqlite, openPostgres, openBridge } from '@fuelpro/db';
import { nodeBridge } from './bridge-fake.ts';
import { play } from './scenario.ts';
import { v1Api, v2Api } from './adapters.ts';
import { DUMP_SQL, norm, stripTimes } from './dump.ts';
import type { Ctx } from '@fuelpro/core';
import { withPgDatabase } from './pg-temp.ts';

async function v1Run(seed: number) {
  const v1 = v1Api();
  const out = await play(v1.api, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm(await v1.all(q) as Array<Record<string, unknown>>);
  await v1.close();
  return { out: stripTimes(out), dump };
}
async function v2Run(ctx: Ctx, seed: number) {
  const v2 = v2Api(ctx);
  const out = await play(v2.api, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm((await sql.raw(q).execute(ctx.db)).rows as Array<Record<string, unknown>>);
  return { out: stripTimes(out), dump };
}
function same(a: { out: unknown; dump: Record<string, unknown> }, b: { out: unknown; dump: Record<string, unknown> }) {
  for (const k of Object.keys(DUMP_SQL)) assert.deepEqual(b.dump[k], a.dump[k], `table ${k} differs`);
  assert.deepEqual(b.out, a.out, 'operation results differ');
}

for (const seed of [7, 2026]) {
  test(`parity seed ${seed}: v1 = v2 on SQLite`, async () => {
    const a = await v1Run(seed);
    const ctx = await openSqlite(':memory:');
    try { same(a, await v2Run(ctx, seed)); } finally { await ctx.close(); }
    const counts = (a.dump.counts as Array<{ sales: number }>)[0];
    assert.ok(counts.sales > 100, 'the scenario records real volume');
  });
  test(`parity seed ${seed}: v1 = v2 on SQLite through the desktop/phone bridge`, async () => {
    const a = await v1Run(seed);
    const ctx = await openBridge(nodeBridge());
    try { same(a, await v2Run(ctx, seed)); } finally { await ctx.close(); }
  });
  test(`parity seed ${seed}: v1 = v2 on PostgreSQL`, { skip: !process.env.V2_PG_URL && 'set V2_PG_URL to run' }, async () => {
    const a = await v1Run(seed);
    await withPgDatabase(process.env.V2_PG_URL!, async (url) => {
      const ctx = await openPostgres(url, { max: 4 });
      try { same(a, await v2Run(ctx, seed)); } finally { await ctx.close(); }
    });
  });
}

/* ---------- phase 2: stock & deliveries ---------- */
import { playStock } from './scenario-stock.ts';
async function v1Stock(seed: number) {
  const v1 = v1Api(); const out = await playStock(v1.stockApi, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm(await v1.all(q) as Array<Record<string, unknown>>);
  await v1.close(); return { out: stripTimes(out), dump };
}
async function v2Stock(ctx: Ctx, seed: number) {
  const v2 = v2Api(ctx); const out = await playStock(v2.stockApi, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm((await sql.raw(q).execute(ctx.db)).rows as Array<Record<string, unknown>>);
  return { out: stripTimes(out), dump };
}
for (const seed of [11, 404]) {
  test(`stock parity seed ${seed}: v1 = v2 on SQLite`, async () => {
    const a = await v1Stock(seed); const ctx = await openSqlite(':memory:');
    try { same(a, await v2Stock(ctx, seed)); } finally { await ctx.close(); }
    const n = (a.dump.deliveries as unknown[]).length; assert.ok(n >= 10, 'deliveries recorded: ' + n);
  });
  test(`stock parity seed ${seed}: v1 = v2 through the desktop/phone bridge`, async () => {
    const a = await v1Stock(seed); const ctx = await openBridge(nodeBridge());
    try { same(a, await v2Stock(ctx, seed)); } finally { await ctx.close(); }
  });
  test(`stock parity seed ${seed}: v1 = v2 on PostgreSQL`, { skip: !process.env.V2_PG_URL && 'set V2_PG_URL to run' }, async () => {
    const a = await v1Stock(seed);
    await withPgDatabase(process.env.V2_PG_URL!, async (url) => { const ctx = await openPostgres(url, { max: 4 }); try { same(a, await v2Stock(ctx, seed)); } finally { await ctx.close(); } });
  });
}

/* ---------- phase 3: customers, suppliers & collections ---------- */
import { playParties } from './scenario-parties.ts';
async function v1Parties(seed: number) {
  const v1 = v1Api(); const out = await playParties(v1.stockApi, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm(await v1.all(q) as Array<Record<string, unknown>>);
  await v1.close(); return { out: stripTimes(out), dump };
}
async function v2Parties(ctx: Ctx, seed: number) {
  const v2 = v2Api(ctx); const out = await playParties(v2.stockApi, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm((await sql.raw(q).execute(ctx.db)).rows as Array<Record<string, unknown>>);
  return { out: stripTimes(out), dump };
}
for (const seed of [21, 909]) {
  test(`parties parity seed ${seed}: v1 = v2 on SQLite`, async () => {
    const a = await v1Parties(seed); const ctx = await openSqlite(':memory:');
    try { same(a, await v2Parties(ctx, seed)); } finally { await ctx.close(); }
    assert.ok((a.dump.payments as unknown[]).length >= 8, 'payments recorded');
  });
  test(`parties parity seed ${seed}: v1 = v2 through the desktop/phone bridge`, async () => {
    const a = await v1Parties(seed); const ctx = await openBridge(nodeBridge());
    try { same(a, await v2Parties(ctx, seed)); } finally { await ctx.close(); }
  });
  test(`parties parity seed ${seed}: v1 = v2 on PostgreSQL`, { skip: !process.env.V2_PG_URL && 'set V2_PG_URL to run' }, async () => {
    const a = await v1Parties(seed);
    await withPgDatabase(process.env.V2_PG_URL!, async (url) => { const ctx = await openPostgres(url, { max: 4 }); try { same(a, await v2Parties(ctx, seed)); } finally { await ctx.close(); } });
  });
}

/* ---------- phase 4: finance ---------- */
import { playFinance } from './scenario-finance.ts';
async function v1Fin(seed: number) {
  const v1 = v1Api(); const out = await playFinance(v1.stockApi, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm(await v1.all(q) as Array<Record<string, unknown>>);
  await v1.close(); return { out: stripTimes(out), dump };
}
async function v2Fin(ctx: Ctx, seed: number) {
  const v2 = v2Api(ctx); const out = await playFinance(v2.stockApi, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm((await sql.raw(q).execute(ctx.db)).rows as Array<Record<string, unknown>>);
  return { out: stripTimes(out), dump };
}
for (const seed of [31, 77]) {
  test(`finance parity seed ${seed}: v1 = v2 on SQLite`, async () => {
    const a = await v1Fin(seed); const ctx = await openSqlite(':memory:');
    try { same(a, await v2Fin(ctx, seed)); } finally { await ctx.close(); }
    assert.ok((a.dump.vouchers as unknown[]).length >= 4, 'vouchers recorded');
  });
  test(`finance parity seed ${seed}: v1 = v2 through the desktop/phone bridge`, async () => {
    const a = await v1Fin(seed); const ctx = await openBridge(nodeBridge());
    try { same(a, await v2Fin(ctx, seed)); } finally { await ctx.close(); }
  });
  test(`finance parity seed ${seed}: v1 = v2 on PostgreSQL`, { skip: !process.env.V2_PG_URL && 'set V2_PG_URL to run' }, async () => {
    const a = await v1Fin(seed);
    await withPgDatabase(process.env.V2_PG_URL!, async (url) => { const ctx = await openPostgres(url, { max: 4 }); try { same(a, await v2Fin(ctx, seed)); } finally { await ctx.close(); } });
  });
}

/* ---------- phase 5: financial reports ---------- */
import { playReports } from './scenario-reports.ts';
async function v1Rep(seed: number) {
  const v1 = v1Api(); const out = await playReports(v1.stockApi, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm(await v1.all(q) as Array<Record<string, unknown>>);
  await v1.close(); return { out: stripTimes(out), dump };
}
async function v2Rep(ctx: Ctx, seed: number) {
  const v2 = v2Api(ctx); const out = await playReports(v2.stockApi, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm((await sql.raw(q).execute(ctx.db)).rows as Array<Record<string, unknown>>);
  return { out: stripTimes(out), dump };
}
for (const seed of [51, 808]) {
  test(`reports parity seed ${seed}: v1 = v2 on SQLite`, async () => {
    const a = await v1Rep(seed); const ctx = await openSqlite(':memory:');
    try { same(a, await v2Rep(ctx, seed)); } finally { await ctx.close(); }
    const okCount = (a.out as Array<{ ok?: unknown }>).filter((o) => o.ok).length; assert.ok(okCount > 80, 'operations succeeded: ' + okCount);
  });
  test(`reports parity seed ${seed}: v1 = v2 through the desktop/phone bridge`, async () => {
    const a = await v1Rep(seed); const ctx = await openBridge(nodeBridge());
    try { same(a, await v2Rep(ctx, seed)); } finally { await ctx.close(); }
  });
  test(`reports parity seed ${seed}: v1 = v2 on PostgreSQL`, { skip: !process.env.V2_PG_URL && 'set V2_PG_URL to run' }, async () => {
    const a = await v1Rep(seed);
    await withPgDatabase(process.env.V2_PG_URL!, async (url) => { const ctx = await openPostgres(url, { max: 4 }); try { same(a, await v2Rep(ctx, seed)); } finally { await ctx.close(); } });
  });
}

/* ---------- phase 6: foreign currencies & the year-end close ---------- */
import { playCurrency } from './scenario-currency.ts';
async function v1Cur(seed: number) {
  const v1 = v1Api(); const out = await playCurrency(v1.stockApi, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm(await v1.all(q) as Array<Record<string, unknown>>);
  await v1.close(); return { out: stripTimes(out), dump };
}
async function v2Cur(ctx: Ctx, seed: number) {
  const v2 = v2Api(ctx); const out = await playCurrency(v2.stockApi, seed);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm((await sql.raw(q).execute(ctx.db)).rows as Array<Record<string, unknown>>);
  return { out: stripTimes(out), dump };
}
for (const seed of [61, 313]) {
  test(`currency parity seed ${seed}: v1 = v2 on SQLite`, async () => {
    const a = await v1Cur(seed); const ctx = await openSqlite(':memory:');
    try { same(a, await v2Cur(ctx, seed)); } finally { await ctx.close(); }
    assert.ok((a.dump.fc_lines as unknown[]).length >= 10, 'foreign-currency lines recorded');
  });
  test(`currency parity seed ${seed}: v1 = v2 through the desktop/phone bridge`, async () => {
    const a = await v1Cur(seed); const ctx = await openBridge(nodeBridge());
    try { same(a, await v2Cur(ctx, seed)); } finally { await ctx.close(); }
  });
  test(`currency parity seed ${seed}: v1 = v2 on PostgreSQL`, { skip: !process.env.V2_PG_URL && 'set V2_PG_URL to run' }, async () => {
    const a = await v1Cur(seed);
    await withPgDatabase(process.env.V2_PG_URL!, async (url) => { const ctx = await openPostgres(url, { max: 4 }); try { same(a, await v2Cur(ctx, seed)); } finally { await ctx.close(); } });
  });
}

/* ---------- phase 7: users & sign-in ---------- */
import { playUsers } from './scenario-users.ts';
let pair = 0;
async function v1Users(seed: number, nonce: number) {
  const v1 = v1Api(); const out = await playUsers(v1.stockApi, seed, nonce);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm(await v1.all(q) as Array<Record<string, unknown>>);
  await v1.close(); return { out: stripTimes(out), dump };
}
async function v2Users(ctx: Ctx, seed: number, nonce: number) {
  const v2 = v2Api(ctx); const out = await playUsers(v2.stockApi, seed, nonce);
  const dump: Record<string, unknown> = {};
  for (const [k, q] of Object.entries(DUMP_SQL)) dump[k] = norm((await sql.raw(q).execute(ctx.db)).rows as Array<Record<string, unknown>>);
  return { out: stripTimes(out), dump };
}
for (const seed of [71, 123]) {
  test(`users parity seed ${seed}: v1 = v2 on SQLite`, async () => {
    const n = ++pair, a = await v1Users(seed, n); const ctx = await openSqlite(':memory:');
    try { same(a, await v2Users(ctx, seed, n)); } finally { await ctx.close(); }
    assert.ok((a.dump.login_events as unknown[]).length >= 20, 'sign-in history recorded');
  });
  test(`users parity seed ${seed}: v1 = v2 through the desktop/phone bridge (PBKDF2 passwords)`, async () => {
    const n = ++pair, a = await v1Users(seed, n); const ctx = await openBridge(nodeBridge());
    try { same(a, await v2Users(ctx, seed, n)); } finally { await ctx.close(); }
  });
  test(`users parity seed ${seed}: v1 = v2 on PostgreSQL`, { skip: !process.env.V2_PG_URL && 'set V2_PG_URL to run' }, async () => {
    const n = ++pair, a = await v1Users(seed, n);
    await withPgDatabase(process.env.V2_PG_URL!, async (url) => { const ctx = await openPostgres(url, { max: 4 }); try { same(a, await v2Users(ctx, seed, n)); } finally { await ctx.close(); } });
  });
}
