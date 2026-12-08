#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { targetDir, targetPath } from './target-dir.mjs';
import { entriesOfTables, contentOf, lineTerminator, splitLines, tableEntries, tableLines } from './toml-lines.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : resolve(SCRIPT_DIR, '..');

export const DECLARATION_PATH = join(SCRIPT_DIR, 'absorbed-sources.json');

export const TREE_MANIFEST = 'Cargo.toml';

export const SERIES_HOME = 'openbitfun';

export const TREE_PACKAGE_MANIFEST = 'package.json';

export const TREE_WORKSPACE_CARD = 'pnpm-workspace.yaml';

function declaration() {
  if (!existsSync(DECLARATION_PATH)) {
    throw new Error(`[absorbed-sources] the declaration is missing: ${DECLARATION_PATH}`);
  }
  return JSON.parse(readFileSync(DECLARATION_PATH, 'utf8'));
}

function readDeclaration() {
  return declaration()?.projects;
}

export function rootCardSettings() {
  const declared = declaration()?.rootCardSettings;
  if (declared === undefined) return [];
  if (typeof declared !== 'object' || declared === null || Array.isArray(declared)) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} states rootCardSettings as no table of settings`);
  }
  return Object.entries(declared).map(([key, value]) => [key, JSON.stringify(value)]);
}

function isProject(project) {
  return typeof project === 'object' && project !== null && !Array.isArray(project) && typeof project.id === 'string';
}

function rejectLegacyHeldNames(project) {
  if (project?.heldNames === undefined) return;
  throw new Error(
    `[absorbed-sources] the project \`${project?.id}\` states \`heldNames\`, and a tree's place is its \`root\` alone: ` +
      'write the root the tree stands at and drop the name list',
  );
}

function registeredProject(project) {
  const projects = readDeclaration();
  if (!Array.isArray(projects)) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} declares no projects, so no entry is there to read`);
  }
  const held = projects.find((entry) => entry?.id === project?.id);
  if (held !== undefined) rejectLegacyHeldNames(held);
  return held;
}

export function absorbedProjects() {
  const projects = readDeclaration();
  if (!Array.isArray(projects) || projects.length === 0) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} declares no projects, so there is no tree to take`);
  }
  const roots = new Set();
  const ids = new Set();
  for (const project of projects.filter((entry) => isProject(entry))) {
    rejectLegacyHeldNames(project);
    for (const key of ['id', 'root', 'url', 'branch']) {
      if (typeof project?.[key] !== 'string' || project[key].length === 0) {
        throw new Error(`[absorbed-sources] a project entry is missing \`${key}\`: ${JSON.stringify(project)}`);
      }
    }
    if (roots.has(project.root)) {
      throw new Error(`[absorbed-sources] two projects declare the root \`${project.root}\`, so a lookup by root cannot choose`);
    }
    roots.add(project.root);
    if (ids.has(project.id)) {
      throw new Error(`[absorbed-sources] two projects declare the id \`${project.id}\`, so a take cannot be addressed to one of them`);
    }
    ids.add(project.id);
    mechanism(project);
    assertMechanismPairing(project);
    frontend(project);
  }
  return projects.filter((entry) => isProject(entry));
}

/// The trees that reach a Cargo face: a tree the workspace compiles, which is every tree but the one landed as a payload.
export function compiledProjects() {
  return absorbedProjects().filter((project) => mechanism(project) !== 'python-payload');
}

/// One root holds one tree, and this is the root the take lands it at, the mirror reads it at, the strip acts on it at
/// and NOTICE names it by: a declared root that stands anywhere else states a second copy of the same tree.
export const NATIVE_CARD = 'src/apps/desktop-nsh/native/Cargo.toml';

/// A file a tree states, read at the one copy the tree stands at: the take is the copy the strip acts on and the mirror is the
/// copy it lays, so a round that has taken no second copy reads the mirror and a round inside the formation reads the take. A
/// place that copy holds nothing at stops the run by name rather than by a read that finds nothing.
export function treeFile(project, relative) {
  const root = treeCopyRoot(project);
  const at = join(root, ...relative.split('/').filter((part) => part !== '' && part !== '.'));
  if (existsSync(at)) return at;
  throw new Error(`[absorbed-sources] ${root} carries no ${relative}, so no step reads it`);
}

export function treeFileOf(id, relative) {
  return treeFile(declaredProject(id, relative), relative);
}

/// The runner's own card is the workspace the CLI builds the runner from: it stands below the tree the chain reads, and the
/// release the CLI is taken at is the release that card states.
export function nativeCard() {
  return treeFileOf(SERIES_HOME, NATIVE_CARD);
}

export function projectRoot(project) {
  return join(REPO_ROOT, ...project.root.split('/'));
}

export function treeMember(entry) {
  return entry.split('/').filter((part) => part !== '' && part !== '.').join('/');
}

/// The place a member of a tree the workspace compiles stands at, as a row of a card states it: every such row is read from the
/// directory the root card stands in, whatever card lists it.
export function memberRow(project, entry) {
  const root = cardBase(mirrorRoot(project));
  const inside = treeMember(entry);
  return rootedAt(inside, root) ? inside : cardPath(inside, root);
}

/// The place a member of any tree stands at on disk, as the directory it is read at: a tree landed as a payload reaches no Cargo
/// face and stands below no card, and no row names it, so the place it stands at is the mirror of that tree alone.
export function memberLanding(project, entry) {
  const inside = treeMember(entry);
  return inside === '' ? mirrorRoot(project) : join(mirrorRoot(project), ...inside.split('/'));
}

/// Whether a tree joins the workspace the root card heads: a payload tree states no crate, so no `members` row, no `exclude` row
/// and no `path` row of that card names it.
export function joinsWorkspace(project) {
  return mechanism(project) !== 'python-payload';
}

/// The place a member of the root workspace stands at, as a row of the root card states it: a tree that joins the workspace is
/// read from the directory the root card stands in, and a tree that stands outside that workspace names no row — a row reading
/// it stops the run by name.
export function workspaceRow(project, entry) {
  if (!joinsWorkspace(project)) {
    throw new Error(
      `[absorbed-sources] ${project?.id} reaches no Cargo face, and a row of the root card naming it reads a member no card ` +
        'states and no workspace resolves',
    );
  }
  return memberRow(project, entry);
}

/// The place one member of a workspace card stands at, as the place below the directory the root card stands in: the card hands
/// each entry the root the workspace is resolved on, and the root hands it the directory the tree stands at together with the part
/// of the entry below it. A tree that hands its crate in from a directory below its root states that entry twice — as the directory
/// its card stands at, and as the crate whose sources that directory keeps — so the entry stands at the crate's directory.
export function workspaceEntry(project, entry) {
  const root = cardBase(mirrorRoot(project));
  const inside = treeMember(entry);
  if (rootedAt(inside, root)) return inside;
  if (inside === '') return root;
  const crate = crateDirectoryPath(project);
  return crate !== '' && inside === crate ? cardPath(crate, root) : `${root}/${inside}`;
}

/// Whether an entry already stands at the place it names below the root card: the tree's own card states its members from the root
/// the workspace is resolved on, and a list this repository writes states the same place, so an entry carrying that root names
/// itself rather than a place inside it. A tree the root card stands at states no prefix, and an entry of it names itself alone.
function rootedAt(entry, base) {
  return base === '' || entry === base || entry.startsWith(`${base}/`);
}

/// The place one member of a frontend closure stands at, as the row the card the install reads states it: the closure is read
/// off one tree and laid out below the directory that card stands in, so a member stands at the place the tree holds it and the
/// root of that tree is the one place no part of it names, which the card states as `.`.
export function frontendMember(project, entry) {
  const inside = treeMember(entry);
  return inside === '' ? '.' : inside;
}

/// The place a `path` row of the root card is read from: the card states every row from the directory it stands in, so the row
/// names the place the tree stands at below that directory and no other.
export function cardBase(root) {
  const from = dirname(rootCardPath());
  const under = relative(from, root);
  if (under === '') return '';
  if (under === '..' || under.startsWith(`..${sep}`) || isAbsolute(under)) {
    throw new Error(`[absorbed-sources] ${root} stands outside ${from}, and a row the root card states is read from the directory that card stands in`);
  }
  return under.split(sep).join('/');
}

/// The tree one place the root card states stands in, and `null` where that place climbs above the card: a row is read from the
/// directory the card stands in, so a row that climbs above it names no tree this workspace holds.
export function treeAt(place) {
  const parts = place.replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.');
  if (parts[0] === '..') return null;
  return mirrorRoot(absorbedProjects().find((entry) => entry.id === parts[0]));
}

