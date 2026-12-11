#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPOSITORY_ROOT, bench, standRun } from './target-dir.mjs';
import { rootCardPath, targetDir } from './absorbed-sources.mjs';
import { chainBuildingWrapper, hostEnvironment, chainOf, wrapperBinary, wrapperCard, WRAPPER_PROFILE } from './build-environment.mjs';
import { EDGE_CRATE, SEAM_CRATES } from './own-crates.mjs';
import { liveTableEntries, readStringArray } from './toml-lines.mjs';

const PINNED = 'rust-toolchain.toml';

const WRAPPER = 'lvpa-rustc-wrapper';

const HOST_CARD = 'Cargo.toml';

const PACKAGE_HEAD = '[workspace.package]';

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

/** The bench the wrapper is built on: the crates this repository owns, and the package data the seed's card states. */
function benchCard(at) {
  for (const crate of SEAM_CRATES) copyTree(join(REPOSITORY_ROOT, ...crate.split('/')), join(at, ...crate.split('/')));
  const rows = ['[workspace]', 'members = [', ...SEAM_CRATES.map((crate) => `"${crate}",`), ']', ''];
  const card = readFileSync(join(REPOSITORY_ROOT, HOST_CARD), 'utf8').split('\n');
  const opened = card.findIndex((line) => line.trim() === PACKAGE_HEAD);
  const closed = card.findIndex((line, index) => index > opened && /^\s*\[/u.test(line));
  rows.push(PACKAGE_HEAD, ...card.slice(opened + 1, closed === -1 ? card.length : closed).filter((line) => !/^#\s*\[upstream-sync\]/u.test(line)));
  writeFileSync(join(at, HOST_CARD), `${rows.join('\n')}\n`, 'utf8');
  writeFileSync(join(at, PINNED), readFileSync(join(REPOSITORY_ROOT, PINNED)), 'utf8');
}

export function buildWrapper(environment) {
  const seam = bench('seam');
  try {
    benchCard(seam);
    standRun('cargo', ['build', '--package', WRAPPER, '--bins', '--profile', WRAPPER_PROFILE], {
      cwd: seam,
      environment: Object.freeze({ ...environment, ...chainBuildingWrapper() }),
    });
  } finally {
    rmSync(seam, { recursive: true, force: true });
  }
  if (!existsSync(wrapperBinary())) throw new Error(`[install-rustc-wrapper] ${wrapperBinary()} stands nowhere once ${WRAPPER} is built at the profile ${WRAPPER_PROFILE}, and the next step reads it there`);
  if (!existsSync(wrapperCard())) throw new Error(`[install-rustc-wrapper] ${wrapperCard()} states no rustc-wrapper once ${WRAPPER} is built, and the builds that read a card carry none`);
  process.stdout.write(`[install-rustc-wrapper] built ${WRAPPER} beside ${targetDir()} as ${relative(targetDir(), wrapperBinary())}\n`);
}

/**
 * The one module every crate of the product is built with: the crate stands with the crates this repository adds, so
 * the build of the product lays it beside them before the first crate of the product is compiled.
 */
export function buildEdge(environment) {
  standRun('cargo', ['build', '--package', 'lvpa_edge', '--manifest-path', rootCardPath()], { cwd: dirname(rootCardPath()), environment });
  process.stdout.write(`[install-rustc-wrapper] the module ${EDGE_CRATE} states stands built from ${rootCardPath()}\n`);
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
  const own = Object.freeze({ ...environment, ...chainBuildingWrapper(), RUSTUP_TOOLCHAIN: pinnedChannel() });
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    buildWrapper(chainOf(hostEnvironment(process.env)));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
