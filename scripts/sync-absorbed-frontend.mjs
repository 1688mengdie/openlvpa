#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXCLUDED,
  MEMBER,
  REPO_ROOT,
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  UNLISTED,
  absorbedProjects,
  cutCard,
  frontendCards,
  frontendDestinations,
  frontendMember,
  frontendMembership,
  frontendRoots,
  mechanism,
  mirrorMember,
  mirrorRoot,
  payloadFrontendRoot,
  projectRoot,
  rootCardSettings,
  snapshotSections,
} from './absorbed-sources.mjs';
import { prunedTargets } from './sync-absorbed-members.mjs';
import { PNPM_HOME_DIR, targetPath } from './target-dir.mjs';
import { payloadDeclaration, payloadProject, resolveLanding } from './miniapp-entry.mjs';

const HOST_WORKSPACE = join(REPO_ROOT, 'pnpm-workspace.yaml');
const HOST_LOCK = join(REPO_ROOT, 'pnpm-lock.yaml');
const HOST_MANIFEST = join(REPO_ROOT, 'Cargo.toml');
const DECLARATION = join(REPO_ROOT, 'scripts', 'miniapp-payload.json');
const SENTINEL = '# [upstream-sync]';
const REGION_KEY = 'absorbed frontend packages';
const SETTINGS_KEY = 'absorbed frontend settings';
const WORKSPACE_CARD = 'pnpm-workspace.yaml';
const IMPORTERS_TABLE = 'importers:';
const PACKAGES_TABLE = 'packages:';
const SNAPSHOTS_TABLE = 'snapshots:';
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies'];
const TREE_WORKSPACE_ONLY = new Set(['shamefullyHoist']);

/// The roots a tree's frontend is read at, each as the one this step may carry: a root is the directory its card stands at, and
/// a tree that stands no card there states no packages this step lays out. A root whose membership is `pnpm-closure` is the one
/// whose card the tree must stand: `nsh` compiles an `nsh-app` root and `pnpm` resolves no dependency of it, so it stands no
/// card and the closure is read off the roots the tree states cards for.
function statedRoots(project) {
  const stated = new Set(frontendDirectories(project).values());
  const roots = frontendRoots(project);
  for (const root of roots) {
    if (!stated.has(root) && frontendMembership(project, root) === 'pnpm-closure') {
      console.log(
        `[sync-absorbed-frontend] ${project.id}: ${JSON.stringify(root)} is declared a frontend root and the tree stands no card ` +
          'there, so no package of it is carried',
      );
    }
  }
  return roots.filter((root) => stated.has(root));
}

/// The members a tree lays out for the install: the paths its own workspace card lists, read as the directories they stand for —
/// a pattern names every directory below it that carries a package card, and a pattern that names no directory stands in the card
/// but names no member. A tree that lists none stands no member of its own: every card below it is a package the tree carries
/// rather than one it installs, and the frontend this step carries is the tree's own card alone. A tree's own root stands as a
/// member beside the ones its card lists, because the card at that root names the packages the tree's own scripts resolve: pnpm
/// lays a card's dependencies where an importer stands, and a root that stands none of them lays the tree no package of its own.
/// The root stands in the member list because the packages its card names exist in the install only where an importer declares
/// them: the lock builds every package from an importer, so a root outside the list carries the tree's own scripts no package of
/// its own and leaves the hoist nothing to lift. Every importer of one workspace resolves the same store, so the root stands no
/// copy beside this repository's root.
function workspaceMembers(project) {
  const at = join(mirrorRoot(project), WORKSPACE_CARD);
  if (!existsSync(at)) return null;
  const listed = [];
  if (existsSync(join(mirrorRoot(project), TREE_PACKAGE_MANIFEST))) listed.push('.');
  for (const line of readFileSync(at, 'utf8').split('\n')) {
    const entry = line.trim().match(/^-\s*"([^"]*)"\s*$/);
    if (entry === null) continue;
    const member = entry[1].replace(/\/+$/, '').replace(/^\.\//, '');
    if (!member.includes('*')) {
      listed.push(member);
      continue;
    }
    const base = member.slice(0, member.indexOf('*')).replace(/\/+$/, '');
    const below = base === '' ? mirrorRoot(project) : join(mirrorRoot(project), ...base.split('/'));
    if (!existsSync(below)) continue;
    for (const one of readdirSync(below, { withFileTypes: true })) {
      if (!one.isDirectory()) continue;
      const named = base === '' ? one.name : `${base}/${one.name}`;
      if (existsSync(join(below, one.name, TREE_PACKAGE_MANIFEST))) listed.push(named);
    }
  }
  return listed;
}

/// Whether a directory is one the card of a tree lists: a card names a member's directory either as the path itself or as a
/// pattern of it, and a member stands at no other place.
function listedMember(listed, directory) {
  return listed.some((one) => {
    if (!one.includes('*')) return one === directory;
    const pattern = new RegExp(`^${one.split('*').map((part) => part.replace(/[/\\^$+?.()|[\]{}]/g, '\\$&')).join('[^/]*')}$`);
    return pattern.test(directory);
  });
}

function readManifest(text, where) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(
      `[sync-absorbed-frontend] ${where} is not readable as JSON (${error.message}), so the closure cannot tell which ` +
        'packages that tree names',
    );
  }
}

