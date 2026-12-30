const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const RUNTIME_FILE = path.join(ROOT_DIR, 'openalgo-runtime.json');
const LOCALES_FILE = path.join(ROOT_DIR, 'locales.json');
const LOCALES = JSON.parse(fs.readFileSync(LOCALES_FILE, 'utf8'));
const cookies = new Map();
const controllers = new Map();
let nextStream = 0;
let csrfCache = { cookie: '', token: '' };
let runtimeCache = { value: null, expiresAt: 0 };
let flaskCache = { port: 0, expiresAt: 0 };

// Custom China-market exchanges introduced by this MiniApp's broker plugins (not upstream VALID_EXCHANGES).
const CUSTOM_EXCHANGES = new Set(['SH', 'SZ', 'BJ', 'SHFE', 'DCE', 'CZCE', 'CFFEX', 'GFEX', 'INE']);
const DATA_POST_ROUTES = {
  '/api/v1/symbol': '/lvpa-data/symbol',
  '/api/v1/history': '/lvpa-data/history',
  '/api/v1/quotes': '/lvpa-data/quotes',
  '/api/v1/depth': '/lvpa-data/depth',
};

function runtimeInfo(fresh = false) {
  if (!fresh && runtimeCache.value && Date.now() < runtimeCache.expiresAt) return runtimeCache.value;
  let value = {};
  try {
    const parsed = JSON.parse(fs.readFileSync(RUNTIME_FILE, 'utf8'));
    if (parsed && typeof parsed === 'object') value = parsed;
  } catch {}
  runtimeCache = { value, expiresAt: Date.now() + 2000 };
  return value;
}

function jsonResult(status, obj) {
  const body = JSON.stringify(obj);
  return { status, headers: { 'content-type': 'application/json' }, body, bodyBase64: Buffer.from(body).toString('base64') };
}

function validPort(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n <= 65535 ? n : 0;
}

