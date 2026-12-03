// node scripts/indexes.js — окремий крок побудови індексів (ідемпотентний, без таймауту).
const { MongoClient } = require('mongodb');
const { ensureIndexes } = require('../server/indexes');

async function main() {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017';
  const dbName = process.env.DB_NAME || 'autoparts_store';
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const startedAt = Date.now();
    await ensureIndexes(client.db(dbName));
    console.log(`[indexes] готово за ${Date.now() - startedAt}ms`);
    return 0;
  } catch (error) {
    console.error(`[indexes] збій: ${error.message}`);
    return 1;
  } finally {
    await client.close().catch(() => {});
  }
}

main().then((code) => process.exit(code));
