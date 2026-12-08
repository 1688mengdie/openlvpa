#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT,
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  absorbedProjects,
  carriedCardNames,
  crateCardOf,
  crateEntryOf,
  declaredPatchFiles,
  hiddenFromWalk,
  installStepFileOf,
  isDirectoryEntry,
  lockPath,
  mechanism,
  mirrorRoot,
  patchSource,
  productFace,
  rootCardPath,
  shellFace,
  shellFrameDirectories,
  shellIsGivenUp,
  snapshotMemberText,
  snapshotSections,
  takeRoot,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers, patchGroupsOfTable } from './sync-absorbed-members.mjs';
import { syncAbsorbedFrontend } from './sync-absorbed-frontend.mjs';
import { VENDOR_SCRIPT, VENDOR_TREE } from './desktop-dev-build.mjs';
import { buildWrapper, seamHostCards, wrapperBinary, wrapperCardAt } from './install-rustc-wrapper.mjs';
import { syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { readJsonText, readStringArray } from './toml-lines.mjs';
import { spawnSyncCommand, cargoEnvironment, pnpmEnvironment, targetPath } from './target-dir.mjs';

const BENCH = 'lvpa-build-bench';

const CLOSURE_CARD = 'pnpm-workspace.yaml';

const CLOSURE_FORMAT = 'packages:';

function closureCard(paths) {
  return [CLOSURE_CARD, CLOSURE_FORMAT, ...paths.map((path) => `  - ${JSON.stringify(path)}`)].join('\n');
}

function readJson(at) {
  try {
    return readJsonText(readFileSync(at, 'utf8'), at);
  } catch (error) {
    throw new Error(`[sync-upstream] ${at} does not read as JSON (${error.message})`);
  }
}

function run(command, args, cwd, environment) {
  const settled = spawnSyncCommand(command, args, {
    cwd,
    environment,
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
  const held = carriedLines(project);
  for (const [where, section] of carriedTexts(project)) {
    if (held.has(where)) continue;
    const place = join(at, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (existsSync(place)) continue;
    mkdirSync(dirname(place), { recursive: true });
    writeFileSync(place, section.text, 'utf8');
  }
}

function carriedLines(project) {
  return new Set(carriedCardNames(project).map((key) => key.split('\u0000')[1]));
}

function carriedTexts(project) {
  const root = takeRoot(project);
  const carried = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!hiddenFromWalk(project, entry.name)) walk(join(dir, entry.name), named);
        continue;
      }
      if (entry.name !== TREE_MANIFEST || hiddenFromWalk(project, entry.name)) continue;
      carried.push([named, { text: readFileSync(join(dir, entry.name), 'utf8') }]);
    }
  };
  if (existsSync(root)) walk(root, '');
  return carried;
}

const SERIES_HOME = 'openbitfun';

const LANDED_EDGES = join(dirname(fileURLToPath(import.meta.url)), 'extended-dependencies.json');

function seriesEdges() {
  return readJson(LANDED_EDGES).series.graph.map((row) => row.package);
}

function stripOne(project) {
  const mirror = mirrorRoot(project);
  if (!existsSync(mirror)) throw new Error(`[sync-upstream] ${mirror} stands nowhere, and the strip acts on the mirror alone`);
  takeWorkspaceTables(mirror, mechanism(project));
  takeDeclaredWorkspaceTables(project, mirror, declaredWorkspaceTables(project, takeRoot(project)));
  const removed = stripFace(project, mirror);
  if (removed.length > 0) {
    console.log(`[sync-upstream] ${project.id}: removed ${removed.length} entr(ies) that speak on their own`);
  }
}

