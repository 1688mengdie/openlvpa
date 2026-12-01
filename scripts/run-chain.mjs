#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { REPO_ROOT, bundleDir, dirCommands, laidTree, layWebUiBench, plainPath, rootConfigPath, shellConfig, tauriCli } from './desktop-config.mjs';
import {
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  absorbedProjects,
  buildConfigFiles,
  cutCard,
  mirrorRoot,
  packageManifestPath,
  shellFace,
  settleKeys,
  snapshotSections,
} from './absorbed-sources.mjs';
import { chainOrder, shapeSteps } from './chain-order.mjs';
import {
  SEAM_RUN_RECORD_DIR,
  REPOSITORY_ENV,
  beforeOf,
  guardOf,
  held,
  landedOf,
  leavesOf,
  wroteStands,
  reportsOf,
  settleTrees,
  stepRan,
} from './step-guarantees.mjs';
import { buildWrapper, compilerEnvironment, panoramaBinary, resolveGraph, wrapperArguments, wrapperBinary, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { appRoot, hostRoot, probeCompiler, removeRootConfig, runTauriToExit, treeDidNotGrow } from './tauri-run.mjs';
import { shellCrateDirectory, shellCrateRoot } from './desktop-config.mjs';
import { targetDir } from './target-dir.mjs';
import {
  MODULES_DIR,
  PNPM_HOME_DIR,
  PNPM_STORE_DIR,
  STORE_VIRTUAL_DIR,
} from './step-guarantees.mjs';
import { payloadDeclaration, resolutionEnvironment } from './miniapp-entry.mjs';
import { cardWithoutTestTables, excludedCard, restoreTreeCards, treeCards } from './sync-absorbed-frontend.mjs';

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

/// The processes standing under the directory this pass is about to write: Windows holds a directory open for every
/// process whose image or module stands inside it, and a host it holds open is no host to clear. The listing is the
/// reason a clear failed, and nothing here decides whose process any of them is.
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

/// The directory the host stands at is cleared before it is laid again, and a clear that fails is a host this pass
/// cannot write: the reason is the process standing under it, and nothing here may decide which one to end.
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
  const binary = wrapperBinary();
  buildWrapper();
  if (!existsSync(binary)) {
    fail('wrapper', `${binary} stands nowhere, so the edges the trees state in their cards would stand unlifted`);
  }
  settleEdges(binary);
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

/// The one place a step of this file is started, so a run of it carries the root the chain reads a tree from: the
/// wrapper's own environment names it, and a run of `node scripts/run-chain.mjs <step>` reads the tree the pass before
/// it landed rather than the repository's empty root.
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

/// Every card a tree states is put where the copy the launcher reads carries it, and the copy is the host the install
/// laid: a card the strip took out of a tree is a card the host's own workspace card names a member by, so a launcher
/// that starts over a host whose crate has no card watches a path no file stands at.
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

/// The root each tree stands at in the mirror, which is the tree every card a snapshot states is read out of.
function mirrorRoots(projects) {
  return new Map(projects.map((project) => [project.id, mirrorRoot(project)]));
}

function settleStep() {
  step(['settle'], 'settle');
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
  const rows = read('--seams');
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

/// The mark a resolved host lock leaves in the work root: the card and the manifest the host stood at when the lock was
/// written, so a pass over a host those two have not moved under reads the lock already standing there.
const HOST_LOCK_STAMP = 'lvpa-host-lock.stamp';

/// The link kind a resolution of a laid host stands on: a hoisted store is a directory of packages reached through
/// each card's own `node_modules`, so a producer reads the command its card names and the source it imports by the
/// paths those cards state, with no link into a store the repository's own root owns.
const HOISTED = ['--config.node-linker=hoisted'];

/// One host carries one closure: every frontend the trees bring stands as a member of the host the shell face names,
/// so the resolution the trees were merged into is the resolution each of them is read through, and the strip's
/// refusal to leave a card or a workspace file inside a tree is what this step's single reading stands on. The host
/// card is the one the trees' root card answers to, the members are the cards that stand below it, and the keys a
/// bench answers beside its members are the merged workspace's own. The store a hoisted resolution writes is laid at
/// the host's own root, so what a member reads is reached through that root: every card stands directly below it, and
/// its tree's name is what the card's own build reads before the tree's name.
/// This is the one place a card's `packageManager` is stated: a tree carries the pnpm it was published under, the host
/// resolves and builds under the pnpm this repository names, and the step that lays every card runs this pass after
/// the last of them stands, so one field is written once and no pass after this one writes that field again.
function layHost(host, projects) {
  /// The trees beside this one are laid over it: every card of theirs stands below the host, and their Cargo crates reach
  /// the workspace through `workspace = true` as readily as this tree's do, so their edges are the host workspace's own.
  const first = projects[0];
  const stated = { packageManager: JSON.parse(readFileSync(join(REPO_ROOT, TREE_PACKAGE_MANIFEST), 'utf8')).packageManager };
  /// The host card is the shell tree's own card, laid over by the field only our own passes state: that tree's frontend
  /// is the one the shell is built from, so its dependencies are the ones the host resolves, and the trees beside it
  /// state the same names at the same majors from what they were taken as.
  const card = { ...JSON.parse(landingCard(first)), ...stated };
  writeCard(join(host, TREE_PACKAGE_MANIFEST), `${JSON.stringify(card, null, 2)}\n`);
  /// Every card a layer states itself in is written before the workspace is: a member no card stands for is a member
  /// the resolution never sees, and a package one member imports from another resolves nowhere at all.
  for (const project of projects) {
    layLaidCards(host, project);
  }
  const members = cardsOn(host)
    .map(({ at }) => benchMember(host, at))
    .sort()
    .map((where) => `  - ${JSON.stringify(where)}\n`)
    .join('');
  writeCard(join(host, 'pnpm-workspace.yaml'), `packages:\n${members}${benchConfig(first, card, host)}`);
  /// Every build that runs under this host runs under one repository root, and the closure each of them resolves is
  /// the repository's own: the lock the host states is the one this repository keeps, and the frozen pass replays it.
  writeCard(join(host, 'pnpm-lock.yaml'), readFileSync(join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8'));
  /// The card is laid before a member's own card, and it is read again here: the trees beside it state their edges
  /// through paths only the tree they came from answers, and a host card that keeps those paths is a host whose one
  /// workspace resolves an edge no directory holds.
  alignHostWorkspace(host);
  dropForeignShell(host, projects);
}

/// The versions of the types packages a tree's root card pins, which is the reading every member of that tree is
/// built against: a member that pins the same package at another major is read through the root's own, so one tree
/// hands one types face to every card it carries.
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

/// The card a frontend's tree states itself in, read where the merge wrote it in the mirror and lifted by the table the
/// wrapper lands before a build reads a card: the merge writes every card a tree states into the mirror, and the strip
/// leaves every entry the card stands under, so the mirror is the one copy this step reads.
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

/// Where a tree stands inside the host: one host carries one closure, and a hoisted store is read from the root of it,
/// so the tree the shell face names stands at that root and every other tree stands at the place it is read at below
/// the repository root. That place is the one the workspace card and every webview path state, so a build reaches the
/// tree's crate where the card says it is rather than at a second spelling only this step knows.
function benchOf(project) {
  return laidTree(project);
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
/// up is one no card states. A declared frontend root states no card of its own when the snapshot carries
/// none at it, and a root without a card states no spec: only a card that stands on the bench is read.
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
    const surface = beside;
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

/// What pnpm reads at a bench and no card of the tree states once the strip has taken the dependency
/// configuration out of a taken tree. The values are the ones this repository's own `pnpm-workspace.yaml`
/// states, which is the merged workspace the trees were resolved into: it is the one place `allowBuilds` is
/// answered, and a bench reading a second answer would resolve builds the mirror does not. A tree that
/// patches a dependency states it in `patchedDependencies`, which is `pnpm-workspace.yaml`'s key and answers
/// relative to the bench root; one that states a patch file this repository does not carry stops here rather
/// than resolving the series it means to patch.
function benchConfig(project, card, bench) {
  /// The host resolves and builds under the pnpm this pass runs, and pnpm hands the pass to the version a tree pinned
  /// in its own card before it reads anything: that hand-off is refused here, so one pnpm reads one graph over the
  /// whole host and a tree's pin never decides which pnpm resolves the closure. The lock this repository merged is the
  /// one the host replays, and a release-age gate read over a graph resolved on another day refuses entries that graph
  /// already holds: the lockfile is trusted here, and no gate stands between a merged member and its version.
  const lines = ['pmOnFail: ignore', 'trustLockfile: true', 'dangerouslyAllowAllBuilds: true'];
  /// Every package whose build scripts a merged graph carries is allowed to run them: the trees were taken with those
  /// build steps in their own cards, and a host that skipped them would carry a closure whose named native pieces stand
  /// unbuilt. The list is read from the lock the host replays, so it is the graph's own list and not a second one.
  const allow = hostAllowBuilds();
  for (const name of graphBuilds()) allow.set(name, true);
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
/// Every package the lock this host replays states, by the name its card carries: the lock is the one reading of the
/// closure, so the list of packages whose install runs a script is taken from it and from nowhere a second time.
function graphBuilds() {
  const held = new Set();
  const lock = join(REPO_ROOT, 'pnpm-lock.yaml');
  if (!existsSync(lock)) return held;
  for (const line of readFileSync(lock, 'utf8').split(/\r?\n/)) {
    const entry = /^ {2}'?((?:@[^/\s']+\/)?[^/\s'@]+)'?:\s*$/.exec(line);
    if (entry !== null) held.add(entry[1]);
  }
  return held;
}

function hostAllowBuilds() {  const path = join(REPO_ROOT, 'pnpm-workspace.yaml');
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
function writeCard(at, text) {
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, text, 'utf8');
}

/// A tree that stands below the host is laid there from the copy the mirror stands at, which is the source its producers
/// build, and a bench is that copy as the install pass arranges it: the strip keeps every build input the deshell step
/// does not cut, so the tree a producer builds is one the copy already answers for. A workspace file or a dependency
/// directory the tree brings is a closure of its own beside the one the host states, and the host is the one workspace
/// file the whole set of trees resolves through, so neither is laid a second time beside it.
function writeLanded(project, bench) {
  for (const name of [...moduleDirs(bench), ...workspaceFiles(bench)]) {
    rmSync(join(bench, ...name.split('/')), { recursive: true, force: true });
  }
}

/// The workspace files a tree carries at any depth, which name a closure of their own wherever they stand.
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

/// A build input a tree states is read once, here, and every build below reads the copy this map holds: the file is
/// what the build is run from and what a resolver reads out of the directory it stands in, and the key `settleKeys`
/// names it by is taken out of the mirror the build is laid from. So the reading comes from the one copy that is that
/// file: the mirror, which the merge writes and the deshell face cuts, and where every config file is put back as the
/// build pass lays the trees out.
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

/// The files a tree states itself in are read where the merge wrote them and are written back there: a card stands in
/// the mirror, so the mirror is the one face that reads it. A build config file the tree hands the window is read at
/// compile time and the window states it from the repository root, so this chain writes that one file where the tree
/// stood it and nowhere else, and the face that carries it are the keys the merge writes: no root-relative input then
/// points at a tree no build is started from, and no second root holds a copy a build could read instead.
function writeSettledCards(project, sections) {
  const held = sections;
  const settled = mirrorRoot(project);
  const cards = [...held.keys()].filter((name) => name.endsWith(`/${TREE_PACKAGE_MANIFEST}`) || name === TREE_PACKAGE_MANIFEST);
  /// Every card the snapshot states, walked whole: a card names the directory its own commands run in, and a
  /// command stated there is a member's, so a workspace whose cards stop at the root resolves none of its members.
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
  /// A build input reaches the mirror from the segment the snapshot keeps of it, and a build input the snapshot keeps no
  /// segment of stands where the merge wrote it: a file the face carries is a file this pass must not leave unwritten.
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

/// The mirror the install reads is the one the merge wrote, and this pass states the cards the snapshot carries into it
/// before anything is laid from it: the cards are read once here and the reading below is this step's own, so a file
/// this pass wrote has already been read and no file is laid from a second root.
function settleBuildInputs() {
  const projects = absorbedProjects();
  for (const project of projects) {
    const held = snapshotSections(project);
    const settled = mirrorRoot(project);
    writeSettledCards(project, held);
    /// Every key the merge writes is the reading of a card or a build input, so a key the mirror carries nowhere is a
    /// mirror written before that key stood: this pass stops rather than laying a build from a face that is not there.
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

/// A file a tree states as a build input is what this repository builds from, so every tree builds from the one reading
/// the snapshot states: a section the snapshot keeps is written into the mirror as the snapshot keeps it, and a file the
/// snapshot keeps no section for is read off the mirror the merge wrote it into, which is the copy the deshell step cut
/// the face in. The tree's own card is the one section a build input falls back to, so only the card takes that
/// fallback and no other file is written as the card.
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

/// The tarried card the tree's own crate answered with is not the series that crate asks for: every other crate of the
/// tree reaches the window through the same series, and a second series is two crates of one name in one graph. The tree
/// sends one series and the card the mirror carries is the one it sends, but a run whose copy was resolved against the
/// other one leaves that series in the lock, and a card read off that lock states it again.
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

/// One table of a card, read as the keys it states and the lines it states them in.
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

/// The card with one table stated as the lines handed in, every other line standing as it stood.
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

/// The host is a workspace root of its own: its card lists the tree's members at the tree's own relative paths, while
/// the repository's card lists the mirror at the paths the mirror stands at, so the two cards are two member sets and the
/// repository's lock answers a graph the host never reads. The host's lock is resolved here, at the host root, from the
/// card the passes above have settled -- and only when that card or that manifest has moved since the lock standing
/// there was written, so a host the chain has not changed is read through the lock already resolved. The resolution is
/// offline: a series no cache holds is a card this pass cannot answer, and it is named rather than fetched.
function alignHostLock(host) {
  const card = join(host, TREE_MANIFEST);
  if (!existsSync(card)) return;
  const lock = join(host, 'Cargo.lock');
  const stamp = join(targetDir(), HOST_LOCK_STAMP);
  const standing = ['Cargo.lock', TREE_MANIFEST, 'rust-toolchain.toml']
    .map((name) => `${name} ${existsSync(join(host, name)) ? statSync(join(host, name)).mtimeMs : 'absent'}`)
    .join('\n');
  if (existsSync(lock) && existsSync(stamp) && readFileSync(stamp, 'utf8') === standing) {
    process.stdout.write(`[run-chain] install: host lock stands at ${lock} as this pass left it\n`);
    return;
  }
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
  if (!existsSync(lock)) {
    fail('install', `cargo resolved a lock over ${host} and Cargo.lock stands nowhere there, so no graph answers the card at that root: ${words}`);
  }
  /// A warning here names a card cargo could not read whole, and a lock resolved beside it is one this step reports
  /// rather than passes on: the graph the compiler reads is the one this resolution wrote. Three lines are no such card:
  /// the series a package was added at is what a resolution writes for every package it answers, a lint over the
  /// wrapper's own source is a reading of that crate rather than of this graph, and an edge no crate asked for is the
  /// patches step's to report rather than this one's.
  const unanswered = words
    .split(/\r?\n/)
    .filter((line) => line.startsWith('warning:'))
    .filter((line) => !/\(available:/.test(line))
    .filter((line) => !/generated \d+ warning/.test(line))
    .filter((line) => !/is never used|is never read|unused/.test(line))
    .filter((line) => !/patch `.*` was not used in the crate graph/.test(line));
  if (unanswered.length !== 0) {
    fail('install', `cargo resolved the lock over ${host} and reported what the card leaves unanswered: ${unanswered.join('\n')}`);
  }
  writeCard(stamp, standing);
  process.stdout.write(`[run-chain] install: host lock resolved at ${lock}\n`);
}

/// The shell crate is the tree's window, and the window is a tree's own: the other tree's window crate is no member of
/// this workspace, since its edges are stated for the window it was drawn for and the one graph here is the shell's.
/// The card a window crate states is settled beside its own tree, and a member the workspace does not list is a crate
/// whose own card cargo never reads.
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

/// A tree's root card names the entries its own crates reach through `workspace = true`, and the host is one workspace
/// over every tree: a name two trees state at two series resolves at one series there, and the name the second tree
/// reaches is answered by the first tree's entry or by no entry at all. So the host card is the shell tree's card with
/// every `tauri` entry replaced by the entry this repository's root states for that name, and the names no card of the
/// host's own tree states added beside them -- the same merge the root's own card is written by, read off the cards the
/// trees state rather than off the copy the host was laid from. A table that is not the window's is left as the shell
/// tree states it: a patch edge below the host is no series this repository chose.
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

/// The card the host stands on is written from the repository root and the host is not that root: an entry under
/// `[patch.crates-io]` is a path edge, and the one the merge states for the mirror answers at the host root only once the
/// mirror's own span is taken off it. Every edge so stated is re-rooted here rather than dropped, so the graph the host
/// resolves carries the patched crate the tree stated and no series the tree never named.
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

/// The entries the repository's own workspace card states for itself, as the lines it writes them in: a key
/// the root states is the one series that key resolves at wherever a card reaches it through `workspace`.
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
  /// Every card a tree states is put back into the tree as it stands in the mirror before the host is laid from it: the
  /// strip took each card out of the tree, and the deshell face took a crate directory with the card standing in it, so
  /// the host the install copies is a tree whose crate has no card and whose workspace cargo would refuse.
  let restored = 0;
  try {
    restored = restoreTreeCards(projects, mirrorRoots(projects));
  } catch (error) {
    fail('install', error.message);
  }
  process.stdout.write(`[run-chain] install: ${restored} card(s) stand in the trees the host is laid from\n`);
  /// Every card a tree states itself in, and every build input the snapshot keeps a section for, is written into the
  /// mirror as the snapshot keeps it: the snapshot is the reading this repository took the tree by, and a copy the merge
  /// wrote beside it may be the tree's later word for the same file.
  alignSettledInputs(projects);
  for (const project of projects) alignCard(project);
  const shellBench = layWebUiBench();
  const benches = new Map(projects.map((project) => [project.id, benchOf(project)]));
  /// Every file a build of the shell reads as its input is read before the host is laid: a build input is a key
  /// `settleKeys` names, and the merge writes each of them into the mirror, which is the one copy the build reads. A
  /// host whose page reached it without its entry file is a host built from a reading nothing wrote.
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
  /// Every card a tree states itself in is read here, before the host is laid: the config files it names are what the
  /// host is built from.
  const configs = new Map(
    projects.flatMap((project) => settleConfigs(project).map(([name, text]) => [`${project.id}:${name}`, text])),
  );
  mkdirSync(join(targetDir(), PNPM_STORE_DIR), { recursive: true });
  mkdirSync(join(targetDir(), MODULES_DIR), { recursive: true });
  mkdirSync(join(targetDir(), PNPM_HOME_DIR), { recursive: true });
  const environment = resolutionEnvironment();
  /// The host the frontends stand under is the tree's own bench, and every tree reaches that one root: the copy is
  /// the shell frontend's tree as it stands in the mirror, and every other tree is laid beside it inside that same
  /// root, because a hoisted closure read from the root of the host is the one closure all of them resolve through.
  clearHost(shellBench.host);
  rmSync(join(targetDir(), HOST_LOCK_STAMP), { force: true });
  copyTree(shellBench.tree, shellBench.host);
  process.stdout.write(`[run-chain] install: host laid at ${shellBench.host} from ${shellBench.tree}\n`);
  /// The host is laid from a copy, and a copy carries the closure the tree published beside the one this repository
  /// states: a package manager's lock and a workspace file the tree brings are that closure, and the host resolves
  /// through the one graph the repository states, so neither is laid here.
  for (const name of ['Cargo.lock', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']) {
    if (existsSync(join(shellBench.tree, name))) continue;
    rmSync(join(shellBench.host, name), { force: true });
  }
  alignHostWorkspace(shellBench.host);
  process.stdout.write(`[run-chain] install: host card windowed=${readFileSync(join(shellBench.host, TREE_MANIFEST), 'utf8').includes('windows-core = "0.61"')}\n`);  /// The host is built by the one pnpm this repository names, and a tree carries the pnpm it was published under in its
  /// own card: the field is stated at every card after the last of them stands, and the host answers to the repository's
  /// own registry settings, so one pass resolves the whole host under the one pnpm and the one set of settings this
  /// repository states, and no tree's pin reaches a resolution here.
  const stated = { packageManager: JSON.parse(readFileSync(join(REPO_ROOT, TREE_PACKAGE_MANIFEST), 'utf8')).packageManager };
  /// A tree that stands beside the host is laid there from the mirror, and each such tree answers with the card the
  /// merge wrote for it, never with a word this pass states over it.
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
    /// A build input the shell face's own tree states stands at the host root, and the same name stated by another tree
    /// stands inside that tree's own directory: the host root is the one tree's, and a second tree's file of the same
    /// name is read where that tree is read.
    const at = bench === shellBench.host ? join(bench, ...name.split('/')) : join(bench, ...name.split('/'));
    writeCard(at, readFileSync(from, 'utf8'));
  }
  /// The host answers to the repository's own registry settings, and every card below it states the one pnpm this
  /// repository names, so a resolution reads one set of settings and one pnpm. The mirror is written after that field is
  /// stated, so the host is read from a mirror that already carries it.
  writeCard(join(shellBench.host, '.npmrc'), readFileSync(join(REPO_ROOT, '.npmrc'), 'utf8'));
  for (const at of [shellBench.host, ...projects.slice(1).map((project) => benches.get(project.id))]) {
    const card = join(at, TREE_PACKAGE_MANIFEST);
    if (!existsSync(card)) continue;
    writeCard(card, `${JSON.stringify({ ...JSON.parse(readFileSync(card, 'utf8')), ...stated }, null, 2)}\n`);
  }
  layHost(shellBench.host, projects);
  /// The host's card is settled: this pass rewrites it at that place, after every card below it has stood, and no pass
  /// after this one writes it again. The host's rust lock is resolved from that card at the host root, which is where
  /// the repository's card does not reach, and it is resolved here, before the first compiler runs, so the graph the
  /// build reads is the one this step wrote rather than one a later pass is free to resolve anew.
  alignHostLock(hostRoot());
  /// Two cards state one project name across the trees this repository takes, and a resolution whose members part
  /// from the lock stops here rather than writing that lock: the merged graph is what the trees were taken for. The
  /// host is a directory the trees were laid into rather than a workspace card, so the pass that writes the closure is
  /// the one the link kind it hands the trees states, and it reads the trees' own lock as far as it reaches.
  /// The host is the one workspace root the whole set of trees resolves through, so its closure is resolved from the
  /// lock this repository keeps, written back to that same file, and then replayed frozen: a host that wrote a lock of
  /// its own would be a second reading of one graph, and one closure is one lock.
  const lock = join(REPO_ROOT, 'pnpm-lock.yaml');
  run(pnpmCommand(), [...HOISTED, '-C', shellBench.host, 'install', '--lockfile-only'], 'install', environment);
  writeCard(lock, readFileSync(join(shellBench.host, 'pnpm-lock.yaml'), 'utf8'));
  run(pnpmCommand(), [...HOISTED, '-C', shellBench.host, 'install', '--frozen-lockfile'], 'install', environment);
  const commands = executablePath([shellBench.host], environment);
  /// One host carries every tree, so a layer a tree carries is read there: the directory an entry names is one place
  /// inside the host, and the entry is produced once, from the tree whose files stand at that place.
  let produced = 0;
  for (const artifact of RELEASE_ARTIFACTS) {
    const built = join(shellBench.host, ...artifact.directory.split('/'));
    if (!existsSync(built)) continue;
    const project = projects.find((entry) => existsSync(join(mirrorRoot(entry), ...artifact.directory.split('/'))));
    if (project === undefined) continue;
    const card = JSON.parse(landingCard(project));
    layLaidCards(shellBench.host, project);
    /// A layer is produced once the producer leaves what it produces: a producer that left the layer already, in this
    /// host, for this same source, is the pass that made it, and running it twice over one host reads nothing new.
    if (!existsSync(join(built, ...artifact.produces.split('/')))) {
      buildArtifact(artifact, built, card, commands);
    }
    verifyProduced(artifact, built);
    produced += 1;
  }
  const missing = RELEASE_ARTIFACTS.filter(
    (artifact) => !existsSync(join(shellBench.host, ...artifact.directory.split('/'))),
  );
  if (missing.length > 0) {
    fail('install', `${missing.map((artifact) => artifact.name).join(', ')} stands in no tree this repository takes, so the layer it carries stands produced nowhere`);
  }
  if (produced !== RELEASE_ARTIFACTS.length) {
    fail('install', `${produced} of ${RELEASE_ARTIFACTS.length} layers were produced, and every one of them is read by a shell`);
  }
  if (!existsSync(join(shellBench.host, 'node_modules'))) {
    fail('install', `${shellBench.host} carries no node_modules after the frozen install, and its frontends read their commands through that directory`);
  }
  buildShell(shellBench, commands);
  const left = treeDidNotGrow();
  if (left.length > 0) {
    fail(
      'install',
      `${left.join(', ')} stands inside an absorbed tree and stood nowhere before this pass: this step resolves the dependency on ` +
        `the host ${shellBench.host} and lays none of it in the tree`,
    );
  }
}

/// A card a layer's build starts from is laid beside the layer from the mirror the cards stand in: the merge writes every
/// card a tree states into its mirror and the strip leaves each of them there, so a prelude that runs in a directory
/// whose card the tree states reads that card out of the copy the mirror answers at.
function layLaidCards(host, project) {
  const laid = mirrorRoot(project);
  for (const where of cardsIn(laid)) {
    const at = join(host, ...where.split('/'));
    if (existsSync(at)) continue;
    writeCard(at, readFileSync(join(laid, ...where.split('/')), 'utf8'));
  }
}

/// The cards a tree's mirror carries, at every depth: a package states itself in one file, so the card a build reads is
/// that file as the mirror answers for it.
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
/// The edges a tree states in a card of its own are landed before a graph is read, and the reading goes down the way the
/// build goes down: `cargo metadata` reads the edges every card states, a feature-gated edge among them, and a reading
/// taken without the features leaves that edge out of the graph the build then resolves. The edges are put back by the
/// pass that landed them before it returns, so no reading is made over cards this chain wrote.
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
  const records = existsSync(seamRecordDir)
    ? readdirSync(seamRecordDir).filter((name) => name.endsWith('.json'))
    : [];
  if (records.length > 0) {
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
  /// The copy the launcher reads is the host the install laid, and the strip took a card out of it when it took the
  /// copy: a crate's card is the card the host's own workspace card names it as a member by, so the cards stand in that
  /// copy before tauri reads the crate the shell face names.
  try {
    standLaidCards(absorbedProjects());
  } catch (error) {
    fail(command, error.message);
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
          ? `, and neither its output nor a rebuild of the crate it named carried an error[...] line:\n${log.split(/\r?\n/).filter((line) => line.trim() !== '').slice(-40).join('\n')}`
          : `:\n${detail}`),
    );
  }
  removeRootConfig();
  retireSeamRecords();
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
  ['settle', settleStep],
  ['patches', patches],
  ['install', install],
  ['frontend', frontend],
  ['dev', dev],
  ['build', build],
]);

let entranceChecked = false;
function entrance(entranceName) {
  if (entranceChecked) return;
  entranceChecked = true;
  const named = chainOrder(entranceName);
  const unmatched = named.filter((step) => !RECIPES.has(step));
  if (unmatched.length !== 0) {
    fail(
      'entrance',
      `the runner carries recipe(s) for ${[...RECIPES.keys()].join(', ')}, and crates/wiring/shape names the step(s) ` +
        `${named.join(', ')} of ${entranceName}: ${unmatched.join(', ')} answers to no recipe, and a step no recipe answers ` +
        'to is a step the chain would run under another step\'s name',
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

/// `merge` moves the cards out of the snapshot `settle` left when the take before it already ran the strip, and a
/// run of `settle` no earlier pass left is no run `merge` can move them out of: so `merge` is read in the lines its
/// own step leaves wherever every root it declares before itself is left by the step that declares it.
function statedFrom(name) {
  if (name !== 'merge') return STATED.has(name);
  return leavesOf(name).onDisk.every(([id]) => wroteStands(id).every(([, stands]) => stands !== null));
}

async function runStep(name, entranceName) {
  entrance(entranceName);
  const reading = readingFor(entranceName);
  stated(name);
  guard(name, reading);
  const was = before(name, leavesOf(name).leaves);
  const ahead = statedFrom(name) ? held() : null;
  await recipe(name)();
  for (const project of absorbedProjects()) settleTrees(project.id);
  /// The staging root a step wrote is removed as soon as that step has finished writing it: no step of this chain reads
  /// a tree back out of `take` or `settle`, so nothing stands between the write and the removal, and a copy a run leaves
  /// behind is a copy a later run reads as its own.
  if (name === 'take') rmSync(join(targetDir(), 'take'), { recursive: true, force: true });
  if (name === 'merge') rmSync(join(targetDir(), 'settle'), { recursive: true, force: true });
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
