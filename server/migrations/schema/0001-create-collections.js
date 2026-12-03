const COLLECTIONS = ['users', 'products', 'carts', 'wishlists', 'orders'];

/** Явне створення колекцій (адитивно й ідемпотентно): стара версія застосунку продовжує працювати. */
async function up(db) {
  const found = await db.listCollections({}, { nameOnly: true }).toArray();
  const existing = new Set(found.map((collection) => collection.name));
  for (const name of COLLECTIONS) {
    if (!existing.has(name)) await db.createCollection(name);
  }
}

module.exports = { up };
