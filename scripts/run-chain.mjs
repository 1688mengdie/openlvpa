#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT,
  TREE_MANIFEST,
  absorbedProjects,
  cardBase,
  cardPath,
  lockPath,
  resolveTake,
  treeMember,
} from './absorbed-sources.mjs';
import { desktopDev } from './desktop-dev.mjs';
import { buildWrapper, compilerEnvironment, wrapperBinary } from './install-rustc-wrapper.mjs';
import { syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { contentOf, lineTerminator, splitLines } from './toml-lines.mjs';
import { PNPM_HOME_DIR, targetDir, targetPath } from './target-dir.mjs';
import { syncAbsorbedFrontend } from './sync-absorbed-frontend.mjs';
import { STEPS } from './sync-upstream.mjs';

export { REPO_ROOT };

const SHAPE = new URL('../crates/wiring/shape/chain.json', import.meta.url);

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
/// The entrance the run asks for is the one the card states, and the step the card stands at a name is that name alone: what the
/// run reaches is one path, read off the card rather than guessed at as the name asked for.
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
    if (stated !== undefined) return [...below(stated.terminus), stated.terminus];
    return names.has(asked) ? [...below(asked), asked] : below(asked);
  };
}

function say(what) {
  process.stdout.write(`[run-chain] ${what}\n`);
}

/// The command is sent and the chain goes on from it, whatever it answers: a step that never started writes nothing, and the step
/// below it reads that absence as the empty product it is.
function run(command, args, cwd, environment) {
  return spawnSync(command, args, {
    cwd,
    env: environment,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    shell: true,
  });
}

/// A step that has to be read while it runs writes on this process's own streams: a step whose pipes fill stands still, and its
/// close is a line that never comes.
function spoken(command, args, cwd, environment) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: environment, stdio: 'inherit', windowsHide: true });
    child.on('error', () => resolve(null));
    child.on('close', (code) => resolve(code));
  });
}

/// The packages a build of this workspace reads are the ones the root card and the mirror it lists resolve to: the frontend
/// step lays them inside the working root, and the artifacts of a link read there as well.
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

/// The development entrance stands on the wrapper a rebuild compiles through: the rebuild is one `cargo build` the dev chain's watch
/// sends, and a wrapper that stands nowhere answers no build, so this step reads that binary before the chain goes on.
function dev() {
  if (!existsSync(wrapperBinary())) {
    throw new Error(`[run-chain] ${wrapperBinary()} stands nowhere, and the rebuild the dev chain starts compiles through it`);
  }
  return desktopDev({ settle: true });
}

/// The one lock this step resolves is the crates': `generate-lockfile` reads the dependency declarations the merge cut into the
/// root card and the edges the patches landed beside them, so this step stands below both and above every build. It reads the
/// index and asks no package to stand here, which is why no fetch stands above it. The pnpm lock is resolved by the merge, which
/// writes the card of the closure it locks, and this step names that one nowhere a second time.
///
/// The card cargo resolves this workspace from is the one the merge writes, and that card stands one directory below the root it
/// states every member and every `path` row from: the card is read as it stands, the lock stands beside it, and the members are
/// the rows alone, since a row already counts from the directory the card stands in. A member no card answers stops this step by
/// name rather than as a lock resolved over half the workspace.
function lock() {
  const card = targetPath(TREE_MANIFEST);
  const source = join(REPO_ROOT, TREE_MANIFEST);
  const root = dirname(card);
  const members = cardMembers(readFileSync(source, 'utf8'));
  writeFileSync(card, memberRows(readFileSync(source, 'utf8'), members), 'utf8');
  const resolved = run('cargo', ['generate-lockfile'], root, cargoEnvironment());
  if (resolved.status !== 0) {
    throw new Error(`[run-chain] ${card} resolves no lock: ${(resolved.stderr ?? '').trim()}`);
  }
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

/// The rows a card states inside its `members` array, as the place each one stands at in the card itself: a row is counted from the
/// directory its card stands at, which is the directory the command below runs on, and this step writes every row as a place a
/// card there can be read at, so the rows are the places the card names and no root is read into them a second time.
function cardMembers(text) {
  const rows = splitLines(text);
  const open = rows.findIndex((row) => /^\s*members\s*=\s*\[/u.test(contentOf(row)));
  if (open < 0) throw new Error('[run-chain] the root card states no members array, and this workspace resolves from one');
  const shut = rows.findIndex((row, below) => below > open && /^\s*\]/u.test(contentOf(row)));
  return rows.slice(open + 1, shut < 0 ? rows.length : shut)
    .map((row) => /^\s*"([^"]+)"\s*,?\s*$/u.exec(contentOf(row))?.[1])
    .filter((entry) => entry !== undefined)
    .map((entry) => treeMember(entry));
}

