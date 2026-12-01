#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { targetDir } from './target-dir.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : resolve(SCRIPT_DIR, '..');

export const DECLARATION_PATH = join(SCRIPT_DIR, 'absorbed-sources.json');

function readDeclaration() {
  if (!existsSync(DECLARATION_PATH)) {
    throw new Error(`[absorbed-sources] the declaration is missing: ${DECLARATION_PATH}`);
  }
  return JSON.parse(readFileSync(DECLARATION_PATH, 'utf8'))?.projects;
}

/// A key standing on the declaration itself rather than on one of its entries is the
/// declaration speaking about itself, and the take reads one entry at a time: a tree is
/// a project, so a tree named from there while the read of the whole entry has not
/// finished would read what the take is still writing.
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

export function projectRoot(project) {
  return join(REPO_ROOT, ...project.root.split('/'));
}

/// Where a tree stands once it is stripped and its cards are written back: the one place a tree's
/// static source is compiled from, and the one place a card the merge writes lands. No absorbed
/// tree holds a card, so the directory the take lands and this one are never the same reading.
export function mirrorRoot(project) {
  return join(targetDir(), 'mirror', project.id);
}

/// The path a member of a tree is named by in the host manifest: the host workspace names members from
/// the repository root, and the mirror carries each tree at a root of its own, so a member is named by
/// the path it stands at under the mirror rather than by the path its tree took it from.
export function mirrorMember(project, entry) {
  const inside = entry.split('/').filter((part) => part !== '' && part !== '.');
  const under = relative(REPO_ROOT, mirrorRoot(project)).replace(/\\/g, '/');
  if (inside.join('/').startsWith(under)) return inside.join('/');
  return relative(REPO_ROOT, join(mirrorRoot(project), ...inside)).replace(/\\/g, '/');
}

/// Where the take lands a tree, and the only copy the strip and the deshell step act on: the
/// tree is cloned whole here and nothing is removed from it before the copy of what speaks for
/// itself has been written elsewhere.
export function takeRoot(project) {
  return join(targetDir(), 'take', project.id);
}

/// Where the copies of the cards and of the build inputs stand before anything is removed, under the path
/// each held in the taken tree: the take copies there, the derivation reads there, and the one list of what
/// is copied is `settleKeys`, so the reading of a tree's cards is one reading wherever it is made. The strip
/// removes no card and no build input, so what stands here is what the mirror never carries and the chain
/// outlives the take by.
export function settleRoot(project) {
  return join(targetDir(), 'settle', project.id);
}

/// The one place the taken and settled copies stand, removed whole by the step that is the last to
/// read either of them: a copy a run leaves behind is a copy a later run reads as its own.
export function settleTreesRoot() {
  return join(targetDir(), 'settle');
}

export function snapshotPath(project) {
  return join(REPO_ROOT, ...project.snapshotFile.split('/'));
}

export function stripManifestPath(project) {
  return join(REPO_ROOT, ...project.stripManifest.split('/'));
}

const SNAPSHOT_OPENS = '# >>> lvpa-snapshot ';
const SNAPSHOT_CLOSES = '# <<< lvpa-snapshot ';
const SNAPSHOT_HEADER_KIND = 'declaration';
const SNAPSHOT_HEADER_WHERE = 'snapshot';
const SNAPSHOT_HEADER_FIELDS = ['remote', 'branch', 'root'];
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

function declarationOf(project) {
  const registered = registeredProject(project);
  if (registered === undefined) {
    throw new Error(`[absorbed-sources] no project \`${project?.id}\` is declared, so no snapshot answers to it`);
  }
  return registered;
}

function declarationBody(project) {
  const fields = { remote: project.url, branch: project.branch, root: project.root };
  return SNAPSHOT_HEADER_FIELDS.map((field) => `${field} ${fields[field]}`).join('\n');
}

