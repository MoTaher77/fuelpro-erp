/* v2 schema, step 7 (phase 7: users & sign-in): password hashes and two-factor keys on users, sessions (only the SHA-256
   of a token is stored), one-time recovery codes, and the sign-in history. Same columns as v1 (src/db.js v2, v3, v19). */
import type { Kysely } from 'kysely';
import type { Dialect } from '@fuelpro/core';

export function m007(dialect: Dialect) {
  const pg = dialect === 'postgres';
  const id = pg ? 'bigint' : 'integer';
  return {
    async up(db: Kysely<any>) {
      await db.schema.alterTable('users').addColumn('pw_hash', 'text').execute();
      await db.schema.alterTable('users').addColumn('totp_secret', 'text').execute();
      await db.schema.alterTable('users').addColumn('totp_enabled', 'integer', (c) => c.notNull().defaultTo(0)).execute();
      await db.schema.alterTable('users').addColumn('totp_last_step', 'bigint', (c) => c.notNull().defaultTo(0)).execute();
      await db.schema.createTable('sessions').addColumn('id', 'text', (c) => c.primaryKey()).addColumn('user_id', 'bigint', (c) => c.notNull().references('users.id'))
        .addColumn('created_at', 'bigint', (c) => c.notNull()).addColumn('expires_at', 'bigint', (c) => c.notNull()).addColumn('ip', 'text').addColumn('device', 'text').execute();
      await db.schema.createIndex('sessions_user').on('sessions').column('user_id').execute();
      await db.schema.createTable('recovery_codes').addColumn('id', id, (c) => pg ? c.primaryKey().generatedByDefaultAsIdentity() : c.primaryKey())
        .addColumn('user_id', 'bigint', (c) => c.notNull().references('users.id')).addColumn('code_hash', 'text', (c) => c.notNull()).addColumn('used_at', 'text').execute();
      await db.schema.createIndex('recovery_user').on('recovery_codes').column('user_id').execute();
      await db.schema.createTable('login_events').addColumn('id', id, (c) => pg ? c.primaryKey().generatedByDefaultAsIdentity() : c.primaryKey())
        .addColumn('org_id', 'bigint', (c) => c.notNull().references('orgs.id')).addColumn('user_id', 'bigint', (c) => c.notNull().references('users.id'))
        .addColumn('at', 'text', (c) => c.notNull()).addColumn('kind', 'text', (c) => c.notNull()).addColumn('reason', 'text').addColumn('ip', 'text').addColumn('device', 'text').execute();
      await db.schema.createIndex('login_events_org').on('login_events').columns(['org_id', 'id']).execute();
      await db.schema.createIndex('login_events_user').on('login_events').columns(['user_id', 'id']).execute();
    },
    async down(db: Kysely<any>) {
      for (const t of ['login_events', 'recovery_codes', 'sessions']) await db.schema.dropTable(t).execute();
    }
  };
}