export function cardPath(value, base) {
  const stated = value.replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.').join('/');
  if (/^[A-Za-z]:\//.test(stated) || stated.startsWith('/') || base === '') return stated;
  return `${base}/${stated}`;
}

/// The take stands inside the working root under its own name, never at a place the mirror answers: the strip acts on the take
/// and the later steps read the mirror, and two roots that resolve to one directory make the strip and its copy one tree, so no
/// answer here is taken from the declaration's `root`.
export function takeRoot(project) {
  return join(targetDir(), 'take', project.id);
}

/// The mirror is one copy of the tree below the working root and it stands apart from the take: the declaration's `root` is
/// where the mirror stands, so a mirror read off that root is the take read back, and the strip that acts on the take lays its
/// result where nothing else stands.
export function mirrorRoot(project) {
  return join(targetDir(), 'mirror', project.id);
}

export function settleRoot(project) {
  return join(targetDir(), 'settle', project.id);
}

/// The one copy of a tree a reader of its cards reads: the take is the copy the strip acts on, and that copy is dissolved with the
/// strip, so a round that has laid the mirror and taken no second copy reads the mirror. A tree answered at two roots answers two
/// sets of cards, so every reader of a card asks this and none of them answers the root for itself.
export function treeCopyRoot(project) {
  return existsSync(takeRoot(project)) ? takeRoot(project) : mirrorRoot(project);
}

/// A script of a tree as a step below the install reads it: the take is the copy the tree is laid at and the install lays the
/// closure at the mirror alone, so a step that resolves a package out of one reads the script at the mirror and the take carries no
/// copy of what it resolves beside one.
export function installStepFileOf(id, relative) {
  const at = join(mirrorRoot(declaredProject(id, relative)), ...relative.split('/').filter((part) => part !== '' && part !== '.'));
  if (existsSync(at)) return at;
  throw new Error(`[absorbed-sources] ${at} stands nowhere, and a step below the install reads ${relative} there`);
}

function declaredProject(id, relative) {
  const project = absorbedProjects().find((entry) => entry.id === id);
  if (project === undefined) {
    throw new Error(`[absorbed-sources] no project \`${id}\` is declared, so ${relative} is read below none`);
  }
  return project;
}

/// The one tree the workspace is read off, whose root card, frontend card and lock stand at its mirror root: every card the
/// merge writes for the whole workspace stands there, so the directory they stand in is the one directory a package manager
/// resolves the closure of that workspace from.
function seriesHome() {
  const home = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  if (home === undefined) {
    throw new Error(`[absorbed-sources] no project \`${SERIES_HOME}\` is declared, and the mirror of that tree is where the root card stands`);
  }
  return home;
}

export function rootCardPath() {
  return join(mirrorRoot(seriesHome()), TREE_MANIFEST);
}

export function lockPath() {
  return join(dirname(rootCardPath()), 'Cargo.lock');
}

/// The directory the workspace of this chain stands in, which is the mirror root of the tree the root card is read off: the card
/// the merge writes for the whole workspace stands there, so the packages a frontend of it reads resolve from a store laid there
/// rather than from the repository that carries the generator. One reading, so the install, the lock and the card that lists the
/// members are three answers about one directory.
export function mirrorWorkspaceRoot() {
  return dirname(rootCardPath());
}

export function declarationOf(project) {
  const registered = registeredProject(project);
  if (registered === undefined) {
    throw new Error(`[absorbed-sources] no project \`${project?.id}\` is declared, so no snapshot answers to it`);
  }
  return registered;
}

/// A card the take writes under its own name is the one card that answers from the declaration: the upstream stores its
/// frontends in more than one package manager, so a tree's own root card stands in the tree and every directory a frontend
/// stands at writes one of its own, and two origins do not fetch either of them at the same commit. The tree carries the
/// card and the take carries its content, so the declaration is where that one card is read. A project that names no such
/// card answers from the tree alone.
export function takenCardName(project) {
  const declared = declarationOf(project);
  const named = declared?.takenCard;
  if (named === undefined || named === null) return null;
  if (typeof named !== 'string' || named === '' || named.includes('/') || named.includes('\\')) {
    throw new Error(
      `[absorbed-sources] the project \`${declared?.id}\` names \`takenCard\` as ${JSON.stringify(named)}, and the one card a tree ` +
        'roots its frontends on is a file name at its root',
    );
  }
  if (named !== TREE_PACKAGE_MANIFEST) {
    throw new Error(
      `[absorbed-sources] the project \`${declared?.id}\` names \`takenCard\` as ${JSON.stringify(named)}, and the card the mirror ` +
        `carries at a tree's root is a ${TREE_PACKAGE_MANIFEST}`,
    );
  }
  return named;
}

/// The cards a take answers from the declaration: the card its crates stand under, stated as the place it stands at below the
/// tree root, and the card its frontends stand under, stated as the file name the take writes at the tree's root. A tree landed
/// as a payload reaches no Cargo face and answers no card at all.
function takenCardsOf(project) {
  const declared = declarationOf(project);
  if (mechanism(declared) === 'python-payload') return new Set();
  const cards = new Set([crateCardOf(declared)]);
  const named = takenCardName(declared);
  if (named !== null) cards.add(named);
  return cards;
}

const MEMBER_DEPENDENCIES_TABLE = 'dependencies';

const ROOT_DEPENDENCIES_TABLE = 'workspace.dependencies';

const SNAPSHOT_CARD_NAMES = [TREE_MANIFEST, TREE_PACKAGE_MANIFEST];

const CARRIED_EDGE_TABLES = /^(target\..*\.)?(dependencies|build-dependencies)$/;

const ROOT_TABLE = /^workspace\.dependencies$/;

const CARD_TABLE = /^\[{1,2}\s*([^[\]]+?)\s*\]{1,2}$/;

const CLOSED_BY = new Map([['{', '}'], ['[', ']'], ['(', ')']]);

const OPENED_BY = new Map([...CLOSED_BY].map(([opens, closes]) => [closes, opens]));

const CARD_HEAD = (stated) => {
  const named = CARD_TABLE.exec(stated);
  return (named === null ? stated : named[1]).trim();
};

/// The line the value a card states from its first open bracket stands at, and -1 where no line closes it and it runs over the
/// lines below: every bracket any kind opens is counted under the one it opens, so the value closes where the brackets it opened
/// all close, and a bracket a quoted string states opens nothing.
function closesAt(value) {
  const opened = value.search(/[{[(]/u);
  if (opened === -1) return -1;
  const holds = [];
  let quote = null;
  for (let at = opened; at < value.length; at += 1) {
    const character = value[at];
    if (quote !== null) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    const bracket = CLOSED_BY.has(character) ? character : OPENED_BY.get(character) ?? null;
    if (bracket === null) continue;
    if (OPENED_BY.has(bracket)) {
      if (holds.length !== 0 && OPENED_BY.get(bracket) === holds[holds.length - 1]) holds.pop();
    } else {
      holds.push(bracket);
    }
    if (holds.length === 0) return value.slice(0, at).split('\n').length - 1;
  }
  return -1;
}

export function walksInto(project, face, entry, where, root = treeCopyRoot(project)) {
  return heldByCrateEntry(project, entry, where) || face.strip(entry, where, root) !== true;
}

function heldByCrateEntry(project, entry, where) {
  if (mechanism(project) === 'cargo-workspace') return entry.name === crateName(project);
  return where === '' && (entry.name === 'src' || entry.name === 'build.rs' || entry.name === TREE_MANIFEST);
}

function crateName(project) {
  if (mechanism(project) !== 'cargo-workspace') return null;
  const directory = crateDirectoryPath(project);
  return directory === '' ? null : directory.split('/')[0];
}

/// The places a required crate stands at, read off the cards the tree taken this round states: a requirement lands on the card
/// the declaration names, and the table it lands in is the one that card states the crate at. The row is counted once, from the
/// directory the card stating it stands in, and that directory is the place the card holds inside the tree. The take is the copy
/// the strip answers on and the mirror is the copy it lays, so a round that has laid the mirror and taken no second copy reads the
/// place off the one copy the tree stands at.
function cratePlaces(project, key) {
  const places = [];
  const root = treeCopyRoot(project);
  const face = stripRules(project);
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!walksInto(project, face, entry, where, root)) continue;
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) walk(join(dir, entry.name), named);
      if (!SNAPSHOT_CARD_NAMES.includes(entry.name)) continue;
      const text = readFileSync(join(dir, entry.name), 'utf8');
      for (const table of dependencyTables(text)) {
        for (const stated of tableEntries(text, table, `${project.id}/${named}`)) {
          const found = stated.key === key ? stated.value.match(/\bpath\s*=\s*"([^"]*)"/u) : null;
          if (found === null) continue;
          const path = found[1].replace(/\\/gu, '/');
          places.push({ table, at: resolve(root, directoryOf(named), path).replace(/\\/gu, '/') });
        }
      }
    }
  };
  if (existsSync(root)) walk(root, '');
  const stated = new Set(places.map((one) => one.at));
  if (stated.size > 1) {
    throw new Error(
      `[absorbed-sources] ${project.id} states \`${key}\` at ${[...stated].join(' and ')}, and a crate patches/ requires stands at ` +
        'one place',
    );
  }
  return places;
}

/// The place one member of the root card stands at, as a row of that card names it: the base is the directory the card stands in,
/// never the tree root, and every place below that base is read off it. A row is read from the directory of the card that states
/// it, so the place a row states is that directory's; this answer is that place and no second reading of it.
function rootCardRow(project, key, place) {
  const under = relative(mirrorRoot(project), place).split(sep).join('/');
  if (under === '..' || under.startsWith('../') || isAbsolute(under)) {
    throw new Error(
      `[absorbed-sources] a row of the root card states \`${key}\` at ${place}, which stands outside ${mirrorRoot(project)} and so ` +
        'names no member of that workspace',
    );
  }
  return cardPath(under, cardBase(mirrorRoot(project)));
}

/// The place a required crate stands at, as the place a row of the root card names it: the copy the cards are read off answers
/// only where that place stands, so the take and the mirror answer one row and the row stands below the root card either way.
export function cratePlacePath(project, key) {
  const place = cratePlaces(project, key)[0];
  if (place === undefined) {
    throw new Error(
      `[absorbed-sources] patches/ requires \`${key}\` of ${project.id}, and no card of that tree states a place of it: a ` +
        'requirement stands on the row the tree states, and no row of it stands anywhere',
    );
  }
  return rootCardRow(project, key, join(mirrorRoot(project), ...relative(treeCopyRoot(project), place.at).split(sep)));
}

/// The row the root table states for one required crate: the place the crate stands at below the root card and the features the
/// member cards declare for it, which are the two fields a requirement stands for and the whole of it. A declaration that states
/// the place itself states it from the tree root, and a declaration that names no place takes the place the tree's own cards state
/// it at; both are answered by the one reading of a row of the root card.
export function rootEdgeOf(project, crate) {
  const path = crate.path === null || crate.path === undefined
    ? cratePlacePath(project, crate.key)
    : rootCardRow(project, crate.key, join(mirrorRoot(project), ...crate.path.split('/').filter((part) => part !== '' && part !== '.')));
  return `${crate.key} = { ${[`path = ${JSON.stringify(path)}`, featureRow(crate.features)].join(', ')} }`;
}

