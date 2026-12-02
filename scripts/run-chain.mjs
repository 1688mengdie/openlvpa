#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { REPO_ROOT, dirCommands, laidTree, layWebUiBench, plainPath, shellConfig, shellCrateDirectory, shellCrateRoot, tauriCli } from './desktop-config.mjs';
import {
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  absorbedProjects,
  buildConfigFiles,
  cutCard,
  mirrorRoot,
  shellFace,
  settleKeys,
  snapshotSections,
} from './absorbed-sources.mjs';
import { chainOrder, shapeSteps } from './chain-order.mjs';
import { buildWrapper, compilerEnvironment, panoramaBinary, resolveGraph, wrapperArguments, wrapperBinary, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { removeRootConfig, runTauriToExit } from './tauri-run.mjs';
import { MODULES_DIR, PNPM_HOME_DIR, PNPM_STORE_DIR, STORE_VIRTUAL_DIR, targetDir } from './target-dir.mjs';
import { payloadDeclaration, resolutionEnvironment } from './miniapp-entry.mjs';
import { cardWithoutTestTables, excludedCard, restoreTreeCards, treeCards } from './sync-absorbed-frontend.mjs';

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

function standingUnder(directory) {
  if (process.platform !== 'win32') return [];
  const held = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith(${JSON.stringify(`${directory}\\`)}, [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { $_.Id.ToString() + ' ' + $_.ProcessName + ' ' + $_.Path }`,
    ],
    { encoding: 'utf8' },
  );
  if (held.status !== 0) return [];
  return held.stdout.split(/\r?\n/).filter((line) => line.trim() !== '');
}

function clearHost(directory) {
  try {
    rmSync(directory, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 });
  } catch (error) {
    const standing = standingUnder(directory);
    fail(
      'install',
      `${directory} cannot be cleared (${error.code ?? error.message}), and the pass that stands under it is ` +
        `${standing.length === 0 ? 'none this listing reaches' : standing.join('; ')}: a host another run holds open is no host to lay`,
    );
  }
}

function wrapper() {
  process.stdout.write(`[run-chain] wrapper: settling the edges the trees state before ${wrapperBinary()} is read\n`);
  buildWrapper();
  settleEdges(wrapperBinary());
  process.stdout.write(`[run-chain] wrapper: ${wrapperBinary()} is in place beside ${panoramaBinary()}\n`);
}

function settleEdges(binary) {
  const landed = spawnSync(binary, ['--settle-member-edges'], {
    cwd: REPO_ROOT,
    env: wrapperEnvironment(),
    encoding: 'utf8',
  });
  if (landed.status !== 0) {
    fail(
      'wrapper',
      `${binary} --settle-member-edges named an edge it cannot land in the card that states it: ` +
        `${(landed.stderr ?? '').trim() || (landed.stdout ?? '').trim()}`,
    );
  }
  for (const line of (landed.stderr ?? '').split(/\r?\n/)) {
    if (line.includes('edge landed:')) process.stdout.write(`[run-chain] ${line.replace('[lvpa-wrapper] ', '')}\n`);
  }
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

function mirrorStep() {
  step(['mirror'], 'mirror');
}

function laidRoots(projects) {
  return new Map(projects.map((project) => [project.id, laidTree(project)]));
}

function standLaidCards(projects) {
  let written = 0;
  const roots = laidRoots(projects);
  for (const project of projects) {
    const root = roots.get(project.id);
    for (const [at, text] of treeCards([project])) {
      const place = join(root, relative(mirrorRoot(project), at));
      if (existsSync(place)) continue;
      writeCard(place, cardWithoutTestTables(text, excludedCard(project, place)));
      written += 1;
    }
  }
  return written;
}

function mirrorRoots(projects) {
  return new Map(projects.map((project) => [project.id, mirrorRoot(project)]));
}

function settleStep() {
  step(['settle'], 'settle');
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

const BUILD_BENCH = 'lvpa-build-bench';

const HOST_LOCK_STAMP = 'lvpa-host-lock.stamp';

const HOISTED = ['--config.node-linker=hoisted'];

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

function rootTypes(project) {
  const card = JSON.parse(landingCard(project));
  const pinned = new Map();
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
    for (const [name, version] of Object.entries(card[field] ?? {})) {
      if (name.startsWith('@types/')) pinned.set(name, version);
    }
  }
  return pinned;
}

function settleMemberTypes(card, pinned) {
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
    if (card[field] === undefined) continue;
    for (const [name, version] of pinned) {
      if (card[field][name] === undefined) continue;
      card[field][name] = version;
    }
  }
  return card;
}

function landingCard(project) {
  const declared = payloadDeclaration();
  const where = declared.projects?.find((entry) => entry.id === project.id)?.root ?? '.';
  const at = where === '.' ? TREE_PACKAGE_MANIFEST : `${where.replace(/^\.\//, '')}/${TREE_PACKAGE_MANIFEST}`;
  const held = join(mirrorRoot(project), ...at.split('/'));
  if (!existsSync(held)) {
    fail('install', `${held} stands nowhere, and the merge writes every card a tree states into the mirror`);
  }
  return cutCard(held, readFileSync(held, 'utf8'));
}

function benchOf(project) {
  return laidTree(project);
}

function workspaceSpecs(bench, carded, declared) {
  const members = new Map();
  for (const where of carded) {
    const name = JSON.parse(readFileSync(join(bench, ...where.split('/'), TREE_PACKAGE_MANIFEST), 'utf8')).name;
    if (typeof name === 'string' && name !== '') members.set(name, where);
  }
  const specs = new Map();
  for (const where of [...carded, ...declared]) {
    const at = join(bench, ...where.split('/'), TREE_PACKAGE_MANIFEST);
    if (!existsSync(at)) continue;
    const card = JSON.parse(readFileSync(at, 'utf8'));
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const [spec, version] of Object.entries(card[field] ?? {})) {
        if (typeof version !== 'string' || !version.startsWith('workspace:')) continue;
        const stands = members.get(spec) ?? null;
        if (specs.has(spec) && specs.get(spec) !== stands) {
          fail('install', `\`${spec}\` is a \`workspace:\` member reachable at ${specs.get(spec)} and at ${stands}, and one member stands at one depth`);
        }
        specs.set(spec, stands);
      }
    }
  }
  return [...specs]
    .filter(([, where]) => where !== null)
    .map(([spec, where]) => ({ where, spec }));
}

function treeCommand(card, name, where) {
  const stated = card.scripts?.[name];
  if (typeof stated !== 'string' || stated === '') {
    fail('install', `${where} states no \`${name}\`, and a package whose command this chain cannot read is one it does not run`);
  }
  return stated;
}

function preludes(artifact, built, environment) {
  for (const prelude of artifact.preludes ?? []) {
    const parted = prelude.indexOf(':');
    const where = parted === -1 ? prelude : prelude.slice(0, parted);
    const name = parted === -1 ? '' : prelude.slice(parted + 1);
    const beside = resolve(dirname(built), where);
    const surface = beside;
    const at = join(surface, TREE_PACKAGE_MANIFEST);
    if (!existsSync(at)) {
      fail('install', `${artifact.name} names ${where} as the surface its build reads, and no package stands at ${surface}`);
    }
    const card = JSON.parse(readFileSync(at, 'utf8'));
    run(pnpmCommand(), ['-C', surface, 'run', name], 'install', environment);
  }
}

function treeOf(built) {
  const host = join(targetDir(), BUILD_BENCH);
  if (resolve(built).startsWith(`${resolve(host)}${sep}`)) {
    const [rooted] = resolve(built).slice(host.length + 1).split(sep);
    return join(host, rooted);
  }
  const run = layWebUiBench().host;
  if (resolve(built).startsWith(`${resolve(run)}${sep}`)) return run;
  return join(targetDir(), BUILD_BENCH);
}

function pnpmCommand() {
  return process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
}

function copyTree(from, to) {
  cpSync(from, to, { recursive: true, verbatimSymlinks: true });
}

function resolveBench(environment, shell) {
  const benches = join(targetDir(), BUILD_BENCH);
  const linked = ['--config.node-linker=hoisted'];
  const laid = [shell, ...readdirSync(benches, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(benches, entry.name))];
  for (const bench of laid) {
    run(pnpmCommand(), ['-C', bench, 'install', '--frozen-lockfile', ...linked], 'install', environment);
    if (!existsSync(join(bench, 'node_modules'))) {
      fail('install', `${bench} carries no node_modules after the frozen install, and a card on it is read through that directory`);
    }
  }
  return laid;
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
    if (!existsSync(at)) {
      fail('install', `${at} stands nowhere, and the merge writes every build input a tree states into the mirror`);
    }
    kept.push([name, readFileSync(at, 'utf8')]);
  }
  return kept;
}

function writeSettledCards(project, sections) {
  const held = sections;
  const settled = mirrorRoot(project);
  const cards = [...held.keys()].filter((name) => name.endsWith(`/${TREE_PACKAGE_MANIFEST}`) || name === TREE_PACKAGE_MANIFEST);
  const written = new Set();
  const reach = [TREE_PACKAGE_MANIFEST, ...cards];
  while (reach.length > 0) {
    const where = reach.shift();
    if (written.has(where) || !held.has(where)) continue;
    written.add(where);
    writeCard(join(settled, ...where.split('/')), held.get(where).text);
    for (const reached of dirCommands(held.get(where).text)) {
      reach.push(plainPath(`${where.split('/').slice(0, -1).join('/')}/${reached}/${TREE_PACKAGE_MANIFEST}`));
    }
  }
  for (const name of buildConfigFiles(project)) {
    const at = join(settled, ...name.split('/'));
    if (existsSync(at)) continue;
    const section = held.get(name);
    if (section === undefined) {
      fail('install', `${at} stands nowhere and ${project.snapshotFile} keeps no section for ${name}, so no face states it`);
    }
    writeCard(at, section.text);
  }
  return cards;
}

function settleBuildInputs() {
  const projects = absorbedProjects();
  for (const project of projects) {
    const held = snapshotSections(project);
    const settled = mirrorRoot(project);
    writeSettledCards(project, held);
    for (const name of settleKeys(project)) {
      if (name.endsWith(TREE_PACKAGE_MANIFEST)) {
        if (!held.has(name)) {
          fail(
            'install',
            `${project.snapshotFile} carries no segment for ${name}, and the merge writes that card out of the snapshot alone: ` +
              `${project.id} states the path it stands at among its build config files and the mirror it is laid from carries no copy of it`,
          );
        }
        continue;
      }
      if (!existsSync(join(settled, ...name.split('/')))) {
        fail('install', `${join(settled, ...name.split('/'))} is not on disk, and ${project.id} names it as a card or a build input the merge writes`);
      }
    }
  }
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

function alignCard(project) {
  const sections = snapshotSections(project);
  const own = [...sections.keys()].find((where) => where.endsWith(TREE_MANIFEST) && where.startsWith('src/apps/'));
  const rooted = sections.get(TREE_MANIFEST);
  const crate = own === undefined ? undefined : sections.get(own);
  if (rooted === undefined || crate === undefined) return;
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

function alignHostLock(host) {
  const card = join(host, TREE_MANIFEST);
  if (!existsSync(card)) return;
  const resolved = spawnSync('cargo', ['generate-lockfile', '--offline'], {
    cwd: host,
    encoding: 'utf8',
    maxBuffer: 1 << 26,
    env: wrapperEnvironment(),
  });
  const words = `${resolved.stdout ?? ''}\n${resolved.stderr ?? ''}`.trim();
  if (resolved.error) {
    fail('install', `cargo could not start over ${host} to resolve its lock: ${resolved.error.message}`);
  }
  if (resolved.status !== 0) {
    fail('install', `cargo resolved no lock over ${host} and the card it read is ${card}: ${words}`);
  }
  process.stdout.write(`[run-chain] install: host lock resolved at ${join(host, 'Cargo.lock')}\n`);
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
  let inside = false;
  const rewritten = lines.map((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      inside = /^\[workspace\.dependencies\]$/.test(trimmed);
      return line;
    }
    if (!inside) return line;
    const key = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line)?.[1];
    if (key === undefined || !stated.has(key)) return line;
    return stated.get(key);
  });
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
      const at = join(host, ...path.split('/'));
      if (!existsSync(join(at, TREE_MANIFEST))) {
        fail(
          'install',
          `${card} states ${value} as a patch edge and ${at} carries no card: the host is laid from ` +
            `${settled} and an edge re-rooted to it answers a directory that tree does not carry`,
        );
      }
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
  let restored = 0;
  try {
    restored = restoreTreeCards(projects, mirrorRoots(projects));
  } catch (error) {
    fail('install', error.message);
  }
  process.stdout.write(`[run-chain] install: ${restored} card(s) stand in the trees the host is laid from\n`);
  alignSettledInputs(projects);
  for (const project of projects) alignCard(project);
  const shellBench = layWebUiBench();
  const benches = new Map(projects.map((project) => [project.id, benchOf(project)]));
  const inputs = new Map();
  for (const project of projects) {
    for (const name of buildConfigFiles(project)) {
      const from = join(mirrorRoot(project), ...name.split('/'));
      if (!existsSync(from)) {
        fail('install', `${from} stands nowhere, and the merge writes every build input a tree states into the mirror`);
      }
      inputs.set(name, { from, bench: benches.get(project.id) });
    }
  }
  const configs = new Map(
    projects.flatMap((project) => settleConfigs(project).map(([name, text]) => [`${project.id}:${name}`, text])),
  );
  mkdirSync(join(targetDir(), PNPM_STORE_DIR), { recursive: true });
  mkdirSync(join(targetDir(), MODULES_DIR), { recursive: true });
  mkdirSync(join(targetDir(), PNPM_HOME_DIR), { recursive: true });
  const environment = resolutionEnvironment();
  clearHost(shellBench.host);
  copyTree(shellBench.tree, shellBench.host);
  process.stdout.write(`[run-chain] install: host laid at ${shellBench.host} from ${shellBench.tree}\n`);
  for (const name of ['Cargo.lock', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']) {
    if (existsSync(join(shellBench.tree, name))) continue;
    rmSync(join(shellBench.host, name), { force: true });
  }
  alignHostWorkspace(shellBench.host);
  process.stdout.write(`[run-chain] install: host card windowed=${readFileSync(join(shellBench.host, TREE_MANIFEST), 'utf8').includes('windows-core = "0.61"')}\n`);
  const stated = { packageManager: JSON.parse(readFileSync(join(REPO_ROOT, TREE_PACKAGE_MANIFEST), 'utf8')).packageManager };
  for (const project of projects) {
    if (benches.get(project.id) === shellBench.host) continue;
    writeLanded(project, benches.get(project.id));
    writeCard(
      join(benches.get(project.id), TREE_PACKAGE_MANIFEST),
      `${JSON.stringify({ ...JSON.parse(landingCard(project)), ...stated }, null, 2)}\n`,
    );
  }
  for (const [name, text] of configs) {
    const [id, ...rest] = name.split(':');
    const project = projects.find((entry) => entry.id === id);
    writeCard(join(benches.get(project.id), ...rest.join(':').split('/')), text);
  }
  for (const [name, { from, bench }] of inputs) {
    const at = bench === shellBench.host ? join(bench, ...name.split('/')) : join(bench, ...name.split('/'));
    writeCard(at, readFileSync(from, 'utf8'));
  }
  writeCard(join(shellBench.host, '.npmrc'), readFileSync(join(REPO_ROOT, '.npmrc'), 'utf8'));
  for (const at of [shellBench.host, ...projects.slice(1).map((project) => benches.get(project.id))]) {
    const card = join(at, TREE_PACKAGE_MANIFEST);
    if (!existsSync(card)) continue;
    writeCard(card, `${JSON.stringify({ ...JSON.parse(readFileSync(card, 'utf8')), ...stated }, null, 2)}\n`);
  }
  layHost(shellBench.host, projects);
  alignHostLock(shellBench.host);
  run(pnpmCommand(), [...HOISTED, '-C', shellBench.host, 'install', '--frozen-lockfile'], 'install', environment);
  const commands = executablePath([shellBench.host], environment);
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
      : `\`${treeCommand(card, artifact.producer, treeOf(built))}\``;
    fail(
      'install',
      `${artifact.name} produced no ${artifact.produces}, and ${started} exited ${ran.status} over ${built}; nothing is built inside an ` +
        'absorbed tree, so this step reads only the bench',
    );
  }
}

function buildShell(shellBench, commands) {
  const { config } = shellConfig();
  const command = config.build.beforeBuildCommand;
  spawnSync(command, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    shell: true,
    env: commands,
  });
}

function frontend() {
  run(process.execPath, [join(here, 'sync-openalgo-frontend.mjs')], 'frontend');
}

function resolveTheGraph(command) {
  const binary = wrapperBinary();
  if (!existsSync(binary)) {
    fail(command, `${binary} is not on disk, so the graph would be read from the cards as the trees wrote them`);
  }
  for (const features of [[], ['--all-features']]) {
    resolveGraph({ command, cwd: REPO_ROOT, environment: compilerEnvironment(), offline: false, noDeps: false, features });
  }
  process.stdout.write(`[run-chain] ${command}: the graph the launcher reads resolves as the cards stand\n`);
}

function shell() {
  const cli = tauriCli();
  shellFace();
  return cli;
}

async function launch(command) {
  const { path } = shellConfig();
  const carrier = wrapperArguments();
  resolveTheGraph(command);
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
  ['mirror', mirrorStep],
  ['strip', stripStep],
  ['deshell', deshellStep],
  ['settle', settleStep],
  ['patches', patches],
  ['install', install],
  ['frontend', frontend],
  ['dev', dev],
  ['build', build],
]);

function recipe(step) {
  const held = RECIPES.get(step);
  if (held !== undefined && shapeSteps().includes(step)) return held;
  return undefined;
}

const STAGED_UNTIL = new Map([
  ['deshell', ['take', 'settle']],
]);

async function runStep(name) {
  await recipe(name)();
  for (const staged of STAGED_UNTIL.get(name) ?? []) {
    rmSync(join(targetDir(), staged), { recursive: true, force: true });
  }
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
