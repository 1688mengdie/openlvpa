#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT,
  TREE_MANIFEST,
  absorbedProjects,
  buildConfigFiles,
  carriedCardNames,
  crateCardOf,
  crateDirectoryPath,
  declaredPatchFiles,
  mechanism,
  mirrorRoot,
  patchSource,
  productFace,
  rootCardPath,
  shellFace,
  shellFrameDirectories,
  shellIsGivenUp,
  settleRoot,
  snapshotSections,
  stripRules,
  takeCards,
  takeRoot,
  writeSnapshot,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers, patchGroupsOfTable } from './sync-absorbed-members.mjs';
import { syncAbsorbedFrontend } from './sync-absorbed-frontend.mjs';
import { seamHostCards, wrapperCardAt } from './install-rustc-wrapper.mjs';
import { targetDir, targetPath } from './target-dir.mjs';

const BENCH = 'lvpa-build-bench';

function readJson(at) {
  try {
    return JSON.parse(readFileSync(at, 'utf8'));
  } catch (error) {
    throw new Error(`[sync-upstream] ${at} does not read as JSON (${error.message})`);
  }
}

function run(command, args, cwd) {
  const settled = spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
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

/// A card of a workspace the tree states no member list of its own for is the member list the take states for that workspace:
/// a tree that states no card of its crates writes the edges of the crates it carries in one table, and the take lays that
/// table where the declaration states it here. A card the tree carries is the tree's own and is not written from here.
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

/// The cards the declaration states below the cards the take carries: a declaration stands a segment for every card a tree
/// carries, and a segment whose place the take holds no copy of is the declaration's own statement of that crate, written
/// where it stands.
function carriedLines(project) {
  const carried = new Set(carriedCardNames(project).map((key) => key.split('\u0000')[1]));
  return [...takeCards(project)].filter(([where]) => where.split('/').pop() === TREE_MANIFEST && !carried.has(where));
}

const SERIES_HOME = 'openbitfun';

const LANDED_EDGES = join(dirname(fileURLToPath(import.meta.url)), 'extended-dependencies.json');

/// The edges the root table takes from the tree's card are the series `extended-dependencies.json` states, read off the one
/// table that names them: a second list here is a second statement of which edges the root settles.
function seriesEdges() {
  return readJson(LANDED_EDGES).series.graph.map((row) => row.package);
}

/// The strip acts on the take, which is where the tree lands whole and unmodified: the rules run over that copy before the mirror
/// is laid from it, so the mirror is laid already stripped and no step reads a tree the rules have not run over. The rules run
/// over the take and the mirror is laid from that take, so the one copy every later step reads is the one the rules answered.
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

/// The rows the declaration states for a tree's root table are the rows that table is written from, so the card that states them
/// is the card the keys are read off: the take is the copy this step cuts, and the cut reads the one copy in place and holds that
/// copy's answer, so the keys reach no second reading of the same card.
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

/// The mirror lays under the root table, so the rows that table is written from are the rows no member card states beside it: the
/// member card the mirror carries is written without them, and a card that states an edge of the same crate states one the root
/// table answers as well.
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

/// The packages the declaration states as the root table's rows for one tree: a tree that hands its crate in at the root of a
/// workspace this repository forms states the series of those crates in the table the root writes.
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

/// An edge on one series is read at one table for all the trees on it: a crate of the series takes the version the table whose
/// root states that series carries, and a second tree's table states it again, so the mirror of that tree is written from the
/// series rather than from the table its own card copied.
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

/// The window card a tree's shell is written from is the one face the tree lands with, and a declaration that names no shell face
/// draws no window: the step stands down at this door rather than at each reader of the path, because a path no face states is
/// a path no caller can hold.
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
  const declared = absorbedProjects().find((entry) => entry.root === root);
  return join(targetDir(), BENCH, declared === undefined ? root : declared.id);
}

/// The mirror is the copy of the tree this step stands, laid where the whole chain reads it: the rules run on the mirror itself,
/// and no later step reads a tree that stands anywhere else.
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

/// The series edges are landed on the copy every later step reads, and the strip has run over the take the mirror is laid from
/// before this step reaches it: the mirror is already stripped, and no step writes the tables of a tree twice.
function landSeries(projects) {
  for (const project of compiledTrees(projects)) landSeriesEdges(project, mirrorRoot(project));
}

/// The first step below the tree root that holds the crate the tree hands in: a tree that hands in the crate its own root card
/// states holds that crate at the root itself, so no step below that root carries one. A tree that states one crate hands that
/// crate in without a step of its own: the strip tells that tree by its mechanism, and a step no tree states would hold the
/// sources of a crate at a place the crate does not stand.
function crateName(project) {
  if (mechanism(project) !== 'cargo-workspace') return null;
  const directory = crateDirectoryPath(project);
  return directory === '' ? null : directory.split('/')[0];
}

