#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, lstatSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { productRoot, takeRoot, REPOSITORY_ROOT } from './absorbed-sources.mjs';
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
  for (const name of ['LICENSE', 'LICENSE-MIT', 'LICENSE-AGPL-3.0', 'NOTICE']) {
    cpSync(fileURLToPath(new URL('../' + name, import.meta.url)), join(app, name));
  }
  writeFileSync(join(app, 'OPENALGO_LICENSE.txt'), [
    'OpenLVPA license notice',
    'OpenLVPA main body: MIT License (see LICENSE-MIT in this directory).',
    'OpenAlgo parts (upstream OpenAlgo and OpenLVPA OpenAlgo customizations): AGPL-3.0-only, no additional terms (see LICENSE-AGPL-3.0 and NOTICE in this directory).',
    'Upstream OpenAlgo source: https://github.com/marketcalls/openalgo',
    'OpenLVPA corresponding source (all synthesis patches, MiniApp customization source and build scripts): https://github.com/1688mengdie/openlvpa',
    '',
  ].join('\n'), 'utf8');
  const seedBrokers = fileURLToPath(new URL('../crates/seams/edge/assets/openalgo/brokers', import.meta.url));
  for (const name of readdirSync(seedBrokers)) {
    cpSync(join(seedBrokers, name), join(app, 'broker', name), { recursive: true });
  }
  patchOpenAlgoNativeDataRoutes(app);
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
  landMiniAppDocs(app);
}

function collectMiniAppDocs() {
  const docs = {};
  for (const name of ['README.md', 'README.zh-CN.md', 'README.en.md', 'INSTALL.md', 'DISCLAIMER.md', 'CHANGELOG.md', 'LICENSE', 'LICENSE-MIT', 'LICENSE-AGPL-3.0', 'NOTICE']) {
    const from = join(REPOSITORY_ROOT, name);
    if (existsSync(from)) docs[name] = readFileSync(from, 'utf8');
  }
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const at = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'releasing') walk(at);
      } else if (entry.name.endsWith('.md')) {
        const key = at.slice(REPOSITORY_ROOT.length + 1).split('\\').join('/');
        docs[key] = readFileSync(at, 'utf8');
      }
    }
  };
  const docsDir = join(REPOSITORY_ROOT, 'docs');
  if (existsSync(docsDir)) walk(docsDir);
  return docs;
}

function landMiniAppDocs(app) {
  const docs = collectMiniAppDocs();
  const targetRoot = join(app, 'docs');
  for (const [key, content] of Object.entries(docs)) {
    const rel = key.startsWith('docs/') ? key.slice(5) : key;
    const to = join(targetRoot, rel);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, content, 'utf8');
  }
}

