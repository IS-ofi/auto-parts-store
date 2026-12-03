/** Індекси — окремий крок (scripts/indexes.js): на великій базі побудова триває до години. Ідемпотентно. */
async function ensureIndexes(db) {
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  await db.collection('carts').createIndex({ userId: 1 }, { unique: true });
  await db.collection('wishlists').createIndex({ userId: 1 }, { unique: true });
  await db.collection('orders').createIndex({ userId: 1, createdAt: -1 });
  // Ідемпотентність: один ключ — одне замовлення користувача (лише для замовлень із ключем).
  await db
    .collection('orders')
    .createIndex(
      { userId: 1, idempotencyKey: 1 },
      { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
    );
}

module.exports = { ensureIndexes };
