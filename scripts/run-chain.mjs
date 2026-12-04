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
  carryDist,
  laidTree,
  layWebUiBench,
  shellBuildCommand,
  shellConfig,
  shellCrateDirectory,
  shellCrateRoot,
  tauriCli,
} from './desktop-config.mjs';
import {
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  absorbedProjects,
  buildConfigFiles,
  cutCard,
  frontendRoots,
  lockPath,
  mirrorRoot,
} from './absorbed-sources.mjs';
import { chainOrder, shapeSteps } from './chain-order.mjs';
import { buildWrapper, compilerEnvironment, wrapperArguments, wrapperBinary, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { removeRootConfig, runTauriToExit } from './tauri-run.mjs';
import { MODULES_DIR, PNPM_HOME_DIR, PNPM_STORE_DIR, STORE_VIRTUAL_DIR, targetDir } from './target-dir.mjs';
import { resolutionEnvironment } from './miniapp-entry.mjs';

const REPOSITORY_ENV = 'LVPA_REPO_ROOT';

const here = dirname(fileURLToPath(import.meta.url));

function fail(step, message) {
  process.stderr.write(`[run-chain] FATAL at step ${step}: ${message}\n`);
  process.exit(1);
}
function run(command, args, step, environment = process.env) {
  const result = spawnSync(command, args, {
    cwd: REPO_ROOT,
    env: environment,
    stdio: 'inherit',
    shell: command.endsWith('.cmd'),
  });
  if (result.error) {
    fail(step, `${command} could not start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    fail(step, `${command} ${args.join(' ')} exited ${result.status}`);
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
  if (landed.status !== 0) {
    fail('wrapper', `${binary} --settle-member-edges exited ${landed.status}`);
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

function step(names, name) {
  run(process.execPath, [join(here, 'sync-upstream.mjs'), ...names], name, stepEnvironment());
}

function takeStep() {
  step(['take'], 'take');
}

function absorb() {
  step(['absorb'], 'absorb');
}

function merge() {
  step(['merge'], 'merge');
}

function patches() {
  step(['patches'], 'patches');
}

const RELEASE_ARTIFACTS = [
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
  if (!existsSync(LOCKS)) return null;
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
    let versions = [];
    try { versions = readdirSync(STORE).filter((d) => d.startsWith('esbuild@')).sort().reverse(); } catch { versions = []; }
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
  const stated = { packageManager: JSON.parse(readFileSync(join(REPO_ROOT, TREE_PACKAGE_MANIFEST), 'utf8')).packageManager };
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

function treeCommand(card, name) {
  const stated = card.scripts?.[name];
  return typeof stated === 'string' ? stated : name;
}

function preludes(artifact, built, environment) {
  for (const prelude of artifact.preludes ?? []) {
    const parted = prelude.indexOf(':');
    const where = parted === -1 ? prelude : prelude.slice(0, parted);
    const name = parted === -1 ? '' : prelude.slice(parted + 1);
    const surface = resolve(dirname(built), where);
    run(pnpmCommand(), ['-C', surface, 'run', name], 'lock', environment);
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

/// A directory a tree reads as a workspace of its own stands on a card of its own at the place the tree states it, and no
/// card of that tree is written here: the mirror carries every one of them, so a directory the workspace card lists and the
/// mirror carries no card for is a member read at no card.
function assertWorkspaceCards() {
  const missing = [];
  for (const where of lockedFrontendMembers()) {
    if (existsSync(join(REPO_ROOT, ...where.split('/'), TREE_PACKAGE_MANIFEST))) continue;
    missing.push(where);
  }
  if (missing.length === 0) return;
  fail(
    'install',
    `the workspace card lists ${missing.length} member(s) the mirror carries no card for (${missing.join(', ')}); ` +
      'each one is a card of that tree, and a member read at no card stands at no package',
  );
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
  run(pnpmCommand(), [...HOISTED, '--lockfile-dir', REPO_ROOT, '-C', host, 'install', '--lockfile-only'], 'lock', environment);
  rmSync(join(host, ...HOST_LOCK.split('/')), { force: true });
}

function alignHostWorkspace(host) {
  const card = join(host, TREE_MANIFEST);
  if (!existsSync(card)) return;
  const root = readFileSync(join(REPO_ROOT, TREE_MANIFEST), 'utf8');
  const held = readFileSync(card, 'utf8');
  const settled = mirrorRoot(absorbedProjects()[0]);
  const stated = new Map();
  for (const name of [join(settled, TREE_MANIFEST), join(REPO_ROOT, TREE_MANIFEST)]) {
    if (!existsSync(name)) continue;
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
  assertWorkspaceCards();
  const shellBench = layWebUiBench();
  const benches = new Map(projects.map((project) => [project.id, benchOf(project)]));
  const environment = resolutionEnvironment();
  const inputs = new Map();
  for (const project of projects) {
    for (const name of buildConfigFiles(project)) {
      inputs.set(name, { from: join(mirrorRoot(project), ...name.split('/')), bench: benches.get(project.id) });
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
  const stated = { packageManager: JSON.parse(readFileSync(join(REPO_ROOT, TREE_PACKAGE_MANIFEST), 'utf8')).packageManager };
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
  for (const [name, { from, bench }] of inputs) {
    writeCard(join(bench, ...name.split('/')), readFileSync(from, 'utf8'));
  }
  writeCard(join(shellBench.host, '.npmrc'), readFileSync(join(REPO_ROOT, '.npmrc'), 'utf8'));
  for (const at of [shellBench.host, ...projects.slice(1).map((project) => benches.get(project.id))]) {
    const card = join(at, TREE_PACKAGE_MANIFEST);
    if (!existsSync(card)) continue;
    writeCard(card, `${JSON.stringify({ ...JSON.parse(readFileSync(card, 'utf8')), ...stated }, null, 2)}\n`);
  }
  layHost(shellBench.host, projects);
  alignWorkspaceLock(shellBench.host, environment);
  run(pnpmCommand(), [...HOISTED, '-C', shellBench.host, 'install', '--frozen-lockfile'], 'install', environment);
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

/// The lock the host resolves is written after every card the host reads stands: the entry points the closure resolves and
/// the cards of the frontend roots the host carries are laid before the lock is taken, so the lock is resolved over them and
/// not over the places an earlier take left.
function lock() {
  const projects = absorbedProjects();
  for (const project of projects) takeLocks(project);
  const shellBench = layWebUiBench();
  for (const project of projects) layLaidCards(shellBench.host, project);
  settleEdges(wrapperBinary());
  settleRootLock(shellBench.host);
  alignWorkspaceLock(shellBench.host, resolutionEnvironment());
  const commands = executablePath([shellBench.host], resolutionEnvironment());
  for (const artifact of RELEASE_ARTIFACTS) {
    const built = join(shellBench.host, ...artifact.directory.split('/'));
    if (!existsSync(built)) continue;
    const project = carrierOf(artifact, shellBench);
    if (project === undefined) continue;
    const card = JSON.parse(landingCard(project));
    layLaidCards(shellBench.host, project);
    if (!existsSync(join(built, ...artifact.produces.split('/')))) {
      buildArtifact(artifact, built, card, commands);
    }
  }
  buildShell(shellBench, commands);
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
  const ran = spawnSync(cargoCommand(), ['generate-lockfile'], {
    cwd: host,
    stdio: 'inherit',
    shell: cargoCommand().endsWith('.cmd'),
  });
  if (ran.error) {
    fail('lock', `cargo could not start at ${host}: ${ran.error.message}`);
  }
  if (ran.status !== 0) {
    fail('lock', `cargo generate-lockfile exited ${ran.status} over the card at ${at}, and no compile opens on a graph no lock stands over`);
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
  const listed = lockedFrontendMembers();
  const roots = frontendRoots(project).filter((root) => existsSync(join(laid, ...root.split('/'))));
  for (const root of roots) {
    const where = root.split('/').filter((part) => part !== '' && part !== '.').join('/');
    if (listed.has(`${laid.split('\\').join('/')}/${where}`)) continue;
    const card = join(laid, ...where.split('/'), TREE_PACKAGE_MANIFEST);
    if (!existsSync(card)) {
      throw new Error(
        `[run-chain] ${card} stands nowhere, and a command a card of ${project.id} runs reads ${where} as a workspace of its ` +
          'own: the card that directory is read against is the one the mirror carries there',
      );
    }
  }
}

function lockedFrontendMembers() {
  const held = new Set();
  for (const line of readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8').split(/\r?\n/)) {
    const named = /^\s*-\s*"([^"]+)"\s*$/u.exec(line)?.[1];
    if (named !== undefined) held.add(named);
  }
  return held;
}

function buildArtifact(artifact, built, card, commands) {
  rmSync(join(built, ...artifact.produces.split('/')), { recursive: true, force: true });
  preludes(artifact, built, commands);
  const ran = artifact.producer.startsWith('node:')
    ? spawnSync(process.execPath, ['--import', esbuildRegister(), join(built, ...artifact.producer.slice('node:'.length).split('/'))], {
      cwd: built,
      stdio: 'inherit',
      env: commands,
    })
    : spawnSync(pnpmCommand(), ['-C', built, 'run', artifact.producer], {
      cwd: built,
      stdio: 'inherit',
      shell: pnpmCommand().endsWith('.cmd'),
      env: commands,
    });
  if (ran.status !== 0) {
    const started = artifact.producer.startsWith('node:')
      ? artifact.producer
      : `\`${treeCommand(card, artifact.producer)}\``;
    fail(
      'lock',
      `${artifact.name} produced no ${artifact.produces}, and ${started} exited ${ran.status} over ${built}; nothing is built inside an ` +
        'absorbed tree, so this step reads only the bench',
    );
  }
}

function buildShell(shellBench, commands) {
  const { dist, written } = shellConfig();
  const command = shellBuildCommand();
  const ran = spawnSync(command, {
    cwd: REPO_ROOT,
    env: commands,
    stdio: 'inherit',
    shell: true,
  });
  if (ran.error) {
    fail('lock', `${command} could not start: ${ran.error.message}`);
  }
  if (ran.status !== 0) {
    fail('lock', `${command} exited ${ran.status}, and the frontend it builds stands at ${dist}; no compile opens on a frontend that stands nowhere`);
  }
  const landed = carryDist(written);
  process.stdout.write(`[run-chain] lock: the frontend built at ${dist} is carried to ${landed}, the dir the card this chain states reads\n`);
  stageDesktopSource(shellBench);
}


function stageDesktopSource(shellBench) {
  const crate = relative(shellBench.host, shellCrateDirectory());
  if (crate === '') {
    fail(
      'lock',
      `the compiled crate stands at ${shellCrateDirectory()} and the host whose card points there is ${shellBench.host}, so the source that crate is made of is not the one the wrapper rewrites`,
    );
  }
  const source = join(shellBench.tree, ...crate.split(/[\\/]/));
  const landed = join(shellBench.host, ...crate.split(/[\\/]/));
  if (!existsSync(source)) return;
  if (source !== landed) {
    fail('lock', `the shell bench ${shellBench.host} carries the compiled crate apart from ${source}, the one tree the wrapper rewrites`);
  }
  process.stdout.write(`[run-chain] lock: the crate at ${landed} stands where the wrapper rewrites it\n`);
}

function frontend() {
  run(process.execPath, [join(here, 'sync-openalgo-frontend.mjs')], 'frontend');
}

function shell() {
  return tauriCli();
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
/// in the one dir the bundle is started in, so a build that ends hands over the package it wrote.
async function launch(command) {
  rmSync(bundleDir(), { recursive: true, force: true });
  for (const name of ROOT_CONFIG_NAMES) rmSync(join(APP_ROOT, name), { force: true });
  const { path, written } = shellConfig();
  const carrier = wrapperArguments();
  if (command !== 'dev') {
    carryDist(written);
    process.stdout.write(`[run-chain] build: the frontend stands at ${written}, the dir the card this launch states reads\n`);
    settleBuildStamp();
  }
  const { code } = await LAUNCHERS[command](path, carrier);
  if (code !== 0) {
    removeRootConfig();
    fail(command, `tauri ${command} exited ${code} over ${path}`);
  }
  if (command === 'dev') {
    removeRootConfig();
    return;
  }
  const bundle = carryBundle();
  removeRootConfig();
  if (!existsSync(bundle)) {
    fail('build', `tauri build exited 0 over ${path} and ${bundle} stands nowhere, so the one working root holds no package to install`);
  }
  process.stdout.write(`[run-chain] build: the package stands at ${bundle}\n`);
}

function dev() {
  return launch('dev');
}

function build() {
  return launch('build');
}

const LAUNCHERS = {
  dev: (path, carrier) => runTauriToExit('dev', path, carrier),
  build: (path, carrier) => runTauriToExit('build', path, carrier),
};

/// A package this chain hands over is a copy of the product the build wrote, installed at one place under the working root
/// and started from there: the exe the package holds stands in it, the card this chain states for that exe stands beside it
/// with every icon the card names, and the dir the product writes through stands inside it, so the run this step reads back
/// is the run of the copy it installed.
const PACKAGED_BUNDLE = 'packaged';

const INSTALLED_ROOT = 'product';

const PROFILE_DIR = 'profile';

const LOG_DIR = 'logs';

const START_TIMEOUT_MS = 300_000;

const START_POLL_MS = 500;

const EXIT_TIMEOUT_MS = 120_000;

/// The product opens a run dir under the log root it is handed and one line of that log states the start its setup reached.
/// The frontend the window shows states its own readiness in the user root once the page it serves has run, and only a live
/// window writes it: the two files, not the fact that a process started, are what this step reads.
const STARTED = 'OpenBitFun Desktop started successfully';

const READY = 'lvpa.ready';

function packagedExe(name) {
  return process.platform === 'win32' ? `${name}.exe` : name;
}

function bundleProduct(bundle) {
  const exe = packagedExe(shellCrate());
  const places = existsSync(join(bundle, exe))
    ? [exe]
    : readdirSync(bundle, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `${entry.name}/${exe}`)
      .filter((where) => existsSync(join(bundle, ...where.split('/'))));
  if (places.length !== 1) {
    fail(
      'start',
      `${bundle} carries ${exe} in ${places.length === 0 ? 'no dir' : places.join(' and ')}, so the package this chain built ` +
        'holds no one file that starts it',
    );
  }
  return join(bundle, ...places[0].split('/'));
}

/// A package the chain built is installed as the product it hands over: the exe the package holds stands at the root of the
/// copy, the card the chain states stands beside it with every icon that card names, and the copy is byte for byte the one
/// the build wrote.
function installedProduct(bundle) {
  const product = bundleProduct(bundle);
  const { path, config } = shellConfig();
  const root = targetPath(PACKAGED_BUNDLE, INSTALLED_ROOT);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, ROOT_CONFIG_NAME), readFileSync(path));
  for (const icon of config.bundle?.icon ?? []) {
    const carried = join(root, ...icon.split('/'));
    mkdirSync(dirname(carried), { recursive: true });
    writeFileSync(carried, readFileSync(join(dirname(path), ...icon.split('/'))));
  }
  const installed = join(root, ...product.split(/[\\/]/).slice(-1));
  cpSync(product, installed);
  if (readFileSync(installed).compare(readFileSync(product)) !== 0) {
    fail('start', `${installed} and ${product} stand apart, so the copy this step starts is no copy of the package`);
  }
  return { root, installed };
}

function readBack(at) {
  if (!existsSync(at)) {
    fail('start', `${at} stands nowhere, so the product stated no run under the root this step gave it`);
  }
  return readFileSync(at, 'utf8');
}

const WAIT = (ms) => new Promise((settle) => setTimeout(settle, ms));

function logRoot(root) {
  return join(root, LOG_DIR);
}

/// A process handed every file of the package and standing on a log carrying no such line has opened no window, and a run
/// whose frontend stated no readiness shows no page.
function stated(logs) {
  if (!existsSync(logs)) return false;
  const runs = readdirSync(logs, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  return runs.some((run) =>
    readdirSync(join(logs, run.name), { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.log'))
      .some((entry) => readBack(join(logs, run.name, entry.name)).includes(STARTED)),
  );
}

function started(root) {
  return stated(logRoot(root)) && existsSync(join(root, PROFILE_DIR, READY));
}

async function awaitStartup(child, root, product) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      fail('start', `${product} ended on ${child.exitCode} before it started, and the run it left is ${logRoot(root)}`);
    }
    if (started(root)) return;
    await WAIT(START_POLL_MS);
  }
  fail('start', `${product} was given ${START_TIMEOUT_MS} ms to open its window and wrote no start under ${root}`);
}

async function spawned(product, environment) {
  const child = spawn(product, [], { cwd: dirname(product), env: environment, stdio: ['pipe', 'inherit', 'inherit'] });
  const fault = await new Promise((settle) => {
    child.on('error', settle);
    child.on('spawn', () => settle(null));
  });
  if (fault !== null) {
    fail('start', `${product} could not start: ${fault.message}`);
  }
  return child;
}

/// A product is ended by its user closing what it shows, and it ends on the code its own close handling states. The close
/// is the console event a window's own close raises on the console it was started from, sent once the window it shows has
/// stated its start, and a run that takes none hands back no code.
async function ended(child) {
  const endedAt = new Promise((settle) => child.on('exit', (code) => settle(code)));
  const early = await Promise.race([endedAt, WAIT(START_POLL_MS).then(() => undefined)]);
  if (early !== undefined) {
    fail('start', `the product at ${child.pid} ended on ${early} the moment it started, so the window it showed stated no run`);
  }
  child.stdin.write(String.fromCharCode(3));
  const code = await Promise.race([endedAt, WAIT(EXIT_TIMEOUT_MS).then(() => undefined)]);
  if (code === undefined) {
    child.stdin.write(String.fromCharCode(26));
    const forced = await Promise.race([endedAt, WAIT(EXIT_TIMEOUT_MS).then(() => undefined)]);
    if (forced === undefined) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T']);
      const killed = await endedAt;
      fail('start', `the product at ${child.pid} took no close and was ended by this step, which read back ${killed}`);
    }
    fail('start', `the product at ${child.pid} took the break of its close and ended on ${forced}`);
  }
  return code;
}