/// A tree whose window is given up while its shell's directory stays for the crate keeps that directory: the window card
/// standing in it is what the tree gives up, and it is read off the mirror before the strip acts there, so the directory is
/// held where the crate stands and the card and the files of that layer alone leave.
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

/// Whether an entry is one of the crate a tree states for itself: a tree that hands in one crate states it on the card at its
/// root, and every source of that crate stands below that root, so a rule that strips a build root by name does not reach the
/// tree's own crate. A tree that states members of its own card is told by a step below its root alone, which is one name
/// short of the step: the tree's own crate is a step one level below the crate's step.
function crateEntry(project, entry, where, crate) {
  if (mechanism(project) === 'cargo-workspace') {
    return entry.name === crate;
  }
  return where === '' && (entry.name === 'src' || entry.name === 'build.rs' || entry.name === TREE_MANIFEST);
}

/// Whether an entry is the window card layer the shell is given up with: the frame stands at the tree root, and the strip holds
/// it there rather than at each reader of the path, so the directory a frame names is walked as the tree states it.
function givenUpFrame(entry, where, depth, frame) {
  return depth === 0 && frame.includes(entry.name);
}

/// The directories a card of the tree states as the home of the script cargo runs to build its crate: a card that names
/// `build = "build/main.rs"` builds nothing once that directory leaves, and the script is a source the tree carries, so the
/// directory is walked as the tree states it. The card is read off the mirror, which is the copy the strip acts on.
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

/// The layer a tree's window stands in leaves the copy the strip acts on with the files the state names, and its crate card leaves
/// the tables of the workspace root behind: what stays is the crate the root lists as a member.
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

/// A profile or a patch table a tree states beside the crate it hands in is a statement of the workspace that root resolves, and
/// the root carries every one of them itself: a table left on the card of a member is a table cargo reads on no card, so it
/// leaves the card with the layer the window leaves. The member the root lists states neither, and the table the root writes is
/// the one every crate of the graph is built with.
/// A profile is a workspace-wide setting the root card states as it stands, so it leaves with its header. An edge the card
/// patches is a promise the tree inherits, and the root writes it: the member list is read off the card that holds it, and that
/// read re-roots the place it names, so the rows leave here as they stand.
/// The card a tree states for its own workspace keeps every table it states: the tables of that card are the ones the root
/// table is written from. A segment a card states for a second card is no part of the card it stands in, so the headers inside
/// it name no table of this card and leave with the segment.
/// A table is the header and the rows below it, so the two leave or stay together: a header that leaves and a body that stays is
/// a card cargo reads as rows of the table above it.
/// The tables a member card states are the ones the tree its workspace root resolves answers, so the rule reaches the cards of a
/// tree that states its crates as members of its own card and no other: the card of a tree that hands in one crate and the card
/// of a crate this repository keeps are cards the root of no workspace resolves.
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
      const project = projects.find((one) => one.id === anchored || one.root === anchored);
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

/// A patch whose landing is the mirror is applied here: the mirror is the copy every later step reads, so a
/// statement a patch carries stands in the source the compiler is handed and nowhere else. A patch that lands on
/// the copy the frontend chain builds is not read here, and neither is a patch that states no body.
///
/// The body a patch lands is the one the tree states with the patch on it: the merge writes the card a run already carries
/// back from the take before this step reads it, and a copy the last run landed already carries the replacement.
///
/// Every source one declaration names is read here, and the spans of the source are read in one pass: a declaration that
/// states the rewrites of one source in one list states what that source reads as once every rewrite of it has landed.
/// Each anchor lands on its own, at the first place it stands; an anchor that stands nowhere lands nothing and an anchor
/// that stands more than once lands at its first place, and each of those is reported.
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
  if (!existsSync(root) || (head !== project.id && head !== project.root)) return null;
  const file = resolve(join(root, ...stated.split('/').slice(1)));
  const inside = relative(root, file).split('/').join('/');
  if (inside === '' || inside === '..' || inside.startsWith('../') || isAbsolute(inside)) return null;
  return existsSync(file) ? file : null;
}

/// A lock speaks on its own and stands nowhere in the take the mirror is laid from: the take lands the tree it cloned, the lock
/// the tree carries leaves that copy, and the root resolves the one lock. A lock the crates are resolved on is answered here alone —
/// no lock rule answers for one — so every lock of that kind the take carries leaves and no place that roots a card overrules it.
/// The frontend's lock is the one a strip rule answers for, and that rule answers for it wherever it stands.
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

/// Every lock the take carries: `.git` is the version store the take stands on and `node_modules` a directory an install lays,
/// so neither holds a lock of the tree.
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

