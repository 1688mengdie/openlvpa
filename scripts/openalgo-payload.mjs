#!/usr/bin/env node

import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, lstatSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { productRoot, takeRoot } from './absorbed-sources.mjs';
import { run } from './target-dir.mjs';
import { buildOpenAlgoMiniAppBundle } from './openalgo-miniapp.mjs';

function stripPythonCaches(dir) {
  for (const name of readdirSync(dir)) {
    const at = join(dir, name);
    const st = lstatSync(at);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) {
      if (name === '__pycache__') {
        rmSync(at, { recursive: true, force: true });
      } else {
        stripPythonCaches(at);
      }
    } else if (name.endsWith('.pyc')) {
      rmSync(at, { force: true });
    }
  }
}

export const CUSTOM_BROKERS = ['cnhistory', 'cnquotes', 'cntqsdk', 'cngm', 'yfinance', 'okx', 'binance', 'bybit', 'stooq', 'baostock', 'pytdx', 'tushare', 'finnhub', 'twelvedata', 'moex'];

export function mergeEnvText(text) {
  const body = text.split(/\r?\n/).filter((line) => !/^[ \t]*(?:export[ \t]+)?FLASK_PORT[ \t]*=/.test(line)).join('\n');
  const key = /^[ \t]*(?:export[ \t]+)?VALID_BROKERS[ \t]*=.*$/m;
  const m = body.match(/^[ \t]*(?:export[ \t]+)?VALID_BROKERS[ \t]*=[ \t]*['"]?([^'"\r\n]*)/m);
  const brokers = (m ? m[1] : '').split(',').map((b) => b.trim().toLowerCase()).filter(Boolean);
  for (const name of CUSTOM_BROKERS) if (!brokers.includes(name)) brokers.push(name);
  const line = `VALID_BROKERS = '${brokers.join(',')}'`;
  return key.test(body) ? body.replace(key, () => line) : body.trimEnd() + '\n' + line + '\n';
}

export function installOpenAlgoDependencies(project, environment) {
  const source = takeRoot(project);
  const root = join(productRoot(), 'resources', 'miniapps', 'openalgo');
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const pythonDir = join(root, 'python');
  run('uv', ['python', 'install', '3.12', '--install-dir', pythonDir, '--no-bin'], source, environment);
  const home = readdirSync(pythonDir).find((name) => {
    const st = lstatSync(join(pythonDir, name));
    return name.startsWith('cpython-') && st.isDirectory() && !st.isSymbolicLink();
  });
  const pyExe = join(pythonDir, home, 'python.exe');
  run('uv', ['pip', 'install', '--python', pyExe, '--break-system-packages', '.'], source, environment);
  for (const name of readdirSync(pythonDir)) {
    const at = join(pythonDir, name);
    if (lstatSync(at).isSymbolicLink()) {
      try { unlinkSync(at); } catch { rmdirSync(at); }
    }
  }
  for (const name of readdirSync(join(pythonDir, home))) {
    renameSync(join(pythonDir, home, name), join(pythonDir, name));
  }
  rmdirSync(join(pythonDir, home));
  stripPythonCaches(pythonDir);
  for (const extra of ['test', 'idlelib', 'turtledemo', 'ensurepip']) {
    rmSync(join(pythonDir, 'Lib', extra), { recursive: true, force: true });
  }
  writeFileSync(join(root, 'python-path.txt'), 'python/python.exe', 'utf8');
}

export function buildOpenAlgoRuntime(project, environment) {
  const source = takeRoot(project);
  const root = join(productRoot(), 'resources', 'miniapps', 'openalgo');
  const app = join(root, 'app');
  cpSync(source, app, {
    recursive: true,
    filter: (from) => !/(^|[\\/])(\.git|\.github|\.venv|node_modules|__pycache__|\.env)([\\/]|$)/.test(from) && !lstatSync(from).isSymbolicLink(),
  });
  writeFileSync(join(app, '.env'), mergeEnvText(readFileSync(join(app, '.sample.env'), 'utf8')), 'utf8');
  const seedBrokers = fileURLToPath(new URL('../crates/seams/edge/assets/openalgo/brokers', import.meta.url));
  for (const name of readdirSync(seedBrokers)) {
    cpSync(join(seedBrokers, name), join(app, 'broker', name), { recursive: true });
  }
  run('uv', ['pip', 'install', '--python', join(root, 'python', 'python.exe'), '--target', join(app, 'tqdeps'), '--no-deps', 'tqsdk==3.10.6', 'tqsdk_ctpse==1.2.1', 'tqsdk_sm==1.0.5', 'sgqlc==19', 'shinny_structlog==0.0.4'], source, environment);
  stripPythonCaches(join(app, 'tqdeps'));
  run('uv', ['pip', 'install', '--python', join(root, 'python', 'python.exe'), '--target', join(app, 'gmdeps'), '--no-deps', 'gm==3.0.185'], source, environment);
  stripPythonCaches(join(app, 'gmdeps'));
  run('uv', ['pip', 'install', '--python', join(root, 'python', 'python.exe'), '--target', join(app, 'bsdeps'), '--no-deps', 'baostock==0.9.4'], source, environment);
  stripPythonCaches(join(app, 'bsdeps'));
  run('uv', ['pip', 'install', '--python', join(root, 'python', 'python.exe'), '--target', join(app, 'tdxdeps'), '--no-deps', 'pytdx==1.72'], source, environment);
  stripPythonCaches(join(app, 'tdxdeps'));
  const frontend = join(app, 'frontend');
  const env = { ...environment, OPENUI_TELEMETRY_DISABLED: '1' };
  try {
    run('npm', ['ci'], frontend, env);
    run('npm', ['run', 'build'], frontend, env);
    buildOpenAlgoMiniAppBundle(frontend, env);
  } finally {
    rmSync(join(frontend, 'node_modules'), { recursive: true, force: true });
  }
}

export function inlineOpenAlgoMiniAppBundle() {
  const dist = join(productRoot(), 'resources', 'miniapps', 'openalgo', 'app', 'frontend', 'miniapp-dist');
  const assetsDir = join(productRoot(), 'src', 'crates', 'contracts', 'product-domains', 'src', 'miniapp', 'builtin', 'assets', 'openalgo');
  const css = readFileSync(join(dist, 'app.css'), 'utf8');
  const js = readFileSync(join(dist, 'entry.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
  const stylePath = join(assetsDir, 'style.css');
  writeFileSync(stylePath, readFileSync(stylePath, 'utf8') + '\n' + css + '\n', 'utf8');
  const uiPath = join(assetsDir, 'ui.js');
  const bundle = readFileSync(uiPath, 'utf8') + '\n;(() => {\n' + js + '\n})();\n';
  const checkDir = mkdtempSync(join(tmpdir(), 'lvpa-check-'));
  try {
    const checkFile = join(checkDir, 'bundle.mjs');
    writeFileSync(checkFile, bundle, 'utf8');
    execFileSync(process.execPath, ['--check', checkFile], { stdio: 'pipe' });
  } finally {
    rmSync(checkDir, { recursive: true, force: true });
  }
  writeFileSync(uiPath, bundle, 'utf8');
}
