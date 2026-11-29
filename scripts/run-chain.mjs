#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { REPO_ROOT, bundleDir, dirCommands, layWebUiBench, plainPath, rootConfigPath, shellConfig, tauriCli } from './desktop-config.mjs';
import {
  TREE_PACKAGE_MANIFEST,
  absorbedProjects,
  buildConfigFiles,
  frontendRoots,
  mirrorRoot,
  projectRoot,
  shellFace,
  snapshotSections,
} from './absorbed-sources.mjs';
import { ENTRANCES, chainOrder, shapeSteps } from './chain-order.mjs';
import {
  SEAM_RUN_RECORD_DIR,
  beforeOf,
  guardOf,
  held,
  landedOf,
  leavesOf,
  reportsOf,
  settleTrees,
  stepRan,
} from './step-guarantees.mjs';
import { buildWrapper, panoramaBinary, resolveGraph, wrapperArguments, wrapperBinary, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { probeCompiler, removeRootConfig, runTauriToExit, treeDidNotGrow } from './tauri-run.mjs';
import { targetDir } from './target-dir.mjs';
import {
  MODULES_DIR,
  PNPM_HOME_DIR,
  PNPM_STORE_DIR,
  STORE_VIRTUAL_DIR,
} from './step-guarantees.mjs';
import { resolutionEnvironment } from './miniapp-entry.mjs';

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
  const binary = wrapperBinary();
  if (!existsSync(binary)) {
    fail('wrapper', `${binary} stands nowhere, so the edges the trees state in their cards would stand unlifted`);
  }
  settleEdges(binary);
  buildWrapper();
  if (!existsSync(binary) || statSync(binary).size === 0) {
    fail('wrapper', `${binary} is not on disk after the install`);
  }
  const beside = panoramaBinary();
  if (!existsSync(beside)) {
    fail('wrapper', `the install left no ${beside}`);
  }
  process.stdout.write(`[run-chain] wrapper: ${binary} is in place beside ${beside}\n`);
}

/// The edges the two trees state in cards of their own are landed before this file is built, so a
/// build this file reads their cards as the trees wrote them and puts every one of them back before
/// it returns: a graph cargo resolves here is the graph the mirror builds from.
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

