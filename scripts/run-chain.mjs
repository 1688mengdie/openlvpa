#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, lockPath, resolveTake } from './absorbed-sources.mjs';
import { desktopDev } from './desktop-dev.mjs';
import { buildWrapper, compilerEnvironment, wrapperBinary } from './install-rustc-wrapper.mjs';
import { PNPM_HOME_DIR, targetDir, targetPath } from './target-dir.mjs';
import { syncAbsorbedFrontend, writeFrontendCard } from './sync-absorbed-frontend.mjs';
import { runStep } from './sync-upstream.mjs';

export { REPO_ROOT };

const SHAPE = new URL('../crates/wiring/shape/chain.json', import.meta.url);

/// 次序与入口的唯一正文是 `crates/wiring/shape/chain.json`：本文件读它，不写第二份。
function entrances() {
  const held = JSON.parse(readFileSync(SHAPE, 'utf8'));
  return new Map(
    held.entrances.map(({ name, terminus }) => {
      const path = [];
      for (let at = terminus; at !== null; at = held.steps.find((step) => step.name === at)?.after ?? null) path.unshift(at);
      return [name, path];
    }),
  );
}

const PNPM_LOCK = 'pnpm-lock.yaml';

function say(what) {
  process.stdout.write(`[run-chain] ${what}\n`);
}

function run(command, args, cwd, environment) {
  const settled = spawnSync(command, args, {
    cwd,
    env: environment,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    shell: true,
  });
  if (settled.error !== undefined) {
    throw new Error(`[run-chain] ${command} does not come up (${settled.error.message})`);
  }
  if (settled.status !== 0) {
    const said = `${settled.stdout ?? ''}${settled.stderr ?? ''}`
      .split('\n')
      .filter((line) => /^\s*(error|Caused by)/.test(line))
      .map((line) => line.trim());
    throw new Error(
      `[run-chain] ${command} ${args.join(' ')} in ${cwd} left with ${settled.status}: ${said.join('; ') || 'it states no cause'}`,
    );
  }
  return settled;
}

/// A step that has to be read while it runs writes on this process's own streams: a step whose pipes fill stands still, and its
/// close is a line that never comes.
function spoken(command, args, cwd, environment) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: environment, stdio: 'inherit', windowsHide: true });
    child.on('error', (error) => reject(new Error(`[run-chain] ${command} does not come up (${error.message})`)));
    child.on('close', (code, signal) => resolve(code ?? (signal === null ? 0 : 1)));
  });
}

/// The packages a build of this workspace reads are the ones the root card and the mirror it lists resolve to: the install
/// fetches them into the working root, and the artifacts of a link read there as well.
function cargoEnvironment() {
  return { ...compilerEnvironment(), CARGO_TARGET_DIR: targetDir() };
}

/// The store and the home the packages stand in are the two directories pnpm reads its own configuration for: a store named
/// by an npm variable is a store pnpm never opens, so the one variable stated here is the one it resolves the store from.
function pnpmEnvironment() {
  return {
    ...process.env,
    PNPM_HOME: targetPath(PNPM_HOME_DIR),
  };
}

function wrapper() {
  buildWrapper();
  say(`wrapper: ${wrapperBinary()} is in place`);
}

/// The packages stand fetched before anything is locked: a lock is resolved against the packages the working root holds.
function install() {
  run('cargo', ['fetch'], REPO_ROOT, cargoEnvironment());
  say('install: the crates the root card and the mirror list resolve stand fetched');
  const settled = run('pnpm', ['fetch'], REPO_ROOT, pnpmEnvironment());
  for (const line of `${settled.stdout ?? ''}`.trim().split('\n').filter((row) => row !== '')) say(`install: ${line}`);
}

/// One lock is resolved for each face, and each is persisted where the root resolves it: the tool that resolves over the card
/// above it is the one that writes the lock, so the two files the tools write are the two locks this repository states.
function lock() {
  const cargo = lockPath(REPO_ROOT);
  run('cargo', ['generate-lockfile'], REPO_ROOT, cargoEnvironment());
  run('pnpm', ['install', '--ignore-scripts'], REPO_ROOT, pnpmEnvironment());
  say(`lock: ${cargo} and ${REPO_ROOT}/${PNPM_LOCK} stand resolved over the card the merge wrote`);
}

