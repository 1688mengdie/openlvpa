const RUNTIME_DIR = __OPENALGO_RUNTIME_DIR__;
const PAYLOAD_HASH = '__OPENALGO_PAYLOAD_HASH__';
const PROXY_ORIGIN = 'http://127.0.0.1:19731';

const rawDict = await window.app.fs.readFile(RUNTIME_DIR + '/locales.json');
globalThis.__OPENALGO_DICT = typeof rawDict === 'string' ? JSON.parse(rawDict) : JSON.parse(new TextDecoder().decode(rawDict));

const statusEl = document.getElementById('status');
let lastKey = 'Starting OpenAlgo backend...';
const renderStatus = () => {
  if (statusEl) statusEl.textContent = window.app.t(globalThis.__OPENALGO_DICT[lastKey] || {}, lastKey);
};
window.app.onLocaleChange(() => {
  if (statusEl && statusEl.style.display !== 'none') renderStatus();
});
renderStatus();

async function isUp() {
  try {
    const r = await fetch(PROXY_ORIGIN + '/__openalgo_proxy_health', { signal: AbortSignal.timeout(1500) });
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
    try {
      const res = await window.app.shell.exec([py, RUNTIME_DIR + '/openalgo_start.py'], { cwd: RUNTIME_DIR, timeout: 120000 });
      const lines = String(res.stdout || '').trim().split(/\r?\n/);
      const reply = JSON.parse(lines[lines.length - 1] || '{}');
      if (res.code !== 0 || !reply.origin) {
        lastKey = 'OpenAlgo backend failed to start.';
        renderStatus();
        return;
      }
    } catch {
      lastKey = 'OpenAlgo backend failed to start.';
      renderStatus();
      return;
    }
    for (let i = 0; i < 10 && !(await isUp()); i++) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    if (!(await isUp())) {
      lastKey = 'OpenAlgo backend failed to start.';
      renderStatus();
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
    lastKey = 'OpenAlgo backend failed to start.';
    renderStatus();
    if (statusEl && error && error.message) statusEl.textContent += ': ' + error.message;
  }
}

await main();
