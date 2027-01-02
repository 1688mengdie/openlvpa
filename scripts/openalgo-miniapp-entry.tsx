import { StrictMode, useContext, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './src/index.css';
import ROWS from './.miniapp-locales-data';
import { LocaleContext } from 'virtual:openalgo-i18n';

const w = globalThis as any;
const BASE = 'http://127.0.0.1/';
const call = (m: string, p: any = {}) => w.app.call(m, p || {});
const t = (key: string, values?: Array<string | number>): string => {
  const row = (ROWS as Record<string, Record<string, string>>)[key];
  if (!row) return String(key);
  const text = w.app?.t ? w.app.t(row, key) : (row?.['en-US'] ?? key);
  if (!values) return text;
  return text.replace(/\{(\d+)\}/g, (m: string, d: string) => {
    const i = Number(d);
    return i < values.length ? String(values[i]) : m;
  });
};
w.__openalgoT = t;
let nextStreamId = 0;
const allocStreamId = () => 's' + Date.now().toString(36) + '-' + (++nextStreamId);
const _origFetch = w.fetch.bind(w);
const _OrigXHR = w.XMLHttpRequest;
const _OrigEventSource = w.EventSource;
const _OrigWebSocket = w.WebSocket;
const _origOpen = w.open ? w.open.bind(w) : null;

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

type StreamChannel = { push: (u8: Uint8Array) => void; end: (err?: any) => void };
const streamChannels = new Map<string, StreamChannel>();
w.app.on('worker:stream', (d: any) => {
  const ch = d && streamChannels.get(d.id);
  if (!ch) return;
  if (d.dataBase64) ch.push(b64ToU8(d.dataBase64));
  if (d.done) { streamChannels.delete(d.id); ch.end(d.error ? new Error(d.error) : undefined); }
});
const streamBody = (streamId: string) => {
  const queue: Uint8Array[] = [];
  let wake: (() => void) | null = null;
  let finished = false;
  let failure: any = null;
  streamChannels.set(streamId, {
    push: (u8) => { queue.push(u8); if (wake) { const fn = wake; wake = null; fn(); } },
    end: (err) => { finished = true; failure = err; if (wake) { const fn = wake; wake = null; fn(); } },
  });
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      while (!queue.length && !finished) await new Promise<void>((r) => { wake = r; });
      if (queue.length) { controller.enqueue(queue.shift()!); return; }
      streamChannels.delete(streamId);
      if (failure) controller.error(failure); else controller.close();
    },
    cancel() {
      finished = true;
      streamChannels.delete(streamId);
      call('streamClose', { streamId }).catch(() => {});
    },
  });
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
  if (/^(blob|data|ws|wss):/i.test(raw)) return false;
  return u.protocol === 'about:' || (raw.startsWith('/') && !raw.startsWith('//')) || isLoopback(u.hostname);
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

const openParams = async (method: string, path: string, headers: Record<string, string>, body: any, stream: boolean, timeoutMs?: number) => {
  const hdrs = cleanHeaders(headers);
  const upper = method.toUpperCase();
  const enc = await encodeBody(body, hdrs);
  return { method: upper, path: path.startsWith('/') ? path : '/' + path, headers: hdrs, ...enc, stream, ...(timeoutMs && timeoutMs > 0 ? { timeoutMs } : {}) };
};

w.fetch = async (input: any, init: any = {}) => {
  const raw = typeof input === 'string' || input instanceof URL ? String(input) : String(input?.url || '');
  const u = new URL(raw || '/', BASE);
  if (!useBridge(u, raw)) return _origFetch(input, init);
  if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const headers = toHeaders(input instanceof Headers ? input : input?.headers);
  Object.assign(headers, toHeaders(init.headers));
  const method = init.method || input?.method || 'GET';
  const requestBody = init.body !== undefined ? init.body : input && typeof input.arrayBuffer === 'function' && String(method).toUpperCase() !== 'GET' ? await input.clone().arrayBuffer() : undefined;
  const accept = String(Object.entries(headers).find(([k]) => k.toLowerCase() === 'accept')?.[1] || '');
  const timeoutMs = Number(init?.timeoutMs || (input && input.timeoutMs) || 0) || undefined;
  const params = await openParams(method, toPath(u, raw), headers, requestBody, accept.includes('text/event-stream'), timeoutMs);
  const signal = init.signal as AbortSignal | undefined;
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const preId = params.stream ? allocStreamId() : '';
  const responseStream = preId ? streamBody(preId) : null;
  let r: any;
  try {
    r = await new Promise<any>((resolve, reject) => {
      const cleanup = () => { if (timer) clearTimeout(timer); signal?.removeEventListener('abort', onAbort); };
      const timer = params.stream ? null : setTimeout(() => { cleanup(); reject(new Error('OpenAlgo bridge http request timed out')); }, (params.timeoutMs || 25000) + 5000);
      const onAbort = () => { cleanup(); reject(new DOMException('Aborted', 'AbortError')); };
      signal?.addEventListener('abort', onAbort, { once: true });
      Promise.resolve(call('http', preId ? { ...params, streamId: preId } : params)).then(
        (v) => { cleanup(); resolve(v); },
        (e) => { cleanup(); reject(e); },
      );
    });
  } catch (e) {
    if (responseStream) {
      streamChannels.delete(preId);
      responseStream.cancel().catch(() => {});
    }
    throw e;
  }
  const hdrs = cleanHeaders(r.headers);
  if (responseStream && r.stream === true && r.streamId) {
    return new Response(responseStream, { status: r.status || 200, headers: hdrs });
  }
  if (responseStream) {
    streamChannels.delete(preId);
    responseStream.cancel().catch(() => {});
  }
  const bytes = r.bodyBase64 ? b64ToU8(r.bodyBase64) : new TextEncoder().encode(r.body ?? '');
  const empty = r.status === 204 || r.status === 304;
  const redirected = hdrs['x-openalgo-redirected'] === '1';
  const finalUrl = hdrs['x-openalgo-final-url'] || '';
  delete hdrs['x-openalgo-redirected'];
  delete hdrs['x-openalgo-final-url'];
  const resp = new Response(empty ? null : bytes, { status: r.status || 200, headers: hdrs });
  if (redirected) {
    Object.defineProperty(resp, 'redirected', { value: true, configurable: true });
    if (finalUrl) Object.defineProperty(resp, 'url', { value: finalUrl, configurable: true });
  }
  return resp;
};

