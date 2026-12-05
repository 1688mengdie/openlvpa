#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, lockPath } from './absorbed-sources.mjs';
import { desktopDev } from './desktop-dev.mjs';
import { buildWrapper, compilerEnvironment, wrapperBinary } from './install-rustc-wrapper.mjs';
import { PNPM_HOME_DIR, targetDir, targetPath } from './target-dir.mjs';
import { syncAbsorbedFrontend, writeFrontendCard } from './sync-absorbed-frontend.mjs';
import { runStep } from './sync-upstream.mjs';

export { REPO_ROOT };

/// 次序的唯一正文是 `crates/wiring/shape/src/step.rs` 的 `Entrance::path`。
/// 本文件不写第二份次序：两入口各自的格由那处派生，此处只按名派工。
const CHAIN = ['wrapper', 'take', 'absorb', 'merge', 'patches', 'install', 'lock'];

const ENTRANCES = new Map([
  ['dev', [...CHAIN, 'frontend', 'dev']],
  ['build', [...CHAIN, 'frontend', 'start']],
]);

const PNPM_LOCK = 'pnpm-lock.yaml';

const PACKAGE_BUILDS = ['esbuild', '@openbitfun/personal-whiteboard'];

const AIM_FILENAME = '.lvpa/mirror/openbitfun';

const PACKAGES = 'package.json';

const HOST_CARD = 'pnpm-workspace.yaml';

const SETTINGS = '# [upstream-sync] absorbed frontend settings';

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
/// above it is the one that writes the lock, so the two files the tools write are the two locks this repository states. The
/// same run links the members and builds the two whose scripts produce a file the UI imports.
///
/// The tree stands below this repository, so a card above it answers for no member of its own workspace and pnpm lays no module
/// where its scripts resolve them. pnpm answers from the tree's own card, so the tree is laid in the root card for the one pass
/// that lays them, its declared modules are named in the dependencies pnpm follows from there, and both cards are put back once
/// pnpm has answered.
function lock() {
  const cargo = lockPath(REPO_ROOT);
  const card = join(REPO_ROOT, ...AIM_FILENAME.split('/'), PACKAGES);
  const held = readFileSync(card, 'utf8');
  const declared = JSON.parse(held);
  const typed = Object.keys({ ...declared.dependencies, ...declared.devDependencies });
  const dependencies = Object.fromEntries(typed.map((name) => [name, declared.devDependencies?.[name] ?? declared.dependencies?.[name]]));
  run('cargo', ['generate-lockfile'], REPO_ROOT, cargoEnvironment());
  run('pnpm', ['install', '--ignore-scripts'], REPO_ROOT, pnpmEnvironment());
  writeFileSync(card, JSON.stringify({ ...declared, dependencies: { ...declared.dependencies, ...dependencies } }, null, 2));
  writeFileSync(HOST_CARD, readFileSync(HOST_CARD, 'utf8').replace(SETTINGS, `  - "${AIM_FILENAME}"\n${SETTINGS}`));
  run('pnpm', ['install', '--ignore-scripts', '--modules-dir', join(REPO_ROOT, ...AIM_FILENAME.split('/'), 'node_modules')], REPO_ROOT, pnpmEnvironment());
  writeFileSync(HOST_CARD, readFileSync(HOST_CARD, 'utf8').replace(`  - "${AIM_FILENAME}"\n`, ''));
  writeFileSync(card, held);
  run('pnpm', ['rebuild', ...PACKAGE_BUILDS], REPO_ROOT, pnpmEnvironment());
  say(`lock: ${cargo} and ${REPO_ROOT}/${PNPM_LOCK} stand resolved over the card the merge wrote, ${AIM_FILENAME}/node_modules stands laid from the tree's own card, and ${PACKAGE_BUILDS.join(', ')} stand built`);
}

/// The frontend card is written by the step that lays the members out, and the lock is resolved over those members: the card
/// comes first, because the resolution reads it.
function frontend() {
  writeFrontendCard();
  syncAbsorbedFrontend();
}

const RECIPES = new Map([
  ['wrapper', wrapper],
  ['take', () => runStep('take')],
  ['absorb', () => runStep('absorb')],
  ['merge', () => runStep('merge')],
  ['patches', () => runStep('patches')],
  ['install', install],
  ['lock', lock],
  ['frontend', frontend],
  ['dev', () => desktopDev()],
]);

/// 尚未按 2.0 基线写出的格。每一格在此点名，链跑到此停下并说出缺的是什么，
/// 不以读不到的文件抛 import 错。写出一格即从此表删去，不在别处留别名。
const UNWRITTEN = new Map([
  ['start', '按 2.0 基线的出包入口未写出：2.0 的原生外壳走 scripts/desktop-nsh-package.mjs，Tauri 已退役。'],
]);

export async function runChain(entranceName) {
  const wanted = ENTRANCES.get(entranceName) ?? [entranceName];
  for (const name of wanted) {
    if (UNWRITTEN.has(name)) {
      throw new Error(`[run-chain] ${name}: ${UNWRITTEN.get(name)}`);
    }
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
    process.stdout.write(`${(ENTRANCES.get(requested[1] ?? 'dev') ?? []).join('\n')}\n`);
  } else {
    runChain(requested[requested[0] === 'step' ? 1 : 0]);
  }
}
