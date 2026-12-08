import { relative } from 'node:path';
import { createInterface } from 'node:readline';
import { SERIES_HOME, nativeCard, treeFileOf } from './absorbed-sources.mjs';
import { nshEnvironment } from './nsh-tool.mjs';
import { spawnCommand, targetDir } from './target-dir.mjs';

export const ENTRY = 'src/apps/desktop-nsh/App.tsx';

const ADDRESS = /dev server (ws:\/\/127\.0\.0\.1:\d+\/ws)\b/;

export function devServerArguments(entry = ENTRY) {
  return ['dev', entry, '--server-only', '--host', '127.0.0.1', '--port', '0'];
}

export function startDevServer({ nsh, environment, entry = treeFileOf(SERIES_HOME, 'mirror', dirname(relative(dirname(nativeCard()), ENTRY))) }) {
  const server = spawnCommand(nsh, devServerArguments(entry), {
    cwd: targetDir(),
    environment: nshEnvironment(nsh, environment),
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
      settle(new Error(`[dev-server] ${nsh} ${devServerArguments(entry).join(' ')} left with ${code ?? signal} and named no address`)),
    );
  });
  return {
    child: server,
    url,
    exited,
    stop() {
      if (stopped.at === null) server.kill('SIGTERM');
    },
  };
}