function assertSections(sections, project, path) {
  if (sections.length === 0 || !sections[0].header) {
    throw new Error(`${path}: this snapshot is the pre-merge single-manifest form; the take rewrites it`);
  }
  for (const section of sections.slice(1)) {
    if (section.header) {
      throw new Error(`${path}: the declaration segment stands at ${section.where} and again inside the snapshot, and one snapshot is one tree`);
    }
  }
  const stated = declarationBody(project);
  if (sections[0].text !== stated) {
    throw new Error(`${path}: the declaration segment reads ${JSON.stringify(sections[0].text)} and ${project.id} declares ${JSON.stringify(stated)}, so the snapshot speaks for a tree the take was not told of`);
  }
  const dropped = snapshotStrippedAbsence(project);
  const removes = new Set(dropped === null ? [] : dropped.removes);
  const root = projectRoot(project);
  for (const section of sections.slice(1)) {
    if (section.where.includes(' ')) {
      throw new Error(`${path}: the segment for ${JSON.stringify(section.where)} names a where with a space in it, and a where is written on an unbroken header`);
    }
    const bare = section.where.startsWith(`${project.root}/`) ? section.where.slice(project.root.length + 1) : section.where;
    /// The two ways an entry leaves a tree are answered apart, and this pass reads the ones the read itself keeps:
    /// a name face the shell gives up is read off the tree the mirror still carries, so a segment under one stands
    /// nowhere; a strip rule is read off the entry's own name at whatever depth, and a segment it answers is the one
    /// `snapshotSections` drops out loud before any caller sees it, so that face is not decided here.
    const parts = bare.split('/').slice(0, -1);
    const shell = parts.filter((part) => deshellFace(project).names.includes(part));
    if (shell.some((part) => carriedNames(project, root).includes(part))) {
      throw new Error(`${path}: the segment for ${section.where} stands under a build root the strip removes from ${project.id}, so the snapshot would carry a file the merge reads as a build root of its own`);
    }
    if (removes.has(bare) && bare !== snapshotMemberOf(project)) {
      throw new Error(`${path}: the segment for ${section.where} carries a file the strip removes from ${project.id}, so the snapshot would carry a shell face the mirror never reads`);
    }
  }
  for (let at = 2; at < sections.length; at += 1) {
    const before = sections[at - 1].header ? '' : sections[at - 1].where;
    const after = sections[at].header ? '' : sections[at].where;
    if (!(before < after)) {
      throw new Error(`${path}: the segment for ${sections[at].where} stands after ${sections[at - 1].where}, and a snapshot carries each where once in where order`);
    }
  }
}

/// Each segment under the path that card stands at in the tree, which is the path it stands at in the
/// mirror too: the take copies the tree whole into its root, so a card the tree states at a path reads
/// back at that same path, and a declared root joined to it is a reading no caller has to undo.
///
/// A segment under a name the strip removes is read off and dropped before any caller sees it: the tree that
/// snapshot was taken from carried an entry the strip takes down, so nothing the mirror reads stands at that
/// path, and a card that text names is no card of the tree this repository builds. Every drop is said out
/// loud, because a snapshot and a mirror that part on an entry the strip is not answerable for is the
/// difference `assertSections` refuses and this is not that: what leaves here left both sides alike.
export function snapshotSections(project) {
  const declared = declarationOf(project);
  const path = snapshotPath(declared);
  if (!existsSync(path)) {
    throw new Error(`[absorbed-sources] ${path} stands nowhere, and it is the snapshot of ${declared.id} the take writes`);
  }
  const read = snapshotLayout(snapshotLines(normalized(readFileSync(path, 'utf8'))), path);
  assertSections(read, declared, path);
  const sections = withoutStrippedSections(read, declared);
  const problem = snapshotReadingProblem(declared, path, sections);
  if (problem !== null) throw new Error(`[absorbed-sources] ${problem}`);
  return new Map(heldSections(sections));
}

function strippedSection(project, section) {
  if (section.header) return false;
  const bare = section.where.startsWith(`${project.root}/`) ? section.where.slice(project.root.length + 1) : section.where;
  const face = stripRules(project);
  return bare.split('/').slice(0, -1).some((part) => face.within(part));
}