function envFlaskPorts() {
  const ports = [];
  for (const file of [path.join(ROOT_DIR, 'app', '.env'), path.join(ROOT_DIR, '.env')]) {
    try {
      const m = fs.readFileSync(file, 'utf8').match(/^\s*FLASK_PORT\s*=\s*["']?(\d+)["']?/m);
      if (m) ports.push(Number(m[1]));
    } catch {}
  }
  ports.push(Number(process.env.FLASK_PORT), 5000);
  return ports;
}

async function isOpenAlgo(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health/status`, { signal: AbortSignal.timeout(1500) });
    if (res.status !== 200) return false;
    const body = await res.json();
    return !!body && body.serviceId === 'openalgo';
  } catch {
    return false;
  }
}

async function flaskPort(forceRefresh = false) {
  if (!forceRefresh && flaskCache.port && Date.now() < flaskCache.expiresAt) return flaskCache.port;
  const info = runtimeInfo(forceRefresh);
  const candidates = [...new Set([validPort(info.port), ...envFlaskPorts()].map(validPort).filter(Boolean))];
  for (const port of candidates) {
    if (await isOpenAlgo(port)) {
      flaskCache = { port, expiresAt: Date.now() + 5000 };
      return port;
    }
  }
  flaskCache = { port: 0, expiresAt: 0 };
  return 0;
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
    if (eq > 0) {
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (!val || /max-age=0/i.test(String(line))) cookies.delete(name);
      else cookies.set(name, val);
    }
  }
}

async function csrf(port) {
  const res = await rawFetch(port, 'GET', '/auth/csrf-token', { Cookie: jarHeader() }, undefined, { stream: false }, (r) => storeCookies(r));
  try {
    const data = JSON.parse(res.body || '{}');
    return (data && data.csrf_token) || '';
  } catch {
    return '';
  }
}

function parseBody(body) {
  if (!body) return {};
  try {
    const obj = JSON.parse(Buffer.isBuffer(body) ? body.toString('utf8') : String(body));
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

function exOf(item) {
  return String((item && item.exchange) || '').trim().toUpperCase();
}

function parseJsonResult(res) {
  try {
    return JSON.parse(res.body || '');
  } catch {
    return null;
  }
}

function dataReadyError() {
  return jsonResult(503, { status: 'error', code: 'LVPA_DATA_NOT_READY', message: 'LVPA_DATA_NOT_READY' });
}

function backendReadyError() {
  return jsonResult(503, { status: 'error', code: 'OPENALGO_BACKEND_NOT_READY', message: 'OPENALGO_BACKEND_NOT_READY' });
}

async function rawFetch(port, method, rawPath, headers, body, params, onRes) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.stream ? 3600000 : 60000);
  try {
    const res = await fetch(`http://127.0.0.1:${port}${rawPath}`, { method, headers, body, signal: controller.signal, redirect: 'manual' });
    if (onRes) onRes(res);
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
    throw e;
  }
}

async function withSessionApiKey(bodyObj) {
  if (!bodyObj || typeof bodyObj !== 'object' || bodyObj.apikey) return bodyObj;
  try {
    const res = await sendNative('GET', '/auth/session-status', undefined, { Accept: 'application/json' }, { stream: false });
    const data = res && res.status === 200 ? parseJsonResult(res) : null;
    if (data && data.status === 'success' && data.api_key) return { ...bodyObj, apikey: data.api_key };
  } catch {}
  return bodyObj;
}

async function sendData(method, rawPath, bodyObj, baseHeaders = {}) {
  bodyObj = await withSessionApiKey(bodyObj);
  let info = runtimeInfo();
  const buildHeaders = () => {
    const headers = { ...baseHeaders, 'X-LVPA-Data-Token': String(info.data_token || '') };
    if (bodyObj !== undefined) headers['Content-Type'] = 'application/json';
    return headers;
  };
  const body = bodyObj !== undefined ? JSON.stringify(bodyObj) : undefined;
  let port = validPort(info.data_port);
  for (let attempt = 0; attempt < 2; attempt++) {
    if (port) {
      try {
        return await rawFetch(port, method, rawPath, buildHeaders(), body, { stream: false });
      } catch {}
    }
    info = runtimeInfo(true);
    port = validPort(info.data_port);
  }
  return dataReadyError();
}

async function sendNative(method, rawPath, body, baseHeaders = {}, params = {}, retried = false, csrfRetried = false) {
  let port = await flaskPort(retried);
  if (!port) return backendReadyError();
  try {
    let curMethod = method;
    let curBody = body;
    let curPath = rawPath.startsWith('/') ? rawPath : '/' + rawPath;
    let curBase = { ...baseHeaders };
    for (let hop = 0; hop < 10; hop++) {
      const headers = {};
      for (const [k, v] of Object.entries(curBase)) {
        const lk = k.toLowerCase();
        if (lk !== 'cookie' && lk !== 'x-csrftoken') headers[k] = v;
      }
      if (cookies.size) headers.Cookie = jarHeader();
      if (!['GET', 'HEAD', 'OPTIONS'].includes(curMethod)) {
        let token = csrfCache.token && csrfCache.cookie === jarHeader() ? csrfCache.token : '';
        if (!token) {
          token = await csrf(port);
          csrfCache = { cookie: jarHeader(), token };
        }
        if (token) headers['X-CSRFToken'] = token;
      }
      const res = await rawFetch(port, curMethod, curPath, headers, curBody, params, (r) => storeCookies(r));
      if (!csrfRetried && !['GET', 'HEAD', 'OPTIONS'].includes(curMethod) && (res.status === 403 || (res.status === 400 && /csrf/i.test(res.body || '')))) {
        csrfCache = { cookie: '', token: '' };
        return sendNative(method, rawPath, body, baseHeaders, params, retried, true);
      }
      const loc = res.headers.location;
      if (!res.stream && [301, 302, 303, 307, 308].includes(res.status) && loc && hop < 9) {
        const u = new URL(loc, 'http://127.0.0.1:' + port + curPath);
        if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') {
          if (res.status === 301 || res.status === 302 || res.status === 303) {
            curMethod = 'GET';
            curBody = undefined;
            curBase = Object.fromEntries(Object.entries(curBase).filter(([k]) => !['content-type', 'x-csrftoken'].includes(k.toLowerCase())));
          }
          port = validPort(u.port) || port;
          curPath = u.pathname + u.search;
          continue;
        }
      }
      res.headers['x-openalgo-final-path'] = curPath;
      return res;
    }
    return jsonResult(508, { status: 'error', message: 'Too many redirects' });
  } catch (e) {
    flaskCache = { port: 0, expiresAt: 0 };
    if (!retried && !params.stream) return sendNative(method, rawPath, body, baseHeaders, params, true, csrfRetried);
    return jsonResult(502, { status: 'error', message: String(e && e.message || e) });
  }
}

function parseJsonHeaders(headersObj) {
  const out = {};
  for (const [k, v] of Object.entries(headersObj || {})) {
    const lk = k.toLowerCase();
    if (!['host', 'connection', 'content-length', 'transfer-encoding', 'origin', 'referer', 'cookie'].includes(lk)) out[k] = String(v);
  }
  return out;
}

