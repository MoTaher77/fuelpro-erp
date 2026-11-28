/* v2 schema, step 6 (phase 6: foreign currencies): the organisation's currencies and their dated exchange rates
   (base-currency units per 1 unit, ×10^6). Same columns as v1 (src/db.js v9). The fc_* columns on journal lines,
   vouchers and voucher lines and accounts.currency already exist since 001/004. */
import { sql, type Kysely } from 'kysely';
import type { Dialect } from '@fuelpro/core';

export function m006(dialect: Dialect) {
  const pg = dialect === 'postgres';
  return {
    async up(db: Kysely<any>) {
      await db.schema.createTable('currencies').addColumn('org_id', 'bigint', (c) => c.notNull().references('orgs.id')).addColumn('code', 'text', (c) => c.notNull())
        .addColumn('name_ar', 'text', (c) => c.notNull()).addColumn('name_en', 'text', (c) => c.notNull()).addColumn('decimals', 'integer', (c) => c.notNull().defaultTo(2))
        .addColumn('active', 'integer', (c) => c.notNull().defaultTo(1)).addPrimaryKeyConstraint('currencies_pk', ['org_id', 'code']).execute();
      await db.schema.createTable('exchange_rates')
        .addColumn('id', pg ? 'bigint' : 'integer', (c) => pg ? c.primaryKey().generatedByDefaultAsIdentity() : c.primaryKey())
        .addColumn('org_id', 'bigint', (c) => c.notNull().references('orgs.id')).addColumn('code', 'text', (c) => c.notNull()).addColumn('rate_date', 'text', (c) => c.notNull())
        .addColumn('rate_e6', 'bigint', (c) => c.notNull().check(sql`rate_e6 > 0`)).addColumn('user_id', 'bigint', (c) => c.references('users.id'))
        .addColumn('created_at', 'text', (c) => c.notNull()).addUniqueConstraint('exchange_rates_day', ['org_id', 'code', 'rate_date']).execute();
      // the latest rate on or before a date: (org, code, rate_date) is the unique key above, already an index
      await db.schema.createIndex('accounts_currency').on('accounts').columns(['org_id', 'currency']).execute();
    },
    async down(db: Kysely<any>) { await db.schema.dropTable('exchange_rates').execute(); await db.schema.dropTable('currencies').execute(); }
  };
}
