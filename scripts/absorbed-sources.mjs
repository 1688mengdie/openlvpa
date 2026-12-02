#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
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

export function settleRoot(project) {
  return join(targetDir(), 'settle', project.id);
}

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

export function snapshotSections(project) {
  const declared = declarationOf(project);
  const path = snapshotPath(declared);
  if (!existsSync(path)) {
    throw new Error(`[absorbed-sources] ${path} stands nowhere, and it is the snapshot of ${declared.id} the take writes`);
  }
  const read = snapshotLayout(snapshotLines(normalized(readFileSync(path, 'utf8'))), path);
  const sections = withoutStrippedSections(read, declared);
  const problem = snapshotReadingProblem(declared, path, sections);
  if (problem !== null) throw new Error(`[absorbed-sources] ${problem}`);
  return new Map(heldSections(sections));
}

function strippedSection(project, where) {
  const bare = where.startsWith(`${project.root}/`) ? where.slice(project.root.length + 1) : where;
  const face = stripRules(project);
  const parts = bare.split('/').slice(0, -1);
  return parts.some((part, at) => face.within(part, at === 0 ? '' : `${parts.slice(0, at).join('/')}/`, REPO_ROOT));
}

function withoutStrippedSections(sections, project) {
  const kept = [sections[0]];
  const dropped = [];
  for (const section of sections.slice(1)) {
    if (strippedSection(project, section.where)) dropped.push(section.where);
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
  return crateCardOf(declared);
}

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

function deshellWithin(project, name, root, where) {
  if (!deshellFace(project).names.includes(name)) return stripRules(project).within(name, where);
  return carriedNames(project, root).includes(name);
}

export function carriedNames(project, root) {
  return deshellFace(project).names.filter((name) => existsSync(join(root, ...name.split('/'))));
}

function windowCardAt(project) {
  const absence = snapshotStrippedAbsence(project);
  return absence === null
    ? shellFrame(project)
    : [...absence.directories[0].split('/').filter((part) => part !== ''), TREE_MANIFEST].join('/');
}

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

const SETTLE_CARD_NAMES = [TREE_MANIFEST, TREE_PACKAGE_MANIFEST, 'pnpm-workspace.yaml'];

function statedInTree(project) {
  return [
    windowCardAt(project),
    snapshotMemberOf(project),
    TREE_PACKAGE_MANIFEST,
    ...buildConfigFiles(project),
    ...deshellFace(project).inputs,
  ];
}

export function settleKeys(project) {
  const keys = [...statedInTree(project)];
  for (const [where, section] of snapshotSections(project)) {
    if (!SETTLE_CARD_NAMES.includes(where.split('/').pop())) continue;
    if (strippedSection(project, where)) continue;
    keys.push(where);
  }
  return [...new Set(keys.map((key) => key.split('/').filter((part) => part !== '' && part !== '.').join('/')))];
}

export function settleCargoCards(project) {
  const cards = [];
  for (const [where, section] of snapshotSections(project)) {
    if (where.split('/').pop() !== TREE_MANIFEST) continue;
    if (strippedSection(project, where)) continue;
    cards.push(where);
  }
  return cards;
}

export function settleEntries(project, root) {
  const cards = new Set(settleKeys(project));
  const found = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const kept = where === "" ? entry.name : `${where}/${entry.name}`;
      if (cards.has(kept) || CARRIED_DIRECTORIES.includes(entry.name)) {
        found.push(kept);
        continue;
      }
      if (entry.isDirectory()) walk(join(dir, entry.name), kept);
    }
  };
  walk(root, "");
  for (const card of cards) {
    if (!existsSync(join(root, ...card.split('/')))) continue;
    if (!found.includes(card)) found.push(card);
  }
  return found;
}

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
  const past = snapshotSections(project);
  const absent = settleKeys(project).filter((key) => !existsSync(join(to, ...key.split('/'))));
  for (const key of absent) {
    const section = past.get(key);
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
];

const SPARED_PATH_NAMES = 'sparedPathNames';

const EXCLUDED_UNDER = 'excludedUnder';

const EXCLUDED_SOURCES = 'excludedSources';

const EXCLUDED_CARDS = 'excludedCards';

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
    within: (entry, where = '', root = '') => !sparedPathNames(face, `${where}${nameOf(entry)}`)
      && (withinFace(face, dirs, files, entry, where, root)
        || (isDirectoryEntry(entry) && underTests(`${where}${nameOf(entry)}`, root))),
    locks: lockNamesOn(face),
  };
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

/// The crate a single-crate tree hands to the extension mechanism stands in one directory that tree states: the member
/// the mirror carries, the card that member is read against and the crate that card names all stand on it, while what the
/// deshell step takes off stays the shell's.
export function backendDirectory(project) {
  const declared = project?.sync?.backendDirectory;
  if (declared === undefined) return '';
  if (typeof declared !== 'string' || declared === '' || declared.startsWith('/') || declared.includes('..')) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.backendDirectory\` as ${JSON.stringify(declared)}, ` +
        'which is not a directory inside its declared root',
    );
  }
  if (typeof project?.sync?.crateCard !== 'string' || project.sync.crateCard === '') {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.backendDirectory\` and no \`sync.crateCard\`: the card the ` +
        'member stands on is named there, and a member read against no card stands at no layer',
    );
  }
  return declared.replace(/\/+$/, '');
}