function declaredWorkspaceTables(project, from) {
  const declared = declaredWorkspaceRows(project);
  if (declared.size === 0) return [];
  const card = declaredWorkspaceCard(project, from, [...declared].join(', '));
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

function declaredWorkspaceCard(project, from, rows) {
  const card = join(from, ...crateCardOf(project).split('/').filter((part) => part !== '' && part !== '.'));
  if (!existsSync(card)) {
    throw new Error(
      `[sync-upstream] ${card} stands nowhere, and the rows ${rows} the declaration states as workspace dependencies are read ` +
        'off that card alone',
    );
  }
  return card;
}

function takeDeclaredWorkspaceTables(project, root, keys) {
  if (keys.length === 0) return;
  const at = declaredWorkspaceCard(project, root, keys.join(', '));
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

function landSeriesEdges(project) {
  if (project.id === SERIES_HOME) return;
  const root = mirrorRoot(project);
  const home = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  const line = new Map(snapshotSections(home));
  const wanted = seriesEdges();
  for (const where of snapshotSections(project).keys()) {
    const held = join(root, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (!existsSync(held)) continue;
    const stated = line.get(where);
    if (stated === undefined) continue;
    const text = seriesTable(readFileSync(held, 'utf8'), seriesState(wanted, [stated.text]), wanted);
    if (text !== null) writeFileSync(held, text, 'utf8');
  }
}

function seriesTable(text, stated, wanted) {
  const live = stated.size === 0 ? seriesState(wanted, [text]) : stated;
  if (live.size === 0) return null;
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
    const value = live.get(key[2]);
    if (value === undefined) return row;
    const landed = `${key[1]}${key[2]}${key[3]}${value}`;
    if (landed === row) return row;
    changed = true;
    return landed;
  });
  return changed ? rows.join('\n') : null;
}

function seriesState(wanted, cards) {
  const stated = new Map();
  for (const card of cards) {
    if (card === undefined || card === '') continue;
    for (const row of card.split('\n')) {
      const key = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(row);
      if (key !== null && wanted.includes(key[1])) stated.set(key[1], key[2].replace(/\s+#[^\n"]*$/, '').trim());
    }
  }
  return stated;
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
  return targetPath(BENCH, declared === undefined ? root : declared.id);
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
  for (const project of compiledTrees(projects)) landSeriesEdges(project);
}

function windowFace(project) {
  const shell = productFace(project);
  if (shell.face !== 'Window') return null;
  return { directory: shell.directory.split('/').filter((part) => part !== ''), files: [] };
}

function stripFace(project, root) {
  const window = windowFace(project);
  const frame = shellIsGivenUp(project) ? shellFrameDirectories(project) : [];
  const homes = buildScriptHomes(root);
  const removed = [];
  removed.push(...cutWindowFace(project, root, window));
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (hiddenFromWalk(project, entry.name)) {
        rmSync(join(dir, entry.name), { recursive: true, force: true });
        removed.push(`${where}${entry.name}`);
        continue;
      }
      if (isDirectoryEntry(entry) && crateEntryOf(project, entry.name, where)) continue;
      if (givenUpFrame(entry, where, where.split('/').filter((part) => part !== '').length, frame)) continue;
      if (entry.isDirectory() && homes.has(`${where}${entry.name}/`)) continue;
      if (entry.isDirectory()) walk(join(dir, entry.name), `${where}${entry.name}/`);
    }
  };
  walk(root, '');
  return removed;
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
  if (!existsSync(dir)) {
    throw new Error(
      `[sync-upstream] ${dir} stands nowhere, and ${project.id} gives up the window standing there: the input files an installer ` +
        'carries of that window are read at no place',
    );
  }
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
  const line = snapshotSections(home).get(TREE_MANIFEST);
  if (line === undefined) return;
  const at = rootCardPath();
  const landed = landedRootSeries(readFileSync(at, 'utf8'), line.text, snapshotMemberText(home));
  if (landed !== null) writeFileSync(at, landed, 'utf8');
}

function landedRootSeries(text, home, node) {
  const rows = text.split('\n');
  const open = rows.findIndex((row) => row.trim() === '[workspace.dependencies]');
  if (open === -1) return null;
  const close = rows.findIndex((row, at) => at > open && /^\s*\[/.test(row));
  const end = close === -1 ? rows.length : close;
  const edges = seriesEdges();
  const stated = seriesState(edges, [home, node]);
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
  mirrorTake(project, take);
  stripOne(project);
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

function installWrapper() {
  buildWrapper();
  console.log(`[sync-upstream] wrapper: ${wrapperBinary()} is in place`);
}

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

function closureRoot(tree) {
  const root = mirrorRoot(tree);
  const card = join(root, TREE_PACKAGE_MANIFEST);
  const heldCard = snapshotSections(tree).get(TREE_PACKAGE_MANIFEST)?.text;
  if (heldCard === undefined) {
    throw new Error(
      `[sync-upstream] ${card} stands written nowhere, and the one install a frontend closure gets reads the members that card ` +
        'states',
    );
  }
  const closure = readJsonText(heldCard, card).workspaces;
  if (!Array.isArray(closure) || closure.length === 0) {
    throw new Error(
      `[sync-upstream] ${card} states no member of the closure its card lays, and the one install a frontend closure gets runs at ` +
        'the root of it',
    );
  }
  writeFileSync(join(root, CLOSURE_CARD), closureCard(closure), 'utf8');
  return root;
}

function frontend(projects) {
  for (const tree of compiledTrees(projects)) {
    const root = closureRoot(tree);
    const installed = run('pnpm', ['install'], root, pnpmEnvironment());
    if (installed.status !== 0) {
      throw new Error(`[sync-upstream] pnpm install leaves with ${installed.status ?? installed.error?.message} at ${root}, and ${APP} reads the closure that install lays`);
    }
    console.log(`[sync-upstream] frontend: ${APP} reads the closure ${join(root, CLOSURE_CARD)} lays`);
  }
  const script = installStepFileOf(VENDOR_TREE, VENDOR_SCRIPT);
  run(process.execPath, [script], dirname(dirname(script)), pnpmEnvironment());
  console.log(`[sync-upstream] vendor: ${VENDOR_SCRIPT} wrote every renderer the app cards name`);
}

function payload() {
  for (const held of syncOpenAlgoFrontend()) {
    console.log(`[sync-upstream] payload: ${held.id} stands landed at ${held.target}, the copy an installer carries`);
  }
}

function compose(projects) {
  for (const project of projects) landMirror(project);
  writeCards(projects);
  installWrapper();
  patches(projects);
  cratesLock();
  frontend(projects);
  payload();
}

function dissolve() {
  rmSync(takeRoot({ id: '' }), { recursive: true, force: true });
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
