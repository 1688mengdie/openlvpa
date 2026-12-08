import { execFile, spawn } from 'node:child_process';
import { dirname, join, relative } from 'node:path';
import { REPO_ROOT, nativeCard } from './absorbed-sources.mjs';
import { build, watchBackend } from './desktop-dev-build.mjs';
import { startDevServer } from './dev-server.mjs';
import { nsh, nshEnvironment } from './nsh-tool.mjs';

function startRunner({ nsh, runner, app, url, environment, stage = (from) => from }) {
  return spawn(stage(runner), [], {
    cwd: REPO_ROOT,
    env: { ...nshEnvironment(nsh), ...environment, NSH_APP_DIR: app, OPENBITFUN_NSH_DEV_SERVER: url },
    stdio: 'inherit',
    windowsHide: true,
  });
}

/// Both faces of one window's start: the process it stands on, and the exit it ends with.
function running(child) {
  const ended = new Promise((resolve) => {
    child.on('error', () => resolve({ code: null, signal: null }));
    child.on('close', (code, signal) => resolve({ code, signal }));
  });
  return { child, end: ended };
}

/// The session the runner stands on is the one this process opens: the runner reads it from `OPENBITFUN_DESKTOP_HOST_CHANNEL`,
/// and a host publishes its endpoint below that session in a folder it names for each start.
const HOST_CHANNEL = 'development';

export async function desktopDev() {
  const binary = await nsh();
  const built = await build({ nsh: binary });
  const environment = { OPENBITFUN_DESKTOP_HOST_CHANNEL: HOST_CHANNEL };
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
  const server = startDevServer({ nsh: binary });
  stand(server.child);
  children.add(server.child);
  const onSignal = (signal) => {
    process.exitCode = signal === 'SIGINT' ? 130 : 143;
    if (quitting !== null) process.exit();
    else stop(signal).then(() => process.exit());
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  const stands = new Set();
  try {
    const url = await server.url;
    const windowGone = ({ code, signal }) => {
      process.stderr.write(`[desktop-dev] the window that stood on the binary left with ${code ?? signal}\n`);
    };
    const launch = ({ runner, app, stage }) => {
      const standing = running(stand(startRunner({ nsh: binary, runner, app, url, environment, stage })));
      stands.add(standing.child);
      standing.end.then(() => stands.delete(standing.child));
      const replace = (next) => {
        if (!stands.delete(standing.child)) return;
        const held = next();
        held.catch(windowGone);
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
      nsh: binary,
      roots: [dirname(nativeCard()), dirname(join(REPO_ROOT, 'Cargo.toml'))],
      watching: () => quitting === null,
      launch: ({ runner, stage }) => {
        if (quitting !== null) return;
        window = window.replace(() => launch({ runner, app: built.app, stage }));
      },
    });
    try {
      return await Promise.race([window.end.then(({ code }) => code), leaving]);
    } finally {
      watch();
    }
  } finally {
    await stop('SIGTERM');
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
}
