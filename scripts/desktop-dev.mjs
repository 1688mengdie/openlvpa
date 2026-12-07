import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, nativeCard } from './absorbed-sources.mjs';
import { build, collectGarbage, watchBackend } from './desktop-dev-build.mjs';
import { startDevServer } from './dev-server.mjs';
import { nsh, nshEnvironment } from './nsh-tool.mjs';

const ISOLATED = '--isolated-data';

/// The two roots a run keeps its own state below, and where it states neither the host's own directory: the endpoint a window
/// writes stands in that directory, so the session is read from the place it writes as well.
const USER_ROOT = 'OPENBITFUN_USER_ROOT';

const PRODUCT_HOME = 'OPENBITFUN_HOME';

export function dataEnvironment(args = [], environment = process.env) {
  if (!args.includes(ISOLATED)) return {};
  const root = join(REPO_ROOT, '.openbitfun', 'desktop-dev');
  return {
    OPENBITFUN_USER_ROOT: environment.OPENBITFUN_USER_ROOT ?? join(root, 'user'),
    OPENBITFUN_HOME: environment.OPENBITFUN_HOME ?? join(root, 'home'),
  };
}

const APP_DATA = join(process.env.APPDATA ?? process.env.HOME ?? REPO_ROOT, 'openbitfun');

/// The data directory a window of this start keeps its session below: the root a run states, and where it states none the
/// product's own directory beside its home.
function devDataDir(environment) {
  const home = environment[PRODUCT_HOME];
  const user = environment[USER_ROOT];
  if (user !== undefined) return user;
  return home === undefined ? APP_DATA : join(home, 'data');
}

function startRunner({ nsh, runner, app, url, environment, stage = (from) => from }) {
  return spawn(stage(runner), [], {
    cwd: REPO_ROOT,
    env: { ...nshEnvironment(nsh), ...environment, NSH_APP_DIR: app, OPENBITFUN_NSH_DEV_SERVER: url },
    stdio: 'inherit',
    windowsHide: true,
  });
}

function closed(child) {
  return new Promise((resolve) => child.on('close', (code, signal) => resolve(code ?? (signal === null ? 0 : 1))));
}

/// The session the runner stands on is the one this process opens: the runner reads it from `OPENBITFUN_DESKTOP_HOST_CHANNEL`,
/// and a host publishes its endpoint below that session in a folder it names for each start.
const HOST_CHANNEL = 'development';

const HOST_SESSIONS = 'miniapp-desktop';

const HOST_ENDPOINT = 'host.json';

const HOST_POLL_MS = 100;

/// How long a window that has not stood up yet is still expected to: a start that ends here is a start that wrote nothing.
const HOST_WAIT_MS = 60_000;

function endpointDigest(endpoint) {
  return createHash('sha256')
    .update(`${endpoint.address}\u0000${endpoint.token}\u0000${endpoint.hostEpoch}`, 'utf8')
    .digest('hex');
}

/// Every host standing in one data directory, each read as the endpoint its own file states: a directory that carries no file of
/// that name is no host, and a file that states no endpoint stops this reading rather than standing in for one.
function hostEndpoints(dataDir) {
  const root = join(dataDir, HOST_SESSIONS, HOST_CHANNEL);
  if (!existsSync(root)) return [];
  const held = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const at = join(root, entry.name, HOST_ENDPOINT);
    if (!entry.isDirectory() || !existsSync(at)) continue;
    let stated;
    try {
      stated = JSON.parse(readFileSync(at, 'utf8'));
    } catch (error) {
      throw new Error(`[desktop-dev] ${at} does not read as an endpoint (${error.message}), so no host stands behind it`);
    }
    if (typeof stated?.address !== 'string' || stated.address === '') {
      throw new Error(`[desktop-dev] ${at} names no address, so the session it stands in answers no host`);
    }
    held.push({ at, digest: endpointDigest(stated) });
  }
  return held;
}

/// Whether the window came up on the server it was handed: the runner reaches its shell only once the backend attached, and the
/// UI opens its event channel as it starts, so a host endpoint written below the session this start opened is the window up. The
/// session is the tree's own, which is why what stands there is this start's and not a host the user already runs. A process that
/// left without writing one is a window that never came up, and a second endpoint is not this reading's to choose between.
function started(child, dataDir, before) {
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
      const held = fresh();
      if (held.length > 1) {
        stop(new Error(`[desktop-dev] ${held.map((one) => one.at).join(', ')} stand written by this start, and it opened one session`));
        return;
      }
      if (held.length === 1) mine = held[0];
    };
    child.on('close', onClose);
    const polling = setInterval(search, HOST_POLL_MS);
    const expiry = setTimeout(() => {
      if (mine === null) stop(new Error(`[desktop-dev] ${child.spawnfile} wrote no endpoint of its window within ${HOST_WAIT_MS} ms`));
    }, HOST_WAIT_MS);
    search();
  });
}

export async function desktopDev(args = [], { settle = false } = {}) {
  const binary = await nsh();
  const built = await build({ nsh: binary });
  const environment = { ...dataEnvironment(args), OPENBITFUN_DESKTOP_HOST_CHANNEL: HOST_CHANNEL };
  const session = devDataDir(environment);
  const before = new Set(hostEndpoints(session).map((held) => held.digest));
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
  const stands = new Set();
  try {
    const url = await server.url;
    ran = true;
    const windowGone = (code, signal) => {
      process.stderr.write(`[desktop-dev] the window that stood on the binary left with ${code ?? signal}\n`);
    };
    const launch = ({ runner, app, stage }) => {
      const child = startRunner({ nsh: binary, runner, app, url, environment, stage });
      children.add(child);
      stands.add(child);
      const end = closed(child);
      const replace = (next) => {
        if (!stands.delete(child)) return;
        const held = next();
        held.catch(windowGone);
        return held;
      };
      if (settle) end.then(windowGone, windowGone);
      return { end, replace };
    };
    let window = launch({ ...built });
    const leaving = server.exited.then(({ code, signal }) => {
      throw new Error(`[desktop-dev] the dev server left with ${code ?? signal}, so the window it fed stands closed`);
    });
    const watch = watchBackend({
      nsh: binary,
      roots: [dirname(nativeCard()), dirname(join(REPO_ROOT, 'Cargo.toml'))],
      launch: ({ runner, stage }) => {
        window = window.replace(() => launch({ runner, app: built.app, stage }));
      },
    });
    try {
      if (settle) {
        const opened = await Promise.race([started(window.end, session, before), leaving]);
        const left = await window.end;
        if (left !== 0) throw new Error(`[desktop-dev] the window at ${opened.at} stood up and left with ${left}`);
        return 0;
      }
      return await Promise.race([window.end, leaving]);
    } finally {
      watch();
    }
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
