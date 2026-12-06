#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT,
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  TREE_WORKSPACE_CARD,
  absorbedProjects,
  buildConfigFiles,
  carriedCardNames,
  carriedPatchEdges,
  crateCardOf,
  crateDirectoryPath,
  declaredPatchFiles,
  lockNames,
  mechanism,
  mirrorRoot,
  patchedCrateEdges,
  patchSource,
  productFace,
  shellFace,
  shellFrameDirectories,
  shellIsGivenUp,
  snapshotPath,
  snapshotRunningSections,
  snapshotSections,
  stripRules,
  takeRoot,
  writeSnapshot,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers, patchGroupsOfTable, writeColdStartCard } from './sync-absorbed-members.mjs';
import { syncAbsorbedFrontend, writeFrontendCard } from './sync-absorbed-frontend.mjs';
import { wrapperBinary, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { targetDir } from './target-dir.mjs';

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

/// A card of a workspace the tree states no member list of its own for is the member list the line states for that workspace:
/// a tree that states no card of its crates writes the edges of the crates it carries in one table, and the take lays that
/// table where the line states it here. A card the tree carries is the tree's own and is not written from here. A line whose
/// cards the take carries still stands a card the take states nowhere, and that one is laid the same way.
function carryStatedCards(project, at) {
  /// 快照卡是本仓补写树内缺卡的来源，不是树的承诺面。换锚之后快照尚未按新基线重写时，此处不补，
  /// 让树自己带的卡作数；下一任按新基线重写 `snapshotFile` 之后，补写自然恢复。
  const path = snapshotPath(project);
  if (path === null) return;
  if (!existsSync(path)) {
    console.log(`[sync-upstream] ${project.id}: ${path} stands nowhere, so the cards the tree carries as it lands are laid alone`);
    return;
  }
  const held = snapshotSections(project);
  for (const [where, section] of carriedLines(project)) {
    if (held.has(where)) continue;
    const place = join(at, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (existsSync(place)) continue;
    mkdirSync(dirname(place), { recursive: true });
    writeFileSync(place, section.text, 'utf8');
  }
}

/// The cards the line states below the cards the take carries: a line stands a segment for every card a tree carries, and a
/// segment whose place the take holds no copy of is the line's own statement of that crate, written where it stands.
function carriedLines(project) {
  const carried = new Set(carriedCardNames(project).map((key) => key.split('\u0000')[1]));
  return [...snapshotRunningSections(project)].filter(([where]) => where.split('/').pop() === 'Cargo.toml' && !carried.has(where));
}

const SERIES_EDGES = ['tauri', 'wry', 'webview2-com', 'windows', 'windows-core', 'windows-future'];
const SERIES_HOME = 'openbitfun';

const RECONCILED_EDGES = { 'tauri-plugin-dialog': '2.8.3' };

/// The strip acts on the take and writes the tree it leaves as the copy the mirror carries: the take lands the tree whole, the
/// rules run over that one copy, and the mirror is a copy of what stands after them, so no later step reads a tree the rules
/// have not run over.
function stripOne(project) {
  const take = takeRoot(project);
  if (!existsSync(take)) throw new Error(`[sync-upstream] ${take} stands nowhere, and the strip acts on the take alone`);
  takeWorkspaceTables(take);
  takeDeclaredWorkspaceTables(project, take);
  const removed = stripFace(project, take);
  mirrorTake(project, take);
  if (removed.length > 0) {
    console.log(`[sync-upstream] ${project.id}: removed ${removed.length} entr(ies) that speak on their own`);
  }
}

/// The rows the declaration states for a tree's root table are the rows that table is written from, so each leaves the member
/// card with the table the root adopts: a member card that states an edge of the same crate states one the root table answers
/// as well, and two statements of one edge are the difference this repository settles at the root alone.
function takeDeclaredWorkspaceTables(project, root) {
  const declared = declaredWorkspaceRows(project);
  if (declared.size === 0) return;
  const cards = [crateCardOf(project)];
  for (const where of cards) {
    const at = join(root, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (!existsSync(at)) continue;
    const lines = readFileSync(at, 'utf8').split('\n');
    let inTable = false;
    const kept = [];
    for (const line of lines) {
      const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
      if (header !== null) {
        inTable = header[1].trim() === 'dependencies';
        kept.push(line);
        continue;
      }
      if (!inTable) {
        kept.push(line);
        continue;
      }
      const key = /^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/.exec(line);
      if (key === null) {
        kept.push(line);
        continue;
      }
      if (!declared.has(key[2])) {
        kept.push(line);
        continue;
      }
    }
    const text = kept.join('\n');
    if (text !== lines.join('\n')) writeFileSync(at, text, 'utf8');
  }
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
/// root states that series carries, and a second tree's table states it again, so the take of that tree is written from the
/// series rather than from the table its own card copied.
function landSeriesEdges(project, root) {
  if (project.id === SERIES_HOME) return;
  const home = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  const line = new Map(snapshotRunningSections(home));
  for (const where of snapshotRunningSections(project).keys()) {
    const held = join(root, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (!existsSync(held)) continue;
    const stated = line.get(where);
    if (stated === undefined) continue;
    const text = seriesTable(readFileSync(held, 'utf8'), stated.text, SERIES_EDGES);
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

/// The window card a tree's shell is written from is the one face the take reads, and a declaration that names no shell face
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

/// The mirror is the copy of the tree the strip left: the rules run on the take, and what the later steps read is that copy laid
/// where the whole chain reads it.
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

/// The strip acts on every tree: reaching a Cargo face decides what the lock take and the series edges read, and no compiler
/// reading a tree leaves the faces its baseline carries standing in the mirror.
function strip(projects) {
  for (const project of projects) stripOne(project);
}

/// The series edges are landed on the take, before the take is laid as the mirror: the mirror is then the copy every later step
/// reads, and no step writes the tables of a tree twice.
function landSeries(projects) {
  for (const project of compiledTrees(projects)) landSeriesEdges(project, takeRoot(project));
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
  if (shell.kind !== 'the-window') return null;
  return { directory: shell.directory.split('/').filter((part) => part !== ''), files: [] };
}

function stripFace(project, root) {
  const face = stripRules(project);
  const crate = crateName(project);
  const window = windowFace(project);
  const frame = shellIsGivenUp(project) ? shellFrameDirectories(project) : [];
  const homes = buildScriptHomes(root);
  const removed = [];
  removed.push(...cutWindowFace(project, window));
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const named = `${where}${entry.name}`;
      const depth = where.split('/').filter((part) => part !== '').length;
      const held = crateEntry(project, entry, where, crate)
        || givenUpFrame(entry, where, depth, frame)
        || (entry.isDirectory() && homes.has(`${named}/`));
      if (!held && face.strip(entry, where)) {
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

/// The layer a tree's window stands in leaves the mirror with the files the state names, and its crate card leaves the tables
/// of the workspace root behind: what stays is the crate the root lists as a member.
function cutWindowFace(project, window) {
  if (window === null) return [];
  const dir = join(mirrorRoot(project), ...window.directory);
  if (!existsSync(dir)) return [];
  const removed = [];
  for (const inside of window.files) {
    const at = join(dir, ...inside.split('/').filter((part) => part !== ''));
    rmSync(at, { recursive: true, force: true });
    removed.push(`${window.directory.join('/')}/${inside}`);
  }
  takeWorkspaceTables(dir);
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
export function takeWorkspaceTables(dir) {
  const card = join(dir, TREE_MANIFEST);
  if (!existsSync(card)) return;
  const lines = readFileSync(card, 'utf8').split('\n');
  if (resolve(dir) === resolve(REPO_ROOT) || /^[ \t]*\[workspace\][ \t]*$/m.test(lines.join('\n'))) return;
  const kept = [];
  let inside = false;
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
    if (!/^\s*\[(?:workspace\.|profile[.\]]|patch[.\]])/.test(line)) kept.push(line);
  }
  const text = kept.join('\n');
  if (text !== lines.join('\n')) writeFileSync(card, text, 'utf8');
}

const SNAPSHOT_SEGMENT = '# >>> lvpa-snapshot';

const SNAPSHOT_SEGMENT_END = '# <<< lvpa-snapshot';

function landRootTable(text, edges) {
  const rows = text.split('\n');
  const open = rows.findIndex((row) => row.trim() === '[workspace.dependencies]');
  if (open === -1) return null;
  const close = rows.findIndex((row, at) => at > open && /^\s*\[/.test(row));
  const end = close === -1 ? rows.length : close;
  const written = [...rows];
  let changed = false;
  for (let at = end - 1; at > open; at -= 1) {
    const key = /^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/.exec(rows[at]);
    if (key === null) continue;
    const held = edges.get(key[2]);
    if (held === undefined) continue;
    const line = landEdgeLine(held, rows[at]);
    if (line === null || line === rows[at]) continue;
    written[at] = line;
    changed = true;
  }
  return changed ? written.join('\n') : null;
}

function landEdgeLine(features, held) {
  const stated = held.match(/^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/);
  if (stated === null) return null;
  const [, indent, named, assign, value] = stated;
  const bare = value.replace(/\s+#[^\n"]*$/, '').trim();
  if (!bare.startsWith('{')) return null;
  const landed = `features = [${features.map((name) => JSON.stringify(name)).join(', ')}]`;
  const rest = bare
    .slice(1)
    .replace(/\}\s*(?:#.*)?$/, '')
    .split(',')
    .map((field) => field.trim())
    .filter((field) => field !== '' && !/^version\s*=/.test(field) && !/^features\s*=/.test(field))
    .join(', ');
  return `${indent}${named}${assign}{ ${landed}${rest === '' ? '' : `, ${rest}`} }`;
}

function patches(projects) {
  const declared = declaredPatchFiles();
  const claimed = new Set();
  const landed = [];
  for (const project of projects) {
    const written = carriedEdgeCard(project);
    if (written !== null) landed.push(written);
  }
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
}

/// A patch whose landing is the mirror is applied here: the mirror is the copy every later step reads, so a
/// statement a patch carries stands in the source the compiler is handed and nowhere else. A patch that lands on
/// the copy the frontend chain builds is not read here, and neither is a patch that states no body.
///
/// The body a patch lands is the one the tree states with the patch on it: the merge writes the card a run already carries
/// back from the take before this step reads it, and a copy the last run landed already carries the replacement. Replacing
/// a span that already holds the replacement is a second landing, and one declaration lands once.
function applyPatch(name, face, entry, project) {
  const where = face.landed.split(':')[0].trim();
  if (where !== 'member') return `${name} lands as ${where} and is not read here`;
  if (entry.replacements.length === 0) return `${name} states no body in ${entry.file} and changes no source`;
  const file = mirrorFile(project, entry.file);
  if (file === null) return `${name} anchors on ${entry.file}, and the mirror carries no such source`;
  const source = readFileSync(file, 'utf8');
  const landed = patchSource(source, { replacements: entry.replacements.filter((replacement) => !holds(source, replacement)) });
  if (landed.overlapping) return `${name} names two anchors over one span of ${entry.file}, and the file stands as it is`;
  if (landed.idle) return `${name}: its anchors stand 0 times in ${entry.file}, so the file stands as the tree states it`;
  if (landed.text !== source) writeFileSync(file, landed.text, 'utf8');
  return `${name} lands ${landed.landed} statement(s) in ${entry.file}`;
}

/// The crates `patches/` requires written into the card every later step reads: the root card states the series, and the
/// member card the patch lands its body in reaches it through `workspace = true`.
function carriedEdgeCard(project) {
  const written = [];
  for (const [where, edges] of patchedCrateEdges(project)) {
    const file = mirrorFile(project, `${project.id}/${where}`);
    if (edges.length === 0 || file === null) continue;
    const source = readFileSync(file, 'utf8');
    const text = carriedPatchEdges(source, edges);
    if (text === source) continue;
    writeFileSync(file, text, 'utf8');
    written.push(`${project.id}/${where}`);
  }
  return written.length === 0 ? null : `${written.join(', ')}: the crates patches/ requires stand in the cards they land on`;
}

/// Whether the source already carries the body a replacement states: the span the declaration names stands as the
/// declaration asks it to stand, so the landing this run would make is the one the last run made. A replacement stating
/// how many times its span stands asks for that many standings of the body, and one stating none asks for one.
function holds(source, replacement) {
  const standings = replacement?.occurrences ?? 1;
  return typeof replacement?.find === 'string' && replacement.find !== '' && typeof replacement.replace === 'string'
    && Number.isInteger(standings) && standings > 0
    && source.split(replacement.find).length - 1 === 0
    && source.split(replacement.replace).length - 1 === standings;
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

/// A lock speaks on its own and stands nowhere in the take the strip acts on, and the mirror is a copy of what that leaves: the
/// take lands the tree it cloned, the lock the tree carries leaves that copy, and the root resolves the one lock.
function takeLocks(project) {
  const locks = lockNames(project);
  const root = takeRoot(project);
  for (const where of locks) rmSync(join(root, ...where.split('/')), { force: true });
  if (locks.length > 0) {
    console.log(
      `[sync-upstream] ${project.id}: ${locks.length} lock(s) leave the take, and the root resolves the one lock: ${locks.join(', ')}`,
    );
  }
  return locks;
}

function take(projects) {
  for (const project of projects) {
    landTree(project);
    writeSnapshot(project);
  }
  return { projects };
}

function landAbsorbedMembers() {
  const face = shellFace();
  console.log(
    `[sync-upstream] merge: ${absorbedProjects().map((project) => project.id).join(', ')} speak from the repository root alone, and the shell ` +
      `face ${face === null ? 'stands nowhere, the baseline bringing its own' : `stands at ${face.where}`}`,
  );
  syncAbsorbedMembers({ check: false, frontend: syncAbsorbedFrontend });
  landRootSeries();
}

/// The root tables are written from the cards the take carries, and a card a tree states the edges of the series in carries that
/// tree's line, not the line the root states: the root takes the series from the tree the series stands at once the member
/// table is written, so the one place the version is decided stays the place the table states it.
function landRootSeries() {
  const home = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  const line = snapshotSections(home).get('Cargo.toml');
  if (line === undefined) return;
  const at = join(REPO_ROOT, 'Cargo.toml');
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
  const stated = new Map();
  for (const row of home.split('\n')) {
    const key = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(row);
    if (key !== null && SERIES_EDGES.includes(key[1])) stated.set(key[1], key[2].replace(/\s+#[^\n"]*$/, '').trim());
  }
  const written = [...rows];
  let changed = false;
  for (let at = open + 1; at < end; at += 1) {
    const key = /^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/.exec(rows[at]);
    if (key === null) continue;
    const over = RECONCILED_EDGES[key[2]];
    const value = over === undefined ? stated.get(key[2]) : JSON.stringify(over);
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

/// The face the tree states for itself is written on the take, and the take is the one copy the rules and the series edges act
/// on: the two are written there and the mirror is laid as the copy of what they leave. A copy laid beside the mirror is a
/// second tree the later steps would have to be pointed at, so nothing stands past the mirror but the take the strip runs on,
/// and both are dissolved once the chain has read every one of them.
function absorb(projects) {
  for (const project of projects) {
    const at = takeRoot(project);
    if (!existsSync(at)) continue;
    writeDerivedFace(project, at);
    takeLocks(project);
  }
  landSeries(projects);
  strip(projects);
}

/// One command takes a clone to the formed mirror: the cards stand written from the template a clone carries, the trees are taken,
/// and the merge writes the root tables and hands the edges to the wrapper.
export function coldStart() {
  writeColdStartCard();
  const projects = absorbedProjects();
  take(projects);
  absorb(projects);
  patches(projects);
  merge(projects);
}

/// The cards a tree states stand written where the mirror carries them before the member list is read off them: the take a
/// merge is asked for is the take this run lands, so a tree the mirror does not hold yet is laid here from the take before the
/// cards are read, and a tree already laid stands as it is. A tree already laid is one an earlier step of this chain carried,
/// and the tables its root card states left with the strip that step ran: no card of a member states one, and no card the root
/// reads carries the tables of the workspace again. A card the strip leaves is laid here as the take states it, because a step
/// that reads the cards of a tree reads the ones the tree carries rather than the ones the strip kept.
function merge(projects) {
  for (const project of projects) {
    const at = takeRoot(project);
    if (existsSync(at) && !existsSync(mirrorRoot(project))) mirrorTake(project, at);
    restoreStatedCards(project, at);
  }
  const card = writeFrontendCard();
  console.log(
    `[sync-upstream] merge: ${card.packages} frontend member(s) stand in ${card.written ? 'a card this run wrote' : 'the card this run read'}`,
  );
  landAbsorbedMembers();
  landDependencyFaces();
}

/// The take carries the copy the rules ran on and the mirror carries the copy every later step reads them off, so both stand
/// until the last step that reads either has run: a formation that dissolves the take before a step reads what the rules left
/// leaves that step reading a directory the run deleted.
function dissolve() {
  for (const kept of ['take', 'settle']) rmSync(join(targetDir(), kept), { recursive: true, force: true });
}

/// The tree the rules leave is the copy the mirror carries, and the cards of that tree are read off the take: a card the strip
/// leaves where it stands is the card the take states at that commit, so it is laid where the mirror carries it before any reader
/// reads one. A card the take carries at a place the mirror carries no directory for is the card's own place: the tree states a
/// frontend card below a member the strip names by a pattern, and the mirror stands that member at the one directory the pattern
/// matches, so the card is laid there rather than at the place the pattern is written.
function restoreStatedCards(project, at) {
  if (!existsSync(at)) return;
  for (const where of carriedCardsBelow(at)) {
    for (const laid of [join(mirrorRoot(project), ...where.split('/')), ...matchedCards(project, where)]) {
      if (existsSync(dirname(laid)) === false) continue;
      if (existsSync(laid)) continue;
      writeFileSync(laid, readFileSync(join(at, ...where.split('/'))));
    }
  }
}

/// The places a card the take lays below a member the strip names by a pattern stands at in the mirror: the member is the one
/// directory the pattern matches, and the card follows it there.
function matchedCards(project, where) {
  const parts = where.split('/');
  const pattern = parts.filter((part) => part.includes('*'));
  if (pattern.length !== 1) return [];
  const member = pattern[0].replace(/\/+$/, '');
  const below = member.slice(0, member.indexOf('*')).replace(/\/+$/, '');
  const base = below === '' ? mirrorRoot(project) : join(mirrorRoot(project), ...below.split('/'));
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(base, entry.name, ...parts.slice(parts.indexOf(member) + 1)));
}

const STATED_CARD_NAMES = [TREE_MANIFEST, TREE_PACKAGE_MANIFEST, TREE_WORKSPACE_CARD];
function carriedCardsBelow(root) {
  const cards = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== '.git' && entry.name !== 'node_modules') walk(join(dir, entry.name), named);
        continue;
      }
      if (STATED_CARD_NAMES.includes(entry.name)) cards.push(named);
    }
  };
  walk(root, '');
  return cards;
}

/// The dependency declaration face is part of the code this step forms: the root table and every member card that states the
/// absorbed crates are written here, before any install reads them, rather than left to the compiler-time wrapper to settle
/// over a graph that cannot resolve until they are settled. The wrapper is the one place the edges are read, so the step
/// hands the cards to that binary and goes on from the command it sends.
function landDependencyFaces() {
  const binary = wrapperBinary();
  if (!existsSync(binary)) {
    throw new Error(`[sync-upstream] ${binary} stands nowhere, so the command that lands the edges in a card starts nowhere`);
  }
  const landed = spawnSync(binary, ['--settle-member-edges'], {
    cwd: REPO_ROOT,
    env: wrapperEnvironment(),
    encoding: 'utf8',
  });
  if (landed.error !== undefined) {
    throw new Error(`[sync-upstream] ${binary} does not come up (${landed.error.message})`);
  }
  if (landed.stdout) process.stdout.write(landed.stdout);
  if (landed.stderr) process.stderr.write(landed.stderr);
}

const STEPS = new Map([
  ['cold-start', () => coldStart()],
  ['take', (projects) => take(projects)],
  ['absorb', (projects) => absorb(projects)],
  ['merge', (projects) => merge(projects)],
  ['patches', (projects) => patches(projects)],
  ['dissolve', () => dissolve()],
]);

function runSteps(names) {
  const projects = absorbedProjects();
  for (const name of names) {
    const held = STEPS.get(name);
    if (held === undefined) continue;
    held(projects);
    process.stdout.write(`[sync-upstream] ${name}: done\n`);
  }
}

export function runStep(name) {
  runSteps([name]);
}

const requested = process.argv.slice(2);
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  if (requested.length === 0) runSteps([...STEPS.keys()]);
  else runSteps(requested);
}
