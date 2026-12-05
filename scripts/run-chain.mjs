#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, lockPath, resolveTake } from './absorbed-sources.mjs';
import { desktopDev } from './desktop-dev.mjs';
import { buildWrapper, compilerEnvironment, wrapperBinary } from './install-rustc-wrapper.mjs';
import { PNPM_HOME_DIR, targetDir, targetPath } from './target-dir.mjs';
import { syncAbsorbedFrontend, writeFrontendCard } from './sync-absorbed-frontend.mjs';
import { runStep } from './sync-upstream.mjs';

export { REPO_ROOT };

const ORDER_ARGUMENT = '--order';

/// 次序与入口的唯一正文是 `crates/wiring/shape/src/step.rs`，它读 `crates/wiring/shape/chain.json`。
/// 本文件不写第二份：入口的格由那件二进制按 `--order` 读出，此处只按名派工。
function entrances() {
  buildWrapper();
  const read = spawnSync(wrapperBinary(), [ORDER_ARGUMENT], { cwd: REPO_ROOT, encoding: 'utf8' });
  if (read.error !== undefined) {
    throw new Error(`[run-chain] ${wrapperBinary()} does not come up (${read.error.message}), so the order stands read nowhere`);
  }
  if (read.status !== 0) {
    throw new Error(`[run-chain] ${wrapperBinary()} ${ORDER_ARGUMENT} left with ${read.status}: ${(read.stderr ?? '').trim()}`);
  }
  const held = JSON.parse(read.stdout);
  if (typeof held !== 'object' || held === null || Array.isArray(held)) {
    throw new Error(`[run-chain] ${wrapperBinary()} ${ORDER_ARGUMENT} stated ${read.stdout}, which is no entrance and no step of one`);
  }
  return new Map(Object.entries(held));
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

/// The output of a step that has to be read while it runs lands on this process's own streams: a step whose pipes fill stands
/// still, and its close is then a line that never comes.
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

/// The place one packaging script roots its own output on, and the files it states below that place: the directory it joins its
/// output from, the two directories it builds into, and the installer it names. A script stating none of them stops the step by
/// name rather than leaving this file a second copy of the names it writes.
function outputOf(script) {
  const text = readFileSync(script, 'utf8');
  const joined = (name) => {
    const stated = new RegExp(`const\\s+${name}\\s*=\\s*join\\(([^;]*)\\);`, 'u').exec(text);
    if (stated === null) {
      throw new Error(`[run-chain] ${script} states no \`${name}\`, so the place this step reads an installation at stands nowhere`);
    }
    return stated[1].split(',').map((part) => part.trim());
  };
  const nsh = joined('nshOut').at(-1);
  const web = joined('webOut').at(-1);
  const named = /const\s+outputPath\s*=\s*join\(outputDir,\s*([A-Za-z]+)\(\{[^}]*\}\)\);/u.exec(text);
  if (named === null) {
    throw new Error(`[run-chain] ${script} states no installer it writes, so the file an installation comes out of stands nowhere`);
  }
  const stated = new RegExp(`export\\s+function\\s+${named[1]}\\(([^)]*)\\)\\s*\\{[\\s\\S]*?return\\s+\`([^\`]*)\`;`, 'u').exec(text);
  if (stated === null) {
    throw new Error(`[run-chain] ${script} names ${named[1]} and states no name it answers with, so the installer stands nowhere`);
  }
  const fields = [...stated[1].matchAll(/([A-Za-z]+)\s*=/gu)].map((found) => found[1]);
  const spelled = stated[2].replace(/\$\{([^}]*)\}/gu, (_, inside) => {
    const named2 = inside.trim().replace(/^[A-Za-z]+\./u, '');
    const at = fields.indexOf(named2);
    if (at < 0) {
      throw new Error(`[run-chain] ${script} names \`${inside}\` in the installer it writes and reads no place of it, so that name stands unread`);
    }
    return '{}';
  });
  return {
    out: join(targetPath(PACKAGED), ...joined('outDir').slice(1)),
    nsh: join(targetPath(PACKAGED), nsh, 'app.json'),
    web: join(targetPath(PACKAGED), web),
    installer: new RegExp(`^${spelled.split('{}').map((one) => one.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('.+')}$`, 'u'),
  };
}