/// The one line a member card states for a required crate: the reach every member has of the root table, and the features the
/// member cards declare for it, so the reach carries the feature face the root table inherits to it.
export function memberEdgeOf(crate) {
  return `${crate.key} = { ${['workspace = true', featureRow(crate.features)].join(', ')} }`;
}

/// The one reader of a feature list as a card states it.
export function featureNames(stated) {
  return stated.replace(/^\[/, '').replace(/\]$/, '').split(',')
    .map((name) => name.trim().match(/^"(.*)"$/u)?.[1] ?? name.trim().match(/^'(.*)'$/u)?.[1] ?? name.trim())
    .filter((name) => name !== '');
}

/// The one writer of a feature list as a field: a field is its value, and the empty list stands as no field at all.
export function featureRow(features) {
  return features.length === 0 ? null : `features = [${features.map((name) => JSON.stringify(name)).join(', ')}]`;
}

/// The table a required crate lands in on a card: the table the tree states that crate at, and where the card no longer
/// carries that table the card's own `[dependencies]`, since a card states one row of one key.
export function requiredTable(project, crate, text) {
  const declared = cratePlaces(project, crate.key)[0]?.table;
  return declared !== undefined && dependencyTables(text).includes(declared) ? declared : MEMBER_DEPENDENCIES_TABLE;
}

/// The keys one card states in its dependency tables, which Cargo reads as the keys of the card: a key stated under any one of
/// them and a key stated again under another are one key the card states twice, so this is the whole of the card a requirement is
/// asked of.
export function memberDependencyKeys(text) {
  return new Set(
    [...new Set(dependencyTables(text))].flatMap((table) => (
      tableEntries(text, table, TREE_MANIFEST).map((stated) => stated.key)
    )),
  );
}

/// The dependency tables one card states: the heads of it a crate stands in, each read as the table it is.
function dependencyTables(text) {
  const heads = splitLines(text).map((line) => line.trim().match(/^\[([^\]]+)\]$/u)?.[1].trim() ?? '');
  return heads.filter((head) => CARRIED_EDGE_TABLES.test(head));
}

