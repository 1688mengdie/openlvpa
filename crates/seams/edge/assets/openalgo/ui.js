const APP_DIR = "__OPENALGO_APP_DIR__";
const PYTHON_EXE = "__OPENALGO_PYTHON__";

const I18N = {
  starting: {
    'zh-CN': '正在启动 OpenAlgo 后端，首次初始化数据库可能需要数十秒…',
    'zh-TW': '正在啟動 OpenAlgo 後端，首次初始化資料庫可能需要數十秒…',
    'en-US': 'Starting OpenAlgo backend. First-time database setup may take a moment…',
  },
  enter: { 'zh-CN': '进入 OpenAlgo', 'zh-TW': '進入 OpenAlgo', 'en-US': 'Open OpenAlgo' },
  stop: { 'zh-CN': '停止后端', 'zh-TW': '停止後端', 'en-US': 'Stop backend' },
  retry: { 'zh-CN': '重试启动', 'zh-TW': '重試啟動', 'en-US': 'Retry' },
  stopping: { 'zh-CN': '正在停止 OpenAlgo 后端…', 'zh-TW': '正在停止 OpenAlgo 後端…', 'en-US': 'Stopping OpenAlgo backend…' },
  failed: { 'zh-CN': '启动失败', 'zh-TW': '啟動失敗', 'en-US': 'Startup failed' },
};

const statusEl = document.getElementById('status');
const startBtn = document.getElementById('start');
const stopBtn = document.getElementById('stop');
let busy = false;
let origin = null;

function text(key) {
  return window.app.t(I18N[key], I18N[key]['en-US']);
}

function render() {
  if (!busy) statusEl.textContent = statusEl.dataset.state === 'failed' ? `${text('failed')}: ${statusEl.dataset.detail || ''}` : statusEl.textContent;
  startBtn.textContent = statusEl.dataset.state === 'failed' ? text('retry') : text('enter');
  stopBtn.textContent = text('stop');
  startBtn.disabled = busy;
}

async function start() {
  if (busy) return;
  busy = true;
  statusEl.dataset.state = 'starting';
  statusEl.textContent = text('starting');
  startBtn.disabled = true;
  try {
    const res = await window.app.shell.exec([PYTHON_EXE, `${APP_DIR}/openalgo_start.py`], { cwd: `${APP_DIR}/app`, timeout: 60000 });
    const reply = JSON.parse(res.stdout.trim());
    origin = reply.origin;
    window.location.replace(`${origin}/`);
  } catch (error) {
    statusEl.dataset.state = 'failed';
    statusEl.dataset.detail = (error && error.message) || String(error);
    statusEl.textContent = `${text('failed')}: ${statusEl.dataset.detail}`;
    busy = false;
    render();
  }
}

async function stop() {
  if (busy) return;
  busy = true;
  statusEl.dataset.state = '';
  statusEl.textContent = text('stopping');
  startBtn.disabled = true;
  try {
    await window.app.shell.exec([PYTHON_EXE, `${APP_DIR}/openalgo_stop.py`], { cwd: APP_DIR, timeout: 30000 });
    origin = null;
    statusEl.textContent = '';
  } catch (error) {
    statusEl.dataset.state = 'failed';
    statusEl.dataset.detail = (error && error.message) || String(error);
  } finally {
    busy = false;
    render();
  }
}

startBtn.addEventListener('click', start);
stopBtn.addEventListener('click', stop);
window.app.onLocaleChange(() => render());
start();
