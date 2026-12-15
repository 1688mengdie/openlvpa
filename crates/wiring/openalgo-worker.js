const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ENVIRONMENT_FILE = '.env';

const INTERPRETER = ['python', 'current', 'Scripts', 'python.exe'];

const POSIX_INTERPRETER = ['python', 'current', 'bin', 'python3'];

function environment(base) {
  const held = { ...base };
  const at = path.join(process.cwd(), ENVIRONMENT_FILE);
  if (!fs.existsSync(at)) return held;
  for (const line of fs.readFileSync(at, 'utf8').split(/\r?\n/u)) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/u.exec(line);
    if (match === null) continue;
    held[match[1]] = match[2].trim().replace(/^"(.*)"$/u, '$1');
  }
  return held;
}

module.exports = {
  "fs.readFile": async (params) => window.app.fs.readFile(params.path, params),
  "fs.writeFile": async (params) => window.app.fs.writeFile(params.path, params.data, params),
  "backend.start": async (params) =>
    new Promise((resolve, reject) => {
      const dir = process.cwd();
      const relative = process.platform === 'win32' ? INTERPRETER : POSIX_INTERPRETER;
      const child = spawn(path.join(dir, ...relative), [path.join(dir, 'backend', 'app.py')], {
        cwd: path.join(dir, 'backend'),
        env: environment(process.env),
        detached: true,
      });
      child.on('error', reject);
      child.unref();
      resolve({ pid: child.pid, port: Number(params.port) });
    }),
};