/// The two bundles a package copies beside its installation, and the card that says the profile was stamped rather than left as
/// the placeholder the tree writes when nothing was compiled into it.
const PROFILE_FACE = 'resources/dsh-profile';

const PROFILE_STAMP = '.openbitfun-bridge.json';

const PLACEHOLDER = 'NOT-BUILT.md';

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
/// only thing a package reads a profile by.
const PROFILE_SCRIPT = 'scripts/prepare-dsh-profile.mjs';

function stamp() {
  const card = dirname(resolveTake('openbitfun', PROFILE_SCRIPT));
  run('npm', ['ci', '--no-audit', '--no-fund'], join(card, ...BRIDGE.split('/')), { ...process.env });
  run('npm', ['run', 'build'], join(card, ...BRIDGE.split('/')), { ...process.env });
  run(process.execPath, [resolveTake('openbitfun', PROFILE_SCRIPT)], card, { ...process.env });
  say(`profile: the card below ${BRIDGE} stands installed and compiled, and its profile stamped where the package reads it`);
}

async function build() {
  const script = packaging();
  const platform = dirname(script);
  const face = outputOf(resolveTake('openbitfun', `scripts/${PKG[process.platform]}`));
  stamp();
  await spoken(process.execPath, [script, '--profile', PROFILE], dirname(platform), { ...compilerEnvironment(), CARGO_TARGET_DIR: targetDir() });
  const written = deepest(face.out).find((at) => face.installer.test(at.split('\\').at(-1)));
  if (written === undefined) {
    throw new Error(`[run-chain] build: ${face.out} carries no ${face.installer}, and no package that ships one was written there`);
  }
  const shipped = {
    profile: join(face.out, ...PKG_BUNDLES, PROFILE_FACE),
    nsh: face.nsh,
    web: face.web,
  };
  const missing = Object.entries(shipped).filter(([, at]) => !existsSync(at)).map(([one]) => one);
  if (missing.length > 0) {
    throw new Error(`[run-chain] build: ${written} stands written and the ${missing.join(', ')} it ships stand nowhere beside it`);
  }
  if (existsSync(join(shipped.profile, PLACEHOLDER)) || !existsSync(join(shipped.profile, PROFILE_STAMP))) {
    throw new Error(`[run-chain] build: ${written} ships a profile at ${shipped.profile} that carries no stamp, and the backend reads a bridge at none`);
  }
  say(`build: ${written} is the installation, carrying the profile stamped from ${BRIDGE}`);
  return written;
}

/// 包装动作落在一处，入口格各一：`start` 与 `build` 收同一份。
const BUILD = {
  package: 'desktop-nsh-package.mjs',
  windows: 'package-desktop-nsh-windows.mjs',
  macos: 'package-desktop-nsh-macos.mjs',
  linux: 'package-desktop-nsh-linux.mjs',
};

const BUNDLES = { profile: 'resources/dsh-profile', nsh: 'nsh-release', web: 'web-release' };