/// A run ends when its process does, and a child the step still holds after its end stands open: this waits on the close
/// of the process itself instead of taking an event of its own for the end.
function awaited(child) {
  return new Promise((settle) => child.on('close', (code) => settle(code)));
}

/// The product writes its runs, its logs and the user data it would otherwise write beside the user's own under the two dirs
/// it is handed, and both stand inside the installed copy this step made.
function launched(root) {
  const profile = join(root, PROFILE_DIR);
  mkdirSync(profile, { recursive: true });
  return {
    ...process.env,
    OPENBITFUN_LOG_DIR: logRoot(root),
    OPENBITFUN_USER_ROOT: profile,
    OPENBITFUN_HOME: profile,
  };
}

/// A package this chain built is installed and started once the chain has it: the copy the package holds stands as the
/// product, the product states its start in the run it opens, and the code it closes on is the code this step hands the
/// chain. A run that opens no window, or closes on a code of its own, is no product this chain hands over.
async function start() {
  const { root, installed } = installedProduct(carryBundle());
  const child = await spawned(installed, launched(root));
  await awaitStartup(child, root, installed);
  const code = await ended(child);
  await awaited(child);
  if (code !== 0) {
    fail('start', `${installed} closed its window on ${code}, so the package this chain built starts on no run it states`);
  }
  process.stdout.write(`[run-chain] start: ${installed} opened its window under ${root} and closed on ${code}\n`);
}

