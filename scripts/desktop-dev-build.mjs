import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, nativeCard, resolveTake } from './absorbed-sources.mjs';
import { nshEnvironment } from './nsh-tool.mjs';
import { targetDir, targetPath } from './target-dir.mjs';

export const PROFILE = 'desktop-dev';

export const BACKEND_CRATE = 'openbitfun-desktop';

export const NATIVE_DIR = '.lvpa/mirror/openbitfun/src/apps/desktop-nsh/native';

const APP = 'src/apps/desktop-nsh';

const MIRROR = '.lvpa/mirror/openbitfun';

const APP_SKIP = new Set(['.nsh', 'native', 'node_modules', 'test', 'vendor']);

function windows(target) {
  return target === undefined ? process.platform === 'win32' : target.includes('windows');
}

function staged(file, target) {
  return targetPath(PROFILE, ...(target === undefined ? [] : [target]), windows(target) ? `${file}.exe` : file);
}

export function backendLibrary(target) {
  return staged('openbitfun_desktop_lib', target);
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
  for (const name of BUNDLE_LISTS) {
    const at = join(out, ...name.split('/'));
    if (!existsSync(at)) continue;
    const text = readFileSync(at, 'utf8');
    const listed = new Set(
      [...text.matchAll(/[A-Za-z0-9_@./-]+\.(?:js|mjs|cjs|tsx?|json|css|html)/g)].map((found) => found[0].replace(/^\.?\//, '')),
    );
    const counted = [...text.replace(/"[^"]*"/g, '""').matchAll(/(?<![\w.])(\d+)(?![\w.])/g)].map((found) => Number(found[1]));
    return { listed: [...listed].filter((one) => !one.startsWith(APP)), counted };
  }
  return null;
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
  const done = whiteboard(binary).then(() => vendor(binary)).then(() => bundle(binary, at, out));
  return { done };
}

async function whiteboard(binary) {
  const script = resolveTake('openbitfun', 'packages/personal-whiteboard/build.mjs');
  const child = spawn(process.execPath, [script, '--session'], {
    cwd: dirname(script),
    env: nshEnvironment(binary),
    stdio: 'inherit',
    windowsHide: true,
  });
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (status, signal) => resolve(status ?? signal));
  });
  if (code !== 0) {
    throw new Error(`[desktop-dev] the session whiteboard the UI imports as assets/vendor/session-whiteboard.js stands unbuilt (${code})`);
  }
}

async function vendor(binary) {
  const script = resolveTake('openbitfun', 'scripts/sync-nsh-vendor-assets.mjs');
  const child = spawn(process.execPath, [script], {
    cwd: dirname(script),
    env: nshEnvironment(binary),
    stdio: 'inherit',
    windowsHide: true,
  });
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (status, signal) => resolve(status ?? signal));
  });
  if (code !== 0) {
    throw new Error(`[desktop-dev] the renderers the UI imports under assets/vendor stand unwritten (${code})`);
  }
}

async function bundle(binary, at, out) {
  const child = spawn(binary, ['build', at, '--out', relative(REPO_ROOT, out)], {
    cwd: REPO_ROOT,
    env: nshEnvironment(binary),
    stdio: 'inherit',
    windowsHide: true,
  });
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (status, signal) => resolve(status ?? signal));
  });
  if (code !== 0) throw new Error(`[desktop-dev] nsh build ${at} left with ${code}`);
  const missing = bundleAnswers(out);
  if (missing !== null) throw new Error(missing);
  return out;
}

async function cargo(args, { cwd, env }) {
  process.stdout.write(`$ cargo ${args.join(' ')}\n`);
  const child = spawn('cargo', args, { cwd, env, stdio: 'inherit', windowsHide: true });
  const code = await new Promise((resolve) => child.on('close', (status, signal) => resolve(status ?? (signal === null ? 0 : 1))));
  if (code !== 0) throw new Error(`[desktop-dev] cargo ${args.join(' ')} left with ${code}`);
}

function buildEnvironment(binary) {
  return { ...nshEnvironment(binary), LVPA_REPO_ROOT: REPO_ROOT, CARGO_TARGET_DIR: targetDir() };
}

export async function build({ nsh, target = undefined } = {}) {
  const env = buildEnvironment(nsh);
  const ui = stageApp(nsh, target);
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
    cargo(['build', '-p', BACKEND_CRATE, '--lib', '--profile', PROFILE, ...triple], { cwd: REPO_ROOT, env }),
    (async () => {
      await cargo(['build', '--manifest-path', relative(REPO_ROOT, native), ...features], { cwd: REPO_ROOT, env });
      copyFileSync(builtRunner(target), runnerBinary(target));
    })(),
    ui.done,
  ]);
  const app = appDir(target);
  for (const at of [backendLibrary(target), runnerBinary(target), join(app, 'app.json')]) {
    if (!existsSync(at)) throw new Error(`[desktop-dev] ${at} stands nowhere after the build, so the dev chain starts nothing`);
  }
  return { library: backendLibrary(target), runner: runnerBinary(target), app };
}

export function collectGarbage({ target = undefined, environment = process.env } = {}) {
  if (environment.CI) return;
  if (['0', 'false', 'no'].includes(String(environment.OPENBITFUN_TARGET_GC ?? '1').toLowerCase())) return;
  const gc = resolveTake('openbitfun', 'scripts/cargo-target-gc.mjs');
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
  process.stdout.write(`[desktop-dev] ${built.library} and ${built.runner} stand built, and ${built.app} carries the UI bundle\n`);
}