function step(names, name) {
  run(process.execPath, [join(here, 'sync-upstream.mjs'), ...names], name, wrapperEnvironment());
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

function patches() {
  step(['patches'], 'patches');
}

function seam() {
  const panorama = panoramaBinary();
  if (!existsSync(panorama)) {
    fail('seam', `${panorama} is not on disk; the wrapper step has not run in this checkout`);
  }
  const read = (selector) => {
    const listed = spawnSync(panorama, [selector], { cwd: REPO_ROOT, env: process.env, encoding: 'utf8' });
    if (listed.status !== 0) {
      fail('seam', `${panorama} ${selector} exited ${listed.status}: ${listed.stderr}`);
    }
    return listed.stdout.split(/\r?\n/).filter((row) => row.trim().length > 0);
  };
  const covered = read('--covered-crates');
  if (covered.length === 0) {
    fail('seam', 'the rule table declares no covered crate, so nothing would carry a seam');
  }
  const rows = read('--seams');
  if (rows.length === 0) {
    fail('seam', 'the rule table declares no seam, so the covered crate would compile as upstream');
  }
  for (const row of rows) {
    const [module, host, landed] = row.split('\t');
    if (landed !== 'present') {
      fail('seam', `seam ${module} names ${host}, which is not a readable file in this checkout`);
    }
  }
  process.stdout.write(`[run-chain] seam: ${rows.length} seam(s) over ${covered.length} covered crate(s)\n`);
  const recordDir = join(targetDir(), SEAM_RUN_RECORD_DIR);
  rmSync(recordDir, { recursive: true, force: true });
  mkdirSync(recordDir, { recursive: true });
  writeFileSync(join(recordDir, 'refused.json'), 'no covered crate compiled as upstream on this pass\n', 'utf8');
}

/// The layer a shell is packed with, produced on a bench: an entry is produced by the command the package
/// itself states, run from that package's directory on the bench, so the command this chain starts and the
/// command the tree states cannot part. The layer is read beside the bench and never written inside the
/// tree. An entry whose own card states no command is the one this repository states for it, and the
/// preludes an entry needs before its build runs are the ones beside it, in the order listed.
/// An entry stands here only where the mirror carries a card at its directory and the resolution that
/// card is read through carries the command its build runs: `src/apps/extension-host` is declared
/// `own-resolver`, its card leaves the tree, and it is built by a resolver of its own rather than by the
/// one closure this repository states, so its build is no command this chain can state.
const RELEASE_ARTIFACTS = [
  {
    name: 'mobile-web',
    directory: 'src/mobile-web',
    producer: 'build',
    produces: 'dist',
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

/// One absorbed tree, laid out on a bench of its own: the tree reaches the bench whole, because what it
/// carries is the source its producers build, and the cards the take kept are laid over it from the
/// snapshot, because the mirror keeps those and nothing else. The dependency directories the tree carries
/// are left off the bench, because the step resolves them through the repository's one closure and the bench
/// is the second reading of that resolution this leaves behind. Every directory a card on the bench reaches
/// through a `workspace:` spec is a member of the bench, and the bench is the workspace root its members
/// stand under: the members are the cards that stand there, read off the bench rather than listed a second
/// time, and the dependency configuration the strip takes out of a taken tree is the card's, written beside them.
function benchFor(project, manifests, card) {
  const root = projectRoot(project);
  const bench = join(targetDir(), BUILD_BENCH, project.id);
  rmSync(bench, { recursive: true, force: true });
  copyTree(root, bench);
  for (const name of moduleDirs(bench)) {
    rmSync(join(bench, ...name.split('/')), { recursive: true, force: true });
  }
  for (const [at, text] of manifests) {
    if (!at.startsWith(`${root}${sep}`)) continue;
    const destination = join(bench, at.slice(root.length + 1));
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, text, 'utf8');
  }
  const carded = new Set(cardsOn(bench).map(({ at }) => benchMember(bench, at)));
  const declared = new Set(frontendRoots(project).map((where) => benchMember(bench, where)));
  const reached = workspaceSpecs(bench, carded, declared).map(({ where }) => where);
  const members = [...new Set([...carded, ...reached, ...declared])].sort().map((where) => `  - ${JSON.stringify(where)}\n`).join('');
  writeFileSync(join(bench, 'pnpm-workspace.yaml'), `packages:\n${members}${benchConfig(project, JSON.parse(card), bench)}`, 'utf8');
  return { bench, card: JSON.parse(card), members };
}

/// The member a place on a bench is listed by: a directory is named relative to the bench root with `/`
/// between its segments, and the root itself is `.`, which is the one spelling a member at the root has.
/// The root's own card stands at `<bench>/package.json`, one segment above every member, so a slice of a
/// card's path taken from the root has nothing left to name there, and a declared root is written `"."`
/// by the declaration itself: both are spelled here, once, so a member at the root is never listed twice
/// and never listed as an empty string.
function benchMember(bench, at) {
  const relative = at.startsWith(`${bench}${sep}`) ? at.slice(bench.length + 1) : at;
  const directory = relative.endsWith(TREE_PACKAGE_MANIFEST) ? dirname(relative) : relative;
  const named = directory.split(sep).join('/');
  return named === '' || named === '.' ? '.' : named;
}

/// The `workspace:` specs the cards on a bench state, each with the one member of the bench it names. A
/// member is named by its card's own `name` and stands at the directory that card stands in, wherever the
/// tree put it; a spec no card on the bench answers stands nowhere, and a directory this bench has to make
/// up is one no card states. A declared frontend root states no card of its own when the take kept none
/// at it, and a root without a card states no spec: only a card that stands on the bench is read.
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

/// The command a card on a bench states, by the name this chain gave it: the card the tree was taken with stands
/// on the bench, so a spelling that parts from the tree stops here rather than running something the tree never
/// stated.
function treeCommand(card, name, where) {
  const stated = card.scripts?.[name];
  if (typeof stated !== 'string' || stated === '') {
    fail('install', `${where} states no \`${name}\`, and a package whose command this chain cannot read is one it does not run`);
  }
  return stated;
}

/// The preludes an entry declares, run at the surface they are read from: a prelude is the command of a
/// package of that tree, and the package is where it runs, so what it produces lands where the build that
/// reads it looks. That package is the one a failure names, with the command it states: a prelude that
/// exits is reported where it ran, not as the entry that reads it.
function preludes(artifact, built, environment) {
  for (const prelude of artifact.preludes ?? []) {
    const parted = prelude.indexOf(':');
    const where = parted === -1 ? prelude : prelude.slice(0, parted);
    const name = parted === -1 ? '' : prelude.slice(parted + 1);
    const beside = resolve(dirname(built), where);
    const surface = existsSync(join(beside, TREE_PACKAGE_MANIFEST)) ? beside : treeOf(built);
    const at = join(surface, TREE_PACKAGE_MANIFEST);
    if (!existsSync(at)) {
      fail('install', `${artifact.name} names ${where} as the surface its build reads, and no package stands at ${surface}`);
    }
    const card = JSON.parse(readFileSync(at, 'utf8'));
    const stated = treeCommand(card, name, `${artifact.name} names \`${name}\` as the surface its build reads, and ${surface}`);
    const ran = spawnSync(pnpmCommand(), ['-C', surface, 'run', name], {
      cwd: surface,
      stdio: 'inherit',
      shell: pnpmCommand().endsWith('.cmd'),
      env: environment,
    });
    if (ran.status !== 0) {
      fail('install', `${card.name} states \`${name}\`: \`${stated}\`, run over ${surface}, exited ${ran.status}`);
    }
  }
}

/// The root of the tree a directory on a bench belongs to: a prelude runs in the tree it produces for rather
/// than in the directory it lands in, and the tree is the rooted bench that directory stands under.
function treeOf(built) {
  const root = join(targetDir(), BUILD_BENCH);
  const [first] = resolve(built).slice(root.length + 1).split(sep);
  return join(root, first);
}

function pnpmCommand() {
  return process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
}

function copyTree(from, to) {
  cpSync(from, to, { recursive: true, verbatimSymlinks: true });
}

/// What pnpm reads at a bench and no card of the tree states once the strip has taken the dependency
/// configuration out of a taken tree. The values are the ones this repository's own `pnpm-workspace.yaml`
/// states, which is the merged workspace the trees were resolved into: it is the one place `allowBuilds` is
/// answered, and a bench reading a second answer would resolve builds the mirror does not. A tree that
/// patches a dependency states it in `patchedDependencies`, which is `pnpm-workspace.yaml`'s key and answers
/// relative to the bench root; one that states a patch file this repository does not carry stops here rather
/// than resolving the series it means to patch.
function benchConfig(project, card, bench) {
  const lines = [];
  const allow = hostAllowBuilds();
  if (allow.size > 0) {
    lines.push('allowBuilds:', ...[...allow].map(([name, build]) => `  ${JSON.stringify(name)}: ${build}`));
  }
  const patched = Object.entries(card.pnpm?.patchedDependencies ?? {});
  if (patched.length > 0) {
    lines.push('patchedDependencies:');
    for (const [name, file] of patched) {
      if (!existsSync(join(bench, ...String(file).split('/')))) {
        fail('install', `${project.id} patches \`${name}\` with ${file}, and ${join(bench, ...String(file).split('/'))} stands nowhere`);
      }
      lines.push(`  ${JSON.stringify(name)}: ${JSON.stringify(file)}`);
    }
  }
  return lines.length === 0 ? '' : `${lines.join('\n')}\n`;
}

/// The allow list the repository root states, as the pairs it states them in: the block runs from its own
/// key to the first line that starts another one, and every entry under it is a name and the word that
/// decides it. A value that is neither `true` nor `false` stops the step here, holding the line that states
/// it: a build is allowed or refused, and a bench given a third word resolves builds the mirror does not.
/// pnpm injects this block from the workspace manifest alone and from nowhere else, so the pairs stated here
/// and the pairs a pass resolves builds by are one list, and no package states a second answer beside it.
function hostAllowBuilds() {
  const path = join(REPO_ROOT, 'pnpm-workspace.yaml');
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const held = new Map();
  const start = lines.findIndex((line) => line.trim() === 'allowBuilds:');
  if (start === -1) return held;
  for (const [at, line] of lines.slice(start + 1, lines.length).entries()) {
    if (/^\S/.test(line) && line.trim() !== '') break;
    const entry = /^\s+(.+?):\s*(.+?)\s*$/.exec(line);
    if (entry === null) continue;
    const name = entry[1].replace(/^'|'$/g, '');
    const value = entry[2].replace(/^'|'$/g, '');
    if (value !== 'true' && value !== 'false') {
      fail('install', `${path}:${start + at + 2} states \`${name}\` as ${JSON.stringify(value)}, and a build is allowed or refused and nothing else`);
    }
    held.set(name, value === 'true');
  }
  return held;
}

/// Every bench laid beside the tree it mirrors is read through a resolution of its own at the bench root: the
/// bench states its workspace card there, so the install under that root is the one its cards resolve through,
/// and the lock beside it is the one that install writes and the frozen pass replays. `node-linker=hoisted` is
/// what lets a card on a bench read it: a hoisted store is a directory of packages reached through the card's own
/// `node_modules`, so a member resolves there the package its closure resolved, and the directories that stand are
/// the ones the install left rather than the ones a tree happened to carry. A bench that carries a lock already
/// states its closure through it, and one that carries none states it through the first pass alone.
function resolveBench(environment, shell) {
  const benches = join(targetDir(), BUILD_BENCH);
  const linked = ['--config.node-linker=hoisted'];
  const laid = [shell, ...readdirSync(benches, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(benches, entry.name))];
  for (const bench of laid) {
    const frozen = existsSync(join(bench, 'pnpm-lock.yaml')) ? '--frozen-lockfile' : '--lockfile-only';
    run(pnpmCommand(), ['-C', bench, 'install', frozen, ...linked], 'install', environment);
    run(pnpmCommand(), ['-C', bench, 'install', '--frozen-lockfile', ...linked], 'install', environment);
    if (!existsSync(join(bench, 'node_modules'))) {
      fail('install', `${bench} carries no node_modules after the frozen install, and a card on it is read through that directory`);
    }
  }
  return laid;
}

/// The commands a producer runs through are the ones the resolution put in its `bin`: a card of the tree names
/// a command, and the executable that command names stands in the `bin` directory of the resolution the card
/// reads, so the search is widened by those directories and by nothing else on the machine.
function executablePath(laid, environment) {
  const bins = laid.map((directory) => join(directory, '.bin')).filter((directory) => existsSync(directory));
  const path = [...bins, environment.PATH ?? environment.Path ?? '']
    .filter((part) => part !== '')
    .join(process.platform === 'win32' ? ';' : ':');
  return { ...environment, PATH: path, Path: path };
}

/// The cards a bench carries, at every depth: a package the tree states itself in is one place a package is
/// resolved from, and every one of them is read rather than the tree's root card alone.
function cardsOn(bench) {
  const cards = [];
  const walk = (dir) => {
    const at = join(dir, TREE_PACKAGE_MANIFEST);
    if (existsSync(at)) cards.push({ at });
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'node_modules') continue;
      walk(join(dir, entry.name));
    }
  };
  if (existsSync(bench)) walk(bench);
  return cards;
}

