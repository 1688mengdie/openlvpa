#!/usr/bin/env node

import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT,
  TAKE_DIRECTORY,
  TREE_MANIFEST,
  absorbedProjects,
  buildConfigFiles,
  carriedCardNames,
  crateCardOf,
  crateDirectoryPath,
  declaredPatchFiles,
  installStepFileOf,
  lockPath,
  mechanism,
  mirrorRoot,
  mirrorWorkspaceRoot,
  patchSource,
  productFace,
  rootCardPath,
  shellFace,
  shellFrameDirectories,
  shellIsGivenUp,
  snapshotSections,
  stripRules,
  takeCards,
  takeRoot,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers, patchGroupsOfTable } from './sync-absorbed-members.mjs';
import { syncAbsorbedFrontend } from './sync-absorbed-frontend.mjs';
import { buildWrapper, seamHostCards, wrapperBinary, wrapperCardAt, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { readStringArray } from './toml-lines.mjs';
import { pnpmEnvironment, targetDir, targetPath } from './target-dir.mjs';

const BENCH = 'lvpa-build-bench';

function readJson(at) {
  try {
    return JSON.parse(readFileSync(at, 'utf8'));
  } catch (error) {
    throw new Error(`[sync-upstream] ${at} does not read as JSON (${error.message})`);
  }
}

function run(command, args, cwd, environment) {
  const settled = spawnSync(command, args, {
    cwd,
    env: environment,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (settled.error !== undefined) {
    throw new Error(`[sync-upstream] ${command} does not come up (${settled.error.message})`);
  }
  return settled;
}

function copyTree(from, to) {
  cpSync(from, to, { recursive: true, verbatimSymlinks: true });
}

export function landTree(project) {
  const at = takeRoot(project);
  if (existsSync(at)) {
    console.log(`[sync-upstream] ${project.id}: ${at} stands from an earlier run and is taken again whole, so nothing it carries reaches the merge`);
  }
  rmSync(at, { recursive: true, force: true });
  mkdirSync(dirname(at), { recursive: true });
  const cloned = run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPO_ROOT);
  carryStatedCards(project, at);
  return at;
}

function carryStatedCards(project, at) {
  if (mechanism(project) === 'python-payload') return;
  const held = takeCards(project);
  for (const [where, section] of carriedLines(project)) {
    if (held.has(where)) continue;
    const place = join(at, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (existsSync(place)) continue;
    mkdirSync(dirname(place), { recursive: true });
    writeFileSync(place, section.text, 'utf8');
  }
}

function carriedLines(project) {
  const carried = new Set(carriedCardNames(project).map((key) => key.split('\u0000')[1]));
  return [...takeCards(project)].filter(([where]) => where.split('/').pop() === TREE_MANIFEST && !carried.has(where));
}

const SERIES_HOME = 'openbitfun';

const LANDED_EDGES = join(dirname(fileURLToPath(import.meta.url)), 'extended-dependencies.json');

function seriesEdges() {
  return readJson(LANDED_EDGES).series.graph.map((row) => row.package);
}

function stripOne(project) {
  const take = takeRoot(project);
  if (!existsSync(take)) throw new Error(`[sync-upstream] ${take} stands nowhere, and the strip acts on the take alone`);
  takeWorkspaceTables(take, mechanism(project));
  takeDeclaredWorkspaceTables(project, take, declaredWorkspaceKeys(project));
  const removed = stripFace(project, take);
  if (removed.length > 0) {
    console.log(`[sync-upstream] ${project.id}: removed ${removed.length} entr(ies) that speak on their own`);
  }
}

function declaredWorkspaceKeys(project) {
  const declared = declaredWorkspaceRows(project);
  if (declared.size === 0) return [];
  const card = join(takeRoot(project), ...crateCardOf(project).split('/').filter((part) => part !== '' && part !== '.'));
  if (!existsSync(card)) return [];
  const keys = [];
  let inTable = false;
  for (const line of readFileSync(card, 'utf8').split('\n')) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (header !== null) {
      inTable = header[1].trim() === 'dependencies';
      continue;
    }
    if (!inTable) continue;
    const key = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line);
    if (key !== null && declared.has(key[1])) keys.push(key[1]);
  }
  return keys;
}

function takeDeclaredWorkspaceTables(project, root, keys) {
  if (keys.length === 0) return;
  const at = join(root, ...crateCardOf(project).split('/').filter((part) => part !== '' && part !== '.'));
  if (!existsSync(at)) return;
  const lines = readFileSync(at, 'utf8').split('\n');
  let inTable = false;
  const kept = [];
  for (const line of lines) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (header !== null) inTable = header[1].trim() === 'dependencies';
    const key = inTable ? /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line) : null;
    if (key === null || !keys.includes(key[1])) kept.push(line);
  }
  const text = kept.join('\n');
  if (text !== lines.join('\n')) writeFileSync(at, text, 'utf8');
}

