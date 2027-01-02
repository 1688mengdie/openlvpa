#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, lstatSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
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

export const CUSTOM_BROKERS = ['cngm', 'cntqsdk', 'cnhistory', 'cnquotes', 'binance', 'okx', 'bybit'];
export function mergeEnvText(text) {
  const body = text
    .split(/\r?\n/)
    .filter((line) => !/^[ \t]*(?:export[ \t]+)?(?:FLASK_PORT|REDIRECT_URL)[ \t]*=/.test(line))
    .map((line) => {
      const m = line.match(/^([ \t]*(?:export[ \t]+)?(BROKER_API_KEY|BROKER_API_SECRET|BROKER_API_KEY_MARKET|BROKER_API_SECRET_MARKET)[ \t]*=[ \t]*)(['"]?)([^'"\r\n#]*)(['"]?)([ \t]*(?:#.*)?)$/);
      if (m && m[4].trim().startsWith('YOUR_BROKER_')) return `${m[1]}''`;
      return line;
    })
    .join('\n');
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
  const overridesPath = join(root, 'uv-overrides.txt');
  writeFileSync(overridesPath, 'protobuf==6.33.5\ncachetools==7.1.7\nsetuptools==84.1.0\n', 'utf8');
  try {
    run('uv', ['pip', 'install', '--python', pyExe, '--break-system-packages', '--overrides', overridesPath, '.', 'tqsdk==3.10.6', 'gm==3.0.185'], source, {
      ...environment,
      UV_DEFAULT_INDEX: environment.UV_DEFAULT_INDEX || 'https://mirrors.aliyun.com/pypi/simple/',
      UV_INDEX: environment.UV_INDEX || 'https://pypi.org/simple/',
      UV_INDEX_STRATEGY: 'unsafe-best-match',
      UV_HTTP_TIMEOUT: '60',
      UV_HTTP_RETRIES: '5',
    });
  } finally {
    rmSync(overridesPath, { force: true });
  }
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
  for (const name of ['LICENSE-MIT', 'LICENSE-AGPL-3.0', 'NOTICE']) {
    cpSync(fileURLToPath(new URL('../' + name, import.meta.url)), join(app, name));
  }
  writeFileSync(join(app, 'OPENALGO_LICENSE.txt'), [
    'OpenLVPA license notice',
    'OpenLVPA integration package main body: MIT License (LICENSE-MIT in this directory corresponds to LICENSE in the OpenLVPA integration repository root).',
    'OpenAlgo backend and OpenLVPA OpenAlgo customizations: AGPL-3.0-only, no additional terms (see License.md and LICENSE-AGPL-3.0 in this directory, and NOTICE).',
    'Upstream OpenAlgo source: https://github.com/marketcalls/openalgo',
    'OpenLVPA corresponding source (all synthesis patches, MiniApp customization source and build scripts): https://github.com/1688mengdie/openlvpa',
    '',
  ].join('\n'), 'utf8');
  const seedBrokers = fileURLToPath(new URL('../crates/seams/edge/assets/openalgo/brokers', import.meta.url));
  for (const name of readdirSync(seedBrokers)) {
    cpSync(join(seedBrokers, name), join(app, 'broker', name), { recursive: true });
  }
  patchOpenAlgoNativeDataRoutes(app);
  const frontend = join(app, 'frontend');
  const env = { ...environment, OPENUI_TELEMETRY_DISABLED: '1' };
  try {
    run('npm', ['ci'], frontend, env);
    run('npm', ['run', 'build'], frontend, env);
    buildOpenAlgoMiniAppBundle(frontend, env);
  } finally {
    rmSync(join(frontend, 'node_modules'), { recursive: true, force: true });
  }
  const webIndex = join(frontend, 'dist', 'index.html');
  const webHtml = readFileSync(webIndex, 'utf8');
  const agplTag = '<div style="position:fixed;right:8px;bottom:4px;z-index:9999;font-size:11px;opacity:.8;background:rgba(255,255,255,.85)"><a href="https://github.com/1688mengdie/openlvpa" target="_blank" rel="noopener noreferrer">完整源码 (AGPL-3.0)</a><a href="https://github.com/1688mengdie/openlvpa/blob/main/LICENSE-AGPL-3.0" target="_blank" rel="noopener noreferrer" style="margin-left:8px">许可 (License)</a></div>';
  writeFileSync(webIndex, webHtml.includes('完整源码 (AGPL-3.0)') ? webHtml : webHtml.replace('</body>', agplTag + '</body>'), 'utf8');
  landMiniAppDocs(app);
}

function collectMiniAppDocs() {
  const docs = {};
  for (const name of ['README.md', 'README.zh-CN.md', 'README.en.md', 'INSTALL.md', 'DISCLAIMER.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CONTRIBUTING_CN.md', 'SECURITY.md', 'SECURITY_CN.md', 'CODE_OF_CONDUCT.md']) {
    const from = join(REPOSITORY_ROOT, name);
    if (existsSync(from)) docs[name] = readFileSync(from, 'utf8');
  }
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const at = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(at);
      } else if (entry.name.endsWith('.md') && (entry.name !== 'releasing.md')) {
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
    const to = join(targetRoot, key);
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
  replaceOnce(
    'utils/constants.py',
    '    EXCHANGE_CRYPTO,\n]',
    '    EXCHANGE_CRYPTO,\n    "SH", "SZ", "BJ", "SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX",\n]',
  );
  replaceOnce(
    'utils/broker_keys.py',
    '    "zerodha": "Zerodha",\n}',
    '    "zerodha": "Zerodha",\n    "cngm": "CNGM 掘金",\n    "cntqsdk": "TqSdk 天勤",\n    "cnhistory": "CNHistory",\n    "cnquotes": "CNQuotes",\n    "binance": "Binance",\n    "okx": "OKX",\n    "bybit": "Bybit"\n}',
  );
  replaceOnce(
    'utils/broker_setup_guide.py',
    '    },\n}\n\n\ndef guide(broker):',
    '    },\n    "cngm": {\n        "name": "CNGM 掘金",\n        "sign_in": "saved_keys",\n        "fields": ({"key": "api_key", "label": "GM Token", "hint": "GM token from myquant.cn. Leave blank to use the local Goldminer terminal token.", "secret": False, "required": False}, {"key": "api_secret", "label": "GM Account ID", "hint": "Optional GM account_id required for order placement; leave blank for market data only.", "secret": False, "required": False}),\n        "banner": "Signs in with the saved GM Token and optional GM Account ID, or with the local Goldminer terminal (gmterm-serv) token when left blank.",\n        "redirect_hint": "",\n    },\n    "cntqsdk": {\n        "name": "TqSdk 天勤",\n        "sign_in": "saved_keys",\n        "fields": ({"key": "api_key", "label": "TqSdk Account", "hint": "TqSdk account username (API Key slot).", "secret": False, "required": True}, {"key": "api_secret", "label": "TqSdk Password", "hint": "TqSdk account password (API Secret slot).", "secret": True, "required": True},),\n        "banner": "Sign in with your TqSdk (Kuaiqi) account and password. Uses TqAuth with TqKq simulation by default; set TQ_BROKER_ID, TQ_ACCOUNT_ID and TQ_ACCOUNT_PASSWORD in .env for TqAccount.",\n        "redirect_hint": "",\n    },\n    "cnhistory": {\n        "name": "CNHistory",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Public CNHistory market data: no broker API key or secret is required. Login checks public quote availability and opens a market-data session.",\n        "redirect_hint": "",\n    },\n    "cnquotes": {\n        "name": "CNQuotes",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Public CNQuotes market data: no broker API key or secret is required. Login checks public quote availability and opens a market-data session.",\n        "redirect_hint": "",\n    },\n    "binance": {\n        "name": "Binance",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Public Binance perpetual market data only: no API key is required. Login checks Binance public server time. This feed is read-only and does not place orders.",\n        "redirect_hint": "",\n    },\n    "okx": {\n        "name": "OKX",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Public OKX perpetual market data only: no API key is required. Login checks OKX public server time. This feed is read-only and does not place orders.",\n        "redirect_hint": "",\n    },\n    "bybit": {\n        "name": "Bybit",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Public Bybit perpetual market data only: no API key is required. Login checks Bybit public server time. This feed is read-only and does not place orders.",\n        "redirect_hint": "",\n    },\n}\n\n\ndef guide(broker):',
  );
  replaceOnce(
    'services/history_service.py',
    '        # Ensure all responses include \'oi\' field, set to 0 if not present\n        if "oi" not in df.columns:\n            df["oi"] = 0\n',
    '        if broker in ("cngm", "cntqsdk", "cnhistory", "cnquotes", "binance", "okx", "bybit"):\n            values = df["oi"].tolist() if "oi" in df.columns else [None] * len(df)\n            df["oi"] = pd.Series([None if pd.isna(v) else v for v in values], index=df.index, dtype=object)\n        elif "oi" not in df.columns:\n            df["oi"] = 0\n',
  );
  replaceOnce(
    'frontend/src/hooks/useSupportedExchanges.ts',
    'const FNO_CODES = new Set([\'NFO\', \'BFO\', \'MCX\', \'CDS\', \'BCD\', \'NCO\', \'NCDEX\', \'CRYPTO\'])',
    'const FNO_CODES = new Set([\'NFO\', \'BFO\', \'MCX\', \'CDS\', \'BCD\', \'NCO\', \'NCDEX\', \'CRYPTO\', \'SHFE\', \'DCE\', \'CZCE\', \'CFFEX\', \'INE\', \'GFEX\'])',
  );
  replaceOnce(
    'frontend/src/hooks/useSupportedExchanges.ts',
    'const FALLBACK_EXCHANGES = [\'NSE\', \'BSE\', \'NFO\', \'BFO\', \'CDS\', \'MCX\', \'CRYPTO\']',
    'const FALLBACK_EXCHANGES = [\'NSE\', \'BSE\', \'NFO\', \'BFO\', \'CDS\', \'MCX\', \'CRYPTO\', \'SH\', \'SZ\', \'BJ\', \'SHFE\', \'DCE\', \'CZCE\', \'CFFEX\', \'INE\', \'GFEX\']',
  );
  replaceOnce(
    'services/flow_node_contracts.py',
    'DERIVATIVE_EXCHANGES = frozenset({"NFO", "BFO", "CDS", "BCD", "MCX", "NCDEX", "NCO"})',
    'DERIVATIVE_EXCHANGES = frozenset({"NFO", "BFO", "CDS", "BCD", "MCX", "NCDEX", "NCO", "SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX"})',
  );
  replaceOnce(
    'frontend/src/lib/flow/constants.ts',
    "  { value: 'CRYPTO', label: 'CRYPTO' },\n] as const",
    "  { value: 'CRYPTO', label: 'CRYPTO' },\n"
    + "  { value: 'SH', label: 'SH' },\n  { value: 'SZ', label: 'SZ' },\n  { value: 'BJ', label: 'BJ' },\n"
    + "  { value: 'SHFE', label: 'SHFE' },\n  { value: 'DCE', label: 'DCE' },\n  { value: 'CZCE', label: 'CZCE' },\n"
    + "  { value: 'CFFEX', label: 'CFFEX' },\n  { value: 'INE', label: 'INE' },\n  { value: 'GFEX', label: 'GFEX' },\n] as const",
  );
  replaceOnce(
    'frontend/src/lib/flow/constants.ts',
    "export const DERIVATIVE_EXCHANGES = new Set<string>([\n  'NFO',\n  'BFO',\n  'CDS',\n  'BCD',\n  'MCX',\n  'NCDEX',\n  'NCO',\n])",
    "export const DERIVATIVE_EXCHANGES = new Set<string>([\n  'NFO',\n  'BFO',\n  'CDS',\n  'BCD',\n  'MCX',\n  'NCDEX',\n  'NCO',\n  'SHFE',\n  'DCE',\n  'CZCE',\n  'CFFEX',\n  'INE',\n  'GFEX',\n])",
  );
  replaceOnce(
    'database/historify_db.py',
    'from utils import real_threading\n',
    'from utils import real_threading\nfrom utils.constants import VALID_EXCHANGES\n',
  );
  replaceOnce(
    'database/historify_db.py',
    'SUPPORTED_EXCHANGES = [\n    "NSE", "BSE", "NFO", "BFO", "MCX", "CDS", "BCD", "NCO",\n    "NSE_INDEX", "BSE_INDEX", "MCX_INDEX", "GLOBAL_INDEX",\n    "CRYPTO",\n]\n',
    'SUPPORTED_EXCHANGES = list(VALID_EXCHANGES)\n',
  );
  replaceOnce(
    'database/market_calendar_db.py',
    'SUPPORTED_EXCHANGES = ["NSE", "BSE", "NFO", "BFO", "MCX", "BCD", "CDS", "NCO", "CRYPTO"]\n',
    'SUPPORTED_EXCHANGES = ["NSE", "BSE", "NFO", "BFO", "MCX", "BCD", "CDS", "NCO", "CRYPTO", "SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX", "SH", "SZ", "BJ"]\n',
  );
  replaceOnce(
    'database/market_calendar_db.py',
    '    "CRYPTO": {"start_offset": 0, "end_offset": 86399000},  # 00:00 - 23:59:59 (24/7)\n}',
    '    "CRYPTO": {"start_offset": 0, "end_offset": 86399000},  # 00:00 - 23:59:59 (24/7)\n'
    + '    "SHFE": {"start_offset": 23400000, "end_offset": 45000000},  # IST 06:30 - 12:30 = 09:00 - 15:00 CST (day session)\n'
    + '    "DCE": {"start_offset": 23400000, "end_offset": 45000000},\n'
    + '    "CZCE": {"start_offset": 23400000, "end_offset": 45000000},\n'
    + '    "CFFEX": {"start_offset": 23400000, "end_offset": 45000000},\n'
    + '    "INE": {"start_offset": 23400000, "end_offset": 45000000},\n'
    + '    "GFEX": {"start_offset": 23400000, "end_offset": 45000000},\n'
    + '    "SH": {"start_offset": 25200000, "end_offset": 45000000},  # IST 07:00 - 12:30 = 09:30 - 15:00 CST\n'
    + '    "SZ": {"start_offset": 25200000, "end_offset": 45000000},\n'
    + '    "BJ": {"start_offset": 25200000, "end_offset": 45000000},\n'
    + '}',
  );
  replaceOnce(
    'blueprints/python_strategy.py',
    '    ("CRYPTO", None),\n]\n',
    '    ("CRYPTO", None),\n'
    + '    ("SHFE", "Commodity"),\n'
    + '    ("DCE", "Commodity"),\n'
    + '    ("CZCE", "Commodity"),\n'
    + '    ("CFFEX", "CFFEX"),\n'
    + '    ("INE", "INE"),\n'
    + '    ("GFEX", "GFEX"),\n'
    + '    ("SH", "Equity"),\n'
    + '    ("SZ", "Equity"),\n'
    + '    ("BJ", "Equity"),\n'
    + ']\n',
  );
  replaceOnce(
    'utils/constants.py',
    'CRYPTO_BROKERS: set[str] = {"coindcx", "deltaexchange"}\n',
    'CRYPTO_BROKERS: set[str] = {"coindcx", "deltaexchange", "binance", "okx", "bybit"}\n',
  );
  replaceOnce(
    'utils/constants.py',
    'FNO_EXCHANGES: set[str] = {\n    EXCHANGE_NFO,\n    EXCHANGE_BFO,\n    EXCHANGE_MCX,\n    EXCHANGE_CDS,\n    EXCHANGE_BCD,\n    EXCHANGE_NCDEX,\n    EXCHANGE_NCO,\n} | CRYPTO_EXCHANGES\n',
    'FNO_EXCHANGES: set[str] = {\n    EXCHANGE_NFO,\n    EXCHANGE_BFO,\n    EXCHANGE_MCX,\n    EXCHANGE_CDS,\n    EXCHANGE_BCD,\n    EXCHANGE_NCDEX,\n    EXCHANGE_NCO,\n} | CRYPTO_EXCHANGES | {"SHFE", "DCE", "CZCE", "CFFEX", "GFEX", "INE"}\n',
  );
  replaceOnce(
    'utils/symbol_utils.py',
    '    if exchange in FNO_EXCHANGES - CRYPTO_EXCHANGES:\n        return symbol.endswith("FUT")\n',
    '    if exchange in FNO_EXCHANGES - CRYPTO_EXCHANGES:\n        if exchange in ("SHFE", "DCE", "CZCE", "CFFEX", "GFEX", "INE"):\n            return not symbol.endswith(("CE", "PE"))\n        return symbol.endswith("FUT")\n',
  );
  replaceOnce(
    'restx_api/data_schemas.py',
    'F_AND_O_EXCHANGES = ["NFO", "BFO", "MCX", "CDS", "NCO", "BCD", "NCDEX", "CRYPTO"]\n',
    'F_AND_O_EXCHANGES = ["NFO", "BFO", "MCX", "CDS", "NCO", "BCD", "NCDEX", "CRYPTO", "SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX"]\n',
  );
  replaceOnce(
    'database/token_db_enhanced.py',
    '                if inst_type == "FUT" and not symbol_upper.endswith("FUT"):\n',
    '                if inst_type == "FUT" and not symbol_upper.endswith("FUT") and (symbol_data.instrumenttype or "").upper() != "FUT":\n',
  );
  replaceOnce(
    'frontend/src/components/trading/SymbolSearchDialog.tsx',
    "  CRYPTO: 'Crypto',\n}\n",
    "  CRYPTO: 'Crypto',\n"
    + "  SHFE: 'Commodity',\n  DCE: 'Commodity',\n  CZCE: 'Commodity',\n  INE: 'Commodity',\n  GFEX: 'Commodity',\n"
    + "  CFFEX: 'F&O',\n  SH: 'Cash',\n  SZ: 'Cash',\n  BJ: 'Cash',\n}\n",
  );
  replaceOnce(
    'frontend/src/lib/trading/terminal.ts',
    "const DERIVATIVE_EXCHANGES = new Set(['NFO', 'BFO', 'CDS', 'BCD', 'MCX', 'NCO', 'NCDEX', 'CRYPTO'])\n",
    "const DERIVATIVE_EXCHANGES = new Set(['NFO', 'BFO', 'CDS', 'BCD', 'MCX', 'NCO', 'NCDEX', 'CRYPTO', 'SHFE', 'DCE', 'CZCE', 'CFFEX', 'INE', 'GFEX'])\n",
  );
  replaceOnce(
    'frontend/src/lib/trading/terminal.ts',
    "  return DERIVATIVE_EXCHANGES.has(exchange) ? ['MIS', 'NRML'] : ['MIS', 'CNC']\n",
    "  return exchange === 'SHFE' || exchange === 'DCE' || exchange === 'CZCE' || exchange === 'CFFEX' || exchange === 'INE' || exchange === 'GFEX' ? ['NRML', 'MIS'] : DERIVATIVE_EXCHANGES.has(exchange) ? ['MIS', 'NRML'] : ['MIS', 'CNC']\n",
  );
  replaceOnce(
    'utils/broker_keys.py',
    '    stored = get_broker_keys(broker)\n    if stored is None or not stored.api_key:\n        return None\n',
    '    stored = get_broker_keys(broker)\n    if stored is None or not stored.api_key:\n        if broker in ("cngm", "cnhistory", "cnquotes", "binance", "okx", "bybit"):\n            return BrokerKeys(\n                broker=broker,\n                source="public",\n                api_key="",\n                api_secret="",\n                api_key_market="",\n                api_secret_market="",\n                redirect_url=default_redirect_url(broker),\n            )\n        return None\n',
  );
  replaceOnce(
    'frontend/src/pages/BrokerSelect.tsx',
    '                  ) : broker.configured ? (\n',
    "                  ) : broker.configured || ['cngm', 'cnhistory', 'cnquotes', 'binance', 'okx', 'bybit'].includes(broker.id) ? (\n",
  );
  replaceOnce(
    'restx_api/data_schemas.py',
    '    source = fields.Str(required=False, load_default="api", validate=validate.OneOf(["api", "db"]))\n',
    '    source = fields.Str(required=False, load_default="api", validate=validate.OneOf(["api", "db"]))\n    data_type = fields.Str(required=False, validate=validate.OneOf(["bars", "aggTrades"]))\n',
  );
  replaceOnce(
    'restx_api/history.py',
    '            source = history_data.get("source", "api")  # Optional, defaults to \'api\'\n',
    '            source = history_data.get("source", "api")  # Optional, defaults to \'api\'\n            data_type = history_data.get("data_type")\n',
  );
  replaceOnce(
    'restx_api/history.py',
    '                source=source,\n            )\n',
    '                source=source,\n                data_type=data_type,\n            )\n',
  );
  replaceOnce(
    'services/history_service.py',
    '    source: str = "api",\n    background: bool = False,\n)',
    '    source: str = "api",\n    background: bool = False,\n    data_type: str | None = None,\n)',
  );
  replaceOnce(
    'services/history_service.py',
    '    if not isinstance(source, str) or source not in {"api", "db"}:\n        return (\n            False,\n            {"status": "error", "message": "Source must be either \'api\' or \'db\'."},\n            400,\n        )\n',
    '    if data_type == "aggTrades":\n' +
    '        if not api_key or get_auth_token_broker(api_key)[0] is None:\n' +
    '            return False, {"status": "error", "message": "Invalid openalgo apikey"}, 403\n' +
    '        from datetime import date, datetime, timezone\n' +
    '        from broker.cnhistory.hist1m.read import get_agg_trades\n' +
    '        s_dt = start_date if isinstance(start_date, date) else datetime.strptime(str(start_date)[:10], "%Y-%m-%d").date()\n' +
    '        e_dt = end_date if isinstance(end_date, date) else datetime.strptime(str(end_date)[:10], "%Y-%m-%d").date()\n' +
    '        s_ms = int(datetime(s_dt.year, s_dt.month, s_dt.day, tzinfo=timezone.utc).timestamp() * 1000)\n' +
    '        e_ms = int(datetime(e_dt.year, e_dt.month, e_dt.day, tzinfo=timezone.utc).timestamp() * 1000) + 86_399_999\n' +
    '        from broker._shared.contract_store import native_perp_symbol\n' +
    '        try:\n' +
    '            df_tr = get_agg_trades(native_perp_symbol(symbol), s_ms, e_ms)\n' +
    '            return True, {"status": "success", "data_type": "aggTrades", "data_source": "cnhistory_agg_trades", "data": df_tr.to_dict(orient="records")}, 200\n' +
    '        except Exception as exc:\n' +
    '            return False, {"status": "error", "message": str(exc)}, 500\n' +
    '    if not isinstance(source, str) or source not in {"api", "db"}:\n        return (\n            False,\n            {"status": "error", "message": "Source must be either \'api\' or \'db\'."},\n            400,\n        )\n',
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
  const stylePath = join(assetsDir, 'style.css');
  writeFileSync(stylePath, readFileSync(stylePath, 'utf8') + '\n' + css + '\n', 'utf8');
  const uiPath = join(assetsDir, 'ui.js');
  const bundle = readFileSync(join(dist, 'ui.js'), 'utf8');
  writeFileSync(uiPath, bundle.replace(/<\/script/gi, '<\\/script'), 'utf8');
  rmSync(dist, { recursive: true, force: true });
  writeSeedStamp([
    { label: 'bundle-assets', dir: assetsDir },
    { label: 'app', dir: join(payloadRoot, 'app') },
  ], join(assetsDir, 'seed-stamp.json'));
}
