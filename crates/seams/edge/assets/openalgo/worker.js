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
    'Dashboard': '???', 'Positions': '??', 'Orderbook': '???', 'Tradebook': '???',
    'Trading': '??', 'Agent': '???', 'Platforms': '??', 'Strategies': '??',
    'Logs': '??', 'Tools': '??', 'Holdings': '????', 'Alerts': '??',
    'Settings': '??', 'Search': '??', 'Admin': '??', 'Profile': '????',
    'Orders': '??', 'Sandbox': '??', 'Analytics': '??', 'Analyzer': '???',
    'Python Strategies': 'Python ??', 'Flow Editor': '?????', 'PnL Tracker': '????',
    'Master Contract': '???', 'Connected devices': '?????', 'Leverage': '??',
    'Historify': '????', 'Scalping': '???', 'Action Center': '????',
    'Home': '??', 'Books': '??', 'Terminals': '??', 'Automate': '???', 'Data': '??',
    'System': '??', 'Docs': '??', 'Welcome': '??', 'Loading?': '????',
  },
  'zh-TW': {
    'Dashboard': '???', 'Positions': '??', 'Orderbook': '???', 'Tradebook': '???',
    'Trading': '??', 'Agent': '???', 'Platforms': '??', 'Strategies': '??',
    'Logs': '??', 'Tools': '??', 'Holdings': '????', 'Alerts': '??',
    'Settings': '??', 'Search': '??', 'Admin': '??', 'Profile': '????',
    'Orders': '??', 'Sandbox': '??', 'Analytics': '??', 'Analyzer': '???',
    'Python Strategies': 'Python ??', 'Flow Editor': '?????', 'PnL Tracker': '????',
    'Master Contract': '???', 'Connected devices': '?????', 'Leverage': '??',
    'Historify': '????', 'Scalping': '???', 'Action Center': '????',
    'Home': '??', 'Books': '??', 'Terminals': '??', 'Automate': '???', 'Data': '??',
    'System': '??', 'Docs': '??', 'Welcome': '??', 'Loading?': '????',
  },
};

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
  const lang = (params && params.lang) || 'en-US';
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
