#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT,
  absorbedProjects,
  lockPath,
  mirrorWorkspaceRoot,
  rootCardPath,
  installStepFileOf,
} from './absorbed-sources.mjs';
import { desktopDev } from './desktop-dev.mjs';
import { buildWrapper, wrapperBinary, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { seedFingerprint } from './seed-fingerprint.mjs';
import { seedManifest } from './seed-manifest.mjs';
import { readStringArray } from './toml-lines.mjs';
import { pnpmEnvironment, targetDir, targetPath } from './target-dir.mjs';
import { syncAbsorbedFrontend } from './sync-absorbed-frontend.mjs';
import { STEPS } from './sync-upstream.mjs';

export { REPO_ROOT };

const SHAPE = new URL('../crates/wiring/shape/chain.json', import.meta.url);

/// The one record of the seed this working root was unfolded from, kept beside the take and the mirror it is read against.
const SEED_RECORD = targetPath('seed-fingerprint');

/// The step the development entrance stands at: a run that reaches it on a working root unfolded from this seed reads what that
/// unfold laid and stops here, and a run unfolding the seed reaches every step above it and this one.
const DEV_STEP = 'dev';

/// 次序与入口的唯一正文是 `crates/wiring/shape/chain.json`：本文件读它，不写第二份。
function shape() {
  return JSON.parse(readFileSync(SHAPE, 'utf8'));
}

const STANDSTILL = 'this run stands still';

function noStep(what) {
  return new Error(`[run-chain] ${what}: ${STANDSTILL}`);
}

/// The one reading of the card this file and every entrance take: a step stands once by its name, its `after` names a step the
/// card states or opens the chain, the steps close into no cycle, and an entrance ends on a step the card states. A recipe stands
/// under every step the card states and under no other name, so the card and the recipes answer one question once here, before
/// the run has started, rather than at the step the run reaches after the work above it is already done.
///
/// A product stands written once: a name two steps write is a name no reader can tell the writer of, so the card states that
/// disagreement rather than the run resolving one of the two. A product a step reads and no step above it writes stands at that
/// step as absent, which is the one product a step sees without a writer.
///
/// The entrance the run asks for is the one the card states, and the step the card stands at a name is that name alone: what the
/// run reaches is one path, read off the card rather than guessed at as the name asked for. Each step of that path is handed the
/// products it reads, and a name outside them is a name that step never sees.
function readShape() {
  const held = shape();
  const steps = held.steps ?? [];
  const names = new Set();
  for (const { name } of steps) {
    if (names.has(name)) throw noStep(`the card states the step named ${name} twice`);
    names.add(name);
  }
  for (const { name, after } of steps) {
    if (after !== null && !names.has(after)) throw noStep(`the card stands the step named ${name} after ${after}, which it does not state`);
  }
  const written = new Map();
  for (const { name, writes } of steps) {
    for (const product of writes ?? []) {
      if (written.has(product)) throw noStep(`the card states ${product} written by ${written.get(product)} and by ${name}, and a product stands written once`);
      written.set(product, name);
    }
  }
  const below = (terminus) => {
    const seen = new Set();
    for (let at = terminus; at !== null; at = steps.find((step) => step.name === at)?.after ?? null) {
      if (seen.has(at)) throw noStep(`the card closes the steps below ${terminus} into a cycle at ${at}`);
      seen.add(at);
    }
    return [...seen].reverse();
  };
  const unrecipe = [...names].filter((name) => stepAt(name) === undefined);
  if (unrecipe.length !== 0) throw noStep(`no recipe stands under the step named ${unrecipe.join(', ')}`);
  const unfound = [...RECIPES.keys(), ...STEPS.keys()].filter((name) => !names.has(name));
  if (unfound.length !== 0) throw noStep(`a recipe stands under no step of the card: ${unfound.join(', ')}`);
  return (asked) => {
    const stated = (held.entrances ?? []).find(({ name }) => name === asked);
    const path = stated !== undefined
      ? [...below(stated.terminus), stated.terminus]
      : names.has(asked) ? [...below(asked), asked] : below(asked);
    let above = new Set();
    return path.map((name) => {
      const { reads = [], writes = [] } = steps.find((step) => step.name === name) ?? {};
      const visible = new Set(reads.filter((product) => above.has(product)));
      above = new Set([...above, ...writes]);
      return { name, visible };
    });
  };
}

function say(what) {
  process.stdout.write(`[run-chain] ${what}\n`);
}

/// A command is sent and the chain goes on from it: this reading holds no judgement of the status it answers with, so no step
/// is taken off the path for what a command made of itself, and every caller is sent its command by this one place.
function run(command, args, cwd, environment) {
  const settled = spawnSync(quoted(command), args.map(quoted), {
    cwd,
    env: environment,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    shell: true,
  });
  const said = `${settled.stderr ?? ''}\n${settled.stdout ?? ''}`.trim();
  if (said !== '') process.stderr.write(`${said}\n`);
  return settled;
}

/// A command or an argument as the shell reads it as one word: a shell joins the words it is handed on one line, so a word carrying a
/// space is one the shell splits, and the quotes below are what state it as one.
const quoted = (word) => (/[\s"]/u.test(word) ? `"${word.replace(/"/gu, '\\"')}"` : word);

/// A step that has to be read while it runs writes on this process's own streams, and its close stands as the go-ahead for the
/// step below it rather than as a reading of what the command made of itself.
function spoken(command, args, cwd, environment) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: environment, stdio: 'inherit', windowsHide: true });
    child.on('error', (error) => {
      process.stderr.write(`[run-chain] ${command} does not come up in ${cwd} (${error.message})\n`);
      resolve();
    });
    child.on('close', () => resolve());
  });
}

