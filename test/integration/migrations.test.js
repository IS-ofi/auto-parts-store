const { describe, it, before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { uniqueDbName, openDb, dropDatabase } = require('../helpers/mongo');
const { loadMigrations, runMigrations } = require('../../server/migrations/runner');

const uri = process.env.TEST_MONGO_URI;

if (!uri) {
  test('migrations пропущено: не задано TEST_MONGO_URI (запускайте npm test)', { skip: true });
} else {
  describe('міграції ↔ справжня MongoDB', () => {
    const dbName = uniqueDbName('ap_mig');
    let side;
    before(async () => {
      side = await openDb(uri, dbName);
    });
    after(async () => {
      await side.close();
      await dropDatabase(uri, dbName);
    });

    it('schema: застосовується один раз, повторний запуск нічого не робить', async () => {
      const first = await runMigrations(side.db, 'schema');
      assert.deepEqual(
        first,
        loadMigrations('schema').map((m) => m.id)
      );
      const names = (await side.db.listCollections({}, { nameOnly: true }).toArray()).map(
        (c) => c.name
      );
      for (const name of ['users', 'products', 'carts', 'wishlists', 'orders']) {
        assert.ok(names.includes(name), `немає колекції ${name}`);
      }
      assert.deepEqual(await runMigrations(side.db, 'schema'), []);
    });

    it('data: заповнює updatedAt лише там, де його не було, і відновлюється при повторі', async () => {
      const createdAt = new Date('2026-01-01T00:00:00.000Z');
      const updatedAt = new Date('2026-02-02T00:00:00.000Z');
      await side.db.collection('products').insertMany([
        { name: 'old', price: 1, stock: 1, createdAt },
        { name: 'touched', price: 1, stock: 1, createdAt, updatedAt },
      ]);
      await runMigrations(side.db, 'data');
      const rows = await side.db.collection('products').find({}).toArray();
      assert.equal(rows.find((r) => r.name === 'old').updatedAt.getTime(), createdAt.getTime());
      assert.equal(rows.find((r) => r.name === 'touched').updatedAt.getTime(), updatedAt.getTime());
      assert.deepEqual(await runMigrations(side.db, 'data'), []);
    });

    it('замок: два паралельних запуски (blue і green) застосовують кожну міграцію рівно раз', async () => {
      const lockDbName = uniqueDbName('ap_mig_lock');
      const lockSide = await openDb(uri, lockDbName);
      try {
        const [a, b] = await Promise.all([
          runMigrations(lockSide.db, 'schema', { pollMs: 20 }),
          runMigrations(lockSide.db, 'schema', { pollMs: 20 }),
        ]);
        assert.equal(a.length + b.length, loadMigrations('schema').length);
      } finally {
        await lockSide.close();
        await dropDatabase(uri, lockDbName);
      }
    });
  });
}