function workspaceDeps(manifest, where) {
  const names = [];
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [name, spec] of Object.entries(manifest[field] ?? {})) {
      if (typeof spec === 'string' && spec.startsWith('workspace:')) names.push(name);
    }
  }
  return names;
}

function snapshotManifests(project) {
  const byName = new Map();
  for (const [where, section] of frontendCards(project)) {
    const directory = where.includes('/') ? where.slice(0, where.lastIndexOf('/')) : '.';
    const manifest = readManifest(section.text, `${project.id}/${where}`);
    const name = manifest?.name;
    if (typeof name === 'string' && name !== '' && !byName.has(name)) {
      byName.set(name, { directory, manifest, where, text: section.text });
    }
  }
  return byName;
}

/// The directory each frontend card of a tree stands at, keyed by the name that card gives the package: the names are what a
/// `workspace:` specifier resolves against, and the directory is where the card that answers one stands.
function frontendDirectories(project) {
  return new Map([...snapshotManifests(project)].map(([name, entry]) => [name, entry.directory]));
}

/// The root a MiniApp payload is landed from: the tree's own root, which is where the card, the sources and the page of
/// that frontend stand. The declaration names that frontend beside the app it lands, so the frontend followed here is the one
/// the declaration names rather than a root the tree's own cards list.
function miniappRoot(payload) {
  const landing = resolveLanding(payload);
  if (!landing.endsWith(`${payload.appId}`)) {
    throw new Error(
      `[sync-absorbed-frontend] ${DECLARATION} lands ${payload.appId} at ${landing}, and the landing names a MiniApp other ` +
        'than the one that card names',
    );
  }
  const project = absorbedProjects().find((entry) => entry.id === payload.source);
  if (project === undefined) {
    throw new Error(`[sync-absorbed-frontend] ${DECLARATION} names \`source\` as ${JSON.stringify(payload.source)}, and no baseline tree is declared under that id`);
  }
  return mirrorMember(project, payloadFrontendRoot(project));
}

export function treeCards(projects) {
  const cards = new Map();
  for (const project of projects) {
    for (const [where, section] of snapshotSections(project)) {
      const at = join(mirrorRoot(project), ...where.split('/'));
      const stated = where.split('/').pop() === TREE_MANIFEST ? cardBody(section.text) : section.text;
      if (where.split('/').pop() === TREE_PACKAGE_MANIFEST) cards.set(at, { project, where, stated });
      if (where.split('/').pop() === WORKSPACE_CARD) cards.set(at, { project, where, stated });
      if (where.split('/').pop() === TREE_MANIFEST && facesFrontend(project, where)) cards.set(at, { project, where, stated });
    }
  }
  return cards;
}

/// The cards the mirror is laid from are the ones the frontend members of a tree are read against: a directory that only
/// carries a frontend root states no crate, and writing one into the mirror states a crate that tree never read a frontend
/// from.
function facesFrontend(project, where) {
  const directory = where.includes('/') ? where.slice(0, where.lastIndexOf('/')) : '';
  return frontendRoots(project).some((root) => {
    const parts = root.split('/').filter((part) => part !== '' && part !== '.');
    const holds = directory.replace(/\/+$/, '');
    return holds === '' || parts.slice(0, holds.split('/').length).join('/') === holds;
  });
}

/// A card is written once, at the mirror, and the crate the mirror lists is handed to cargo as a member: cargo reads that
/// crate by the place its entry names rather than by the places a card stands below it, so a card below a member's root is no
/// reading cargo opens. Every card the snapshot states for a crate is written here, and no later step writes a card again: a
/// second writing of one file is two readings of one card, and the last writing is the one a build would read.
/// An entry a card carries names a file a crate stands on, and an entry the tree no longer carries leaves the card with the
/// file: a build script, a lib, a bin, an example, a test or a bench named at a path the tree states nowhere is a card no read
/// of it agrees with.
export function restoreTreeCards(projects) {
  let written = 0;
  for (const project of projects) {
    for (const [where, section] of snapshotSections(project)) {
      if (where.split('/').pop() !== TREE_MANIFEST) continue;
      const place = join(mirrorRoot(project), ...where.split('/'));
      const outside = prunedTargets(cardBody(section.text));
      mkdirSync(dirname(place), { recursive: true });
      const held = cutCard(place, cardWithoutTestTables(outside, excludedCard(project, place)));
      if (existsSync(place) && readFileSync(place, 'utf8') === held) continue;
      writeFileSync(place, held, 'utf8');
      written += 1;
    }
  }
  return written;
}

function split(text) {
  return text.replace(/\r\n/g, '\n').split('\n').map((line) => line.replace(/\r$/, ''));
}

/// The lines a snapshot section states at the file it names: the markers that open and close the section name the file the
/// snapshot stands over and stand in no card, so a card written from a section opens on the section's first line of text.
function cardBody(text) {
  const lines = split(text);
  const opened = lines[0] !== undefined && /^\s*#\s*>>>\s*lvpa-snapshot\b/.test(lines[0]);
  const closed = lines.length > 1 && /^\s*#\s*<<<\s*lvpa-snapshot\b/.test(lines[lines.length - 1]);
  if (!opened) return text;
  return lines.slice(1, closed ? -1 : undefined).join('\n');
}

