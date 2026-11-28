import type { Kysely } from 'kysely';
import { Migrator, type Migration } from 'kysely/migration';
import type { Dialect } from '@fuelpro/core';
import { m001 } from './migrations/001_core.ts';
import { m002 } from './migrations/002_stock.ts';
import { m003 } from './migrations/003_parties.ts';
import { m004 } from './migrations/004_finance.ts';
import { m005 } from './migrations/005_reports.ts';
import { m006 } from './migrations/006_currencies.ts';
import { m007 } from './migrations/007_users.ts';

/** Migrations are bundled as code (no file-system scan), so the same list runs on the server, in Tauri and in Capacitor. */
export function migrations(dialect: Dialect): Record<string, Migration> {
  return { '001_core': m001(dialect), '002_stock': m002(dialect), '003_parties': m003(dialect), '004_finance': m004(dialect), '005_reports': m005(dialect), '006_currencies': m006(dialect), '007_users': m007(dialect) };
}
export async function migrate(db: Kysely<any>, dialect: Dialect): Promise<string[]> {
  const m = new Migrator({ db, provider: { getMigrations: async () => migrations(dialect) } });
  const { error, results } = await m.migrateToLatest();
  if (error) throw error;
  return (results || []).filter((r) => r.status === 'Success').map((r) => r.migrationName);
}
