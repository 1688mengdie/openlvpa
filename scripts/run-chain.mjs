#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  APP_ROOT,
  REPO_ROOT,
  ROOT_CONFIG_NAMES,
  bundleDir,
  carryBundle,
  laidTree,
  shellBuildCommand,
  shellConfig,
  shellCrateDirectory,
  shellCrateRoot,
  webUiBench,
} from './desktop-config.mjs';
import {
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  absorbedProjects,
  buildConfigFiles,
  cutCard,
  lockPath,
  mirrorRoot,
} from './absorbed-sources.mjs';
import { buildWrapper, compilerEnvironment, wrapperArguments, wrapperBinary, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { removeRootConfig, runTauriToExit } from './tauri-run.mjs';
import { MODULES_DIR, PNPM_HOME_DIR, PNPM_STORE_DIR, STORE_VIRTUAL_DIR, targetDir } from './target-dir.mjs';
import { resolutionEnvironment } from './miniapp-entry.mjs';
import { runStep } from './sync-upstream.mjs';

const REPOSITORY_ENV = 'LVPA_REPO_ROOT';

const here = dirname(fileURLToPath(import.meta.url));

function run(command, args, environment = process.env) {
  const settled = spawnSync(command, args, {
    cwd: REPO_ROOT,
    env: environment,
    stdio: 'inherit',
    shell: command.endsWith('.cmd'),
  });
  if (settled.error !== undefined) {
    throw new Error(`[run-chain] ${command} does not come up (${settled.error.message})`);
  }
}

function readJson(at) {
  try {
    return JSON.parse(readFileSync(at, 'utf8'));
  } catch (error) {
    throw new Error(`[run-chain] ${at} does not read as JSON (${error.message})`);
  }
}

function wrapper() {
  process.stdout.write(`[run-chain] wrapper: settling the edges the trees state before ${wrapperBinary()} is read\n`);
  buildWrapper();
  settleEdges(wrapperBinary());
  process.stdout.write(`[run-chain] wrapper: ${wrapperBinary()} is in place\n`);
}

function settleEdges(binary, environment = wrapperEnvironment()) {
  const landed = spawnSync(binary, ['--settle-member-edges'], {
    cwd: REPO_ROOT,
    env: environment,
    encoding: 'utf8',
  });
  if (landed.error !== undefined) {
    throw new Error(`[run-chain] ${binary} does not come up (${landed.error.message})`);
  }
  if (landed.stdout) process.stdout.write(landed.stdout);
}

function stepEnvironment() {
  const environment = compilerEnvironment();
  if (environment[REPOSITORY_ENV] === undefined || environment[REPOSITORY_ENV] === '') {
    environment[REPOSITORY_ENV] = REPO_ROOT;
  }
  return environment;
}

const CHAIN = ['wrapper', 'take', 'absorb', 'merge', 'patches', 'install', 'lock'];

const FRONTEND_PRODUCTS = [
  {
    name: 'mobile-web',
    directory: 'src/mobile-web',
    producer: 'build',
    produces: 'dist',
    cards: ['src/mobile-web/package.json', 'design-system/package.json'],
    preludes: ['../design-system:build:packages'],
  },
  {
    name: 'ppt-live',
    directory: 'src/crates/contracts/product-domains/src/miniapp/builtin/assets/ppt-live',
    producer: 'node:build-openbitfun.mjs',
    produces: 'dist/ui.bundle.js',
  },
];

const ESBUILD_HOOK = `
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const STORE = '${join(targetDir(), PNPM_STORE_DIR, STORE_VIRTUAL_DIR).split('\\').join('/')}';
const MODULES = '${join(targetDir(), MODULES_DIR).split('\\').join('/')}';
const LOCKS = '${join(REPO_ROOT, 'pnpm-lock.yaml').split('\\').join('/')}';
function lockedVersion() {
  const line = readFileSync(LOCKS, 'utf8').split(/\\r?\\n/).find((row) => /^\\s{2}esbuild@/.test(row) || /esbuild@\\d/.test(row));
  const found = line === undefined ? null : line.match(/esbuild@(\\d+\\.\\d+\\.\\d+)/);
  return found === null ? null : found[1];
}
export async function resolve(specifier, context, next) {
  if (specifier === 'esbuild') {
    const version = lockedVersion();
    if (version !== null) {
      const entry = MODULES + '/.pnpm/esbuild@' + version + '/node_modules/esbuild/lib/main.js';
      if (existsSync(entry)) return { url: pathToFileURL(entry).href, shortCircuit: true };
    }
    const versions = readdirSync(STORE).filter((d) => d.startsWith('esbuild@')).sort().reverse();
    for (const held of versions) {
      const entry = STORE + '/' + held + '/node_modules/esbuild/lib/main.js';
      if (existsSync(entry)) return { url: pathToFileURL(entry).href, shortCircuit: true };
    }
  }
  return next(specifier, context);
}
`;

function esbuildRegister() {
  const dir = targetDir();
  const file = join(dir, 'lvpa-esbuild-hook.mjs');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, ESBUILD_HOOK);
  return `data:text/javascript,import { register } from 'node:module'; register(${JSON.stringify(pathToFileURL(file).href)});`;
}

