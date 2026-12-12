#!/usr/bin/env node
'use strict';
// npm run load:compare -- reports/load-baseline.json reports/load-after.json
const fs = require('node:fs');

const [aFile, bFile] = process.argv.slice(2);
const a = JSON.parse(fs.readFileSync(aFile, 'utf8'));
const b = JSON.parse(fs.readFileSync(bFile, 'utf8'));
if (a.meta.concurrency !== b.meta.concurrency || a.meta.duration_s !== b.meta.duration_s) {
  console.warn('⚠ параметри прогонів різні — порівняння некоректне');
}
const line = (name, x, y, sx, sy, lowerIsBetter) => {
  const d = ((y - x) / x) * 100;
  const noise = 2 * Math.max(sx || 0, sy || 0);
  const significant = Math.abs(y - x) > noise;
  const good = lowerIsBetter ? y < x : y > x;
  const mark = !significant ? 'у межах шуму' : good ? 'краще' : 'ГІРШЕ';
  console.log(
    `${name.padEnd(28)} ${String(x).padStart(9)} -> ${String(y).padStart(9)}  ${d.toFixed(1).padStart(7)}%  ${mark}`
  );
};
console.log(`baseline ${a.meta.sha} -> after ${b.meta.sha}\n`);
for (const m of ['p50', 'p95', 'p99']) {
  line(
    `TOTAL ${m}`,
    a.aggregate[m].mean,
    b.aggregate[m].mean,
    a.aggregate[m].std,
    b.aggregate[m].std,
    true
  );
}
line(
  'TOTAL rps',
  a.aggregate.rps.mean,
  b.aggregate.rps.mean,
  a.aggregate.rps.std,
  b.aggregate.rps.std,
  false
);
for (const name of Object.keys(a.byScenario)) {
  if (!b.byScenario[name]) continue;
  const x = a.byScenario[name];
  const y = b.byScenario[name];
  line(`${name} p95`, x.p95_mean, y.p95_mean, x.p95_std, y.p95_std, true);
}