w.__oaLoadCustomModule = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load indicator ${url}: ${res.status}`);
  const src = await res.text();
  const u = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  try {
    return await import(/* @vite-ignore */ u);
  } finally {
    URL.revokeObjectURL(u);
  }
};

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
      const p = await openParams(this._method, toPath(u, this._url), this._reqHeaders, body, false, this.timeout > 0 ? this.timeout : undefined);
      if (this._aborted) return;
      const r = await call('http', p);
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
  private _closeStream(id: string) {
    const ch = streamChannels.get(id);
    streamChannels.delete(id);
    ch?.end();
    call('streamClose', { streamId: id }).catch(() => {});
  }
  private _fail() {
    if (this._closed) return;
    if (this._streamId) this._closeStream(this._streamId);
    this._streamId = ''; this.readyState = 0;
    this._emit('error', new Event('error'));
    if (!this._closed) this._timer = setTimeout(() => void this._connect(), this._retry);
  }
  private async _connect() {
    if (this._closed) return;
    this.readyState = 0;
    const streamId = allocStreamId();
    this._streamId = streamId;
    const body = streamBody(streamId);
    try {
      const u = parseUrl(this.url);
      const r = await call('http', { method: 'GET', path: toPath(u, this.url), headers: { Accept: 'text/event-stream', 'Cache-Control': 'no-cache' }, stream: true, streamId });
      if (this._closed || this._streamId !== streamId) {
        streamChannels.delete(streamId);
        call('streamClose', { streamId }).catch(() => {});
        return;
      }
      if (!r.stream || r.streamId !== streamId) { this._fail(); return; }
      this.readyState = 1;
      this._emit('open', new Event('open'));
      const reader = body.getReader();
      let pending = new Uint8Array(0);
      while (!this._closed && this._streamId === streamId) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && value.length) {
          const next = new Uint8Array(pending.length + value.length);
          next.set(pending); next.set(value, pending.length);
          pending = this._drain(next);
        }
      }
      if (this._streamId === streamId) this._fail();
    } catch { this._fail(); }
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
    if (this._streamId) { this._closeStream(this._streamId); this._streamId = ''; }
  }
}
(w as any).EventSource = BridgeEventSource;

type BridgeWsEntry = { _onWorkerEvent: (ev: any) => void };
const wsBridgeSockets = new Map<string, BridgeWsEntry>();
w.app.on('worker:ws', (ev: any) => {
  if (ev && ev.id && wsBridgeSockets.has(ev.id)) wsBridgeSockets.get(ev.id)!._onWorkerEvent(ev);
});
let nextBridgeWsId = 0;

class BridgeWebSocket {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
  CONNECTING = 0; OPEN = 1; CLOSING = 2; CLOSED = 3;
  url: string; readyState = 0; binaryType: string = 'arraybuffer';
  bufferedAmount = 0; extensions = ''; protocol = '';
  onopen: any = null; onmessage: any = null; onclose: any = null; onerror: any = null;
  private _id = '';
  private _closed = false;
  private _listeners: Record<string, Function[]> = {};
  private _sendQueue: any[] = [];
  constructor(url: string | URL, protocols?: string | string[]) {
    const raw = String(url);
    const u = parseUrl(raw);
    if (!_OrigWebSocket || (u.protocol !== 'ws:' && u.protocol !== 'wss:') || !isLoopback(u.hostname)) {
      return protocols !== undefined ? new _OrigWebSocket(url, protocols) : new _OrigWebSocket(url);
    }
    this.url = raw;
    this._id = `bws-${Date.now()}-${++nextBridgeWsId}`;
    wsBridgeSockets.set(this._id, this);
    call('wsOpen', { id: this._id, url: raw }).catch(() => {
      this._onWorkerEvent({ id: this._id, type: 'error' });
      this._onWorkerEvent({ id: this._id, type: 'close', code: 1006, reason: 'connect failed', wasClean: false });
    });
  }
  addEventListener(type: string, fn: Function) { (this._listeners[type] ||= []).push(fn); }
  removeEventListener(type: string, fn: Function) { this._listeners[type] = (this._listeners[type] || []).filter((f) => f !== fn); }
  dispatchEvent(ev: any) { this._emit(ev.type, ev); return true; }
  private _emit(type: string, ev: any) {
    (this as any)['on' + type]?.call(this, ev);
    for (const fn of [...(this._listeners[type] || [])]) fn.call(this, ev);
  }
  private _sendNow(data: any) {
    if (typeof data === 'string') {
      call('wsSend', { id: this._id, data }).catch(() => {});
    } else if (data instanceof Blob) {
      data.arrayBuffer().then((ab) => call('wsSend', { id: this._id, dataBase64: u8ToB64(new Uint8Array(ab)) })).catch(() => {});
    } else if (data instanceof ArrayBuffer) {
      call('wsSend', { id: this._id, dataBase64: u8ToB64(new Uint8Array(data)) }).catch(() => {});
    } else if (ArrayBuffer.isView(data)) {
      call('wsSend', { id: this._id, dataBase64: u8ToB64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) }).catch(() => {});
    } else {
      call('wsSend', { id: this._id, data: String(data) }).catch(() => {});
    }
  }
  _onWorkerEvent(ev: any) {
    if (this._closed && ev.type !== 'close') {
      if (ev.type === 'open') call('wsClose', { id: this._id, code: 1000, reason: '' }).catch(() => {});
      return;
    }
    if (ev.type === 'open') {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      this._emit('open', new Event('open'));
      for (const item of this._sendQueue.splice(0)) this._sendNow(item);
    } else if (ev.type === 'message') {
      if (this.readyState !== 1) return;
      let payload: any = ev.data;
      if (ev.dataBase64 !== undefined) {
        const u8 = b64ToU8(ev.dataBase64);
        payload = this.binaryType === 'blob' ? new Blob([u8]) : u8.buffer;
      }
      this._emit('message', new MessageEvent('message', { data: payload }));
    } else if (ev.type === 'error') {
      this._emit('error', new Event('error'));
    } else if (ev.type === 'close') {
      if (this.readyState === 3) return;
      this._closed = false;
      this.readyState = 3;
      wsBridgeSockets.delete(this._id);
      this._emit('close', new CloseEvent('close', { code: ev.code ?? 1006, reason: ev.reason || '', wasClean: !!ev.wasClean }));
    }
  }
  send(data: any) {
    if (this.readyState === 0) { this._sendQueue.push(data); return; }
    if (this.readyState !== 1) throw new Error('WebSocket is not open');
    this._sendNow(data);
  }
  close(code?: number, reason?: string) {
    if (this.readyState === 2 || this.readyState === 3) return;
    const c = code === undefined ? 1000 : code;
    this.readyState = 2;
    this._closed = true;
    this._sendQueue.length = 0;
    call('wsClose', { id: this._id, code: c, reason: reason || '' }).catch(() => {});
  }
}
(w as any).WebSocket = BridgeWebSocket;

const isExternalUrl = (raw: string) => {
  try {
    const u = parseUrl(raw);
    return (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:') && !useBridge(u, raw);
  } catch { return false; }
};

const openExternalUrl = (raw: string) => {
  if (w.app?.system?.openExternal) {
    void Promise.resolve(w.app.system.openExternal(raw)).catch(() => {
      if (_origOpen) _origOpen(raw, '_blank', 'noopener,noreferrer');
    });
    return null;
  }
  return _origOpen ? _origOpen(raw, '_blank', 'noopener,noreferrer') : null;
};
w.__openalgoOpenExternal = openExternalUrl;

w.open = (url?: string, target?: string, features?: string) => {
  const raw = String(url || '');
  const u = parseUrl(raw);
  if ((u.protocol === 'http:' || u.protocol === 'https:') && useBridge(u, raw)) {
    void call('http', { method: 'GET', path: u.pathname + u.search }).then((r) => {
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
  if (isExternalUrl(raw)) return openExternalUrl(u.href);
  return _origOpen ? _origOpen(raw, target, features) : null;
};

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0) return;
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!a) return;
  const raw = a.getAttribute('href') || '';
  if (!raw || raw.startsWith('#')) return;
  if (isExternalUrl(raw)) {
    e.preventDefault();
    e.stopPropagation();
    openExternalUrl(parseUrl(raw).href);
    return;
  }
  const u = parseUrl(raw);
  if ((u.protocol === 'http:' || u.protocol === 'https:') && ((raw.startsWith('/') && !raw.startsWith('//')) || isLoopback(u.hostname) || u.origin === location.origin)) {
    e.preventDefault();
    e.stopPropagation();
    w.__openalgoNavigate?.(u.pathname + u.search, a.hasAttribute('download'));
  }
}, true);

const EXTERNAL_LOGIN_KEY = 'The system browser does not share this MiniApp session. After it opens, sign in to OpenAlgo with your username and password in the system browser first if not logged in, then select the broker again to complete authorization; returning to this window will sync the broker session automatically.';
const MINIAPP_LOGIN_KEY = 'Sign in to OpenAlgo in MiniApp once to sync the broker session.';
let externalLoginPending = false;
let authNotice: { kind: 'external' | 'login'; text: string } | null = null;
let lastResumeAt = 0;
let resumeCooldownUntil = 0;
let resumeInFlight: Promise<void> | null = null;

const notifyAuthState = () => {
  w.dispatchEvent?.(new CustomEvent('openalgo-auth-notice'));
};

const openNativeBrokerEntry = async () => {
  const info = await call('backendInfo', {});
  const baseUrl = String(info?.baseUrl || '').replace(/\/+$/, '');
  if (!baseUrl) throw new Error('OpenAlgo backend unavailable');
  externalLoginPending = true;
  lastResumeAt = 0;
  openExternalUrl(baseUrl + '/broker');
  authNotice = { kind: 'external', text: EXTERNAL_LOGIN_KEY };
  notifyAuthState();
};

const resumeBrokerAfterReturn = (): Promise<void> => {
  if (resumeInFlight) return resumeInFlight;
  if (Date.now() < resumeCooldownUntil) return Promise.resolve();
  if (Date.now() - lastResumeAt < 30000) return Promise.resolve();
  lastResumeAt = Date.now();
  resumeInFlight = (async () => {
    try {
      const st = await fetch('/auth/session-status', { credentials: 'include' });
      const sd = st.ok ? await st.json() : null;
      if (sd?.status === 'success' && sd.logged_in && sd.broker) {
        await syncBrokerSession();
        if (authNotice) { authNotice = null; notifyAuthState(); }
        externalLoginPending = false;
        return;
      }
      if (!sd?.authenticated) {
        authNotice = { kind: 'login', text: MINIAPP_LOGIN_KEY };
        notifyAuthState();
        return;
      }
      if (!externalLoginPending) return;
      const r = await fetch('/auth/broker/resume', { method: 'POST', credentials: 'include', headers: { Accept: 'application/json' } });
      if (r.status === 429) {
        resumeCooldownUntil = Date.now() + 10 * 60 * 1000;
        return;
      }
      if (r.status === 401) {
        authNotice = { kind: 'login', text: MINIAPP_LOGIN_KEY };
        notifyAuthState();
        return;
      }
      if (r.ok) {
        const ok = await syncBrokerSession();
        if (ok) {
          externalLoginPending = false;
          if (authNotice) { authNotice = null; notifyAuthState(); }
        }
      }
    } catch {} finally {
      resumeInFlight = null;
    }
  })();
  return resumeInFlight;
};

w.__openalgoOpenBrokerLogin = async (raw: string, nav: (p: string) => void) => {
  const s = String(raw || '/');
  const u = parseUrl(s);
  if ((s.startsWith('/') && !s.startsWith('//')) || isLoopback(u.hostname) || u.origin === location.origin) {
    const p = u.pathname + u.search;
    try {
      const r = await fetch(p, { credentials: 'include', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } });
      const loc = r.headers.get('location');
      if (loc) {
        const lu = new URL(loc, BASE);
        if (!isLoopback(lu.hostname)) {
          await openNativeBrokerEntry();
          return;
        }
      }
      const ct = String(r.headers.get('content-type') || '');
      if (ct.includes('application/json')) {
        const d = await r.json();
        if (r.ok && d?.status === 'success') {
          await syncBrokerSession();
          nav(d.redirect || '/dashboard');
          return;
        }
        if (d?.status === 'totp_required') { nav('/login'); return; }
        if (r.status === 429) { nav('/rate-limited'); return; }
        if (d?.code) { nav('/broker?error=' + encodeURIComponent(d.code)); return; }
        if (r.status === 401 || r.status === 403) { nav('/login'); return; }
        nav('/broker');
        return;
      }
      const text = ct.includes('text/html') ? await r.text() : '';
      const m = text ? text.match(/window\.location(?:\.href\s*=\s*|\.replace\s*\(\s*)["']([^"']+)["']/) : null;
      if (m) {
        const tu = new URL(m[1], BASE);
        if (!isLoopback(tu.hostname)) { await openNativeBrokerEntry(); return; }
        nav(tu.pathname + tu.search);
        return;
      }
      const fp = r.headers.get('x-openalgo-final-path') || p;
      if (!fp.startsWith('/login')) await syncBrokerSession();
      nav(fp);
    } catch {
      nav('/broker');
    }
    return;
  }
  try { await openNativeBrokerEntry(); } catch { nav('/broker'); }
};

w.__openalgoAuthNoticeSubscribe = (cb: () => void) => {
  const handler = () => cb();
  window.addEventListener('openalgo-auth-notice', handler);
  return () => window.removeEventListener('openalgo-auth-notice', handler);
};
w.__openalgoAuthNoticeGet = () => authNotice;
w.__openalgoAuthNoticeClear = () => { if (authNotice) { authNotice = null; notifyAuthState(); } };

let activateBound = false;
const bindActivateOnce = () => {
  if (activateBound) return;
  activateBound = true;
  w.app?.onActivate?.(() => { void resumeBrokerAfterReturn(); });
};

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const DOC_KEYS: string[] = [
  'README.md', 'README.zh-CN.md', 'README.en.md', 'INSTALL.md', 'DISCLAIMER.md', 'CHANGELOG.md',
  'CONTRIBUTING.md', 'CONTRIBUTING_CN.md', 'SECURITY.md', 'SECURITY_CN.md', 'CODE_OF_CONDUCT.md',
  'docs/INDEX.md',
  'docs/agent/agent-roles-and-prompts.md', 'docs/agent/model-and-modes.md', 'docs/agent/multi-agent-trading-workflow.md',
  'docs/agent/openalgo-mcp.md', 'docs/agent/openalgo-native-conversion.md',
  'docs/getting-started/brokers-and-data.md', 'docs/getting-started/first-run-and-apikey.md',
  'docs/getting-started/indicators-and-charts.md', 'docs/getting-started/installation.md',
  'docs/getting-started/paper-trading-and-analyzer.md',
  'docs/remote-i18n-ops/directories-and-backup.md', 'docs/remote-i18n-ops/i18n.md',
  'docs/remote-i18n-ops/remote-access.md', 'docs/remote-i18n-ops/troubleshooting-and-faq.md',
  'docs/strategy/custom-indicators.md', 'docs/strategy/openscript.md', 'docs/strategy/python-strategies.md',
  'docs/strategy/sixiang-qiankun.md',
  'docs/releasing/verify-downloads.md', 'docs/releasing/verify-downloads.zh-CN.md',
];
const DOC_INDEX: Record<string, string> = Object.fromEntries(DOC_KEYS.map((k) => [k, '1']));
const docDirname = (key: string) => {
  const i = key.lastIndexOf('/');
  return i < 0 ? '' : key.slice(0, i);
};
const normalizeDocPath = (base: string, rel: string) => {
  const parts = (base ? base + '/' : '') + rel;
  const out: string[] = [];
  for (const seg of parts.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop(); else out.push(seg);
  }
  return out.join('/');
};
const resolveDocKey = (href: string, current: string, docs: Record<string, string>): string | null => {
  const clean = (href || '').split('#')[0].trim();
  if (!clean) return null;
  let decoded = clean;
  try { decoded = decodeURIComponent(clean); } catch {}
  const rel = decoded.replace(/^\.\//, '');
  for (const cand of [normalizeDocPath(docDirname(current), decoded), rel, decoded.replace(/^\/+/, '')]) {
    if (Object.prototype.hasOwnProperty.call(docs, cand)) return cand;
  }
  return null;
};
const renderInlineMd = (s: string, current: string, docs: Record<string, string>) => {
  const codes: string[] = [];
  let out = escapeHtml(s).replace(/`([^`\n]+)`/g, (_, c) => {
    codes.push(`<code style="background:rgba(128,128,128,0.22);padding:1px 4px;border-radius:3px">${c}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+[^)]*)?\)/g, (_, label, url) => {
    const target = resolveDocKey(url, current, docs);
    if (target) return `<a href="#" data-doc="${target}" style="color:#60a5fa;text-decoration:underline">${label}</a>`;
    if (/^https?:\/\//i.test(url)) return `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color:#60a5fa;text-decoration:underline">${label}</a>`;
    const rawPath = String(url || '').split('#')[0].trim();
    if (!rawPath || /^[a-z][a-z0-9+.-]*:/i.test(rawPath)) return label;
    let decoded = rawPath;
    try { decoded = decodeURIComponent(rawPath); } catch {}
    const repoRel = normalizeDocPath(docDirname(current), decoded);
    if (!repoRel || repoRel.startsWith('..')) return label;
    const repoUrl = `https://github.com/1688mengdie/openlvpa/blob/main/${repoRel.split('/').map(encodeURIComponent).join('/')}`;
    return `<a href="${repoUrl}" target="_blank" rel="noopener noreferrer" style="color:#60a5fa;text-decoration:underline">${label}</a>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
};
const renderMarkdown = (md: string, current: string, docs: Record<string, string>) => {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let i = 0;
  let list: string | null = null;
  const closeList = () => { if (list) { html.push(list === 'ul' ? '</ul>' : '</ol>'); list = null; } };
  const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line.trim())) {
      closeList();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) buf.push(lines[i++]);
      i++;
      html.push(`<pre style="background:#0b0d11;color:#d7dde8;padding:12px;border-radius:6px;overflow:auto;font-size:12px;line-height:1.5"><code>${escapeHtml(buf.join('\n'))}</code></pre>`);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1].length;
      html.push(`<h${level} style="margin:14px 0 8px;line-height:1.35">${renderInlineMd(heading[2], current, docs)}</h${level}>`);
      i++;
      continue;
    }
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      closeList();
      const head = cells(line).map((c) => `<th style="border:1px solid #333a46;padding:5px 8px;text-align:left">${renderInlineMd(c, current, docs)}</th>`).join('');
      i += 2;
      const rows: string[] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push('<tr>' + cells(line).map((c) => `<td style="border:1px solid #333a46;padding:5px 8px">${renderInlineMd(c, current, docs)}</td>`).join('') + '</tr>');
        i++;
      }
      html.push(`<div style="overflow:auto"><table style="border-collapse:collapse;margin:8px 0;width:100%"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`);
      continue;
    }
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (ul || ol) {
      const kind = ul ? 'ul' : 'ol';
      if (list && list !== kind) closeList();
      if (!list) { list = kind; html.push(kind === 'ul' ? '<ul style="margin:6px 0;padding-left:22px">' : '<ol style="margin:6px 0;padding-left:22px">'); }
      html.push(`<li style="margin:3px 0">${renderInlineMd((ul || ol)![1], current, docs)}</li>`);
      i++;
      continue;
    }
    closeList();
    if (!line.trim()) html.push('<div style="height:6px"></div>');
    else if (/^>\s?/.test(line)) html.push(`<blockquote style="border-left:3px solid #3b82f6;margin:6px 0;padding:2px 12px;opacity:0.9">${renderInlineMd(line.replace(/^>\s?/, ''), current, docs)}</blockquote>`);
    else html.push(`<p style="margin:4px 0;line-height:1.65">${renderInlineMd(line, current, docs)}</p>`);
    i++;
  }
  closeList();
  return html.join('');
};
const DOC_CATEGORIES: Array<{ key: string; match: (k: string) => boolean }> = [
  { key: 'Getting started', match: (k) => /^README(\..+)?\.md$/.test(k) || k === 'INSTALL.md' || k === 'docs/INDEX.md' || k.startsWith('docs/getting-started/') },
  { key: 'Agent and MCP', match: (k) => /agent|mcp/i.test(k) },
  { key: 'Strategy and indicators', match: (k) => /strategy|indicator|openscript/i.test(k) },
  { key: 'Disclaimer and licenses', match: (k) => /^(DISCLAIMER|LICENSE|NOTICE|CHANGELOG|CONTRIBUTING|SECURITY|CODE_OF_CONDUCT)/i.test(k) },
  { key: 'Remote access and operations', match: () => true },
];
const DocsOverlay = ({ initialKey, onClose }: { initialKey: string; onClose: () => void }) => {
  useContext(LocaleContext);
  const docs = DOC_INDEX;
  const keys = DOC_KEYS;
  const [current, setCurrent] = useState(initialKey && docs[initialKey] !== undefined ? initialKey : 'README.md');
  const [cache, setCache] = useState<Record<string, string>>({});
  const [docText, setDocText] = useState<string | null>(() => cache[initialKey] ?? null);
  const [docError, setDocError] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    let cancelled = false;
    setDocError('');
    if (cache[current] !== undefined) {
      setDocText(cache[current]);
      return;
    }
    setDocText(null);
    call('doc', { key: current }).then((r: any) => {
      if (cancelled) return;
      const text = typeof r === 'string' ? r : String(r?.content ?? '');
      setCache((prev) => ({ ...prev, [current]: text }));
      setDocText(text);
    }).catch((err: any) => {
      if (cancelled) return;
      setDocError(String(err?.message || err || 'Failed to load document'));
    });
    return () => { cancelled = true; };
  }, [current]);
  const html = docText !== null ? renderMarkdown(docText, current, docs) : '';
  const listItems = DOC_CATEGORIES.map((cat) => ({
    cat,
    items: keys.filter((k) => DOC_CATEGORIES.find((c) => c.match(k))?.key === cat.key),
  })).filter((group) => group.items.length > 0);
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(0,0,0,0.62)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ width: 'min(1100px,94vw)', height: '86vh', background: '#14171c', color: '#e6e8eb', borderRadius: 10, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 12px 40px rgba(0,0,0,0.5)', fontSize: 13 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderBottom: '1px solid #2a303b', background: '#1b2029' }}>
          <strong style={{ fontSize: 14 }}>{t('User guide and documentation')}</strong>
          <span style={{ opacity: 0.65, fontSize: 12, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{current}</span>
          <a href="https://github.com/1688mengdie/openlvpa" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); openExternalUrl('https://github.com/1688mengdie/openlvpa'); }} style={{ color: '#60a5fa', fontSize: 12, textDecoration: 'none' }}>{t('Full source code (AGPL-3.0)')}</a>
          <button type="button" onClick={onClose} style={{ background: '#2b3342', color: '#e6e8eb', border: '1px solid #3c4658', borderRadius: 5, padding: '4px 12px', cursor: 'pointer', fontSize: 12 }}>{t('Close documentation')}</button>
        </div>
        <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
          <div style={{ width: 'clamp(140px,24vw,250px)', flexShrink: 0, borderRight: '1px solid #2a303b', overflowY: 'auto', padding: '8px 0', background: '#181c24' }}>
            {listItems.map(({ cat, items }) => {
              return (
                <div key={cat.key} style={{ marginBottom: 8 }}>
                  <div style={{ padding: '5px 14px', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', opacity: 0.6 }}>{t(cat.key)}</div>
                  {items.map((k) => (
                    <div key={k} onClick={() => setCurrent(k)} style={{ padding: '4px 14px 4px 22px', cursor: 'pointer', fontSize: 12, background: k === current ? '#26324a' : 'transparent', color: k === current ? '#93c5fd' : 'inherit', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={k}>
                      {k.replace(/^docs\//, '')}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <div key={current} style={{ flex: 1, overflowY: 'auto', padding: '14px 28px 32px', lineHeight: 1.6 }}
            onClick={(e) => {
              const a = (e.target as Element | null)?.closest?.('a[data-doc]') as HTMLAnchorElement | null;
              if (a) { e.preventDefault(); const next = a.getAttribute('data-doc'); if (next && docs[next] !== undefined) setCurrent(next); }
            }}>
            {docError ? <div style={{ opacity: 0.85 }}>{t('Failed to load document')}: {docError}</div> : docText === null ? <div style={{ opacity: 0.7 }}>{t('Loading...')}</div> : <div dangerouslySetInnerHTML={{ __html: html }} />}
          </div>
        </div>
      </div>
    </div>
  );
};
const DocsLauncher = () => {
  useContext(LocaleContext);
  const [open, setOpen] = useState<string | null>(null);
  const btnStyle: any = { background: 'rgba(30,34,42,0.85)', color: '#d1d5db', border: '1px solid rgba(128,128,128,0.35)', borderRadius: 4, padding: '2px 8px', fontSize: 11, cursor: 'pointer' };
  return (
    <>
      <div style={{ position: 'fixed', right: 8, bottom: 6, zIndex: 9999, display: 'flex', gap: 6, alignItems: 'center' }}>
        <button type="button" style={btnStyle} onClick={() => setOpen('README.md')}>{t('Open documentation')}</button>
        <button type="button" style={btnStyle} onClick={() => setOpen(DOC_INDEX['DISCLAIMER.md'] !== undefined ? 'DISCLAIMER.md' : 'README.md')}>{t('Disclaimer')}</button>
        <a href="https://github.com/1688mengdie/openlvpa" onClick={(e) => { e.preventDefault(); openExternalUrl('https://github.com/1688mengdie/openlvpa'); }} style={{ fontSize: 11, opacity: 0.8, padding: '1px 6px', borderRadius: 4, background: 'rgba(128,128,128,0.12)', textDecoration: 'none' }}>{t('Full source code (AGPL-3.0)')}</a>
        <a href="https://github.com/1688mengdie/openlvpa/blob/main/LICENSE-AGPL-3.0" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); openExternalUrl('https://github.com/1688mengdie/openlvpa/blob/main/LICENSE-AGPL-3.0'); }} style={{ fontSize: 11, opacity: 0.8, padding: '1px 6px', borderRadius: 4, background: 'rgba(128,128,128,0.12)', textDecoration: 'none' }}>{t('License')}</a>
      </div>
      {open !== null ? <DocsOverlay initialKey={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
};

const STORAGE_SHIM_KEY = 'openalgo.localStorage';
const PRELOAD_TIMEOUT_MS = 3000;
const FLUSH_DELAY_MS = 200;

type BridgeStorage = { get: (key: string) => Promise<unknown>; set: (key: string, value: unknown) => Promise<unknown> };

const createMemoryStorage = (map: Map<string, string>, onWrite?: () => void): Storage => ({
  get length() { return map.size; },
  key(index: number) {
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= map.size) return null;
    let n = 0;
    for (const k of map.keys()) {
      if (n === i) return k;
      n++;
    }
    return null;
  },
  getItem(key: string) {
    const k = String(key);
    return map.has(k) ? map.get(k)! : null;
  },
  setItem(key: string, value: string) {
    map.set(String(key), String(value));
    onWrite?.();
  },
  removeItem(key: string) {
    map.delete(String(key));
    onWrite?.();
  },
  clear() {
    map.clear();
    onWrite?.();
  },
});

const nativeStorageUsable = (name: 'localStorage' | 'sessionStorage'): boolean => {
  try {
    window[name].getItem('');
    return true;
  } catch {
    return false;
  }
};

const defineWindowStorage = (name: 'localStorage' | 'sessionStorage', value: Storage) => {
  try {
    Object.defineProperty(window, name, { configurable: true, value });
  } catch {
    try { (window as any)[name] = value; } catch {}
  }
};

const memoryMaps = (): Record<string, Map<string, string>> => {
  if (!w.__openalgoMemoryMaps) w.__openalgoMemoryMaps = {};
  return w.__openalgoMemoryMaps;
};

const installOpenAlgoStorageShim = async (): Promise<void> => {
  try {
    const bridge: BridgeStorage | undefined = (w.app as any)?.storage;
    const canBridge = !!bridge && typeof bridge.get === 'function' && typeof bridge.set === 'function';
    if (!nativeStorageUsable('localStorage')) {
      const maps = memoryMaps();
      const map = maps.localStorage || (maps.localStorage = new Map<string, string>());
      let pending: ReturnType<typeof setTimeout> | undefined;
      const scheduleFlush = () => {
        if (!canBridge) return;
        if (pending !== undefined) clearTimeout(pending);
        pending = setTimeout(() => {
          pending = undefined;
          try {
            void Promise.resolve(bridge.set(STORAGE_SHIM_KEY, Object.fromEntries(map))).catch(() => {});
          } catch {
          }
        }, FLUSH_DELAY_MS);
      };
      defineWindowStorage('localStorage', createMemoryStorage(map, scheduleFlush));
      if (canBridge) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const stored = await Promise.race([
            Promise.resolve(bridge.get(STORAGE_SHIM_KEY)),
            new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), PRELOAD_TIMEOUT_MS); }),
          ]);
          if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
            for (const [k, v] of Object.entries(stored)) {
              if (!map.has(k)) map.set(k, String(v));
            }
          }
        } catch {
        } finally {
          if (timer !== undefined) clearTimeout(timer);
        }
      }
    }
    if (!nativeStorageUsable('sessionStorage')) {
      const maps = memoryMaps();
      const map = maps.sessionStorage || (maps.sessionStorage = new Map<string, string>());
      defineWindowStorage('sessionStorage', createMemoryStorage(map));
    }
  } catch (err) {
    console.error('[openlvpa] storage shim failed', err);
  }
};

try {
  await installOpenAlgoStorageShim();
} catch (err) {
  console.error('[openlvpa] storage shim bootstrap failed', err);
}

let bootModules: any = null;
let bootError = '';
let syncBrokerSession: () => Promise<boolean> = async () => false;

try {
  bootModules = await Promise.all([
    import('@/components/ErrorBoundary'),
    import('@/utils/errorReporter'),
    import('./src/App.tsx'),
    import('@/components/auth/AuthSync'),
  ]);
  bootModules[1].installGlobalErrorReporter();
  syncBrokerSession = bootModules[3].syncBrokerSession;
} catch (err) {
  console.error('[openlvpa] miniapp startup failed', err);
  bootError = String((err as any)?.message || err);
}

const ErrorBoundary: any = bootModules ? bootModules[0].ErrorBoundary : null;
const App: any = bootModules ? bootModules[2].default : null;
const root = createRoot(document.getElementById('root')!);

const BootFailure = () => (
  <div style={{ padding: 24, font: '14px/1.5 sans-serif', color: '#e6e8eb', background: '#14171c', minHeight: '100vh', boxSizing: 'border-box' }}>
    <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{bootError}</pre>
    <button type="button" onClick={() => window.location.reload()} style={{ marginTop: 12, padding: '6px 16px', cursor: 'pointer' }}>{t('Retry')}</button>
  </div>
);

const Host = () => {
  const [locale, setLocale] = useState(w.app?.locale || '');
  const [backendState, setBackendState] = useState<'starting' | 'ready' | 'offline'>('starting');
  useEffect(() => {
    const handlers = w.app?._lifecycleHandlers?.localeChange;
    const cb = (next?: string) => setLocale(next || w.app?.locale || '');
    w.app?.onLocaleChange?.(cb);
    return () => {
      if (Array.isArray(handlers)) {
        const i = handlers.indexOf(cb);
        if (i >= 0) handlers.splice(i, 1);
      }
    };
  }, []);
  const [notice, setNotice] = useState<{ kind: 'external' | 'login'; text: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    let everReady = false;
    let lastEnsureAt = 0;
    const ensure = () => {
      const now = Date.now();
      if (now - lastEnsureAt < 5000) return;
      lastEnsureAt = now;
      Promise.resolve(call('ensureBackend', {})).catch(() => {});
    };
    const check = () => call('http', { method: 'GET', path: '/health/status', timeoutMs: 4000 })
      .then((r: any) => {
        if (cancelled) return;
        let parsed: any = null;
        try { parsed = r && typeof r.body === 'string' ? JSON.parse(r.body) : r?.body; } catch { parsed = null; }
        if ((r?.status === 200 || r?.status === 503) && parsed && parsed.serviceId === 'openalgo') { everReady = true; setBackendState('ready'); }
        else { setBackendState(everReady ? 'offline' : 'starting'); ensure(); }
      })
      .catch(() => {
        if (cancelled) return;
        setBackendState(everReady ? 'offline' : 'starting');
        ensure();
      });
    ensure();
    void check();
    const timer = setInterval(() => { if (!cancelled) void check(); }, 3000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);
  useEffect(() => {
    const syncNotice = () => setNotice(w.__openalgoAuthNoticeGet());
    const unsub = w.__openalgoAuthNoticeSubscribe(syncNotice);
    syncNotice();
    bindActivateOnce();
    const onFocus = () => { void resumeBrokerAfterReturn(); };
    const onVis = () => { if (document.visibilityState === 'visible') void resumeBrokerAfterReturn(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      unsub?.();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  const banner = backendState === 'ready' ? '' : t(backendState === 'starting' ? 'OpenAlgo backend starting...' : 'OpenAlgo backend offline, retrying...');
  return (
    <StrictMode>
      <ErrorBoundary>
        <LocaleContext.Provider value={locale}>
          <App />
          <DocsLauncher />
        </LocaleContext.Provider>
        {banner ? <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100001, textAlign: 'center', fontSize: 12, padding: '2px 8px', background: 'rgba(30,34,42,0.92)', color: '#d1d5db', pointerEvents: 'none' }}>{banner}</div> : null}
        {notice ? (
          <div style={{ position: 'fixed', top: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 100002, fontSize: 12, padding: '6px 12px', background: 'rgba(30,34,42,0.95)', color: '#d1d5db', border: '1px solid rgba(128,128,128,0.4)', borderRadius: 6, display: 'flex', gap: 8, alignItems: 'center' }}>
            <span>{t(notice.text)}</span>
            {notice.kind === 'login' ? <button type="button" onClick={() => { setNotice(null); w.__openalgoNavigate?.('/login'); }} style={{ background: '#2b3342', color: '#e6e8eb', border: '1px solid #3c4658', borderRadius: 4, padding: '2px 8px', cursor: 'pointer', fontSize: 12 }}>{t('Sign in to sync')}</button> : null}
            <button type="button" onClick={() => w.__openalgoAuthNoticeClear()} style={{ background: 'transparent', color: '#9ca3af', border: 'none', cursor: 'pointer', fontSize: 12 }}>×</button>
          </div>
        ) : null}
      </ErrorBoundary>
    </StrictMode>
  );
};
root.render(bootModules ? <Host /> : <BootFailure />);