function declaredWorkspaceRows(project) {
  const held = project?.sync?.workspaceDependencies;
  if (held === undefined || held === null) return new Set();
  if (typeof held !== 'object' || Array.isArray(held)) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` declares \`sync.workspaceDependencies\` as ${JSON.stringify(held)}, ` +
        'which is not an object keyed by the package whose row it states',
    );
  }
  return new Set(Object.keys(held).filter((name) => !name.startsWith('_')));
}

function landSeriesEdges(project, root) {
  if (project.id === SERIES_HOME) return;
  const home = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  const line = new Map(snapshotSections(home));
  for (const where of snapshotSections(project).keys()) {
    const held = join(root, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (!existsSync(held)) continue;
    const stated = line.get(where);
    if (stated === undefined) continue;
    const text = seriesTable(readFileSync(held, 'utf8'), stated.text, seriesEdges());
    if (text !== null) writeFileSync(held, text, 'utf8');
  }
}

function seriesTable(text, home, wanted) {
  const stated = new Map();
  for (const row of home.split('\n')) {
    const key = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(row);
    if (key !== null && wanted.includes(key[1])) stated.set(key[1], key[2].replace(/\s+#[^\n"]*$/, '').trim());
  }
  if (stated.size === 0) return null;
  let inTable = false;
  let changed = false;
  const rows = text.split('\n').map((row) => {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(row);
    if (header !== null) {
      inTable = header[1].trim() === 'workspace.dependencies';
      return row;
    }
    if (!inTable) return row;
    const key = /^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/.exec(row);
    if (key === null) return row;
    const value = stated.get(key[2]);
    if (value === undefined) return row;
    const landed = `${key[1]}${key[2]}${key[3]}${value}`;
    if (landed === row) return row;
    changed = true;
    return landed;
  });
  return changed ? rows.join('\n') : null;
}

function writeDerivedFace(project, tree) {
  const face = shellFace();
  if (face === null) return;
  const at = join(tree, ...shellFrameDirectories(project));
  if (!existsSync(at)) return;
  const stated = readJson(at);
  const window = derivedWindow(face, project, tree);
  writeFileSync(at, `${JSON.stringify({ ...stated, ...window }, null, 2)}\n`, 'utf8');
}

function entriesOf(named) {
  if (Array.isArray(named)) return named.map((value) => [value, undefined]);
  return Object.entries(named);
}

function restated(named, at) {
  return entriesOf(named).map(([source, target]) => [resourceAt(at, source), target]);
}

function resourceAt(at, source) {
  const segments = String(source).split('/');
  if (segments[0] === '' || segments[0] === '.' || segments[0] === '..') return String(source);
  return relative(at, join(REPO_ROOT, ...segments)).split('\\').join('/');
}

function derivedWindow(face, project, tree) {
  const { card } = face;
  const resources = card.bundle?.resources;
  if (resources === undefined) return card;
  return {
    ...card,
    bundle: {
      ...card.bundle,
      resources: Object.fromEntries(restated(resources, resourceRoot(card, tree))),
    },
  };
}

function resourceRoot(card, tree) {
  const [root] = String(Object.keys(card.bundle.resources)[0] ?? '').split('/');
  const declared = absorbedProjects().find((entry) => entry.id === root);
  return join(targetDir(), BENCH, declared === undefined ? root : declared.id);
}

function mirrorTake(project, from) {
  const to = mirrorRoot(project);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(dirname(to), { recursive: true });
  copyTree(from, to);
  mirrorPatchSources(project, to);
  console.log(`[sync-upstream] ${project.id}: ${from} stands mirrored at ${to}, carrying what the strip left`);
}

function mirrorPatchSources(project, to) {
  const carriedRoot = join(REPO_ROOT, 'third_party');
  if (!existsSync(carriedRoot)) return;
  for (const entry of readdirSync(carriedRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const carried = join(carriedRoot, entry.name);
    const laid = join(to, 'third_party', entry.name);
    if (resolve(carried) === resolve(laid) || !existsSync(join(carried, TREE_MANIFEST))) continue;
    rmSync(laid, { recursive: true, force: true });
    mkdirSync(dirname(laid), { recursive: true });
    copyTree(carried, laid);
    console.log(`[sync-upstream] ${project.id}: ${entry.name} stands carried here at third_party/${entry.name}`);
  }
}

function landSeries(projects) {
  for (const project of compiledTrees(projects)) landSeriesEdges(project, mirrorRoot(project));
}

function crateName(project) {
  if (mechanism(project) !== 'cargo-workspace') return null;
  const directory = crateDirectoryPath(project);
  return directory === '' ? null : directory.split('/')[0];
}

function windowFace(project) {
  const shell = productFace(project);
  if (shell.face !== 'Window') return null;
  return { directory: shell.directory.split('/').filter((part) => part !== ''), files: [] };
}

function stripFace(project, root) {
  const face = stripRules(project);
  const crate = crateName(project);
  const window = windowFace(project);
  const frame = shellIsGivenUp(project) ? shellFrameDirectories(project) : [];
  const homes = buildScriptHomes(root);
  const removed = [];
  removed.push(...cutWindowFace(project, root, window));
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const named = `${where}${entry.name}`;
      const depth = where.split('/').filter((part) => part !== '').length;
      const held = crateEntry(project, entry, where, crate)
        || givenUpFrame(entry, where, depth, frame)
        || (entry.isDirectory() && homes.has(`${named}/`));
      if (!held && face.strip(entry, where, root)) {
        rmSync(full, { recursive: true, force: true });
        removed.push(named);
        continue;
      }
      if (entry.isDirectory()) walk(full, `${named}/`);
    }
  };
  walk(root, '');
  return removed;
}

function crateEntry(project, entry, where, crate) {
  if (mechanism(project) === 'cargo-workspace') {
    return entry.name === crate;
  }
  return where === '' && (entry.name === 'src' || entry.name === 'build.rs' || entry.name === TREE_MANIFEST);
}

function givenUpFrame(entry, where, depth, frame) {
  return depth === 0 && frame.includes(entry.name);
}

function buildScriptHomes(root) {
  const homes = new Set();
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = `${where}${entry.name}`;
      if (entry.isDirectory()) {
        walk(join(dir, entry.name), `${named}/`);
        continue;
      }
      if (entry.name !== TREE_MANIFEST) continue;
      const stated = readFileSync(join(dir, entry.name), 'utf8').match(/^\s*build\s*=\s*"([^"]+)"/m);
      if (stated === null) continue;
      const parts = stated[1].split(/[\\/]/).filter((part) => part !== '');
      if (parts.length > 1) homes.add(`${where}${parts.slice(0, -1).join('/')}/`);
    }
  };
  walk(root, '');
  return homes;
}

