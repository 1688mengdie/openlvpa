#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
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

/// A command that cannot be started at all is the one reading this step takes off it: a step that never started says nothing about
/// what it would have written, and the ones below it that read that product would answer a question about nothing.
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
  return settled;
}

/// A step that has to be read while it runs writes on this process's own streams: a step whose pipes fill stands still, and its
/// close is a line that never comes.
function spoken(command, args, cwd, environment) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: environment, stdio: 'inherit', windowsHide: true });
    child.on('error', (error) => reject(new Error(`[run-chain] ${command} does not come up (${error.message})`)));
    child.on('close', (code) => resolve(code));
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

/// The scripts a tree's packaging entry forwards to, the directory the platform script roots its output on, and the name that
/// script writes the installer by, are read off the entry and off that script: the entry names one map, the script of this host
/// states the directory it joins below the root it carries, and the function that writes the name states the name.
const PLATFORM_SCRIPT = /^\s*(?:const|let|var)\s+\w+\s*=\s*\{([\s\S]*?)\n\};/gmu;

const PLATFORM_ENTRY = /^\s*([A-Za-z0-9_]+)\s*:\s*['"]([^'"\n]+)['"]\s*,?\s*$/gmu;

const OUTPUT_DIRECTORY = /^\s*(?:const|let|var)\s+\w+\s*=\s*join\(([^;]*)\);/gmu;

const INSTALLER_NAME = /export\s+function\s+windowsInstallerFilename\s*\([^)]*\)\s*\{[\s\S]*?`([^`]*)`/mu;

const INSTALLER_VERSION = /^\s*(?:const|let|var)\s+\w+\s*=\s*JSON\.parse\s*\([\s\S]*?package\.json[\s\S]*?\);/mu;

const VERSION_FIELD = /\bversion\s*:\s*["']([^"']+)["']/u;

const TEMPLATE_SLOT = /\$\{([A-Za-z0-9_.]+)\}/gu;

function platformScript(entry) {
  const text = readFileSync(entry, 'utf8');
  const held = [...text.matchAll(PLATFORM_SCRIPT)]
    .map((found) => new Map([...found[1].matchAll(PLATFORM_ENTRY)].map((one) => [one[1], one[2]])))
    .find((one) => one.has(process.platform));
  return held === undefined ? null : join(dirname(entry), held.get(process.platform));
}

/// The place a platform script roots its output on: the segments it joins below the root it carries are the place the installer
/// lands, and a script that joins none writes it at that root itself.
function outputOf(script) {
  const [joined] = [...readFileSync(script, 'utf8').matchAll(OUTPUT_DIRECTORY)].map((found) => found[1].split(',').slice(1));
  return join(targetPath(PACKAGED), ...(joined ?? []).map((segment) => segment.trim().replace(/^['"]|['"]$/gu, '')));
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

/// The name a package is written under is the product's, read off the card the tree states at the root it hands in: every
/// installer that script writes is named after it, so the one statement of it stands there.
function packageName() {
  return JSON.parse(readFileSync(resolveTake('openbitfun', 'package.json'), 'utf8')).name;
}

function stamp() {
  const card = dirname(resolveTake('openbitfun', PROFILE_SCRIPT));
  run('npm', ['ci', '--no-audit', '--no-fund'], join(card, ...BRIDGE.split('/')), { ...process.env });
  run('npm', ['run', 'build'], join(card, ...BRIDGE.split('/')), { ...process.env });
  run(process.execPath, [resolveTake('openbitfun', PROFILE_SCRIPT)], card, { ...process.env });
  say(`profile: the card below ${BRIDGE} stands installed and compiled, and its profile stamped where the package reads it`);
}

/// One command takes a clean clone to an installation: the platform's packaging script builds the shell, the backend and the UI
/// from the mirror and writes them under the working root, and the profile is stamped before it runs because the package carries
/// what is stamped by then. The command is sent and the chain goes on from it; the step answers the file an installation comes out
/// of, at the place the script roots it and under the name this host's name asks that script for.
async function build() {
  const script = platformScript(packaging());
  stamp();
  await spoken(process.execPath, [packaging(), '--profile', PROFILE], dirname(dirname(packaging())), cargoEnvironment());
  const name = INSTALLER_NAME.exec(readFileSync(script, 'utf8'))?.[1] ?? '';
  const version = VERSION_FIELD.exec(INSTALLER_VERSION.exec(readFileSync(script, 'utf8'))?.[0] ?? '')?.[1];
  const written = join(outputOf(script), name
    .replace(TEMPLATE_SLOT, (_, slot) => ({ appName: packageName(), version, arch: /aarch64|arm64/u.test(process.arch) ? 'arm64' : 'x64' })[slot.split('.').pop()]));
  say(`build: ${written} is the installation the packaging script roots here`);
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
  ['dissolve', () => runStep('dissolve')],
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