function withoutStrippedSections(sections, project) {
  const kept = [sections[0]];
  const dropped = [];
  for (const section of sections.slice(1)) {
    if (strippedSection(project, section)) dropped.push(section.where);
    else kept.push(section);
  }
  if (dropped.length === 0) return kept;
  const named = dropped.slice(0, 8).join(', ');
  console.log(
    `[absorbed-sources] ${snapshotPath(project)}: ${dropped.length} segment(s) stand on a face the strip removes from ` +
      `${project.id} and leave the reading: ${named}${dropped.length > 8 ? `, and ${dropped.length - 8} more` : ''}`,
  );
  return kept;
}

function snapshotReadingProblem(declared, path, sections) {
  const wheres = sections.slice(1).map((section) => section.where);
  const why = memberCardProblem(declared, wheres);
  if (why === null) return null;
  return `${path} states ${why}`;
}

/// The member's card, read from where the segments an answer carries stand: the
/// card below the tree's root stands under the member's own path there, and it is
/// the one card the tree states its dependencies in.
function memberCardProblem(project, wheres) {
  const held = new Set(wheres);
  const own = snapshotMemberOf(project);
  const second = TREE_MANIFEST;
  if (!held.has(own)) {
    return `${own} where the tree's own card stands and no segment for it, so which card the tree states its dependencies in stands nowhere`;
  }
  const other = own !== second && held.has(second);
  return other
    ? `${second} and ${own} both, and a tree states its dependencies in one crate`
    : null;
}

export function snapshotMemberOf(project) {
  const declared = declarationOf(project);
  const directory = declared.sync?.packageDirectory ?? '';
  return directory === '' ? TREE_MANIFEST : `${directory}/${TREE_MANIFEST}`;
}

/// The key a snapshot keeps a card under, which is where that card stands in the tree: a segment states
/// the tree's own path, and `snapshotMemberOf` names the member's card by that same path.
function snapshotCardKey(where) {
  return where;
}

function heldSections(sections) {
  return sections.slice(1).map((section) => [snapshotCardKey(section.where), { kind: section.kind, text: section.text }]);
}

export function snapshotMemberText(project) {
  const declared = declarationOf(project);
  const where = snapshotMemberOf(declared);
  const held = snapshotSections(declared).get(where);
  if (held === undefined) {
    throw new Error(
      `[absorbed-sources] ${snapshotPath(declared)} carries no segment for ${where}, so the member manifest the mirror ` +
        `derives from ${declared.id} stands written nowhere`,
    );
  }
  return held.text;
}

/// The entries the take never copies: the tree's `.cargo` is a build root, and the strip removes
/// it from the taken copy, so a snapshot keeping it would carry a file the merge then reads as a
/// build root the mirror states for itself.
/// A name face leaves a tree whole and is not subject to the strip's exceptions: it is the window the
/// tree was built around, so a declared name stands walked into and taken out even where the strip would
/// have spared the directory of that name or removed it before the deshell step ever read the tree.
/// A name face the tree does not carry stands nowhere and is not one of these: the exception is a
/// declaration about a directory that stands, and one that stands nowhere spares and takes nothing.
function deshellWithin(project, name, root) {
  if (!deshellFace(project).names.includes(name)) return stripRules(project).within(name);
  return carriedNames(project, root).includes(name);
}

/// Only the names the tree at `root` carries: the strip walks the taken copy while the mirror still holds
/// the tree of an earlier run, so the copy being stripped is the one the caller names and this reads no
/// root of its own.
export function carriedNames(project, root) {
  const absence = snapshotStrippedAbsence(project);
  const within = absence === null
    ? dirname(join(root, ...shellFrame(project).split('/')))
    : join(root, ...absence.directories[0].split('/').filter((part) => part !== ''));
  return deshellFace(project).names.filter((name) => existsSync(join(within, ...name.split('/'))));
}

/// Where the window card of one tree stands inside the tree, read off the shell face alone: the frame names that
/// card, or the deshell face names the directory the card was given up from. A card is a file a path names, so the
/// reading is the same whether the tree it is read off carries the card yet or not.
function windowCardAt(project) {
  const absence = snapshotStrippedAbsence(project);
  return absence === null
    ? shellFrame(project)
    : [...absence.directories[0].split('/').filter((part) => part !== ''), TREE_MANIFEST].join('/');
}

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