/// Every dependency directory a tree carries, at every depth: the tree reaches a bench whole, and the
/// directories that resolution wrote stand beside its cards rather than being the source its producers build.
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

/// The bench's second reading of a tree is a resolution of its own, so the host resolution is settled before
/// a bench copies the tree: a copy taken while the host install writes the trees would be a bench of a tree
/// another pass is filling, and the class `buildConfigFiles` names would reach it half written.
function install() {
  const projects = absorbedProjects();
  const manifests = new Map();
  for (const project of projects) {
    const held = snapshotSections(project);
    const cards = [...held.keys()].filter((name) => name.endsWith(`/${TREE_PACKAGE_MANIFEST}`) || name === TREE_PACKAGE_MANIFEST);
    for (const name of [...new Set([...buildConfigFiles(project), ...cards])]) {
      if (name.endsWith(TREE_PACKAGE_MANIFEST)) {
        if (!held.has(name)) {
          fail(
            'install',
            `${project.snapshotFile} carries no segment for ${name}, and the take keeps that card out of the snapshot alone: ` +
              `${project.id} states the path it stands at among its build config files and the tree it lands carries no copy of it`,
          );
        }
        manifests.set(join(mirrorRoot(project), ...name.split('/')), held.get(name).text);
        for (const reached of dirCommands(held.get(name).text)) {
          const at = plainPath(`${name.split('/').slice(0, -1).join('/')}/${reached}`);
          if (at.startsWith('..') || !held.has(`${at}/${TREE_PACKAGE_MANIFEST}`)) continue;
          manifests.set(join(mirrorRoot(project), ...at.split('/'), TREE_PACKAGE_MANIFEST), held.get(`${at}/${TREE_PACKAGE_MANIFEST}`).text);
        }
        continue;
      }
      const path = join(mirrorRoot(project), ...name.split('/'));
      if (!existsSync(path)) {
        fail('install', `${path} is not on disk, and ${project.id} names it as a build input`);
      }
    }
  }
  mkdirSync(join(targetDir(), PNPM_STORE_DIR), { recursive: true });
  mkdirSync(join(targetDir(), MODULES_DIR), { recursive: true });
  mkdirSync(join(targetDir(), PNPM_HOME_DIR), { recursive: true });
  const environment = resolutionEnvironment();
  const shellBench = layWebUiBench();
  run(pnpmCommand(), ['install', '--frozen-lockfile'], 'install', environment);
  const benches = new Map(
    projects.map((project) => [
      project.id,
      benchFor(project, manifests, manifests.get(join(mirrorRoot(project), TREE_PACKAGE_MANIFEST))),
    ]),
  );
  const commands = executablePath(resolveBench(environment, resolve(shellBench.bench, '..', '..')), environment);
  let produced = 0;
  for (const project of projects) {
    for (const artifact of RELEASE_ARTIFACTS) {
      const bench = benches.get(project.id).bench;
      const built = join(bench, ...artifact.directory.split('/'));
      if (!existsSync(built)) continue;
      buildArtifact(artifact, built, JSON.parse(readFileSync(join(bench, TREE_PACKAGE_MANIFEST), 'utf8')), commands);
      produced += 1;
    }
  }
  const missing = RELEASE_ARTIFACTS.filter(
    (artifact) => !projects.some((project) => existsSync(join(benches.get(project.id).bench, ...artifact.directory.split('/')))),
  );
  if (missing.length > 0) {
    fail('install', `${missing.map((artifact) => artifact.name).join(', ')} stands in no tree this repository takes, so the layer it carries stands produced nowhere`);
  }
  if (produced !== RELEASE_ARTIFACTS.length) {
    fail('install', `${produced} of ${RELEASE_ARTIFACTS.length} layers were produced, and every one of them is read by a shell`);
  }
  if (!existsSync(join(shellBench.bench, 'node_modules'))) {
    fail('install', `${shellBench.bench} carries no node_modules after the frozen install, and its build reads its commands through that directory`);
  }
  buildShell(shellBench, commands);
  const left = treeDidNotGrow();
  if (left.length > 0) {
    fail(
      'install',
      `${left.join(', ')} stands inside an absorbed tree and stood nowhere before this pass: this step resolves the dependency on a ` +
        `bench under ${join(targetDir(), BUILD_BENCH)} and lays none of it in the tree`,
    );
  }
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
  verifyProduced(artifact, built);
}