/// The frontend the native UI is built from is the app's own card, which the tree keeps and the root card does not list: nsh
/// resolves the entry and the packages the renderers are compiled with out of that card, and it stands inside the mirror every
/// other frontend of the same tree stands in. Its producer is a package of this workspace, laid by the install at the root, so one
/// link at the root serves both the app card and the script that copies the renderers into it.
function frontend() {
  writeFrontendCard();
  syncAbsorbedFrontend();
  run('pnpm', ['install', '--ignore-scripts'], REPO_ROOT, pnpmEnvironment());
  const app = join(dirname(resolveTake('openbitfun', VENDOR_SCRIPT)), ...APP.split('/'));
  run('pnpm', ['install', '--ignore-scripts', '--ignore-workspace'], app, pnpmEnvironment());
  say(`frontend: ${APP} stands linked from its own card beside the card this step wrote`);
  return vendor();
}

const APP = 'src/apps/desktop-nsh';

/// The frontend a native build ships is read from the card of the app directory it is built for, and the renderers that card names
/// are what a clone carries the sources of: one producer is a package of this workspace, and the rest are bundles the tree's own
/// script compiles from the packages the install laid. The vendor writer runs here, once, rather than from inside the packaging
/// script's parallel build, where it would reach for that producer before anything built it.
function vendor() {
  const script = resolveTake('openbitfun', VENDOR_SCRIPT);
  run(process.execPath, [script], dirname(dirname(script)), pnpmEnvironment());
  say(`vendor: ${VENDOR_SCRIPT} wrote every renderer the app cards name`);
}

const VENDOR_SCRIPT = 'scripts/sync-nsh-vendor-assets.mjs';

/// The package a tree's own packaging script writes, read at the place that script roots its output on: the tree's `target/`,
/// which the working root stands in for.
const PACKAGED = 'desktop-nsh';

const PROFILE = 'release';