/// Every card and every build input of one tree, each written where it stands in the tree: the window card, the
/// card the derivation reads the member's dependencies in, the card the deshell step cuts the face's blocks out
/// of, every file the tree states itself and its build in, and the package card the frontend is landed from. The
/// strip takes none of them -- each stands under a directory whose name it spares, or under a name it removes by
/// kind rather than by file -- so these are the files the mirror never carries and the settled copy is the only
/// reading of. One list, read by the take that writes it and by the mirror that checks it, because a second
/// spelling of this face is the same face stated twice.
export function settleKeys(project) {
  const keys = [
    windowCardAt(project),
    snapshotMemberOf(project),
    TREE_PACKAGE_MANIFEST,
    ...buildConfigFiles(project),
    ...deshellFace(project).inputs,
  ];
  return [...new Set(keys.map((key) => key.split('/').filter((part) => part !== '' && part !== '.').join('/')))];
}

/// The entries `settleTaken` copies out of a taken tree, each read off the tree at `root`: every entry the strip
/// removes by file name, by prefix and by suffix, whatever directory it stands in, and every key `settleKeys` names
/// the tree carries. A key the tree does not carry is one the snapshot keeps, and this list does not name it: the
/// settled copy carries it from the snapshot, which is the one reading of a card the strip takes. A name face the
/// strip takes down a whole directory by is not this list either: the deshell step reads those out of the tree the
/// mirror still carries, not out of the settled copy.
export function settleEntries(project, root) {
  const face = stripRules(project);
  const manifest = stripManifest(project);
  const files = new Set(manifest.excludedFileNames);
  const named = (entry) => entry.isFile() && (files.has(entry.name)
    || manifest.excludedFilePrefixes.some((prefix) => entry.name.startsWith(prefix))
    || manifest.excludedFileSuffixes.some((suffix) => entry.name.endsWith(suffix)));
  const cards = new Set(settleKeys(project));
  const found = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const kept = where === "" ? entry.name : `${where}/${entry.name}`;
      /// A key is a file the take settles by its own name, and the strip's kind rules say nothing about it: a file named
      /// after a build root is no build root, and a card that names itself in both faces stands once.
      if (cards.has(kept) || named(entry)) {
        found.push(kept);
        continue;
      }
      if (!entry.isDirectory()) continue;
      if (CARRIED_DIRECTORIES.includes(entry.name)) {
        found.push(kept);
        continue;
      }
      /// A directory a key stands under is walked into as well, so the key below it is settled with the tree whole:
      /// a directory the strip removes by kind holds a build input as readily as it holds the build root it names.
      const holds = [...cards].some((key) => key.startsWith(`${kept}/`));
      if ((face.within(entry.name) && !face.spares(entry, root)) && !holds) {
        found.push(kept);
        continue;
      }
      walk(join(dir, entry.name), kept);
    }
  };
  walk(root, "");
  for (const card of cards) {
    if (!existsSync(join(root, ...card.split('/')))) continue;
    if (!found.includes(card)) found.push(card);
  }
  return found;
}

