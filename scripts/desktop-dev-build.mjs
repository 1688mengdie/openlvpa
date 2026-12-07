import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, installStepFileOf, mirrorWorkspaceRoot, nativeCard } from './absorbed-sources.mjs';
import { wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { nshEnvironment } from './nsh-tool.mjs';
import { targetDir, targetPath } from './target-dir.mjs';

export const PROFILE = 'desktop-dev';

export const NATIVE_DIR = '.lvpa/mirror/openbitfun/src/apps/desktop-nsh/native';

const APP = 'src/apps/desktop-nsh';

/// The backend the runner loads in-process: the crate `src/apps/desktop` builds as `cdylib`, read by the NSH process through
/// `backend_protocol/ffi.rs`. The runner resolves it in its own directory, so the profile that writes both writes them together.
const BACKEND = 'openbitfun-desktop';

const MIRROR = '.lvpa/mirror/openbitfun';

const APP_SKIP = new Set(['.nsh', 'native', 'node_modules', 'test', 'vendor']);

const BUNDLE_LIST = 'bundle.js.map';

function windows(target) {
  return target === undefined ? process.platform === 'win32' : target.includes('windows');
}

/// The one statement of where the staged files stand: the call that copies one into that directory is the call that lays it.
function staged(file, target) {
  const at = targetPath(PROFILE, ...(target === undefined ? [] : [target]), windows(target) ? `${file}.exe` : file);
  mkdirSync(dirname(at), { recursive: true });
  return at;
}

export function runnerBinary(target) {
  return staged('openbitfun-nsh', target);
}

export function runnerTargetDir(target) {
  return targetPath('desktop-nsh-runner', ...(target === undefined ? [] : [target]));
}

function builtRunner(target) {
  return join(runnerTargetDir(target), ...(target === undefined ? [] : [target]), PROFILE, basename(runnerBinary(target)));
}

export function appDir(target) {
  return targetPath('desktop-nsh', ...(target === undefined ? [] : [target]), 'nsh');
}

function sources(dir, prefix = '') {
  const held = [];
  if (!existsSync(dir)) return held;
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((one, other) => (one.name < other.name ? -1 : 1))) {
    if (entry.name.startsWith('.') || (entry.isDirectory() && APP_SKIP.has(entry.name)) || /\.test\.[^.]+$/i.test(entry.name)) continue;
    const at = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) held.push(...sources(join(dir, entry.name), at));
    else if (entry.isFile()) held.push(at);
  }
  return held;
}

function bundleFiles(out) {
  const held = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const at = `${prefix}${entry.name}`;
      if (entry.isDirectory()) walk(join(dir, entry.name), `${at}/`);
      else held.push(at);
    }
  };
  if (!existsSync(out)) return held;
  walk(out, '');
  return held;
}

