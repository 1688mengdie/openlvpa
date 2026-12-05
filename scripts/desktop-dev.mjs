import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from './absorbed-sources.mjs';
import { build, collectGarbage } from './desktop-dev-build.mjs';
import { startDevServer } from './dev-server.mjs';
import { nsh, nshEnvironment } from './nsh-tool.mjs';

const ISOLATED = '--isolated-data';

export function dataEnvironment(args = [], environment = process.env) {
  if (!args.includes(ISOLATED)) return {};
  const root = join(REPO_ROOT, '.openbitfun', 'desktop-dev');
  return {
    OPENBITFUN_USER_ROOT: environment.OPENBITFUN_USER_ROOT ?? join(root, 'user'),
    OPENBITFUN_HOME: environment.OPENBITFUN_HOME ?? join(root, 'home'),
  };
}

function startRunner({ nsh, runner, app, url, environment }) {
  return spawn(runner, [], {
    cwd: REPO_ROOT,
    env: { ...nshEnvironment(nsh), ...environment, NSH_APP_DIR: app, OPENBITFUN_NSH_DEV_SERVER: url },
    stdio: 'inherit',
    windowsHide: true,
  });
}

function closed(child) {
  return new Promise((resolve) => child.on('close', (code, signal) => resolve(code ?? (signal === null ? 0 : 1))));
}

/// Whether the window came up on the server it was handed: a window still running at this answer has started, so this settles
/// at once and the session goes on; a window that leaves before it settles with the code it left with.
function started(child) {
  return new Promise((resolve) => {
    const settle = (code) => {
      child.off('close', settle);
      resolve(code);
    };
    child.on('close', settle);
    resolve(0);
  });
}

export async function desktopDev(args = [], { settle = false } = {}) {
  const binary = await nsh();
  const built = await build({ nsh: binary });
  const server = startDevServer({ nsh: binary });
  const children = new Set([server]);
  const stop = (signal) => {
    for (const child of children) {
      if (child.exitCode !== null || child.signalCode !== null) continue;
      if (typeof child.stop === 'function') child.stop();
      else child.kill(signal);
    }
  };
  const onSignal = (signal) => {
    stop(signal);
    process.exitCode = signal === 'SIGINT' ? 130 : 143;
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  let ran = false;
  try {
    const url = await server.url;
    ran = true;
    const runner = startRunner({
      nsh: binary,
      runner: built.runner,
      app: built.app,
      url,
      environment: dataEnvironment(args),
    });
    children.add(runner);
    if (settle) {
      const code = await Promise.race([
        started(runner),
        server.exited.then(({ code, signal }) => {
          throw new Error(`[desktop-dev] the dev server left with ${code ?? signal}, so the window it fed stands closed`);
        }),
      ]);
      if (code !== 0) throw new Error(`[desktop-dev] ${built.runner} left with ${code} as it started`);
      return 0;
    }
    return await Promise.race([
      closed(runner),
      server.exited.then(({ code, signal }) => {
        throw new Error(`[desktop-dev] the dev server left with ${code ?? signal}, so the window it fed stands closed`);
      }),
    ]);
  } finally {
    stop('SIGTERM');
    await Promise.all([...children].map((child) => (child.exitCode !== null || child.signalCode !== null ? null : closed(child))));
    if (ran) collectGarbage();
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await desktopDev(process.argv.slice(2));
}
