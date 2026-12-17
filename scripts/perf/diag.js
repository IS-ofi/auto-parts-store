'use strict';
// Preload-діагностика без змін у коді застосунку (див. profile.js):
//   node --require ./scripts/perf/diag.js server/server.js
// Раз/с: CPU% процесу, RSS/heap, затримка event loop. Повідомлення 'dump' по IPC -> JSON і вихід
// (вихід потрібен, щоб --cpu-prof записав .cpuprofile).
const fs = require('node:fs');
const path = require('node:path');
const { setInterval } = require('node:timers');
const { monitorEventLoopDelay } = require('node:perf_hooks');

const OUT = process.env.DIAG_OUT || 'reports/diag.json';
const hist = monitorEventLoopDelay({ resolution: 10 });
hist.enable();
let lastCpu = process.cpuUsage();
let lastT = process.hrtime.bigint();
const samples = [];

setInterval(() => {
  const now = process.hrtime.bigint();
  const cu = process.cpuUsage(lastCpu);
  const mem = process.memoryUsage();
  samples.push({
    t: Date.now(),
    cpuPct: ((cu.user + cu.system) / (Number(now - lastT) / 1000)) * 100,
    rssMB: mem.rss / 1048576,
    heapMB: mem.heapUsed / 1048576,
    elP99ms: hist.percentile(99) / 1e6,
    elMaxMs: hist.max / 1e6,
  });
  hist.reset();
  lastCpu = process.cpuUsage();
  lastT = now;
}, 1000).unref();

const r = (x) => Math.round(x * 100) / 100;
const max = (k) => samples.reduce((m, x) => Math.max(m, x[k]), 0);

function dump() {
  const busy = samples.filter((s) => s.cpuPct > 5); // секунди під навантаженням
  const avg = (k) => busy.reduce((s, x) => s + x[k], 0) / (busy.length || 1);
  const summary = {
    activeSeconds: busy.length,
    cpuPct_avg_active: r(avg('cpuPct')),
    cpuPct_max: r(max('cpuPct')),
    rssMB_max: r(max('rssMB')),
    heapMB_max: r(max('heapMB')),
    eventLoopP99ms_avg_active: r(avg('elP99ms')),
    eventLoopMaxMs: r(max('elMaxMs')),
    reading:
      'cpuPct≈100 + висока затримка event loop => CPU-bound; ' +
      'низький cpuPct при високому p95 => очікування (БД/мережа/пул)',
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ summary, samples }, null, 2) + '\n');
}

process.on('message', (msg) => {
  if (msg === 'dump') {
    dump();
    process.exit(0);
  }
});
