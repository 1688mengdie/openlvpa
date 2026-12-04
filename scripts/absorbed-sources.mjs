#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { targetDir } from './target-dir.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : resolve(SCRIPT_DIR, '..');

export const DECLARATION_PATH = join(SCRIPT_DIR, 'absorbed-sources.json');

export const TREE_MANIFEST = 'Cargo.toml';

export const TREE_PACKAGE_MANIFEST = 'package.json';

function readDeclaration() {
  if (!existsSync(DECLARATION_PATH)) {
    throw new Error(`[absorbed-sources] the declaration is missing: ${DECLARATION_PATH}`);
  }
  return JSON.parse(readFileSync(DECLARATION_PATH, 'utf8'))?.projects;
}

function isProject(project) {
  return typeof project === 'object' && project !== null && !Array.isArray(project) && typeof project.id === 'string';
}

function registeredProject(project) {
  const projects = readDeclaration();
  if (!Array.isArray(projects)) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} declares no projects, so no entry is there to read`);
  }
  return projects.find((entry) => entry?.id === project?.id);
}

export function absorbedProjects() {
  const projects = readDeclaration();
  if (!Array.isArray(projects) || projects.length === 0) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} declares no projects, so there is no tree to take`);
  }
  const roots = new Set();
  const ids = new Set();
  for (const project of projects.filter((entry) => isProject(entry))) {
    for (const key of ['id', 'root', 'url', 'branch', 'snapshotFile', 'stripManifest']) {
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

/// One root holds one tree, and this is the root the take lands it at, the mirror reads it at, the strip acts on it at
/// and NOTICE names it by: a declared root that stands anywhere else states a second copy of the same tree.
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

/// The one place the root's lock stands: a crate cargo is started in resolves the card above it, and the card a tree
/// carries at its root is the one cargo reaches from every crate below, so the lock the root states stands there.
export function lockPath(root = REPO_ROOT) {
  return join(root, 'Cargo.lock');
}

export function snapshotPath(project) {
  return join(REPO_ROOT, ...project.snapshotFile.split('/'));
}

export function stripManifestPath(project) {
  return join(REPO_ROOT, ...project.stripManifest.split('/'));
}

const SNAPSHOT_OPENS = '# >>> lvpa-snapshot ';
const SNAPSHOT_CLOSES = '# <<< lvpa-snapshot ';
const SNAPSHOT_ASIDE = '# >>> lvpa-aside';
const SNAPSHOT_ENDS = '# <<< lvpa-aside';
const SNAPSHOT_HEADER_KIND = 'declaration';
const SNAPSHOT_HEADER_WHERE = 'snapshot';
const SNAPSHOT_KINDS = ['toml', 'json'];

function normalized(text) {
  return text.split('\r\n').join('\n');
}

function snapshotLines(text) {
  if (text.includes('\r')) {
    throw new Error('the snapshot states its lines with a CR in them, and an original carried through it would lose that');
  }
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function snapshotBody(text) {
  return text.endsWith('\n') ? text.slice(0, -1) : text;
}

function snapshotLayout(lines, path) {
  const sections = [];
  let open = null;
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at];
    if (line === SNAPSHOT_ASIDE) {
      if (open !== null) {
        throw new Error(`${path}:${at + 1}: ${JSON.stringify(line)} stands inside the segment for ${open.where}, and an aside is a segment of its own`);
      }
      const close = lines.indexOf(SNAPSHOT_ENDS, at + 1);
      if (close === -1) {
        throw new Error(`${path}:${at + 1}: ${JSON.stringify(line)} opens an aside and ${JSON.stringify(SNAPSHOT_ENDS)} closes none`);
      }
      sections.push({ kind: 'aside', where: null, header: false, text: lines.slice(at + 1, close).join('\n') });
      at = close;
      continue;
    }
    if (line.startsWith(SNAPSHOT_OPENS)) {
      if (open !== null) {
        throw new Error(`${path}:${at + 1}: a segment opens at # >>> lvpa-snapshot ${line.slice(SNAPSHOT_OPENS.length)} while the segment for ${open.where} is still open`);
      }
      const [kind, where, ...rest] = line.slice(SNAPSHOT_OPENS.length).split(' ');
      if (rest.length !== 0) {
        throw new Error(`${path}:${at + 1}: the header ${JSON.stringify(line)} carries more than a kind and a where`);
      }
      if (where === undefined) {
        throw new Error(`${path}:${at + 1}: the header ${JSON.stringify(line)} names no where`);
      }
      const header = kind === SNAPSHOT_HEADER_KIND && where === SNAPSHOT_HEADER_WHERE;
      if (!header && !SNAPSHOT_KINDS.includes(kind)) {
        throw new Error(`${path}:${at + 1}: the header ${JSON.stringify(line)} names the kind ${JSON.stringify(kind)}, which is not one of ${SNAPSHOT_KINDS.join(', ')}`);
      }
      open = { kind, where, header, at, body: [], tail: false };
      continue;
    }
    const closes = line.startsWith(SNAPSHOT_CLOSES) ? line.slice(SNAPSHOT_CLOSES.length) : null;
    if (closes !== null) {
      if (open === null) {
        throw new Error(`${path}:${at + 1}: ${JSON.stringify(line)} closes a segment that no header opened`);
      }
      if (closes !== open.where) {
        throw new Error(`${path}:${at + 1}: ${JSON.stringify(line)} closes a segment whose header opened ${open.where}`);
      }
      if (open.body.length === 0 && !open.tail) {
        throw new Error(`${path}: no original stands between the header for ${open.where} and its close, so that segment carries nothing`);
      }
      const text = open.body.join('\n') + (open.tail ? '\n' : '');
      sections.push({ kind: open.kind, where: open.where, header: open.header, text });
      open = null;
      continue;
    }
    if (open === null) {
      throw new Error(`${path}:${at + 1}: this line stands outside every segment, and a snapshot is segments alone: ${JSON.stringify(line)}`);
    }
    if (line === '' && at === lines.length - 1) {
      open.tail = true;
      continue;
    }
    open.body.push(line);
  }
  if (open !== null) {
    throw new Error(`${path}: the segment for ${open.where} opens at # >>> lvpa-snapshot ${open.kind} ${open.where} and no # <<< lvpa-snapshot ${open.where} closes it`);
  }
  return sections;
}

export function declarationOf(project) {
  const registered = registeredProject(project);
  if (registered === undefined) {
    throw new Error(`[absorbed-sources] no project \`${project?.id}\` is declared, so no snapshot answers to it`);
  }
  return registered;
}

/// A card the mirror carries is the card the tree states: the take lands the tree at the mirror and the strip and every later
/// step act on that one copy, so a card is read where it stands in the mirror and written there by a reader that changes it.
function mirrorCard(project, where) {
  const at = join(mirrorRoot(project), ...where.split('/').filter((part) => part !== '' && part !== '.'));
  return existsSync(at) ? { kind: where.split('/').pop() === TREE_PACKAGE_MANIFEST ? 'json' : 'toml', text: readFileSync(at, 'utf8') } : null;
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

/// The two cards a take writes from the declaration: the card its crates stand under, stated as the place it stands at below
/// the tree root, and the card its frontends stand under, stated as the file name the take writes at the tree's root.
function takenCardsOf(project) {
  const declared = declarationOf(project);
  const cards = new Set([crateCardOf(declared)]);
  const named = takenCardName(declared);
  if (named !== null) cards.add(named);
  return cards;
}

/// The header a declaration writes a card under, read as the card it states: a card stands in the file the declaration states
/// it for, and the body below that header is the card's own text.
function declaredCard(project, where) {
  const path = snapshotPath(project);
  if (!existsSync(path)) {
    throw new Error(
      `[absorbed-sources] ${path} stands nowhere, and it is where ${where} of ${project.id} is written: that card is the one ` +
        'the take carries from the declaration rather than from the tree',
    );
  }
  const read = snapshotLayout(snapshotLines(normalized(readFileSync(path, 'utf8'))), path).slice(1);
  const held = read.find((section) => section.where === where);
  if (held === undefined) {
    throw new Error(
      `[absorbed-sources] ${path} carries no segment for ${where}, and that is the card the take writes at the root of ` +
        `${project.id}`,
    );
  }
  if (held.header) {
    throw new Error(
      `[absorbed-sources] ${path} carries ${where} as a header rather than as a card, and the take writes the body it states`,
    );
  }
  return { kind: held.kind, text: held.text };
}

/// The card a tree states at one place: the one the mirror carries where it carries it, the one the declaration states where
/// that place is one of the two cards the take answers from the declaration, and nothing where neither states one.
export function statedCard(project, where) {
  return mirrorCard(project, where) ?? (takenCardsOf(project).has(where) ? declaredCard(project, where) : null);
}

/// The two cards the take answers from the declaration, as the file states them: the file states a card under the header this
/// repository writes for it, and the body below that header is the card's own text. A card the take answers from the
/// declaration and the file states no header for is one the take writes from the card the tree carries as it lands.
function declaredCards(project) {
  const path = snapshotPath(project);
  if (!existsSync(path)) {
    throw new Error(`[absorbed-sources] ${path} stands nowhere, and it is where the cards of ${project.id} are written`);
  }
  const cards = new Map();
  for (const section of snapshotLayout(snapshotLines(normalized(readFileSync(path, 'utf8'))), path).slice(1)) {
    if (section.header) {
      throw new Error(
        `[absorbed-sources] ${path} carries a declaration header where a card stands, and that header states no card`,
      );
    }
    cards.set(section.where, { kind: section.kind, text: section.text });
  }
  return cards;
}

const SNAPSHOT_CARD_NAMES = [TREE_MANIFEST, TREE_PACKAGE_MANIFEST];

/// The cards a tree carries below its root that this repository reads, taken from the tree as it is taken: a tree is landed
/// at the take whole, and the strip takes the cards this repository does not read off it from the mirror alone, so the take is
/// where every card the tree carries is read at the moment it lands. A tree the take holds no copy of is read at the mirror,
/// which is where the take lands it and where the cards the strip keeps stand.
export function carriedCardNames(project) {
  const take = takeRoot(project);
  const root = existsSync(join(take, project.root)) ? take : mirrorRoot(project);
  return carriedByTree(project, root).map((where) => `${project.id}\u0000${where}`);
}

function carriedByTree(project, root) {
  const cards = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== '.git') walk(join(dir, entry.name), named);
        continue;
      }
      if (SNAPSHOT_CARD_NAMES.includes(entry.name)) cards.push(named);
    }
  };  if (existsSync(root)) walk(root, '');
  return cards;
}

