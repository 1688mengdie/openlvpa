const call = (m, p) => window.app.call(m, p || {});
const errText = (e) => String(e && (e.message || e) || e).slice(0, 240);

try {
  globalThis.__OPENALGO_DICT = await call('locales', {});
} catch {
  globalThis.__OPENALGO_DICT = globalThis.__OPENALGO_DICT || {};
}

const statusEl = document.getElementById('status');
let failedDetail = '';
const t = (key) => window.app.t(globalThis.__OPENALGO_DICT[key] || {}, key);
const errI18n = (text) => String(text || '').replace(/LVPA_DATA_[A-Z_]+|OPENALGO_BACKEND_NOT_READY/g, (code) => t(code));
const renderStatus = () => {
  if (statusEl) statusEl.textContent = failedDetail ? errI18n(failedDetail) : t('Starting OpenAlgo backend...');
};
const showFailure = (detail) => {
  failedDetail = String(detail || '').slice(0, 300);
  if (statusEl) {
    statusEl.style.display = '';
    statusEl.textContent = errI18n(failedDetail);
  }
};
if (window.app && typeof window.app.onLocaleChange === 'function') {
  window.app.onLocaleChange(renderStatus);
}
renderStatus();

try {
  if (!window.app || typeof window.app.shell?.exec !== 'function') throw new Error('window.app.shell.exec unavailable');
  const r = await window.app.shell.exec(['python/python.exe', 'openalgo_start.py'], { timeout: 60000 });
  if (!r || r.exit_code !== 0) throw new Error(r?.stderr || r?.stdout || 'exit_code ' + (r && r.exit_code));
} catch (e) {
  showFailure(t('OpenAlgo backend failed to start.') + ': ' + errI18n(errText(e)));
}
