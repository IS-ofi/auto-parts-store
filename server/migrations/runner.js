const { readdirSync } = require('node:fs');
const { join } = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');

// schema — блокуючі зміни структури (швидкі, адитивні); data — неблокуючі оновлення даних (пачками).
const KINDS = ['schema', 'data'];
const LOCK_TTL_MS = 10 * 60 * 1000;

/** Файли <kind>/NNNN-*.js, відсортовані за іменем; кожен експортує { up(db, { log }) }. */
function loadMigrations(kind, root = __dirname) {
  const dir = join(root, kind);
  const files = readdirSync(dir).filter((file) => file.endsWith('.js'));
  files.sort();
  return files.map((file) => {
    const id = `${kind}/${file.replace(/\.js$/, '')}`;
    return { id, up: require(join(dir, file)).up };
  });
}

/** Мьютекс у БД: два контейнери (blue і green) не мігрують одночасно. Прострочений замок можна забрати. */
async function acquireLock(db, kind, owner) {
  const locks = db.collection('_migration_locks');
  const expired = { _id: kind, expiresAt: { $lt: new Date() } };
  const claim = { $set: { owner, expiresAt: new Date(Date.now() + LOCK_TTL_MS) } };
  const options = { upsert: true, returnDocument: 'after' };
  try {
    const doc = await locks.findOneAndUpdate(expired, claim, options);
    return doc.owner === owner;
  } catch (error) {
    if (error.code === 11000) return false; // замок утримує хтось інший
    throw error;
  }
}

/**
 * Застосовує ще не виконані міграції цього виду. Міграції ідемпотентні й відновлювані:
 * повторний запуск після збою безпечний. Повертає id застосованих.
 */
async function runMigrations(db, kind, { log = () => {}, root, pollMs = 500 } = {}) {
  if (!KINDS.includes(kind)) throw new Error(`Невідомий вид міграцій: ${kind}`);
  const owner = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  while (!(await acquireLock(db, kind, owner))) {
    log('замок утримує інший екземпляр, чекаю…');
    await sleep(pollMs);
  }
  try {
    const journal = db.collection('_migrations');
    const records = await journal.find({ kind }).toArray();
    const done = new Set(records.map((record) => record._id));
    const pending = loadMigrations(kind, root).filter((m) => !done.has(m.id));
    const applied = [];
    for (const migration of pending) {
      const startedAt = Date.now();
      await migration.up(db, { log });
      const durationMs = Date.now() - startedAt;
      await journal.insertOne({ _id: migration.id, kind, appliedAt: new Date(), durationMs });
      log(`застосовано ${migration.id} (${durationMs}ms)`);
      applied.push(migration.id);
    }
    if (applied.length === 0) log('нових міграцій немає');
    return applied;
  } finally {
    await db.collection('_migration_locks').deleteOne({ _id: kind, owner });
  }
}

module.exports = { KINDS, loadMigrations, runMigrations };