function cardAt(at, where) {
  return { kind: where.split('/').pop() === TREE_PACKAGE_MANIFEST ? 'json' : 'toml', text: readFileSync(at, 'utf8') };
}

/// Every place a tree states a card of its own: the cards the tree carries as the take lands it, and the cards the mirror
/// carries where the take holds no copy of the tree. The two cards the take answers from the declaration stand at the places
/// the take writes them at, and a card the mirror carries at its root is one the take states there.
function statedWheres(project, taken) {
  const found = carriedByTree(project, takeRoot(project));
  for (const where of carriedByTree(project, mirrorRoot(project))) {
    if (!found.includes(where)) found.push(where);
  }
  for (const where of taken) if (!found.includes(where)) found.push(where);
  return [...new Set(found)].sort();
}

/// The cards a tree states, read where each stands: a card stands on the tree and is the one the mirror carries there. The
/// declaration states a card's text for the two cards the take answers from the declaration, and for those two alone: a
/// second reader of the cards the tree states is what makes the mirror and the declaration two statements of one card.
export function snapshotSections(project) {
  const declared = declarationOf(project);
  const taken = takenCardsOf(declared);
  const cards = declaredCards(declared);
  const mirror = mirrorRoot(declared);
  const kept = [];
  for (const where of statedWheres(declared, taken)) {
    const at = join(mirror, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (cards.has(where)) {
      kept.push([where, cards.get(where)]);
      continue;
    }
    if (existsSync(at)) kept.push([where, cardAt(at, where)]);
  }
  const problem = snapshotReadingProblem(declared, kept.map(([where]) => where));
  if (problem !== null) throw new Error(`[absorbed-sources] ${problem}`);
  return new Map(kept.map(([where, held]) => [snapshotCardKey(where), held]));
}

/// The one card a tree states its members in stands in the mirror, and no tree states it twice: a second card of that name
/// where the tree's own crate card stands is which crate the tree's dependencies stand written in. A tree whose own card is
/// not read while the mirror holds the tree's cards is a tree taken as it lands, before the take states the card it carries.
function snapshotReadingProblem(declared, wheres) {
  const why = memberCardProblem(declared, wheres);
  if (why === null) return null;
  return `${mirrorRoot(declared)} carries ${why}`;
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

/// The card a tree states its members in, read where the tree states it: a tree that states its crates as members of a
/// workspace states that card at its root, and a tree that states one crate states the card of that crate.
export function snapshotMemberOf(project) {
  const declared = declarationOf(project);
  return crateCardOf(declared);
}

function snapshotCardKey(where) {
  return where;
}

export function snapshotMemberText(project) {
  const declared = declarationOf(project);
  const where = snapshotMemberOf(declared);
  const held = snapshotSections(declared).get(where);
  if (held === undefined) {
    throw new Error(
      `[absorbed-sources] ${mirrorRoot(declared)} carries no ${where}, so the member manifest the mirror derives from ` +
        `${declared.id} stands written nowhere`,
    );
  }
  return held.text;
}

function deshellWithin(project, name, root, where) {
  return stripRules(project).within(name, where, root);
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

const STRIP_RULE_KEYS = [
  'excludedFileNames',
  'excludedDirNames',
  'excludedFilePrefixes',
  'excludedFileSuffixes',
  'lockFileNames',
];

const SPARED_PATH_NAMES = 'sparedPathNames';

const EXCLUDED_UNDER = 'excludedUnder';

const EXCLUDED_SOURCES = 'excludedSources';

const EXCLUDED_CARDS = 'excludedCards';

const EXCLUDED_CRATES = 'excludedCrates';

/// The names a tree states for itself at the two levels it is rooted on, and no strip rule takes them: a rule that removes a
/// directory or a file of one of these names where a tree stands would take the tree's own sources and the cards below them
/// the mirror is read against, and that face belongs to the tree and not to the strip.
const TREE_OWN_NAMES = ['src', 'package.json'];

const REACH_KEYS = ['file', 'declaration', 'guardedBy', 'directory'];

const CARD_KEYS = ['card', 'declaration', 'guardedBy', 'directory'];

function declaredReach(manifest, key, keys) {
  const face = manifest[key];
  if (face === undefined) return [];
  if (!Array.isArray(face) || face.length === 0) {
    throw new Error(`[absorbed-sources] ${key} in the strip manifest names no rule, so no declaration states what leaves by that reach`);
  }
  for (const rule of face) {
    for (const field of keys) {
      if (typeof rule?.[field] !== 'string' || rule[field] === '') {
        throw new Error(`[absorbed-sources] a ${key} rule names no \`${field}\`, so the rule states a directory without a declaration reaching it`);
      }
    }
  }
  return face;
}

function excludedSources(manifest) {
  return declaredReach(manifest, EXCLUDED_SOURCES, REACH_KEYS);
}

function excludedCards(manifest) {
  return declaredReach(manifest, EXCLUDED_CARDS, CARD_KEYS);
}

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

/// Whether a step of a tree's path is the directory a take leaves where it stands: the names of that directory are the ones
/// the tree is rooted on, and every entry below it is part of it.
function leftByTake(manifest, path) {
  const parts = path.split('/').filter((part) => part !== '');
  return excludedCrates(manifest).some((crate) => {
    const named = crate.split('/').filter((part) => part !== '');
    return named.length !== 0 && named.length === parts.length && named.every((part, at) => parts[at] === part);
  });
}

function declaredLine(rule, card, root) {
  const declared = join(root, ...card.split('/').filter((part) => part !== ''));
  if (!existsSync(declared)) {
    throw new Error(
      `[absorbed-sources] ${card} is named as the file that declares ${rule.directory}, and the tree carries no such file: ` +
        'a rule reaching a directory through a declaration the tree no longer states leaves a directory behind while stating it left',
    );
  }
  const lines = readFileSync(declared, 'utf8').split('\n').map((line) => line.trim());
  const atLine = lines.findIndex((line) => line.replace(/\s+/g, ' ') === rule.declaration.replace(/\s+/g, ' '));
  if (atLine < 0) {
    throw new Error(
      `[absorbed-sources] ${card} carries no \`${rule.declaration}\`, so nothing states that ${rule.directory} is reached by tests alone`,
    );
  }
  return lines.slice(Math.max(0, atLine - 3), atLine).some((line) => line.startsWith(rule.guardedBy));
}

/// A directory reached by tests alone leaves with the tests, and that reach is stated in a card: a card below the root
/// is read where the strip acts, and a card the strip itself removes is read on the take, which holds it whole for as
/// long as the settle step lays the mirror that carries it.
function reachedOnlyByTests(manifest, path, root) {
  const parts = path.split('/').filter((part) => part !== '');
  const at = parts.join('/');
  const stands = (directory) => directory.split('/').filter((part) => part !== '').some((name) => at.endsWith(`/${name}`));
  for (const rule of excludedSources(manifest)) {
    const card = rule.file.split('/').filter((part) => part !== '');
    const holds = card[card.length - 2];
    if (holds === undefined || !parts.includes(holds)) continue;
    if (!stands(rule.directory)) continue;
    if (declaredLine(rule, rule.file, root)) return true;
  }
  for (const rule of excludedCards(manifest)) {
    if (!stands(rule.directory)) continue;
    if (declaredLine(rule, rule.card, takeRoot(manifestProject(manifest)))) return true;
  }
  return false;
}

function sparedPathNames(manifest, path) {
  const face = manifest[SPARED_PATH_NAMES];
  if (face === undefined) return false;
  if (face?.names === undefined || face?.in === undefined || !Array.isArray(face.names) || !Array.isArray(face.in)) {
    throw new Error(
      `[absorbed-sources] ${SPARED_PATH_NAMES} in the strip manifest carries no \`names\` and \`in\` arrays, so a spared ` +
        'name would spare nothing and a name written there would state a face nothing reads',
    );
  }
  const parts = path.split('/').filter((part) => part !== '');
  const named = parts[parts.length - 1];
  if (!face.names.includes(named)) return false;
  const where = `${parts.slice(0, -1).join('/')}/`;
  return face.in.some((directory) => {
    if (typeof directory !== 'string' || !directory.endsWith('/')) {
      throw new Error(
        `[absorbed-sources] ${SPARED_PATH_NAMES} in the strip manifest names ${JSON.stringify(directory)}, and a directory ` +
          'written there states a prefix of the tree root that ends in a slash',
      );
    }
    return where.endsWith(directory);
  });
}

function excludedUnder(manifest, path, kind) {
  const face = manifest[EXCLUDED_UNDER];
  if (face === undefined) return false;
  if (!Array.isArray(face)) {
    throw new Error(`[absorbed-sources] ${EXCLUDED_UNDER} in the strip manifest is no array, so no named directory states what leaves below it`);
  }
  const parts = path.split('/').filter((part) => part !== '');
  const named = parts[parts.length - 1];
  const above = parts.slice(0, -1);
  for (const rule of face) {
    if (typeof rule?.directory !== 'string' || rule.directory === '') {
      throw new Error(`[absorbed-sources] an ${EXCLUDED_UNDER} rule names no \`directory\`, so nothing says where below a rule acts`);
    }
    if (!above.includes(rule.directory)) continue;
    if (kind === 'directory' && (rule.directories ?? []).includes(named)) return true;
    if (kind === 'file' && (rule.filePrefixes ?? []).some((prefix) => named.startsWith(prefix))) return true;
  }
  return false;
}

export function stripManifest(project) {
  return { project, ...JSON.parse(readFileSync(stripManifestPath(project), 'utf8').replace(/^\uFEFF/, '')) };
}

function manifestProject(manifest) {
  return manifest.project;
}

export function stripRules(project) {
  const face = stripManifest(project);
  for (const key of STRIP_RULE_KEYS) {
    if (!Array.isArray(face[key])) {
      throw new Error(
        `[absorbed-sources] ${project.stripManifest} carries no \`${key}\`, so the strip would act on a rule set that is not there`,
      );
    }
  }
  const files = new Set(face.excludedFileNames);
  const dirs = new Set(face.excludedDirNames);
  const underTests = (path, root) => reachedOnlyByTests(face, path, root);
  return {
    within: (entry, where = '', root = '') => !treeOwnName(entry, where, root)
      && !sparedPathNames(face, `${where}${nameOf(entry)}`)
      && (leftByTake(face, `${where}${nameOf(entry)}`)
        || withinFace(face, dirs, files, entry, where, root)
        || (isDirectoryEntry(entry) && underTests(`${where}${nameOf(entry)}`, root))),
    locks: lockNamesOn(face),
  };
}

/// Whether an entry stands on a tree's own face: the root the tree is laid at and one level of the tree's own names below
/// it, which is the two levels its sources and its cards stand on.
function treeOwnName(entry, where, root) {
  if (root === '' || !TREE_OWN_NAMES.includes(nameOf(entry))) return false;
  const parts = root.split(/[\\/]/).filter((part) => part !== '' && part !== '.');
  const at = where.split('/').filter((part) => part !== '');
  return at.length === parts.length && parts.every((part, index) => at[index] === part);
}

function nameOf(entry) {
  return typeof entry === 'string' ? entry : entry.name;
}

function isDirectoryEntry(entry) {
  return typeof entry !== 'string' && entry.isDirectory();
}

const NATIVE_ONLY_EDGES = [
  {
    crate: 'src/apps/desktop',
    block: 'macos',
    edges: ['wry = { workspace = true }', 'webview2-com = { workspace = true }'],
  },
];

export const MEMBER = 'member';
export const EXCLUDED = 'excluded';
export const UNLISTED = 'unlisted';

export function cutCard(card, text) {
  const entry = NATIVE_ONLY_EDGES.find((held) => card.endsWith(join(...held.crate.split('/'), TREE_MANIFEST)));
  if (entry === undefined) return text;
  const lines = text.split(/(?<=\n)/);
  const inside = withinBlock(lines, entry.block);
  const leaving = entry.edges.filter((edge) => inside.some((line) => line.trim() === edge));
  if (leaving.length === 0) return text;
  return lines.filter((line) => !leaving.includes(line.trim())).join('');
}

export function nativeOnlyCards() {
  return NATIVE_ONLY_EDGES.map((held) => [...held.crate.split('/'), TREE_MANIFEST].join('/'));
}

function withinBlock(lines, block) {
  const open = lines.findIndex((line) => /^\s*\[target\./.test(line) && line.includes(block));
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

export function lockNamesOn(face) {
  return new Set(face.lockFileNames);
}

export function lockFiles(project, root = projectRoot(project)) {
  if (!existsSync(root)) return [];
  const names = lockNamesOn(stripManifest(project));
  const face = stripRules(project);
  const found = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const nested = `${where}${entry.name}`;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!names.has(entry.name) && !face.within(entry, where, root) && !deshellWithin(project, entry.name, root, where)) walk(full, `${nested}/`);
        continue;
      }
      if (names.has(entry.name)) found.push(nested);
    }
  };
  walk(root, '');
  return found;
}

function withinFace(face, dirs, files, entry, where, root) {
  const name = nameOf(entry);
  const held = `${where}${name}`;
  const directory = isDirectoryEntry(entry);
  return (
    dirs.has(name)
    || files.has(name)
    || face.excludedFilePrefixes.some((prefix) => name.startsWith(prefix))
    || face.excludedFileSuffixes.some((suffix) => name.endsWith(suffix))
    || excludedUnder(face, held, directory ? 'directory' : 'file')
    || (directory && reachedOnlyByTests(face, held, root))
  );
}

function sparesOnFace(face, entry) {
  return isDirectoryEntry(entry) && sparedPathNames(face, entry.name);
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

/// The directory a tree keeps its shell in, stated as the place it stands at below the tree root. A crate card stands in
/// it, so that directory is the crate's layer and no shell layer beside it: a tree whose shell the mirror does not take
/// reads its frontend at the tree root and states no such directory.
export function shellDirectory(project) {
  return syncDirectory(project, 'shellDirectory');
}

/// The crate a single-crate tree hands to the extension mechanism stands in one directory that tree states: the member
/// the mirror carries, the card that member is read against and the crate that card names all stand on it.
export function crateDirectoryPath(project) {
  const where = syncDirectory(project, 'backendDirectory');
  const declared = crateCardOf(project);
  const at = [where, TREE_MANIFEST].filter((segment) => segment !== '').join('/');
  if (declared !== at) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.backendDirectory\` as ${JSON.stringify(where)} and ` +
        `\`sync.crateCard\` as ${JSON.stringify(declared)}: the card that reaches the crate stands at ${JSON.stringify(at)}, so the ` +
        'member the mirror carries and the card it is read against stand at two layers',
    );
  }
  return where;
}

