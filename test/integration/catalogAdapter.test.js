const { test, describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

// Інтеграційний тест адаптера каталогу: composition root (server/composition/catalog.js) + справжній
// Mongo-репозиторій + справжня БД. Ядро (packages/catalog) тут не підміняється фейками.
if (!process.env.TEST_MONGO_URI) {
  test('catalog adapter пропущено: не задано TEST_MONGO_URI (запускайте npm test)', { skip: true });
} else {
  process.env.MONGO_URI = process.env.TEST_MONGO_URI; // до першого require('db.js')
  const { ObjectId } = require('mongodb');
  const { uniqueDbName } = require('../helpers/mongo');
  const logger = require('../../server/logger');
  const { initResources, closeResources } = require('../../server/resources');
  const { getDb } = require('../../server/db');

  const TOTAL = 125;
  const dbName = uniqueDbName('autoparts_catalog_adapter');
  let catalog;

  describe('catalog adapter × MongoDB', () => {
    before(async () => {
      logger.setSink(() => {});
      await initResources({ dataSource: 'mongo', dbName });
      catalog = require('../../server/composition/catalog');
      const created = new Date();
      await getDb()
        .collection('products')
        .insertMany(
          Array.from({ length: TOTAL }, (_, i) => ({
            _id: new ObjectId((i + 1).toString(16).padStart(24, '0')),
            name: `Товар ${i + 1}`,
            price: 10 + i,
            stock: 5,
            createdAt: created,
            updatedAt: created,
          }))
        );
    });
    after(async () => {
      await getDb().dropDatabase();
      await closeResources();
    });

    it('обхід за курсором: усі записи один раз, у порядку _id, остання сторінка без курсора', async () => {
      const seen = [];
      let cursor;
      let pages = 0;
      do {
        const page = await catalog.list({ limit: 50, cursor });
        seen.push(...page.items.map((p) => p._id));
        cursor = page.nextCursor ?? undefined;
        pages += 1;
      } while (cursor);
      assert.equal(pages, 3); // 50 + 50 + 25
      assert.equal(seen.length, TOTAL);
      assert.equal(new Set(seen).size, TOTAL);
      assert.deepEqual(seen, [...seen].sort());
    });

    it('без параметрів — перша сторінка з 50, а не весь каталог', async () => {
      const page = await catalog.list();
      assert.equal(page.items.length, 50);
      assert.equal(typeof page.nextCursor, 'string');
    });

    it('план запиту: IXSCAN по _id і не більше limit+1 переглянутих документів', async () => {
      const afterId = new ObjectId((60).toString(16).padStart(24, '0'));
      const explain = await getDb()
        .collection('products')
        .find({ _id: { $gt: afterId } })
        .sort({ _id: 1 })
        .limit(51)
        .explain('executionStats');
      const stats = explain.executionStats;
      assert.equal(stats.nReturned, 51);
      assert.ok(stats.totalDocsExamined <= 51, `переглянуто ${stats.totalDocsExamined}`);
      assert.match(JSON.stringify(explain.queryPlanner.winningPlan), /IXSCAN/);
      assert.doesNotMatch(JSON.stringify(explain.queryPlanner.winningPlan), /COLLSCAN/);
    });

    it('некоректний cursor/limit відхиляються ядром ще до звернення в БД', async () => {
      await assert.rejects(catalog.list({ cursor: 'garbage' }), { code: 'VALIDATION_ERROR' });
      await assert.rejects(catalog.list({ limit: 201 }), { code: 'VALIDATION_ERROR' });
    });
  });
}