function cutWindowFace(project, root, window) {
  if (window === null) return [];
  const dir = join(root, ...window.directory);
  if (!existsSync(dir)) return [];
  const removed = [];
  for (const inside of window.files) {
    const at = join(dir, ...inside.split('/').filter((part) => part !== ''));
    rmSync(at, { recursive: true, force: true });
    removed.push(`${window.directory.join('/')}/${inside}`);
  }
  takeWorkspaceTables(dir, mechanism(project));
  return removed;
}

export function takeWorkspaceTables(dir, mechanismOfTree) {
  const card = join(dir, TREE_MANIFEST);
  if (!existsSync(card)) return;
  if (mechanismOfTree !== 'cargo-workspace') return;
  const lines = readFileSync(card, 'utf8').split('\n');
  if (resolve(dir) === resolve(REPO_ROOT)) return;
  const kept = [];
  let inside = false;
  let cut = false;
  for (const line of lines) {
    if (line.startsWith(SNAPSHOT_SEGMENT)) {
      inside = true;
      continue;
    }
    if (line.startsWith(SNAPSHOT_SEGMENT_END)) {
      inside = false;
      continue;
    }
    if (inside) continue;
    if (/^[ \t]*\[/.test(line)) cut = TAKEN_TABLE.test(line);
    if (!cut) kept.push(line);
  }
  const text = kept.join('\n');
  if (text !== lines.join('\n')) writeFileSync(card, text, 'utf8');
}

const TAKEN_TABLE = /^[ \t]*\[(?:workspace\.|profile[.\]]|patch[.\]])/;

