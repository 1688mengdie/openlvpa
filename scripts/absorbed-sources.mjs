#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { targetDir } from './target-dir.mjs';
import { entriesOfTables, contentOf, lineTerminator, splitLines, tableEntries, tableLines } from './toml-lines.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : resolve(SCRIPT_DIR, '..');

export const DECLARATION_PATH = join(SCRIPT_DIR, 'absorbed-sources.json');

export const TREE_MANIFEST = 'Cargo.toml';

export const TREE_PACKAGE_MANIFEST = 'package.json';

export const TREE_WORKSPACE_CARD = 'pnpm-workspace.yaml';

/// 声明面只有这一处读法：缺件即停，读到的一整份交出去。
function declaration() {
  if (!existsSync(DECLARATION_PATH)) {
    throw new Error(`[absorbed-sources] the declaration is missing: ${DECLARATION_PATH}`);
  }
  return JSON.parse(readFileSync(DECLARATION_PATH, 'utf8'));
}

function readDeclaration() {
  return declaration()?.projects;
}

/// 仓根卡上的设置与树、补丁、前端根、payload 并列在这份声明面上：本仓自己定的一条写在这里，不在任何一棵树里。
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

/// 一棵树落在哪里只有一处答：`root`。旧键 `heldNames` 只写这棵树的旧名，落位靠 `root` 末段巧合相同才成立，读它的地方
/// 只会把一个真名当成第二个 root，故读到即停，改在声明面上。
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
    for (const key of ['id', 'root', 'url', 'branch', 'stripManifest']) {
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

/// A file a tree states, read at the one copy the chain keeps past its formation: the mirror is the copy every step of the
/// chain reads, and the take the strip acts on is dissolved with it. A place the mirror holds no copy of stops the run by name
/// rather than by a read that finds nothing.
export function resolveTake(id, relative) {
  const project = absorbedProjects().find((entry) => entry.id === id);
  if (project === undefined) {
    throw new Error(`[absorbed-sources] no project \`${id}\` is declared, so ${relative} is read below none`);
  }
  const at = join(mirrorRoot(project), ...relative.split('/').filter((part) => part !== '' && part !== '.'));
  if (existsSync(at)) return at;
  throw new Error(`[absorbed-sources] ${mirrorRoot(project)} carries no ${relative}, so no step reads it`);
}

/// The runner's own card is the workspace the CLI builds the runner from: it stands below the tree the mirror lays, and the
/// release the CLI is taken at is the release that card states.
export function nativeCard() {
  return resolveTake('openbitfun', NATIVE_CARD);
}

export function projectRoot(project) {
  return join(REPO_ROOT, ...project.root.split('/'));
}

export function mirrorRoot(project) {
  return projectRoot(project);
}

/// Every member this repository states in its own workspace cards is written from the repository root to the
/// directory it stands at in the mirror: the mirror is the one place a member stands and the one place it is read.
export function mirrorMember(project, entry) {
  const under = relative(REPO_ROOT, mirrorRoot(project)).split('\\').filter((part) => part !== '' && part !== '.');
  const inside = entry.split('/').filter((part) => part !== '' && part !== '.');
  return [...under, ...inside].join('/');
}

export function frontendMember(project, entry) {
  return mirrorMember(project, entry);
}

export function takeRoot(project) {
  return join(targetDir(), 'take', project.id);
}

export function settleRoot(project) {
  return join(targetDir(), 'settle', project.id);
}

/// The one place the root's lock stands: a crate cargo is started in resolves the card above it, and the card a tree
/// carries at its root is the one cargo reaches from every crate below, so the lock the root states stands there.
export function lockPath(root = REPO_ROOT) {
  return join(root, 'Cargo.lock');
}

export function stripManifestPath(project) {
  return join(REPO_ROOT, ...project.stripManifest.split('/'));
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

/// 一处凭据边落进的那张表：卡片自己的 `[dependencies]`。落点只此一处答。
const MEMBER_DEPENDENCIES_TABLE = 'dependencies';

/// 补丁要求的根表那一行只有这一个写者：它写在 `.lvpa/settle/` 的卡上，与「剥离后成码」同一条链，合成仓根那一步读的就是这一份。
const ROOT_DEPENDENCIES_TABLE = 'workspace.dependencies';

const SNAPSHOT_CARD_NAMES = [TREE_MANIFEST, TREE_PACKAGE_MANIFEST];

const CARRIED_EDGE_TABLES = /^(target\..*\.)?(dependencies|build-dependencies)$/;

const ROOT_TABLE = /^workspace\.dependencies$/;

/// The crates `patches/` requires of one tree, read once from the one place the declaration is read: a tree that requires one
/// crate on two cards requires it once, and the row a member resolves is the union of the features those cards name.
function requiredCrates(project) {
  const held = new Map();
  for (const { tree, key, features } of declaredPatchCrates()) {
    if (tree !== project.id && tree !== project.root) continue;
    const at = held.get(key) ?? { key, features: [] };
    for (const name of features) if (!at.features.includes(name)) at.features.push(name);
    held.set(key, at);
  }
  return [...held.values()];
}

/// The place a required crate stands, read off the cards the tree states in the mirror: the row a card of the tree states
/// stands at a place of the tree, so the copy a card is read at is the copy the tree stands at. The snapshot of this round is
/// the text `carriedRootRows()` writes below, so a row read off it answers where that write has been, not where the crate stands.
function cratePlaces(project, key) {
  const places = [];
  const root = mirrorRoot(project);
  for (const where of statedWheres(project)) {
    const at = join(root, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (!existsSync(at)) continue;
    const text = readFileSync(at, 'utf8');
    for (const table of dependencyTables(text)) {
      for (const entry of tableEntries(text, table, `${project.id}/${where}`)) {
        if (entry.key !== key) continue;
        const found = entry.value.match(/\bpath\s*=\s*"([^"]*)"/u);
        if (found !== null) places.push({ table, path: found[1].replace(/\\/gu, '/') });
      }
    }
  }
  const stated = new Set(places.map((one) => one.path));
  if (stated.size > 1) {
    throw new Error(
      `[absorbed-sources] ${project.id} states \`${key}\` at ${[...stated].join(' and ')}, and a crate patches/ requires stands at ` +
        'one place',
    );
  }
  return places[0] ?? null;
}

/// The place a required crate stands at below the mirror, as the row of it a card of that tree states names it.
export function cratePlacePath(project, key) {
  const place = cratePlaces(project, key);
  if (place === null) {
    throw new Error(
      `[absorbed-sources] patches/ requires \`${key}\` of ${project.id}, and no card of that tree states a place of it: a ` +
        'requirement stands on the row the tree states, and no row of it stands anywhere',
    );
  }
  return mirrorMember(project, place.path);
}

/// The row the root table states for one required crate: the place the crate stands at below the mirror and the features the
/// member cards declare for it, which are the two fields a requirement stands for and the whole of it.
export function rootEdgeOf(project, crate) {
  const fields = [`path = ${JSON.stringify(cratePlacePath(project, crate.key))}`];
  if (crate.features.length !== 0) fields.push(`features = [${crate.features.map((name) => JSON.stringify(name)).join(', ')}]`);
  return `${crate.key} = { ${fields.join(', ')} }`;
}

/// The one line a member card states for a required crate: the reach every member has of the root table, and the features the
/// member cards declare for it, so the reach carries the feature face the root table inherits to it.
export function memberEdgeOf(crate) {
  return `${crate.key} = { ${memberFields(crate).join(', ')} }`;
}

function memberFields(crate) {
  return ['workspace = true', ...(crate.features.length === 0 ? [] : [`features = [${crate.features.map((name) => JSON.stringify(name)).join(', ')}]`])];
}

/// The table a required crate lands in on a card: the table the tree states that crate at, and where the card no longer
/// carries that table the card's own `[dependencies]`, since a card states one row of one key.
export function requiredTable(project, crate, text) {
  const declared = cratePlaces(project, crate.key)?.table;
  return declared !== undefined && dependencyTables(text).includes(declared) ? declared : MEMBER_DEPENDENCIES_TABLE;
}

/// The dependency tables one card states: the heads of it a crate stands in, each read as the table it is.
function dependencyTables(text) {
  const heads = splitLines(text).map((line) => line.trim().match(/^\[([^\]]+)\]$/u)?.[1].trim() ?? '');
  return heads.filter((head) => CARRIED_EDGE_TABLES.test(head));
}

/// The crates `requiredCrates()` answers for those one card's edges name: the two writes and the one reader of a requirement
/// take the same subset through this, so a crate is written on the root card and on a member card under the one feature face.
function requiredAmong(project, crates) {
  return requiredCrates(project).filter((crate) => crates.some((one) => one.key === crate.key));
}

/// The reread of a card that already carries the reach: whether the row the card states names the features the declaration
/// names, and whether the root table holds a row of that crate at all. A card whose reach names another feature face and a root
/// table that stands nowhere are both a requirement no row answers, and each stops the write by name.
function reachProblems(project, where, text, crates) {
  const problems = [];
  const lines = splitLines(text).map(contentOf);
  const stated = new Map(tableEntries(text, MEMBER_DEPENDENCIES_TABLE, where).map((entry) => [entry.key, entry.value]));
  for (const crate of requiredAmong(project, crates)) {
    const value = stated.get(crate.key);
    if (value === undefined) continue;
    const missing = crate.features.filter((name) => !featureNames(value).includes(name));
    if (missing.length !== 0) {
      problems.push(
        `${where} states \`${crate.key}\` without ${missing.map((name) => `\`${name}\``).join(', ')}, and the declaration ` +
          'names it on that crate',
      );
    }
  }
  if (problems.length === 0 && tableEnd(lines, ROOT_DEPENDENCIES_TABLE) < 0) {
    const keys = requiredAmong(project, crates).map((crate) => crate.key);
    problems.push(
      `${where} carries no \`[${ROOT_DEPENDENCIES_TABLE}]\`, and \`${keys.join('`, `')}\` reaches it with \`workspace = true\``,
    );
  }
  return problems;
}