/// A layer this step produced stands on the bench: the producer writes there, and the tree it was laid over
/// keeps the source alone.
function verifyProduced(artifact, built) {
  const produced = join(built, ...artifact.produces.split('/'));
  if (!existsSync(produced)) {
    fail(
      'install',
      `${artifact.name} ran its producer over ${built} and ${artifact.produces} stands nowhere there, so the release layer this ` +
        'build reads is not on disk',
    );
  }
}

/// The page the shell reads is the one the card hands tauri as its build command: the command this step runs
/// is the string that card states, read back out of the config this chain writes, so the build of the shell's
/// frontend stands written once and no second spelling of it stands beside the card's. The panel the command
/// leaves is the one the same card states as `frontendDist`, and a shell whose page stands nowhere is a shell
/// tauri starts over an empty directory.
function buildShell(shellBench, commands) {
  const { config, dist } = shellConfig();
  const command = config.build.beforeBuildCommand;
  const ran = spawnSync(command, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    shell: true,
    env: commands,
  });
  if (ran.status !== 0) {
    fail('install', `the shell's page stands produced nowhere, and \`${command}\` exited ${ran.status} over ${REPO_ROOT}`);
  }
  if (!existsSync(join(dist, 'index.html'))) {
    fail(
      'install',
      `\`${command}\` ran over ${REPO_ROOT} and ${join(dist, 'index.html')} stands nowhere, so the panel ${shellBench.bench} is built ` +
        `into holds no page for the shell to read`,
    );
  }
}