const SNAPSHOT_SEGMENT = '# >>> lvpa-snapshot';

const SNAPSHOT_SEGMENT_END = '# <<< lvpa-snapshot';

function patches(projects) {
  const declared = declaredPatchFiles();
  const claimed = new Set();
  const landed = [];
  for (const { name, face, files } of declared) {
    const stated = face?.landed;
    if (typeof stated !== 'string' || !stated.includes(':')) {
      landed.push(`${name}: states no \`landed\`, so it names no place and is read by no step`);
      continue;
    }
    if (files.length === 0) {
      landed.push(`${name}: names no source, so it is read by no step`);
      continue;
    }
    for (const entry of files) {
      const anchored = entry.file.split('/')[0];
      const project = projects.find((one) => one.id === anchored);
      if (project === undefined) {
        landed.push(`${name}: names ${entry.file}, and no declared tree stands at ${anchored}`);
        continue;
      }
      claimed.add(project.id);
      landed.push(applyPatch(name, face, entry, project));
    }
  }
  console.log(
    `[sync-upstream] patches: ${declared.length} declaration(s) stand under patches/, `
      + `landing in ${[...claimed].join(', ') || 'no tree'}`,
  );
  for (const where of landed) console.log(`[sync-upstream] patches: ${where}`);
  return new Set(['patched']);
}

function applyPatch(name, face, entry, project) {
  const where = face.landed.split(':')[0].trim();
  if (where !== 'member') return `${name} lands as ${where} and is not read here`;
  if (entry.replacements.length === 0) return `${name} states no body in ${entry.file} and changes no source`;
  const file = mirrorFile(project, entry.file);
  if (file === null) return `${name} anchors on ${entry.file}, and the mirror carries no such source`;
  const source = readFileSync(file, 'utf8');
  const landed = patchSource(source, { replacements: entry.replacements });
  if (landed.text !== source) writeFileSync(file, landed.text, 'utf8');
  const missed = landed.lost.map((one) => `${JSON.stringify(one.find)} stands ${one.count} times`);
  return missed.length === 0
    ? `${name} lands ${landed.stated} statement(s) in ${entry.file}`
    : `${name} lands part of ${entry.file} and ${missed.join(', ')}`;
}

function mirrorFile(project, stated) {
  const root = mirrorRoot(project);
  const head = stated.split('/')[0];
  if (!existsSync(root) || head !== project.id) return null;
  const file = resolve(join(root, ...stated.split('/').slice(1)));
  const inside = relative(root, file).split('/').join('/');
  if (inside === '' || inside === '..' || inside.startsWith('../') || isAbsolute(inside)) return null;
  return existsSync(file) ? file : null;
}

