const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const RUNTIME_FILE = path.join(ROOT_DIR, 'openalgo-runtime.json');
const DOCS_DIR = path.join(ROOT_DIR, 'app', 'docs');
const cookies = new Map();
const controllers = new Map();
const docCache = new Map();
let ensureInFlight = null;
let nextStream = 0;
let csrfCache = { cookie: '', token: '' };
let runtimeCache = { value: null, expiresAt: 0 };
let flaskCache = { port: 0, expiresAt: 0 };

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
    const res = await fetch(`http://127.0.0.1:${port}/health/status`, { signal: AbortSignal.timeout(500) });
    if (res.status !== 200) return false;
    const body = await res.json();
    return !!body && body.serviceId === 'openalgo';
  } catch {
    return false;
  }
}

async function flaskPort(forceRefresh = false) {
  if (!forceRefresh && Date.now() < flaskCache.expiresAt) return flaskCache.port;
  const info = runtimeInfo(forceRefresh);
  const candidates = [...new Set([validPort(info.port), ...envFlaskPorts()].map(validPort).filter(Boolean))];
  const results = await Promise.all(candidates.map((port) => isOpenAlgo(port)));
  const hit = results.findIndex(Boolean);
  if (hit >= 0) {
    const port = candidates[hit];
    flaskCache = { port, expiresAt: Date.now() + 30000 };
    return port;
  }
  flaskCache = { port: 0, expiresAt: Date.now() + 2000 };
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

function parseJsonResult(res) {
  try {
    return JSON.parse(res.body || '');
  } catch {
    return null;
  }
}

function backendReadyError() {
  return jsonResult(503, { status: 'error', code: 'OPENALGO_BACKEND_NOT_READY', message: 'OPENALGO_BACKEND_NOT_READY' });
}

async function rawFetch(port, method, rawPath, headers, body, params, onRes) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.stream ? 3600000 : (Number(params.timeoutMs) > 0 ? Number(params.timeoutMs) : 120000));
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
    const res = await sendNative('GET', '/auth/session-status', undefined, { Accept: 'application/json' }, { stream: false, timeoutMs: 15000 });
    const data = res && res.status === 200 ? parseJsonResult(res) : null;
    if (data && data.status === 'success' && data.api_key) return { ...bodyObj, apikey: data.api_key };
  } catch {}
  return bodyObj;
}

