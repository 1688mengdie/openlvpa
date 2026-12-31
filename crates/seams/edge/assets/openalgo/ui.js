// ==BLOB_LOADER_START==
const CHUNK_ROOT = String(window.__OPENALGO_CHUNK_DIR__ || '').replace(/[\\/]+$/, '');
const readChunkText = (rel) => window.app.fs.readFile(CHUNK_ROOT + '/' + rel, { encoding: 'utf8' });
const joinRel = (baseRel, spec) => {
  const out = baseRel ? baseRel.split('/').slice(0, -1) : [];
  for (const part of String(spec).replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else out.push(part); }
    else out.push(part);
  }
  return out.join('/');
};
const STATIC_IMPORT_RE = /\b(?:import|export)\s*(?!\()\s*(?:[^'";()]*?\bfrom\s*)?(['"])(\.[^'"]+)\1/g;
const DYN_IMPORT_RE = /\bimport\(\s*(['"])(\.[^'"]+)\1\s*\)/g;
const textCache = new Map();
const urlCache = new Map();
const getText = (rel) => {
  if (!textCache.has(rel)) {
    textCache.set(rel, Promise.resolve(readChunkText(rel)).then((r) => {
      const s = typeof r === 'string' ? r : String(r?.content ?? '');
      if (!s) throw new Error('Empty chunk: ' + rel);
      return s;
    }).catch((err) => { textCache.delete(rel); throw err; }));
  }
  return textCache.get(rel);
};
const loadUrl = (rel, trail = []) => {
  if (trail.includes(rel)) return Promise.reject(new Error('Circular static chunk dependency: ' + [...trail, rel].join(' -> ')));
  if (urlCache.has(rel)) return urlCache.get(rel);
  const nextTrail = [...trail, rel];
  const promise = (async () => {
    const code = await getText(rel);
    const replacements = [];
    for (const m of code.matchAll(STATIC_IMPORT_RE)) {
      const spec = m[2];
      const end = m.index + m[0].length;
      replacements.push({ start: end - spec.length - 2, end, text: JSON.stringify(await loadUrl(joinRel(rel, spec), nextTrail)) });
    }
    for (const m of code.matchAll(DYN_IMPORT_RE)) {
      const target = joinRel(rel, m[2]);
      replacements.push({ start: m.index, end: m.index + m[0].length, text: 'globalThis.__oaImport(' + JSON.stringify(target) + ')' });
    }
    replacements.sort((a, b) => b.start - a.start);
    let out = code;
    for (const r of replacements) out = out.slice(0, r.start) + r.text + out.slice(r.end);
    return URL.createObjectURL(new Blob([out], { type: 'text/javascript' }));
  })().catch((err) => { urlCache.delete(rel); throw err; });
  urlCache.set(rel, promise);
  return promise;
};
globalThis.__oaImport = (rel) => loadUrl(rel).then((u) => import(u));
// ==BLOB_LOADER_END==

const SHELL_ZH_CN = { 'Starting OpenAlgo backend...': '正在启动 OpenAlgo 后端，首次初始化可能需要数十秒…', 'OpenAlgo backend failed to start.': 'OpenAlgo 后端启动失败' };
const SHELL_ZH_TW = { 'Starting OpenAlgo backend...': '正在啟動 OpenAlgo 後端，首次初始化可能需要數十秒…', 'OpenAlgo backend failed to start.': 'OpenAlgo 後端啟動失敗' };
const shellT = (key) => {
  const lang = String(window.app?.locale || document.documentElement.lang || 'en-US').toLowerCase();
  const dict = /^zh[-_]?(tw|hk|mo|hant)/.test(lang) ? SHELL_ZH_TW : lang.startsWith('zh') ? SHELL_ZH_CN : null;
  return dict && dict[key] ? dict[key] : key;
};
const errText = (e) => String(e && (e.message || e) || e).slice(0, 240);
const statusEl = document.getElementById('status');
let failedDetail = '';
let started = false;
const renderStatus = () => {
  if (!statusEl) return;
  statusEl.textContent = failedDetail || shellT('Starting OpenAlgo backend...');
};
const showFailure = (detail) => {
  failedDetail = String(detail || '').slice(0, 300);
  if (statusEl) {
    statusEl.style.display = '';
    statusEl.textContent = failedDetail;
  }
};
window.app?.onLocaleChange?.(() => renderStatus());

const backendHealthy = async () => {
  const res = await window.app.call('http', { path: '/health/status', method: 'GET' });
  return res && res.status === 200;
};

void (async () => {
  try {
    renderStatus();
    if (!window.app || typeof window.app.shell?.exec !== 'function') throw new Error('window.app.shell.exec unavailable');
    const r = await window.app.shell.exec(['python/python.exe', 'openalgo_start.py'], { timeout: 60000 });
    if (!r || r.exit_code !== 0) throw new Error(r?.stderr || r?.stdout || 'exit_code ' + (r && r.exit_code));
  } catch (e) {
    console.error('[OpenAlgo] backend launch failed:', e);
    showFailure(shellT('OpenAlgo backend failed to start.') + ': ' + errText(e));
    return;
  }
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline && !failedDetail) {
    try {
      if (await backendHealthy()) {
        if (started) return;
        started = true;
        if (statusEl) statusEl.style.display = 'none';
        const entryUrl = await loadUrl('entry.js');
        await import(entryUrl);
        return;
      }
    } catch (e) {
      console.error('[OpenAlgo] miniapp entry load failed:', e);
      showFailure(errText(e));
      return;
    }
    renderStatus();
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
})();
