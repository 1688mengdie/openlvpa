#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPOSITORY_ROOT, standRun } from './target-dir.mjs';
import { rootCardPath, productRoot } from './absorbed-sources.mjs';
import { hostEnvironment, chainOf, productWrapper, wrapperCard, WRAPPER_PROFILE, WRAPPER_VARIABLE } from './build-environment.mjs';
import { CARRIED_CRATES, EDGE_CRATE } from './own-crates.mjs';
import { liveTableEntries, readStringArray } from './toml-lines.mjs';

const PINNED = 'rust-toolchain.toml';

const WRAPPER = 'lvpa-rustc-wrapper';

function copyTree(from, into) {
  if (!statSync(from).isDirectory()) {
    mkdirSync(dirname(into), { recursive: true });
    writeFileSync(into, readFileSync(from));
    return;
  }
  mkdirSync(into, { recursive: true });
  for (const name of readdirSync(from)) {
    if (name === 'target' || name === 'node_modules') continue;
    copyTree(join(from, name), join(into, name));
  }
}

/**
 * The wrapper crate of this repository laid whole into the product at the path it states, so a build of the product reads
 * it there and never here.
 */
export function carryWrapper() {
  const carried = CARRIED_CRATES.lvpa_rustc_wrapper;
  copyTree(join(REPOSITORY_ROOT, ...carried.split('/')), join(productRoot(), ...carried.split('/')));
}

/**
 * The crate every crate of the product is built with, built out of the product's own card: its output is the module the
 * wrapper hands to every compiler invocation of the product.
 */
export function buildEdge(environment) {
  standRun('cargo', ['build', '--package', 'lvpa_edge', '--manifest-path', rootCardPath()], { cwd: dirname(rootCardPath()), environment: bare(environment) });
  process.stdout.write(`[install-rustc-wrapper] the module ${EDGE_CRATE} states stands built from ${rootCardPath()}\n`);
}

/** The wrapper every build of the product runs, built out of the product's own card. */
export function buildWrapper(environment) {
  standRun('cargo', ['build', '--package', WRAPPER, '--bins', '--profile', WRAPPER_PROFILE], { cwd: dirname(rootCardPath()), environment: bare(environment) });
  process.stdout.write(`[install-rustc-wrapper] built ${WRAPPER} into the product as ${productWrapper()}\n`);
}

/** A build of the two crates the product carries reads no wrapper: the wrapper is one of them, and the other stands built for it. */
function bare(environment) {
  const { [WRAPPER_VARIABLE]: _unrun, ...rest } = environment;
  return rest;
}

function pinnedEntry(key) {
  const card = join(REPOSITORY_ROOT, PINNED);
  return liveTableEntries(readFileSync(card, 'utf8'), 'toolchain', card).find((entry) => entry.key === key)?.value;
}

function pinnedChannel() {
  const named = /^"([^"]+)"$/u.exec(pinnedEntry('channel') ?? '')?.[1];
  if (named === undefined) throw new Error(`[install-rustc-wrapper] ${PINNED} states no channel, and the step below reads the toolchain it pins`);
  return named;
}

function pinnedTargets() {
  const named = /^\[(.*)\]$/u.exec(pinnedEntry('targets') ?? '')?.[1];
  const held = named === undefined ? [] : [...named.matchAll(/"([^"]*)"/gu)].map((found) => found[1]);
  if (held.length === 0) throw new Error(`[install-rustc-wrapper] ${PINNED} states no targets, and the step below reads the targets it pins`);
  return held;
}

export function cratesLock(environment) {
  const card = rootCardPath();
  const members = readStringArray(readFileSync(card, 'utf8'), 'members', card);
  const own = Object.freeze({ ...bare(environment), RUSTUP_TOOLCHAIN: pinnedChannel() });
  standRun('rustup', ['toolchain', 'install', pinnedChannel(), ...pinnedTargets().flatMap((target) => ['--target', target])], { cwd: REPOSITORY_ROOT, environment: own });
  standRun('cargo', ['generate-lockfile'], { cwd: dirname(card), environment: own });
  const cargo = join(dirname(card), 'Cargo.lock');
  if (!existsSync(cargo)) throw new Error(`[install-rustc-wrapper] ${card} stands resolved and ${cargo} stands nowhere, so the step below this one reads no lock`);
  const held = (readFileSync(cargo, 'utf8').match(/^\[\[package\]\]/gmu) ?? []).length;
  if (held < members.length) {
    throw new Error(`[install-rustc-wrapper] ${cargo} states ${held} package(s) and ${card} lists ${members.length} member(s): a lock under the workspace it resolves is no lock`);
  }
  process.stdout.write(`[install-rustc-wrapper] lock: ${cargo} stands resolved over the ${members.length} member(s) of ${card}\n`);
}

/** The rustc wrapper of the product, laid there and built there, so any build of the product runs the wrapper it carries. */
export function installWrapper(environment) {
  carryWrapper();
  buildWrapper(environment);
  process.stdout.write(`[install-rustc-wrapper] ${wrapperCard()} names ${productWrapper()}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    installWrapper(chainOf(hostEnvironment(process.env)));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
