// node scripts/seed-mongo.js — демо-дані, ОКРЕМО від міграцій; не запускається на старті контейнера.
const { MongoClient, ObjectId } = require('mongodb');
const { products } = require('../server/repositories/memory/seed');

async function main() {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017';
  const dbName = process.env.DB_NAME || 'autoparts_store';
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const collection = client.db(dbName).collection('products');
    if ((await collection.countDocuments({}, { limit: 1 })) > 0) {
      console.log('[seed] товари вже є, пропускаю');
      return 0;
    }
    await collection.insertMany(products.map((p) => ({ ...p, _id: new ObjectId(p._id) })));
    console.log(`[seed] додано товарів: ${products.length}`);
    return 0;
  } catch (error) {
    console.error(`[seed] збій: ${error.message}`);
    return 1;
  } finally {
    await client.close().catch(() => {});
  }
}

main().then((code) => process.exit(code));