const HOISTED = ['--config.node-linker=hoisted', '--config.confirm-modules-purge=false'];

const HOST_LOCK = 'pnpm-lock.yaml';

function layHost(host, projects) {
  const first = projects[0];
  const stated = { packageManager: readJson(join(REPO_ROOT, TREE_PACKAGE_MANIFEST)).packageManager };
  const card = { ...JSON.parse(landingCard(first)), ...stated };
  writeCard(join(host, TREE_PACKAGE_MANIFEST), `${JSON.stringify(card, null, 2)}\n`);
  for (const project of projects) {
    layLaidCards(host, project);
  }
  hostWorkspace();
  alignHostWorkspace(host);
}

const HOST_WORKSPACE = join(REPO_ROOT, 'pnpm-workspace.yaml');

const SENTINEL_OPEN = /^# \[upstream-sync\] .*\(generated; do not edit by hand\)$/;
const SENTINEL_CLOSE = /^# \[upstream-sync\] .* end$/;

function hostWorkspace() {
  const lines = readFileSync(HOST_WORKSPACE, 'utf8').split(/\r?\n/);
  const members = [];
  let region = false;
  for (const line of lines) {
    if (/^packages:/.test(line)) {
      region = true;
      continue;
    }
    if (!region) continue;
    if (SENTINEL_OPEN.test(line)) continue;
    if (SENTINEL_CLOSE.test(line)) {
      region = false;
      continue;
    }
    const named = /^ {2}- "([^"]+)"$/.exec(line);
    if (named !== null) members.push(named[1]);
    else if (/^\S/.test(line) && line.trim() !== '') region = false;
  }
  return { members };
}

function landingCard(project) {
  const held = join(mirrorRoot(project), TREE_PACKAGE_MANIFEST);
  return cutCard(held, readFileSync(held, 'utf8'));
}

function benchOf(project) {
  return laidTree(project);
}

function preludes(artifact, built, environment) {
  for (const prelude of artifact.preludes ?? []) {
    const parted = prelude.indexOf(':');
    const where = parted === -1 ? prelude : prelude.slice(0, parted);
    const name = parted === -1 ? '' : prelude.slice(parted + 1);
    const surface = resolve(dirname(built), where);
    run(pnpmCommand(), ['-C', surface, 'run', name], environment);
  }
}

function pnpmCommand() {
  return process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
}

function executablePath(laid, environment) {
  const bins = laid.map((directory) => join(directory, '.bin')).filter((directory) => existsSync(directory));
  const path = [...bins, environment.PATH ?? environment.Path ?? '']
    .filter((part) => part !== '')
    .join(process.platform === 'win32' ? ';' : ':');
  return { ...environment, PATH: path, Path: path };
}

function moduleDirs(tree) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const nested = join(dir, entry.name);
      if (entry.name === 'node_modules') {
        found.push(nested.slice(tree.length + 1));
        continue;
      }
      walk(nested);
    }
  };
  if (existsSync(tree)) walk(tree);
  return found.map((name) => name.split(sep).join('/'));
}

function writeCard(at, text) {
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, text, 'utf8');
}

function writeLanded(project, bench) {
  for (const name of moduleDirs(bench)) {
    rmSync(join(bench, ...name.split('/')), { recursive: true, force: true });
  }
}

function settleConfigs(project) {
  const kept = [];
  for (const name of buildConfigFiles(project)) {
    const at = join(mirrorRoot(project), ...name.split('/'));
    kept.push([name, readFileSync(at, 'utf8')]);
  }
  return kept;
}

