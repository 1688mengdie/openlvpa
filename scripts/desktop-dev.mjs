import { execFile } from 'node:child_process';
import { dirname } from 'node:path';
import { REPOSITORY_ROOT, nativeCard } from './absorbed-sources.mjs';
import { build, watchBackend } from './desktop-dev-build.mjs';
import { startDevServer } from './dev-server.mjs';
import { spawnCommand, targetDir } from './target-dir.mjs';

function startRunner({ runner, app, url, environment, stage = (from) => from }) {
  return spawnCommand(stage(runner), [], {
    cwd: REPOSITORY_ROOT,
    environment: { ...environment, NSH_APP_DIR: app, OPENBITFUN_NSH_DEV_SERVER: url },
    stdio: 'inherit',
    windowsHide: true,
  });
}

function running(child) {
  return {
    child,
    end: new Promise((resolve) => {
      child.on('close', (code, signal) => resolve({ code, signal }));
    }),
    failed: new Promise((resolve, reject) => {
      child.on('error', reject);
    }),
  };
}

const HOST_CHANNEL = 'development';

const SIGNAL_CODES = new Map([
  ['SIGINT', 130],
  ['SIGTERM', 143],
]);

export async function desktopDev(chained) {
  const environment = { ...chained, OPENBITFUN_DESKTOP_HOST_CHANNEL: HOST_CHANNEL };
  const built = await build({ environment });
  const children = new Set();
  const windows = new Set();
  let quitting = null;
  const stand = (child) => {
    windows.add(child);
    if (quitting !== null) end(child);
    return child;
  };
  const end = async (child) => {
    if (!windows.delete(child)) return;
    await running(child).end;
    child.unref();
  };
  const stop = async (signal) => {
    quitting = signal;
    for (const child of children) {
      if (child.exitCode !== null || child.signalCode !== null) continue;
      if (process.platform !== 'win32') child.kill('SIGTERM');
      else execFile('taskkill', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true }, () => {}).on('error', () => {});
    }
    await Promise.all([...windows].map(end));
  };
  const server = startDevServer({ environment });
  stand(server.child);
  children.add(server.child);
  const onSignal = (signal) => {
    process.exitCode = SIGNAL_CODES.get(signal);
    if (quitting !== null) process.exit();
    else stop(signal).then(() => process.exit());
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  let leavingWindow;
  const windowEnded = new Promise((resolve) => {
    leavingWindow = resolve;
  });
  try {
    const url = await server.url;
    const windowGone = ({ code, signal }) => {
      process.stderr.write(`[desktop-dev] the window that stood on the binary left with ${code ?? signal}\n`);
      leavingWindow(code);
    };
    const windowNeverStood = (error) => {
      leavingWindow(Promise.reject(error));
    };
    const launch = ({ runner, app, stage }) => {
      const standing = running(stand(startRunner({ runner, app, url, environment, stage })));
      standing.end.then(windowGone);
      standing.failed.catch(windowNeverStood);
      const replace = (next) => {
        const held = next();
        held.failed.catch(windowNeverStood);
        return held;
      };
      return { ...standing, replace };
    };
    let window = launch({ ...built });
    const leaving = server.exited.then(({ code, signal }) => {
      if (quitting !== null) return;
      throw new Error(`[desktop-dev] the dev server left with ${code ?? signal}, so the window it fed stands closed`);
    });
    const watch = watchBackend({
      environment,
      roots: [dirname(nativeCard()), targetDir()],
      watching: () => quitting === null,
      launch: ({ runner, stage }) => {
        if (quitting !== null) return;
        window = window.replace(() => launch({ runner, app: built.app, stage }));
      },
    });
    try {
      return await Promise.race([windowEnded, leaving]);
    } finally {
      watch();
    }
  } finally {
    await stop('SIGTERM');
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
}