function listedIn(out) {
  const at = join(out, ...BUNDLE_LIST.split('/'));
  if (!existsSync(at)) return null;
  const text = readFileSync(at, 'utf8');
  const listed = new Set(
    [...text.matchAll(/[A-Za-z0-9_@./-]+\.(?:js|mjs|cjs|tsx?|json|css|html)/g)].map((found) => found[0].replace(/^\.?\//, '')),
  );
  const counted = [...text.replace(/"[^"]*"/g, '""').matchAll(/(?<![\w.])(\d+)(?![\w.])/g)].map((found) => Number(found[1]));
  return { listed: [...listed].filter((one) => !one.startsWith(APP)), counted };
}

export function bundleAnswers(out) {
  if (!existsSync(out) || !existsSync(join(out, 'app.json'))) {
    return `[desktop-dev] ${out} carries no app.json, and the runner loads the app the bundle states`;
  }
  for (const name of bundleFiles(out).filter((one) => one.endsWith('.nshc'))) {
    if (statSync(join(out, ...name.split('/'))).size === 0) return `[desktop-dev] ${out}/${name} carries no byte of the UI it bundles`;
  }
  const stated = listedIn(out);
  if (stated === null) return `[desktop-dev] ${out} states no bundle card, so nothing says which sources it carries`;
  const wanted = sources(join(REPO_ROOT, ...MIRROR.split('/'), ...APP.split('/'))).filter((one) => /\.(?:tsx?|jsx?)$/.test(one));
  const missing = wanted.filter((one) => !stated.listed.includes(one) && !stated.listed.includes(`${APP}/${one}`));
  if (missing.length > 0) return `[desktop-dev] ${out} states no file for ${missing.join(', ')}, and the bundle carries every source of ${APP}`;
  if (!stated.counted.some((count) => count >= wanted.length)) {
    return `[desktop-dev] ${out} counts none of the ${wanted.length} sources of ${APP} the bundle carries, and a card that counts no file answers for no bundle`;
  }
  return null;
}

export function stageApp(binary, target = undefined) {
  const at = join(REPO_ROOT, ...MIRROR.split('/'), ...APP.split('/'));
  const out = appDir(target);
  rmSync(out, { recursive: true, force: true });
  const done = vendor(binary).then(() => bundle(binary, at, out));
  return { done };
}

/// The same reading for the two commands the app is staged by: the bundle is read for what it carries once the command that wrote
/// it has left, and the vendor sync stands finished before the bundle reads the assets it lays.
function settled(child) {
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', () => resolve());
  });
}

async function vendor(binary) {
  const script = installStepFileOf('openbitfun', 'scripts/sync-nsh-vendor-assets.mjs');
  await settled(
    spawn(process.execPath, [script], {
      cwd: dirname(script),
      env: nshEnvironment(binary),
      stdio: 'inherit',
      windowsHide: true,
    }),
  );
}

/// The name the bundle carries into the app it writes is the tree's own: the card at the mirror root is the one that states it, and
/// the dev server reads that name back off the `app.json` it finds in the staged directory rather than off the bundle's card.
const CARD = 'package.json';

function appName() {
  const at = join(REPO_ROOT, ...MIRROR.split('/'), CARD);
  const named = JSON.parse(readFileSync(at, 'utf8')).name;
  if (typeof named !== 'string' || named === '') throw new Error(`[desktop-dev] ${at} names no app, and the staged card states the name the dev server runs it under`);
  return named;
}

async function bundle(binary, at, out) {
  await settled(
    spawn(binary, ['build', at, '--out', relative(REPO_ROOT, out)], {
      cwd: REPO_ROOT,
      env: nshEnvironment(binary),
      stdio: 'inherit',
      windowsHide: true,
    }),
  );
  const card = join(out, 'app.json');
  if (existsSync(card)) {
    const identity = JSON.parse(readFileSync(card, 'utf8'));
    if (identity.name === undefined) writeFileSync(card, JSON.stringify({ ...identity, name: appName() }), 'utf8');
  }
  const missing = bundleAnswers(out);
  if (missing !== null) throw new Error(missing);
  return out;
}

function builtBackend(target) {
  const name = windows(target) ? 'openbitfun_desktop_lib.dll' : `libopenbitfun_desktop_lib.${process.platform === 'darwin' ? 'dylib' : 'so'}`;
  return targetPath(...(target === undefined ? [] : [target]), PROFILE, name);
}

async function cargo(args, { cwd, env }) {
  process.stdout.write(`$ cargo ${args.join(' ')}\n`);
  await settled(spawn('cargo', args, { cwd, env, stdio: 'inherit', windowsHide: true }));
}

function buildEnvironment(binary) {
  return { ...wrapperEnvironment(nshEnvironment(binary)), LVPA_REPO_ROOT: REPO_ROOT, CARGO_TARGET_DIR: targetDir() };
}

export async function build({ nsh, target = undefined, ui = true } = {}) {
  const env = buildEnvironment(nsh);
  const staged = ui ? stageApp(nsh, target) : { done: null };
  const triple = target === undefined ? [] : ['--target', target];
  const native = nativeCard();
  const features = [
    '-p',
    'openbitfun-nsh-native',
    '--features',
    'runner,dev-server',
    '--target-dir',
    runnerTargetDir(target),
    '--profile',
    PROFILE,
    ...triple,
  ];
  await Promise.all([
    (async () => {
      await cargo(['build', '--manifest-path', relative(REPO_ROOT, native), ...features], { cwd: REPO_ROOT, env });
      copyFileSync(builtRunner(target), runnerBinary(target));
    })(),
    cargo(
      ['build', '--manifest-path', relative(REPO_ROOT, join(mirrorWorkspaceRoot(), 'Cargo.toml')), '-p', BACKEND, '--lib', '--profile', PROFILE, ...triple],
      { cwd: REPO_ROOT, env },
    ),
    staged.done,
  ]);
  const app = appDir(target);
  for (const at of [runnerBinary(target), builtBackend(target), join(app, 'app.json')]) {
    if (!existsSync(at)) throw new Error(`[desktop-dev] ${at} stands nowhere after the build, so the window that stands on it starts nothing`);
  }
  return { runner: runnerBinary(target), app };
}

/// How long a burst of writes on one crate settles into the single rebuild it is.
const QUIET_MS = 200;

const SKIP = new Set(['.git', '.nsh', 'node_modules', 'target']);

/// Every directory the crates a rebuild reads stand in: the cards, and the trees below them. A walk that meets no card is a tree
/// this rebuild reads nothing of, and it answers none of it rather than standing the rebuild on no crate at all.
function crateDirs(roots) {
  const held = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((entry) => entry.isFile() && entry.name === 'Cargo.toml')) held.push(dir);
    for (const entry of entries) {
      if (!entry.isDirectory() || SKIP.has(entry.name)) continue;
      walk(join(dir, entry.name));
    }
  };
  for (const root of roots) walk(root);
  return held;
}

