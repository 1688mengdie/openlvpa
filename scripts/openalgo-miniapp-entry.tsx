import 'openalgo-t-init';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './src/index.css';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { installGlobalErrorReporter } from '@/utils/errorReporter';
import App from './src/App.tsx';

const w = globalThis as any;
const BASE = 'http://openalgo.local/';
const call = (m: string, p: any = {}) => w.app.call(m, p || {});
const _origFetch = w.fetch.bind(w);
const _OrigXHR = w.XMLHttpRequest;
const _OrigWS = w.WebSocket;
const _OrigEventSource = w.EventSource;
const _origOpen = w.open ? w.open.bind(w) : null;
let memRoute = { pathname: '/', search: '', hash: '' };
try { memRoute = { pathname: w.location.pathname || '/', search: w.location.search || '', hash: w.location.hash || '' }; } catch {}

const u8ToB64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64ToU8 = (b64: string) => {
  const s = atob(b64 || '');
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

const cleanHeaders = (h: any) => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h || {})) {
    const lk = k.toLowerCase();
    if (['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(lk)) continue;
    out[lk] = String(v);
  }
  return out;
};

const isLoopback = (host: string) => host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
const parseUrl = (raw: any) => new URL(typeof raw === 'string' ? raw : String(raw), BASE);
const useBridge = (u: URL, raw: string) => {
  if (/^(blob|data):/i.test(raw)) return false;
  if (u.protocol === 'about:' || (raw.startsWith('/') && !raw.startsWith('//')) || isLoopback(u.hostname) || u.hostname === 'openalgo.local') return true;
  try { if (u.origin === w.location.origin) return true; } catch {}
  return false;
};
const toPath = (u: URL, raw: string) => {
  if (u.protocol === 'about:') {
    const i = raw.indexOf('/socket.io');
    if (i >= 0) return raw.slice(i);
    const p = raw.replace(/^about:\/\/?/, '');
    const slash = p.indexOf('/');
    if (slash >= 0) return p.slice(slash);
  }
  return u.pathname + u.search;
};

const cookieCsrf = () => {
  try {
    const m = (document.cookie || '').match(/(?:^|;\s*)(?:__Secure-)?csrf_token=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  } catch { return ''; }
};

const toHeaders = (h: any) => {
  const out: Record<string, string> = {};
  if (h) for (const [k, v] of new Headers(h).entries()) out[k] = v;
  return out;
};

const encodeBody = async (body: any, headers: Record<string, string>) => {
  if (body === undefined || body === null) return {} as { body?: string; bodyBase64?: string };
  if (typeof body === 'string') return { body };
  if (body instanceof URLSearchParams) {
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['content-type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
    return { body: body.toString() };
  }
  if (body instanceof ArrayBuffer) return { bodyBase64: u8ToB64(new Uint8Array(body)) };
  if (ArrayBuffer.isView(body)) return { bodyBase64: u8ToB64(new Uint8Array(body.buffer, body.byteOffset, body.byteLength)) };
  if (body instanceof Blob) return { bodyBase64: u8ToB64(new Uint8Array(await body.arrayBuffer())) };
  if (body instanceof FormData) {
    const res = new Response(body);
    const ct = res.headers.get('content-type');
    if (ct && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['content-type'] = ct;
    return { bodyBase64: u8ToB64(new Uint8Array(await res.arrayBuffer())) };
  }
  return { body: String(body) };
};

const openParams = async (method: string, path: string, headers: Record<string, string>, body: any, stream: boolean) => {
  const hdrs = cleanHeaders(headers);
  const upper = method.toUpperCase();
  const csrf = cookieCsrf();
  if (csrf && !['GET', 'HEAD', 'OPTIONS'].includes(upper) && !Object.keys(hdrs).some((k) => k.toLowerCase() === 'x-csrftoken')) hdrs['X-CSRFToken'] = csrf;
  const enc = await encodeBody(body, hdrs);
  return { method: upper, path: path.startsWith('/') ? path : '/' + path, headers: hdrs, ...enc, stream };
};

w.fetch = async (input: any, init: any = {}) => {
  const raw = typeof input === 'string' || input instanceof URL ? String(input) : String(input?.url || '');
  const u = new URL(raw || '/', BASE);
  if (!useBridge(u, raw)) return _origFetch(input, init);
  if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const headers = toHeaders(input instanceof Headers ? input : input?.headers);
  Object.assign(headers, toHeaders(init.headers));
  const method = init.method || input?.method || 'GET';
  const body = init.body !== undefined ? init.body : input && typeof input.arrayBuffer === 'function' && String(method).toUpperCase() !== 'GET' ? await input.clone().arrayBuffer() : undefined;
  const accept = String(Object.entries(headers).find(([k]) => k.toLowerCase() === 'accept')?.[1] || '');
  const r = await call('openalgo.http', await openParams(method, toPath(u, raw), headers, body, accept.includes('text/event-stream')));
  const hdrs = cleanHeaders(r.headers);
  if (r.stream === true && r.streamId) {
    const streamId = r.streamId;
    let done = false;
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (done) return;
        try {
          const res = await call('openalgo.streamRead', { streamId, maxWaitMs: 250 });
          for (const c of res?.chunks || []) controller.enqueue(b64ToU8(c));
          if (res?.done || res?.error) { done = true; controller.close(); }
        } catch (e) { done = true; controller.error(e); }
      },
      cancel() { done = true; call('openalgo.streamClose', { streamId }).catch(() => {}); },
    });
    return new Response(stream, { status: r.status || 200, headers: hdrs });
  }
  const bytes = r.bodyBase64 ? b64ToU8(r.bodyBase64) : new TextEncoder().encode(r.body ?? '');
  const empty = r.status === 204 || r.status === 304;
  return new Response(empty ? null : bytes, { status: r.status || 200, headers: hdrs });
};

w.__openalgoNavigate = (url: string) => {
  const u = new URL(String(url), BASE);
  const rel = u.pathname + u.search + u.hash;
  memRoute = { pathname: u.pathname, search: u.search, hash: u.hash };
  let ok = false;
  try { w.history.pushState({}, '', rel); ok = true; } catch {}
  if (!ok) {
    try { w.history.replaceState({}, '', rel); ok = true; } catch {}
  }
  if (!ok) {
    for (const [k, v] of [['pathname', u.pathname], ['search', u.search], ['hash', u.hash]] as const) {
      try { Object.defineProperty(w.location, k, { configurable: true, get: () => v }); } catch {}
    }
  }
  w.dispatchEvent(new PopStateEvent('popstate'));
};

try {
  w.history.replaceState({}, '', w.location.pathname && w.location.pathname !== 'srcdoc' ? w.location.pathname + w.location.search + w.location.hash : '/');
} catch {
  for (const [k, v] of [['pathname', memRoute.pathname || '/'], ['search', memRoute.search], ['hash', memRoute.hash]] as const) {
    try { Object.defineProperty(w.location, k, { configurable: true, get: () => v }); } catch {}
  }
}

document.addEventListener('click', (e: MouseEvent) => {
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!a || a.target === '_blank' || e.ctrlKey || e.metaKey || e.button !== 0) return;
  const raw = a.getAttribute('href') || '';
  if (raw.startsWith('http') && !isLoopback(new URL(raw, BASE).hostname)) return;
  e.preventDefault();
  w.__openalgoNavigate(raw);
});