function frontend() {
  run(process.execPath, [join(here, 'sync-openalgo-frontend.mjs')], 'frontend');
}

/// The graph the launcher reads is selected from the cards that stand when cargo reads them, and
/// the launcher does not compile: cargo's own wrapper pass only runs where a crate is handed to the
/// compiler, so the cards are put at the series this repository lands by a read that stops at the
/// graph. The landing and the putting back are the one pass every reading of the graph shares, so
/// this step names the reading and no second spawn sequence.
function resolveTheGraph(command) {
  process.stdout.write(`[run-chain] ${command}: reading the graph the launcher selects\n`);
  resolveGraph({ command, cwd: REPO_ROOT, environment: wrapperEnvironment(), offline: false, noDeps: false });
  process.stdout.write(`[run-chain] ${command}: the graph the launcher reads resolves as the cards stand\n`);
}

/// The card this chain starts is written in the shell face, so the face is read here before any tree
/// is taken: a chain that has taken no tree still starts the shell it starts.
function shell() {
  const cli = tauriCli();
  shellFace();
  return cli;
}
function stated(step) {
  try {
    leavesOf(step);
  } catch (error) {
    fail(step, error.message);
  }
}

function readingFor(entranceName) {
  const path = chainOrder(entranceName);
  const stood = reportsOf(path);
  return {
    path,
    nodeOf: (id) => id,
    outcomeOf: (node) => {
      const at = path.indexOf(node.split(':')[0]);
      return at === -1 || !stood.has(node.split(':')[0]) ? 'unknown' : 'landed';
    },
  };
}

