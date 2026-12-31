const errText = (e) => String(e && (e.message || e) || e).slice(0, 240);

const statusEl = document.getElementById('status');
let failedDetail = '';
const t = (key) => (globalThis.__OPENALGO_DICT && globalThis.__OPENALGO_DICT[key]) || key;
const errI18n = (text) => String(text || '').replace(/OPENALGO_[A-Z_]+/g, (code) => t(code));
const renderStatus = () => {
  if (!statusEl) return;
  statusEl.textContent = failedDetail ? errI18n(failedDetail) : t('Starting OpenAlgo backend...');
};
const showFailure = (detail) => {
  failedDetail = String(detail || '').slice(0, 300);
  if (statusEl) {
    statusEl.style.display = '';
    statusEl.textContent = errI18n(failedDetail);
  }
};
if (window.app && typeof window.app.onLocaleChange === 'function') {
  window.app.onLocaleChange((next) => {
    const lang = /zh[-_](tw|hk|mo|hant)/i.test(String(next || '')) ? 'zh-TW' : String(next || '').toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US';
    window.app.call('localeDict', { lang }).then((dict) => {
      if (dict) globalThis.__OPENALGO_DICT = dict;
      renderStatus();
    }).catch(renderStatus);
  });
}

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
    showFailure(t('OpenAlgo backend failed to start.') + ': ' + errI18n(errText(e)));
    return;
  }
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline && !failedDetail) {
    try {
      if (await backendHealthy()) {
        failedDetail = '';
        if (statusEl) statusEl.style.display = 'none';
        return;
      }
    } catch {}
    renderStatus();
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
})();