export function excludedCard(project, place) {
  if (project === undefined) return MEMBER;
  const card = join(mirrorRoot(project), TREE_MANIFEST);
  if (!existsSync(card)) return MEMBER;
  const text = readFileSync(card, 'utf8');
  const directory = relative(mirrorRoot(project), place).split(sep).slice(0, -1).join('/');
  const listed = (name) => (text.match(new RegExp(`^${name}\\s*=\\s*\\[([\\s\\S]*?)\\]`, 'm'))?.[1] ?? '')
    .split(/\r?\n/)
    .map((line) => /"([^"]+)"/.exec(line)?.[1])
    .filter((entry) => entry !== undefined)
    .map((entry) => entry.split('\\').join('/'));
  const holds = (entry) => directory === entry || directory.startsWith(`${entry}/`);
  if (listed('exclude').some(holds)) return EXCLUDED;
  return listed('members').some(holds) ? MEMBER : UNLISTED;
}

const TREE_TARGET = /^(test|bench|example|bin)(?:\.(.+))?$/;

const TREE_TARGETS = { test: 'tests/', bench: 'benches/', example: 'examples/', bin: 'src/bin/' };

const CARD_SECTION = /^\s*\[/;

const CARD_TABLE = /^\[{1,2}\s*([^[\]]+?)\s*\]{1,2}$/;

/// A card as the files it stands on leave it: a target table names a file the crate stands on, and a target table whose file the
/// tree carries nowhere stands at no place the compiler reads, so the table leaves the card. A card read against no directory is
/// a card cargo reads at no directory of its own, and it stands as the tree landed it.
function cardWithoutTestTables(stated, directory) {
  if (directory === null) return stated;
  const lines = stated.split(/\r?\n/);
  const gone = new Set();
  for (let at = 0; at < lines.length; at += 1) {
    const named = CARD_TABLE.exec(lines[at].trim());
    const target = named === null ? null : TREE_TARGET.exec(named[1].trim());
    if (target === null) continue;
    const rows = [];
    for (let below = at + 1; below < lines.length && !CARD_SECTION.test(lines[below]); below += 1) rows.push(lines[below].trim());
    const path = rows.map((row) => row.match(/^path\s*=\s*"([^"]*)"/)).find((found) => found !== undefined);
    const name = rows.map((row) => row.match(/^name\s*=\s*"([^"]*)"/)).find((found) => found !== undefined);
    const file = path?.[1] ?? `${TREE_TARGETS[target[1]] ?? ''}${name?.[1].replace(/\./g, '/')}.rs`;
    if (existsSync(join(directory, ...file.split('/')))) continue;
    for (let below = at; below < lines.length && (below === at || !CARD_SECTION.test(lines[below])); below += 1) gone.add(below);
  }
  return lines.filter((line, at) => !gone.has(at)).join('\n');
}

function directedDirectories() {
  const hostText = readFileSync(HOST_MANIFEST, 'utf8');
  const directories = new Set();
  const at = (named) => {
    for (const project of absorbedProjects()) {
      if (named !== project.root && !named.startsWith(`${project.root}/`)) continue;
      return join(mirrorRoot(project), ...named.slice(project.root.length).split('/').filter((part) => part !== ''));
    }
    return join(REPO_ROOT, ...named.split('/'));
  };
  for (const entry of membersOf(hostText)) directories.add(at(entry));
  for (const [, target] of hostText.matchAll(/^\s*[A-Za-z0-9_-]+\s*=\s*\{[^}]*\bpath\s*=\s*"([^"]+)"/gmu)) {
    directories.add(at(target.replace(/\\/g, '/')));
  }
  return directories;
}

function membersOf(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => /^members\s*=\s*\[/.test(line));
  if (start === -1) {
    throw new Error(
      `[sync-absorbed-frontend] ${HOST_MANIFEST} states no \`members\` array, so no directory is named as a member and no crate card ` +
        'is read where the mirror stands',
    );
  }
  const entries = [];
  for (let at = start; at < lines.length; at += 1) {
    const quoted = lines[at].match(/^\s*"([^"]+)"\s*,?\s*$/);
    if (quoted !== null) entries.push(quoted[1]);
    if (at > start && /^\s*\]/.test(lines[at])) break;
  }
  return entries;
}

/// The closure one tree hands in is the members its own workspace card lists, read into the paths the host card states: a member
/// the tree reaches below a directory the host card also states is a part of that entry, and a member it lists anywhere else is
/// an entry of its own. A spec a card resolves through `workspace:` names a member of the same tree rather than a second one, and
/// a tree that lists no member stands no package the install resolves through a card of this repository.
function closureForProject(project, landing) {
  const roots = statedRoots(project);
  if (roots.length === 0) return [];
  const listed = workspaceMembers(project);
  if (listed === null) return [];
  const stated = new Set([...snapshotManifests(project).values()].map((entry) => entry.directory));
  const carried = listed.filter((member) => stated.has(member.replace(/\/+$/, '')));
  return [...new Set(carried)].sort();
}

function byByNameOrDirectory(byName, byDirectory, asked) {
  return byName.get(asked) ?? byDirectory.get(asked);
}

function segment(key = REGION_KEY) {
  return {
    begin: `${SENTINEL} ${key} (generated; do not edit by hand)`,
    end: `${SENTINEL} ${key} end`,
  };
}