/// The line below the last statement of a table, up to the head that closes it.
function tableEnd(lines, table) {
  const open = lines.findIndex((line) => line.trim() === `[${table}]`);
  if (open < 0) return -1;
  let at = open + 1;
  let last = open;
  while (at < lines.length && !/^\s*\[/u.test(lines[at])) {
    if (lines[at].trim() !== '') last = at;
    at += 1;
  }
  return last + 1;
}

/// The card of a tree with the crates its patches require standing in it: a requirement states the reach every member has of
/// the root table, with the features the declaration names for it, a card a patch landed its body in is a member card, and a
/// key the card does not state is the card's own to answer. The requirement lands in the table the card states the crate at,
/// and in the table `target.'cfg(windows)'.dependencies` only where that card states one: a crate a patch reads is read by the
/// module the patch writes, which no target a card states narrows.
///
/// Cargo reads a card's dependency keys as one set, so a key stated under one of those tables stands on the card: a card that
/// states it there answers it, and the table a fresh key lands in is a place no key of the card stands at yet.
///
/// The card at a tree's root is the one table every member of that workspace reaches, so the requirement lands in
/// `[workspace.dependencies]` there, entered the way the root table enters it and read off the one card an absorbed tree states:
/// a row that card states is that row, and a row it lacks is fresh only by that reading.
export function carriedPatchEdges(project, where, text, crates, template) {
  if (crates.length === 0) return text;
  const root = where === TREE_MANIFEST && mechanism(project) === 'cargo-workspace';
  const tableOf = (crate) => (root ? ROOT_DEPENDENCIES_TABLE : requiredTable(project, crate, text));
  const rowOf = (crate) => (root ? rootEdgeOf(project, crate) : memberEdgeOf(crate));
  const fresh = crates.filter((crate) => !memberDependencyKeys(text).has(crate.key));
  if (fresh.length === 0) return text;
  const run = lineTerminator(text) === '' ? '\n' : '\r\n';
  const lines = splitLines(text).map(contentOf);
  const added = [];
  for (const table of [...new Set(fresh.map(tableOf))]) {
    const at = root ? rootTableEnd(lines) : tableEnd(lines, table);
    if (at < 0) {
      throw new Error(
        `[absorbed-sources] the card ${where} of ${project.id} carries no \`[${table}]\`, and patches/ requires a crate that ` +
          'table is the reach of',
      );
    }
    added.push({ at, rows: fresh.filter((crate) => tableOf(crate) === table).map(rowOf) });
  }
  for (const { at, rows: held } of added.sort((left, right) => right.at - left.at)) lines.splice(at, 0, ...held);
  return lines.join(run);
}

/// The root card a tree states, with the row of every required crate standing in `[workspace.dependencies]`: the row is the
/// place the crate stands at below the root card and the features the member cards declare for it, which are one crate's one row
/// in the one table the members reach it through. The table the row lands in is the one card the row is written on, so a key that
/// card already states is a row read from the directory that card stands in whatever card stated it first, and a row that climbs
/// above that directory is rewritten where it stands rather than answered a second time beside itself.
export function carriedRootRows(project, text, crates) {
  if (crates.length === 0) return text;
  const lines = splitLines(text).map(contentOf);
  const held = rootDependencyKeys(text);
  const keyed = new Set();
  for (const crate of crates) {
    if (keyed.has(crate.key)) continue;
    keyed.add(crate.key);
    if (held.has(crate.key)) relandRootRow(project, lines, crate);
  }
  const fresh = crates.filter((crate) => held.has(crate.key) === false && keyed.has(crate.key));
  const run = text.includes('\r\n') ? '\r\n' : '\n';
  if (fresh.length === 0) return lines.join(run);
  const at = rootTableEnd(lines);
  if (at < 0) {
    throw new Error(
      `[absorbed-sources] ${project.id} states no \`[${ROOT_DEPENDENCIES_TABLE}]\` head and no \`${ROOT_DEPENDENCIES_TABLE}.<key>\` row ` +
        'in place of it, and the row a crate patches/ requires is read by every member out of that table',
    );
  }
  lines.splice(at, 0, ...fresh.map((crate) => `${rootEdgeOf(project, crate)}${run}`));
  return lines.join(run);
}

/// The row one root table already states for a required crate, read from the directory the root card stands in: the card the row
/// stands on is the one place every `path` row of it is counted from, and a card that carried the row in from another directory has
/// it climbing above this one, so the place the row states is taken and the row written back as the place that stands. A row that
/// states no place, or states one already below the card, is that row. A key a head opens on its own is no row of this table.
function relandRootRow(project, lines, crate) {
  const at = rootTableAt(lines);
  if (at < 0) {
    throw new Error(
      `[absorbed-sources] \`${crate.key}\` stands among the keys of the root table and no one row of that table states it, so no row ` +
        'of it is rewritten to the place the root card reads it from',
    );
  }
  for (let line = at + 1; line < lines.length && !/^\s*\[/u.test(lines[line]); line += 1) {
    const named = /^\s*([A-Za-z0-9_-]+(?:\.(?:[A-Za-z0-9_-]+|"[^"]*"|'[^']*'))*)\s*=\s*(.*)$/u.exec(lines[line]);
    if (named === null || memberKey(named[1]) !== crate.key) continue;
    const stated = named[2].match(/\bpath\s*=\s*"([^"]*)"/u);
    const climbs = stated === null ? null : stated[1].match(/^(?:\.\.\/)+(.+)$/u);
    if (climbs === null) return;
    lines[line] = lines[line].replace(stated[0], `path = ${JSON.stringify(cratePlacePath(project, crate.key))}`);
    return;
  }
}

/// The crate one row of a card names: the last segment of a dotted key, unquoted, which is the name TOML reads the row under.
function memberKey(stated) {
  return stated.split('.').map((part) => part.replace(/^["']|["']$/gu, '')).pop();
}

/// Every row one card states in one table, as the key it states there: a head opens the table it names to the head after it, a
/// comment opens nothing and states no row, and a row whose value runs over several lines is the one statement of its own key.
/// A key a head opens on its own is a key of the table that head names, and the last name of a dotted key is the key of the
/// table above it.
function statementKeys(text, table) {
  const rows = [];
  let under = table;
  let running = null;
  for (const line of splitLines(text).map(contentOf)) {
    const stated = line.trim();
    if (running === null && CARD_TABLE.test(stated)) {
      under = CARD_HEAD(stated) === table ? table : null;
      continue;
    }
    if (running === null && (stated === '' || stated.startsWith('#'))) continue;
    running = running === null ? line : `${running}\n${line}`;
    const reads = running.split('\n').length - 1;
    const named = running.match(/^(\s*)((?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)(?:\.(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+))*)\s*=([\s\S]*)$/u);
    if (named !== null && closesAt(named[3]) > reads) continue;
    if (named !== null && under === table) rows.push({ key: named[2].split('.').map((part) => part.replace(/^["']|["']$/gu, '')).pop() });
    running = null;
  }
  return rows;
}

/// The keys one card states in the root table, which every member of the workspace reaches through `workspace = true`: a card
/// that writes the keys there as `[workspace.dependencies]` rows and a card that names no head of it, which TOML reads the same
/// way, state the one table.
export function rootDependencyKeys(text) {
  const tables = text.match(ROOT_DEPENDENCIES_TABLE) === null ? [''] : [ROOT_DEPENDENCIES_TABLE];
  return new Set(tables.flatMap((table) => statementKeys(text, table).map((row) => row.key)));
}

/// The line below the last statement of the root table, up to the head that closes it: the table opens at its own head and at a
/// row naming a key of it, so the rows below either opening are the rows of that one table.
function rootTableEnd(lines) {
  const open = rootTableAt(lines);
  if (open < 0) return -1;
  let at = open + 1;
  let last = open;
  while (at < lines.length && !/^\s*\[/u.test(lines[at])) {
    if (lines[at].trim() !== '') last = at;
    at += 1;
  }
  return last + 1;
}

/// The line the `[workspace.dependencies]` head stands on: a card that opens the table and a card that opens it by its first
/// row are the one table, and a row written under either is a row of that table.
function rootTableAt(lines) {
  const open = lines.findIndex((line) => line.trim() === `[${ROOT_DEPENDENCIES_TABLE}]`);
  if (open >= 0) return open;
  const stated = new RegExp(`^\\s*${ROOT_DEPENDENCIES_TABLE.replace('.', '\\.')}\\.[A-Za-z0-9_-]+\\s*=`, 'u');
  return lines.findIndex((line) => stated.test(line));
}

/// One patch's replacements landed on one source text, read by the one rule this repository states for an anchor: the
/// declarations stand one after another in the order they are stated, and each `find` is located in the text the ones before
/// it have already landed on, so a `find` stated over a place an earlier one rewrote is read where that rewrite left it and
/// no two anchors are answered off one text. A `find` that stands nowhere in the text it is read on comes back in `lost` with
/// a count of zero because the tree it names has moved out from under the anchor, a `find` that stands twice comes back as
/// the fact that it stands more than once, and each is reported at the order it was stated in rather than at the end. The
/// snapshot and the mirror are two copies of one tree, so both are written by this reading rather than each deciding for
/// itself what a patch lands.
export function patchSource(source, face) {
  const replacements = (face?.replacements ?? []).filter(
    (replacement) => typeof replacement?.find === 'string' && replacement.find !== '' && typeof replacement.replace === 'string',
  );
  let text = source;
  const lost = [];
  replacements.forEach(({ find, replace }, stated) => {
    const count = occurrences(text, find);
    if (count !== 1) {
      lost.push({ find, count, order: stated + 1 });
      return;
    }
    const at = text.indexOf(find);
    text = `${text.slice(0, at)}${replace}${text.slice(at + find.length)}`;
  });
  return { text, stated: replacements.length, lost };
}

function occurrences(text, find) {
  return text.split(find).length - 1;
}

/// What one declaration says it changes, read off the two shapes `patches/` states it in: a declaration names one source
/// and its replacements, or names a `files` list of them where one patch reaches several sources. Both shapes name the
/// same thing — a source and the spans of it a patch means — so every reader of `patches/` asks this and none of them
/// expands the shapes for itself.
export function patchSourceFiles(name, face) {
  if (Array.isArray(face?.files)) {
    return face.files
      .filter((entry) => typeof entry?.file === 'string' && entry.file !== '')
      .map((entry) => ({ name, file: entry.file.replace(/\\/g, '/'), replacements: entry.replacements ?? [] }));
  }
  if (typeof face?.file !== 'string' || face.file === '') return [];
  return [{ name, file: face.file.replace(/\\/g, '/'), replacements: face.replacements ?? [] }];
}

/// The crates one declaration requires beyond what a source of it names: a body is written against crates the tree's cards
/// state for one target alone, so the declaration names them itself and this is the one reader of that list. A crate there is
/// named by its key and the features its workspace resolves it under; the series it resolves at stays the root card's one
/// statement of that series, which a crate standing at a path below the tree already has one of.
export function patchCrateEdges(name, face) {
  if (face?.crates === undefined) return [];
  if (!Array.isArray(face.crates)) {
    throw new Error(`[absorbed-sources] patches/${name} states \`crates\` as no list of the crates its bodies read`);
  }
  return face.crates.map((crate) => {
    if (typeof crate?.key !== 'string' || crate.key === '' || crate.key.includes(' ')) {
      throw new Error(`[absorbed-sources] patches/${name} states a crate as ${JSON.stringify(crate)}, and that states no crate key`);
    }
    const features = crate.features ?? [];
    if (!Array.isArray(features) || !features.every((held) => typeof held === 'string' && held !== '')) {
      throw new Error(`[absorbed-sources] patches/${name} states the features of \`${crate.key}\` as ${JSON.stringify(crate.features)}, and a feature is named by its own name`);
    }
    if (crate.path !== undefined && (typeof crate.path !== 'string' || crate.path === '')) {
      throw new Error(`[absorbed-sources] patches/${name} states the path of \`${crate.key}\` as ${JSON.stringify(crate.path)}, and a crate a body reads stands at a place below the repository root`);
    }
    return { key: crate.key, features, path: crate.path ?? null };
  });
}

/// Every source `patches/` names, declaration by declaration, so a caller walks the whole set without reading the two
/// shapes itself and without reading the directory a second time.
export function declaredPatchFiles() {
  const dir = join(SCRIPT_DIR, '..', 'patches');
  if (!existsSync(dir)) return [];
  const held = [];
  for (const name of readdirSync(dir).filter((entry) => entry.endsWith('.patch.json'))) {
    const face = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    held.push({ name, face, files: patchSourceFiles(name, face) });
  }
  return held;
}

/// The crates `patches/` requires for one tree, declaration by declaration: a body is written against a crate the tree's
/// cards state for one target alone, so the declaration names that crate itself and the requirement lands in the table the
/// members reach it through.
export function declaredPatchCrates() {
  const dir = join(SCRIPT_DIR, '..', 'patches');
  if (!existsSync(dir)) return [];
  const held = [];
  for (const name of readdirSync(dir).filter((entry) => entry.endsWith('.patch.json'))) {
    const face = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    const files = patchSourceFiles(name, face);
    if (files.length === 0) continue;
    const tree = files[0].file.split('/')[0];
    for (const crate of patchCrateEdges(name, face)) held.push({ name, tree, landed: face.landed, ...crate });
  }
  return held;
}

/// The patches `patches/` declares for one place of one tree: a tree reads only the declarations that name a file of
/// its own.
export function patchesAt(project, where) {
  const held = [];
  for (const { name, face, files } of declaredPatchFiles()) {
    for (const entry of files) {
      if (entry.file !== `${project.id}/${where}` && entry.file !== `${project.root}/${where}`) continue;
      held.push({ name, face, file: entry.file, replacements: entry.replacements });
    }
  }
  return held;
}

/// The card one landing names, as the place it stands at below the tree root: a body lands in a file the tree states, and the
/// crate that builds that file is the crate whose card stands above it.
function landingCard(project, landed) {
  const stated = typeof landed === 'string' && landed.startsWith(MEMBER_LANDING) ? landed.slice(MEMBER_LANDING.length) : landed;
  if (typeof stated !== 'string' || !stated.startsWith(`${project.id}/`)) {
    throw new Error(
      `[absorbed-sources] a patch of ${project.id} states its landing as ${JSON.stringify(landed)}, and a body lands in a file ` +
        'of the tree it patches',
    );
  }
  const held = stated.split('/').filter((part) => part !== '' && part !== '.');
  for (let at = held.length - 1; at > 0; at -= 1) {
    const where = `${held.slice(1, at + 1).join('/')}/${TREE_MANIFEST}`;
    if (existsSync(join(mirrorRoot(project), ...where.split('/')))) return where;
  }
  throw new Error(
    `[absorbed-sources] a patch of ${project.id} lands in ${stated}, and no card of that tree stands above the file: a crate the ` +
      'table above it states a reach to is the crate no member card of that tree carries',
  );
}

const MEMBER_LANDING = 'member:';

/// The crates every declaration of one tree requires, keyed by the card the requirement lands in and the features each crate
/// is required under: every crate the tree carries is already stated by the root card, so a requirement lands on the member
/// card the declaration names and states the reach every member has of that root table, with those features on it. This is
/// the whole of what `patches/` requires of a tree: the member card's row is written by `memberEdgeOf()` and the root card's
/// row by `rootEdgeOf()`, both off that one feature face.
export function patchedCrateEdges(project) {
  const edges = new Map();
  for (const { tree, key, landed, features, path } of declaredPatchCrates()) {
    if (tree !== project.id && tree !== project.root) continue;
    const where = landingCard(project, landed);
    const held = edges.get(where) ?? [];
    const at = held.find((one) => one.key === key);
    if (at === undefined) {
      held.push({ key, features: [...features], path });
      edges.set(where, held);
      continue;
    }
    for (const name of features) if (!at.features.includes(name)) at.features.push(name);
  }
  return [...edges.entries()];
}

/// The take carries a lock beside the crate it hands in and the root resolves the one lock, so that lock leaves the take before
/// the snapshot reads it: the snapshot states the card's own rows, and a lock standing there states a resolution the root answers
/// alone. The snapshot reads the take, so the lock leaves there.
export function writeSnapshot(project) {
  const root = treeCopyRoot(project);
  if (!existsSync(root)) {
    throw new Error(
      `[absorbed-sources] ${root} stands nowhere, and it is where the cards of ${project.id} are read off: the snapshot of ` +
        `${settleRoot(project)} is written from the one copy the tree stands at and from no other`,
    );
  }
  takeCrateLock(project, root);
  const held = patchedCards(project);
  const missed = [];
  mkdirSync(settleRoot(project), { recursive: true });
  for (const [where, card] of held) {
    missed.push(...card.missed);
    const settled = join(settleRoot(project), ...where.split('/'));
    mkdirSync(dirname(settled), { recursive: true });
    writeFileSync(settled, card.text, 'utf8');
  }
  for (const lost of missed) {
    process.stdout.write(
      `[absorbed-sources] patches/${lost.name}: ${lost.find} stands ${lost.count} times in ${lost.file}, so that statement did not land\n`,
    );
  }
  return held.size;
}

/// A lock a tree carries beside the crate it hands in speaks on its own, and the root resolves the one lock: the lock leaves the
/// take. A card that states members at that place is another crate's card and states no lock of its own there.
function takeCrateLock(project, root) {
  if (mechanism(project) === 'python-payload') return;
  const directory = dirname(join(root, ...crateCardOf(project).split('/').filter((part) => part !== '' && part !== '.')));
  const card = join(directory, TREE_MANIFEST);
  const lock = join(directory, 'Cargo.lock');
  if (!existsSync(lock)) return;
  if (existsSync(card) && /^[ \t]*\[workspace\][ \t]*$/m.test(readFileSync(card, 'utf8'))) return;
  rmSync(lock, { force: true });
}

function patchedCards(project) {
  const cards = takeCards(project);
  const held = new Map();
  for (const [where, card] of cards) {
    let text = card.text;
    const missed = [];
    for (const patch of patchesAt(project, where)) {
      const landed = patchSource(text, patch);
      text = landed.text;
      for (const one of landed.lost) missed.push({ name: patch.name, file: patch.file, ...one });
    }
    held.set(where, { text, missed });
  }
  return held;
}

const INSTALLED_DIRECTORIES = ['node_modules'];

/// A card a tree carries and the strip leaves stands on the copy the tree stands at: that copy is the one copy of the tree at one
/// commit, so a card that answers `strip` stands in no list — the list and the strip are one predicate read twice, over one root,
/// never two answers about one file. A card a directory carries below an installed one speaks for a package no tree states, so
/// that walk skips the one directory name. A tree whose copy stands nowhere answers the cards the declaration states there.
export function takeCards(project) {
  const root = treeCopyRoot(project);
  const face = stripRules(project);
  const held = new Map();
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!INSTALLED_DIRECTORIES.includes(entry.name) && walksInto(project, face, entry, where, root)) walk(join(dir, entry.name), named);
        continue;
      }
      if (!SNAPSHOT_CARD_NAMES.includes(entry.name) || !walksInto(project, face, entry, where, root)) continue;
      if (!existsSync(join(dir, entry.name))) continue;
      held.set(named, { kind: entry.name === TREE_PACKAGE_MANIFEST ? 'json' : 'toml', text: readFileSync(join(dir, entry.name), 'utf8') });
    }
  };
  if (existsSync(root)) walk(root, '');
  for (const where of takenCardsOf(project)) {
    if (!held.has(where)) held.set(where, { kind: where.split('/').pop() === TREE_PACKAGE_MANIFEST ? 'json' : 'toml', text: '' });
  }
  return cardsWithoutStrippedTargets(face, held);
}

/// A card states the targets it carries as rows beside the code, and the strip takes a target's directory whole while the card
/// stating it stays: a row naming a directory the strip took is a row pointing at nothing, and a card that states one is a card
/// no reader of it parses. The rows and the directories are one answer about one statement, so the rows the strip took the
/// directory of leave the card by the one predicate the strip acts with.
function cardsWithoutStrippedTargets(face, held) {
  const cards = new Map();
  for (const [where, card] of held) {
    const taken = card.kind === 'toml' && where !== TREE_MANIFEST ? strippedTargets(face, where, card.text) : new Set();
    const text = taken.size === 0 ? card.text : card.text.replace(TARGET_ROW, (row, kind, body) => (taken.has(targetOf(kind, body)) ? '' : row));
    cards.set(where, text === card.text ? card : { kind: card.kind, text });
  }
  return cards;
}

const TARGET_ROW = /^[ \t]*\[\[\s*(test|bench|example)\s*\]\][ \t]*\r?\n((?:(?![ \t]*\[)[^\r\n]*(?:\r?\n|$))*)/gmu;

const TARGET_DIRECTORIES = Object.freeze({ test: 'tests', bench: 'benches', example: 'examples' });

/// The targets one card states whose directory the strip takes whole: a target stands at the place its `path` names from the card's
/// own directory, or at the directory of its kind beside the card, and the row leaves where the strip takes that directory. A path
/// that climbs above the tree names no directory of it, so no row leaves by it.
function strippedTargets(face, where, text) {
  const directory = directoryOf(where);
  const taken = new Set();
  for (const [, kind, body] of text.matchAll(TARGET_ROW)) {
    const stated = body.match(/^[ \t]*path[ \t]*=[ \t]*"([^"]*)"/mu)?.[1];
    const at = stated === undefined ? `${directory}/${TARGET_DIRECTORIES[kind]}` : directoryOf(resolvedPlace(directory, stated));
    const parts = at.split('/').filter((part) => part !== '');
    const named = parts.pop();
    if (named !== undefined && face.strip({ name: named, isDirectory: () => true }, parts.join('/'))) taken.add(targetOf(kind, body));
  }
  return taken;
}

function targetOf(kind, body) {
  return `${kind} ${body.match(/^[ \t]*name[ \t]*=[ \t]*"([^"]*)"/mu)?.[1] ?? ''}`;
}

/// Every card one copy of one tree carries, walked by the same predicate the strip acts with: a card the strip takes is a card
/// this list never states, so the strip and the list are one answer about one file.
export function carriedCardNames(project) {
  return carriedByTree(project, stripRules(project)).map((where) => `${project.id}\u0000${where}`);
}

/// The cards one copy of one tree states, walked by the same predicate the strip acts with: a card the strip takes is a card
/// this list never states, so the strip and the list are one answer about one file.
export function carriedByTree(project, face) {
  const root = treeCopyRoot(project);
  const cards = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (walksInto(project, face, entry, where, root)) walk(join(dir, entry.name), named);
        continue;
      }
      if (!SNAPSHOT_CARD_NAMES.includes(entry.name) || !walksInto(project, face, entry, where, root)) continue;
      cards.push(named);
    }
  };
  if (existsSync(root)) walk(root, '');
  return cards;
}

/// Every place a tree states a card of its own, read off the one copy the tree stands at: a card the strip takes is a card this
/// list never states. A card a directory carries below an installed one is skipped by that walk, so the list is read the same way
/// here.
function statedWheres(project) {
  return [...takeCards(project).keys()].filter((where) => !INSTALLED_DIRECTORIES.some((name) => where.split('/').includes(name)));
}

/// The text one card the list states stands at: the card the snapshot wrote this round, and where the copy the tree stands at has
/// left since that write, the card the take states at that place, which the snapshot carried as the text it wrote there.
function settledText(snapshot, settled, carried, where) {
  const at = join(settled, ...where.split('/').filter((part) => part !== '' && part !== '.'));
  const written = snapshot.get(where)?.text;
  if (existsSync(at)) return readFileSync(at, 'utf8');
  return written !== undefined && written !== '' ? written : carried.get(where)?.text ?? null;
}

/// The cards a tree states, read at the one place they are written: `.lvpa/settle/` of this round, which `writeSnapshot()` lays
/// before any reader of a card runs. A place that copy holds nothing at is a card the declaration states and the take carries no
/// copy of, and its text is the one the take states there. No reader of a card reaches the mirror, which the strip lays from that
/// same take. Every card a tree states stands on this list, whatever its name: a reader of the tree's member cards asks
/// `snapshotMemberOf()` for the one card its crates stand on.
export function snapshotSections(project) {
  const declared = declarationOf(project);
  const taken = takenCardsOf(declared);
  const settled = settleRoot(declared);
  const wheres = statedWheres(declared);
  const problem = snapshotReadingProblem(declared);
  if (problem !== null) throw new Error(`[absorbed-sources] ${problem}`);
  const carried = takeCards(declared);
  const snapshot = patchedCards(declared);
  const kept = [];
  for (const where of wheres.sort()) {
    const held = settledText(snapshot, settled, carried, where);
    if (held === null && !taken.has(where)) {
      throw new Error(
        `[absorbed-sources] ${settled} carries no ${where}, and the declaration states no card of ${declared.id} there: ` +
          'the take lands the tree and the declaration states its cards, so a card neither states stands written nowhere',
      );
    }
    kept.push([where, { kind: where.split('/').pop() === TREE_PACKAGE_MANIFEST ? 'json' : 'toml', text: held ?? '' }]);
  }
  return new Map(kept.map(([where, held]) => [snapshotCardKey(where), held]));
}

/// One listed member stands as its card, and the root stands as the tree's own: every card below a member is a package that member
/// carries rather than one the tree installs, so the member's own card is the card of the closure. A tree that lists no member
/// stands its frontends at the roots in `sync.frontend` and nowhere else.
export function frontendCards(project) {
  const listed = workspaceFiles(project, treeCopyRoot(project));
  return new Map(
    [...snapshotSections(project)].filter(([where]) => {
      if (where.split('/').pop() !== TREE_PACKAGE_MANIFEST) return false;
      const at = directoryOf(where);
      if (listed.length !== 0) return listed.includes(at === '' ? '.' : at);
      return frontendRoots(project).some((root) => (root === '.' ? '' : root) === at);
    }),
  );
}

/// The one card a tree states its members in stands on the take, and no tree states it twice: a second card of that name
/// where the tree's own crate card stands is which crate the tree's dependencies stand written in.
function snapshotReadingProblem(declared) {
  const why = memberCardProblem(declared);
  if (why === null) return null;
  return `${treeCopyRoot(declared)} carries ${why}`;
}

function memberCardProblem(project) {
  const own = snapshotMemberOf(project);
  if (own === '') return null;
  return own === crateCardOf(project)
    ? null
    : `${TREE_MANIFEST} and ${own} both, and a tree states its dependencies in one crate`;
}

/// The card a tree states its members in stands where the crate that tree hands in stands, read off the same declaration the
/// member is: a tree whose crate stands at its root states the card at that root, and a tree whose crate stands below the
/// directory its shell was built in states the card at that directory, below the tree's own frontend card.
export function snapshotMemberOf(project) {
  return mechanism(project) === 'python-payload' ? '' : crateCardOf(project);
}

export function snapshotMemberText(project) {
  const declared = declarationOf(project);
  const where = snapshotMemberOf(declared);
  const held = snapshotSections(declared).get(where);
  if (held === undefined || held.text === '') {
    throw new Error(
      `[absorbed-sources] neither the mirror of ${declared.id} nor the line the take runs on carries ${where}, so the member manifest ` +
      `the mirror derives from ${declared.id} stands written nowhere`,
    );
  }
  return held.text;
}

function snapshotCardKey(where) {
  return where;
}

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

/// The directories a tree reads as workspaces of their own: a directory that carries a card written in the workspace
/// dialect, and the directory a frontend root of that tree stands under. A command a card states with `--dir` is resolved
/// from the directory that card stands in, and each of those targets is a directory pnpm and vite read as a workspace of its
/// own; a tree's set is therefore its own workspaces together with every directory a script of its stated cards reaches.
export function workspaceDirectories(project) {
  const taken = takeCards(project);
  const found = new Set();
  for (const where of taken.keys()) {
    if (where.split('/').pop() === WORKSPACE_CARD_NAME) found.add(directoryOf(where));
  }
  for (const root of frontendRoots(project)) {
    found.add(directoryOf(root === '.' ? TREE_PACKAGE_MANIFEST : `${root}/${TREE_PACKAGE_MANIFEST}`));
  }
  let added = true;
  while (added) {
    added = false;
    for (const [where, section] of taken) {
      if (where.split('/').pop() !== TREE_PACKAGE_MANIFEST) continue;
      const holds = directoryOf(where);
      if (holds !== '' && !found.has(holds)) continue;
      for (const target of directoryCommands(section.text)) {
        const at = resolvedPlace(holds, target);
        if (at === null || found.has(at)) continue;
        found.add(at);
        added = true;
      }
    }
  }
  return [...found];
}

/// The one card name a directory is written as a workspace of its own under.
export const WORKSPACE_CARD_NAME = 'pnpm-workspace.yaml';

function directoryOf(where) {
  return where.includes('/') ? where.slice(0, where.lastIndexOf('/')) : '';
}

/// The place a stated directory command names, read from the directory the card stating it stands in: a target that climbs
/// above the tree states no directory of that tree.
export function resolvedPlace(from, target) {
  const parts = from === '' ? [] : from.split('/').filter((part) => part !== '' && part !== '.');
  for (const segment of target.replace(/\\/g, '/').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length === 0) return null;
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return parts.join('/');
}

/// Every directory one card of a tree states as a place its scripts run a command in: the `--dir` a package manager is
/// handed, which is the one reading the cards of these trees write.
export function directoryCommands(text) {
  const held = [];
  let card;
  try {
    card = JSON.parse(text);
  } catch {
    return held;
  }
  for (const command of Object.values(card.scripts ?? {})) {
    if (typeof command !== 'string') continue;
    for (const found of command.matchAll(/--dir\s+(\S+)/gu)) held.push(found[1].replace(/^['"]|['"]$/gu, ''));
  }
  return held;
}

const SPEAKS_ALONE = Object.freeze({
  names: 'speaksAloneNames',
  prefixes: 'speaksAlonePrefixes',
  suffixes: 'speaksAloneSuffixes',
  directories: 'speaksAloneDirectoryNames',
  under: 'speaksAloneUnder',
});

const EXCLUDED_CRATES = 'excludedCrates';

/// The directories a tree carries and does not take: each stands below the tree root with the names it is rooted on, and the
/// one card of each stands written below it.
function excludedCrates(manifest) {
  const face = manifest[EXCLUDED_CRATES];
  if (face === undefined) return [];
  if (!Array.isArray(face)) {
    throw new Error(`[absorbed-sources] ${EXCLUDED_CRATES} in the strip manifest is no array, so no directory states what the take leaves`);
  }
  for (const crate of face) {
    if (typeof crate !== 'string' || crate === '' || crate.startsWith('/') || crate.split('/').includes('..')) {
      throw new Error(
        `[absorbed-sources] ${EXCLUDED_CRATES} in the strip manifest names ${JSON.stringify(crate)}, and a directory written there ` +
          'states a path below the tree root',
      );
    }
  }
  return face;
}

/// Whether a step of a tree's path is the directory a take leaves where it stands: it is a whole path below the tree root, and
/// the entries the take leaves are the directory itself and the one card the mirror needs below it — the card of the crate that
/// speaks from the repository root. Read against the tree root itself the answer is false, so the bench the tree stands on is
/// never one the take left.
function leftByTake(manifest, path, root = '') {
  if (root !== '' && path === root) return false;
  const parts = path.split('/').filter((part) => part !== '');
  return excludedCrates(manifest).some((crate) => {
    const named = crate.split('/').filter((part) => part !== '');
    return named.length !== 0 && named.length === parts.length && named.every((part, at) => parts[at] === part);
  });
}

function speaksAlone(project, root, manifest, name, above, directory) {
  const named = (key) => {
    const face = manifest[SPEAKS_ALONE[key]];
    if (!Array.isArray(face)) {
      throw new Error(`[absorbed-sources] \`${SPEAKS_ALONE[key]}\` in the strip manifest is no array, so a name it states leaves nowhere`);
    }
    return face;
  };
  const here = [...above, name].join('/');
  if (workspaceMember(project, root, here)) return false;
  if (directory && named('directories').includes(name)) return true;
  if (named('names').includes(name) && !workspaceCards(project, root).has(here)) return true;
  if (directory) return false;
  if (named('prefixes').some((prefix) => name.startsWith(prefix))) return true;
  if (named('suffixes').some((suffix) => name.endsWith(suffix))) return true;
  return named('under').some((rule) => {
    if (typeof rule?.directory !== 'string' || rule.directory === '') {
      throw new Error(`[absorbed-sources] a \`${SPEAKS_ALONE.under}\` rule names no \`directory\`, so nothing says where below a rule acts`);
    }
    if (!above.includes(rule.directory)) return false;
    return (rule.filePrefixes ?? []).some((prefix) => name.startsWith(prefix)) || (rule.fileNames ?? []).includes(name);
  });
}

/// The card a crate is built from is the one file the workspace root reads a member at, and a member the root lists answers no
/// card: the card is the promise a member stands on, so it leaves by no name rule and only `excludedCrates` takes one.
export function stripManifest(project) {
  const face = declaration().strip;
  if (typeof face !== 'object' || face === null || Array.isArray(face)) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} states no \`strip\` table, so no name states what a take leaves`);
  }
  return { project, ...face };
}

/// The rules act on the copy the caller walks, and the member list they read is the list that copy states: a tree stripped on the
/// take answers its own root card and the copy the take is laid from states the same list, so one predicate answers one tree.
export function stripRules(project) {
  const face = stripManifest(project);
  return {
    strip: (entry, where = '', root = treeCopyRoot(project)) => {
      const named = nameOf(entry);
      const at = where === '' ? packageManagerRoot(project) : where;
      if (memberList(existsSync(join(root, TREE_WORKSPACE_CARD)), named, at)) return false;
      if (rootCard(entry, at)) return false;
      return leftByTake(face, at === '' ? named : `${at}/${named}`, at)
        || speaksAlone(project, root, face, named, at.split('/').filter((part) => part !== ''), isDirectoryEntry(entry));
    },
  };
}

function nameOf(entry) {
  return typeof entry === 'string' ? entry : entry.name;
}

/// A tree's root cards are the two files that tree is built from, and the tree root is the one place the take keeps a card of
/// either name: a card of that name below any other directory is a card a member carries, and that member is no crate this tree
/// hands in. A rule stated by bare name takes every card of the name, and the tree's own card is one of them, so the two are
/// answered here and no rule of the table reaches them.
const ROOT_CARDS = Object.freeze([TREE_MANIFEST, TREE_PACKAGE_MANIFEST]);

function rootCard(entry, at) {
  if (isDirectoryEntry(entry) || !ROOT_CARDS.includes(nameOf(entry))) return false;
  const inside = at.split('/').filter((part) => part !== '' && part !== '.');
  return !inside.includes('..') && inside.length === 0;
}

function isDirectoryEntry(entry) {
  return typeof entry !== 'string' && entry.isDirectory();
}

/// Whether a file is the member list a tree's frontends are read from: the workspace card a take carries at the tree root, where
/// the tree states one. That card is the only one a tree's own root card installs beside, and every other card of the name stands
/// at a root the tree states for itself, so it is a package the tree carries rather than the list of the members it installs.
function memberList(members, entryName, where) {
  return entryName === TREE_WORKSPACE_CARD && members && where.split('/').every((part) => part === '');
}

/// The workspace files a tree states for itself, read off the copy the caller acts on: every reader asks this, so a pattern stands
/// expanded against the tree the copy lays, and a pattern that names no directory stands in the card and names no member. The
/// take is the copy in place only while it carries no workspace card, and it carries no card of its own when the tree states none.
function workspaceFiles(project, root) {
  const held = workspaceMembers(root);
  if (held !== null) return held;
  const taken = takeRoot(project);
  return resolve(taken) === resolve(root) || !existsSync(join(taken, TREE_WORKSPACE_CARD)) ? [] : workspaceMembers(taken);
}

export function workspaceMembers(root) {
  return existsSync(join(root, TREE_WORKSPACE_CARD)) ? listedMembers(root) : null;
}

/// The members one workspace card lists, as the places they stand at below the directory the card stands in: a pattern the card
/// states is answered by the directories that hold a card below it, and every other row is the place it names with the root
/// written as no place at all. A tree that states a card of its own holds the root as a package, and a list that names the root
/// as a place below it names a package no directory there holds.
function listedMembers(root) {
  const listed = [];
  let table = null;
  for (const line of splitLines(readFileSync(join(root, TREE_WORKSPACE_CARD), 'utf8')).map(contentOf)) {
    const named = /^([A-Za-z][A-Za-z0-9]*):(?:\s+(.*))?$/.exec(line);
    if (named !== null) {
      table = named[1];
      if (table === 'packages' && named[2] !== undefined) {
        listed.push(...statedWorkspaceMembers(named[2]).map((one) => (one === '.' ? '' : one)));
      }
      continue;
    }
    if (table !== 'packages' || !/^\s*-\s+\S/.test(line)) continue;
    const entry = /^\s*-\s+(?:"([^"]*)"|'([^']*)'|([^#'"]*?))\s*(?:#.*)?$/.exec(line);
    if (entry === null) continue;
    const stated = entry[1] ?? entry[2] ?? entry[3];
    listed.push(stated === '.' ? '' : stated);
  }
  const members = [];
  for (const one of listed) {
    if (!one.includes('*')) {
      members.push(one.replace(/\/+$/, '').replace(/^\.\//, ''));
      continue;
    }
    const base = one.slice(0, one.indexOf('*')).replace(/\/+$/, '');
    const below = base === '' ? root : join(root, ...base.split('/'));
    if (!existsSync(below)) continue;
    for (const entry of readdirSync(below, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const named = base === '' ? entry.name : `${base}/${entry.name}`;
      if (existsSync(join(below, entry.name, TREE_PACKAGE_MANIFEST))) members.push(named);
    }
  }
  return members;
}

/// The rows a `packages` table states on its own name: a table written as no sequence states none, and one written in the flow
/// form states the rows between its brackets.
function statedWorkspaceMembers(stated) {
  const held = stated.replace(/(^|\s)#.*$/, '').trim();
  if (held === '') return [];
  if (!held.startsWith('[') || !held.endsWith(']')) {
    throw new Error(
      `[absorbed-sources] a tree states \`packages:\` ${JSON.stringify(stated)}, which is no sequence of members, so the members ` +
        'its install resolves stand unread',
    );
  }
  return held.slice(1, -1).split(',').map((one) => one.trim().replace(/^["']|["']$/gu, '')).filter((one) => one !== '');
}

/// Whether one file of a tree is the card its own member list holds: a member stands as the list states it, and the two cards that
/// name a member's install are that member's own. A directory stands under a member by another answer, the pattern the list states.
function workspaceMember(project, root, at) {
  const parts = at.split('/');
  const card = parts.pop();
  const holds = parts.join('/');
  return (card === TREE_PACKAGE_MANIFEST || card === TREE_WORKSPACE_CARD) && workspaceFiles(project, root).includes(holds);
}

/// Every card of a tree its own list holds, written as the place each one stands at below the tree root: the card of each member,
/// and the workspace card a member states for the members inside it.
function workspaceCards(project, root) {
  return new Set(workspaceFiles(project, root).flatMap((member) => (
    member === '.' ? [TREE_PACKAGE_MANIFEST] : [`${member}/${TREE_PACKAGE_MANIFEST}`, `${member}/${TREE_WORKSPACE_CARD}`]
  )));
}

export const NATIVE_ONLY_EDGES = ['wry = { workspace = true }', 'webview2-com = { workspace = true }'];

export const MEMBER = 'member';
export const EXCLUDED = 'excluded';

/// The card a tree states for the desktop shell, written without the two edges it states on macOS alone: the tree names
/// `wry` and `webview2-com` over the Windows surface, where the shell it builds is the webview the crate itself reaches, and
/// the two edges stand under `[target.'cfg(target_os = "macos")'.dependencies]` beside it.
export function cutCard(card, text) {
  if (!card.split(/[\\/]/).join('/').endsWith(nativeOnlyCards()[0])) return text;
  const lines = text.split(/(?<=\n)/);
  const inside = nativeOnlyBlock(lines);
  const leaving = NATIVE_ONLY_EDGES.filter((edge) => inside.some((line) => line.trim() === edge));
  if (leaving.length === 0) return text;
  return lines.filter((line) => !leaving.includes(line.trim())).join('');
}

export function nativeOnlyCards() {
  return [join('src', 'apps', 'desktop', TREE_MANIFEST)];
}

function nativeOnlyBlock(lines) {
  const open = lines.findIndex((line) => /^\s*\[target\./.test(line) && line.includes('macos'));
  if (open < 0) return [];
  let end = lines.length;
  for (let at = open + 1; at < lines.length; at += 1) {
    if (/^\s*\[/.test(lines[at])) {
      end = at;
      break;
    }
  }
  return lines.slice(open + 1, end);
}

function withinBlock(lines, block) {
  const open = lines.findIndex((line) => line.trim() === `[${block}]`);
  if (open < 0) return [];
  let end = lines.length;
  for (let at = open + 1; at < lines.length; at += 1) {
    if (/^\s*\[/.test(lines[at])) {
      end = at;
      break;
    }
  }
  return lines.slice(open + 1, end);
}

/// Every place a tree states for itself under `sync` is written as the part of it below `root`, and `root` is the one place
/// the tree's stand is written: a key that carries the root's own segments states the tree's location a second time, and a
/// place read down from a root already taken off would find the two statements disagreeing. A key of the package-manager
/// face states a place below the tree root, and a tree landed as a payload reaches no package manager root: that tree answers
/// the tree root and no directory of its own.
function syncPath(project, key) {
  if (PACKAGE_MANAGER_KEYS.includes(key) && mechanism(project) === 'python-payload') return '';
  const declared = project?.sync?.[key];
  if (typeof declared !== 'string' || declared === '') {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares no \`sync.${key}\``);
  }
  if (declared.startsWith('/') || declared.includes('\\') || declared.includes('..')) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.${key}\` as ${JSON.stringify(declared)}, which is no path ` +
        'inside its declared root',
    );
  }
  const segments = declared.replace(/\/+$/, '').split('/').filter((part) => part !== '' && part !== '.');
  const root = typeof project?.root === 'string' ? project.root : '';
  const carried = root.replace(/\/+$/, '').split('/').filter((part) => part !== '');
  if (carried.length > 0 && segments.length > carried.length && carried.every((segment, index) => segments[index] === segment)) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.${key}\` as ${JSON.stringify(declared)}, which carries the ` +
        `segments of its declared root \`${root}\`: that key is written as the place below the root, and the root is where the ` +
        'tree stands',
    );
  }
  return segments.join('/');
}

function syncDirectory(project, key) {
  const declared = project?.sync?.[key];
  return declared === undefined ? '' : syncPath(project, key);
}

export function packageManifestPath(project) {
  return syncPath(project, 'packageManifest');
}

export const PACKAGE_MANAGER_KEYS = Object.freeze(['packageManifest', 'shellDirectory']);

/// The directory a tree's package manager roots at: the card the tree states, and the tree root where that tree states none.
function packageManagerRoot(project) {
  const at = packageManifestPath(project);
  return at === '' ? '' : directoryOf(at);
}

/// The directory a tree keeps its shell in, stated as the place it stands at below the tree root: a tree whose shell the
/// mirror does not take reads its frontend at the tree root and states no such directory.
export function shellDirectory(project) {
  return syncDirectory(project, 'shellDirectory');
}

/// The directory a single-crate tree keeps the crate it hands in at, stated as the place it stands at below the tree root: the
/// member the mirror carries, the card that member is read against and the crate that card names all stand there. A tree that
/// states no such directory stands its crate at the root, where the tree's own frontend card stands beside it.
export function crateDirectoryPath(project) {
  const declared = project?.sync?.backendDirectory;
  if (declared === undefined) return '';
  return syncPath(project, 'backendDirectory');
}

/// The card a single-crate tree stands a member on is the card the tree carries below the crate directory the mirror lays:
/// the tree hands in its sources as they stand, so a card kept beside them and a member listed at the directory that carries
/// it name one crate, and a card kept anywhere else names a crate the tree does not carry.
export function crateCardOf(project) {
  if (mechanism(project) === 'python-payload') {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` carries no crate card: a tree landed as a payload reaches no Cargo ` +
        'face, so no members, no dependency table and no lock of it stand written anywhere',
    );
  }
  const directory = crateDirectoryPath(project);
  if (project?.sync?.backendDirectory !== undefined && project.sync.backendDirectory !== directory) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.backendDirectory\` as ` +
        `${JSON.stringify(project.sync.backendDirectory)} and stands its sources at ${JSON.stringify(directory)}, and a card read ` +
        'at one of the two is the crate read at the other place',
    );
  }
  return directory === '' ? TREE_MANIFEST : `${directory}/${TREE_MANIFEST}`;
}

/// The directory a single-crate tree hands in stays where it stands while the crate below it becomes a member: a tree whose
/// directory carries nothing but the window gives that directory up whole, and a tree that states no directory states none to give.
export function shellIsGivenUp(project) {
  if (mechanism(project) === 'cargo-workspace') return shellDirectory(project) !== '';
  return shellDirectory(project) === '';
}

export function memberEntry(project) {
  return workspaceRow(project, crateDirectoryPath(project));
}

export function crateMemberEntry(project) {
  return crateDirectoryPath(project);
}

export function memberCard(project) {
  return workspaceRow(project, crateCardOf(project));
}

export function strippedDirectoryPath(project, root = projectRoot(project)) {
  return join(root, ...syncPath(project, 'shellDirectory').split('/').filter(Boolean));
}

/// The directory a tree's shell was built in, read off the one directory that tree states for it: where that directory is the
/// shell's layer and no crate's the tree gives it up whole, and where the crate the tree hands in stands below it the directory
/// stays and its window card is what leaves. A workspace tree states no window and so no directory of its own, and a tree landed
/// as a payload reaches no Cargo face and states neither.
export function productFace(project) {
  if (mechanism(project) === 'cargo-workspace') {
    if (shellDirectory(project) !== '') {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` states members of its own card and names ` +
          `\`sync.shellDirectory\` as ${JSON.stringify(project?.sync?.shellDirectory)}: a tree that gives no window up gives up ` +
          'no directory',
      );
    }
    return { face: 'None', directory: null };
  }
  if (mechanism(project) === 'python-payload') return { face: 'None', directory: null };
  const directory = shellDirectory(project);
  if (directory === '') {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` is a single crate and names no \`sync.shellDirectory\`: the directory ` +
        'its shell stands in is the directory that shell is given up with, and that is the layer this step reads',
    );
  }
  const crate = crateDirectoryPath(project);
  if (crate !== '' && (crate === directory || crate.startsWith(`${directory}/`))) {
    return { face: 'Window', directory };
  }
  return { face: 'Directory', directory };
}

export const productShell = productFace;

export const SHELL_KEY = '_shell';

const SHELL_INTERNAL = 'bench';

const SHELL_OWN_KEYS = ['_comment', 'crate', 'frame'];

export function shellFace() {
  const named = declaration()?.[SHELL_KEY];
  if (named === undefined || named === null) return null;
  if (typeof named !== 'string' || named === '' || named.startsWith('/') || named.includes('..')) {
    throw new Error(
      `[absorbed-sources] ${DECLARATION_PATH} names ${SHELL_KEY} as ${JSON.stringify(named)}, which is no path to a file of ` +
        'this repository',
    );
  }
  const where = join(REPO_ROOT, ...named.replace(/^\.\//, '').split('/'));
  if (!existsSync(where)) {
    throw new Error(`[absorbed-sources] ${where} stands nowhere, and it is the shell face this repository states for itself`);
  }
  let held;
  try {
    held = JSON.parse(readFileSync(where, 'utf8'));
  } catch (error) {
    throw new Error(`[absorbed-sources] ${where} does not read as JSON (${error.message}), so the shell face stands nowhere`);
  }
  const card = { ...held, build: { ...held.build } };
  delete card.build[SHELL_INTERNAL];
  for (const key of SHELL_OWN_KEYS) delete card[key];
  return { where, bench: held.build?.[SHELL_INTERNAL] ?? null, crate: held.crate, frame: held.frame, card };
}

/// The window card a tree's shell is drawn from, as the directories it stands below: read by the door that hands out the face
/// and by no reader that takes the path itself, so a tree whose shell the declaration gives no window for answers `[]` here
/// and never a path a caller splits. The face is read once and handed on, and a caller reaches it through this answer alone.
export function shellFrameDirectories(project) {
  const face = shellFace();
  if (face === null) return [];
  const frame = face.frame?.[project.id];
  if (typeof frame !== 'string' || frame === '') {
    throw new Error(`[absorbed-sources] the shell face names no window card for ${project.id}, so that tree's window is drawn from nothing`);
  }
  return frame.split('/').filter((part) => part !== '' && part !== '.');
}

export function buildConfigFiles(project) {
  return declaredFiles(project, 'buildConfigFiles');
}

function declaredFiles(project, key) {
  const declared = project?.sync?.[key];
  if (!Array.isArray(declared) || declared.length === 0) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` declares no \`sync.${key}\`, so the take has no list of ` +
        'the build inputs it must find standing in that tree',
    );
  }
  for (const entry of declared) {
    if (typeof entry !== 'string' || entry === '' || entry.startsWith('/') || entry.includes('..')) {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` names \`sync.${key}\` entry ${JSON.stringify(entry)}, ` +
          'which is not a path inside its declared root',
      );
    }
  }
  return [...declared];
}

export const MECHANISMS = Object.freeze(['cargo-workspace', 'single-crate', 'python-payload']);

export function mechanism(project) {
  const declared = project?.sync?.mechanism;
  if (!MECHANISMS.includes(declared)) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` declares \`sync.mechanism\` as ${JSON.stringify(declared)}, ` +
        `which is not one of ${MECHANISMS.join(', ')}`,
    );
  }
  return declared;
}

