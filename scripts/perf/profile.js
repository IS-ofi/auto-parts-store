#!/usr/bin/env node
'use strict';
// npm run profile -- --label=baseline [--static] [--duration=20] [--concurrency=20]
// Піднімає server/server.js з --cpu-prof + diag.js, жене навантаження, зупиняє, друкує підсумок.
// --static = in-memory режим застосунку (без Mongo): відокремлює CPU застосунку від очікування БД.
const { fork, spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const a = argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.split('=').slice(1).join('=') : def;
};
const label = opt('label', 'baseline');
const duration = opt('duration', '20');
const conc = opt('concurrency', '20');
const runs = opt('runs', '3');
const port = process.env.PORT || '3000';
const base = `http://localhost:${port}`;
const serverArgs = argv.includes('--static') ? ['--static'] : [];
const profDir = path.resolve('reports/prof');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ping() {
  return new Promise((resolve) => {
    const req = http.get(base, (res) => {
      res.resume();
      resolve(true);
    });
    req.on('error', () => resolve(false));
  });
}

(async () => {
  fs.rmSync(profDir, { recursive: true, force: true });
  fs.mkdirSync('reports', { recursive: true });
  // stdout сервера (рядки логера) пишемо у файл: як у проді, а не в термінал, що спотворив би час.
  const logFd = fs.openSync(`reports/server-${label}.log`, 'w');
  const child = fork('server/server.js', serverArgs, {
    stdio: ['ignore', logFd, logFd, 'ipc'],
    env: { ...process.env, PORT: port, DIAG_OUT: `reports/diag-${label}.json` },
    execArgv: ['--cpu-prof', `--cpu-prof-dir=${profDir}`, '--require', './scripts/perf/diag.js'],
  });
  const exited = new Promise((resolve) => child.on('exit', resolve));
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    ready = await ping();
    if (!ready) await sleep(500);
  }
  if (!ready) {
    child.kill();
    console.error('сервер не піднявся за 30 с');
    process.exit(1);
  }

  // Статистика БД паралельно з навантаженням (ігнорується, якщо Mongo недоступна/--static).
  const seconds = String(5 + Number(runs) * Number(duration) + 5);
  const sampler = serverArgs.length
    ? null
    : spawn(
        process.execPath,
        [
          'scripts/perf/mongo-sample.js',
          `--seconds=${seconds}`,
          `--out=reports/mongo-${label}.json`,
        ],
        {
          stdio: 'inherit',
        }
      );

  const load = spawnSync(
    process.execPath,
    [
      'scripts/perf/load.js',
      `--base=${base}`,
      `--label=profile-${label}`,
      `--runs=${runs}`,
      `--duration=${duration}`,
      `--concurrency=${conc}`,
    ],
    {
      stdio: 'inherit',
      // memory-seed має мало залишків: замовлення дали б лише 409
      env: {
        ...process.env,
        PERF_SKIP: process.env.PERF_SKIP ?? (serverArgs.length ? 'order-place' : ''),
      },
    }
  );
  if (sampler) sampler.kill();
  child.send('dump');
  await Promise.race([exited, sleep(10000)]);
  if (child.exitCode === null) child.kill();

  const text = spawnSync(process.execPath, ['scripts/perf/summarize-prof.js', profDir], {
    encoding: 'utf8',
  }).stdout;
  fs.writeFileSync(`reports/profile-${label}.txt`, text);
  console.log(text);
  try {
    const d = JSON.parse(fs.readFileSync(`reports/diag-${label}.json`, 'utf8'));
    console.log('DIAG', JSON.stringify(d.summary, null, 2));
  } catch {
    console.error('diag не записано');
  }
  process.exit(load.status || 0);
})();