function takeLocks(project) {
  const root = takeRoot(project);
  const locks = carriedLocks(root).filter((where) => CRATE_LOCK.test(where));
  for (const where of locks) rmSync(join(root, ...where.split('/')), { force: true });
  if (locks.length > 0) {
    console.log(
      `[sync-upstream] ${project.id}: ${locks.length} lock(s) leave the take, and the root resolves the one lock: ${locks.join(', ')}`,
    );
  }
  return locks;
}

const CRATE_LOCK = /(?:^|\/)Cargo\.lock$/u;

function carriedLocks(root) {
  const held = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== '.git' && entry.name !== 'node_modules') walk(join(dir, entry.name), named);
        continue;
      }
      if (LOCK_FILE.test(entry.name)) held.push(named);
    }
  };
  if (existsSync(root)) walk(root, '');
  return held;
}

const LOCK_FILE = /^lock\.ya?ml$|^pnpm-lock\.ya?ml$|^package-lock\.json$|^npm-shrinkwrap\.json$|^yarn\.lock$|^bun\.lockb?$|^Cargo\.lock$/u;

function take(projects) {
  for (const project of projects) landTree(project);
}

function landRootSeries() {
  const home = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  const line = snapshotSections(home).get('Cargo.toml');
  if (line === undefined) return;
  const at = rootCardPath();
  const landed = landedRootSeries(readFileSync(at, 'utf8'), line.text);
  if (landed !== null) writeFileSync(at, landed, 'utf8');
}