/// The one crate a single-crate tree hands in stands where that tree states it, and a tree that states its crates as members
/// of its own card hands in none: the crate a member stands for is a directory that card names, and a crate directory read off a
/// workspace tree is a second statement of its members.
export function assertMechanismPairing(project) {
  if (mechanism(project) === 'cargo-workspace') {
    if (crateCardOf(project) !== TREE_MANIFEST) {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` states members of its own card and hands in ` +
          `the card ${JSON.stringify(crateCardOf(project))}: its own card is the one at its root`,
      );
    }
    return 'none';
  }
  return 'required';
}

export const ROOT_MEMBERSHIPS = Object.freeze(['pnpm-closure', 'mini-app-payload', 'own-resolver', 'nsh-app']);

export function frontendDestinations(project) {
  const declared = frontend(project);
  if (declared === null) return [];
  return declared.roots.map((root) => ({
    path: root.path === '.' ? project.root : `${project.root}/${root.path}`,
    membership: root.membership,
  }));
}

export function frontend(project) {
  const declared = project?.sync?.frontend;
  if (declared === undefined || declared === null) return null;
  if (typeof declared !== 'object' || Array.isArray(declared)) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares \`sync.frontend\` as ${JSON.stringify(declared)}, which is not an object`);
  }
  const roots = declared.roots;
  if (!Array.isArray(roots) || roots.length === 0) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares \`sync.frontend\` with no root, so the key describes nothing`);
  }
  for (const root of roots) {
    if (typeof root !== 'object' || root === null) {
      throw new Error(`[absorbed-sources] the project \`${project?.id}\` names a \`sync.frontend\` root as ${JSON.stringify(root)}, which does not say where it goes`);
    }
    if (typeof root.path !== 'string' || root.path === '' || root.path.startsWith('/') || root.path.includes('..')) {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` names \`sync.frontend\` root path ${JSON.stringify(root.path)}, ` +
          'which is not a path inside its declared root',
      );
    }
    if (!ROOT_MEMBERSHIPS.includes(root.membership)) {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` names \`sync.frontend\` root ${JSON.stringify(root.path)} with ` +
          `membership ${JSON.stringify(root.membership)}, which is not one of ${ROOT_MEMBERSHIPS.join(', ')}`,
      );
    }
  }
  if (mechanism(project) === 'python-payload') {
    if (typeof declared.build !== 'string' || declared.build === '') {
      throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares \`sync.frontend.build\` in no place`);
    }
    return { roots: roots.map((root) => ({ path: root.path, membership: root.membership })), build: declared.build };
  }
  return { roots: roots.map((root) => ({ path: root.path, membership: root.membership })) };
}