function alignWorkspaceLock(host, environment) {
  run(pnpmCommand(), [...HOISTED, '--lockfile-dir', REPO_ROOT, '-C', host, 'install', '--lockfile-only'], environment);
  rmSync(join(host, ...HOST_LOCK.split('/')), { force: true });
}

function alignHostWorkspace(host) {
  const card = join(host, TREE_MANIFEST);
  if (!existsSync(card)) return;
  const root = readFileSync(join(REPO_ROOT, TREE_MANIFEST), 'utf8');
  const held = readFileSync(card, 'utf8');
  const settled = mirrorRoot(absorbedProjects()[0]);
  const stated = new Map();
  for (const name of [join(settled, TREE_MANIFEST), join(REPO_ROOT, TREE_MANIFEST)].filter((at) => existsSync(at))) {
    for (const [key, line] of workspaceEntries(readFileSync(name, 'utf8'))) {
      stated.set(key, name === join(REPO_ROOT, TREE_MANIFEST) ? rerootedLine(line, card) : line);
    }
  }
  const lines = held.split('\n');
  const rewritten = [];
  let inside = false;
  let unclosed = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (unclosed > 0) {
      unclosed += (line.match(/[\[{]/g) ?? []).length - (line.match(/[\]}]/g) ?? []).length;
      continue;
    }
    if (trimmed.startsWith('[')) {
      inside = /^\[workspace\.dependencies\]$/.test(trimmed);
      rewritten.push(line);
      continue;
    }
    if (!inside) {
      rewritten.push(line);
      continue;
    }
    const key = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line)?.[1];
    const depth = (line.match(/[\[{]/g) ?? []).length - (line.match(/[\]}]/g) ?? []).length;
    if (key === undefined || !stated.has(key)) {
      rewritten.push(line);
      unclosed = depth;
      continue;
    }
    rewritten.push(stated.get(key));
    unclosed = depth;
  }
  const open = rewritten.findIndex((line) => line.trim() === '[workspace.dependencies]');
  const added = [];
  if (open !== -1) {
    const standing = new Set();
    let insideDependencies = false;
    for (const line of rewritten) {
      const trimmed = line.trim();
      if (trimmed.startsWith('[')) {
        insideDependencies = trimmed === '[workspace.dependencies]';
        continue;
      }
      if (!insideDependencies) continue;
      const key = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line)?.[1];
      if (key !== undefined) standing.add(key);
    }
    for (const [key, line] of stated) {
      if (standing.has(key)) continue;
      added.push(line);
    }
  }
  const text = added.length === 0
    ? rewritten.join('\n')
    : [...rewritten.slice(0, open + 1), ...added, ...rewritten.slice(open + 1)].join('\n');
  if (text !== held) writeCard(card, text);
  rerootHostPatches(host, absorbedProjects()[0]);
}

function rerootHostPatches(host, project) {
  const card = join(host, TREE_MANIFEST);
  if (!existsSync(card)) return;
  const settled = mirrorRoot(project);
  const from = `${settled.split(sep).join('/')}/`;
  const held = readFileSync(card, 'utf8');
  let inside = false;
  const kept = held.split('\n').map((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      inside = /^\[patch\./.test(trimmed);
      return line;
    }
    if (!inside) return line;
    const stated = /^\s*[A-Za-z0-9_-]+\s*=\s*\{[^}]*\bpath\s*=\s*"[^"]*"/.exec(line);
    if (stated === null) return line;
    let rewritten = line;
    for (const target of stated[0].match(/\bpath\s*=\s*"([^"]*)"/g) ?? []) {
      const value = /"([^"]*)"/.exec(target)[1];
      if (!value.startsWith(from)) continue;
      const path = value.slice(from.length);
      rewritten = rewritten.replace(`path = "${value}"`, `path = "${path}"`);
    }
    return rewritten;
  }).join('\n');
  if (kept !== held) writeCard(card, kept);
}

function rerootedLine(line, card) {
  const stated = /\bpath\s*=\s*"([^"]*)"/.exec(line);
  if (stated === null) return line;
  const value = stated[1];
  if (isAbsolute(value)) return line;
  const held = resolve(REPO_ROOT, value);
  const here = relative(dirname(card), held).split(sep).join('/');
  return line.replace(`path = "${value}"`, `path = "${here}"`);
}