/// The tree is taken whole again below its own root: the take is emptied and cloned, so nothing a run before it left reaches a
/// later step of this one.
function take(projects) {
  for (const project of projects) landTree(project);
  return null;
}

/// The cards this round's tree states, together with the bodies `patches/` lands in them, stand at the settle root under the
/// places they hold inside the tree, and every later reader of a card reads that copy.
function snapshot(projects) {
  for (const project of projects) writeSnapshot(project);
  return null;
}

/// The root tables are written from the cards the take carries, and a card a tree states the edges of the series in carries that
/// tree's line, not the line the root states: the root takes the series from the tree the series stands at once the member
/// table is written, so the one place the version is decided stays the place the table states it.
function landRootSeries() {
  const home = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  const line = snapshotSections(home).get('Cargo.toml');
  if (line === undefined) return;
  const at = rootCardPath();
  const landed = landedRootSeries(readFileSync(at, 'utf8'), line.text);
  if (landed !== null) writeFileSync(at, landed, 'utf8');
}

/// An edge two trees state over ranges that meet in no version is the one the root settles, and the root settles it alone: the
/// series the tree the table is read from states goes in as it stands, and an edge of that series a second tree states over a
/// range that meets it nowhere is written over by the version both ranges answer.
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

/// The trees this step acts on are the ones that compile: a tree outside the Rust workspace reaches no Cargo face, so the
/// lock take and the series edges speak about it nowhere. The mechanism is read once here, at the door, and every step below
/// is handed a compiling tree by construction.
function compiledTrees(projects) {
  return projects.filter((project) => mechanism(project) !== 'python-payload');
}

/// The face the tree states for itself is written where the tree lands, and the rules act on that copy before the mirror is laid
/// from it: the take is the one copy of the tree at one commit, so the mirror is laid already stripped and no later step reads a
/// tree the rules have not run over. Both the mirror and the settle are dissolved once the chain has read every one of them, and
/// the strip the merge asks for afterwards has no ground left to take.
function absorb(projects) {
  for (const project of projects) {
    const take = takeRoot(project);
    if (!existsSync(take)) continue;
    writeDerivedFace(project, take);
    takeLocks(project);
    stripOne(project);
  }
  for (const project of projects) {
    const take = takeRoot(project);
    if (!existsSync(take)) continue;
    mirrorTake(project, take);
  }
  landSeries(projects);
  return new Set(['mirror']);
}

/// The member tables of the root card, its dependency rows and its patch tables are written by `syncAbsorbedMembers`, and the
/// closure of frontend members with the cards that closure is read off by `syncAbsorbedFrontend`: one writer per card, and this
/// step is the first reader of the root card, so it stands first among the steps that write it.
///
/// The card cargo reads the wrapper off and the cards of the workspace the adapter seams are injected into stand on the mirror
/// this step finds laid, so the three are written here once, below the step that lays the mirror and ahead of the lock.
function merge(projects) {
  syncAbsorbedMembers();
  const card = syncAbsorbedFrontend({ quiet: true });
  console.log(
    `[sync-upstream] merge: ${card.packages} frontend member(s) stand in the workspace card this run laid`,
  );
  landRootSeries();
  seamHostCards();
  wrapperCardAt();
  return new Set(['mirror', 'rootCard', 'attributes', 'pnpmWorkspace', 'pnpmLock']);
}

/// The take carries the tree the chain lands and the mirror carries the copy every later step reads, so both stand until the
/// last step that reads either has run: a formation that dissolves the mirror before a step reads it leaves that step reading a
/// directory the run deleted.
function dissolve() {
  for (const kept of ['take', 'settle']) rmSync(join(targetDir(), kept), { recursive: true, force: true });
}

/// The rules act on the take before the mirror is laid from it, so they run inside the step that lays the mirror and not in a step
/// of their own: nothing below that step reads a tree the rules have not run over.
export const STEPS = new Map([
  ['take', (projects) => take(projects)],
  ['snapshot', (projects) => snapshot(projects)],
  ['absorb', (projects) => absorb(projects)],
  ['merge', (projects) => merge(projects)],
  ['patches', (projects) => patches(projects)],
  ['dissolve', () => dissolve()],
]);

function runSteps(names) {
  const projects = absorbedProjects();
  for (const name of names) {
    const held = STEPS.get(name);
    if (held === undefined) throw new Error(`[sync-upstream] no step stands under the name ${name}: this run stands still`);
    held(projects);
    process.stdout.write(`[sync-upstream] ${name}: done\n`);
  }
}

export function runStep(name) {
  runSteps([name]);
}

const requested = process.argv.slice(2);
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  runSteps(requested.length === 0 ? [...STEPS.keys()] : requested);
}
