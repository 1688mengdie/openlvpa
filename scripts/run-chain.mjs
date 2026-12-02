#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  REPO_ROOT,
  carriedBundle,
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
  mirrorRoot,
  shellFace,
  shellFrame,
  snapshotSections,
} from './absorbed-sources.mjs';
import { chainOrder, shapeSteps } from './chain-order.mjs';
import { buildWrapper, compilerEnvironment, wrapperArguments, wrapperBinary, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { removeRootConfig, runTauriToExit } from './tauri-run.mjs';
import { MODULES_DIR, PNPM_HOME_DIR, PNPM_STORE_DIR, STORE_VIRTUAL_DIR, targetDir } from './target-dir.mjs';
import { resolutionEnvironment } from './miniapp-entry.mjs';
import { restoreTreeCards } from './sync-absorbed-frontend.mjs';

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

function stripStep() {
  step(['strip'], 'strip');
}

function deshellStep() {
  step(['deshell'], 'deshell');
}

function mirrorRoots(projects) {
  return new Map(projects.map((project) => [project.id, mirrorRoot(project)]));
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
  dropForeignShell(host, projects);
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
  for (const name of [...moduleDirs(bench), ...workspaceFiles(bench)]) {
    rmSync(join(bench, ...name.split('/')), { recursive: true, force: true });
  }
}

function workspaceFiles(bench) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const nested = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(nested);
        continue;
      }
      if (entry.name === 'pnpm-workspace.yaml' || entry.name === 'pnpm-workspace.yml') {
        found.push(nested.slice(bench.length + 1).split(sep).join('/'));
      }
    }
  };
  if (existsSync(bench)) walk(bench);
  return found;
}

function settleConfigs(project) {
  const kept = [];
  for (const name of buildConfigFiles(project)) {
    const at = join(mirrorRoot(project), ...name.split('/'));
    kept.push([name, readFileSync(at, 'utf8')]);
  }
  return kept;
}

function alignSettledInputs(projects) {
  for (const project of projects) {
    const sections = snapshotSections(project);
    for (const name of buildConfigFiles(project)) {
      const settled = join(mirrorRoot(project), ...name.split('/'));
      const section = sections.get(name);
      if (section !== undefined && section.kind !== 'lines') {
        writeCard(settled, section.text);
        continue;
      }
      const under = join(mirrorRoot(project), ...name.split('/'));
      if (existsSync(under)) writeCard(settled, readFileSync(under, 'utf8'));
      else rmSync(settled, { force: true });
    }
    const own = join(mirrorRoot(project), ...TREE_PACKAGE_MANIFEST.split('/'));
    const card = sections.get(TREE_PACKAGE_MANIFEST);
    if (card !== undefined) writeCard(own, card.text);
  }
}

/// The crate card the mirror carries is read against the dependencies the workspace root declares: an edge the root states one
/// way and the crate states another is written at the root's reading, so one dependency has one version face and it is the one
/// the root states. The crate this pass reads is the one the shell face names, not whichever crate card sorts first, and a tree
/// that states no root card of its own has no second reading for its crate to be aligned to.
function alignCard(project) {
  const sections = snapshotSections(project);
  const frame = shellFrame(project).split('/').slice(0, -1).join('/');
  const own = frame === '' ? TREE_MANIFEST : `${frame}/${TREE_MANIFEST}`;
  const rooted = sections.get(TREE_MANIFEST);
  const crate = sections.get(own);
  if (rooted === undefined) return;
  if (crate === undefined) {
    throw new Error(
      `[run-chain] ${project.snapshotFile} keeps no ${own}, and that is the crate card the shell face names in ${project.id}`,
    );
  }
  const rootedDependencies = workspaceSection(rooted.text, 'workspace.dependencies');
  const crateDependencies = workspaceSection(crate.text, 'dependencies');
  const kept = [];
  for (const [key, line] of crateDependencies) {
    if (!rootedDependencies.has(key)) {
      kept.push(line);
      continue;
    }
    const stated = rootedDependencies.get(key);
    if (stated.replace(/\s+/g, ' ') === line.replace(/\s+/g, ' ')) {
      kept.push(line);
      continue;
    }
    kept.push(stated);
  }
  if (kept.length === crateDependencies.size) return;
  writeCard(join(mirrorRoot(project), ...own.split('/')), withSection(crate.text, 'dependencies', kept));
}

function workspaceSection(text, table) {
  const entries = new Map();
  let inside = false;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      inside = trimmed === `[${table}]`;
      continue;
    }
    if (!inside) continue;
    const key = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line)?.[1];
    if (key !== undefined) entries.set(key, line.replace(/\r$/, ''));
  }
  return entries;
}