/// Every entry the taken tree is about to lose is first copied to where the derivation reads it, under the
/// path it stands at in that tree: a merge run then takes the tree as it was taken, and what a strip removed
/// is one removed copy rather than a reading of a tree this repository already wrote. The card the deshell
/// face cuts is copied whole as the file it is: the blocks the deshell step takes out of it are read from the
/// tree taken, and the exceptions the strip reads off the mirror say nothing about what that file holds. A key
/// `settleKeys` names that the tree taken does not carry is that tree's card removed before the take read it,
/// and the snapshot is the one reading of that card: it is written here so the settled copy states every key and
/// a later step reads one root for all of them.
export function settleTaken(project) {
  const root = takeRoot(project);
  const to = settleRoot(project);
  if (!existsSync(root)) return [];
  rmSync(to, { recursive: true, force: true });
  const entries = settleEntries(project, root);
  for (const where of entries) {
    const at = join(root, ...where.split('/'));
    const held = statSync(at, { throwIfNoEntry: false });
    if (held === undefined) continue;
    const landed = join(to, ...where.split('/'));
    mkdirSync(dirname(landed), { recursive: true });
    if (held.isDirectory()) cpSync(at, landed, { recursive: true, verbatimSymlinks: true });
    else writeFileSync(landed, readFileSync(at));
  }
  const absent = settleKeys(project).filter((key) => !existsSync(join(root, ...key.split('/'))));
  if (absent.length === 0) return entries;
  const sections = snapshotSections(project);
  for (const key of absent) {
    const section = sections.get(key);
    if (section === undefined) {
      throw new Error(
        `[absorbed-sources] ${project.id} carries ${key} neither in the tree the take landed nor in ${snapshotPath(project)}: ` +
          'a key settleKeys names stands in one of the two, and a key in neither is a list read off a tree that states nothing there',
      );
    }
    const landed = join(to, ...key.split('/'));
    mkdirSync(dirname(landed), { recursive: true });
    writeFileSync(landed, section.text, 'utf8');
  }
  return entries;
}

const STRIP_RULE_KEYS = [
  'excludedFileNames',
  'excludedDirNames',
  'excludedFilePrefixes',
  'excludedFileSuffixes',
  'lockFileNames',
  'identityCardDirs',
  'readBySourceNames',
];

export const TREE_MANIFEST = 'Cargo.toml';

export const TREE_PACKAGE_MANIFEST = 'package.json';

function readBySource(root, name) {
  const walked = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!new Set(['node_modules', 'target', '.git']).has(entry.name)) walk(join(dir, entry.name));
        continue;
      }
      if (/\.(rs|mjs|js)$/.test(entry.name)) walked.push(join(dir, entry.name));
    }
  };
  walk(root);
  return walked.some((path) => readFileSync(path, 'utf8').includes(`"${name}/`));
}

export function stripManifest(project) {
  return JSON.parse(readFileSync(stripManifestPath(project), 'utf8'));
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
  const cardDirs = new Set(face.identityCardDirs);
  const readNames = new Set(face.readBySourceNames);
  return {
    within: (entry) => withinFace(face, dirs, files, entry),
    spares: (entry, root) => sparesOnFace(face, cardDirs, readNames, entry, root),
    locks: lockNamesOn(face),
  };
}

/// The cards that state a dependency inside a foreign target block: one entry per card, keyed by the crate directory
/// below the tree root, naming the target the block speaks for and the edge lines that leave the card from inside it.
/// The edges stand spelled as the tree's card spells them: a block this build does not compile keeps every edge that
/// names a crate of its own, and the target the block speaks for is the platform this build does not compile.
const NATIVE_ONLY_EDGES = [
  {
    crate: 'src/apps/desktop',
    block: 'macos',
    edges: ['wry = { workspace = true }', 'webview2-com = { workspace = true }'],
  },
];

/// Which card a dependency entry was read off, as the tree's own `[workspace]` states it: a member the tree
/// lists, an excluded directory the tree lists, or a card the tree lists under neither -- the crate its
/// crates carry as a directory that is nobody's member.
export const MEMBER = 'member';
export const EXCLUDED = 'excluded';
export const UNLISTED = 'unlisted';

/// The one reading of what a card states, taken by every write of a card that stands under a tree: the table walk over
/// the cards `NATIVE_ONLY_EDGES` names happens here, and each caller hands the card's own path and its own text. A card
/// the table names is written as this returns it, in the mirror the build reads and in every copy laid from one.
export function cutCard(card, text) {
  const entry = NATIVE_ONLY_EDGES.find((held) => card.endsWith(join(...held.crate.split('/'), TREE_MANIFEST)));
  if (entry === undefined) return text;
  const lines = text.split(/(?<=\n)/);
  const inside = withinBlock(lines, entry.block);
  const leaving = entry.edges.filter((edge) => inside.some((line) => line.trim() === edge));
  if (leaving.length === 0) return text;
  return lines.filter((line) => !leaving.includes(line.trim())).join('');
}

