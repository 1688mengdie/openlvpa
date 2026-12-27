const RUNTIME_DIR = __OPENALGO_RUNTIME_DIR__;
const PAYLOAD_HASH = '__OPENALGO_PAYLOAD_HASH__';

const rawDict = await window.app.fs.readFile(RUNTIME_DIR + '/locales.json');
globalThis.__OPENALGO_DICT = typeof rawDict === 'string' ? JSON.parse(rawDict) : JSON.parse(new TextDecoder().decode(rawDict));

const statusEl = document.getElementById('status');
let lastKey = 'Starting OpenAlgo backend...';
const renderStatus = () => {
  if (statusEl) statusEl.textContent = window.app.t(globalThis.__OPENALGO_DICT[lastKey] || {}, lastKey);
};
const showFailure = (detail) => {
  if (statusEl) statusEl.textContent = 'OpenAlgo start failed: ' + String(detail || lastKey).slice(0, 180);
};
window.app.onLocaleChange(() => {
  if (statusEl && statusEl.style.display !== 'none') renderStatus();
});
renderStatus();

async function isUp() {
  try {
    const r = await fetch('/__openalgo_proxy_health', { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

async function main() {
  if (!(await isUp())) {
    lastKey = 'Starting OpenAlgo backend...';
    renderStatus();
    const py = RUNTIME_DIR + '/python/python.exe';
    let reply = {};
    try {
      const res = await window.app.shell.exec([py, RUNTIME_DIR + '/openalgo_start.py'], { cwd: RUNTIME_DIR, timeout: 120000 });
      const lines = String(res.stdout || '').trim().split(/\r?\n/);
      reply = JSON.parse(lines[lines.length - 1] || '{}');
      if (!reply.origin) {
        showFailure(reply.error || res.stderr || 'no proxy origin returned');
        return;
      }
    } catch (e) {
      showFailure(e && (e.message || e));
      return;
    }
    if (reply.origin !== window.location.origin) {
      window.location.replace(reply.origin + '/');
      return;
    }
    for (let i = 0; i < 10 && !(await isUp()); i++) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    if (!(await isUp())) {
      showFailure('proxy health check failed after launch');
      return;
    }
  }
  lastKey = 'Starting OpenAlgo interface...';
  renderStatus();
  try {
    if (!document.querySelector('link[data-openalgo-miniapp]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/__miniapp__/app.css';
      link.setAttribute('data-openalgo-miniapp', '');
      document.head.appendChild(link);
    }
    await import('/__miniapp__/entry.js');
    if (statusEl) statusEl.style.display = 'none';
  } catch (error) {
    showFailure(error && (error.message || error));
  }
}

await main();
