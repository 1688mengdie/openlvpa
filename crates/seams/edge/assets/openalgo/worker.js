const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const RUNTIME_FILE = path.join(process.cwd(), 'openalgo-runtime.json');
const LOCALES_FILE = path.join(process.cwd(), 'locales.json');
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

async function http(params) {
  const method = String(params.method || 'GET').toUpperCase();
  const rawPath = params.path || '/';
  const isData = rawPath.startsWith('/lvpa-data/');
  const info = runtimeInfo();
  const port = isData ? info.data_port : info.port;
  if (isData && (typeof port !== 'number' || port <= 0 || port > 65535)) {
    return jsonResult(503, { status: 'error', message: 'lvpa-data service not ready' });
  }
  if (typeof port !== 'number' || port <= 0 || port > 65535) {
    return jsonResult(503, { status: 'error', message: 'OpenAlgo backend not ready' });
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

  let body;
  if (params.bodyBase64) body = Buffer.from(params.bodyBase64, 'base64');
  else if (params.body !== undefined && params.body !== null) body = String(params.body);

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

function shellExec(params) {
  const args = Array.isArray(params.args) ? params.args.map(String) : [];
  if (!args.length) return Promise.resolve({ stdout: '', stderr: 'shell.exec requires args array', exit_code: 1 });
  const program = path.resolve(process.cwd(), args[0]);
  const script = args[1] ? path.resolve(process.cwd(), args[1]) : '';
  const pyOk = program.toLowerCase() === path.resolve(process.cwd(), 'python/python.exe').toLowerCase();
  const scriptOk = [path.resolve(process.cwd(), 'openalgo_start.py'), path.resolve(process.cwd(), 'openalgo_stop.py')].map((p) => p.toLowerCase()).includes(script.toLowerCase());
  if (!pyOk || !scriptOk) {
    return Promise.resolve({ stdout: '', stderr: 'Command not in allowlist', exit_code: 1 });
  }
  return new Promise((resolve) => {
    execFile(program, args.slice(1), {
      cwd: process.cwd(),
      timeout: Number(params.timeout) || 60000,
      windowsHide: true,
      env: { ...process.env, OPENLVPA_HOST_PID: String(process.ppid) },
    }, (err, stdout, stderr) => {
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || (err ? err.message : '')), exit_code: err && typeof err.code === 'number' ? err.code : (err ? 1 : 0) });
    });
  });
}

module.exports = {
  http,
  streamClose: ({ streamId } = {}) => {
    const c = controllers.get(streamId);
    if (c) { c.abort(); controllers.delete(streamId); }
    return { closed: true };
  },
  locales: () => {
    try { return JSON.parse(fs.readFileSync(LOCALES_FILE, 'utf8')); } catch { return {}; }
  },
  'shell.exec': shellExec,
};