async function sendNative(method, rawPath, body, baseHeaders = {}, params = {}, csrfRetried = false, deadlineAt = 0) {
  let port = await flaskPort(false);
  if (!port) return backendReadyError();
  const curPath0 = rawPath.startsWith('/') ? rawPath : '/' + rawPath;
  const makeHeaders = async (curMethod, curBase) => {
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
    return headers;
  };
  if (params.stream === true) {
    try {
      const headers = await makeHeaders(method, baseHeaders);
      const res = await rawFetch(port, method, curPath0, headers, body, { ...params, stream: true }, (r) => storeCookies(r));
      res.headers['x-openalgo-final-path'] = curPath0;
      return res;
    } catch (e) {
      flaskCache = { port: 0, expiresAt: 0 };
      throw e;
    }
  }
  const budgetMs = Number(params.timeoutMs) > 0 ? Number(params.timeoutMs) : 120000;
  const deadline = deadlineAt || (Date.now() + budgetMs);
  const canRetryPort = ['GET', 'HEAD'].includes(String(method).toUpperCase());
  for (let attempt = 0; attempt < 2; attempt++) {
    let curMethod = method;
    let curBody = body;
    let curPath = curPath0;
    const curBase = { ...baseHeaders };
    try {
      for (let hop = 0; hop < 4; hop++) {
        const remain = deadline - Date.now();
        if (remain <= 0) throw new Error('OpenAlgo native request deadline exceeded');
        const headers = await makeHeaders(curMethod, curBase);
        const res = await rawFetch(port, curMethod, curPath, headers, curBody, { ...params, stream: false, timeoutMs: Math.max(1000, remain) }, (r) => storeCookies(r));
        if (!csrfRetried && !['GET', 'HEAD', 'OPTIONS'].includes(curMethod) && (res.status === 403 || (res.status === 400 && /csrf/i.test(res.body || '')))) {
          csrfCache = { cookie: '', token: '' };
          return sendNative(method, rawPath, body, baseHeaders, params, true, deadline);
        }
        const loc = res.headers.location;
        if ([301, 302, 303, 307, 308].includes(res.status) && loc && hop < 3) {
          const origin = 'http://127.0.0.1:' + port;
          const u = new URL(loc, origin + curPath);
          const upperMethod = curMethod.toUpperCase();
          const switchToGet = res.status === 303
            ? upperMethod !== 'HEAD'
            : (res.status === 301 || res.status === 302) && upperMethod !== 'GET' && upperMethod !== 'HEAD';
          if (u.origin === origin && (upperMethod === 'GET' || upperMethod === 'HEAD' || res.status === 307 || res.status === 308 || switchToGet)) {
            if (switchToGet) {
              curMethod = 'GET';
              curBody = undefined;
              for (const key of Object.keys(curBase)) {
                const lowerKey = key.toLowerCase();
                if (lowerKey === 'content-length' || lowerKey === 'content-type') delete curBase[key];
              }
            }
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
      csrfCache = { cookie: '', token: '' };
      if (attempt === 0 && canRetryPort && Date.now() < deadline) {
        port = await flaskPort(true);
        if (port) continue;
      }
      throw e;
    }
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

async function http(params) {
  const method = String(params.method || 'GET').toUpperCase();
  const rawPath = params.path || '/';
  const cleanPath = rawPath.split('?')[0].replace(/\/+$/, '') || '/';
  let body;
  if (params.bodyBase64) body = Buffer.from(params.bodyBase64, 'base64');
  else if (params.body !== undefined && params.body !== null) body = String(params.body);
  const rawHeaders = parseJsonHeaders(params.headers);

  if (method === 'POST' && cleanPath.startsWith('/api/v1/')) {
    const bodyObj = parseBody(body);
    if (bodyObj && typeof bodyObj === 'object' && !bodyObj.apikey) {
      body = JSON.stringify(await withSessionApiKey(bodyObj));
      if (!Object.keys(rawHeaders).some((k) => k.toLowerCase() === 'content-type')) rawHeaders['Content-Type'] = 'application/json';
    }
  }
  return sendNative(method, rawPath, body, rawHeaders, params);
}

function doc(params) {
  const key = String((params && params.key) || '');
  if (!key || !key.endsWith('.md') || key.includes('..') || key.includes('\\') || key.startsWith('/') || key.includes('\0')) {
    throw new Error('Invalid document key');
  }
  const file = path.resolve(DOCS_DIR, key);
  if (!file.startsWith(DOCS_DIR + path.sep)) throw new Error('Document path out of bounds');
  if (docCache.has(key)) {
    const cached = docCache.get(key);
    docCache.delete(key);
    docCache.set(key, cached);
    return cached;
  }
  const text = fs.readFileSync(file, 'utf8');
  if (docCache.size >= 64) docCache.delete(docCache.keys().next().value);
  docCache.set(key, text);
  return text;
}

const wsSessions = new Map();
let wsSeq = 0;

function defaultWsPort() {
  for (const file of [path.join(ROOT_DIR, 'app', '.env'), path.join(ROOT_DIR, '.env')]) {
    try {
      const m = fs.readFileSync(file, 'utf8').match(/^\s*WEBSOCKET_PORT\s*=\s*["']?(\d+)["']?/m);
      if (m && validPort(m[1])) return validPort(m[1]);
    } catch {}
  }
  return validPort(process.env.WEBSOCKET_PORT) || 8765;
}

function backendWsUrl(rawUrl) {
  const u = new URL(String(rawUrl || ''));
  if (u.protocol !== 'ws:' && u.protocol !== 'wss:') throw new Error('invalid ws url');
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(u.hostname)) throw new Error('ws target must be loopback');
  const port = u.port ? validPort(u.port) : defaultWsPort();
  if (!port) throw new Error('invalid ws port');
  return `ws://127.0.0.1:${port}${u.pathname || '/'}${u.search || ''}`;
}

function wsOpen(params) {
  const id = String((params && params.id) || `ws-${++wsSeq}`);
  const prev = wsSessions.get(id);
  if (prev) { wsSessions.delete(id); try { prev.close(1000); } catch {} }
  const url = backendWsUrl(params && params.url);
  const sock = new globalThis.WebSocket(url);
  wsSessions.set(id, sock);
  sock.onopen = () => {
    if (wsSessions.get(id) === sock) global.rpcEmit('ws', { id, type: 'open' });
  };
  sock.onmessage = async (ev) => {
    if (wsSessions.get(id) !== sock) return;
    if (typeof ev.data === 'string') {
      global.rpcEmit('ws', { id, type: 'message', data: ev.data });
    } else {
      const buf = Buffer.isBuffer(ev.data) ? ev.data : Buffer.from(await ev.data.arrayBuffer());
      if (wsSessions.get(id) === sock) global.rpcEmit('ws', { id, type: 'message', dataBase64: buf.toString('base64') });
    }
  };
  sock.onerror = () => {
    if (wsSessions.get(id) === sock) global.rpcEmit('ws', { id, type: 'error' });
  };
  sock.onclose = (ev) => {
    if (wsSessions.get(id) === sock) wsSessions.delete(id);
    global.rpcEmit('ws', { id, type: 'close', code: ev.code || 1006, reason: ev.reason || '', wasClean: !!ev.wasClean });
  };
  return { id, ok: true };
}

function wsSend(params) {
  const sock = wsSessions.get(String(params && params.id));
  if (!sock || sock.readyState !== globalThis.WebSocket.OPEN) throw new Error('ws not open');
  if (params.dataBase64 !== undefined && params.dataBase64 !== null) sock.send(Buffer.from(params.dataBase64, 'base64'));
  else sock.send(String(params.data ?? ''));
  return { sent: true };
}

function wsClose(params) {
  const id = String(params && params.id);
  const sock = wsSessions.get(id);
  if (sock) {
    wsSessions.delete(id);
    try { sock.close(validPort(params.code) || 1000, String(params.reason || '').slice(0, 120)); } catch {}
  }
  return { closed: true };
}

async function ensureBackend() {
  const existing = await flaskPort(true);
  if (existing) return { ok: true, port: existing, reused: true };
  if (ensureInFlight) return ensureInFlight;
  ensureInFlight = (async () => {
    try {
      const pyExe = path.join(ROOT_DIR, 'python', 'python.exe');
      const startScript = path.join(ROOT_DIR, 'openalgo_start.py');
      const child = spawn(pyExe, [startScript], {
        cwd: ROOT_DIR,
        windowsHide: true,
        detached: true,
        stdio: 'ignore',
        env: { ...process.env, OPENLVPA_HOST_PID: String(process.ppid) },
      });
      child.on('error', () => {});
      child.unref();
      const deadline = Date.now() + 60000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1000));
        const port = await flaskPort(true);
        if (port) return { ok: true, port };
      }
      return { ok: false, error: 'backend start timeout' };
    } finally {
      ensureInFlight = null;
    }
  })();
  return ensureInFlight;
}

module.exports = {
  http,
  doc,
  ensureBackend,
  wsOpen,
  wsSend,
  wsClose,
  streamClose: ({ streamId } = {}) => {
    const c = controllers.get(streamId);
    if (c) { c.abort(); controllers.delete(streamId); }
    return { closed: true };
  },
};