/// The card of a single-crate tree, stated as the place it stands below the tree root. A tree whose crate stands at its
/// root, which is a workspace of its own crates, states it once there and names no directory beside it.
export function crateCardOf(project) {
  if (project?.sync?.backendDirectory === undefined) return TREE_MANIFEST;
  const parts = syncPath(project, 'crateCard').split('/').filter((part) => part !== '');
  if (parts.length === 0 || parts[parts.length - 1] !== TREE_MANIFEST) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.crateCard\` as ${JSON.stringify(project?.sync?.crateCard)}, ` +
        `and the card the mirror reads a crate on is a ${TREE_MANIFEST} below that tree's root`,
    );
  }
  return parts.join('/');
}

export function memberEntry(project) {
  return mirrorMember(project, crateDirectoryPath(project));
}

export function memberCard(project) {
  return mirrorMember(project, crateCardOf(project));
}

export function strippedDirectoryPath(project, root = projectRoot(project)) {
  return join(root, ...syncPath(project, 'shellDirectory').split('/').filter(Boolean));
}

/// The directory a tree's shell was built in, read off the one directory that tree states for it: a card of a crate stands
/// in that directory, so it is the crate's layer and the shell's. A workspace tree states no window and so no directory of
/// its own.
export function productFace(project) {
  if (mechanism(project) === 'cargo-workspace') {
    if (shellDirectory(project) !== '') {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` states members of its own card and names ` +
          `\`sync.shellDirectory\` as ${JSON.stringify(project?.sync?.shellDirectory)}: a tree that gives no window up gives up ` +
          'no directory',
      );
    }
    return { kind: 'none', directory: null };
  }
  const directory = shellDirectory(project);
  if (directory === '') {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` is a single crate and names no \`sync.shellDirectory\`: the directory ` +
        'its shell stands in is the directory its card stands in, and that is the layer this step reads',
    );
  }
  const crate = crateCardOf(project);
  const within = crate.split('/').slice(0, -1).join('/');
  if (within !== directory) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.shellDirectory\` as ${JSON.stringify(directory)} and ` +
        `\`sync.crateCard\` as ${JSON.stringify(crate)}: a card of a crate stands in the shell's own directory, so a card read ` +
        'below that directory is the shell read as a shelf of itself',
    );
  }
  return { kind: 'the-directory', directory };
}