function workspaceEntries(text) {
  const entries = new Map();
  const lines = text.split('\n');
  const open = lines.findIndex((line) => line.trim() === '[workspace.dependencies]');
  if (open === -1) return entries;
  for (let at = open + 1; at < lines.length; at += 1) {
    const trimmed = lines[at].trim();
    if (trimmed.startsWith('[')) break;
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const key = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(lines[at])?.[1];
    if (key !== undefined) entries.set(key, lines[at]);
  }
  return entries;
}

function install() {
  const projects = absorbedProjects();
  process.stdout.write('[run-chain] install: the mirror carries the cards its trees state, and the host is laid from it\n');
  const shellBench = webUiBench();
  const benches = new Map(projects.map((project) => [project.id, benchOf(project)]));
  const environment = resolutionEnvironment();
  const inputs = new Map();
  for (const project of projects) {
    for (const name of buildConfigFiles(project)) {
      inputs.set(`${project.id}:${name}`, {
        name,
        from: join(mirrorRoot(project), ...name.split('/')),
        bench: benches.get(project.id),
      });
    }
  }
  const configs = new Map(
    projects.flatMap((project) => settleConfigs(project).map(([name, text]) => [`${project.id}:${name}`, text])),
  );
  mkdirSync(join(targetDir(), PNPM_STORE_DIR), { recursive: true });
  mkdirSync(join(targetDir(), MODULES_DIR), { recursive: true });
  mkdirSync(join(targetDir(), PNPM_HOME_DIR), { recursive: true });
  process.stdout.write(`[run-chain] install: host laid at ${shellBench.host} from ${shellBench.tree}\n`);
  for (const name of ['Cargo.lock', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']) {
    if (existsSync(join(shellBench.tree, name))) continue;
    rmSync(join(shellBench.host, name), { force: true });
  }
  alignHostWorkspace(shellBench.host);
  const stated = { packageManager: readJson(join(REPO_ROOT, TREE_PACKAGE_MANIFEST)).packageManager };
  for (const project of projects) {
    const bench = benches.get(project.id);
    writeLanded(project, bench);
    writeCard(
      join(bench, TREE_PACKAGE_MANIFEST),
      `${JSON.stringify({ ...JSON.parse(landingCard(project)), ...stated }, null, 2)}\n`,
    );
  }
  for (const [name, text] of configs) {
    const [id, ...rest] = name.split(':');
    const project = projects.find((entry) => entry.id === id);
    writeCard(join(benches.get(project.id), ...rest.join(':').split('/')), text);
  }
  for (const { name, from, bench } of inputs.values()) {
    writeCard(join(bench, ...name.split('/')), readFileSync(from, 'utf8'));
  }
  writeCard(join(shellBench.host, '.npmrc'), readFileSync(join(REPO_ROOT, '.npmrc'), 'utf8'));
  layHost(shellBench.host, projects);
  alignWorkspaceLock(shellBench.host, environment);
  run(pnpmCommand(), [...HOISTED, '-C', shellBench.host, 'install', '--frozen-lockfile'], environment);
}

const LOCK_NAMES = new Set(['Cargo.lock', 'pnpm-lock.yaml', 'pnpm-lock.yml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb', 'npm-shrinkwrap.json']);

function locksUnder(root) {
  const found = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const nested = `${where}${entry.name}`;
      if (entry.isDirectory()) walk(join(dir, entry.name), `${nested}/`);
      else if (LOCK_NAMES.has(entry.name)) found.push(nested);
    }
  };
  walk(root, '');
  return found;
}

function takeLocks(project) {
  const root = mirrorRoot(project);
  if (!existsSync(root)) return;
  const locks = locksUnder(root);
  for (const where of locks) rmSync(join(root, ...where.split('/')), { force: true });
  if (locks.length > 0) {
    process.stdout.write(
      `[run-chain] lock: ${locks.length} lock(s) stand out of the mirror ${project.id} is laid at, and the root resolves the one lock: ${locks.join(', ')}\n`,
    );
  }
}

/// A frontend the chain builds beside the shell is read off the shell's own dist, and a dev launch reads no dist at all.
function frontendProducts() {
  const shellBench = webUiBench();
  const commands = executablePath([shellBench.host], resolutionEnvironment());
  for (const artifact of FRONTEND_PRODUCTS) {
    const built = join(shellBench.host, ...artifact.directory.split('/'));
    if (!existsSync(built)) continue;
    const project = carrierOf(artifact, shellBench);
    if (project === undefined) continue;
    layLaidCards(shellBench.host, project);
    if (!existsSync(join(built, ...artifact.produces.split('/')))) {
      buildArtifact(artifact, built, commands);
    }
  }
  buildShell(shellBench, commands);
}

