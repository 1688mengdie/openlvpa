import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { execFile } from 'node:child_process';
import { spawnCommand, targetDir } from './target-dir.mjs';
import { mirrorRoot, seriesHome } from './absorbed-sources.mjs';
import { nshBinary } from './nsh-tool.mjs';

export const ENTRY = 'src/apps/desktop-nsh/App.tsx';

const ADDRESS = /dev server (ws:\/\/127\.0\.0\.1:\d+\/ws)\b/;

const STOP_GRACE_MS = 10000;

function argsOf(entry) {
  return ['dev', entry, '--server-only', '--host', '127.0.0.1', '--port', '0'];
}

function entryOf() {
  return join(mirrorRoot(seriesHome()), ...ENTRY.split('/'));
}

function stoppedServer(server) {
  return new Promise((resolve) => {
    if (server.exitCode !== null || server.signalCode !== null) {
      resolve({ code: server.exitCode, signal: server.signalCode });
      return;
    }
    server.on('close', (code, signal) => resolve({ code, signal }));
  });
}

export async function stopDevServer(server) {
  if (server.exitCode !== null || server.signalCode !== null) return { code: server.exitCode, signal: server.signalCode };
  if (process.platform === 'win32') {
    await new Promise((resolve) => {
      execFile('taskkill', ['/T', '/F', '/PID', String(server.pid)], { windowsHide: true }, () => resolve()).on('error', () => resolve());
    });
  } else {
    server.kill('SIGTERM');
  }
  return Promise.race([stoppedServer(server), new Promise((_, reject) => {
    setTimeout(() => reject(new Error(`[dev-server] ${server.pid} stands on ${STOP_GRACE_MS}ms after it was told to leave, and nothing the window fed stands readable`)), STOP_GRACE_MS);
  })]);
}

export async function startDevServer({ environment, entry = entryOf() }) {
  const nsh = nshBinary();
  const server = spawnCommand(nsh, argsOf(entry), {
    cwd: targetDir(),
    environment,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const stopped = { at: null };
  const exited = new Promise((resolve) => {
    server.on('close', (code, signal) => {
      stopped.at = { code, signal };
      resolve(stopped.at);
    });
  });
  const url = new Promise((resolve, reject) => {
    const readers = [server.stdout, server.stderr].map((stream) => {
      stream.pipe(process.stdout, { end: false });
      return createInterface({ input: stream });
    });
    const settle = (fail) => {
      for (const reader of readers) reader.close();
      if (fail !== null) reject(fail);
    };
    for (const reader of readers) {
      reader.on('line', (line) => {
        const found = ADDRESS.exec(line)?.[1];
        if (found === undefined) return;
        settle(null);
        resolve(found);
      });
    }
    server.on('error', (error) => settle(new Error(`[dev-server] ${nsh} does not come up (${error.message})`)));
    exited.then(({ code, signal }) =>
      settle(new Error(`[dev-server] ${nsh} ${argsOf(entry).join(' ')} left with ${code ?? signal} and named no address`)),
    );
  });
  return {
    child: server,
    url,
    exited,
    stop: () => stopDevServer(server),
  };
}