/// The feature names one row states: a row that names no feature answers `[]`, and every name stands bare, so the one name
/// a list holds as well as the first is read the same.
function featureNames(value) {
  const stated = value.match(/features\s*=\s*(\[[^\]]*\])/u)?.[1] ?? '[]';
  return [...stated.replace(/^\[/, '').replace(/\]$/, '').split(',')]
    .map((name) => name.trim().match(/^"(.*)"$/u)?.[1] ?? name.trim().match(/^'(.*)'$/u)?.[1] ?? name.trim())
    .filter((name) => name !== '');
}

/// The card of a tree with the crates its patches require standing in it: a requirement states the reach every member has of
/// the root table, with the features the declaration names for it, and a card a patch landed its body in is a member card. A
/// requirement lands in the table the card states the crate at, and in the table `target.'cfg(windows)'.dependencies` only
/// where that card states one: a crate a patch reads is read by the module the patch writes, which no target a card states
/// narrows. A card already carrying the reach is read once more against the declaration, so the lines this writes are the
/// ones a member resolves and no reach stands over a feature face the declaration left behind.
export function carriedPatchEdges(project, where, text, crates) {
  const landed = requiredAmong(project, crates);
  if (landed.length === 0) return text;
  const standing = new Set(tableEntries(text, MEMBER_DEPENDENCIES_TABLE, where).map((entry) => entry.key));
  const fresh = landed.filter((crate) => !standing.has(crate.key));
  if (fresh.length === 0) {
    const problems = reachProblems(project, where, text, crates);
    if (problems.length === 0) return text;
    throw new Error(`[absorbed-sources] ${project.id}: ${problems.join('; ')}`);
  }
  const run = lineTerminator(text) === '' ? '\n' : '\r\n';
  const lines = splitLines(text).map(contentOf);
  const added = [];
  for (const table of [...new Set(fresh.map((crate) => requiredTable(project, crate, text)))]) {
    const at = tableEnd(lines, table);
    if (at < 0) {
      throw new Error(
        `[absorbed-sources] the card ${where} of ${project.id} carries no \`[${table}]\`, and patches/ requires a crate that ` +
          'table is the reach of',
      );
    }
    added.push({ at, rows: fresh.filter((crate) => requiredTable(project, crate, text) === table).map((crate) => memberEdgeOf(crate)) });
  }
  for (const { at, rows: held } of added.sort((left, right) => right.at - left.at)) lines.splice(at, 0, ...held);
  return lines.join(run);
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

/// The root card a tree states, with the row of every crate `patches/` requires standing in `[workspace.dependencies]`: the
/// row is the place the crate stands at below the mirror and the features the member cards declare for it, which are one
/// crate's one row in the one table the members reach it through. A crate the root table already states holds that row, and
/// `reachProblems()` answers whether that row is the one a member reaches.
export function carriedRootRows(project, text, crates) {
  const landed = requiredAmong(project, crates);
  if (landed.length === 0) return text;
  const run = lineTerminator(text) === '' ? '\n' : '\r\n';
  const lines = splitLines(text).map(contentOf);
  const stated = new Set(entriesOfTables(text, ROOT_TABLE, ROOT_DEPENDENCIES_TABLE).map((entry) => entry.key));
  const fresh = landed.filter((crate) => !stated.has(crate.key));
  const at = tableEnd(lines, rootTableAt(lines) ?? -1);
  if (fresh.length !== 0) {
    if (at < 0) {
      throw new Error(
        `[absorbed-sources] ${project.id} states no \`[${ROOT_DEPENDENCIES_TABLE}]\` head and no \`${ROOT_DEPENDENCIES_TABLE}.<key>\` row ` +
          'in place of it, and the row a crate patches/ requires is read by every member out of that table',
      );
    }
    lines.splice(at, 0, ...fresh.map((crate) => rootEdgeOf(project, crate)));
  }
  return lines.join(run);
}

/// The line the `[workspace.dependencies]` head stands on: a card that opens the table and a card that opens it by its first
/// row are the one table, and a row written under either is a row of that table.
function rootTableAt(lines) {
  const open = lines.findIndex((line) => line.trim() === `[${ROOT_DEPENDENCIES_TABLE}]`);
  if (open >= 0) return open;
  const stated = new RegExp(`^\\s*${ROOT_DEPENDENCIES_TABLE.replace('.', '\\.')}\\.[A-Za-z0-9_-]+\\s*=`, 'u');
  return lines.findIndex((line) => stated.test(line));
}

/// One patch's replacements landed on one source text, read by the one rule this repository states for an anchor: a
/// `find` that stands exactly once is the span the patch means, and a `find` that stands zero or twice names no span.
/// Every `find` that stands any other number of times comes back in `lost`, so a patch whose anchors no longer stand in
/// the source it names reads as one that landed nothing rather than as one that changed nothing. The snapshot and the
/// mirror are two copies of one tree, so both are written by this reading rather than each deciding for itself whether a
/// patch is in.
export function patchSource(source, face) {
  const replacements = (face?.replacements ?? []).filter(
    (replacement) => typeof replacement?.find === 'string' && replacement.find !== '' && typeof replacement.replace === 'string',
  );
  const lost = replacements
    .map((replacement) => ({ find: replacement.find, count: source.split(replacement.find).length - 1 }))
    .filter((one) => one.count !== 1);
  const found = replacements
    .filter((replacement) => source.split(replacement.find).length - 1 === 1)
    .map((replacement) => {
      const at = source.indexOf(replacement.find);
      return { at, end: at + replacement.find.length, replace: replacement.replace };
    });
  let text = source;
  for (const anchor of [...found].sort((one, other) => other.at - one.at)) {
    text = `${text.slice(0, anchor.at)}${anchor.replace}${text.slice(anchor.end)}`;
  }
  return { text, stated: replacements.length, lost };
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
    return { key: crate.key, features };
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

/// The crates every declaration of one tree requires, keyed by the card the requirement lands in and the features each crate
/// is required under: every crate the tree carries is already stated by the root card, so a requirement lands on the member
/// card the declaration names and states the reach every member has of that root table, with those features on it. This is
/// the whole of what `patches/` requires of a tree: the member card's row is written by `memberEdgeOf()` and the root card's
/// row by `rootEdgeOf()` reading `requiredCrates()` back off those member rows, so a feature a member card states is the one
/// the root table inherits to it and neither reads the other's text.
export function patchedCrateEdges(project) {
  const edges = new Map();
  for (const { tree, key, landed } of declaredPatchCrates()) {
    if (tree !== project.id && tree !== project.root) continue;
    const where = landed !== undefined && landed.startsWith('member:')
      ? `${landed.slice('member:'.length).split('/').slice(1).join('/')}/${TREE_MANIFEST}`
      : TREE_MANIFEST;
    const held = edges.get(where) ?? [];
    if (!held.some((one) => one.key === key)) held.push({ key });
    edges.set(where, held);
  }
  return [...edges.entries()].map(([where, held]) => [where, requiredAmong(project, held)]);
}

/// 快照只有这一处写：树这一轮落下的卡连同我方补丁，写到 `.lvpa/settle/<树名>/` 的同一份文本，`snapshotSections()` 只读这
/// 一处。写成哪几处由 `takeCards()` 说出，读回哪几处由 `statedWheres()` 说出，两者都从同一份 take 名单上长出来。成员卡
/// 那一行由 `carriedPatchEdges()` 写，根表那一行由 `carriedRootRows()` 写。
export function writeSnapshot(project) {
  const root = takeRoot(project);
  if (!existsSync(root)) {
    throw new Error(
      `[absorbed-sources] ${root} stands nowhere, and it is where the cards of ${project.id} are read off: the snapshot of ` +
        `${settleRoot(project)} is written from the take and from no other copy`,
    );
  }
  const held = patchedCards(project);
  const edgesAt = patchedCrateEdges(project);
  const missed = [];
  for (const [where, card] of held) {
    const landing = edgesAt.find(([at]) => at === where)?.[1] ?? [];
    const rowed = carriedRootRows(project, landing.length === 0 ? card.text : carriedPatchEdges(project, where, card.text, landing), landing);
    missed.push(...card.missed);
    const settled = join(settleRoot(project), ...where.split('/'));
    mkdirSync(dirname(settled), { recursive: true });
    writeFileSync(settled, rowed, 'utf8');
  }
  for (const lost of missed) {
    process.stdout.write(
      `[absorbed-sources] patches/${lost.name}: ${lost.find} stands ${lost.count} times in ${lost.file}, so the snapshot card stands as the tree states it\n`,
    );
  }
  return held.size;
}

/// 一处卡连同我方补丁的文本只在这一处成形：写入 `.lvpa/settle/` 的那份与读回的那份是同一份。一份声明锚点不在一处落下的
/// 卡照树原样交回，连同每一处落不下的锚点，故未落地说得出来，不读成什么也没改。
function patchedCards(project) {
  const cards = takeCards(project);
  const held = new Map();
  for (const [where, card] of cards) {
    let text = card.text;
    const missed = [];
    for (const patch of patchesAt(project, where)) {
      const landed = patchSource(text, patch);
      if (landed.lost.length === 0) text = landed.text;
      for (const one of landed.lost) missed.push({ name: patch.name, file: patch.file, ...one });
    }
    held.set(where, { text, missed });
  }
  return held;
}

const INSTALLED_DIRECTORIES = ['node_modules'];

/// A card a tree carries and the strip leaves stands on the take, which is the copy the strip acts on: the take is the one copy
/// of the tree at one commit, so a card that answers `strip` stands in no list — the list and the strip are one predicate read
/// twice, never two answers about one file. A card a directory carries below an installed one speaks for a package no tree
/// states, so that walk skips the one directory name. A take that stands nowhere answers the cards the declaration states there.
export function takeCards(project) {
  const root = takeRoot(project);
  const face = stripRules(project);
  const held = new Map();
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!INSTALLED_DIRECTORIES.includes(entry.name) && face.strip(entry, where) !== true) walk(join(dir, entry.name), named);
        continue;
      }
      if (!SNAPSHOT_CARD_NAMES.includes(entry.name) || face.strip(entry, where) !== false) continue;
      held.set(named, { kind: entry.name === TREE_PACKAGE_MANIFEST ? 'json' : 'toml', text: readFileSync(join(dir, entry.name), 'utf8') });
    }
  };
  if (existsSync(root)) walk(root, '');
  for (const where of takenCardsOf(project)) {
    if (!held.has(where)) held.set(where, { kind: where.split('/').pop() === TREE_PACKAGE_MANIFEST ? 'json' : 'toml', text: '' });
  }
  return held;
}

