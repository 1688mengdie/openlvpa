const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const RUNTIME_FILE = path.join(ROOT_DIR, 'openalgo-runtime.json');
const DOCS_DIR = path.join(ROOT_DIR, 'app', 'docs');
const NETSTAT_EXE = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'netstat.exe');
const cookies = new Map();
const controllers = new Map();
const docCache = new Map();
let lastSpawnAt = 0;
let nextStream = 0;
let csrfCache = { cookie: '', token: '' };
let sessionCookieGen = 0;
let runtimeCache = { value: null, expiresAt: 0 };
let flaskCache = { port: 0, expiresAt: 0 };
let tcpCache = { map: new Map(), expiresAt: 0 };
let tcpInflight = null;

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

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === 'EPERM';
  }
}

async function isOpenAlgo(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health/status`, { signal: AbortSignal.timeout(800) });
    if (res.status !== 200 && res.status !== 503) return false;
    const body = await res.json();
    return !!body && body.serviceId === 'openalgo';
  } catch {
    return false;
  }
}

function parseTcpListeners(text) {
  const map = new Map();
  for (const line of String(text || '').split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 5 || cols[0] !== 'TCP' || cols[3] !== 'LISTENING') continue;
    const m = /:(\d+)$/.exec(cols[1]);
    const pid = Number(cols[4]);
    if (!m || !Number.isInteger(pid) || pid <= 0) continue;
    const port = Number(m[1]);
    if (!map.has(port)) map.set(port, new Set());
    map.get(port).add(pid);
  }
  return map;
}

function listeningPidsForPort(port) {
  if (Date.now() < tcpCache.expiresAt) return Promise.resolve(tcpCache.map.get(port) || new Set());
  if (!tcpInflight) {
    tcpInflight = new Promise((resolve) => {
      let child = null;
      let settled = false;
      const done = (map) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        tcpInflight = null;
        if (map) tcpCache = { map, expiresAt: Date.now() + 2000 };
        resolve(map || new Map());
      };
      const timer = setTimeout(() => {
        try { if (child) child.kill(); } catch {}
        done(null);
      }, 1500);
      timer.unref?.();
      try {
        child = execFile(NETSTAT_EXE, ['-ano', '-p', 'TCP'], { windowsHide: true, timeout: 1500, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
          done(err ? null : parseTcpListeners(stdout));
        });
      } catch {
        done(null);
      }
    });
  }
  return tcpInflight.then((map) => map.get(port) || new Set());
}

async function flaskPort(forceRefresh = false) {
  if (!forceRefresh && flaskCache.expiresAt && Date.now() < flaskCache.expiresAt) return flaskCache.port;
  const info = runtimeInfo(forceRefresh);
  const port = validPort(info.port);
  const supervisorPid = Number(info.supervisor_pid);
  const childPid = Number(info.child_pid);
  let ok = false;
  if (info.status === 'ready' && port && pidAlive(supervisorPid) && pidAlive(childPid) && supervisorPid !== childPid) {
    const owners = await listeningPidsForPort(port);
    if (owners.has(childPid)) ok = await isOpenAlgo(port);
  }
  flaskCache = { port: ok ? port : 0, expiresAt: Date.now() + 2000 };
  return ok ? port : 0;
}

function jarHeader() {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function storeCookies(res, reqGen = sessionCookieGen, allowSessionOverwrite = false) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const raw = list.length ? list : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  for (const line of raw) {
    const pair = String(line).split(';')[0];
    const eq = pair.indexOf('=');
    if (eq > 0) {
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      const expires = !val || /max-age=0/i.test(String(line));
      if (name === 'session') {
        if (!allowSessionOverwrite && sessionCookieGen !== reqGen) continue;
        const next = expires ? undefined : val;
        if (cookies.get('session') !== next) sessionCookieGen += 1;
      }
      if (expires) cookies.delete(name);
      else cookies.set(name, val);
    }
  }
}

async function csrf(port) {
  const gen = sessionCookieGen;
  const res = await rawFetch(port, 'GET', '/auth/csrf-token', { Cookie: jarHeader() }, undefined, { stream: false }, (r) => storeCookies(r, gen));
  try {
    const data = JSON.parse(res.body || '{}');
    return (data && data.csrf_token) || '';
  } catch {
    return '';
  }
}

function backendReadyError() {
  return jsonResult(503, { status: 'error', code: 'OPENALGO_BACKEND_STARTING', error: 'OpenAlgo backend is starting', message: 'OPENALGO_BACKEND_STARTING' });
}

async function rawFetch(port, method, rawPath, headers, body, params, onRes) {
  const controller = new AbortController();
  const timeoutMs = Number(params.timeoutMs) > 0 ? Number(params.timeoutMs) : (params.stream ? 0 : 25000);
  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`http://127.0.0.1:${port}${rawPath}`, { method, headers, body, signal: controller.signal, redirect: 'manual' });
    if (onRes) onRes(res);
    const resHeaders = {};
    res.headers.forEach((v, k) => {
      const lk = k.toLowerCase();
      if (!['set-cookie', 'content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(lk)) resHeaders[lk] = v;
    });
    if (params.stream) {
      const id = params.streamId ? String(params.streamId) : 's' + (++nextStream);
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

function rewriteCsrfBody(body, contentType, token) {
  if (body === undefined || body === null || !token) return body;
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('application/x-www-form-urlencoded')) {
    const form = new URLSearchParams(Buffer.isBuffer(body) ? body.toString('utf8') : String(body));
    if (!form.has('csrf_token')) return body;
    form.set('csrf_token', token);
    return form.toString();
  }
  if (ct.includes('multipart/form-data')) {
    const m = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(String(contentType || ''));
    if (!m) return body;
    const boundary = (m[1] || m[2]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
    const re = new RegExp('(Content-Disposition:[^\\r\\n]*name="csrf_token"[^\\r\\n]*\\r\\n\\r\\n)([\\s\\S]*?)(\\r\\n--' + boundary + ')', 'g');
    const next = buf.toString('latin1').replace(re, (_, head, _val, tail) => head + token + tail);
    return next === buf.toString('latin1') ? body : Buffer.from(next, 'latin1');
  }
  return body;
}

async function sendNative(method, rawPath, body, baseHeaders = {}, params = {}, csrfRetried = false, deadlineAt = 0) {
  let port = await flaskPort(false);
  if (!port) {
    void ensureBackend();
    return backendReadyError();
  }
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
  const budgetMs = Number(params.timeoutMs) > 0 ? Number(params.timeoutMs) : 25000;
  const deadline = deadlineAt || (Date.now() + budgetMs);
  const canRetryPort = ['GET', 'HEAD'].includes(String(method).toUpperCase());
  const isLogout = /^\/auth\/logout(?:[?#]|$)/.test(curPath0);
  let preparedBody = body;
  for (let attempt = 0; attempt < 2; attempt++) {
    let curMethod = method;
    let curBody = preparedBody;
    let curPath = curPath0;
    let followed = false;
    const curBase = { ...baseHeaders };
    try {
      for (let hop = 0; hop < 4; hop++) {
        const remain = deadline - Date.now();
        if (remain <= 0) throw new Error('OpenAlgo native request deadline exceeded');
        const headers = await makeHeaders(curMethod, curBase);
        const ctKey = Object.keys(headers).find((k) => k.toLowerCase() === 'content-type');
        const reqContentType = ctKey ? String(headers[ctKey]) : '';
        if (curBody !== undefined && !['GET', 'HEAD', 'OPTIONS'].includes(curMethod)) {
          const nextBody = rewriteCsrfBody(curBody, reqContentType, headers['X-CSRFToken']);
          if (nextBody !== curBody) {
            curBody = nextBody;
            if (hop === 0) preparedBody = nextBody;
            for (const key of Object.keys(headers)) {
              if (key.toLowerCase() === 'content-length') delete headers[key];
            }
            if (hop === 0) {
              for (const key of Object.keys(curBase)) {
                if (key.toLowerCase() === 'content-length') delete curBase[key];
              }
            }
          }
        }
        const hopGen = sessionCookieGen;
        const res = await rawFetch(port, curMethod, curPath, headers, curBody, { ...params, stream: false, timeoutMs: Math.max(1000, remain) }, (r) => {
          storeCookies(r, hopGen, isLogout);
          if (isLogout) csrfCache = { cookie: '', token: '' };
        });
        const loc = res.headers.location;
        if (!csrfRetried && !['GET', 'HEAD', 'OPTIONS'].includes(curMethod) && (
          res.status === 403
          || (res.status === 400 && /csrf/i.test(res.body || ''))
        )) {
          csrfCache = { cookie: '', token: '' };
          return sendNative(method, rawPath, preparedBody, baseHeaders, params, true, deadline);
        }
        if ([301, 302, 303, 307, 308].includes(res.status) && loc && hop < 3) {
          const origin = 'http://127.0.0.1:' + port;
          const u = new URL(loc, origin + curPath);
          const upperMethod = curMethod.toUpperCase();
          const switchToGet = res.status === 303
            ? upperMethod !== 'HEAD'
            : (res.status === 301 || res.status === 302) && upperMethod !== 'GET' && upperMethod !== 'HEAD';
          if (u.origin === origin && (upperMethod === 'GET' || upperMethod === 'HEAD' || res.status === 307 || res.status === 308 || switchToGet)) {
            followed = true;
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
        if (followed) res.headers['x-openalgo-redirected'] = '1';
        res.headers['x-openalgo-final-path'] = curPath;
        res.headers['x-openalgo-final-url'] = 'http://127.0.0.1:' + port + curPath;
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
  let body;
  if (params.bodyBase64) body = Buffer.from(params.bodyBase64, 'base64');
  else if (params.body !== undefined && params.body !== null) body = String(params.body);
  const rawHeaders = parseJsonHeaders(params.headers);
  return sendNative(method, rawPath, body, rawHeaders, params);
}

async function backendInfo() {
  const port = await flaskPort(false);
  if (!port) {
    void ensureBackend();
    throw new Error('OpenAlgo backend is starting');
  }
  return { baseUrl: `http://127.0.0.1:${port}` };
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
  const now = Date.now();
  if (now - lastSpawnAt >= 8000) {
    lastSpawnAt = now;
    try {
      const pyExe = path.join(ROOT_DIR, 'python', 'python.exe');
      const startScript = path.join(ROOT_DIR, 'openalgo_start.py');
      const child = spawn(pyExe, [startScript], {
        cwd: ROOT_DIR,
        windowsHide: true,
        detached: true,
        stdio: 'ignore',
        env: {
          ...process.env,
          OPENLVPA_HOST_PID: String(process.ppid),
        },
      });
      child.on('error', () => {});
      child.unref();
    } catch {}
  }
  return { ok: false, starting: true };
}

module.exports = {
  http,
  doc,
  ensureBackend,
  backendInfo,
  wsOpen,
  wsSend,
  wsClose,
  streamClose: ({ streamId } = {}) => {
    const c = controllers.get(streamId);
    if (c) { c.abort(); controllers.delete(streamId); }
    return { closed: true };
  },
};
