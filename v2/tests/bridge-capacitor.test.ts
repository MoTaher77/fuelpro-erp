/* The phone bridge against a fake plugin that behaves like the Android builds seen on a real phone (KI-23):
   run() refuses row-returning statements, and an INSERT … RETURNING id comes back without its row. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capacitorBridge } from '@fuelpro/db/browser';

test('INSERT … RETURNING id without rows from the plugin is answered with its lastId', async () => {
  const b = capacitorBridge({
    query: async () => ({ values: [] }),
    run: async () => ({ changes: { changes: 1, lastId: 42 } }),
    close: async () => {}
  });
  const r = await b.exec('insert into "orgs" ("name") values (?) returning "id"', ['x'], true);
  assert.deepEqual(r.rows, [{ id: 42 }]); assert.equal(r.lastId, 42);
});

test('rows the plugin does return are kept; a refused PRAGMA is read with query()', async () => {
  const kept = capacitorBridge({ query: async () => ({ values: [] }), run: async () => ({ changes: { changes: 1, lastId: 7, values: [{ id: 7 }] } }), close: async () => {} });
  assert.deepEqual((await kept.exec('insert into t (a) values (1) returning id', [], true)).rows, [{ id: 7 }]);
  const refused = capacitorBridge({
    query: async () => ({ values: [{ journal_mode: 'wal' }] }),
    run: async () => { throw new Error('Run: unknown error (code 0): Queries can be performed using SQLiteDatabase query or rawQuery methods only'); },
    close: async () => {}
  });
  assert.deepEqual((await refused.exec('PRAGMA journal_mode', [], false)).rows, [{ journal_mode: 'wal' }]);
});