/// The directory the tree's packaging entry roots the platform's output on, as that platform's script states it.
function outputOf(script) {
  const stated = /const\s+outDir\s*=\s*join\(([^;]*)\);/u.exec(readFileSync(script, 'utf8'));
  if (stated === null) {
    throw new Error(`[run-chain] ${script} states no output directory, so the place an installation lands stands nowhere`);
  }
  const parts = stated[1].split(',').map((part) => part.trim());
  if (parts[0] !== 'root') {
    throw new Error(`[run-chain] ${script} roots its output on ${parts[0]}, and no place below the tree answers that`);
  }
  return join(targetPath(PACKAGED), ...parts.slice(1).map((part) => part.replace(/^['"]|['"]$/gu, '')));
}

/// The two names a platform's archive comes out under: the script states both `<stem>_<version>_<arch>` halves itself, and the
/// installation reads `<stem>-nsh_<version>_<arch>`, so neither name is written here.
function archiveName(script) {
  const held = /`\$\{appName\}-nsh_\$\{pkg\.version\}_\$\{arch\}-([^`]*?)\.(tar\.gz|zip)`/u.exec(readFileSync(script, 'utf8'));
  if (held === null) {
    throw new Error(`[run-chain] ${script} names no archive, so the installation that comes out of it stands named nowhere`);
  }
  return { marker: `-nsh_`, tail: `.${held[2]}` };
}

/// The installation one platform writes, as that platform's script publishes it: the Windows script states the name a build of
/// it hands back, the others name their archive and state their own disk image beside it.
async function installationOf(script) {
  const module = await import(pathToFileURL(script).href);
  if (process.platform === 'win32') return module.buildWindowsInstaller;
  const { marker, tail } = archiveName(script);
  return (at) => {
    const named = at.slice(at.lastIndexOf(sep) + 1);
    const stem = named.slice(0, named.lastIndexOf(marker));
    const version = stem.slice(stem.lastIndexOf('_') + 1);
    return at.startsWith(out) && marker !== '' && marker
      && named.startsWith(`${stem}${marker}`) && named.endsWith(tail)
      && (process.platform === 'darwin'
        ? new RegExp(`^${stem}_${version}_[^_]+${tail}$`, 'u').test(named)
        : new RegExp(`^${stem}_${version}_[^_]+${tail}$`, 'u').test(named));
  };
}

/// The packaging script of a tree reads its own cards and the sources the mirror lays, so both stand before it starts: what it
/// writes is its own, and the chain reads that at the place this script roots it.
function packaging() {
  return resolveTake('openbitfun', `scripts/${PACKAGED}.mjs`);
}

/// The card the profile is compiled from is the one the tree carries beside its own root card: that card states the harness the
/// bridge is built against, and the profile it writes is what the package carries.
const BRIDGE = 'packages/dsh-acp';

/// The bridge the backend reads out of a package is the profile the packaging script stamps, and the tree's build writes none
/// until that script has compiled the card it ships: the install and the compile are the script's own steps, and the stamp is the
/// only thing a package reads a profile by. A package that carries the tree's placeholder ships no bridge while reading like one.
const PROFILE_SCRIPT = 'scripts/prepare-dsh-profile.mjs';

const UNSTAMPED = 'NOT-BUILT.md';
const STAMP = '.openbitfun-bridge.json';

function stamp() {
  const card = dirname(resolveTake('openbitfun', PROFILE_SCRIPT));
  run('npm', ['ci', '--no-audit', '--no-fund'], join(card, ...BRIDGE.split('/')), { ...process.env });
  run('npm', ['run', 'build'], join(card, ...BRIDGE.split('/')), { ...process.env });
  run(process.execPath, [resolveTake('openbitfun', PROFILE_SCRIPT)], card, { ...process.env });
  say(`profile: the card below ${BRIDGE} stands installed and compiled, and its profile stamped where the package reads it`);
}

/// One command takes a clean clone to an installation: the platform's packaging script builds the shell, the backend and the UI
/// from the mirror and writes them under the working root, and the profile is stamped before it runs because the package carries
/// what is stamped by then. The step answers the file an installation comes out of, read at the place that script roots it.
async function build() {
  const script = packaging();
  const platform = platformScript(script).get(process.platform);
  if (platform === undefined) {
    throw new Error(`[run-chain] build: ${script} carries no packaging script for ${process.platform}, so no installer lands here`);
  }
  const out = outputOf(join(dirname(script), platform));
  stamp();
  const said = await spoken(process.execPath, [script, '--profile', PROFILE], dirname(dirname(script)), cargoEnvironment());
  if (said !== 0) throw new Error(`[run-chain] build: ${script} --profile ${PROFILE} left with ${said}`);
  const named = installationName(process.platform);
  const wrote = (at) => (typeof named === 'string' ? at.endsWith(named) : named.test(at));
  const written = existsSync(out) ? deepest(out).find(wrote) : undefined;
  if (written === undefined) {
    throw new Error(`[run-chain] build: ${out} carries no ${named}, and no package that ships one stands written there`);
  }
  const shipped = {
    nsh: join(out, ...NSH_BUNDLE.split('/'), 'app.json'),
    web: join(out, ...WEB_BUNDLE.split('/')),
    profile: join(out, ...PROFILE_BUNDLE.split('/')),
  };
  const missing = Object.entries(shipped).filter(([, at]) => !existsSync(at)).map(([one]) => one);
  if (missing.length > 0) {
    throw new Error(`[run-chain] build: ${written} stands written and the ${missing.join(', ')} it ships stand nowhere beside it`);
  }
  if (!existsSync(join(shipped.profile, STAMP)) || existsSync(join(shipped.profile, UNSTAMPED))) {
    throw new Error(`[run-chain] build: ${written} ships ${shipped.profile} with no stamp, and the backend reads a bridge at none`);
  }
  say(`build: ${written} is the installation, carrying the profile stamped from ${BRIDGE}`);
  return written;
}

/// 工序与 `crates/wiring/shape/chain.json` 的格同名：两处同名而这一处无格，运行到它即停。`build` 是入口名，`start` 是它跑到
/// 的那一格，一个动作一个格一个名。
const RECIPES = new Map([
  ['wrapper', wrapper],
  ['take', () => runStep('take')],
  ['absorb', () => runStep('absorb')],
  ['merge', () => runStep('merge')],
  ['patches', () => runStep('patches')],
  ['lock', lock],
  ['install', install],
  ['frontend', frontend],
  ['dev', () => desktopDev({ settle: true })],
  ['build', build],
  ['start', build],
]);

export async function runChain(entranceName) {
  const wanted = entrances().get(entranceName) ?? [entranceName];
  for (const name of wanted) {
    const recipe = RECIPES.get(name);
    if (recipe === undefined) {
      throw new Error(`[run-chain] ${name} is in the order and has no recipe`);
    }
    await recipe();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const requested = process.argv.slice(2);
  if (requested[0] === 'order') {
    process.stdout.write(`${(entrances().get(requested[1] ?? 'dev') ?? []).join('\n')}\n`);
  } else {
    runChain(requested[requested[0] === 'step' ? 1 : 0]);
  }
}