class BridgeXHR {
  static UNSENT = 0; static OPENED = 1; static HEADERS_RECEIVED = 2; static LOADING = 3; static DONE = 4;
  readyState = 0; status = 0; statusText = ''; response: any = null; responseText = '';
  responseType: XMLHttpRequestResponseType = ''; timeout = 0; withCredentials = false; upload: any = {};
  onreadystatechange: any = null; onload: any = null; onerror: any = null; onabort: any = null; ontimeout: any = null;
  onloadstart: any = null; onloadend: any = null; onprogress: any = null;
  private _method = 'GET'; private _url = ''; private _reqHeaders: Record<string, string> = {};
  private _respHeaders: Record<string, string> = {}; private _aborted = false; private _native: any = null;

  open(method: string, url: string, _async = true) {
    this._method = method; this._url = String(url);
    const u = parseUrl(this._url);
    if (!useBridge(u, this._url)) {
      const x = new _OrigXHR();
      this._native = x;
      for (const k of ['readyState', 'status', 'statusText', 'response', 'responseText'] as const) {
        Object.defineProperty(this, k, { get: () => x[k], configurable: true });
      }
      for (const ev of ['readystatechange', 'load', 'error', 'abort', 'timeout', 'loadstart', 'loadend', 'progress'] as const) {
        x.addEventListener(ev, () => { (this as any)['on' + ev]?.call(this, { target: this }); });
      }
      x.open(method, url, _async);
      for (const [k, v] of Object.entries(this._reqHeaders)) x.setRequestHeader(k, v);
      return;
    }
    this._setReady(1);
  }
  setRequestHeader(k: string, v: string) { if (this._native) this._native.setRequestHeader(k, v); else this._reqHeaders[k] = v; }
  getResponseHeader(k: string) {
    if (this._native) return this._native.getResponseHeader(k);
    const hit = Object.entries(this._respHeaders).find(([key]) => key.toLowerCase() === k.toLowerCase());
    return hit ? hit[1] : null;
  }
  getAllResponseHeaders() {
    if (this._native) return this._native.getAllResponseHeaders();
    return Object.entries(this._respHeaders).map(([k, v]) => `${k}: ${v}\r\n`).join('');
  }
  overrideMimeType(t: string) { this._native?.overrideMimeType(t); }
  abort() {
    this._aborted = true;
    if (this._native) { this._native.abort(); return; }
    this.readyState = 4; this.status = 0;
    this.onreadystatechange?.call(this, { target: this }); this.onabort?.call(this, { target: this });
  }
  private _setReady(n: number) { this.readyState = n; this.onreadystatechange?.call(this, { target: this }); }
  async send(body?: any) {
    if (this._native) { this._native.send(body); return; }
    this._aborted = false;
    try {
      const u = parseUrl(this._url);
      const p = await openParams(this._method, toPath(u, this._url), this._reqHeaders, body, false);
      if (this._aborted) return;
      const r = await call('openalgo.http', p);
      if (this._aborted) return;
      this.status = r.status || 0;
      this._respHeaders = cleanHeaders(r.headers);
      const bytes = r.bodyBase64 ? b64ToU8(r.bodyBase64) : new TextEncoder().encode(r.body ?? '');
      const text = new TextDecoder().decode(bytes);
      this.responseText = text;
      if (this.responseType === 'json') { try { this.response = JSON.parse(text); } catch { this.response = null; } }
      else if (this.responseType === 'arraybuffer') this.response = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      else if (this.responseType === 'blob') this.response = new Blob([bytes]);
      else this.response = text;
      this._setReady(2); this._setReady(4);
      this.onload?.call(this, { target: this });
    } catch {
      if (this._aborted) return;
      this.status = 0; this._setReady(4);
      this.onerror?.call(this, { target: this });
    }
  }
}
(w as any).XMLHttpRequest = BridgeXHR;

