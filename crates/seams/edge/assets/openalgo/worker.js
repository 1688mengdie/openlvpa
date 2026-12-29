const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const RUNTIME_FILE = path.join(ROOT_DIR, 'openalgo-runtime.json');
const LOCALES_FILE = path.join(ROOT_DIR, 'locales.json');
const LOCALES = (() => { try { return JSON.parse(fs.readFileSync(LOCALES_FILE, 'utf8')); } catch { return {}; } })();
const cookies = new Map();
const controllers = new Map();
let nextStream = 0;
let csrfToken = '';
let csrfPort = 0;

function runtimeInfo() {
  try {
    return JSON.parse(fs.readFileSync(RUNTIME_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function jsonResult(status, obj) {
  const body = JSON.stringify(obj);
  return { status, headers: { 'content-type': 'application/json' }, body, bodyBase64: Buffer.from(body).toString('base64') };
}

function jarHeader() {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function storeCookies(res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const raw = list.length ? list : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  for (const line of raw) {
    const pair = String(line).split(';')[0];
    const eq = pair.indexOf('=');
    if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

async function csrf(port) {
  if (port !== csrfPort) { cookies.clear(); csrfToken = ''; csrfPort = port; }
  if (csrfToken && cookies.size) return csrfToken;
  const res = await fetch('http://127.0.0.1:' + port + '/auth/csrf-token', {
    headers: { Cookie: jarHeader() },
  });
  storeCookies(res);
  if (res.ok) {
    const data = await res.json().catch(() => ({}));
    csrfToken = data.csrf_token || '';
  }
  return csrfToken;
}

const NATIVE_EXCHANGES = new Set([
  'NSE', 'NFO', 'CDS', 'BSE', 'BFO', 'BCD', 'MCX', 'NCDEX', 'NCO',
  'NSE_INDEX', 'BSE_INDEX', 'MCX_INDEX', 'GLOBAL_INDEX', 'CRYPTO',
]);
const MARKET_ROUTES = {
  '/api/v1/history': 'history',
  '/api/v1/quotes': 'quotes',
  '/api/v1/depth': 'depth',
  '/api/v1/multiquotes': 'multiquotes',
};

function nonNativeMarketKind(rawPath, method, bodyBuf) {
  if (method !== 'POST') return null;
  const clean = rawPath.split('?')[0].replace(/\/+$/, '');
  const kind = MARKET_ROUTES[clean];
  if (!kind || !bodyBuf) return null;
  let body;
  try { body = JSON.parse(bodyBuf.toString('utf8')); } catch { return null; }
  if (!body || typeof body !== 'object') return null;
  if (kind === 'multiquotes') {
    const syms = Array.isArray(body.symbols) ? body.symbols : [];
    if (!syms.length) return null;
    const exs = syms.map((s) => String((s && s.exchange) || '').toUpperCase());
    return exs.every((e) => !NATIVE_EXCHANGES.has(e)) ? kind : null;
  }
  const ex = String(body.exchange || '').toUpperCase();
  return ex && !NATIVE_EXCHANGES.has(ex) ? kind : null;
}

async function http(params) {
  const method = String(params.method || 'GET').toUpperCase();
  let rawPath = params.path || '/';
  let body;
  if (params.bodyBase64) body = Buffer.from(params.bodyBase64, 'base64');
  else if (params.body !== undefined && params.body !== null) body = String(params.body);
  if (method === 'POST' && rawPath.split('?')[0].replace(/\/+$/, '') === '/api/v1/multiquotes' && body) {
    let parsed;
    try { parsed = JSON.parse(body.toString('utf8')); } catch { parsed = null; }
    if (parsed && Array.isArray(parsed.symbols)) {
      const native = parsed.symbols.filter((x) => NATIVE_EXCHANGES.has(String((x && x.exchange) || '').toUpperCase()));
      const custom = parsed.symbols.filter((x) => !NATIVE_EXCHANGES.has(String((x && x.exchange) || '').toUpperCase()));
      if (native.length && custom.length) {
        const callPart = (symbols, path) => http({ ...params, path, body: JSON.stringify({ ...parsed, symbols }), bodyBase64: undefined, stream: false });
        const [a, b] = await Promise.all([callPart(native, '/api/v1/multiquotes'), callPart(custom, '/lvpa-data/market/multiquotes')]);
        let ja = {}, jb = {};
        try { ja = JSON.parse(a.body || '{}'); jb = JSON.parse(b.body || '{}'); } catch {}
        if (a.status === 200 && b.status === 200 && Array.isArray(ja.results) && Array.isArray(jb.results)) {
          return jsonResult(200, { ...ja, status: 'success', results: [...ja.results, ...jb.results] });
        }
        return a.status !== 200 ? a : b;
      }
    }
  }
  const marketKind = nonNativeMarketKind(rawPath, method, body);
  if (marketKind) rawPath = `/lvpa-data/market/${marketKind}`;
  const isData = rawPath.startsWith('/lvpa-data/');
  const info = runtimeInfo();
  const port = isData ? info.data_port : info.port;
  if (isData && (typeof port !== 'number' || port <= 0 || port > 65535)) {
    return jsonResult(503, { status: 'error', code: 'LVPA_DATA_NOT_READY', message: 'LVPA_DATA_NOT_READY' });
  }
  if (typeof port !== 'number' || port <= 0 || port > 65535) {
    return jsonResult(503, { status: 'error', code: 'OPENALGO_BACKEND_NOT_READY', message: 'OPENALGO_BACKEND_NOT_READY' });
  }

  const headers = {};
  for (const [k, v] of Object.entries(params.headers || {})) {
    const lk = k.toLowerCase();
    if (['host', 'connection', 'content-length', 'transfer-encoding', 'origin', 'referer', 'cookie'].includes(lk)) continue;
    headers[k] = String(v);
  }
  if (isData) headers['X-LVPA-Data-Token'] = String(info.data_token || '');
  if (cookies.size) headers.Cookie = jarHeader();
  if (!isData && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const token = await csrf(port);
    if (token && !Object.keys(headers).some((k) => k.toLowerCase() === 'x-csrftoken')) {
      headers['X-CSRFToken'] = token;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.stream ? 3600000 : 60000);
  try {
    const res = await fetch(`http://127.0.0.1:${port}${rawPath}`, { method, headers, body, signal: controller.signal, redirect: 'manual' });
    storeCookies(res);
    if (res.status === 403) csrfToken = '';
    const resHeaders = {};
    res.headers.forEach((v, k) => {
      const lk = k.toLowerCase();
      if (!['set-cookie', 'content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(lk)) resHeaders[lk] = v;
    });

    if (params.stream) {
      const id = 's' + (++nextStream);
      controllers.set(id, controller);
      const reader = res.body.getReader();
      (async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value && value.length) global.rpcEmit('stream', { id, dataBase64: Buffer.from(value).toString('base64'), done: false });
          }
          global.rpcEmit('stream', { id, done: true });
        } catch (e) {
          global.rpcEmit('stream', { id, error: String(e && e.message || e), done: true });
        } finally {
          controllers.delete(id);
          clearTimeout(timer);
        }
      })();
      return { status: res.status, headers: resHeaders, stream: true, streamId: id };
    }

    const buf = Buffer.from(await res.arrayBuffer());
    clearTimeout(timer);
    return { status: res.status, headers: resHeaders, body: buf.toString('utf8'), bodyBase64: buf.toString('base64') };
  } catch (e) {
    clearTimeout(timer);
    controller.abort();
    return jsonResult(502, { status: 'error', message: String(e && e.message || e) });
  }
}

module.exports = {
  http,
  streamClose: ({ streamId } = {}) => {
    const c = controllers.get(streamId);
    if (c) { c.abort(); controllers.delete(streamId); }
    return { closed: true };
  },
  locales: () => LOCALES,
};