/// The card of a single-crate tree, stated as the place it stands below the tree root. A tree whose crate stands at its
/// root, which is a workspace of its own crates, states it once there and names no directory beside it.
export function crateCardOf(project) {
  if (project?.sync?.backendDirectory === undefined) return TREE_MANIFEST;
  const card = project?.sync?.crateCard;
  if (typeof card !== 'string' || card === '' || card.startsWith('/') || card.includes('\\')) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.crateCard\` as ${JSON.stringify(card)}, which is no path ` +
        'below its declared root',
    );
  }
  const parts = card.replace(/\/+$/, '').split('/').filter((part) => part !== '');
  if (parts.length === 0 || parts.includes('..') || parts[parts.length - 1] !== TREE_MANIFEST) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.crateCard\` as ${JSON.stringify(card)}, and the card the ` +
        `mirror reads a crate on is a ${TREE_MANIFEST} below that tree's root`,
    );
  }
  return parts.join('/');
}

/// The directory the crate the extension mechanism hands in stands at: the one the tree states in `sync.backendDirectory`,
/// and the card that reaches that crate stands in it. A tree that names no such directory keeps its crate at its root, and
/// the card there states no second place for it.
export function crateDirectoryPath(project) {
  const where = backendDirectory(project);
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

export function memberEntry(project) {
  return [project?.root, crateDirectoryPath(project)].filter((segment) => segment !== undefined && segment !== '').join('/');
}

export function memberCard(project) {
  return [project?.root, crateCardOf(project)].filter((segment) => segment !== undefined && segment !== '').join('/');
}

export function strippedDirectoryPath(project, root = projectRoot(project)) {
  const declared = project?.sync?.strippedPackageDirectory;
  if (productFace(project).kind === 'none') {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` carries no shell face of its own, and the directory a tree gives ` +
        'up is read off the shell face it states',
    );
  }
  if (typeof declared !== 'string' || declared === '' || declared.startsWith('/') || declared.includes('..')) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.strippedPackageDirectory\` as ${JSON.stringify(declared)}, ` +
        'which is not a directory inside its declared root',
    );
  }
  return join(root, ...declared.replace(/\/+$/, '').split('/').filter(Boolean));
}

/// The card of the shell a single-crate tree gives up. The deshell step reads it off the mirror and the take keeps it
/// whole, so a copy of the tree keeps the card the deshell face is written against; what the deshell step takes off a
/// tree is the block face, and the names that face states, and never the card it is read from.
export function shellFrameCard(project) {
  return productFace(project).kind === 'none' ? null : shellFrame(project);
}

export function strippedAbsence(project) {
  if (productFace(project).kind === 'none') return null;
  const root = projectRoot(project);
  const within = strippedDirectoryPath(project, root);
  const segment = (name) => relative(root, join(within, name)).split('\\').join('/');
  return { segment, directories: [segment('')] };
}

export const snapshotStrippedAbsence = strippedAbsence;

/// The directory a tree's shell was built in, read off the two names that tree states for one directory: the shelf the
/// shell stands in and the shell it gives up. A workspace tree states no window and so no directory of its own. A
/// single-crate tree names the shell and never the crate alone, since the crate the extension mechanism hands in reads
/// the frontend at the tree root and stands below the shell.
export function productFace(project) {
  const declared = project?.sync?.packageDirectory;
  const absent = project?.sync?.strippedPackageDirectory;
  const stated = typeof declared === 'string' && declared !== '';
  const gave = typeof absent === 'string' && absent !== '';
  if (mechanism(project) === 'cargo-workspace') {
    if (gave) {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` states members of its own card and names ` +
          `\`sync.strippedPackageDirectory\` as ${JSON.stringify(absent)}: a tree that gives no window up gives up no directory`,
      );
    }
    return { kind: 'none', directory: null };
  }
  if (!stated || !gave) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` is a single crate and names ` +
        `${stated ? '' : 'no `sync.packageDirectory`'}${!stated && !gave ? ' and ' : ''}${gave ? '' : 'no `sync.strippedPackageDirectory`'}: ` +
        'the shelf its shell stands in and the shell it gives up are two names this step reads',
    );
  }
  const directory = declared.replace(/\/+$/, '');
  if (absent.replace(/\/+$/, '') !== directory) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.packageDirectory\` as ${JSON.stringify(declared)} and ` +
        `\`sync.strippedPackageDirectory\` as ${JSON.stringify(absent)}: one tree gives up one shell, and that is the ` +
        'shelf its shell stands in',
    );
  }
  const crate = crateDirectoryPath(project);
  if (crate !== directory && !crate.startsWith(`${directory}/`)) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names \`sync.packageDirectory\` as ${JSON.stringify(declared)} and ` +
        `the crate the extension mechanism hands in as ${JSON.stringify(crate)}: the crate stands inside the shelf its ` +
        'shell stands in, and a member the mirror carries outside it is the shell as readily as it is the crate',
    );
  }
  for (const name of deshellFace(project).names) {
    if (!name.startsWith(`${directory}/`)) {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` states ${JSON.stringify(name)} on its shell face, and that name ` +
          'stands outside the directory the shell was built in',
      );
    }
  }
  return { kind: 'the-directory', directory };
}

export const productShell = productFace;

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

export function hostDerivedPath(project) {
  const root = join(REPO_ROOT, ...String(project?.root ?? '').split('/').filter(Boolean));
  return join(root, ...packageManifestPath(project).split('/'));
}

export function buildConfigFiles(project) {
  return declaredFiles(project, 'buildConfigFiles');
}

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
  return project?.sync?.backendPackage === undefined ? 'none' : 'required';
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
