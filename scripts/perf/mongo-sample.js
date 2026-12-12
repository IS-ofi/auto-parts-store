#!/usr/bin/env node
'use strict';
// Раз/с знімає з MongoDB: з'єднання, черга блокувань, операції. Це «очікування», яке не бачить
// CPU-профайлер (Тема 9, §9.10). node scripts/perf/mongo-sample.js --seconds=60 --out=reports/mongo.json
const fs = require('node:fs');
const path = require('node:path');
const { MongoClient } = require('mongodb');

const opt = (n, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${n}=`));
  return a ? a.split('=').slice(1).join('=') : d;
};
const seconds = Number(opt('seconds', 30));
const out = opt('out', 'reports/mongo.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const client = new MongoClient(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017', {
    serverSelectionTimeoutMS: 3000,
  });
  await client.connect();
  const admin = client.db('admin');
  const samples = [];
  let prev = null;
  for (let i = 0; i < seconds; i++) {
    const s = await admin.command({ serverStatus: 1 });
    const ops = s.opcounters;
    samples.push({
      t: Date.now(),
      connCurrent: s.connections.current,
      connAvailable: s.connections.available,
      lockQueueTotal: s.globalLock.currentQueue.total,
      opsPerSec: prev ? ops.query + ops.insert + ops.update + ops.delete + ops.command - prev : 0,
    });
    prev = ops.query + ops.insert + ops.update + ops.delete + ops.command;
    await sleep(1000);
  }
  const max = (k) => samples.reduce((m, x) => Math.max(m, x[k]), 0);
  const summary = {
    connCurrent_max: max('connCurrent'),
    lockQueueTotal_max: max('lockQueueTotal'),
    opsPerSec_max: max('opsPerSec'),
  };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ summary, samples }, null, 2) + '\n');
  console.log('MONGO', JSON.stringify(summary));
  await client.close();
})().catch((e) => {
  console.error(`mongo-sample: ${e.message}`);
  process.exit(0);
});