/// The packages a build of this workspace reads are the ones the root card and the mirror it lists resolve to: the frontend
/// step lays them inside the working root, and the artifacts of a link read there as well.
function cargoEnvironment() {
  return { ...wrapperEnvironment(), CARGO_TARGET_DIR: targetDir() };
}

function wrapper() {
  buildWrapper();
  say(`wrapper: ${wrapperBinary()} is in place`);
}

/// The development entrance stands below the wrapper step, which built the binary the rebuild the dev chain's watch sends
/// compiles through: the card states that edge, so a run that reaches this step has the binary in place behind it.
function dev() {
  return desktopDev({ settle: true });
}

/// The one lock this step resolves is the crates': `generate-lockfile` reads the dependency declarations the merge cut into the
/// root card and the edges the patches landed beside them, so this step stands below both and above every build. It reads the
/// index and asks no package to stand here, which is why no fetch stands above it. The pnpm lock is resolved by the merge, which
/// writes the card of the closure it locks, and this step names that one nowhere a second time.
///
/// The card cargo resolves this workspace from is the one the merge writes, and that card stands one directory below the root it
/// states every member and every `path` row from: the card is read as it stands, the lock stands beside it, and the members are
/// the rows alone, since a row already counts from the directory the card stands in. The rows are counted off the card the merge
/// wrote, which is the one card this step's lock resolves, so a member no card answers stops this step by name rather than as a
/// lock resolved over half the workspace.
function lock() {
  const card = rootCardPath();
  const members = cardMembers(readFileSync(card, 'utf8'), card);
  run('cargo', ['generate-lockfile'], dirname(card), cargoEnvironment());
  const cargo = lockPath();
  if (!existsSync(cargo)) {
    throw new Error(`[run-chain] ${card} stands resolved and ${cargo} stands nowhere, so the step below this one reads no lock`);
  }
  const held = (readFileSync(cargo, 'utf8').match(/^\[\[package\]\]/gmu) ?? []).length;
  if (held < members.length) {
    throw new Error(`[run-chain] ${cargo} states ${held} package(s) and ${card} lists ${members.length} member(s): a lock under the workspace it resolves is no lock`);
  }
  say(`lock: ${cargo} stands resolved over the ${members.length} member(s) of ${card}`);
}

/// The rows a card states inside its `members` array are read by the one reading of a TOML array this repository holds, so the
/// places they name are the places the merge wrote and no second reader of the same card stands beside it.
function cardMembers(text, sourceName) {
  return readStringArray(text, 'members', sourceName);
}

/// The MiniApp a clean clone ships is landed where the installer carries it, and the host releases that copy into the app
/// directory it reads once the app is installed: what this step writes is the copy an installation carries, so it lands ahead
/// of the lock and the build rather than beside them.
function payload() {
  for (const held of syncOpenAlgoFrontend()) say(`payload: ${held.id} stands landed at ${held.target}, the copy an installer carries`);
}

