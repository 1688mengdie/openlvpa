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

async function start() {
  if (started) return started;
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
  started = { port, origin: `http://127.0.0.1:${port}` };
  return started;
}

module.exports = { start };