/// The lock the host resolves is written after every card the host reads stands: the entry points the closure resolves and
/// the cards of the frontend roots the host carries are laid before the lock is taken, so the lock is resolved over them and
/// not over the places an earlier take left.
function lock() {
  const projects = absorbedProjects();
  for (const project of projects) takeLocks(project);
  const shellBench = webUiBench();
  for (const project of projects) layLaidCards(shellBench.host, project);
  settleEdges(wrapperBinary());
  settleRootLock(shellBench.host);
  alignWorkspaceLock(shellBench.host, resolutionEnvironment());
}

/// A product the frontend step builds is read off the tree that carries it, and the bench the shell face names stands on one
/// of those trees: a directory the bench carries is a member of the tree the bench is laid from, and no other tree's card
/// states it.
function carrierOf(artifact, shellBench) {
  const held = absorbedProjects();
  const onBench = held.find((entry) => laidTree(entry) === shellBench.host);
  const carries = (entry) => existsSync(join(mirrorRoot(entry), ...artifact.directory.split('/')));
  if (onBench !== undefined && carries(onBench)) return onBench;
  return held.find(carries);
}

/// The cargo tauri starts is started at the crate it builds, and that crate stands inside the shell tree: cargo walks up
/// to the tree's own card and resolves that tree's lock, so the tree's lock is written where that card stands and the root
/// states none over it. The lock is settled after the dependencies and the frontend stand and before any compile opens.
function settleRootLock(host) {
  const at = join(host, TREE_MANIFEST);
  if (!existsSync(at)) return;
  const settled = spawnSync(cargoCommand(), ['generate-lockfile'], {
    cwd: host,
    stdio: 'inherit',
    shell: cargoCommand().endsWith('.cmd'),
  });
  if (settled.error !== undefined) {
    throw new Error(`[run-chain] ${cargoCommand()} does not come up (${settled.error.message})`);
  }
  process.stdout.write(`[run-chain] lock: ${lockPath(host)} is the one lock the card at ${at} resolves\n`);
}

function cargoCommand() {
  return process.platform === 'win32' ? 'cargo.exe' : 'cargo';
}

/// The frontend the chain builds is read off the bench, and the bench is read against the locked closure: a directory the
/// closure lists carries the card the closure resolves it by, and no second card of it is laid here. A command a card of the
/// bench runs reads the directory that card stands in as a workspace of its own, so a directory above a root that the closure
/// does not list needs a card of its own, and that card is the one the mirror carries at that place: a directory the mirror
/// states no card for is a command the closure resolves nothing for. A place only the parts of a root above it reach is no
/// root: `src` is a step of `src/web-ui` and nothing reads it as a workspace of its own, so a card of its own is no card the
/// mirror states there.
function layLaidCards(host, project) {
  const laid = mirrorRoot(project);
  if (host !== laid) return;
  lockedFrontendMembers();
}

function lockedFrontendMembers() {
  const held = new Set();
  for (const line of readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8').split(/\r?\n/)) {
    const named = /^\s*-\s*"([^"]+)"\s*$/u.exec(line)?.[1];
    if (named !== undefined) held.add(named);
  }
  return held;
}

function buildArtifact(artifact, built, commands) {
  rmSync(join(built, ...artifact.produces.split('/')), { recursive: true, force: true });
  preludes(artifact, built, commands);
  if (artifact.producer.startsWith('node:')) {
    const settled = spawnSync(process.execPath, ['--import', esbuildRegister(), join(built, ...artifact.producer.slice('node:'.length).split('/'))], {
      cwd: built,
      stdio: 'inherit',
      env: commands,
    });
    if (settled.error !== undefined) {
      throw new Error(`[run-chain] ${process.execPath} does not come up (${settled.error.message})`);
    }
    return;
  }
  const settled = spawnSync(pnpmCommand(), ['-C', built, 'run', artifact.producer], {
    cwd: built,
    stdio: 'inherit',
    shell: pnpmCommand().endsWith('.cmd'),
    env: commands,
  });
  if (settled.error !== undefined) {
    throw new Error(`[run-chain] ${pnpmCommand()} does not come up (${settled.error.message})`);
  }
}