/// The cards the table names, each with the path it stands at below one tree's root: a caller walking a copy of a tree
/// reads this list rather than the table, so a card is cut where it stands and nowhere a second spelling of it says.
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

/// The one lock a tree keeps at any depth. A resolved graph is the tree's own word about which
/// versions it read, and the merged graph is the one the mirror resolves: a lock left in a tree
/// is a second answer to a question the one lock has already answered.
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
        if (!names.has(entry.name) && !face.within(entry.name) && !deshellWithin(project, entry.name, root)) walk(full, `${nested}/`);
        continue;
      }
      if (names.has(entry.name)) found.push(nested);
    }
  };
  walk(root, '');
  return found;
}

function withinFace(face, dirs, files, entry) {
  const name = typeof entry === 'string' ? entry : entry.name;
  return (
    dirs.has(name)
    || files.has(name)
    || face.excludedFilePrefixes.some((prefix) => name.startsWith(prefix))
    || face.excludedFileSuffixes.some((suffix) => name.endsWith(suffix))
  );
}

function sparesOnFace(face, cardDirs, readNames, entry, root) {
  return (
    entry.isDirectory()
    && (cardDirs.has(entry.name) || (readNames.has(entry.name) && readBySource(root, entry.name)))
  );
}

export function packageManifestPath(project) {
  const declared = project?.sync?.packageManifest;
  if (typeof declared !== 'string' || declared === '') {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares no \`sync.packageManifest\``);
  }
  const root = project?.root;
  if (typeof root !== 'string' || root === '') {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares no \`root\``);
  }
  const rootSegments = root.replace(/\/+$/, '').split('/');
  const segments = declared.replace(/\/+$/, '').split('/');
  const underRoot = segments.length > rootSegments.length && rootSegments.every((segment, index) => segments[index] === segment);
  if (!underRoot) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.packageManifest\` as ${JSON.stringify(declared)}, ` +
        `which does not stand under its declared root \`${root}\``,
    );
  }
  return segments.slice(rootSegments.length).join('/');
}

export function packageDirectory(project) {
  const declared = project?.sync?.packageDirectory;
  if (declared === undefined) return '';
  if (typeof declared !== 'string' || declared === '' || declared.startsWith('/') || declared.includes('..')) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.packageDirectory\` as ${JSON.stringify(declared)}, ` +
        'which is not a directory inside its declared root. A tree whose root is the crate leaves the key out.',
    );
  }
  return declared.replace(/\/+$/, '');
}

export function strippedDirectoryPath(project, root = projectRoot(project)) {
  const declared = project?.sync?.strippedPackageDirectory;
  if (typeof declared !== 'string' || declared === '' || declared.startsWith('/') || declared.includes('..')) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.strippedPackageDirectory\` as ${JSON.stringify(declared)}, ` +
        'which is not a directory inside its declared root',
    );
  }
  return join(root, ...declared.replace(/\/+$/, '').split('/').filter(Boolean));
}

const STRIPPED_CARD = TREE_MANIFEST;

/// The deshell face of a tree read off its card in the snapshot, never off the tree on disk: the strip
/// removes that card, so a reader that asks the taken tree whether the card stands there asks a tree the
/// strip has already emptied and reads its own absence as the tree having given nothing up.
export function strippedAbsence(project) {
  const declared = project?.sync?.strippedPackageDirectory;
  if (declared === undefined) return null;
  const root = projectRoot(project);
  const within = strippedDirectoryPath(project, root);
  const segment = (name) => relative(root, join(within, name)).split('\\').join('/');
  return { segment, directories: [segment('')], adds: [], removes: [segment(STRIPPED_CARD)] };
}

export const snapshotStrippedAbsence = strippedAbsence;

