#!/usr/bin/env node
'use strict';
// Архітектурна перевірка: ядро бібліотеки (src/, без __tests__) не має жодних реалізацій:
// ні bare-імпортів (mongodb тощо), ні node:http/fs/net, ні process.env, ні виходу за межі src/.
// node scripts/check-lib-deps.js packages/catalog
const fs = require('node:fs');
const path = require('node:path');

const pkg = path.resolve(process.argv[2] || 'packages/catalog');
const root = path.join(pkg, 'src');
const IMPORT = /(?:from\s+|require\()\s*['"]([^'"]+)['"]/g;
const BAD_NODE = /^node:(http|https|fs|net|child_process|worker_threads)$/;
let bad = 0;
const fail = (file, msg) => {
  console.error(`✗ ${path.relative(process.cwd(), file)}: ${msg}`);
  bad++;
};

function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) {
      if (f.name !== '__tests__') walk(p);
      continue;
    }
    if (!p.endsWith('.ts')) continue;
    const src = fs.readFileSync(p, 'utf8');
    if (/process\.env/.test(src)) fail(p, 'process.env у ядрі');
    for (const m of src.matchAll(IMPORT)) {
      const spec = m[1];
      if (spec.startsWith('.')) {
        if (!path.resolve(path.dirname(p), spec).startsWith(root))
          fail(p, `вихід за межі src/: ${spec}`);
      } else if (BAD_NODE.test(spec) || !spec.startsWith('node:')) {
        fail(p, `заборонена залежність: ${spec}`);
      }
    }
  }
}
walk(root);
if (bad) process.exit(1);
console.log(`✓ ${path.relative(process.cwd(), pkg)}: ядро не залежить від реалізацій`);
