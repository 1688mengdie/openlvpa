#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, lstatSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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
  const key = /^[ \t]*(?:export[ \t]+)?VALID_BROKERS[ \t]*=.*$/m;
  const m = text.match(/^[ \t]*(?:export[ \t]+)?VALID_BROKERS[ \t]*=[ \t]*['"]?([^'"\r\n]*)/m);
  const brokers = (m ? m[1] : '').split(',').map((b) => b.trim().toLowerCase()).filter(Boolean);
  for (const name of CUSTOM_BROKERS) if (!brokers.includes(name)) brokers.push(name);
  const line = `VALID_BROKERS = '${brokers.join(',')}'`;
  return key.test(text) ? text.replace(key, () => line) : text.trimEnd() + '\n' + line + '\n';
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

export const PUBLIC_KEYLESS_BROKERS = ['baostock', 'binance', 'bybit', 'cnhistory', 'cnquotes', 'moex', 'okx', 'pytdx', 'stooq', 'yfinance'];

export function patchOpenAlgoKeylessBrokers(app) {
  const names = {
    baostock: 'BaoStock A-Shares', binance: 'Binance Crypto', bybit: 'Bybit Crypto',
    cnhistory: 'CN History', cnquotes: 'CN Quotes', moex: 'MOEX Russia',
    okx: 'OKX Crypto', pytdx: 'TongDaXin (TDX)', stooq: 'Stooq Daily', yfinance: 'Yahoo Finance',
  };
  const keylessTuple = `(${PUBLIC_KEYLESS_BROKERS.map((b) => `'${b}'`).join(', ')})`;
  const patch = (rel, from, to) => {
    const path = join(app, rel);
    const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    if (text.split(from).length !== 2) throw new Error(`keyless anchor mismatch in ${rel}: ${from.slice(0, 60)}`);
    writeFileSync(path, text.replace(from, () => to), 'utf8');
  };
  const guideEntries = PUBLIC_KEYLESS_BROKERS.map((b) =>
    `    '${b}': {'name': '${names[b]}', 'sign_in': 'redirect', 'fields': (), 'banner': 'Public market-data source. Click Login to verify connectivity and open a session; no API key required.', 'redirect_hint': ''},`
  ).join('\n');
  patch('utils/broker_setup_guide.py', 'GUIDES = {', `GUIDES = {\n${guideEntries}`);
  patch(
    'utils/broker_keys.py',
    '    stored = get_broker_keys(broker)\n    if stored is None or not stored.api_key:\n        return None',
    `    stored = get_broker_keys(broker)\n    if stored is None or not stored.api_key:\n        if broker in ${keylessTuple}:\n            return BrokerKeys(broker=broker, source="saved", api_key="", api_secret="", api_key_market="", api_secret_market="", redirect_url=default_redirect_url(broker))\n        return None`,
  );
  patch(
    'blueprints/broker_config.py',
    '    configured = bool(values.get("api_key"))',
    `    configured = bool(values.get("api_key")) or broker in ${keylessTuple}`,
  );
}

const MCP_SERVER_PATCHES = [
  ['api(api_key=api_key, host=host)', 'api(api_key=api_key, host=host, timeout=10.0)'],
  ['mcp = FastMCP("openalgo")', 'mcp = FastMCP("openalgo", log_level="ERROR")'],
  [
    '            result = fn(*args, **kwargs)\n            if not TRUST_ENVELOPE_ENABLED:\n                return result\n            return _envelope(name, risk, result)',
    '            try:\n                result = fn(*args, **kwargs)\n            except Exception as exc:\n                return _error(f"{name} failed: {exc}")\n            if not TRUST_ENVELOPE_ENABLED:\n                return result\n            return _envelope(name, risk, result)',
  ],
];

export function patchOpenAlgoMcpServer(source) {
  let out = source.replace(/\r\n/g, '\n');
  for (const [from, to] of MCP_SERVER_PATCHES) {
    if (out.split(from).length !== 2) throw new Error(`mcpserver.py anchor mismatch: ${from.slice(0, 60)}`);
    out = out.replace(from, to);
  }
  return out;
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
  patchOpenAlgoKeylessBrokers(app);
  const mcpPath = join(app, 'mcp', 'mcpserver.py');
  writeFileSync(mcpPath, patchOpenAlgoMcpServer(readFileSync(mcpPath, 'utf8')), 'utf8');
  const seedBrokers = fileURLToPath(new URL('../crates/seams/edge/assets/openalgo/brokers', import.meta.url));
  const exchanges = new Set();
  for (const name of readdirSync(seedBrokers)) {
    cpSync(join(seedBrokers, name), join(app, 'broker', name), { recursive: true });
    const metaPath = join(seedBrokers, name, 'plugin.json');
    if (existsSync(metaPath)) {
      for (const ex of JSON.parse(readFileSync(metaPath, 'utf8')).supported_exchanges || []) exchanges.add(ex);
    }
  }
  const fno = ['SHFE', 'DCE', 'CZCE', 'CFFEX', 'GFEX', 'INE'].filter((ex) => exchanges.has(ex));
  const pyTuple = (items) => `(${items.map((x) => `'${x}'`).join(', ')}${items.length === 1 ? ',' : ''})`;
  const constantsPath = join(app, 'utils', 'constants.py');
  writeFileSync(constantsPath, readFileSync(constantsPath, 'utf8').trimEnd() + `

for _lvpa_ex in ${pyTuple([...exchanges])}:
    if _lvpa_ex not in VALID_EXCHANGES:
        VALID_EXCHANGES.append(_lvpa_ex)
FNO_EXCHANGES.update(${pyTuple(fno)})
`, 'utf8');
  run('uv', ['pip', 'install', '--python', join(root, 'python', 'python.exe'), '--target', join(app, 'tqdeps'), '--no-deps', 'tqsdk==3.10.6', 'tqsdk_ctpse==1.2.1', 'tqsdk_sm==1.0.5', 'sgqlc==19', 'shinny_structlog==0.0.4'], source, environment);
  stripPythonCaches(join(app, 'tqdeps'));
  run('uv', ['pip', 'install', '--python', join(root, 'python', 'python.exe'), '--target', join(app, 'gmdeps'), '--no-deps', 'gm==3.0.185'], source, environment);
  stripPythonCaches(join(app, 'gmdeps'));
  run('uv', ['pip', 'install', '--allow-insecure-host', 'pypi.org', '--allow-insecure-host', 'files.pythonhosted.org', '--python', join(root, 'python', 'python.exe'), '--target', join(app, 'bsdeps'), '--no-deps', 'baostock==0.9.4'], source, environment);
  stripPythonCaches(join(app, 'bsdeps'));
  run('uv', ['pip', 'install', '--allow-insecure-host', 'pypi.org', '--allow-insecure-host', 'files.pythonhosted.org', '--python', join(root, 'python', 'python.exe'), '--target', join(app, 'tdxdeps'), '--no-deps', 'pytdx==1.72'], source, environment);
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
  writeFileSync(uiPath, readFileSync(uiPath, 'utf8') + '\n;\n' + js + '\n', 'utf8');
}