/// The frontend the native UI is built from is the app's own sources, which the tree keeps and the root card does not list: nsh
/// resolves the entry out of that app and the packages the renderers are compiled with out of the workspace, and the app stands
/// inside the mirror every other frontend of the same tree stands in. The install lays the packages the root card and the cards
/// its members state, and it stands below the lock, which settled the root card before anything is built from it. It fetches as
/// it lays: nothing the walk below it reads asks a package to stand here before the crates' lock is resolved, and a fetch of its
/// own would be a second, earlier answer to the question this step settles.
///
/// The install roots at the workspace the merge wrote the cards of, which is the mirror: the members the card lists are a closure
/// one store resolves, so a store laid anywhere else is that closure read against a card that names it from another directory. An
/// app that states no card of its own is no package the store resolves, so it reads the closure from the one install the workspace
/// root lays and no install of its own stands beside that one.
///
/// The patches a member's card declares are applied by the install that resolves the member, and the card that declares them
/// stands at the root this install roots at: a pack the workspace states stays unpatched wherever the install skips the step that
/// applies it, so the install applies them and the pack the build reads is the one the card describes.
function frontend() {
  run('pnpm', ['install'], mirrorWorkspaceRoot(), pnpmEnvironment());
  say(`frontend: ${APP} reads the closure the card at the mirror root lays`);
  return vendor();
}

const APP = 'src/apps/desktop-nsh';

/// The frontend a native build ships is read from the card of the app directory it is built for, and the renderers that card names
/// are what a clone carries the sources of: one producer is a package of this workspace, and the rest are bundles the tree's own
/// script compiles from the packages the install laid. The vendor writer runs here, once, rather than from inside the packaging
/// script's parallel build, where it would reach for that producer before anything built it.
function vendor() {
  const script = installStepFileOf('openbitfun', VENDOR_SCRIPT);
  run(process.execPath, [script], dirname(dirname(script)), pnpmEnvironment());
  say(`vendor: ${VENDOR_SCRIPT} wrote every renderer the app cards name`);
}

const VENDOR_SCRIPT = 'scripts/sync-nsh-vendor-assets.mjs';

/// The package a tree's own packaging script writes, read at the place that script roots its output on: the tree's `target/`,
/// which the working root stands in for.
const PACKAGED = 'desktop-nsh-package';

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
  return installStepFileOf('openbitfun', `scripts/${PACKAGED}.mjs`);
}

/// The name a package is written under is the product's, read off the card the tree states at the root it hands in: every
/// installer that script writes is named after it, so the one statement of it stands there.
function packageName() {
  return JSON.parse(readFileSync(installStepFileOf('openbitfun', 'package.json'), 'utf8')).name;
}

/// One command takes a clean clone to an installation: the platform's packaging script builds the shell, the backend and the UI
/// from the mirror and writes them under the working root, and the profile is the script's own step, driven by the `--profile`
/// this call hands it. The command is sent and the chain goes on from it; the step answers the file an installation comes out
/// of, at the place the script roots it and under the name this host's name asks that script for.
async function build() {
  const script = platformScript(packaging());
  await spoken(process.execPath, [packaging(), '--profile', PROFILE], dirname(dirname(packaging())), cargoEnvironment());
  const name = INSTALLER_NAME.exec(readFileSync(script, 'utf8'))?.[1] ?? '';
  const version = VERSION_FIELD.exec(INSTALLER_VERSION.exec(readFileSync(script, 'utf8'))?.[0] ?? '')?.[1];
  const written = join(outputOf(script), name
    .replace(TEMPLATE_SLOT, (_, slot) => ({ appName: packageName(), version, arch: /aarch64|arm64/u.test(process.arch) ? 'arm64' : 'x64' })[slot.split('.').pop()]));
  say(`build: ${written} is the installation the packaging script roots here`);
  return written;
}

/// 工序与 `crates/wiring/shape/chain.json` 的格同名，一格一份：`build` 是入口名，`start` 是它跑到的那一格。
const RECIPES = new Map([
  ['wrapper', wrapper],
  ['payload', payload],
  ['lock', lock],
  ['frontend', frontend],
  ['dev', dev],
  ['start', build],
]);

function stepAt(name) {
  return RECIPES.get(name) ?? STEPS.get(name);
}

export async function runChain(entranceName) {
  const unfolded = entranceName === 'dev' && (!existsSync(SEED_RECORD) || readFileSync(SEED_RECORD, 'utf8').trim() !== seedFingerprint() || !seedManifest());
  let grounded = new Set();
  for (const { name, visible } of readShape()(entranceName)) {
    if (entranceName === 'dev' && !unfolded && name === DEV_STEP) break;
    grounded = (await stepAt(name)(absorbedProjects(), grounded, visible)) ?? grounded;
  }
  if (entranceName === 'dev' && unfolded) writeFileSync(SEED_RECORD, `${seedFingerprint()}\n`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const requested = process.argv.slice(2);
  if (requested[0] === 'order') process.stdout.write(`${readShape()(requested[1] ?? 'dev').map(({ name }) => name).join('\n')}\n`);
  else runChain(requested[requested[0] === 'step' ? 1 : 0]).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