function landedRootSeries(text, home) {
  const rows = text.split('\n');
  const open = rows.findIndex((row) => row.trim() === '[workspace.dependencies]');
  if (open === -1) return null;
  const close = rows.findIndex((row, at) => at > open && /^\s*\[/.test(row));
  const end = close === -1 ? rows.length : close;
  const edges = seriesEdges();
  const stated = new Map();
  for (const row of home.split('\n')) {
    const key = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(row);
    if (key !== null && edges.includes(key[1])) stated.set(key[1], key[2].replace(/\s+#[^\n"]*$/, '').trim());
  }
  const written = [...rows];
  let changed = false;
  for (let at = open + 1; at < end; at += 1) {
    const key = /^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/.exec(rows[at]);
    if (key === null) continue;
    const value = stated.get(key[2]);
    if (value === undefined) continue;
    const row = `${key[1]}${key[2]}${key[3]}${value}`;
    if (row === rows[at]) continue;
    written[at] = row;
    changed = true;
  }
  return changed ? written.join('\n') : null;
}

function compiledTrees(projects) {
  return projects.filter((project) => mechanism(project) !== 'python-payload');
}

function landMirror(project) {
  const take = takeRoot(project);
  if (!existsSync(take)) return;
  writeDerivedFace(project, take);
  takeLocks(project);
  stripOne(project);
  mirrorTake(project, take);
}

function writeCards(projects) {
  landSeries(projects);
  syncAbsorbedMembers();
  const card = syncAbsorbedFrontend({ quiet: true });
  console.log(`[sync-upstream] 合成: ${card.packages} frontend member(s) stand in the workspace card this run laid`);
  landRootSeries();
  seamHostCards();
  wrapperCardAt();
}

const APP = 'src/apps/desktop-nsh';

const VENDOR_SCRIPT = 'scripts/sync-nsh-vendor-assets.mjs';

/// The packages a build of this workspace reads are the ones the root card and the mirror it lists resolve to: the frontend
/// below lays them inside the working root, and the artifacts of a link read there as well.
function cargoEnvironment() {
  return { ...wrapperEnvironment(), CARGO_TARGET_DIR: targetDir() };
}

function installWrapper() {
  buildWrapper();
  console.log(`[sync-upstream] wrapper: ${wrapperBinary()} is in place`);
}

/// The one lock the crates resolve out of is `generate-lockfile`'s: it reads the dependency declarations the cards written above
/// state and the edges `patches/` landed beside them, so it stands below both and above every build. It reads the index and asks
/// no package to stand here, which is why no fetch stands above it. The card is read as it stands and the lock stands beside it,
/// and the members are the rows alone, since a row already counts from the directory the card stands in. A member no card answers
/// stops this step by name rather than as a lock resolved over half the workspace.
function cratesLock() {
  const card = rootCardPath();
  const members = readStringArray(readFileSync(card, 'utf8'), 'members', card);
  run('cargo', ['generate-lockfile'], dirname(card), cargoEnvironment());
  const cargo = lockPath();
  if (!existsSync(cargo)) {
    throw new Error(`[sync-upstream] ${card} stands resolved and ${cargo} stands nowhere, so the step below this one reads no lock`);
  }
  const held = (readFileSync(cargo, 'utf8').match(/^\[\[package\]\]/gmu) ?? []).length;
  if (held < members.length) {
    throw new Error(`[sync-upstream] ${cargo} states ${held} package(s) and ${card} lists ${members.length} member(s): a lock under the workspace it resolves is no lock`);
  }
  console.log(`[sync-upstream] lock: ${cargo} stands resolved over the ${members.length} member(s) of ${card}`);
}

/// The frontend the native UI is built from is the app's own sources, which the tree keeps and the root card does not list: nsh
/// resolves the entry out of that app and the packages the renderers are compiled with out of the workspace, and the app stands
/// inside the mirror every other frontend of the same tree stands in. The install lays the packages the root card and the cards
/// its members state, and it stands below the lock, which settled the root card before anything is built from it. It fetches as
/// it lays: nothing the walk below it reads asks a package to stand here before the crates' lock is resolved, and a fetch of its
/// own would be a second, earlier answer to the question this settles.
///
/// The install roots at the workspace the cards were written in, which is the mirror: the members the card lists are a closure
/// one store resolves, so a store laid anywhere else is that closure read against a card that names it from another directory. An
/// app that states no card of its own is no package the store resolves, so it reads the closure from the one install the workspace
/// root lays and no install of its own stands beside that one.
///
/// The patches a member's card declares are applied by the install that resolves the member, and the card that declares them
/// stands at the root this install roots at: a pack the workspace states stays unpatched wherever the install skips the step that
/// applies it, so the install applies them and the pack the build reads is the one the card describes.
function frontend() {
  run('pnpm', ['install'], mirrorWorkspaceRoot(), pnpmEnvironment());
  console.log(`[sync-upstream] frontend: ${APP} reads the closure the card at the mirror root lays`);
  const script = installStepFileOf('openbitfun', VENDOR_SCRIPT);
  run(process.execPath, [script], dirname(dirname(script)), pnpmEnvironment());
  console.log(`[sync-upstream] vendor: ${VENDOR_SCRIPT} wrote every renderer the app cards name`);
}

/// The MiniApp a clean clone ships is landed where the installer carries it, and the host releases that copy into the app
/// directory it reads once the app is installed: what this writes is the copy an installation carries.
function payload() {
  for (const held of syncOpenAlgoFrontend()) {
    console.log(`[sync-upstream] payload: ${held.id} stands landed at ${held.target}, the copy an installer carries`);
  }
}

/// The one step between the two places: what the take laid is stripped and mirrored, the cards of that mirror are written, the
/// wrapper stands built beside them, `patches/` lands on the sources those cards name, and the lock, the frontend closure and the
/// payload close over what those wrote. The order inside this step is a step's own order and hides from no reader: the lock reads
/// the cards and the patches above it and the frontend closure below it, and the payload lands on the sources the patches wrote.
function compose(projects) {
  for (const project of projects) landMirror(project);
  writeCards(projects);
  installWrapper();
  patches(projects);
  cratesLock();
  frontend();
  payload();
}

function dissolve() {
  rmSync(join(targetDir(), TAKE_DIRECTORY), { recursive: true, force: true });
}

export const STEPS = new Map([
  ['取料', (projects) => take(projects)],
  ['合成', (projects) => compose(projects)],
  ['消融', () => dissolve()],
]);

export function runStep(name) {
  const held = STEPS.get(name);
  if (held === undefined) throw new Error(`[sync-upstream] no step stands under the name ${name}: this run stands still`);
  held(absorbedProjects());
  process.stdout.write(`[sync-upstream] ${name}: done\n`);
}