/// The place one platform's packaging script roots its own output on, and the names it states below that place: the directory
/// it joins its output from, the two directories it builds into, and the installer it answers with. A script stating neither
/// stops the step by name rather than leaving this file a second copy of the names it writes.
function outputOf(script) {
  const text = readFileSync(script, 'utf8');
  const joined = (name) => {
    const stated = new RegExp(`const\\s+${name}\\s*=\\s*join\\(([^;]*)\\);`, 'u').exec(text);
    if (stated === null) {
      throw new Error(`[run-chain] ${script} states no \`${name}\`, so the place an installation lands stands nowhere`);
    }
    return stated[1].split(',').map((part) => part.trim());
  };
  const out = joined('outDir');
  const named = /const\s+outputPath\s*=\s*join\(outputDir,\s*([A-Za-z]+)\(\{[^}]*\}\)\);/u.exec(text);
  if (named === null) {
    throw new Error(`[run-chain] ${script} states no installer it writes, so the file an installation comes out of stands nowhere`);
  }
  const stated = new RegExp(`export\\s+function\\s+${named[1]}\\(([^)]*)\\)\\s*\\{[\\s\\S]*?return\\s+\`([^\`]*)\`;`, 'u').exec(text);
  if (stated === null) {
    throw new Error(`[run-chain] ${script} names ${named[1]} and states no name it answers with, so the installer stands nowhere`);
  }
  const fields = [...stated[1].matchAll(/([A-Za-z]+)/gu)].map((found) => found[1]);
  const spelled = stated[2].replace(/\$\{([^}]*)\}/gu, (whole, inside) => {
    if (!fields.includes(inside.trim().replace(/^[A-Za-z]+\./u, ''))) {
      throw new Error(`[run-chain] ${script} writes \`${whole}\` into the installer it names and states no such place, so that name stands unread`);
    }
    return '{}';
  });
  const root = join(targetPath(PACKAGED), ...out.slice(1));
  return {
    out: root,
    nsh: join(root, joined('nshOut').at(-1), 'app.json'),
    web: join(root, joined('webOut').at(-1)),
    installer: new RegExp(`^${spelled.split('{}').map((one) => one.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('.+')}$`, 'u'),
  };
}

/// A directory's files, as places below it, so a build is read by what it wrote and never by where that stands.
function deepest(directory) {
  const held = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const at = join(directory, entry.name);
    if (entry.isDirectory()) held.push(...deepest(at));
    else if (entry.isFile()) held.push(at);
  }
  return held;
}

/// The packaging script of a tree reads its own cards and the sources the mirror lays, so both stand before it starts: what it
/// writes is its own, and the chain reads that at the place this script roots it.
function packaging() {
  return resolveTake('openbitfun', `scripts/${BUILD.package}`);
}

/// The card the profile is compiled from is the one the tree carries beside its own root card: that card states the harness the
/// bridge is built against, and the profile it writes is what the package carries.
const BRIDGE = 'packages/dsh-acp';

/// The bridge the backend reads out of a package is the profile the packaging script stamps, and the tree's build writes none
/// until that script has compiled the card it ships: the install and the compile are the script's own steps, and the stamp is the
/// only thing a package reads a profile by. A package left with the tree's placeholder ships no bridge while reading like one.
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

const PROFILE = 'release';

/// One command takes a clean clone to an installation: the platform's packaging script builds the shell, the backend and the UI
/// from the mirror and writes them under the working root, and the profile is stamped before it runs because the package carries
/// what is stamped by then. The step answers the file an installation comes out of.
async function build() {
  const script = packaging();
  const face = outputOf(resolveTake('openbitfun', `scripts/${BUILD[process.platform]}`));
  stamp();
  await spoken(process.execPath, [script, '--profile', PROFILE], dirname(dirname(script)), {
    ...compilerEnvironment(),
    CARGO_TARGET_DIR: targetDir(),
  });
  const written = existsSync(face.out) ? deepest(face.out).find((at) => face.installer.test(at.split('\\').at(-1))) : undefined;
  if (written === undefined) {
    throw new Error(`[run-chain] build: ${face.out} carries no ${face.installer}, and no package that ships one stands written there`);
  }
  const shipped = { nsh: face.nsh, web: face.web, profile: join(face.out, BUNDLES.profile) };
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

/// 工序与 `crates/wiring/shape/src/step.rs` 的格同名：两处同名而这一处无格，运行到它即停。`start` 与 `build` 收同一份：两者是同一
/// 包装动作的两个入口格，格各一、动作落在一处。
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