/// The card with each member row written as the place the member stands at in it, and every line carrying the terminator it came
/// in with so a card read back is the card this write left. A member the card states past what the count asked for leaves with
/// the row it stood on, and a row the count names past the rows the card states is written one row per place. A member written
/// below the working root is how the merge states it, and a member card there is read from the directory the card that names it
/// stands at, so the row leaves that root off.
function memberRows(text, members) {
  const rows = splitLines(text);
  const terminator = lineTerminator(text);
  const open = rows.findIndex((row) => /^\s*members\s*=\s*\[/u.test(contentOf(row)));
  if (open < 0) throw new Error('[run-chain] the root card states no members array, and this workspace resolves from one');
  const shut = rows.findIndex((row, below) => below > open && /^\s*\]/u.test(contentOf(row)));
  const closing = shut < 0 ? rows.length : shut;
  const base = `${cardBase(targetDir())}/`;
  const inside = members.map((member) => (treeMember(member).startsWith(base) ? treeMember(member).slice(base.length) : treeMember(member)));
  let cursor = 0;
  const kept = rows.map((row, at) => {
    if (at <= open || at >= closing) return row;
    if (/^\s*"([^"]+)"\s*,?\s*$/u.exec(contentOf(row)) === null) return row;
    if (cursor >= inside.length) return row.replace(contentOf(row), '');
    const held = inside[cursor];
    cursor += 1;
    return `"${held}",${terminator}`;
  });
  const extra = inside.slice(cursor).map((member) => `"${member}",${terminator}`);
  if (extra.length !== 0) kept.splice(closing, 0, ...extra);
  return kept.join('\n');
}

/// The MiniApp a clean clone ships is landed where the installer carries it, and the host releases that copy into the app
/// directory it reads once the app is installed: what this step writes is the copy an installation carries, so it lands ahead
/// of the lock and the build rather than beside them.
function payload() {
  for (const held of syncOpenAlgoFrontend()) say(`payload: ${held.id} stands landed at ${held.target}, the copy an installer carries`);
}

/// The frontend the native UI is built from is the app's own card, which the tree keeps and the root card does not list: nsh
/// resolves the entry and the packages the renderers are compiled with out of that card, and it stands inside the mirror every
/// other frontend of the same tree stands in. The install lays the packages that card and the root card name, and it stands below
/// the lock, which settled the root card before anything is built from it. It fetches as it lays: nothing the walk below it reads
/// asks a package to stand here before the crates' lock is resolved, and a fetch of its own would be a second, earlier answer to
/// the question this step settles.
function frontend() {
  run('pnpm', ['install', '--ignore-scripts'], REPO_ROOT, pnpmEnvironment());
  const app = join(dirname(resolveTake('openbitfun', VENDOR_SCRIPT)), ...APP.split('/'));
  run('pnpm', ['install', '--ignore-scripts', '--ignore-workspace'], app, pnpmEnvironment());
  say(`frontend: ${APP} stands linked from its own card beside the card the merge wrote`);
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
  return resolveTake('openbitfun', `scripts/${PACKAGED}.mjs`);
}

/// The name a package is written under is the product's, read off the card the tree states at the root it hands in: every
/// installer that script writes is named after it, so the one statement of it stands there.
function packageName() {
  return JSON.parse(readFileSync(resolveTake('openbitfun', 'package.json'), 'utf8')).name;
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
  let grounded = new Set();
  for (const name of readShape()(entranceName)) {
    grounded = (await stepAt(name)(absorbedProjects(), grounded)) ?? grounded;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const requested = process.argv.slice(2);
  if (requested[0] === 'order') process.stdout.write(`${readShape()(requested[1] ?? 'dev').join('\n')}\n`);
  else runChain(requested[requested[0] === 'step' ? 1 : 0]).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
