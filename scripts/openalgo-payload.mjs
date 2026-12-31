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
const REMOVED_BROKERS = new Set(['baostock', 'pytdx', 'tushare', 'stooq', 'finnhub', 'twelvedata', 'yfinance', 'moex']);

export function mergeEnvText(text) {
  const body = text.split(/\r?\n/).filter((line) => !/^[ \t]*(?:export[ \t]+)?FLASK_PORT[ \t]*=/.test(line)).join('\n');
  const key = /^[ \t]*(?:export[ \t]+)?VALID_BROKERS[ \t]*=.*$/m;
  const m = body.match(/^[ \t]*(?:export[ \t]+)?VALID_BROKERS[ \t]*=[ \t]*['"]?([^'"\r\n]*)/m);
  const brokers = (m ? m[1] : '').split(',').map((b) => b.trim().toLowerCase()).filter(Boolean);
  for (const name of CUSTOM_BROKERS) if (!brokers.includes(name)) brokers.push(name);
  const kept = brokers.filter((b) => !REMOVED_BROKERS.has(b));
  const line = `VALID_BROKERS = '${kept.join(',')}'`;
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
  run('uv', ['pip', 'install', '--python', join(root, 'python', 'python.exe'), '--target', join(app, 'tqdeps'), '--no-deps', 'tqsdk==3.10.6', 'tqsdk_ctpse==1.2.1', 'tqsdk_sm==1.0.5', 'sgqlc==19', 'shinny_structlog==0.0.4'], source, environment);
  stripPythonCaches(join(app, 'tqdeps'));
  run('uv', ['pip', 'install', '--python', join(root, 'python', 'python.exe'), '--target', join(app, 'gmdeps'), '--no-deps', 'gm==3.0.185'], source, environment);
  stripPythonCaches(join(app, 'gmdeps'));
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
    'utils/constants.py',
    '    "D",\n    "W",\n    "M",\n    "Q",\n    "Y",\n]',
    '    "D",\n    "W",\n    "M",\n    "Q",\n    "Y",\n    "aggTrades",\n]',
  );
  replaceOnce(
    'utils/broker_keys.py',
    '    "zerodha": "Zerodha",\n}',
    '    "zerodha": "Zerodha",\n    "cngm": "CNGM 掘金",\n    "cntqsdk": "TqSdk 天勤",\n    "cnhistory": "CNHistory",\n    "cnquotes": "CNQuotes",\n    "binance": "Binance",\n    "okx": "OKX",\n    "bybit": "Bybit"\n}',
  );
  replaceOnce(
    'utils/broker_keys.py',
    '    if stored is None or not stored.api_key:\n        return None\n',
    '    if broker in ("cngm", "cnhistory", "cnquotes", "binance", "okx", "bybit") and (stored is None or not stored.api_key):\n        return BrokerKeys(\n            broker=broker,\n            source="public",\n            api_key="",\n            api_secret="",\n            api_key_market="",\n            api_secret_market="",\n            redirect_url=default_redirect_url(broker),\n        )\n    if stored is None or not stored.api_key:\n        return None\n',
  );
  replaceOnce(
    'blueprints/broker_config.py',
    '    configured = bool(values.get("api_key"))\n',
    '    configured = bool(values.get("api_key")) or broker in ("cngm", "cnhistory", "cnquotes", "binance", "okx", "bybit")\n',
  );
  replaceOnce(
    'utils/broker_setup_guide.py',
    '    },\n}\n\n\ndef guide(broker):',
    '    },\n    "cngm": {\n        "name": "CNGM 掘金",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Signs in automatically with the local Goldminer terminal (gmterm-serv) token. Optionally save a GM Token as API Key and your GM account_id as API Secret for order placement.",\n        "redirect_hint": "",\n    },\n    "cntqsdk": {\n        "name": "TqSdk 天勤",\n        "sign_in": "saved_keys",\n        "fields": ({"key": "api_key", "label": "TqSdk Account", "hint": "TqSdk account username (API Key slot).", "secret": False, "required": True}, {"key": "api_secret", "label": "TqSdk Password", "hint": "TqSdk account password (API Secret slot).", "secret": True, "required": True},),\n        "banner": "Sign in with your TqSdk (Kuaiqi) account and password. Uses TqAuth with TqKq simulation by default; set TQ_BROKER_ID, TQ_ACCOUNT_ID and TQ_ACCOUNT_PASSWORD in .env for TqAccount.",\n        "redirect_hint": "",\n    },\n    "cnhistory": {\n        "name": "CNHistory",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Public CNHistory market data: no broker API key or secret is required. Login checks public quote availability and opens a market-data session.",\n        "redirect_hint": "",\n    },\n    "cnquotes": {\n        "name": "CNQuotes",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Public CNQuotes market data: no broker API key or secret is required. Login checks public quote availability and opens a market-data session.",\n        "redirect_hint": "",\n    },\n    "binance": {\n        "name": "Binance",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Public Binance perpetual market data only: no API key is required. Login checks Binance public server time. This feed is read-only and does not place orders.",\n        "redirect_hint": "",\n    },\n    "okx": {\n        "name": "OKX",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Public OKX perpetual market data only: no API key is required. Login checks OKX public server time. This feed is read-only and does not place orders.",\n        "redirect_hint": "",\n    },\n    "bybit": {\n        "name": "Bybit",\n        "sign_in": "saved_keys",\n        "fields": (),\n        "banner": "Public Bybit perpetual market data only: no API key is required. Login checks Bybit public server time. This feed is read-only and does not place orders.",\n        "redirect_hint": "",\n    },\n}\n\n\ndef guide(broker):',
  );
  replaceOnce(
    'utils/broker_login.py',
    '        "rmoney",\n    }\n)',
    '        "rmoney",\n        "cngm", "cntqsdk", "cnhistory", "cnquotes", "binance", "okx", "bybit",\n    }\n)',
  );
  replaceOnce(
    'blueprints/brlogin.py',
    '    else:\n        code = request.args.get("code") or request.args.get("request_token")\n        logger.debug("Generic broker - callback code present: %s", bool(code))',
    '    elif broker in ("cngm", "cntqsdk", "cnhistory", "cnquotes", "binance", "okx", "bybit"):\n        auth_token, error_message = auth_function(None)\n        forward_url = "broker.html"\n\n    else:\n        code = request.args.get("code") or request.args.get("request_token")\n        logger.debug("Generic broker - callback code present: %s", bool(code))',
  );
  replaceOnce(
    'services/history_service.py',
    '    # Validate symbol and exchange before making broker API call\n    is_valid, error_msg = validate_symbol_exchange(symbol, exchange)\n    if not is_valid:\n        return False, {"status": "error", "message": error_msg}, 400\n',
    '    # Validate symbol and exchange before making broker API call\n    if broker in ("cngm", "cntqsdk", "cnhistory", "cnquotes", "binance", "okx", "bybit"):\n        is_valid, error_msg = exchange.upper() in VALID_EXCHANGES, None\n    else:\n        is_valid, error_msg = validate_symbol_exchange(symbol, exchange)\n    if not is_valid:\n        return False, {"status": "error", "message": error_msg or "Unsupported exchange"}, 400\n',
  );
  replaceOnce(
    'services/quotes_service.py',
    '    # Validate symbol and exchange before making broker API call\n    is_valid, error_msg = validate_symbol_exchange(symbol, exchange)\n    if not is_valid:\n        return False, {"status": "error", "message": error_msg}, 400\n',
    '    # Validate symbol and exchange before making broker API call\n    if broker in ("cngm", "cntqsdk", "cnhistory", "cnquotes", "binance", "okx", "bybit"):\n        is_valid, error_msg = exchange.upper() in VALID_EXCHANGES, None\n    else:\n        is_valid, error_msg = validate_symbol_exchange(symbol, exchange)\n    if not is_valid:\n        return False, {"status": "error", "message": error_msg or "Unsupported exchange"}, 400\n',
  );
  replaceOnce(
    'services/depth_service.py',
    '    # Validate symbol and exchange before making broker API call\n    is_valid, error_msg = validate_symbol_exchange(symbol, exchange)\n    if not is_valid:\n        return False, {"status": "error", "message": error_msg}, 400\n',
    '    # Validate symbol and exchange before making broker API call\n    if broker in ("cngm", "cntqsdk", "cnhistory", "cnquotes", "binance", "okx", "bybit"):\n        is_valid, error_msg = exchange.upper() in VALID_EXCHANGES, None\n    else:\n        is_valid, error_msg = validate_symbol_exchange(symbol, exchange)\n    if not is_valid:\n        return False, {"status": "error", "message": error_msg or "Unsupported exchange"}, 400\n',
  );
  replaceOnce(
    'services/quotes_service.py',
    '    all_valid, validated_symbols, first_error = validate_symbols_bulk(symbols)\n',
    '    if broker in ("cngm", "cntqsdk", "cnhistory", "cnquotes", "binance", "okx", "bybit"):\n        validated_symbols = []\n        for item in symbols:\n            ex_ok = str(item.get("exchange") or "").upper() in VALID_EXCHANGES\n            err = None if ex_ok else "Unsupported exchange"\n            validated_symbols.append({**item, "valid": ex_ok, "error": err})\n        all_valid = all(i["valid"] for i in validated_symbols)\n        first_error = None if all_valid else "Unsupported exchange"\n    else:\n        all_valid, validated_symbols, first_error = validate_symbols_bulk(symbols)\n',
  );
  replaceOnce(
    'services/history_service.py',
    '        # Ensure all responses include \'oi\' field, set to 0 if not present\n        if "oi" not in df.columns:\n            df["oi"] = 0\n',
    '        # Ensure all responses include \'oi\' field; custom brokers keep missing oi as None instead of 0\n        if broker in ("cngm", "cntqsdk", "cnhistory", "cnquotes", "binance", "okx", "bybit"):\n            values = df["oi"].tolist() if "oi" in df.columns else [None] * len(df)\n            df["oi"] = pd.Series([None if pd.isna(v) else v for v in values], index=df.index, dtype=object)\n        elif "oi" not in df.columns:\n            df["oi"] = 0\n',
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
  // G04: cntqsdk resumes its in-memory session from stored broker credentials; report expiry honestly if it cannot.
  replaceOnce(
    'blueprints/auth.py',
    '        # Get API key for the user\n',
    '        if session.get("broker") == "cntqsdk":\n'
    + '            from broker.cntqsdk.api.tq_session import get_session as _get_tq_session\n\n'
    + '            if _get_tq_session(auth_token) is None:\n'
    + '                logger.info(f"Session status: TqSdk session unavailable for user {session.get(\'user\')}")\n'
    + '                return jsonify(\n'
    + '                    {\n'
    + '                        "status": "success",\n'
    + '                        "authenticated": False,\n'
    + '                        "logged_in": False,\n'
    + '                        "user": session.get("user"),\n'
    + '                        "broker": session.get("broker"),\n'
    + '                        "broker_session_expired": True,\n'
    + '                    }\n'
    + '                ), 200\n\n'
    + '        # Get API key for the user\n',
  );
  // G05: domestic CN brokers do not follow the Indian 03:00 IST rollover.
  replaceOnce(
    'utils/broker_keys.py',
    '    return broker_type(broker) == "crypto"\n',
    '    return broker_type(broker) == "crypto" or broker in ("cngm", "cntqsdk", "cnhistory", "cnquotes")\n',
  );
  replaceOnce(
    'utils/session.py',
    '    return broker_type(logged_in_broker()) == "crypto"\n',
    '    return broker_type(logged_in_broker()) == "crypto" or logged_in_broker() in ("cngm", "cntqsdk", "cnhistory", "cnquotes")\n',
  );
  replaceOnce(
    'utils/session.py',
    '    if crypto_login or is_session_expiry_disabled():\n',
    '    if crypto_login or broker in ("cngm", "cntqsdk", "cnhistory", "cnquotes") or is_session_expiry_disabled():\n',
  );
  // G07: strategy hosting exchanges, calendar windows and native exchange passthrough.
  replaceOnce(
    'database/market_calendar_db.py',
    'SUPPORTED_EXCHANGES = ["NSE", "BSE", "NFO", "BFO", "MCX", "BCD", "CDS", "NCO", "CRYPTO"]\n',
    'SUPPORTED_EXCHANGES = ["NSE", "BSE", "NFO", "BFO", "MCX", "BCD", "CDS", "NCO", "CRYPTO", "SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX", "SH", "SZ", "BJ"]\n',
  );
  replaceOnce(
    'database/market_calendar_db.py',
    '    "CRYPTO": {"start_offset": 0, "end_offset": 86399000},  # 00:00 - 23:59:59 (24/7)\n}',
    '    "CRYPTO": {"start_offset": 0, "end_offset": 86399000},  # 00:00 - 23:59:59 (24/7)\n'
    + '    "SHFE": {"start_offset": 32400000, "end_offset": 54000000},  # 09:00 - 15:00 CST\n'
    + '    "DCE": {"start_offset": 32400000, "end_offset": 54000000},\n'
    + '    "CZCE": {"start_offset": 32400000, "end_offset": 54000000},\n'
    + '    "CFFEX": {"start_offset": 32400000, "end_offset": 54000000},\n'
    + '    "INE": {"start_offset": 32400000, "end_offset": 54000000},\n'
    + '    "GFEX": {"start_offset": 32400000, "end_offset": 54000000},\n'
    + '    "SH": {"start_offset": 34200000, "end_offset": 54000000},  # 09:30 - 15:00 CST\n'
    + '    "SZ": {"start_offset": 34200000, "end_offset": 54000000},\n'
    + '    "BJ": {"start_offset": 34200000, "end_offset": 54000000},\n'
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
  // G15: broker/exchange constant tables.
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
    '    if exchange in FNO_EXCHANGES - CRYPTO_EXCHANGES:\n        if exchange in ("SHFE", "DCE", "CZCE", "CFFEX", "GFEX", "INE"):\n            return symbol.endswith("FUT") or not symbol.endswith(("CE", "PE"))\n        return symbol.endswith("FUT")\n',
  );
  replaceOnce(
    'restx_api/data_schemas.py',
    'F_AND_O_EXCHANGES = ["NFO", "BFO", "MCX", "CDS", "NCO", "BCD", "NCDEX", "CRYPTO"]\n',
    'F_AND_O_EXCHANGES = ["NFO", "BFO", "MCX", "CDS", "NCO", "BCD", "NCDEX", "CRYPTO", "SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX"]\n',
  );
  // G14: domestic futures carry instrumenttype FUT without a FUT symbol suffix; group by segment.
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
  // G13: domestic futures are NRML/MIS derivatives, matching broker position NRML.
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
    'mcp/mcpserver.py',
    'from openalgo import api, ta\n',
    [
      'from openalgo import api, ta',
      '',
      '',
      'def _lvpa_runtime_port():',
      '    try:',
      '        from pathlib import Path',
      '        raw = json.loads(Path(__file__).resolve().parents[2].joinpath("openalgo-runtime.json").read_text(encoding="utf-8")).get("port")',
      '        return raw if isinstance(raw, int) and not isinstance(raw, bool) and 0 < raw <= 65535 else None',
      '    except Exception:',
      '        return None',
      '',
      '',
      '_lvpa_stdio_runtime_port = False',
      '',
      '',
      'def _lvpa_sync_host():',
      '    global host',
      '    if not _lvpa_stdio_runtime_port:',
      '        return',
      '    port = _lvpa_runtime_port()',
      '    if port is not None and host != f"http://127.0.0.1:{port}":',
      '        host = f"http://127.0.0.1:{port}"',
      '        if client is not None:',
      '            client.base_url = f"{host}/api/v1/"',
      '',
      '',
    ].join('\n'),
  );
  replaceOnce(
    'mcp/mcpserver.py',
    '    if len(sys.argv) < 3:\n        raise ValueError("API key and host must be provided as command line arguments")\n\n    api_key = sys.argv[1]\n    host = sys.argv[2]\n',
    [
      '    _lvpa_stdio_runtime_port = len(sys.argv) < 3',
      '',
      '    if len(sys.argv) < 3:',
      '        import base64',
      '        import hashlib',
      '        import sqlite3',
      '        from pathlib import Path',
      '',
      '        from cryptography.fernet import Fernet',
      '        from dotenv import dotenv_values',
      '',
      '        release_root = Path(__file__).resolve().parents[2]',
      '        app_dir = release_root / "app"',
      '        port = _lvpa_runtime_port()',
      '        if port is None:',
      '            sys.stderr.write("OpenAlgo runtime port not available in openalgo-runtime.json; open OpenAlgo MiniApp to start the backend, then reconnect MCP.\\n")',
      '            sys.stderr.flush()',
      '            sys.exit(1)',
      '        host = f"http://127.0.0.1:{port}"',
      '        env_values = dotenv_values(app_dir / ".env")',
      '        pepper = env_values.get("API_KEY_PEPPER") or os.getenv("API_KEY_PEPPER") or ""',
      '        salt_raw = (env_values.get("FERNET_SALT") or os.getenv("FERNET_SALT") or "").strip()',
      '        db_url = env_values.get("DATABASE_URL") or "sqlite:///db/openalgo.db"',
      '        api_key = None',
      '        try:',
      '            salt = bytes.fromhex(salt_raw) if len(salt_raw) >= 32 else b"openalgo_static_salt"',
      '        except ValueError:',
      '            salt = b"openalgo_static_salt"',
      '        try:',
      '            if pepper:',
      '                digest = hashlib.pbkdf2_hmac("sha256", pepper.encode(), salt, 100000, dklen=32)',
      '                fernet = Fernet(base64.urlsafe_b64encode(digest))',
      '                db_path = db_url.split("sqlite:///", 1)[1] if "sqlite:///" in db_url else "db/openalgo.db"',
      '                db_path = Path(db_path)',
      '                if not db_path.is_absolute():',
      '                    db_path = app_dir / db_path',
      '                if db_path.is_file():',
      '                    conn = sqlite3.connect(f"file:{db_path.as_posix()}?mode=ro", uri=True, timeout=2)',
      '                    try:',
      '                        rows = conn.execute("SELECT api_key_encrypted FROM api_keys ORDER BY id").fetchall()',
      '                    finally:',
      '                        conn.close()',
      '                    for (enc,) in rows:',
      '                        if not enc:',
      '                            continue',
      '                        try:',
      '                            api_key = fernet.decrypt(enc.encode()).decode()',
      '                            if api_key:',
      '                                break',
      '                        except Exception:',
      '                            continue',
      '        except Exception:',
      '            api_key = None',
      '        if not api_key:',
      '            sys.stderr.write("[OpenAlgo MCP] API key not configured: create an account at /setup and generate a key at /apikey in OpenAlgo MiniApp.\\n")',
      '            sys.stderr.flush()',
      '            sys.exit(1)',
      '    else:',
      '        api_key = sys.argv[1]',
      '        host = sys.argv[2]',
      '',
    ].join('\n'),
  );
  replaceOnce(
    'mcp/mcpserver.py',
    '        @functools.wraps(fn)\n        def wrapper(*args, **kwargs):\n            result = fn(*args, **kwargs)\n',
    '        @functools.wraps(fn)\n        def wrapper(*args, **kwargs):\n            _lvpa_sync_host()\n            result = fn(*args, **kwargs)\n',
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
  writeFileSync(uiPath, bundle, 'utf8');
  rmSync(dist, { recursive: true, force: true });
  writeSeedStamp([
    { label: 'bundle-assets', dir: assetsDir },
    { label: 'app', dir: join(payloadRoot, 'app') },
  ], join(assetsDir, 'seed-stamp.json'));
}
