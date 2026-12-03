// node scripts/migrate.js <schema|data>  — запускається з docker-entrypoint.sh (не з CI).
const { setTimeout, clearTimeout } = require('node:timers');
const { MongoClient } = require('mongodb');
const { KINDS, runMigrations } = require('../server/migrations/runner');

async function main() {
  const kind = process.argv[2];
  if (!KINDS.includes(kind)) {
    console.error(`Використання: node scripts/migrate.js <${KINDS.join('|')}>`);
    return 2;
  }
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017';
  const dbName = process.env.DB_NAME || 'autoparts_store';
  // schema — з таймаутом (інакше «таймаут → падіння → рестарт»), data — без.
  const timeoutMs = Number(process.env.MIGRATE_TIMEOUT_MS ?? (kind === 'schema' ? 60000 : 0));
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  let timer;
  try {
    await client.connect();
    const work = runMigrations(client.db(dbName), kind, {
      log: (message) => console.log(`[migrate:${kind}] ${message}`),
    });
    const guard =
      timeoutMs > 0
        ? new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`таймаут ${timeoutMs} мс`)), timeoutMs);
          })
        : new Promise(() => {});
    await Promise.race([work, guard]);
    return 0;
  } catch (error) {
    console.error(`[migrate:${kind}] збій: ${error.message}`);
    return 1;
  } finally {
    clearTimeout(timer);
    await client.close().catch(() => {});
  }
}

main().then((code) => process.exit(code));