/// Every card one copy of one tree carries, walked by the same predicate the strip acts with: a card the strip takes is a card
/// this list never states, so the strip and the list are one answer about one file.
export function carriedCardNames(project) {
  return carriedByTree(takeRoot(project), stripRules(project)).map((where) => `${project.id}\u0000${where}`);
}

/// The cards one copy of one tree states, walked by the same predicate the strip acts with: a card the strip takes is a card
/// this list never states, so the strip and the list are one answer about one file.
export function carriedByTree(root, face) {
  const cards = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (face.strip(entry, where) !== true) walk(join(dir, entry.name), named);
        continue;
      }
      if (!SNAPSHOT_CARD_NAMES.includes(entry.name) || face.strip(entry, where) !== false) continue;
      cards.push(named);
    }
  };
  if (existsSync(root)) walk(root, '');
  return cards;
}

/// Every place a tree states a card of its own, read off the one take list: the take is the copy the strip acts on, and a card
/// the strip takes is a card this list never states. A card a directory carries below an installed one is skipped by that walk,
/// so the list is read the same way here.
function statedWheres(project) {
  return [...takeCards(project).keys()].filter((where) => !INSTALLED_DIRECTORIES.some((name) => where.split('/').includes(name)));
}

/// The cards a tree states, read at the one place they are written: `.lvpa/settle/` of this round, which `writeSnapshot()` lays
/// before any reader of a card runs. A place that copy holds nothing at is a card the declaration states and the take carries no
/// copy of, and its text is the one the take carries at that place. No reader of a card reaches the mirror, which the strip lays
/// from that same take.
export function snapshotSections(project) {
  const declared = declarationOf(project);
  const taken = takenCardsOf(declared);
  const settled = settleRoot(declared);
  const wheres = statedWheres(declared);
  const problem = snapshotReadingProblem(declared, wheres);
  if (problem !== null) throw new Error(`[absorbed-sources] ${problem}`);
  const carried = takeCards(declared);
  const kept = [];
  for (const where of wheres.sort()) {
    const at = join(settled, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    const held = existsSync(at) ? readFileSync(at, 'utf8') : carried.get(where)?.text ?? null;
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

/// The one card a tree states its members in stands on the take, and no tree states it twice: a second card of that name
/// where the tree's own crate card stands is which crate the tree's dependencies stand written in. A tree whose own card is
/// not read while the take holds the tree's cards is a tree taken as it lands, before the take states the card it carries.
function snapshotReadingProblem(declared, wheres) {
  const why = memberCardProblem(declared, wheres);
  if (why === null) return null;
  return `${takeRoot(declared)} carries ${why}`;
}

function memberCardProblem(project, wheres) {
  const held = new Set(wheres);
  const own = snapshotMemberOf(project);
  if (!held.has(own)) return null;
  const other = own !== TREE_MANIFEST && held.has(TREE_MANIFEST);
  return other
    ? `${TREE_MANIFEST} and ${own} both, and a tree states its dependencies in one crate`
    : null;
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
  const sections = snapshotSections(project);
  const found = new Set();
  for (const where of sections.keys()) {
    if (where.split('/').pop() === WORKSPACE_CARD_NAME) found.add(directoryOf(where));
  }
  for (const root of frontendRoots(project)) {
    found.add(directoryOf(root === '.' ? TREE_PACKAGE_MANIFEST : `${root}/${TREE_PACKAGE_MANIFEST}`));
  }
  let added = true;
  while (added) {
    added = false;
    for (const [where, section] of sections) {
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

/// 剥净面只有一条判据：这一个是能自行发声的件。位置不另立判据，只作这一条谓词的取值面；一棵树要留的那一处由它自己声明，
/// 判据不按树名分叉。锁是这一条谓词的一个名字，不是一个面：只给名字问去留的读法绕不过每条判据，所以锁名与其余名字同住一处。
const SPEAKS_ALONE = Object.freeze({
  names: 'speaksAloneNames',
  prefixes: 'speaksAlonePrefixes',
  suffixes: 'speaksAloneSuffixes',
  directories: 'speaksAloneDirectoryNames',
  under: 'speaksAloneUnder',
  unless: 'speaksAloneUnless',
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

/// 一处目录名、一处文件前缀、一处文件后缀、一处文件名、一处只在某个目录之下作数的说法，同过这一条谓词。一棵树声明要留的那一处
/// 读在目录名之前：交付物与生成产物同名，能区分它们的只有树自己那一声明。
function speaksAlone(project, manifest, name, above, directory) {
  const named = (key) => {
    const face = manifest[SPEAKS_ALONE[key]];
    if (!Array.isArray(face)) {
      throw new Error(`[absorbed-sources] \`${SPEAKS_ALONE[key]}\` in the strip manifest is no array, so a name it states leaves nowhere`);
    }
    return face;
  };
  const here = [...above, name].join('/');
  const kept = named('unless').some((rule) => rule?.tree === project.id
    && (rule?.directory === here || here.startsWith(`${rule?.directory}/`)));
  if (kept) return false;
  if (directory && named('directories').includes(name)) return true;
  if (named('names').includes(name)) return true;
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
  return { project, ...JSON.parse(readFileSync(stripManifestPath(project), 'utf8').replace(/^\uFEFF/, '')) };
}

/// 锁与它兄弟清单的对应：名字只说明它是锁，去留不在此答。
const LOCK_SIBLINGS = Object.freeze([
  [/^pnpm-lock\.ya?ml$/u, TREE_WORKSPACE_CARD],
  [/^package-lock\.json$|^npm-shrinkwrap\.json$|^yarn\.lock$|^bun\.lockb?$/u, TREE_PACKAGE_MANIFEST],
]);

/// 包管理器在这一处开根的那几处：`sync.packageManifest` 的目录是树根、`sync.buildConfigFiles` 里清单件的目录是构建根。
/// 这张表只是开根处的取值面，一处开没开根由 `cardLeaves()` 答；树的 crate 卡不在此列，它的存废归
/// `sync-absorbed-members` 的 `treeTableKeptOff()`——一处两个答案即两处各打一个补丁。
function managerRoots(project) {
  const manifests = (project?.sync?.buildConfigFiles ?? [])
    .filter((one) => basename(one) === TREE_PACKAGE_MANIFEST)
    .map((one) => [directoryOf(one), TREE_PACKAGE_MANIFEST]);
  return new Map([[directoryOf(packageManifestPath(project)), TREE_PACKAGE_MANIFEST], ...manifests]);
}

function isLockName(named) {
  return LOCK_SIBLINGS.some(([shape]) => shape.test(named));
}

/// 锁与它兄弟清单的对应，锁的名字之外原样返回：卡与锁走的是同一条答案。
function siblingOfLock(named) {
  return LOCK_SIBLINGS.find(([shape]) => shape.test(named))?.[1] ?? named;
}

/// 一个条目去不去，看它所在的那一处是不是包管理器开根处：清单件与锁同走这一条，锁读它兄弟清单的同一条答案，自己不另判。
/// 锁的答案不在此给：锁在 `takeLocks()` 一处答，一处开根处与它的锁得到同一条答案。
function cardLeaves(project, entry, where) {
  if (isDirectoryEntry(entry)) return undefined;
  const named = nameOf(entry);
  if (isLockName(named)) return undefined;
  if (!stripManifest(project)[SPEAKS_ALONE.names].includes(named)) return undefined;
  return !(managerRoots(project).get(where) ?? []).includes(siblingOfLock(named));
}

/// 剥净面只有一处入口：一个条目的名字与它所在的那一处，答它去不去。只给名字即问这个文件站在树根时去不去。
export function stripRules(project) {
  const face = stripManifest(project);
  return {
    strip: (entry, where = '') => {
      const named = nameOf(entry);
      const at = where === '' ? directoryOf(packageManifestPath(project)) : where;
      return cardLeaves(project, entry, at)
        ?? (leftByTake(face, at === '' ? named : `${at}/${named}`, at)
          || speaksAlone(project, face, named, at.split('/').filter((part) => part !== ''), isDirectoryEntry(entry)));
    },
  };
}

function nameOf(entry) {
  return typeof entry === 'string' ? entry : entry.name;
}

function isDirectoryEntry(entry) {
  return typeof entry !== 'string' && entry.isDirectory();
}

export const NATIVE_ONLY_EDGES = ['wry = { workspace = true }', 'webview2-com = { workspace = true }'];

export const MEMBER = 'member';
export const EXCLUDED = 'excluded';
export const UNLISTED = 'unlisted';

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
/// place read down from a root already taken off would find the two statements disagreeing.
function syncPath(project, key) {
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

/// The directory a single-crate tree hands in does not leave the tree when it outlives that tree's shell: the tree's Tauri
/// shell is the one this repository gives up, its window card with it, while the crate below the directory is the backend that
/// becomes a member. A tree whose directory carries nothing but the window gives that directory up whole.
export function shellIsGivenUp(project) {
  if (mechanism(project) === 'cargo-workspace') return shellDirectory(project) !== '';
  return crateCardOf(project) === '' || shellDirectory(project) === '';
}

export function memberEntry(project) {
  return mirrorMember(project, crateDirectoryPath(project));
}

export function crateMemberEntry(project) {
  return crateDirectoryPath(project);
}

export function memberCard(project) {
  return mirrorMember(project, crateCardOf(project));
}

export function strippedDirectoryPath(project, root = projectRoot(project)) {
  return join(root, ...syncPath(project, 'shellDirectory').split('/').filter(Boolean));
}

/// The directory a tree's shell was built in, read off the one directory that tree states for it: where that directory is the
/// shell's layer and no crate's the tree gives it up whole, and where the crate the tree hands in stands below it the directory
/// stays and its window card is what leaves. A workspace tree states no window and so no directory of its own.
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

/// 壳面只有 Tauri 时代存在：2.0 的原生外壳 NSH 由上游自己带，本仓不再声明一份壳面，
/// 也不从树里挑窗口卡。`_shell` 缺省即无壳面，读到壳面的步骤据 `null` 自行歇业。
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

/// 三类树：Rust workspace（多 crate）、单 crate（一 crate 带一份清单）、python-payload（Python 源码与依赖闭包，不编译、不合成、不进 members）。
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

/// 一棵树声明它把哪一处前端交给本仓，只有一种形状：`roots[]` 每项带 `membership`。编译树与不参与编译的树的差别
/// 只在成员取值上，不在基数上，故读者不再按 `Array.isArray` 分两路读同一个键。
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

/// 作 MiniApp payload 落位的那一处前端根：一树只有一处，两处即一处落位与另一处声明不相符。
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