function isRust(dir, name) {
  return name === 'Cargo.toml' || name === 'Cargo.lock' || name.endsWith('.rs');
}

/// What a reload starts: the binary standing where the process that left was read from, so the window that comes back runs the code
/// the rebuild just wrote. An install the running process holds open is written beside it and takes that name on the reload.
function stagedAt(runner) {
  return (from) => {
    const at = join(dirname(from), basename(runner));
    mkdirSync(dirname(at), { recursive: true });
    copyFileSync(runner, `${at}.rebuilt`);
    return `${at}.rebuilt`;
  };
}

/// The development loop over the backend: a change under a crate the rebuild reads starts one build, and the window that stands on
/// the binary a build copied comes back on the binary the next build copied. The launch is the one the dev chain holds, so a reload
/// is that process leaving and the same log writing the next one; a build that fails leaves that log standing.
export function watchBackend({ nsh, target = undefined, roots, launch }) {
  let timer = null;
  let running = false;
  let again = false;
  const settle = () => {
    timer = null;
    rebuild();
  };
  const rebuild = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      // A frontend change is the dev server's to hot-update, so a rebuild the watch starts writes the backend alone.
      await build({ nsh, target, ui: false });
      launch({ runner: runnerBinary(target), stage: stagedAt(runnerBinary(target)) });
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
    } finally {
      running = false;
      if (again) {
        again = false;
        rebuild();
      }
    }
  };
  const watchers = crateDirs(roots).map((dir) =>
    watch(dir, (_event, name) => {
      if (typeof name !== 'string' || !isRust(dir, name)) return;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(settle, QUIET_MS);
    }),
  );
  return () => {
    if (timer !== null) clearTimeout(timer);
    for (const watcher of watchers) watcher.close();
  };
}

export function collectGarbage({ target = undefined, environment = process.env } = {}) {
  if (environment.CI) return;
  if (['0', 'false', 'no'].includes(String(environment.OPENBITFUN_TARGET_GC ?? '1').toLowerCase())) return;
  const gc = installStepFileOf('openbitfun', 'scripts/cargo-target-gc.mjs');
  for (const dir of [targetDir(), runnerTargetDir(target)]) {
    const args = [gc, '--profile', PROFILE, ...(target === undefined ? [] : ['--target', target])];
    const child = spawn(process.execPath, args, {
      cwd: REPO_ROOT,
      env: { ...environment, CARGO_TARGET_DIR: dir },
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', () => {});
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { nsh } = await import('./nsh-tool.mjs');
  const built = await build({ nsh: await nsh() });
  process.stdout.write(`[desktop-dev] ${built.runner} stands built, and ${built.app} carries the UI bundle\n`);
}