export const productShell = productFace;

/// The blocks a take cuts out of a build input, and nothing of the names: a name a face states stands where that directory
/// stands on the copy, so the strip reads it by the place it stands at, while a block names text inside a file the copy
/// keeps and that file is read by this face alone.
export function deshellFace(project) {
  const path = join(SCRIPT_DIR, 'deshell-manifest.json');
  const face = JSON.parse(readFileSync(path, 'utf8'));
  for (const kind of ['files', 'blocks']) {
    if (!Array.isArray(face[kind]) || face[kind].length === 0) {
      throw new Error(`${path} names no \`${kind}\`, and the face the merge takes out of a tree stands written there`);
    }
  }
  const blocks = [];
  for (const block of face.blocks) {
    if (typeof block?.project !== 'string' || block.project === '') {
      throw new Error(`${path}: a block face carries no \`project\`, so nothing says which tree it is a face of`);
    }
    if (typeof block?.file !== 'string' || block.file === '') {
      throw new Error(`${path}: a block face carries no \`file\`, so nothing says which build input those lines stand in`);
    }
    if (block.project === project.id) blocks.push(block);
  }
  const inputs = [...new Set(blocks.map((block) => block.file))];
  if (inputs.length === 0) {
    throw new Error(
      `${path} names no block face for ${project.id}, and that tree carries a build input this face cuts: ` +
        'a tree whose blocks stand nowhere is a tree whose build inputs are read as they landed',
    );
  }
  return { path, project: project.id, inputs, blocks };
}