const RECIPES = new Map([
  ['wrapper', wrapper],
  ['take', takeStep],
  ['absorb', absorb],
  ['merge', merge],
  ['patches', patches],
  ['install', install],
  ['lock', lock],
  ['frontend', frontend],
  ['dev', dev],
  ['build', build],
  ['start', start],
]);

function recipe(step) {
  return RECIPES.get(step);
}

async function runStep(name) {
  await recipe(name)();
}

export async function runChain(entranceName) {
  const ordered = chainOrder(entranceName);
  for (const name of ordered) {
    await runStep(name);
  }
  return ordered;
}

const STEPS = shapeSteps();

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const requested = process.argv.slice(2);
  if (requested.length === 1 && requested[0] === 'order') {
    process.stdout.write(`${chainOrder('dev').join('\n')}\n`);
  } else if (requested.length === 2 && requested[0] === 'order') {
    process.stdout.write(`${chainOrder(requested[1]).join('\n')}\n`);
  } else if (requested.length === 1) {
    if (!recipe(requested[0])) {
      process.stderr.write(
        `[run-chain] ${requested[0]} is not a step in the chain (${STEPS.join(', ')}); name one, or name order with an entrance\n`,
      );
      process.exit(2);
    }
    await runStep(requested[0]);
  } else if (requested.length === 2 && requested[0] === 'step') {
    if (!recipe(requested[1])) {
      process.stderr.write(
        `[run-chain] ${requested[1]} is not a step in the chain (${STEPS.join(', ')})\n`,
      );
      process.exit(2);
    }
    await runStep(requested[1]);
  } else {
    process.stderr.write('[run-chain] name one step, or `order dev` / `order build` to list one entrance\n');
    process.exit(2);
  }
}