function before(step, leaves) {
  try {
    return beforeOf(step, leaves);
  } catch (error) {
    fail(step, error.message);
  }
}

function guard(step, reading) {
  let said;
  try {
    said = guardOf(step, reading);
  } catch (error) {
    fail(step, error.message);
  }
  if (said !== null) fail(step, `${step} refuses to run: ${said}`);
}

function landed(step, was) {
  try {
    return landedOf(step, was);
  } catch (error) {
    fail(step, error.message);
  }
}

/// A step's work is read off the lines it states, and a step says so by every segment standing in the
/// files that carry them: a pass over a tree already taken and already written states the same lines as
/// the pass before it, and that sameness is the step arriving where it belongs rather than the step doing
/// nothing. What a step cannot do is leave a file without a segment -- the segments are what the build
/// reads, so a file this pass emptied is a pass that took the build's own word away.
function spoken(step, ahead) {
  const now = held();
  if (now === null) {
    fail(step, `${step} ran and Cargo.toml, pnpm-workspace.yaml and the landed copy carry no line a step of this chain states, so this pass cannot tell its having run from its not having run`);
  }
  const lost = [...ahead.keys()].filter((head) => !now.has(head));
  if (lost.length > 0) {
    fail(step, `${step} ran and the segments it states read nowhere after it (${lost.join('; ')}), so this pass took the lines the build reads away`);
  }
}