function patchOpenAlgoNativeDataRoutes(app) {
  const replaceOnce = (file, from, to) => {
    const p = join(app, file);
    const raw = readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
    if (raw.indexOf(from) === -1 || raw.indexOf(from) !== raw.lastIndexOf(from)) {
      throw new Error(`patch target not unique in ${file}: ${from}`);
    }
    writeFileSync(p, raw.replace(from, to), 'utf8');
  };
  const insertInFunction = (file, defName, anchor, insertText, argsExpr) => {
    const p = join(app, file);
    const raw = readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
    const defIdx = raw.indexOf(defName);
    if (defIdx === -1) throw new Error(`function not found: ${defName}`);
    const at = raw.indexOf(anchor, defIdx);
    if (at === -1) throw new Error(`anchor not found after ${defName}`);
    const next = raw.slice(0, at) + insertText(argsExpr) + raw.slice(at);
    writeFileSync(p, next, 'utf8');
  };

  cpSync(
    fileURLToPath(new URL('../crates/seams/edge/assets/openalgo/services/lvpa_data_route.py', import.meta.url)),
    join(app, 'services', 'lvpa_data_route.py'),
  );

  replaceOnce(
    'utils/constants.py',
    '    EXCHANGE_CRYPTO,\n]',
    '    EXCHANGE_CRYPTO,\n    "SH", "SZ", "BJ", "SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX",\n]',
  );
  const importAnchor = '    broker_module = import_broker_module(broker)\n';
  const routeInsert = (argsExpr) =>
    `    from services.lvpa_data_route import resolve_data_route\n    broker, auth_token = resolve_data_route(${argsExpr})\n`;
  replaceOnce(
    'utils/constants.py',
    '    "D",\n    "W",\n    "M",\n    "Q",\n    "Y",\n]',
    '    "D",\n    "W",\n    "M",\n    "Q",\n    "Y",\n    "aggTrades",\n]',
  );
  insertInFunction(
    'services/history_service.py',
    'def get_history_with_auth(',
    importAnchor,
    () =>
      '    from services.lvpa_data_route import resolve_data_route\n' +
      '    if interval == "aggTrades":\n' +
      '        broker, auth_token = "cnhistory", (auth_token or "cnhistory")\n' +
      '    else:\n' +
      '        broker, auth_token = resolve_data_route(broker, symbol, exchange, auth_token)\n',
    'broker, symbol, exchange, auth_token',
  );
  insertInFunction('services/quotes_service.py', 'def get_quotes_with_auth(', importAnchor, routeInsert, 'broker, symbol, exchange, auth_token');
  insertInFunction('services/quotes_service.py', 'def get_multiquotes_with_auth(', importAnchor, routeInsert, 'broker, valid_symbols[0].get("symbol", ""), valid_symbols[0].get("exchange", ""), auth_token');
  insertInFunction('services/depth_service.py', 'def get_depth_with_auth(', importAnchor, routeInsert, 'broker, symbol, exchange, auth_token');
  replaceOnce(
    'blueprints/broker_credentials.py',
    '    return jsonify({"status": "success", "data": capabilities})',
    [
      '    from utils.plugin_loader import _broker_capabilities',
      '    extra_exchanges = []',
      '    for cap in _broker_capabilities.values():',
      '        for ex in cap.get("supported_exchanges", []):',
      '            if ex not in extra_exchanges:',
      '                extra_exchanges.append(ex)',
      '    merged = list(dict.fromkeys(list(capabilities.get("supported_exchanges", [])) + extra_exchanges))',
      '    return jsonify({"status": "success", "data": {**capabilities, "supported_exchanges": merged}})',
    ].join('\n'),
  );
  replaceOnce(
    'frontend/src/hooks/useSupportedExchanges.ts',
    "const FNO_CODES = new Set(['NFO', 'BFO', 'MCX', 'CDS', 'BCD', 'NCO', 'NCDEX', 'CRYPTO'])",
    "const FNO_CODES = new Set(['NFO', 'BFO', 'MCX', 'CDS', 'BCD', 'NCO', 'NCDEX', 'CRYPTO', 'SHFE', 'DCE', 'CZCE', 'CFFEX', 'INE', 'GFEX'])",
  );
  replaceOnce(
    'frontend/src/hooks/useSupportedExchanges.ts',
    "const FALLBACK_EXCHANGES = ['NSE', 'BSE', 'NFO', 'BFO', 'CDS', 'MCX', 'CRYPTO']",
    "const FALLBACK_EXCHANGES = ['NSE', 'BSE', 'NFO', 'BFO', 'CDS', 'MCX', 'CRYPTO', 'SH', 'SZ', 'SHFE', 'DCE', 'CZCE', 'CFFEX']",
  );
}

function writeSeedStamp(roots, outFile) {
  const hasher = createHash('sha256');
  for (const { label, dir } of roots) {
    hasher.update(label + '\n');
    const walk = (current) => {
      const entries = readdirSync(current, { withFileTypes: true })
        .filter((e) => e.name !== '__pycache__' && e.name !== 'seed-stamp.json' && !e.name.endsWith('.pyc'))
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      for (const entry of entries) {
        const at = join(current, entry.name);
        if (entry.isDirectory()) walk(at);
        else if (entry.isFile()) {
          hasher.update(label + '/' + at.slice(dir.length + 1).split('\\').join('/') + '\0');
          hasher.update(readFileSync(at));
        }
      }
    };
    walk(dir);
  }
  writeFileSync(outFile, JSON.stringify({ stamp: hasher.digest('hex') }) + '\n', 'utf8');
}

export function inlineOpenAlgoMiniAppBundle() {
  const payloadRoot = join(productRoot(), 'resources', 'miniapps', 'openalgo');
  const dist = join(payloadRoot, 'app', 'frontend', 'miniapp-dist');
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
  writeSeedStamp([
    { label: 'bundle-assets', dir: assetsDir },
    { label: 'app', dir: join(payloadRoot, 'app') },
  ], join(assetsDir, 'seed-stamp.json'));
}