function renderRegion(lines, key, rows, anchorPattern) {
  const { begin, end } = segment(key);
  const body = [begin, ...rows, end];
  const kept = [];
  let inside = false;
  for (const line of lines) {
    const bare = line.replace(/\r$/, '');
    if (bare === begin) {
      inside = true;
      continue;
    }
    if (bare === end) {
      inside = false;
      continue;
    }
    if (!inside) kept.push(bare);
  }
  const anchor = kept.findIndex((line) => anchorPattern.test(line));
  if (anchor === -1) return kept.concat(['packages:'], body);
  const head = kept.slice(0, anchor + 1);
  if (/^packages:\s*\[\s*\]\s*$/.test(head[anchor])) head[anchor] = 'packages:';
  return head.concat(body, kept.slice(anchor + 1));
}

function render(paths) {
  const lines = renderRegion([], REGION_KEY, paths.map((path) => `  - ${JSON.stringify(path)}`), /^packages:/);
  return lines.join('\n');
}

/// A setting the tree's card states beside its members is a setting the install reading those members applies, and the card the
/// members stand in carries it: a table of the card that reads the members is written here once, and a card of this repository
/// that states the same table again would answer one setting twice. A setting this repository states of its own stands on the
/// declaration beside the trees, and the card the install reads it from is this one.
function renderSettings(settings) {
  const { begin, end } = segment(SETTINGS_KEY);
  const stated = new Set(settings.map(([key]) => key));
  const own = rootCardSettings().filter(([key]) => !stated.has(key));
  const rows = [];
  for (const [key, value, body, notes] of settings.concat(own.map(([key, value]) => [key, value, [], []]))) {
    rows.push(...notes, value === '' ? `${key}:` : `${key}: ${value}`, ...body);
  }
  return [begin, ...rows, end].join('\n');
}

/// The packages the root of this repository hoists to its top level are the ones the tree's own root card names: that card is
/// what the tree's scripts resolve those packages through, so the names answer for one card and are read off it rather than
/// written down beside the trees. A card the tree stands nowhere names no package, and the row states none.
function rootHoistPattern(project) {
  if (project === undefined) return ['publicHoistPattern', '[]', [], []];
  const at = join(mirrorRoot(project), TREE_PACKAGE_MANIFEST);
  if (!existsSync(at)) return ['publicHoistPattern', '[]', [], []];
  const card = JSON.parse(readFileSync(at, 'utf8'));
  const names = [...new Set(['dependencies', 'devDependencies'].flatMap((field) => Object.keys(card[field] ?? {})))].sort();
  return ['publicHoistPattern', JSON.stringify(names), [], []];
}

/// The settings a card states are the rows of that card its members table does not hold, read as they stand: a table keeps the
/// body written below its name, and a scalar keeps its own row. A row stating a path the tree holds answers from where that path
/// stands, so it stands in the card of the tree and in no card laid out from it. A setting that orders the workspace the card is
/// the card of answers for that workspace alone, and a card laid out from it lays its own members out: the setting is the tree's
/// own and is carried nowhere, because a card of this repository that states it orders a workspace the tree's card never stated.
function workspaceSettings(project, text) {
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''));
  const settings = [];
  for (let at = 0; at < lines.length; at += 1) {
    const named = /^([A-Za-z][A-Za-z0-9]*):(?:\s+(.*))?$/.exec(lines[at]);
    if (named === null || named[1] === 'packages' || TREE_WORKSPACE_ONLY.has(named[1])) continue;
    const notes = [];
    for (let above = at - 1; above >= 0 && /^\s*#/.test(lines[above]); above -= 1) notes.unshift(lines[above]);
    const value = [];
    for (let below = at + 1; below < lines.length && (lines[below].trim() === '' || /^\s/.test(lines[below])); below += 1) {
      value.push(lines[below]);
    }
    at += value.length;
    const body = trimmed(value);
    if (!declaresPaths(project, body)) settings.push([named[1], named[2] ?? '', body, notes]);
  }
  return settings;
}

function declaresPaths(project, body) {
  return body.some((row) => row.split(/:(?:\s|$)/).slice(1).some((stated) => treeHolds(project, stated.trim())));
}

function treeHolds(project, stated) {
  const bare = quoted(stated) ?? stated;
  return bare.includes('/') && existsSync(join(mirrorRoot(project), bare));
}

function quoted(stated) {
  const held = /^"([^"]*)"$/.exec(stated) ?? /^'([^']*)'$/.exec(stated);
  return held === null ? null : held[1];
}

function trimmed(rows) {
  const held = [...rows];
  while (held.length > 0 && held[held.length - 1].trim() === '') held.pop();
  return held;
}

/// The card this repository carries is the one this step lays out, so it is laid out from the trees' cards alone: a card on disk
/// is read for nothing, because a row no tree states is no row of that card.
export function frontendMembers() {
  const carrier = payloadProject(payloadDeclaration());
  const landing = { id: carrier.id, root: miniappRoot(payloadDeclaration()) };
  const collected = [];
  const settings = [];
  let carried = 0;
  for (const project of absorbedProjects()) {
    if (mechanism(project) !== 'cargo-workspace') continue;
    const card = join(mirrorRoot(project), WORKSPACE_CARD);
    if (existsSync(card)) {
      const text = readFileSync(card, 'utf8');
      settings.push(...workspaceSettings(project, text));
    }
    const paths = closureForProject(project, landing);
    if (paths.length === 0) continue;
    carried += 1;
    collected.push(...paths.map((path) => frontendMember(project, path)));
  }
  settings.push(rootHoistPattern(absorbedProjects().find((project) => mechanism(project) === 'cargo-workspace')));
  const unique = [...new Set(collected)].sort();
  const adopted = [...new Set([landing.root, ...frontendRoots(carrier).map((root) => mirrorMember(carrier, root))])];
  const outside = adopted.filter((path) => unique.includes(path));
  if (outside.length > 0) {
    throw new Error(
      `[sync-absorbed-frontend] ${outside.join(', ')} is reached from a frontend root of ${landing.id} and is also a root the ` +
        'one frontend closure carries, and one root is resolved by one set of packages',
    );
  }
  const nextText = [render(unique), renderSettings(settings)].join('\n\n');
  return { nextText, unique, carrier, carried };
}

