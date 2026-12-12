#!/usr/bin/env node
'use strict';
// MongoDB-аналог EXPLAIN ANALYZE: explain('executionStats') + кількість документів + індекси.
// npm run explain -- --label=baseline        (MONGO_URI, DB_NAME — як у server/db.js)
const fs = require('node:fs');
const path = require('node:path');
const { MongoClient } = require('mongodb');
const queries = require('./explain-queries');

const label = (process.argv.find((a) => a.startsWith('--label=')) || '--label=baseline').slice(8);
const stagesOf = (plan, acc = []) => {
  if (!plan) return acc;
  if (plan.stage) acc.push(plan.stage + (plan.indexName ? `(${plan.indexName})` : ''));
  stagesOf(plan.inputStage, acc);
  (plan.inputStages || []).forEach((s) => stagesOf(s, acc));
  return acc;
};

(async () => {
  const client = new MongoClient(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017');
  await client.connect();
  const db = client.db(process.env.DB_NAME || 'autoparts_store');
  const report = { collections: {}, queries: [] };
  for (const name of new Set(queries.map((q) => q.collection))) {
    const col = db.collection(name);
    report.collections[name] = {
      documents: await col.countDocuments(),
      indexes: (await col.indexes()).map((i) => ({ name: i.name, key: i.key })),
    };
  }
  for (const q of queries) {
    const col = db.collection(q.collection);
    let cursor = col.find(q.filter || {}, { projection: q.projection });
    if (q.sort) cursor = cursor.sort(q.sort);
    if (q.limit) cursor = cursor.limit(q.limit);
    const ex = await cursor.explain('executionStats');
    const es = ex.executionStats;
    const row = {
      name: q.name,
      usedBy: q.usedBy,
      plan: stagesOf(ex.queryPlanner.winningPlan).join(' <- '),
      nReturned: es.nReturned,
      keysExamined: es.totalKeysExamined,
      docsExamined: es.totalDocsExamined,
      executionTimeMillis: es.executionTimeMillis,
      examinedPerReturned: es.nReturned
        ? Number((es.totalDocsExamined / es.nReturned).toFixed(1))
        : null,
    };
    report.queries.push(row);
    console.log(
      `${q.name}\n   plan=${row.plan} returned=${row.nReturned} keys=${row.keysExamined} ` +
        `docs=${row.docsExamined} time=${row.executionTimeMillis}ms examined/returned=${row.examinedPerReturned}`
    );
  }
  console.log('\nКолекції:');
  for (const [k, v] of Object.entries(report.collections)) {
    console.log(`  ${k}: ${v.documents} док.; індекси: ${v.indexes.map((i) => i.name).join(', ')}`);
  }
  const out = `reports/explain-${label}.json`;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  await client.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