function withSection(text, table, lines) {
  const rows = text.split('\n');
  const open = rows.findIndex((line) => line.trim() === `[${table}]`);
  if (open === -1) return text;
  let close = open + 1;
  while (close < rows.length && !rows[close].trim().startsWith('[')) close += 1;
  const body = [];
  for (const line of rows.slice(open + 1, close)) if (line.trim().startsWith('#') || line.trim() === '') body.push(line);
  const stated = [...body.filter((line) => line.trim().startsWith('#')), ...lines];
  return [...rows.slice(0, open + 1), ...stated, ...rows.slice(close)].join('\n');
}

function alignWorkspaceLock(host, environment) {
  run(pnpmCommand(), [...HOISTED, '--lockfile-dir', REPO_ROOT, '-C', host, 'install', '--lockfile-only'], 'lock', environment);
  rmSync(join(host, ...HOST_LOCK.split('/')), { force: true });
}

function dropForeignShell(host, projects) {
  const card = join(host, TREE_MANIFEST);
  if (!existsSync(card)) return;
  const shell = `${shellCrateRoot(projects[0])}/`;
  const lines = readFileSync(card, 'utf8').split('\n');
  const kept = lines.filter((line) => {
    const entry = /^\s*"([^"]+)",\s*$/.exec(line)?.[1];
    if (entry === undefined) return true;
    const project = projects.find((held) => entry.includes(`/${held.root}/`));
    if (project === undefined || project === projects[0]) return true;
    return entry.slice(entry.indexOf(`/${project.root}/`) + project.root.length + 2) === shell.slice(0, -1);
  });
  if (kept.length !== lines.length) writeCard(card, kept.join('\n'));
}

function alignHostWorkspace(host) {
  const card = join(host, TREE_MANIFEST);
  if (!existsSync(card)) return;
  const root = readFileSync(join(REPO_ROOT, TREE_MANIFEST), 'utf8');
  const held = readFileSync(card, 'utf8');
  const settled = mirrorRoot(absorbedProjects()[0]);
  const stated = new Map();
  for (const name of [join(settled, 'Cargo.toml'), join(REPO_ROOT, TREE_MANIFEST)]) {
    if (!existsSync(name)) continue;
    for (const [key, line] of workspaceEntries(readFileSync(name, 'utf8'))) stated.set(key, line);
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
  restoreTreeCards(projects, mirrorRoots(projects));
  process.stdout.write('[run-chain] install: the trees the host is laid from carry their cards again\n');
  alignSettledInputs(projects);
  for (const project of projects) alignCard(project);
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

function lock() {
  const projects = absorbedProjects();
  for (const project of projects) takeLocks(project);
  const shellBench = layWebUiBench();
  alignWorkspaceLock(shellBench.host, resolutionEnvironment());
  const commands = executablePath([shellBench.host], resolutionEnvironment());
  for (const artifact of RELEASE_ARTIFACTS) {
    const built = join(shellBench.host, ...artifact.directory.split('/'));
    if (!existsSync(built)) continue;
    const project = projects.find((entry) => existsSync(join(mirrorRoot(entry), ...artifact.directory.split('/'))));
    if (project === undefined) continue;
    const card = JSON.parse(landingCard(project));
    layLaidCards(shellBench.host, project);
    if (!existsSync(join(built, ...artifact.produces.split('/')))) {
      buildArtifact(artifact, built, card, commands);
    }
  }
  buildShell(shellBench, commands);
}

function layLaidCards(host, project) {
  const laid = mirrorRoot(project);
  for (const where of cardsIn(laid)) {
    const at = join(host, ...where.split('/'));
    if (existsSync(at)) continue;
    writeCard(at, readFileSync(join(laid, ...where.split('/')), 'utf8'));
  }
}

function cardsIn(root) {
  const cards = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const nested = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(nested);
        continue;
      }
      if (entry.name === TREE_PACKAGE_MANIFEST) cards.push(nested.slice(root.length + 1).split(sep).join('/'));
    }
  };
  if (existsSync(root)) walk(root);
  return cards;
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
  const cli = tauriCli();
  shellFace();
  return cli;
}

async function launch(command) {
  const { path } = shellConfig();
  const carrier = wrapperArguments();
  rmSync(carriedBundle(), { recursive: true, force: true });
  let code;
  try {
    ({ code } = await LAUNCHERS[command](path, carrier));
  } catch (caught) {
    removeRootConfig();
    throw caught;
  }
  removeRootConfig();
  if (code !== 0) {
    fail(command, `tauri ${command} exited ${code} over ${path}`);
  }
  if (command === 'dev') return;
  const bundle = carryBundle();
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

const RECIPES = new Map([
  ['wrapper', wrapper],
  ['take', takeStep],
  ['absorb', absorb],
  ['merge', merge],
  ['strip', stripStep],
  ['deshell', deshellStep],
  ['patches', patches],
  ['install', install],
  ['lock', lock],
  ['frontend', frontend],
  ['dev', dev],
  ['build', build],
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
