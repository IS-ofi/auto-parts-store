#!/usr/bin/env node
'use strict';
// Навантажувальний тест без залежностей (closed-loop, keep-alive).
// npm run load -- --label=baseline --runs=5 --duration=30 --concurrency=20
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, '').split('=');
    return [k, v.length ? v.join('=') : 'true'];
  })
);
const BASE = new URL(args.base || process.env.BASE_URL || 'http://localhost:3000');
const SCENARIOS_FILE = path.resolve(args.scenarios || 'scripts/perf/scenarios.js');
const CONC = Number(args.concurrency || 20);
const DURATION = Number(args.duration || 30); // секунд на прогін
const WARMUP = Number(args.warmup || 5); // секунд; результати відкидаються
const RUNS = Number(args.runs || 5); // повтори -> розкид
const OUT = args.out || `reports/load-${args.label || 'baseline'}.json`;
const lib = BASE.protocol === 'https:' ? https : http;
const agent = new lib.Agent({ keepAlive: true, maxSockets: CONC });

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
// шаблони в рядках: {int:1:50}, {pick:a|b|c}, {uuid}
const fill = (s) =>
  s
    .replace(/\{int:(\d+):(\d+)\}/g, (_, a, b) => rnd(Number(a), Number(b)))
    .replace(/\{pick:([^}]+)\}/g, (_, l) => {
      const p = l.split('|');
      return p[rnd(0, p.length - 1)];
    })
    .replace(/\{uuid\}/g, () => crypto.randomUUID());
const resolve = (v) => (typeof v === 'function' ? v() : v);

function request(sc) {
  return new Promise((resolveReq) => {
    const payload = sc.body === undefined ? null : fill(JSON.stringify(resolve(sc.body)));
    const headers = {};
    for (const [k, v] of Object.entries(sc.headers || {})) headers[k] = fill(String(v));
    if (payload) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(payload);
    }
    const t0 = performance.now();
    const req = lib.request(
      {
        agent,
        hostname: BASE.hostname,
        port: BASE.port,
        method: sc.method || 'GET',
        path: fill(sc.path),
        headers,
      },
      (res) => {
        res.resume();
        res.on('end', () =>
          resolveReq({
            ms: performance.now() - t0,
            ok: res.statusCode < 400,
            status: res.statusCode,
          })
        );
      }
    );
    req.on('error', () => resolveReq({ ms: performance.now() - t0, ok: false, status: 0 }));
    if (payload) req.write(payload);
    req.end();
  });
}

const pct = (sorted, p) =>
  sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]
    : null;
const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const std = (a) => {
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
};
const r2 = (x) => (x === null || x === undefined ? null : Math.round(x * 100) / 100);

function summarize(lat, errors, seconds) {
  const s = [...lat].sort((a, b) => a - b);
  return {
    count: s.length,
    errors,
    rps: r2(s.length / seconds),
    mean: r2(mean(s)),
    p50: r2(pct(s, 50)),
    p95: r2(pct(s, 95)),
    p99: r2(pct(s, 99)),
    max: r2(s.length ? s[s.length - 1] : null),
  };
}

async function getJson(p) {
  const res = await fetch(new URL(p, BASE));
  return res.json();
}

async function loadScenarios() {
  const mod = require(SCENARIOS_FILE);
  return typeof mod === 'function' ? mod({ getJson }) : mod;
}

async function oneRun(scenarios, seconds) {
  const totalW = scenarios.reduce((s, x) => s + (x.weight || 1), 0);
  const pick = () => {
    let r = Math.random() * totalW;
    for (const s of scenarios) {
      r -= s.weight || 1;
      if (r <= 0) return s;
    }
    return scenarios[0];
  };
  const per = Object.fromEntries(scenarios.map((s) => [s.name, { lat: [], err: 0, statuses: {} }]));
  const all = [];
  let errors = 0;
  const end = performance.now() + seconds * 1000;
  async function worker() {
    while (performance.now() < end) {
      const sc = pick();
      const r = await request(sc);
      const bucket = per[sc.name];
      bucket.statuses[r.status] = (bucket.statuses[r.status] || 0) + 1;
      if (r.ok) {
        bucket.lat.push(r.ms);
        all.push(r.ms);
      } else {
        bucket.err++;
        errors++;
      }
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  return {
    total: summarize(all, errors, seconds),
    scenarios: Object.fromEntries(
      Object.entries(per).map(([k, v]) => [
        k,
        { ...summarize(v.lat, v.err, seconds), statuses: v.statuses },
      ])
    ),
  };
}

(async () => {
  let sha = 'unknown';
  try {
    sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    // не git-репозиторій — sha лишається 'unknown'
  }
  const scenarios = await loadScenarios();
  if (WARMUP > 0) {
    console.log(`warmup ${WARMUP}s (відкидається)…`);
    await oneRun(scenarios, WARMUP);
  }
  const runs = [];
  for (let i = 1; i <= RUNS; i++) {
    const r = await oneRun(scenarios, DURATION);
    runs.push(r);
    console.log(
      `run ${i}/${RUNS}: p50=${r.total.p50} p95=${r.total.p95} p99=${r.total.p99} ` +
        `rps=${r.total.rps} err=${r.total.errors}`
    );
  }
  const agg = {};
  for (const m of ['p50', 'p95', 'p99', 'rps']) {
    const v = runs.map((r) => r.total[m]);
    agg[m] = {
      mean: r2(mean(v)),
      std: r2(std(v)),
      min: r2(Math.min(...v)),
      max: r2(Math.max(...v)),
    };
  }
  const byScenario = {};
  for (const sc of scenarios) {
    const g = (m) => runs.map((r) => r.scenarios[sc.name][m]);
    byScenario[sc.name] = {
      p50_mean: r2(mean(g('p50'))),
      p95_mean: r2(mean(g('p95'))),
      p95_std: r2(std(g('p95'))),
      p99_mean: r2(mean(g('p99'))),
      rps_mean: r2(mean(g('rps'))),
      errors_total: g('errors').reduce((s, x) => s + x, 0),
    };
  }
  const report = {
    meta: {
      date: new Date().toISOString(),
      sha,
      node: process.version,
      base: BASE.href,
      concurrency: CONC,
      duration_s: DURATION,
      warmup_s: WARMUP,
      runs: RUNS,
      model: 'closed-loop (можливий coordinated omission)',
    },
    aggregate: agg,
    byScenario,
    runs,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const bad = runs.filter(
    (r) => r.total.count === 0 || r.total.errors / (r.total.count + r.total.errors) > 0.01
  );
  if (bad.length) {
    console.error(`✗ недійсний прогін: ${bad.length} з ${RUNS} порожні або з >1% помилок`);
    process.exit(1);
  }
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
  console.log('\nAGGREGATE (mean ± std по прогонах)');
  for (const [k, v] of Object.entries(agg)) {
    console.log(`  ${k}: ${v.mean} ± ${v.std} (min ${v.min}, max ${v.max})`);
  }
  console.log('\nBY SCENARIO (p95 mean ± std, ms)');
  for (const [k, v] of Object.entries(byScenario)) {
    console.log(
      `  ${k}: ${v.p95_mean} ± ${v.p95_std}  p99=${v.p99_mean}  rps=${v.rps_mean}  err=${v.errors_total}`
    );
  }
  console.log(`\nзвіт: ${OUT}`);
  agent.destroy();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