export function frontendRoots(project) {
  const declared = frontend(project);
  if (declared === null) return [];
  return declared.roots.map((root) => root.path);
}

export function payloadFrontendRoot(project) {
  const declared = frontend(project);
  if (declared === null) return null;
  const held = declared.roots.filter((root) => root.membership === 'mini-app-payload');
  if (held.length === 0) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names no \`sync.frontend\` root as \`mini-app-payload\`, ` +
        'so no root of it is landed as the MiniApp',
    );
  }
  if (held.length > 1) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names ${held.map((root) => JSON.stringify(root.path)).join(', ')} as ` +
        '`mini-app-payload`, and one root has one destination',
    );
  }
  return held[0].path;
}

export function frontendMembership(project, root) {
  const declared = frontend(project);
  if (declared === null) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares no \`sync.frontend\`, so ${JSON.stringify(root)} has no membership`);
  }
  const held = declared.roots.find((entry) => entry.path === root);
  if (held === undefined) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names no \`sync.frontend\` root ${JSON.stringify(root)} among ` +
        `${declared.roots.map((entry) => entry.path).join(', ')}, so nothing says where that frontend goes`,
    );
  }
  return held.membership;
}

/// The card this repository states at its own root is the one answer to what the workspace it builds is, and a tree's root card
/// is a card of that tree alone: a key the seed states is a key the mirror reads off the seed, so a tree that states the same key
/// states a second answer to one question and the seed's answer is the one the chain runs on.
const SEED_CARD = join(REPO_ROOT, TREE_PACKAGE_MANIFEST);