function settle(command) {
  const seamRecordDir = join(targetDir(), SEAM_RUN_RECORD_DIR);
  if (existsSync(seamRecordDir) && readdirSync(seamRecordDir).length > 0) {
    fail(command, `${seamRecordDir} still holds a record, so a wrapper pass left its injection standing`);
  }
}

function bundleStands(step) {
  const dir = bundleDir();
  const held = existsSync(dir) ? readdirSync(dir) : [];
  if (held.length === 0) {
    fail(step, `${dir} holds no installer, so this pass left no product on disk`);
  }
}

async function launch(command) {
  const cli = shell();
  if (!existsSync(cli)) {
    fail(command, `${cli} is not on disk, so this chain has no tauri to start`);
  }
  const binary = wrapperBinary();
  if (!existsSync(binary)) {
    fail(command, `${binary} is not on disk, so this pass would compile with the system compiler`);
  }
  const { path, config } = shellConfig();
  if (path !== rootConfigPath()) {
    fail(command, `the shell face was written to ${path} and this pass hands tauri ${rootConfigPath()}`);
  }
  const carrier = wrapperArguments();
  resolveTheGraph(command);
  let code;
  let error;
  let log;
  try {
    ({ code, error, log } = await LAUNCHERS[command](path, carrier));
  } catch (caught) {
    removeRootConfig();
    throw caught;
  }
  if (code !== 0) {
    removeRootConfig();
    const named = /could not compile `([^`]+)`/.exec(log)?.[1];
    const detail = error ?? (named === undefined ? null : probeCompiler(named, carrier));
    fail(
      command,
      `tauri ${command} exited ${code} over ${config.productName} at ${path}` +
        (detail === null
          ? ', and neither its output nor a rebuild of the crate it named carried an error[...] line'
          : `:\n${detail}`),
    );
  }
  removeRootConfig();
  settle(command);
  if (command === 'build') bundleStands(command);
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

function retireSeamRecords() {
  const dir = join(targetDir(), SEAM_RUN_RECORD_DIR);
  if (!existsSync(dir)) return [];
  const retired = readdirSync(dir).filter((name) => name.endsWith('.json') || name.endsWith('.lock'));
  for (const name of retired) {
    rmSync(join(dir, name), { force: true });
  }
  if (readdirSync(dir).length === 0) {
    rmSync(dir, { recursive: true, force: true });
  }
  return retired;
}

let retirementSwept = false;
function sweepOnce() {
  if (retirementSwept) return;
  retirementSwept = true;
  const retired = retireSeamRecords();
  if (retired.length > 0) {
    process.stdout.write(`[run-chain] retired ${retired.length} seam record(s) under ${targetDir()}\n`);
  }
}
process.on('exit', sweepOnce);

const RECIPES = new Map([
  ['wrapper', wrapper],
  ['take', takeStep],
  ['absorb', absorb],
  ['merge', merge],
  ['mirror', mirrorStep],
  ['strip', stripStep],
  ['deshell', deshellStep],
  ['seam', seam],
  ['patches', patches],
  ['install', install],
  ['frontend', frontend],
  ['dev', dev],
  ['build', build],
]);

let entranceChecked = false;
function entrance() {
  if (entranceChecked) return;
  entranceChecked = true;
  const steps = shapeSteps();
  const named = ENTRANCES.flatMap((name) => chainOrder(name)).filter(
    (step, index, all) => all.indexOf(step) === index,
  );
  const unmatched = steps.filter((step) => !RECIPES.has(step));
  if (unmatched.length !== 0 || named.join('\n') !== steps.join('\n')) {
    fail(
      'entrance',
      `the runner carries recipe(s) for ${[...RECIPES.keys()].join(', ')}, and crates/wiring/shape names the step(s) ` +
        `(${steps.join(', ')}): ${unmatched.join(', ')} answers to no recipe, and a step no recipe answers to is a step ` +
        'the chain would run under another step\'s name',
    );
  }
}

function recipe(step) {
  const held = RECIPES.get(step);
  if (held !== undefined && shapeSteps().includes(step)) return held;
  return undefined;
}

/// The steps whose work stands in lines this repository states: `merge` writes the segments `Cargo.toml`,
/// `pnpm-workspace.yaml` and the landed copy carry, and `frontend` writes the landing those segments read.
/// The other two write no segment at all -- `take` writes the trees themselves, whole and in place, and
/// `absorb` only reads the take against the snapshots it was taken into -- so the lines either leaves are
/// whichever the snapshot already held, and reading one of them as a step that never ran would read the
/// step's own idempotence against it.
const STATED = new Set(['merge', 'frontend']);

async function runStep(name, entranceName) {
  entrance();
  const reading = readingFor(entranceName);
  stated(name);
  guard(name, reading);
  const was = before(name, leavesOf(name).leaves);
  const ahead = STATED.has(name) ? held() : null;
  await recipe(name)();
  for (const project of absorbedProjects()) settleTrees(project.id);
  if (name === 'merge') rmSync(join(targetDir(), 'take'), { recursive: true, force: true });
  stepRan(name, `${name}:${Date.now()}`);
  const changed = landed(name, was);
  const spokenHere = ahead === null ? null : spoken(name, ahead);
  process.stdout.write(
    `[run-chain] ${name}: the pass left ${changed.join(', ')}` + (spokenHere === null ? '\n' : `; it states its lines at ${spokenHere}\n`),
  );
}

export async function runChain(entranceName) {
  const ordered = chainOrder(entranceName);
  for (const name of ordered) {
    await runStep(name, entranceName);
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
    await runStep(requested[0], 'dev');
  } else if (requested.length === 2 && requested[0] === 'step') {
    if (!recipe(requested[1])) {
      process.stderr.write(
        `[run-chain] ${requested[1]} is not a step in the chain (${STEPS.join(', ')})\n`,
      );
      process.exit(2);
    }
    await runStep(requested[1], 'dev');
  } else if (requested.length === 2 && requested[0] === 'land') {
    if (!recipe(requested[1])) {
      process.stderr.write(
        `[run-chain] ${requested[1]} is not a step in the chain (${STEPS.join(', ')})\n`,
      );
      process.exit(2);
    }
    process.stdout.write(`${requested[1]} left ${landed(requested[1], before(requested[1], leavesOf(requested[1]).leaves)).join(', ')}\n`);
  } else {
    process.stderr.write('[run-chain] name one step, or `order dev` / `order build` to list one entrance\n');
    process.exit(2);
  }
}