class BridgeEventSource {
  static CONNECTING = 0; static OPEN = 1; static CLOSED = 2;
  url: string; readyState = 0; onopen: any = null; onmessage: any = null; onerror: any = null;
  private _listeners: Record<string, Function[]> = {};
  private _closed = false; private _streamId = ''; private _retry = 3000; private _timer: any = null;
  constructor(url: string, init?: EventSourceInit) {
    this.url = String(url);
    if (_OrigEventSource && !useBridge(parseUrl(this.url), this.url)) return new _OrigEventSource(url, init) as any;
    void this._connect();
  }
  addEventListener(type: string, fn: Function) { (this._listeners[type] ||= []).push(fn); }
  removeEventListener(type: string, fn: Function) { this._listeners[type] = (this._listeners[type] || []).filter((f) => f !== fn); }
  dispatchEvent(ev: any) { this._emit(ev.type, ev); return true; }
  private _emit(type: string, ev: any) {
    (this as any)['on' + type]?.call(this, ev);
    for (const fn of [...(this._listeners[type] || [])]) fn.call(this, ev);
  }
  private _fail() {
    if (this._closed) return;
    if (this._streamId) call('openalgo.streamClose', { streamId: this._streamId }).catch(() => {});
    this._streamId = ''; this.readyState = 0;
    this._emit('error', new Event('error'));
    if (!this._closed) this._timer = setTimeout(() => void this._connect(), this._retry);
  }
  private async _connect() {
    if (this._closed) return;
    this.readyState = 0;
    try {
      const u = parseUrl(this.url);
      const r = await call('openalgo.http', { method: 'GET', path: toPath(u, this.url), headers: { Accept: 'text/event-stream', 'Cache-Control': 'no-cache' }, stream: true });
      if (this._closed) { if (r.streamId) call('openalgo.streamClose', { streamId: r.streamId }); return; }
      if (!r.stream || !r.streamId) { this._fail(); return; }
      this._streamId = r.streamId;
      this.readyState = 1;
      this._emit('open', new Event('open'));
      await this._loop(r.streamId);
    } catch { this._fail(); }
  }
  private async _loop(streamId: string) {
    let pending = new Uint8Array(0);
    while (!this._closed && this._streamId === streamId) {
      try {
        const res = await call('openalgo.streamRead', { streamId, maxWaitMs: 250 });
        const chunks: Uint8Array[] = res?.chunks?.length ? res.chunks.map(b64ToU8) : [];
        for (const c of chunks) {
          const next = new Uint8Array(pending.length + c.length);
          next.set(pending); next.set(c, pending.length);
          pending = next;
        }
        pending = this._drain(pending);
        if (res?.done || res?.error) break;
      } catch { break; }
    }
    if (this._streamId === streamId) { this._streamId = ''; this._fail(); }
  }
  private _drain(buf: Uint8Array) {
    let start = 0;
    for (let i = 0; i < buf.length; i++) {
      let end = -1, sep = 0;
      if (buf[i] === 10 && buf[i + 1] === 10) { end = i; sep = 2; }
      else if (buf[i] === 13 && buf[i + 1] === 10 && buf[i + 2] === 13 && buf[i + 3] === 10) { end = i; sep = 4; }
      if (end < 0) continue;
      const block = new TextDecoder().decode(buf.subarray(start, end)).replace(/\r\n/g, '\n');
      start = end + sep; i = start - 1;
      let type = '', id = ''; const data: string[] = [];
      for (const line of block.split('\n')) {
        if (!line || line.startsWith(':')) continue;
        const colon = line.indexOf(':');
        const field = colon < 0 ? line : line.slice(0, colon);
        let value = colon < 0 ? '' : line.slice(colon + 1);
        if (value.startsWith(' ')) value = value.slice(1);
        if (field === 'event') type = value;
        else if (field === 'data') data.push(value);
        else if (field === 'id') id = value;
        else if (field === 'retry' && /^\d+$/.test(value)) this._retry = Number(value);
      }
      if (data.length) this._emit(type || 'message', new MessageEvent(type || 'message', { data: data.join('\n'), lastEventId: id }));
    }
    return buf.slice(start);
  }
  close() {
    this._closed = true; this.readyState = 2;
    if (this._timer) clearTimeout(this._timer);
    if (this._streamId) { call('openalgo.streamClose', { streamId: this._streamId }).catch(() => {}); this._streamId = ''; }
  }
}
(w as any).EventSource = BridgeEventSource;