/// The keys of the seed's root card that fix the workspace rather than describe a tree: the one place the chain reads whether the
/// card it builds in is private, which package manager resolves its install, and which runtime runs it. A tree states its own
/// answer to every one of them, and the mirror is the card the chain runs on, so it answers with the seed's.
const SEED_CARD_KEYS = ['private', 'packageManager', 'engines'];

export function seedCardKeys() {
  if (!existsSync(SEED_CARD)) return new Map();
  let held;
  try {
    held = JSON.parse(readFileSync(SEED_CARD, 'utf8'));
  } catch (error) {
    throw new Error(
      `[absorbed-sources] ${SEED_CARD} does not read as JSON (${error.message}), so the keys the mirror is answered with stand read nowhere`,
    );
  }
  return new Map(SEED_CARD_KEYS.filter((key) => held[key] !== undefined).map((key) => [key, held[key]]));
}

/// A tree's root card as the card the chain runs on: the keys a tree states stand as it states them, and the keys the seed fixes
/// are written over them from the seed. A card the seed states a key in and a tree states no card for is no card the mirror reads,
/// so the answer is the seed's card with the tree's own keys beside it, and a key the seed states an answer for stands once.
export function seedRootCard(text, keys = seedCardKeys()) {
  let card;
  try {
    card = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `[sync-absorbed-frontend] the root card a tree states does not read as JSON (${error.message}), so the keys the seed fixes stand written nowhere`,
    );
  }
  for (const [key, value] of keys) card[key] = value;
  const terminator = text.includes('\r\n') ? '\r\n' : '\n';
  return `${JSON.stringify(card, null, 2).split('\n').join(terminator)}${terminator}`;
}
