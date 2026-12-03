const BATCH = 500;

/** Неблокуюче оновлення даних: пачками по BATCH, відновлюване (вибірка щоразу «що ще не оновлено»). */
async function up(db, { log }) {
  const products = db.collection('products');
  let total = 0;
  for (;;) {
    const ids = (
      await products
        .find({ updatedAt: { $exists: false } }, { projection: { _id: 1 } })
        .limit(BATCH)
        .toArray()
    ).map((doc) => doc._id);
    if (ids.length === 0) break;
    await products.updateMany({ _id: { $in: ids } }, [{ $set: { updatedAt: '$createdAt' } }]);
    total += ids.length;
  }
  log(`products.updatedAt заповнено для ${total} документів`);
}

module.exports = { up };
