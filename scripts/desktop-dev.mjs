import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { REPO_ROOT, nativeCard } from './absorbed-sources.mjs';
import { build, collectGarbage, watchBackend } from './desktop-dev-build.mjs';
import { startDevServer } from './dev-server.mjs';
import { nsh, nshEnvironment } from './nsh-tool.mjs';

const USER_ROOT = 'OPENBITFUN_USER_ROOT';

const PRODUCT_HOME = 'OPENBITFUN_HOME';

const APP_DATA = join(process.env.APPDATA ?? process.env.HOME ?? REPO_ROOT, 'openbitfun');

/// The data directory a window of this start keeps its session below: the user root a run states, and where it states none the
/// user config root the desktop reads on this host, which is the same directory the product's own runs keep theirs in.
function devDataDir(environment) {
  const user = environment[USER_ROOT];
  if (user !== undefined) return user;
  const config = process.env[PRODUCT_HOME];
  if (config !== undefined) return join(config, 'data');
  if (process.platform === 'win32' && process.env.APPDATA !== undefined) return join(process.env.APPDATA, 'openbitfun', 'data');
  return process.env.HOME === undefined ? APP_DATA : join(process.env.HOME, '.config', 'openbitfun', 'data');
}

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

const HOST_SESSIONS = 'miniapp-desktop';

const HOST_ENDPOINT = 'host.json';

const HOST_LOCK = 'host.lock';

const HOST_POLL_MS = 100;

/// How long the host folder the runner opens stands empty before this start stops reading a window out of it: a start that
/// ends here is a start whose window wrote nothing.
const HOST_WAIT_MS = 60_000;

function endpointDigest(endpoint) {
  return createHash('sha256')
    .update(`${endpoint.address}\u0000${endpoint.token}\u0000${endpoint.hostEpoch}`, 'utf8')
    .digest('hex');
}

/// The host standing in one data directory, read as the endpoint its channel's own file states: a channel that carries no file of
/// that name is no host, and a file that states no endpoint stops this reading rather than standing in for one.
function hostEndpoints(dataDir) {
  const at = join(hostFolder(dataDir), HOST_ENDPOINT);
  if (!existsSync(at)) return [];
  let stated;
  try {
    stated = JSON.parse(readFileSync(at, 'utf8'));
  } catch (error) {
    throw new Error(`[desktop-dev] ${at} does not read as an endpoint (${error.message}), so no host stands behind it`);
  }
  if (typeof stated?.address !== 'string' || stated.address === '') {
    throw new Error(`[desktop-dev] ${at} names no address, so the session it stands in answers no host`);
  }
  return [{ at, digest: endpointDigest(stated) }];
}

/// The session a host writes its folder below, and the lock it takes there before it writes anything: a host that finds that
/// lock held leaves the MiniApp windows of this profile to whoever holds it and says so on its log instead of writing.
function hostFolder(dataDir) {
  return join(dataDir, HOST_SESSIONS, HOST_CHANNEL);
}

/// Whether a host of this profile already owns the MiniApp windows the runner is about to want, read off the lock the runner
/// would take. A lock this reading cannot take for itself is a host that owns them; one it takes and gives back while the
/// window still runs is a start whose window wrote nothing.
function ownedElsewhere(dataDir) {
  const at = join(hostFolder(dataDir), HOST_LOCK);
  if (!existsSync(at)) return false;
  try {
    closeSync(openSync(at, 'r+'));
  } catch (error) {
    if (error.code === 'EBUSY' || error.code === 'EACCES' || error.code === 'EPERM') return true;
    throw new Error(`[desktop-dev] ${at} does not read as the host lock of this profile (${error.message})`);
  }
  return false;
}

/// Whether the window came up on the server it was handed: the runner reaches its shell only once the backend attached, and the
/// UI opens its event channel as it starts, so an endpoint written in the channel this start opened while that host holds the
/// channel's lock is the window up. The channel is the tree's own rather than a folder of this start, so what stands there may
/// belong to a host the user already runs: the lock says which host owns the channel, and one this start owns writes its
/// endpoint there. A start that wrote nothing and holds no lock is a window that never came up.
function started(process, dataDir, before) {
  const child = process.child;
  return new Promise((resolve, reject) => {
    let mine = null;
    let answered = false;
    const fresh = () => hostEndpoints(dataDir).filter((held) => !before.has(held.digest));
    const settle = () => {
      if (answered) return;
      answered = true;
      clearInterval(polling);
      clearTimeout(expiry);
      child.off('close', onClose);
      resolve(mine);
    };
    const stop = (error) => {
      if (answered) return;
      answered = true;
      clearInterval(polling);
      clearTimeout(expiry);
      child.off('close', onClose);
      reject(error);
    };
    const onClose = (code, signal) => {
      if (mine !== null) settle();
      else stop(new Error(`[desktop-dev] ${child.spawnfile} left with ${code ?? signal} and wrote no endpoint of its window`));
    };
    const search = () => {
      if (mine !== null) return;
      if (child.exitCode !== null || child.signalCode !== null) return;
      const [held] = fresh();
      if (held !== undefined && !ownedElsewhere(dataDir)) mine = held;
    };
    child.on('close', onClose);
    const polling = setInterval(search, HOST_POLL_MS);
    const expiry = setTimeout(() => {
      if (mine === null && ownedElsewhere(dataDir)) {
        stop(
          new Error(
            `[desktop-dev] another host owns the MiniApp windows of this profile and holds ${join(hostFolder(dataDir), HOST_LOCK)}, so ${child.spawnfile} raised none and this start has none to settle on; quit every OpenBitFun host and start again`,
          ),
        );
        return;
      }
      if (mine === null) stop(new Error(`[desktop-dev] ${child.spawnfile} wrote no endpoint of its window in ${hostFolder(dataDir)} within ${HOST_WAIT_MS} ms`));
    }, HOST_WAIT_MS);
    search();
  });
}

export async function desktopDev({ settle = false } = {}) {
  const binary = await nsh();
  const built = await build({ nsh: binary });
  const environment = { OPENBITFUN_DESKTOP_HOST_CHANNEL: HOST_CHANNEL };
  const session = devDataDir(environment);
  const before = new Set(hostEndpoints(session).map((held) => held.digest));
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
  let ran = false;
  const stands = new Set();
  try {
    const url = await server.url;
    ran = true;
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
      if (settle) standing.end.then(windowGone);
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
      if (settle) {
        const opened = await Promise.race([started(window, session, before), leaving]);
        const { code, signal } = await window.end;
        if (quitting !== null) return 0;
        if (code !== 0) {
          throw new Error(`[desktop-dev] the window at ${opened.at} stood up and left with ${code ?? signal}`);
        }
        return 0;
      }
      return await Promise.race([window.end.then(({ code }) => code), leaving]);
    } finally {
      watch();
    }
  } finally {
    await stop('SIGTERM');
    if (ran) collectGarbage();
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
}
