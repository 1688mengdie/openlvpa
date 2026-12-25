const RUNTIME_DIR = __OPENALGO_RUNTIME_DIR__;
const LOCALES = __OPENALGO_LOCALES__;

const statusEl = document.getElementById('status');
const startBtn = document.getElementById('start');
const stopBtn = document.getElementById('stop');
let busy = false;
let running = false;
let failedDetail = '';

function text(key) {
  return window.app.t(LOCALES.shell[key] || {}, key);
}

function render() {
  statusEl.dataset.state = failedDetail ? 'failed' : '';
  if (!busy) {
    statusEl.textContent = failedDetail
      ? `${text('failed')}: ${failedDetail}`
      : (running ? text('running') : '');
  }
  startBtn.textContent = failedDetail ? text('retry') : text('start');
  stopBtn.textContent = text('stop');
  startBtn.disabled = busy || (running && !failedDetail);
  stopBtn.disabled = busy || !running;
}

async function start() {
  if (busy) return;
  busy = true;
  failedDetail = '';
  statusEl.textContent = text('starting');
  render();
  try {
    const py = `${RUNTIME_DIR}/python/python.exe`;
    const res = await window.app.shell.exec([py, `${RUNTIME_DIR}/openalgo_start.py`], { cwd: RUNTIME_DIR, timeout: 120000 });
    const lines = String(res.stdout || '').trim().split(/\r?\n/);
    const reply = JSON.parse(lines[lines.length - 1] || '{}');
    if (!reply.origin) throw new Error('missing origin');
    running = true;
    window.postMessage({ type: 'openbitfun:openalgo-ready', origin: reply.origin, locales: LOCALES.ui, shell: LOCALES.shell }, '*');
  } catch (error) {
    failedDetail = (error && error.message) || String(error);
  } finally {
    busy = false;
    render();
  }
}

async function stop() {
  if (busy) return;
  busy = true;
  statusEl.textContent = text('stopping');
  startBtn.disabled = true;
  stopBtn.disabled = true;
  try {
    const py = `${RUNTIME_DIR}/python/python.exe`;
    await window.app.shell.exec([py, `${RUNTIME_DIR}/openalgo_stop.py`], { cwd: RUNTIME_DIR, timeout: 30000 });
    running = false;
    failedDetail = '';
  } catch (error) {
    failedDetail = (error && error.message) || String(error);
  } finally {
    busy = false;
    render();
  }
}

startBtn.addEventListener('click', start);
stopBtn.addEventListener('click', stop);
window.app.onLocaleChange(() => render());
render();
start();