/// The whole face one tree gives up as a shell face: the entries that leave it whole and the build input
/// its blocks are read out of. Every declared tree states its own, and a tree that states none is not
/// taken for one that gives nothing up.
export function deshellFace(project) {
  const path = join(SCRIPT_DIR, 'deshell-manifest.json');
  const face = JSON.parse(readFileSync(path, 'utf8'));
  for (const kind of ['files', 'blocks']) {
    if (!Array.isArray(face[kind]) || face[kind].length === 0) {
      throw new Error(`${path} names no \`${kind}\`, and the face the deshell step takes out of a tree stands written there`);
    }
  }
  const names = [];
  for (const entry of face.files) {
    if (typeof entry?.project !== 'string' || entry.project === '') {
      throw new Error(`${path}: a file face names no \`project\`, so nothing says which tree it is a face of`);
    }
    if (!Array.isArray(entry.names) || entry.names.length === 0) {
      throw new Error(`${path}: the file face of ${entry.project} carries no \`names\`, so that tree gives up nothing by name`);
    }
    if (entry.project !== project.id) continue;
    for (const name of entry.names) {
      if (!names.includes(name)) names.push(name);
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
  if (names.length === 0 || inputs.length === 0) {
    throw new Error(
      `${path} names no file face and no block face for ${project.id}, and that tree declares a shell face of its own: ` +
        'a tree whose names stand nowhere is not a tree that gives no window up',
    );
  }
  return { path, project: project.id, names, inputs, blocks };
}

export const SHELL_KEY = '_shell';

const SHELL_INTERNAL = 'bench';

const SHELL_OWN_KEYS = ['_comment', 'crate', 'frame'];

/// The shell face, read where the declaration names it: the path is this repository's own, so it is
/// resolved against the repository root and nowhere else. `card` is the window and `bench` is the one
/// place its frontend is built in.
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

/// The card one tree's window is laid over, as the shell face names it: each tree states its own.
export function shellFrame(project) {
  const frame = shellFace().frame?.[project.id];
  if (typeof frame !== 'string' || frame === '') {
    throw new Error(`[absorbed-sources] the shell face names no window card for ${project.id}, so that tree's window is drawn from nothing`);
  }
  return frame;
}

export function hostDerivedPath(project) {
  const root = join(REPO_ROOT, ...String(project?.root ?? '').split('/').filter(Boolean));
  return join(root, ...packageManifestPath(project).split('/'));
}

export function buildConfigFiles(project) {
  return declaredFiles(project, 'buildConfigFiles');
}

/// The files a tree names for reading itself whole: the cards it states itself in, which the take
/// keeps, and beside them this tree's own shell face's build inputs, which the merge derives from and
/// which the take composes rather than copies.
export function verbatimFiles(project) {
  const files = buildConfigFiles(project);
  for (const name of deshellFace(project).inputs) {
    if (files.includes(name)) continue;
    throw new Error(
      `[absorbed-sources] ${project.id} carries the shell build input ${name} and \`sync.buildConfigFiles\` names it nowhere, so ` +
        'the merge derives that face from a file the take never kept and the chain that starts it reads nothing',
    );
  }
  return files;
}

/// The names of the files one tree gives up as a shell face: each entry leaves that tree whole.
export function deshellNames(project) {
  return deshellFace(project).names;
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

export function packageDirectoryRequirement(project) {
  if (mechanism(project) === 'cargo-workspace') return 'none';
  return project?.sync?.backendPackage === undefined && project?.sync?.strippedPackageDirectory === undefined
    ? 'none'
    : 'required';
}

export function assertMechanismPairing(project) {
  const declared = project?.sync?.packageDirectory;
  const wants = packageDirectoryRequirement(project);
  const present = typeof declared === 'string' && declared !== '';
  if (wants === 'none' && present) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names no crate below its root, and it names ` +
        `\`sync.packageDirectory\` as ${JSON.stringify(declared)}: the tree's own crate stands at its root`,
    );
  }
  if (wants === 'required' && !present) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names a crate the deshell step reads and that crate stands below its ` +
        `root, and it names no \`sync.packageDirectory\`: the one crate the mirror carries for a single-crate tree stands at ` +
        'that directory and nowhere else',
    );
  }
  return wants;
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