async function handleSearch(bodyObj, rawHeaders, params) {
  const ex = exOf(bodyObj);
  if (CUSTOM_EXCHANGES.has(ex)) return sendData('POST', '/lvpa-data/search', bodyObj, rawHeaders);

  const nativeRes = await sendNative('POST', '/api/v1/search', JSON.stringify(bodyObj), { ...rawHeaders, 'Content-Type': 'application/json' }, { ...params, stream: false });
  const nativeJson = nativeRes.status === 200 ? parseJsonResult(nativeRes) : null;
  if (nativeJson && Array.isArray(nativeJson.data) && nativeJson.data.length > 0) return nativeRes;

  const supplement = await sendData('POST', '/lvpa-data/search', bodyObj, rawHeaders);
  const supJson = supplement.status === 200 ? parseJsonResult(supplement) : null;
  if (supJson && Array.isArray(supJson.data) && supJson.data.length > 0) return supplement;
  return nativeRes;
}

async function handleMultiquotes(bodyObj, rawHeaders, params) {
  const syms = Array.isArray(bodyObj.symbols) ? bodyObj.symbols : [];
  if (!syms.length || !syms.some((s) => CUSTOM_EXCHANGES.has(exOf(s)))) {
    return sendNative('POST', '/api/v1/multiquotes', JSON.stringify(bodyObj), { ...rawHeaders, 'Content-Type': 'application/json' }, { ...params, stream: false });
  }
  const nativeSyms = syms.filter((s) => !CUSTOM_EXCHANGES.has(exOf(s)));
  const customSyms = syms.filter((s) => CUSTOM_EXCHANGES.has(exOf(s)));
  if (!nativeSyms.length) return sendData('POST', '/lvpa-data/multiquotes', bodyObj, rawHeaders);

  const [nativeRes, customRes] = await Promise.all([
    sendNative('POST', '/api/v1/multiquotes', JSON.stringify({ ...bodyObj, symbols: nativeSyms }), { ...rawHeaders, 'Content-Type': 'application/json' }, { ...params, stream: false }),
    sendData('POST', '/lvpa-data/multiquotes', { ...bodyObj, symbols: customSyms }, rawHeaders),
  ]);
  const ja = nativeRes.status === 200 ? parseJsonResult(nativeRes) : null;
  const jb = customRes.status === 200 ? parseJsonResult(customRes) : null;
  if (!ja || ja.status === 'error' || !Array.isArray(ja.results)) {
    return ja ? nativeRes : jsonResult(nativeRes.status || 502, { status: 'error', message: 'Invalid native multiquotes response' });
  }
  if (!jb || jb.status === 'error' || !Array.isArray(jb.results)) {
    return jb ? customRes : jsonResult(customRes.status || 502, { status: 'error', message: 'Invalid custom multiquotes response' });
  }

  const queues = new Map();
  for (const item of [...ja.results, ...jb.results]) {
    const key = `${item && item.symbol}|${exOf(item)}`;
    if (!queues.has(key)) queues.set(key, []);
    queues.get(key).push(item);
  }
  const results = syms.map((s) => {
    const key = `${s && s.symbol}|${exOf(s)}`;
    const q = queues.get(key);
    return q && q.length ? q.shift() : { symbol: s && s.symbol, exchange: exOf(s), error: 'Quote result missing' };
  });
  return jsonResult(200, { ...ja, status: 'success', results });
}

async function http(params) {
  const method = String(params.method || 'GET').toUpperCase();
  const rawPath = params.path || '/';
  const cleanPath = rawPath.split('?')[0].replace(/\/+$/, '') || '/';
  let body;
  if (params.bodyBase64) body = Buffer.from(params.bodyBase64, 'base64');
  else if (params.body !== undefined && params.body !== null) body = String(params.body);
  const rawHeaders = parseJsonHeaders(params.headers);

  if (cleanPath.startsWith('/lvpa-data/')) {
    return sendData(method, rawPath, method === 'GET' || method === 'HEAD' ? undefined : parseBody(body), rawHeaders);
  }
  if (method === 'POST') {
    const bodyObj = parseBody(body);
    if (cleanPath === '/api/v1/search') return handleSearch(bodyObj, rawHeaders, params);
    if (DATA_POST_ROUTES[cleanPath] && CUSTOM_EXCHANGES.has(exOf(bodyObj))) {
      return sendData('POST', DATA_POST_ROUTES[cleanPath], bodyObj, rawHeaders);
    }
    if (cleanPath === '/api/v1/multiquotes') return handleMultiquotes(bodyObj, rawHeaders, params);
  }
  return sendNative(method, rawPath, body, rawHeaders, params);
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
