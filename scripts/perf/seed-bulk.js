#!/usr/bin/env node
'use strict';
// Реалістичний обсяг даних для вимірювань (db:seed дає лише 5 товарів — на них нічого не видно).
// npm run perf:seed -- --products=20000 --orders=50000 --users=2000 [--reset]
// Усі документи мають перф-мітку; --reset видаляє лише їх.
const { MongoClient, ObjectId } = require('mongodb');

const opt = (n, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${n}=`));
  return a ? Number(a.split('=')[1]) : d;
};
const PRODUCTS = opt('products', 20000);
const ORDERS = opt('orders', 50000);
const USERS = opt('users', 2000);
const reset = process.argv.includes('--reset');
const BATCH = 5000;

async function insertInBatches(col, total, make) {
  for (let from = 0; from < total; from += BATCH) {
    const n = Math.min(BATCH, total - from);
    await col.insertMany(
      Array.from({ length: n }, (_, i) => make(from + i)),
      { ordered: false }
    );
  }
}

(async () => {
  const client = new MongoClient(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017');
  await client.connect();
  const db = client.db(process.env.DB_NAME || 'autoparts_store');
  const products = db.collection('products');
  const orders = db.collection('orders');
  if (reset) {
    await products.deleteMany({ perf: true });
    await orders.deleteMany({ perf: true });
  }
  const created = new Date('2026-01-01T00:00:00.000Z');
  const ids = [];
  await insertInBatches(products, PRODUCTS, (i) => {
    const _id = new ObjectId();
    if (ids.length < 1000) ids.push(_id);
    return {
      _id,
      name: `Запчастина PERF-${i}`,
      price: 100 + (i % 5000),
      stock: 1_000_000,
      createdAt: created,
      perf: true,
    };
  });
  await insertInBatches(orders, ORDERS, (i) => ({
    userId: `perf-user-${1 + (i % USERS)}`,
    items: [{ productId: ids[i % ids.length], quantity: 1 + (i % 3), price: 100 + (i % 5000) }],
    totalPrice: 100 + (i % 5000),
    status: 'DONE',
    createdAt: new Date(created.getTime() + i * 60000),
    perf: true,
  }));
  console.log(
    `[perf:seed] products=${await products.countDocuments()} orders=${await orders.countDocuments()}`
  );
  await client.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
