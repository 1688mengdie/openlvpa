const call = (m, p) => window.app.call(m, p || {});
const errText = (e) => String(e && (e.message || e) || e).slice(0, 240);

try {
  globalThis.__OPENALGO_DICT = await call('locales', {});
} catch {
  globalThis.__OPENALGO_DICT = globalThis.__OPENALGO_DICT || {};
}

const statusEl = document.getElementById('status');
let failedText = '';
const renderStatus = () => {
  if (statusEl) statusEl.textContent = failedText || window.app.t(globalThis.__OPENALGO_DICT['Starting OpenAlgo backend...'] || {}, 'Starting OpenAlgo backend...');
};
const showFailure = (detail) => {
  failedText = String(detail || '').slice(0, 300);
  if (statusEl) {
    statusEl.style.display = '';
    statusEl.textContent = failedText;
  }
};
if (window.app && typeof window.app.onLocaleChange === 'function') {
  window.app.onLocaleChange(() => {
    if (statusEl && statusEl.style.display !== 'none' && !failedText) renderStatus();
  });
}
renderStatus();

try {
  if (!window.app || typeof window.app.shell?.exec !== 'function') throw new Error('window.app.shell.exec unavailable');
  const r = await window.app.shell.exec(['python/python.exe', 'openalgo_start.py'], { timeout: 60000 });
  if (!r || r.exit_code !== 0) throw new Error(r?.stderr || r?.stdout || 'exit_code ' + (r && r.exit_code));
} catch (e) {
  failedText = window.app.t(globalThis.__OPENALGO_DICT['OpenAlgo backend failed to start.'] || {}, 'OpenAlgo backend failed to start.') + ': ' + errText(e);
  if (statusEl) {
    statusEl.style.display = '';
    statusEl.textContent = failedText;
  }
}