class BridgeWebSocket {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
  readonly url: string; readyState = 0; binaryType = 'arraybuffer';
  onopen: any = null; onmessage: any = null; onclose: any = null; onerror: any = null;
  private _listeners: Record<string, Function[]> = {};
  private _socketId = ''; private _stopped = false;
  constructor(url: string, protocols?: string | string[]) {
    let u: URL;
    try { u = new URL(String(url), 'ws://127.0.0.1:8765/'); } catch { return new _OrigWS(url, protocols as any) as any; }
    if ((u.protocol !== 'ws:' && u.protocol !== 'wss:') || (!isLoopback(u.hostname) && u.hostname !== 'openalgo.local')) {
      return new _OrigWS(url, protocols as any) as any;
    }
    this.url = String(url);
    const fixed = `ws://127.0.0.1:${u.port || '8765'}${u.pathname}${u.search}`;
    void call('openalgo.wsOpen', { url: fixed }).then((r) => {
      if (this._stopped || !r?.socketId) { if (r?.socketId) call('openalgo.wsClose', { socketId: r.socketId }); return; }
      this._socketId = r.socketId; this.readyState = 1;
      this._emit('open', new Event('open'));
      void this._poll();
    }).catch((e) => {
      if (this._stopped) return;
      this._stopped = true; this.readyState = 3;
      this._emit('error', new Event('error'));
      this._emit('close', new CloseEvent('close', { code: 1006, reason: String(e?.message || e) }));
    });
  }
  addEventListener(type: string, fn: Function) { (this._listeners[type] ||= []).push(fn); }
  removeEventListener(type: string, fn: Function) { this._listeners[type] = (this._listeners[type] || []).filter((f) => f !== fn); }
  private _emit(type: string, ev: any) {
    (this as any)['on' + type]?.call(this, ev);
    for (const fn of [...(this._listeners[type] || [])]) fn.call(this, ev);
  }
  private async _poll() {
    while (!this._stopped && this.readyState === 1 && this._socketId) {
      try {
        const r = await call('openalgo.wsPoll', { socketId: this._socketId });
        for (const m of r?.messages || []) {
          let data: any;
          if (m && typeof m === 'object' && m.type === 'binary') {
            const u8 = b64ToU8(m.dataBase64 || '');
            data = this.binaryType === 'blob' ? new Blob([u8]) : u8.buffer;
          } else {
            data = m && typeof m === 'object' ? (m.data ?? '') : String(m);
          }
          this._emit('message', new MessageEvent('message', { data }));
        }
        if (r?.closed || r?.error) { this._finish(); return; }
      } catch { this._finish(); return; }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  private _finish() {
    if (this._stopped) return;
    this._stopped = true; this.readyState = 3;
    if (this._socketId) { call('openalgo.wsClose', { socketId: this._socketId }).catch(() => {}); this._socketId = ''; }
    this._emit('close', new CloseEvent('close', { code: 1000 }));
  }
  send(data: any) {
    if (this.readyState !== 1 || !this._socketId) return;
    const socketId = this._socketId;
    if (typeof data === 'string') {
      call('openalgo.wsSend', { socketId, data }).catch(() => {});
    } else if (data instanceof ArrayBuffer) {
      call('openalgo.wsSend', { socketId, dataBase64: u8ToB64(new Uint8Array(data)) }).catch(() => {});
    } else if (ArrayBuffer.isView(data)) {
      call('openalgo.wsSend', { socketId, dataBase64: u8ToB64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) }).catch(() => {});
    } else if (data instanceof Blob) {
      void data.arrayBuffer().then((buf) => {
        if (this.readyState === 1 && this._socketId) return call('openalgo.wsSend', { socketId: this._socketId, dataBase64: u8ToB64(new Uint8Array(buf)) });
      }).catch(() => {});
    } else {
      call('openalgo.wsSend', { socketId, data: String(data) }).catch(() => {});
    }
  }
  close(_code = 1000, _reason = '') {
    if (this.readyState === 3) return;
    this.readyState = 2;
    this._finish();
  }
}
(w as any).WebSocket = BridgeWebSocket;

w.open = (url?: string, target?: string, features?: string) => {
  const raw = String(url || '');
  const u = parseUrl(raw);
  if ((u.protocol === 'http:' || u.protocol === 'https:') && useBridge(u, raw)) {
    void call('openalgo.http', { method: 'GET', path: u.pathname + u.search }).then((r) => {
      const bytes = r.bodyBase64 ? b64ToU8(r.bodyBase64) : new TextEncoder().encode(r.body ?? '');
      const cd = Object.entries(r.headers || {}).find(([k]) => k.toLowerCase() === 'content-disposition')?.[1] || '';
      const nameMatch = String(cd).match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
      const name = decodeURIComponent(nameMatch ? nameMatch[1] : '') || u.pathname.split('/').filter(Boolean).pop() || 'download';
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: r.headers?.['content-type'] || 'application/octet-stream' }));
      const a = document.createElement('a');
      a.href = blobUrl; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    }).catch(() => {});
    return null;
  }
  if (w.app?.system?.openExternal && raw) { void w.app.system.openExternal(raw); return null; }
  return _origOpen ? _origOpen(raw, target, features) : null;
};

installGlobalErrorReporter();
try { w.location.reload = () => w.__openalgoNavigate(memRoute.pathname || '/'); } catch {}
const root = createRoot(document.getElementById('root')!);
const Host = () => {
  const [locale, setLocale] = useState<string>(() => w.app?.locale || 'en-US');
  useEffect(() => {
    w.app.onLocaleChange((next: string) => setLocale(next));
  }, []);
  return (
    <StrictMode>
      <ErrorBoundary>
        <App key={locale} />
      </ErrorBoundary>
    </StrictMode>
  );
};
root.render(<Host />);
