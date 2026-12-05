#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { targetDir } from './target-dir.mjs';
import { lineTerminator, splitLines, tableLines } from './toml-lines.mjs';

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
    /// 一份声明面有三类树：Rust workspace 树、单 crate 树、以及不参与编译的 Python 树。
    /// 前两类各有一份快照卡（`snapshotFile`），第三类没有：它不合成、不进 members、不进任何 Cargo 面。
    const compiled = mechanism(project) !== 'python-payload';
    const required = compiled
      ? ['id', 'root', 'url', 'branch', 'snapshotFile', 'stripManifest']
      : ['id', 'root', 'url', 'branch', 'stripManifest'];
    for (const key of required) {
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

/// The trees that reach a Cargo face: a tree the workspace compiles, which is every tree but the one landed as a payload. A
/// payload tree has no snapshot card, no members and no lock, so a reader of those reads this list and never the whole
/// declaration: the mechanism decides the reader here, once, rather than at each place a card is read.
export function compiledProjects() {
  return absorbedProjects().filter((project) => mechanism(project) !== 'python-payload');
}

/// One root holds one tree, and this is the root the take lands it at, the mirror reads it at, the strip acts on it at
/// and NOTICE names it by: a declared root that stands anywhere else states a second copy of the same tree.
export const NATIVE_CARD = 'src/apps/desktop-nsh/native/Cargo.toml';

/// A file a tree states, read at the two copies the chain keeps: the mirror is the copy every later step reads, and the take
/// is the only copy a run that has not laid the mirror yet holds. A place both answer is read at the mirror, and a place neither
/// holds stops the run by name rather than by a read that finds nothing.
export function resolveTake(id, relative) {
  const project = absorbedProjects().find((entry) => entry.id === id);
  if (project === undefined) {
    throw new Error(`[absorbed-sources] no project \`${id}\` is declared, so ${relative} is read below none`);
  }
  const below = relative.split('/').filter((part) => part !== '' && part !== '.');
  for (const root of [mirrorRoot(project), takeRoot(project)]) {
    const at = join(root, ...below);
    if (existsSync(at)) return at;
  }
  throw new Error(`[absorbed-sources] neither ${mirrorRoot(project)} nor ${takeRoot(project)} carries ${relative}, so no step reads it`);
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

/// 不参与编译的树没有快照卡：它不合成、不进 members、不进任何 Cargo 面，快照对它无所指。
export function snapshotPath(project) {
  if (typeof project?.snapshotFile !== 'string' || project.snapshotFile === '') return null;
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

/// The line ending a card is written on: the snapshot holds one run and a card holds the one its tree states it on, so the
/// run a card was taken on is named by the segment and put back on every line of the card the reader hands out. The name is
/// the run spelled out, since a run written as itself would end the line that states it.
const SNAPSHOT_RUNS = '# lvpa-run ';
const RUN_CRLF = 'crlf';
const RUN_NONE = 'lf';

function cardRun(text) {
  return text.includes('\r\n') ? RUN_CRLF : RUN_NONE;
}

function runCharacters(run) {
  if (run === RUN_NONE) return '';
  if (run === RUN_CRLF) return '\r';
  throw new Error(`[absorbed-sources] a segment names the run ${JSON.stringify(run)}, and the runs a card is written on are ${RUN_NONE} and ${RUN_CRLF}`);
}

/// The closes a card's own body states, each put behind a marker no reader takes for a segment: a card of these trees writes
/// the very marker this file writes a segment with, so the line is held apart here and put back by the reader.
const SNAPSHOT_BODY = '# lvpa-body ';

/// A body line as the snapshot writes it: one that would open or close a segment is held behind the body marker, and one that
/// stands as it is stands as it is.
function bodyHeld(line) {
  return line.startsWith(SNAPSHOT_OPENS) || line.startsWith(SNAPSHOT_CLOSES) ? `${SNAPSHOT_BODY}${line}` : line;
}

function bodyBack(line) {
  return line.startsWith(SNAPSHOT_BODY) ? line.slice(SNAPSHOT_BODY.length) : line;
}

/// The first line that closes the segment opened for this where: the close stands at the end of the segment, so the search is
/// a forward walk from the header and the first marker naming that where closes it. A body line states no marker here.
function segmentClose(lines, from, where) {
  for (let at = from + 1; at < lines.length; at += 1) {
    const closes = lines[at].startsWith(SNAPSHOT_CLOSES) ? lines[at].slice(SNAPSHOT_CLOSES.length) : null;
    if (closes === null) continue;
    if (closes === where || (where === null && !closes.includes(' '))) return at;
  }
  return -1;
}

function snapshotLayout(lines, path) {
  const sections = [];
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at];
    if (line === SNAPSHOT_ASIDE) {
      const close = lines.indexOf(SNAPSHOT_ENDS, at + 1);
      if (close === -1) {
        throw new Error(`${path}:${at + 1}: ${JSON.stringify(line)} opens an aside and ${JSON.stringify(SNAPSHOT_ENDS)} closes none`);
      }
      sections.push({ kind: 'aside', where: null, header: false, openAt: at, closeAt: close, body: lines.slice(at + 1, close), tailAt: close - 1 });
      at = close;
      continue;
    }
    if (!line.startsWith(SNAPSHOT_OPENS)) {
      throw new Error(`${path}:${at + 1}: this line stands outside every segment, and a snapshot is segments alone: ${JSON.stringify(line)}`);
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
    const close = segmentClose(lines, at, header ? null : where);
    if (close === -1) {
      throw new Error(`${path}: the segment for ${where} opens at # >>> lvpa-snapshot ${kind} ${where} and no # <<< lvpa-snapshot ${where} closes it`);
    }
    const held = lines.slice(at + 1, close);
    const ran = held[0]?.startsWith(SNAPSHOT_RUNS);
    const runStated = ran ? held[0].slice(SNAPSHOT_RUNS.length) : RUN_NONE;
    const body = (ran ? held.slice(1) : held).map(bodyBack);
    if (body.length === 0) {
      throw new Error(`${path}: no original stands between the header for ${where} and its close, so that segment carries nothing`);
    }
    sections.push({ kind, where, header, openAt: at, closeAt: close, body, run: runStated });
    at = close;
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

/// The text a segment carries, read as the card its tree wrote: the snapshot holds one line ending and the card holds the one
/// it was taken on, so the run the segment names is put back on every line of the body here and nowhere else. A card ends on
/// the line its tree ends it with, so the body ends on that line and one run alone closes it.
function snapshotText(section) {
  const characters = runCharacters(section.run);
  const lines = characters === '' ? section.body : section.body.map((line) => `${line}${characters}`);
  return [...lines, section.run === RUN_NONE ? '' : characters.slice(1)].join('\n');
}

function closersOf(line) {
  return line.startsWith(SNAPSHOT_CLOSES) ? line.slice(SNAPSHOT_CLOSES.length) : null;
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

/// The cards a take answers from the declaration: the card its crates stand under, stated as the place it stands at below the
/// tree root, the card its frontends stand under, stated as the file name the take writes at the tree's root, and the member
/// card of a crate the tree states no card of its own for, stated where the line states it. A tree landed as a payload reaches
/// no Cargo face and answers no card at all.
function takenCardsOf(project) {
  const declared = declarationOf(project);
  if (mechanism(declared) === 'python-payload') return new Set();
  const cards = new Set([crateCardOf(declared)]);
  const named = takenCardName(declared);
  if (named !== null) cards.add(named);
  return cards;
}

/// A card the take lays is stated in the declaration it was laid from, and the card itself stays beside the tree's sources: the
/// declaration is the one place a card written from the tree is read, so a card the tree carries and the take lays is the card
/// the declaration states, segment for segment. A card the line states at a place the take lays stands as the take states it,
/// and a card of a crate the tree carries a workspace card for is the line's own statement of that crate.
/// The cards the take lays are the cards the declaration states, and the declaration is the one place a card is read: the take is a
/// copy of the upstream tree at one commit, so a card written back off it states what the upstream stated at that commit and the
/// line the repository builds on stands unread. The cards the take carries are counted here and written nowhere.
export function stateCarriedCards(project) {
  const declared = declarationOf(project);
  return carriedByTree(declared, takeRoot(declared)).length;
}
/// The header a declaration writes a card under, read as the card it states: a card stands in the file the declaration states
/// it for, and the body below that header is the card's own text.
function declaredCard(project, where) {
  const held = snapshotRunningCards(project).get(where);
  if (held === undefined) {
    throw new Error(
      `[absorbed-sources] ${snapshotPath(project)} carries no segment for ${where}, and that is the card the take writes at the ` +
        `root of ${project.id}`,
    );
  }
  if (held.header) {
    throw new Error(
      `[absorbed-sources] ${snapshotPath(project)} carries ${where} as a header rather than as a card, and the take writes the ` +
        'body it states',
    );
  }
  return held;
}

/// The card a tree states at one place: the one the mirror carries where it carries it, the one the declaration states where
/// that place is one of the two cards the take answers from the declaration, and nothing where neither states one.
export function statedCard(project, where) {
  return mirrorCard(project, where) ?? (takenCardsOf(project).has(where) ? declaredCard(project, where) : null);
}

/// The two cards the take answers from the declaration, as the file states them: the file states a card under the header this
/// repository writes for it, and the body below that header is the card's own text. A card the take answers from the
/// declaration and the file states no header for is one the take writes from the card the tree carries as it lands.
/// A card the mirror carries is the card the tree states: the take lands the tree at the mirror and the strip and every later
/// step act on that one copy, so a card is read where it stands in the mirror and written there by a reader that changes it.
/// A tree the take holds no copy of is read where the declaration states the cards it carries.
export function snapshotRunningCards(project) {
  const path = snapshotPath(project);
  if (path === null) return new Map();
  if (!existsSync(path)) {
    throw new Error(`[absorbed-sources] ${path} stands nowhere, and it is where the cards of ${project.id} are written`);
  }
  const cards = new Map();
  const lines = snapshotLines(normalized(readFileSync(path, 'utf8')));
  for (const section of snapshotLayout(lines, path).slice(1)) {
    if (section.header) {
      throw new Error(
        `[absorbed-sources] ${path} carries a declaration header where a card stands, and that header states no card`,
      );
    }
    cards.set(section.where, { kind: section.kind, text: snapshotText(section) });
  }
  return cards;
}

const SNAPSHOT_CARD_NAMES = [TREE_MANIFEST, TREE_PACKAGE_MANIFEST];

const WINDOWS_TABLE = "target.'cfg(windows)'.dependencies";

/// The cards a tree carries, stated as the place each stands at below the tree root: the take is the one copy of the tree at
/// one commit, so the cards it carries are the cards a take lays, and the mirror carries them once the tree is laid there. A
/// card a directory carries below an installed one speaks for a package no tree states.
export function carriedCardTexts(project) {
  const root = existsSync(mirrorRoot(project)) ? mirrorRoot(project) : takeRoot(project);
  const held = new Map();
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!INSTALLED_DIRECTORIES.includes(entry.name) && entry.name !== '.git') walk(join(dir, entry.name), named);
        continue;
      }
      if (!SNAPSHOT_CARD_NAMES.includes(entry.name)) continue;
      held.set(named, { kind: entry.name === TREE_PACKAGE_MANIFEST ? 'json' : 'toml', text: readFileSync(join(dir, entry.name), 'utf8') });
    }
  };
  walk(root, '');
  return held;
}

const CARRIED_EDGE_TABLES = /^(target\..*\.)?(dependencies|build-dependencies)$/;

/// The card of a tree with the crates its patches require standing in it: the root card states the series in the table every
/// member reaches through `workspace = true`, and the member card a patch lands its body in states that reach.
export function carriedPatchEdges(text, crates) {
  const unique = crates.filter((crate, at) => crates.findIndex((one) => one.key === crate.key) === at);
  const fresh = unique.filter((crate) => text.split(new RegExp(`^[ \\t]*${crate.key}[ \\t]*=`, 'mu')).length - 1 === 0);
  if (fresh.length === 0) return text;
  const run = lineTerminator(text) === '' ? '\n' : '\r\n';
  const root = text.includes('[workspace.dependencies]');
  const rows = root
    ? tableLines(text, 'workspace.dependencies', 'the root card')
    : tableLines(text, WINDOWS_TABLE, 'the member card');
  const last = rows.findLast((line) => line.trim() !== '' && !line.trim().startsWith('#'));
  if (last === undefined) throw new Error('[absorbed-sources] a requirement lands in a table of a card that states no entry in it');
  const head = text.indexOf(root ? '[workspace.dependencies]' : `[${WINDOWS_TABLE}]`);
  const found = text.indexOf(`${last}${run}`, head);
  if (found < 0) throw new Error('[absorbed-sources] a card states no line the table holding the requirement keeps');
  const at = found + last.length + run.length;
  const stated = fresh.map((crate) => (root
    ? `${crate.key} = { version = "${crate.version}" }${run}`
    : `${crate.key} = { workspace = true }${run}`));
  return `${text.slice(0, at)}${stated.join('')}${text.slice(at)}`;
}

const SNAPSHOT_HEADER = [
  'Settled from the take of the tree, card for card, as the tree states each one.',
  'This is the one place a card of that tree is read: the mirror carries what the strip leaves,',
  'and a card the declaration does not state is a card no later step reads.',
];

/// One patch's replacements landed on one source text, read by the one rule this repository states for an anchor: a
/// `find` that stands exactly once is the span the patch means, and a `find` that stands zero or twice names no span, and
/// one span of text is replaced once however many replacements name it. A declaration that states bodies and lands none
/// of them answers `idle`, so a patch whose anchors no longer stand in the source it names reads as that and not as a
/// patch that changed nothing because it had nothing to change. The snapshot and the mirror are two copies of one tree,
/// so both are written by this reading rather than each deciding for itself whether a patch is in.
export function patchSource(source, face) {
  const replacements = face?.replacements ?? [];
  const found = [];
  for (const replacement of replacements) {
    if (typeof replacement?.find !== 'string' || replacement.find === '') continue;
    if (typeof replacement.replace !== 'string') continue;
    if (source.split(replacement.find).length - 1 !== 1) continue;
    if (found.some((one) => source.slice(one.at, one.end) === replacement.find)) continue;
    const at = source.indexOf(replacement.find);
    found.push({ at, end: at + replacement.find.length, replace: replacement.replace });
  }
  const stated = replacements.filter(
    (replacement) => typeof replacement?.find === 'string' && replacement.find !== '' && typeof replacement.replace === 'string',
  ).length;
  const idle = stated > 0 && found.length === 0;
  const overlapping = found.some((one, position) =>
    found.slice(position + 1).some((other) => one.at < other.end && other.at < one.end));
  if (overlapping) return { text: source, landed: 0, stated, idle: false, overlapping: true };
  let text = source;
  for (const anchor of [...found].sort((one, other) => other.at - one.at)) {
    text = `${text.slice(0, anchor.at)}${anchor.replace}${text.slice(anchor.end)}`;
  }
  return { text, landed: found.length, stated, idle, overlapping: false };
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
/// state for one target alone, so the declaration names them itself and this is the one reader of that list.
export function patchCrateEdges(name, face) {
  if (face?.crates === undefined) return [];
  if (!Array.isArray(face.crates)) {
    throw new Error(`[absorbed-sources] patches/${name} states \`crates\` as no list of the crates its bodies read`);
  }
  return face.crates.map((crate) => {
    if (typeof crate?.key !== 'string' || crate.key === '' || crate.key.includes(' ') || typeof crate?.version !== 'string' || crate.version === '') {
      throw new Error(
        `[absorbed-sources] patches/${name} states a crate as ${JSON.stringify(crate)}, and a crate is named by its key and the series it resolves at`,
      );
    }
    return { key: crate.key, version: crate.version };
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

/// The crates every declaration of one tree requires, keyed by the one card the requirement lands in: a crate the root table
/// already states is one the mirror resolves from there, and every other requirement is written into that table, which is
/// where the members reach a crate through `workspace = true`. Two declarations requiring one crate at two series stop the
/// run: one graph resolves one series of a crate.
export function patchedCrateEdges(project) {
  const edges = new Map();
  const series = new Map();
  for (const { tree, key, version, landed } of declaredPatchCrates()) {
    if (tree !== project.id && tree !== project.root) continue;
    const at = series.get(key);
    if (at !== undefined && at !== version) {
      throw new Error(
        `[absorbed-sources] two patches of ${project.id} require \`${key}\` at ${JSON.stringify(at)} and ${JSON.stringify(version)}, ` +
          'and one graph resolves one series of a crate',
      );
    }
    series.set(key, version);
    const where = landed !== undefined && landed.startsWith('member:')
      ? `${landed.slice('member:'.length).split('/').slice(1).join('/')}/${TREE_MANIFEST}`
      : TREE_MANIFEST;
    const held = edges.get(where) ?? [];
    held.push({ key, version });
    edges.set(where, held);
  }
  return [...edges.entries()];
}

/// The snapshot the declaration states, written from the take: every card the tree carries as it lands, under the header this
/// repository writes for it, in the order the tree states them. A card the take carries twice is one card, and a take that
/// stands nowhere writes nothing: the mirror is then the only copy the cards are read off.
export function writeSnapshot(project) {
  const path = snapshotPath(project);
  if (path === null) return 0;
  const root = takeRoot(project);
  if (!existsSync(root) && !existsSync(mirrorRoot(project))) {
    throw new Error(
      `[absorbed-sources] ${root} stands nowhere, and it is where the cards of ${project.id} are read off: the snapshot ` +
        `${path} is written from the take and from no other copy`,
    );
  }
  const cards = carriedCardTexts(project);
  const edgesAt = new Map(patchedCrateEdges(project));
  const lines = [
    `# >>> lvpa-snapshot ${SNAPSHOT_HEADER_KIND} ${SNAPSHOT_HEADER_WHERE}`,
    ...SNAPSHOT_HEADER,
    `# <<< lvpa-snapshot ${SNAPSHOT_HEADER_WHERE}`,
  ];
  const idle = [];
  for (const where of [...cards.keys()].sort()) {
    const card = cards.get(where);
    const patched = patchedCard(project, where, card.text);
    const text = carriedPatchEdges(patched.text, edgesAt.get(where) ?? []);
    idle.push(...patched.idle);
    const run = cardRun(text);
    const body = normalized(text).split('\n').map((line) => bodyHeld(run === RUN_NONE ? line : `${line}${runCharacters(run)}`));
    body.pop();
    lines.push(`# >>> lvpa-snapshot ${card.kind} ${where}`, `${SNAPSHOT_RUNS}${run}`, ...body, `# <<< lvpa-snapshot ${where}`);
    const settled = join(settleRoot(project), ...where.split('/'));
    mkdirSync(dirname(settled), { recursive: true });
    writeFileSync(settled, text, 'utf8');
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join('\n')}\n`, 'utf8');
  for (const missed of idle) {
    process.stdout.write(
      `[absorbed-sources] patches/${missed.name}: its anchors stand 0 times in ${missed.file}, so the snapshot card stands as the tree states it\n`,
    );
  }
  return cards.size;
}

/// A card as the snapshot states it: the take's own text with every patch this repository declares for that place landed
/// on it, so the copy settled below `.lvpa/settle/` and the copy the mirror carries are one text read of one patch set.
/// A declaration whose anchors stand nowhere in the card leaves the card as it is and comes back named, so the run says
/// which declaration missed rather than reading as a patch that changed nothing.
function patchedCard(project, where, text) {
  let held = text;
  const idle = [];
  for (const patch of patchesAt(project, where)) {
    const landed = patchSource(held, patch);
    held = landed.text;
    if (landed.idle) idle.push({ name: patch.name, file: patch.file });
  }
  return { text: held, idle };
}

/// The card a tree states at one place, read off the line the take runs on: a card a tree states is the card the take writes,
/// and a place the line states no card at stands on no card of that tree.
function snapshotCardText(project, where) {
  const path = snapshotPath(project);
  if (path === null) return null;
  if (!existsSync(path)) {
    throw new Error(
      `[absorbed-sources] ${path} stands nowhere, and it is where the card ${where} of ${project.id} is read`,
    );
  }
  const held = snapshotLayout(snapshotLines(normalized(readFileSync(path, 'utf8'))), path)
    .find((section) => section.where === where);
  return held === undefined || held.header ? null : snapshotText(held);
}

const INSTALLED_DIRECTORIES = ['node_modules'];

/// The cards the mirror carries and the take lays, read as the tree states them.
export function carriedCardNames(project) {
  return [...new Set([...carriedByTree(project, mirrorRoot(project)), ...carriedByTree(project, takeRoot(project))])]
    .map((where) => `${project.id}\u0000${where}`);
}
function carriedByTree(project, root) {
  const cards = [];
  const { strip } = stripRules(project);
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== '.git') walk(join(dir, entry.name), named);
        continue;
      }
      if (!SNAPSHOT_CARD_NAMES.includes(entry.name)) continue;
      if (root === takeRoot(project) && strip(entry, where)) continue;
      cards.push(named);
    }
  };
  if (existsSync(root)) walk(root, '');
  return cards;
}

function cardAt(at, where) {
  return { kind: where.split('/').pop() === TREE_PACKAGE_MANIFEST ? 'json' : 'toml', text: readFileSync(at, 'utf8') };
}

/// The place a card the line states stands at when neither the mirror nor the take carries it: the place the mirror lays it.
function lineCardPlace(project, where) {
  return join(mirrorRoot(project), ...where.split('/').filter((part) => part !== '' && part !== '.'));
}

/// Every place a tree states a card of its own: the cards the mirror carries, since the mirror is the one place a tree is
/// laid, and the cards the take carries where it holds a copy of the tree. A card the line states for a crate the tree carries
/// no card of its own for stands where the line states it.
function statedWheres(project, taken) {
  const found = carriedByTree(project, mirrorRoot(project));
  for (const where of carriedByTree(project, takeRoot(project))) {
    if (found.includes(where) || INSTALLED_DIRECTORIES.some((name) => where.split('/').includes(name))) continue;
    found.push(where);
  }
  for (const where of taken) if (!found.includes(where)) found.push(where);
  return found;
}
/// The cards a tree states, read where each stands: a card stands on the tree and is the one the line the take runs on states
/// for it. The declaration states a card's text for the cards the take answers from the declaration, and for those alone: a
/// second reader of the cards the tree states is what makes the mirror and the declaration two statements of one card. A card
/// the mirror carries no copy of stands as the line states it.
export function snapshotSections(project) {
  const declared = declarationOf(project);
  const taken = takenCardsOf(declared);
  const cards = snapshotRunningCards(declared);
  const wheres = statedWheres(declared, taken);
  const problem = snapshotReadingProblem(declared, wheres);
  if (problem !== null) throw new Error(`[absorbed-sources] ${problem}`);
  const kept = [];
  for (const where of wheres.sort()) {
    const below = where.split('/').filter((part) => part !== '' && part !== '.');
    const held = cards.get(where);
    if (held !== undefined) {
      kept.push([where, held]);
      continue;
    }
    if (!existsSync(join(mirrorRoot(declared), ...below))) {
      throw new Error(
        `[absorbed-sources] ${mirrorRoot(declared)} carries no ${where}, and the snapshot states no card of ${declared.id} there: ` +
          'the take lands the tree and the snapshot states its cards, so a card neither states stands written nowhere',
      );
    }
    kept.push([where, cardAt(join(mirrorRoot(declared), ...below), where)]);
  }
  return new Map(kept.map(([where, held]) => [snapshotCardKey(where), held]));
}

/// The line a card is read on: every card the declaration states, as the declaration states it.
export function snapshotRunningSections(project) {
  const declared = declarationOf(project);
  return snapshotRunningCards(declared);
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

/// The card a tree states its members in stands where the crate that tree hands in stands, read off the same declaration the
/// member is: a tree whose crate stands at its root states the card at that root, and a tree whose crate stands below the
/// directory its shell was built in states the card at that directory, below the tree's own frontend card. That card is read off
/// the line the take runs on: a tree taken as it lands states its members in the card at its root and the mirror carries them
/// once the tree is laid there.
export function snapshotMemberOf(project) {
  return mechanism(project) === 'python-payload' ? '' : crateCardOf(project);
}

export function snapshotMemberText(project) {
  const declared = declarationOf(project);
  const where = snapshotMemberOf(declared);
  const held = snapshotSections(declared).get(where);
  if (held !== undefined) return held.text;
  const line = snapshotCardText(declared, where);
  if (line !== null) return line;
  throw new Error(
    `[absorbed-sources] neither the mirror of ${declared.id} nor the line the take runs on carries ${where}, so the member manifest ` +
      `the mirror derives from ${declared.id} stands written nowhere`,
  );
}

function snapshotCardKey(where) {
  return where;
}

function deshellWithin(project, name, where, root) {
  return stripRules(project).strip(name, where, root);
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

const EXCLUDED_CRATES = 'excludedCrates';

/// The names a tree states for itself at the two levels it is rooted on, and no strip rule takes them: a rule that removes a
/// directory or a file of one of these names where a tree stands would take the tree's own sources and the cards below them
/// the mirror is read against, and that face belongs to the tree and not to the strip.
const TREE_OWN_NAMES = ['src', 'package.json'];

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
    if (kind === 'file' && (rule.fileNames ?? []).includes(named)) return true;
  }
  return false;
}

/// The card a crate is built from: the one file the workspace root reads a member at, and the one file the snapshot states a
/// crate by. A rule that removes a file by name removes this card with every other file of that name, and a member the root
/// lists answers no card: the card is the promise a member stands on, so it leaves by no name rule and the only cards the take
/// removes are the ones `excludedCrates` states it does not carry.
const CRATE_CARD = TREE_MANIFEST;

export function stripManifest(project) {
  return { project, ...JSON.parse(readFileSync(stripManifestPath(project), 'utf8').replace(/^\uFEFF/, '')) };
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
  const left = excludedCrates(face);
  const declared = buildScriptHomes(project);
  const held = (entry, where) => isDirectoryEntry(entry) && declared.has(`${where}${nameOf(entry)}/`);
  return {
    strip: (entry, where = '') => {
      const name = nameOf(entry);
      const at = `${where}${name}`;
      if (name === CRATE_CARD) return leftByTake(face, at, where) || withinFace(face, dirs, files, entry, where);
      return !treeOwnName(entry, where)
        && !sparedPathNames(face, at)
        && (leftByTake(face, at, where) || (!held(entry, where) && withinFace(face, dirs, files, entry, where)));
    },
    locks: lockNamesOn(face),
  };
}

/// The directories the tree's own cards name as the home of the script cargo runs to build the crate: a card that states
/// `build = "build/main.rs"` builds nothing once that directory leaves, and a rule that strips a build root by name never
/// reaches a directory a card of the tree declares. The copy the cards are read at is the one the strip acts on.
function buildScriptHomes(project) {
  const roots = [...new Set([takeRoot(project), mirrorRoot(project)])].filter((root) => existsSync(root));
  const homes = new Set();
  const walk = (root, dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const below = `${where}${entry.name}`;
      if (entry.isDirectory()) {
        walk(root, join(dir, entry.name), `${below}/`);
        continue;
      }
      if (entry.name !== CRATE_CARD) continue;
      const at = join(root, ...below.split('/'));
      if (!existsSync(at)) continue;
      const named = readFileSync(at, 'utf8').match(/^\s*build\s*=\s*"([^"]+)"/m);
      if (named === null) continue;
      const parts = named[1].split(/[\\/]/).filter((part) => part !== '');
      if (parts.length > 1) homes.add(`${where}${parts.slice(0, -1).join('/')}/`);
    }
  };
  for (const root of roots) walk(root, root, '');
  return homes;
}

/// Whether an entry stands on a tree's own face: the tree's root and one level of the tree's own names below it, which is
/// the two levels its sources and its cards stand on.
function treeOwnName(entry, where) {
  return where === '' && TREE_OWN_NAMES.includes(nameOf(entry));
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

export function lockNamesOn(face) {
  return new Set(face.lockFileNames);
}

export function lockFiles(project, root = projectRoot(project)) {
  if (!existsSync(root)) return [];
  const names = lockNamesOn(stripManifest(project));
  const found = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const nested = `${where}${entry.name}`;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!names.has(entry.name) && !deshellWithin(project, entry.name, where, root)) walk(full, `${nested}/`);
        continue;
      }
      if (names.has(entry.name)) found.push(nested);
    }
  };
  walk(root, '');
  return found;
}

function withinFace(face, dirs, files, entry, where) {
  const name = nameOf(entry);
  const held = `${where}${name}`;
  return (
    dirs.has(name)
    || files.has(name)
    || face.excludedFilePrefixes.some((prefix) => name.startsWith(prefix))
    || face.excludedFileSuffixes.some((suffix) => name.endsWith(suffix))
    || excludedUnder(face, held, isDirectoryEntry(entry) ? 'directory' : 'file')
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
    return { kind: 'none', directory: null };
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
    return { kind: 'the-window', directory };
  }
  return { kind: 'the-directory', directory };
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