/// The workspace card is the one this chain states, and it is written before anything reads the closure it lays out: the lock
/// is resolved over the members the card lists, so the card is settled first and the install is the step that resolves one.
export function writeFrontendCard() {
  const { nextText, unique } = frontendMembers();
  const written = !existsSync(HOST_WORKSPACE) || readFileSync(HOST_WORKSPACE, 'utf8') !== nextText;
  writeFileSync(HOST_WORKSPACE, nextText, 'utf8');
  return { packages: unique.length, written };
}

function statedPaths(hostText) {
  const lines = hostText.split('\n').map((line) => line.replace(/\r$/, ''));
  const start = lines.indexOf(segment().begin);
  const stop = lines.indexOf(segment().end);
  if (start === -1 || stop <= start) return [];
  const held = [];
  for (const line of lines.slice(start + 1, stop)) {
    const quoted = line.trim().match(/^-\s*"([^"]+)"$/);
    if (quoted !== null) held.push(quoted[1]);
  }
  return held;
}

/// The card that holds the members of one absorbed tree is written against the tree it holds: its entries are the tree's
/// paths below the root that tree is laid at, so the card of a tree in the mirror names nothing of where it came from. A
/// member that stands outside that root belongs to another tree's card, and the answer is that it stands none of this
/// card's entries.
function belowRoot(path, project) {
  const under = mirrorMember(project, '').split('/').filter((part) => part !== '' && part !== '.');
  const parts = path.split('/').filter((part) => part !== '' && part !== '.');
  if (under.some((part, at) => parts[at] !== part)) return null;
  return parts.slice(under.length).join('/');
}

function importerSpan(lines) {
  const start = lines.findIndex((line) => line.trim() === IMPORTERS_TABLE);
  if (start === -1) {
    throw new Error(
      `[sync-absorbed-frontend] ${HOST_LOCK} carries no ${IMPORTERS_TABLE} table, and the keys this pass writes are the entry each ` +
        'frontend member is read at',
    );
  }
  const stop = lines.findIndex((line, at) => at > start && line.trim() === PACKAGES_TABLE);
  if (stop === -1) {
    throw new Error(
      `[sync-absorbed-frontend] ${HOST_LOCK} states ${IMPORTERS_TABLE} and no ${PACKAGES_TABLE} after it, so where the importer ` +
        'entries end stands nowhere',
    );
  }
  return { start, stop };
}

/// The lines one table of the lock holds, counted from its own name down to the name that opens the next one: a name the
/// lock opens a table with stands at no indentation and a blank line carries none either, so a blank line inside a table
/// closes nothing, and a line of a table is one indented below the name the last table opened.
function linesOfTable(lines, table) {
  const held = [];
  let inside = false;
  for (const line of lines) {
    if (!line.startsWith(' ')) {
      if (line.trim() !== '') inside = line === table;
      continue;
    }
    if (inside) held.push(line);
  }
  return held;
}

function lockKey(path) {
  const keys = path.split('/').filter((part) => part !== '' && part !== '.');
  return keys.length === 0 ? '.' : keys.join('/');
}

