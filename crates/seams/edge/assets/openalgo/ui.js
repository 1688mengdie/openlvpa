const RUNTIME_DIR = __OPENALGO_RUNTIME_DIR__;
const PAYLOAD_HASH = '__OPENALGO_PAYLOAD_HASH__';
void PAYLOAD_HASH;

const call = (m, p) => window.app.call(m, p || {});

try {
  const rawDict = await window.app.fs.readFile(RUNTIME_DIR + '/locales.json');
  globalThis.__OPENALGO_DICT = typeof rawDict === 'string' ? JSON.parse(rawDict) : JSON.parse(new TextDecoder().decode(rawDict));
} catch {
  globalThis.__OPENALGO_DICT = globalThis.__OPENALGO_DICT || {};
}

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

async function main() {
  try {
    await call('openalgo.ensureStarted', {});
  } catch (e) {
    showFailure(e && (e.message || e));
  }
  for (let i = 0; i < 90; i++) {
    try {
      const r = await call('openalgo.health', {});
      if (r && r.ok === true) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  lastKey = 'Starting OpenAlgo interface...';
  renderStatus();
  try {
    const css = await call('openalgo.resource', { path: 'app.css' }).catch(() => null);
    if (css && css.text && !document.querySelector('style[data-openalgo-miniapp]')) {
      const style = document.createElement('style');
      style.setAttribute('data-openalgo-miniapp', '');
      style.textContent = css.text;
      document.head.appendChild(style);
    }
    const js = await call('openalgo.resource', { path: 'entry.js' });
    const url = URL.createObjectURL(new Blob([js.text], { type: 'text/javascript' }));
    await import(/* @vite-ignore */ url);
    if (statusEl) statusEl.style.display = 'none';
  } catch (error) {
    showFailure(error && (error.message || error));
  }
}

await main();
