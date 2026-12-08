import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SERIES_HOME, installStepFileOf, mirrorRoot, nativeCard, seriesHome } from './absorbed-sources.mjs';
import { nshEnvironment } from './nsh-tool.mjs';
import { spawnCommand, standRun, targetPath } from './target-dir.mjs';
import { readJsonText } from './toml-lines.mjs';

export const PROFILE = 'desktop-dev';

export const VENDOR_TREE = SERIES_HOME;

export const VENDOR_SCRIPT = 'scripts/sync-nsh-vendor-assets.mjs';

const APP = 'src/apps/desktop-nsh';

const APP_SKIP = new Set(['.nsh', 'native', 'node_modules', 'test', 'vendor']);

const BUNDLE_LIST = 'bundle.js.map';

function windows(target) {
  return target === undefined ? process.platform === 'win32' : target.includes('windows');
}

function mirror() {
  return mirrorRoot(seriesHome());
}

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
  const wanted = sources(join(mirror(), ...APP.split('/'))).filter((one) => /\.(?:tsx?|jsx?)$/.test(one));
  const missing = wanted.filter((one) => !stated.listed.includes(one) && !stated.listed.includes(`${APP}/${one}`));
  if (missing.length > 0) return `[desktop-dev] ${out} states no file for ${missing.join(', ')}, and the bundle carries every source of ${APP}`;
  if (!stated.counted.some((count) => count >= wanted.length)) {
    return `[desktop-dev] ${out} counts none of the ${wanted.length} sources of ${APP} the bundle carries, and a card that counts no file answers for no bundle`;
  }
  return null;
}

export async function stageApp(binary, environment, target = undefined) {
  const at = join(mirror(), ...APP.split('/'));
  const out = appDir(target);
  rmSync(out, { recursive: true, force: true });
  vendor(binary, environment);
  return bundle(binary, environment, at, out);
}

function settled(child, cwd) {
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`[desktop-dev] ${child.spawnfile} ${child.spawnargs.slice(1).join(' ')} leaves with ${code ?? signal} in ${cwd}, and what it builds stands read by the next step`));
    });
  });
}

function vendor(binary, environment) {
  const script = installStepFileOf(VENDOR_TREE, VENDOR_SCRIPT);
  standRun(process.execPath, [script], {
    cwd: dirname(script),
    environment: nshEnvironment(binary, environment),
    stdio: 'inherit',
    windowsHide: true,
  });
}

const CARD = 'package.json';

const CARD_TABLE = /^\[{1,2}\s*([^[\]]+?)\s*\]{1,2}$/;

const CARD_ROW = /^\s*([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"\s*$/;

function appName() {
  const at = join(mirror(), CARD);
  const named = readJsonText(readFileSync(at, 'utf8'), at).name;
  if (typeof named !== 'string' || named === '') throw new Error(`[desktop-dev] ${at} names no app, and the staged card states the name the dev server runs it under`);
  return named;
}

function backendName() {
  const at = nativeCard();
  const named = packageName(readFileSync(at, 'utf8'));
  if (named === null) throw new Error(`[desktop-dev] ${at} states no [package] name, and the backend library stands at the crate that card names`);
  return named;
}

function packageName(text) {
  let table = null;
  let named = null;
  for (const line of text.split(/\r?\n/).map((stated) => stated.trim())) {
    const head = CARD_TABLE.exec(line);
    if (head !== null) table = head[1];
    else if (table === 'package') {
      const row = CARD_ROW.exec(line);
      if (row !== null && row[1] === 'name') named = row[2];
    }
  }
  return named === null || named === '' ? null : named;
}

function backendLibrary() {
  const name = backendName();
  const win = windows(undefined);
  const prefix = win ? '' : 'lib';
  return `${prefix}${name.replace(/-/g, '_')}_lib.${win ? 'dll' : process.platform === 'darwin' ? 'dylib' : 'so'}`;
}

async function bundle(binary, environment, at, out) {
  await settled(
    spawnCommand(binary, ['build', at, '--out', out], {
      cwd: mirror(),
      environment: nshEnvironment(binary, environment),
      stdio: 'inherit',
      windowsHide: true,
    }),
    mirror(),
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
  return targetPath(...(target === undefined ? [] : [target]), PROFILE, backendLibrary());
}

async function cargo(args, { cwd, env }) {
  process.stdout.write(`$ cargo ${args.join(' ')}\n`);
  await settled(spawnCommand('cargo', args, { cwd, environment: env, stdio: 'inherit', windowsHide: true }), cwd);
}

function buildEnvironment(binary, environment) {
  return nshEnvironment(binary, environment);
}

export async function build({ nsh, environment, target = undefined, ui = true } = {}) {
  const env = buildEnvironment(nsh, environment);
  const staged = ui ? stageApp(nsh, environment, target) : Promise.resolve(null);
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
      await cargo(['build', '--manifest-path', relative(mirror(), native), ...features], { cwd: mirror(), env });
      copyFileSync(builtRunner(target), runnerBinary(target));
    })(),
    cargo(
      ['build', '--manifest-path', join(mirror(), 'Cargo.toml'), '-p', backendName(), '--lib', '--profile', PROFILE, ...triple],
      { cwd: mirror(), env },
    ),
    staged,
  ]);
  const app = appDir(target);
  for (const at of [runnerBinary(target), builtBackend(target), join(app, 'app.json')]) {
    if (!existsSync(at)) throw new Error(`[desktop-dev] ${at} stands nowhere after the build, so the window that stands on it starts nothing`);
  }
  return { runner: runnerBinary(target), app };
}

const QUIET_MS = 200;

const SKIP = new Set(['.git', '.nsh', 'node_modules', 'target']);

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

function stagedAt(runner) {
  return (from) => {
    const at = join(dirname(from), basename(runner));
    mkdirSync(dirname(at), { recursive: true });
    copyFileSync(runner, `${at}.rebuilt`);
    return `${at}.rebuilt`;
  };
}

export function watchBackend({ nsh, environment, target = undefined, roots, watching = () => true, launch }) {
  let timer = null;
  let running = false;
  let again = false;
  const settle = () => {
    timer = null;
    rebuild();
  };
  const rebuild = async () => {
    if (!watching()) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      await build({ nsh, environment, target, ui: false });
      if (!watching()) return;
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

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { nsh } = await import('./nsh-tool.mjs');
  const { hostEnvironment } = await import('./sync-upstream.mjs');
  const built = await build({ nsh: await nsh(), environment: hostEnvironment() });
  process.stdout.write(`[desktop-dev] ${built.runner} stands built, and ${built.app} carries the UI bundle\n`);
}