const LOCK_KEY = /^ {2}("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s#:][^:]*?):(?: |$)/u;

function keyOf(line) {
  const stated = LOCK_KEY.exec(line);
  if (stated === null) return null;
  if (stated[1].startsWith('"')) return JSON.parse(stated[1]);
  if (stated[1].startsWith("'")) return stated[1].slice(1, -1);
  return stated[1];
}

function lockName(path) {
  return whereName(path);
}

/// The name each card and each entry of the lock is written under: a name the lock prints bare is written bare, because the
/// quote around a key states nothing a lock reads, and a name with any other character in it is written between single quotes.
function quote(name) {
  return /^[A-Za-z0-9_][\w.\-]*$/u.test(name) ? name : `'${name}'`;
}

/// The place one importer of the lock stands at, written the way the lock prints a place: an importer that states its name
/// bare is read from that name, and a place standing under an entry whose name a lock would read only between quotes is quoted
/// whole, because a place that reads back as a name split at a colon is no place at all.
function whereName(path) {
  const head = path.split('/')[0];
  const raw = head.startsWith('"') ? JSON.parse(head) : head.startsWith("'") ? head.slice(1, -1) : head;
  return (raw.startsWith('@') || raw.includes(':')) ? JSON.stringify(path) : path;
}

const WORKSPACE_SPEC = /^workspace:(\^|~|\*|)(.*)$/u;

/// The relative link a member's node_modules entry carries to another member: counted from the directory of the member the
/// link stands in, which is where the link is read, down to the directory that member's card stands at, not to the places
/// this pass happens to write them from. Both ends are places the workspace card states, so a link and the importer it
/// stands in count the same places the install counts when it lays the workspace out.
function memberLink(from, to) {
  return relative(join(REPO_ROOT, ...from.split('/')), join(REPO_ROOT, ...to.split('/'))).split(sep).join('/');
}

/// The name a link inside a tree points at, read off the specifier that states it: a `workspace:` specifier that names a
/// member states that member's name, and one that states only a range links the member the declaring card's own name stands for.
function linkedName(specifier) {
  const spec = workspaceSpec(specifier);
  return spec === null || spec.rest === '' || spec.rest === '*' ? null : quote(spec.rest);
}

function workspaceSpec(specifier) {
  if (typeof specifier !== 'string') return null;
  const found = WORKSPACE_SPEC.exec(specifier);
  return found === null ? null : { range: found[1], rest: found[2] };
}

/// The releases the lock states of one package, each read off the key that states it: the `packages` table is the one the
/// versions are read from, because a package the lock lays out stands there, and the `snapshots` table states the same
/// releases again as the readings its peers give. What one release is written at is decided by `resolvedReading()`.
function resolvedVersions(lines) {
  const stated = new Map();
  for (const line of linesOfTable(lines, PACKAGES_TABLE)) {
    const named = namedBy(line);
    if (named === null || !RELEASE.test(named.version)) continue;
    const name = quote(named.name);
    const held = stated.get(name) ?? [];
    if (!held.includes(named.version)) held.push(named.version);
    stated.set(name, held);
  }
  return stated;
}

const RELEASE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

/// The release a reading of the lock states, read down to the version it names: a reading closes over its peers after the
/// first `(` that follows the release, and a peer of a peer nests further sets inside that one, so the release is what stands
/// before that first `(` and never before the last.
function bareVersion(one) {
  const opens = one.indexOf('(');
  return opens <= 0 ? one : one.slice(0, opens);
}

/// The name and the version one key of the lock states, read off the key as the lock prints it: a quoted key is read back
/// through its quotes and a bare one stands as it is, the name is what stands before the `@` that opens the version, and the
/// version is what that `@` opens, up to the peer set the key states after its release.
function namedBy(line) {
  const key = keyOf(line);
  if (key === null) return null;
  const printed = line.match(LOCK_KEY)[1];
  const opens = key.indexOf('@', key.startsWith('@') ? 1 : 0);
  if (opens <= 0) return null;
  const stated = key.slice(opens + 1);
  const peers = stated.indexOf('(');
  const version = peers === -1 ? stated : stated.slice(0, peers);
  return { printed, name: key.slice(0, opens), version, reading: stated };
}

/// The reads the lock states of each package, each off the key that states it, the `packages` table apart from the
/// `snapshots` table: a key of either names the package before the `@` that opens its version, and what stands after that
/// `@` is the reading it states. A row of the importers is written at one of these readings and at nothing else, because an
/// install resolves a row against the keys the lock carries and finds none for a reading the lock never stated.
function resolutionsAt(lines) {
  const stated = new Map();
  for (const [table, held] of [['packages', linesOfTable(lines, PACKAGES_TABLE)], ['snapshots', linesOfTable(lines, SNAPSHOTS_TABLE)]]) {
    for (const line of held) {
      const named = namedBy(line);
      if (named === null || !RELEASE.test(named.version)) continue;
      const reads = stated.get(quote(named.name)) ?? { packages: [], snapshots: [] };
      if (!reads[table].includes(named.reading)) reads[table].push(named.reading);
      stated.set(quote(named.name), reads);
    }
  }
  return { keys: (name) => stated.get(name) ?? { packages: [], snapshots: [] } };
}

/// The reading a row of the importers is written at, out of the readings the lock states for one package: a row names a
/// release, and the reading is the key of that release as the lock prints it — the `snapshots` key of that release where the
/// table states one, because a release laid out with its peers is resolved through that key, and the `packages` key of it
/// where the snapshots state none, because that release carries no peer set and its key stands in `packages` alone. A
/// release neither table states is no reading a row is written at.
function resolvedReading(held, release) {
  const bare = bareVersion(release);
  const inSnapshots = held.snapshots.find((one) => bareVersion(one) === bare);
  if (inSnapshots !== undefined) return inSnapshots;
  return held.packages.find((one) => bareVersion(one) === bare);
}

/// The first version a `^` or a `~` range does not reach: a tilde takes every release below the next of the two numbers the
/// range states, on a major the caret takes every release below the next major, and on a zero major every release below the
/// next of the two numbers it states.
function upper(op, version) {
  const [core] = version.split('+')[0].split(/-(?=[0-9A-Za-z])/u);
  const [major, minor, patch] = core.split('.').map(Number);
  if (op === '~') return `${major}.${minor + 1}.0`;
  if (major > 0) return `${major + 1}.0.0`;
  if (minor > 0) return `0.${minor + 1}.0`;
  return `0.0.${patch + 1}`;
}

const STATED_RANGE = /^(?<op>\^|~|>=|<=|>|<|=)?\s*v?(?<version>\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/u;

/// The releases of one name a card's range takes, in the order a range names them: the release the range states stands
/// first where the lock holds it, and every later release the same range reaches follows — a caret on a zero major reaches
/// only below the next of the two numbers the range states, the way npm reads one.
function takenVersions(op, version, releases) {
  const named = releases.filter((held) => bareVersion(held) === version);
  const bound = upper(op ?? '^', version);
  const later = releases.filter((held) => {
    const release = bareVersion(held);
    return compare(release, version) > 0 && compare(release, bound) < 0;
  });
  return [...named, ...later];
}

/// One version in the order a package manager reads versions: each of the three numbers in turn, and a version that states
/// what stands after a hyphen below the same numbers without one and above the numbers below it.
function compare(one, other) {
  const [oneCore, onePre] = one.split('+')[0].split(/-(?=[0-9A-Za-z])/u);
  const [otherCore, otherPre] = other.split('+')[0].split(/-(?=[0-9A-Za-z])/u);
  const mine = oneCore.split('.').map(Number);
  const theirs = otherCore.split('.').map(Number);
  for (let at = 0; at < 3; at += 1) {
    if (mine[at] !== theirs[at]) return mine[at] < theirs[at] ? -1 : 1;
  }
  if (onePre === undefined && otherPre === undefined) return 0;
  if (onePre === undefined) return 1;
  if (otherPre === undefined) return -1;
  const minePre = onePre.split('.');
  const theirsPre = otherPre.split('.');
  for (let at = 0; at < Math.max(minePre.length, theirsPre.length); at += 1) {
    if (minePre[at] === undefined) return -1;
    if (theirsPre[at] === undefined) return 1;
    const left = /^\d+$/u.test(minePre[at]) ? Number(minePre[at]) : null;
    const right = /^\d+$/u.test(theirsPre[at]) ? Number(theirsPre[at]) : null;
    if (left !== null && right !== null) {
      if (left !== right) return left < right ? -1 : 1;
      continue;
    }
    if (left !== null) return -1;
    if (right !== null) return 1;
    if (minePre[at] !== theirsPre[at]) return minePre[at] < theirsPre[at] ? -1 : 1;
  }
  return 0;
}

/// The rows of one importer, written against the card that importer stands on and against the versions the lock resolves:
/// which member a `workspace:` specifier links to, and what version a dependency is read at. The repository root is an
/// importer like any other, and its card is the one at the root of this repository. A card states a range, and a range is a
/// version the card names with a caret, a tilde or a comparison — the version the range names is what that dependency is
/// waited at, and where the lock states a `packages` key at that release the row is written at the read that key states,
/// peers and all, because that key is the one an install resolves a row of the importers against. Where the lock carries no
/// key of the release the range names but carries one of a later release the very range takes, that later release is the
/// reading of the same range and the row is written at it: npm reads `^18.3.1` as `18.3.1` up to the version below the next
/// of the two numbers the range states, and the row states the release the lock reaches rather than the number the range
/// opens at. A range no release the lock states falls within is written as the range itself, and reported, because no
/// reading the lock holds is one this range asks for. A specifier that is a version without a caret, a tilde or a comparison
/// is read the same way: the version is the row where the lock carries it, and its read where the lock carries one, because
/// a card naming a release names exactly that reading. The importer stands at the place the card stands at, which is the
/// entry the workspace card lists for it: the lock states no place of its own, because the install reads the card and finds
/// the importer the card's entry names.
function importerRows(where, nameOfWhere, roots, resolved, keysOf, dropped) {
  const at = where === '.'
    ? join(REPO_ROOT, TREE_PACKAGE_MANIFEST)
    : join(REPO_ROOT, ...where.split('/'), TREE_PACKAGE_MANIFEST);
  const printed = lockName(where);
  if (!existsSync(at)) {
    throw new Error(
      `[sync-absorbed-frontend] ${where} stands in ${HOST_WORKSPACE} and carries no ${TREE_PACKAGE_MANIFEST}${where === '.'
        ? ' at the root of this repository'
        : ' in the mirror'}, so no entry stands where that importer is read`,
    );
  }
  const declared = JSON.parse(readFileSync(at, 'utf8'));
  const rows = [];
  for (const dependency of DEPENDENCY_FIELDS) {
    const entriesOfField = Object.entries(declared[dependency] ?? {});
    if (entriesOfField.length === 0) continue;
    const kept = new Map();
    for (const [name, specifier] of entriesOfField) {
      const target = workspaceSpec(specifier) === null ? undefined : nameOfWhere.get(quote(name));
      if (target !== undefined) {
        kept.set(quote(name), [specifier, `link:${memberLink(where, target)}`]);
        continue;
      }
      const stated = resolved.get(quote(name)) ?? [];
      const range = STATED_RANGE.exec(specifier.trim());
      const statedAt = range === null ? specifier.trim() : range.groups.version;
      const taken = range === null ? [] : takenVersions(range.groups.op, range.groups.version, stated);
      const read = taken.length === 0 ? undefined : resolvedReading(keysOf.keys(quote(name)), taken[0]);
      if (read === undefined) {
        dropped.push(
          `${where}: ${name} ${specifier} is stated at ${name}@${statedAt}, and the lock this pass reads states no reading of ` +
            'that release the range takes',
        );
        continue;
      }
      kept.set(quote(name), [specifier, read]);
    }
    if (kept.size === 0) continue;
    rows.push(`    ${dependency}:`);
    for (const [name, [specifier, version]] of kept) {
      rows.push(`      ${name}:`, `        specifier: ${specifier}`, `        version: ${version}`);
    }
  }
  return rows.length === 0
    ? [`  ${printed}: {}`]
    : [`  ${printed}:`, ...rows];
}
/// The name each member of the workspace card is read by, taken off the card the member stands on.
function memberNames(keys) {
  const names = new Map();
  for (const where of keys) {
    const at = join(REPO_ROOT, ...where.split('/'), TREE_PACKAGE_MANIFEST);
    if (!existsSync(at)) continue;
    const name = JSON.parse(readFileSync(at, 'utf8')).name;
    if (typeof name === 'string' && name !== '' && !names.has(quote(name))) names.set(quote(name), where);
  }
  return names;
}

/// The importer tree the lock carries is the entry each member of this workspace is read at, and the members are the ones the
/// workspace card lists beside the root of this repository: a key standing at a place no member is laid at is that same
/// member read at two places. Every importer is written out of the card it stands on, the repository root's included, because
/// the root is where the chain this repository starts resolves and a lock that leaves it out carries no frontend closure of
/// the root at all. A field the card does not declare is left out, because a key that states a field its card does not carry
/// is that same tree written twice. The version a dependency is read at is the one the lock states for it outside the importer
/// entries, at the resolution the lock holds for the release the card's range takes: a range states which release it waits at,
/// and the keys of the `packages` table say which reading of that release is in reach, peers and all. A member the card lists
/// whose importer this pass writes no entry for stops the run: the lock would carry the member at no place the card names, and
/// the install would report the card's entry as a specifier the lock never saw.
function renderLock(lockText, keys, rebase = false) {
  const lines = lockText.split(/\r?\n/);
  const { start, stop } = importerSpan(lines);
  const resolved = resolvedVersions([...lines.slice(0, start), ...lines.slice(stop)]);
  const keysOf = resolutionsAt([...lines.slice(0, start), ...lines.slice(stop)]);
  const names = memberNames(keys);
  const roots = new Map();
  if (rebase) {
    for (const where of ['.', ...keys]) {
      const at = join(REPO_ROOT, ...where.split('/'), TREE_PACKAGE_MANIFEST);
      if (existsSync(at)) roots.set(where, JSON.parse(readFileSync(at, 'utf8')).name ?? '');
    }
  }
  const dropped = [];
  const rowsOf = (where) => [...importerRows(where, names, roots, resolved, keysOf, dropped)];
  const rows = rowsOf('.');
  for (const where of keys) {
    const written = rowsOf(where);
    if (written.length === 0) {
      throw new Error(
        `[sync-absorbed-frontend] ${HOST_WORKSPACE} lists ${where} and no importer row of ${HOST_LOCK} is written for it, so the ` +
          'lock carries that member at no place the card names and the install reads its entry as one the lock never saw',
      );
    }
    rows.push('', ...written);
  }

  const held = [...lines.slice(0, start + 1), ...(rows.length > 0 ? ['', ...rows] : [])];
  const after = rows.length > 0 && lines[stop] !== ''
    ? [...held, '', ...lines.slice(stop)]
    : [...held, ...lines.slice(stop + (lines[stop] === '' ? 1 : 0))];
  return { text: after.join('\n'), dropped };
}

/// The places a frontend member is laid at, read off the workspace card this pass writes rather than off the listing it was
/// written from: the card is what the install reads, so it is what the lock's importer table is written against. A patch a tree
/// states is written on the card of this repository from the tree's own place, and the install reads the patch where the card
/// sends it.
function laidMembers(hostText) {
  return statedPaths(hostText).map(lockKey);
}

/// The importer table of the lock this step resolves is written from the cards the workspace members stand on and from the
/// resolutions the lock states of them: a lock a package manager resolves carries that table already, so this step writes the
/// table of a lock and resolves no version of its own — the versions are the install's, and a second resolution here is a second
/// answer to the one question the install settles.
///
/// The lock is resolved where its card is written, and only where the card is written anew: the card this step lays is settled
/// before anything reads the closure it locks, so the resolution stands below the declaration it reads and above every install.
export function syncAbsorbedFrontend({ quiet = false } = {}) {
  const { nextText, unique, carried } = frontendMembers();
  const summary = `${unique.length} package(s) from ${carried} absorbed tree(s)`;
  restoreTreeCards(absorbedProjects());
  const members = laidMembers(nextText);
  for (const [at, { project, where, stated }] of treeCards(absorbedProjects())) {
    if (!existsSync(dirname(at))) continue;
    const target = join(mirrorRoot(project), ...where.split('/'));
    writeFileSync(target, cardWithoutTestTables(stated, excludedCard(project, at) === UNLISTED ? null : dirname(target)), 'utf8');
  }
  const written = !existsSync(HOST_WORKSPACE) || readFileSync(HOST_WORKSPACE, 'utf8') !== nextText;
  writeFileSync(HOST_WORKSPACE, nextText, 'utf8');
  if (written) resolveLock();
  writeFileSync(HOST_LOCK, renderLock(readFileSync(HOST_LOCK, 'utf8'), members).text, 'utf8');
  if (!quiet) console.log(`[sync-absorbed-frontend] rewrote host pnpm workspace and lock: ${summary}`);
  return { packages: unique.length, projects: carried };
}

/// The card this step writes states the members and the ranges, and the versions the members read are the releases the install
/// picks for them: a row of an importer states a release the registry answers for, and only an install answers it. The card and
/// its lock are resolved here once, so the lock a developer's own install reads afterwards is the lock this pipeline resolved
/// rather than a second one resolved beside it.
function resolveLock() {
  spawnSync('pnpm', ['install', '--lockfile-only', '--ignore-scripts'], {
    cwd: REPO_ROOT,
    env: { ...process.env, PNPM_HOME: targetPath(PNPM_HOME_DIR) },
    stdio: 'inherit',
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncAbsorbedFrontend();
}