export const SHELL_KEY = '_shell';

const SHELL_INTERNAL = 'bench';

const SHELL_OWN_KEYS = ['_comment', 'crate', 'frame'];

export function shellFace() {
  const declared = JSON.parse(readFileSync(DECLARATION_PATH, 'utf8'));
  const named = declared?.[SHELL_KEY];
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

export function shellFrame(project) {
  const frame = shellFace().frame?.[project.id];
  if (typeof frame !== 'string' || frame === '') {
    throw new Error(`[absorbed-sources] the shell face names no window card for ${project.id}, so that tree's window is drawn from nothing`);
  }
  return frame;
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

export const MECHANISMS = Object.freeze(['cargo-workspace', 'single-crate']);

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

/// The one crate a single-crate tree hands in stands below its root, and a tree that states its crates as members of its
/// own card hands in none: the crate a member stands for is a directory that card names, and a crate directory read off a
/// workspace tree is a second statement of its members.
export function assertMechanismPairing(project) {
  const present = crateDirectoryPath(project);
  if (mechanism(project) === 'cargo-workspace') {
    if (crateCardOf(project) !== TREE_MANIFEST) {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` states members of its own card and names ` +
          `\`sync.crateCard\` as ${JSON.stringify(project?.sync?.crateCard)}: its own card is the one at its root`,
      );
    }
    return 'none';
  }
  if (present === '') {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names a crate the extension mechanism hands in and that crate stands ` +
        'below its root, and it names no `sync.backendDirectory`: the one crate the mirror carries for a single-crate tree ' +
        'stands at that directory and nowhere else',
    );
  }
  return 'required';
}

export const ROOT_MEMBERSHIPS = Object.freeze(['pnpm-closure', 'mini-app-payload', 'own-resolver']);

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
  return { roots: roots.map((root) => ({ path: root.path, membership: root.membership })) };
}

export function frontendRoots(project) {
  const declared = frontend(project);
  return declared === null ? [] : declared.roots.map((root) => root.path);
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