function buildShell(shellBench, commands) {
  const { dist } = shellConfig('build');
  const settled = spawnSync(shellBuildCommand(), {
    cwd: REPO_ROOT,
    env: commands,
    stdio: 'inherit',
    shell: true,
  });
  if (settled.error !== undefined) {
    throw new Error(`[run-chain] ${shellBuildCommand()} does not come up (${settled.error.message})`);
  }
  process.stdout.write(`[run-chain] lock: the frontend stands at ${dist}, the dir the card this chain states reads\n`);
  stageDesktopSource(shellBench);
}

function stageDesktopSource(shellBench) {
  const crate = relative(shellBench.host, shellCrateDirectory());
  const source = join(shellBench.tree, ...crate.split(/[\\/]/));
  const landed = join(shellBench.host, ...crate.split(/[\\/]/));
  if (crate === '' || !existsSync(source) || source !== landed) return;
  process.stdout.write(`[run-chain] lock: the crate at ${landed} stands where the wrapper rewrites it\n`);
}

const BUILD_STAMP = 'release';

const SHELL_CRATE = shellCrateRoot(absorbedProjects()[0]);

/// An icon the bundle packs is content of the root a launch lays again, and the cargo a launch starts takes a build script for
/// finished work on the strength of a clock: the stamp of the root a previous launch laid outlives that root, so the script
/// packs the icon of a dir that stands there no more and the bundler finds none. The stamp is taken off before a launch opens,
/// so the build that packs the icon is the one this launch starts.
function settleBuildStamp() {
  const rooted = join(targetDir(), BUILD_STAMP, ...SHELL_CRATE.split('/'));
  rmSync(join(rooted, 'build-script-build-script-build.json'), { force: true });
  rmSync(join(rooted, 'build-script-build-script-build'), { recursive: true, force: true });
}

/// The root a launch is handed is laid once per launch, and the card standing in it names icons standing beside it. A root
/// without the card at the place tauri is told the card stands reports a trailing comment carrying what it copied in place
/// of the card's reason, so a launch starts only off the bytes this chain wrote: every name a tauri of any form writes a card
/// under leaves the root first, and the card this chain states is the one file of that name left standing. The package stands
/// in the one dir the bundle is started in, so a build that ends hands over the package it wrote. A dev launch reads the
/// frontend off the dev server and a build reads it off the dir it was built in, so each launch lays the card it reads and
/// the stamp a build packs its icon with is settled on the build alone.
async function launch(command) {
  rmSync(bundleDir(), { recursive: true, force: true });
  for (const name of ROOT_CONFIG_NAMES) rmSync(join(APP_ROOT, name), { force: true });
  const { path, dist } = shellConfig(command);
  if (command !== 'dev') {
    process.stdout.write(`[run-chain] build: the frontend stands at ${dist}, the dir the card this launch states reads\n`);
    settleBuildStamp();
  }
  await runTauriToExit(command, path, wrapperArguments());
  if (command === 'dev') {
    removeRootConfig();
    return;
  }
  const bundle = carryBundle();
  removeRootConfig();
  process.stdout.write(`[run-chain] build: the package stands at ${bundle}\n`);
}

const RECIPES = new Map();

const ENTRANCES = new Map([
  ['dev', [...CHAIN, 'dev']],
  ['build', [...CHAIN, 'frontend', 'build']],
]);

RECIPES.set('wrapper', wrapper);
RECIPES.set('take', () => runStep('take'));
RECIPES.set('absorb', () => runStep('absorb'));
RECIPES.set('merge', () => runStep('merge'));
RECIPES.set('patches', () => runStep('patches'));
RECIPES.set('install', install);
RECIPES.set('lock', lock);
RECIPES.set('frontend', frontendProducts);
RECIPES.set('dev', () => launch('dev'));
RECIPES.set('build', () => launch('build'));

export async function runChain(entranceName) {
  for (const name of ENTRANCES.get(entranceName) ?? [entranceName]) {
    await RECIPES.get(name)();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const requested = process.argv.slice(2);
  if (requested[0] === 'order') {
    process.stdout.write(`${(ENTRANCES.get(requested[1] ?? 'dev') ?? []).join('\n')}\n`);
  } else {
    await runChain(requested[requested[0] === 'step' ? 1 : 0]);
  }
}

