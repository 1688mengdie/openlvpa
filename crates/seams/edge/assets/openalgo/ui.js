const RUNTIME_DIR = __OPENALGO_RUNTIME_DIR__;
const PAYLOAD_HASH = '__OPENALGO_PAYLOAD_HASH__';
void PAYLOAD_HASH;

const call = (m, p) => window.app.call(m, p || {});
const withTimeout = (p, ms, label) => Promise.race([
  p,
  new Promise((_, reject) => setTimeout(() => reject(new Error(label + ' 超时')), ms)),
]);
const errText = (e) => String(e && (e.message || e) || e).slice(0, 240);

try {
  const rawDict = await window.app.fs.readFile(RUNTIME_DIR + '/locales.json');
  globalThis.__OPENALGO_DICT = typeof rawDict === 'string' ? JSON.parse(rawDict) : JSON.parse(new TextDecoder().decode(rawDict));
} catch {
  globalThis.__OPENALGO_DICT = globalThis.__OPENALGO_DICT || {};
}

const statusEl = document.getElementById('status');
let lastKey = 'Starting OpenAlgo backend...';
let failedText = '';
const renderStatus = () => {
  if (statusEl) statusEl.textContent = failedText || window.app.t(globalThis.__OPENALGO_DICT[lastKey] || {}, lastKey);
};
const showFailure = (detail) => {
  failedText = String(detail || lastKey).slice(0, 300);
  if (statusEl) {
    statusEl.style.display = '';
    statusEl.textContent = failedText;
  }
};
const showBridgeFailure = (detail) => {
  showFailure('宿主桥不可用/版本过旧，请更新并重启最新桌面端。原始错误：' + errText(detail));
};
if (window.app && typeof window.app.onLocaleChange === 'function') {
  window.app.onLocaleChange(() => {
    if (statusEl && statusEl.style.display !== 'none' && !failedText) renderStatus();
  });
}
renderStatus();

async function health() {
  const r = await withTimeout(call('openalgo.health', {}), 8000, 'openalgo.health');
  return !!(r && r.ok === true);
}

async function main() {
  if (!window.app || typeof window.app.call !== 'function') {
    showBridgeFailure('window.app.call 不存在');
    return;
  }
  let up = false;
  try {
    up = await health();
  } catch (e) {
    showBridgeFailure(e);
    return;
  }
  if (!up) {
    lastKey = 'Starting OpenAlgo backend...';
    renderStatus();
    let lastErr = '';
    try {
      await withTimeout(call('openalgo.ensureStarted', {}), 75000, 'openalgo.ensureStarted');
    } catch (e) {
      lastErr = errText(e);
    }
    for (let i = 0; i < 60; i++) {
      try {
        if (await health()) { up = true; break; }
      } catch (e) {
        lastErr = errText(e);
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (!up) {
      showFailure('OpenAlgo 后端启动超时，请查看后端日志。最后错误：' + (lastErr || 'health check failed'));
      return;
    }
  }
  lastKey = 'Starting OpenAlgo interface...';
  renderStatus();
  try {
    const css = await withTimeout(call('openalgo.resource', { path: 'app.css' }), 20000, 'app.css').catch(() => null);
    if (css && css.text && !document.querySelector('style[data-openalgo-miniapp]')) {
      const style = document.createElement('style');
      style.setAttribute('data-openalgo-miniapp', '');
      style.textContent = css.text;
      document.head.appendChild(style);
    }
    const js = await withTimeout(call('openalgo.resource', { path: 'entry.js' }), 30000, 'entry.js');
    const url = URL.createObjectURL(new Blob([js.text], { type: 'text/javascript' }));
    try {
      await import(/* @vite-ignore */ url);
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    if (statusEl) statusEl.style.display = 'none';
  } catch (error) {
    showFailure('OpenAlgo 界面加载失败：' + errText(error));
  }
}

await main();
