#!/usr/bin/env node
'use strict';
// Топ self-time функцій із .cpuprofile + розбивка по категоріях.
// node scripts/perf/summarize-prof.js reports/prof
const fs = require('node:fs');
const path = require('node:path');

const target = process.argv[2] || 'reports/prof';
const files = fs.statSync(target).isDirectory()
  ? fs
      .readdirSync(target)
      .filter((f) => f.endsWith('.cpuprofile'))
      .map((f) => path.join(target, f))
  : [target];
if (!files.length) {
  console.error('немає .cpuprofile (процес мав завершитись через process.exit)');
  process.exit(1);
}

for (const file of files) {
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  const nodes = new Map(p.nodes.map((n) => [n.id, n]));
  const self = new Map();
  let total = 0;
  p.samples.forEach((id, i) => {
    const dt = p.timeDeltas[i] || 0;
    self.set(id, (self.get(id) || 0) + dt);
    total += dt;
  });
  const byFn = new Map();
  const cat = { app: 0, node_modules: 0, 'node:internal': 0, '(idle)': 0, '(gc)': 0, other: 0 };
  for (const [id, t] of self) {
    const cf = nodes.get(id).callFrame;
    const url = cf.url || '';
    const key = `${cf.functionName || '(anon)'} ${url.replace(/^file:\/\//, '')}:${cf.lineNumber + 1}`;
    byFn.set(key, (byFn.get(key) || 0) + t);
    if (cf.functionName === '(idle)') cat['(idle)'] += t;
    else if (cf.functionName === '(garbage collector)') cat['(gc)'] += t;
    else if (cf.functionName === '(program)' || !url) cat.other += t;
    else if (url.includes('node_modules')) cat.node_modules += t;
    else if (url.startsWith('node:')) cat['node:internal'] += t;
    else cat.app += t;
  }
  const pc = (t) => `${((t / total) * 100).toFixed(1)}%`;
  console.log(`\n== ${file} (${(total / 1e6).toFixed(1)}s вибірки)`);
  console.log('Категорії:');
  for (const [k, v] of Object.entries(cat)) console.log(`  ${k.padEnd(14)} ${pc(v)}`);
  console.log('Топ-15 self-time (без idle):');
  [...byFn]
    .filter(([k]) => !k.startsWith('(idle)'))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .forEach(([k, v]) => console.log(`  ${pc(v).padStart(6)}  ${k}`));
}
