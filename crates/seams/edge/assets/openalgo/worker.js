const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const BACKEND_DIR = 'backend';
const ENV_FILE = '.env';
const APP_ENTRY = 'app.py';
const RUNTIME_DIR = path.join('python', 'current');
const RUNTIME_BIN = process.platform === 'win32'
  ? path.join('Scripts', 'python.exe')
  : path.join('bin', 'python3');


const I18N = {
  'zh-CN': {
    'Dashboard': '仪表盘', 'Positions': '持仓', 'Orderbook': '订单簿', 'Tradebook': '成交簿',
    'Trading': '交易', 'Agent': '智能体', 'Platforms': '平台', 'Strategies': '策略',
    'Logs': '日志', 'Tools': '工具', 'Holdings': '库存', 'Alerts': '告警',
    'Settings': '设置', 'Search': '搜索', 'Admin': '管理', 'Profile': '个人资料',
    'Orders': '订单', 'Positions & Holdings': '持仓与库存', 'Sandbox': '沙盒', 'Analytics': '分析',
    'Analyzer': '分析器', 'Python Strategies': 'Python 策略', 'Flow Editor': '流程编辑器',
    'PnL Tracker': '盈亏追踪', 'Master Contract': '合约主表', 'Connected devices': '已连接设备',
    'Leverage': '杠杆', 'Historify': '历史数据', 'Scalping': '短线交易', 'Action Center': '操作中心',
    'Home': '首页', 'Books': '账簿', 'Terminals': '终端', 'Automate': '自动化', 'Data': '数据',
    'System': '系统', 'Docs': '文档', 'Welcome': '欢迎', 'Loading…': '正在加载…',
  },
  'zh-TW': {
    'Dashboard': '儀表板', 'Positions': '持倉', 'Orderbook': '委託簿', 'Tradebook': '成交簿',
    'Trading': '交易', 'Agent': '智慧代理人', 'Platforms': '平台', 'Strategies': '策略',
    'Logs': '日誌', 'Tools': '工具', 'Holdings': '庫存', 'Alerts': '警示',
    'Settings': '設定', 'Search': '搜尋', 'Admin': '管理', 'Profile': '個人資料',
    'Orders': '委託單', 'Positions & Holdings': '持倉與庫存', 'Sandbox': '沙箱', 'Analytics': '分析',
    'Analyzer': '分析器', 'Python Strategies': 'Python 策略', 'Flow Editor': '流程編輯器',
    'PnL Tracker': '損益追蹤', 'Master Contract': '合約主表', 'Connected devices': '已連線裝置',
    'Leverage': '槓桿', 'Historify': '歷史資料', 'Scalping': '短線交易', 'Action Center': '操作中心',
    'Home': '首頁', 'Books': '帳簿', 'Terminals': '終端', 'Automate': '自動化', 'Data': '資料',
    'System': '系統', 'Docs': '文件', 'Welcome': '歡迎', 'Loading…': '正在載入…',
  },
};

function normalizeLocale(raw) {
  if (!raw) return 'en-US';
  if (raw.startsWith('zh-TW') || raw.startsWith('zh-Hant') || raw === 'zh-HK') return 'zh-TW';
  if (raw.startsWith('zh')) return 'zh-CN';
  return 'en-US';
}

function injection(lang) {
  const table = I18N[lang];
  if (!table) return '';
  return `<script>(()=>{const T=${JSON.stringify(table)};const tr=(t)=>{const s=t.trim();return T[s]?t.replace(s,T[s]):t};const walk=(n)=>{if(n.nodeType===3){const t=tr(n.nodeValue);if(t!==n.nodeValue)n.nodeValue=t;}else if(n.nodeType===1){if(n.tagName==='SCRIPT'||n.tagName==='STYLE'||n.tagName==='CODE')return;for(const c of [...n.childNodes])walk(c);}};const run=()=>{try{walk(document.body);}catch(e){}};new MutationObserver(run).observe(document.documentElement,{subtree:true,childList:true,characterData:true});document.addEventListener('DOMContentLoaded',run);run();})();</script>`;
}

function proxy(port, lang) {
  const http = require('node:http');
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const target = `http://127.0.0.1:${port}${req.url}`;
      const held = [];
      const forward = http.request(target, { method: req.method, headers: { ...req.headers, host: `127.0.0.1:${port}` } }, (answer) => {
        const chunks = [];
        answer.on('data', (chunk) => chunks.push(chunk));
        answer.on('end', () => {
          const body = Buffer.concat(chunks);
          const type = String(answer.headers['content-type'] || '');
          if (type.includes('text/html')) {
            let text = body.toString('utf8');
            const script = injection(lang);
            text = text.includes('</body>') ? text.replace('</body>', `${script}</body>`) : `${text}${script}`;
            res.writeHead(answer.statusCode || 200, { ...answer.headers, 'content-type': type || 'text/html; charset=utf-8' });
            res.end(text);
            return;
          }
          res.writeHead(answer.statusCode || 200, answer.headers);
          res.end(body);
        });
      });
      forward.on('error', (error) => { res.writeHead(502); res.end(String(error)); });
      req.pipe(forward);
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}
let started = null;

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function writeEnv(backend, port) {
  const envPath = path.join(backend, ENV_FILE);
  if (!fs.existsSync(envPath)) return;
  const values = {
    FLASK_PORT: String(port),
    FLASK_HOST_IP: '127.0.0.1',
    HOST_SERVER: `http://127.0.0.1:${port}`,
  };
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/u);
  const kept = lines.filter((line) => {
    const key = line.split('=', 1)[0].trim();
    return !Object.prototype.hasOwnProperty.call(values, key);
  });
  while (kept.length > 0 && kept[kept.length - 1] === '') kept.pop();
  for (const [key, value] of Object.entries(values)) kept.push(`${key}='${value}'`);
  fs.writeFileSync(envPath, `${kept.join('\n')}\n`, 'utf8');
}

async function start(params) {
  const lang = normalizeLocale(params && params.lang);
  if (started && started.lang === lang) return started;
  if (started) {
    try { if (started.proxy) started.proxy.close(); } catch (e) {}
    started = null;
  }
  const appDir = process.cwd();
  const backend = path.join(appDir, BACKEND_DIR);
  const interpreter = path.join(appDir, RUNTIME_DIR, RUNTIME_BIN);
  if (!fs.existsSync(path.join(backend, APP_ENTRY))) {
    throw new Error(`OpenAlgo backend missing: ${backend}`);
  }
  if (!fs.existsSync(interpreter)) {
    throw new Error(`OpenAlgo interpreter missing: ${interpreter}`);
  }
  const port = await freePort();
  const child = spawn(interpreter, [APP_ENTRY], {
    cwd: backend,
    stdio: 'ignore',
    windowsHide: true,
    env: {
      ...process.env,
      FLASK_PORT: String(port),
      FLASK_HOST_IP: '127.0.0.1',
      HOST_SERVER: `http://127.0.0.1:${port}`,
      PYTHONUNBUFFERED: '1',
    },
  });
  child.once('error', () => {
    started = null;
  });
  child.once('exit', () => {
    started = null;
  });
  writeEnv(backend, port);
  const held = await proxy(port, lang);
  started = { port: held.port, origin: `http://127.0.0.1:${held.port}`, lang, proxy: held.server, child };
  return started;
}

module.exports = { start };
