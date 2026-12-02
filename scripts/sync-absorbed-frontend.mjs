#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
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
  frontendDestinations,
  frontendMember,
  frontendMembership,
  frontendRoots,
  mirrorMember,
  mirrorRoot,
  snapshotSections,
  stripRules,
  strippedAbsence,
} from './absorbed-sources.mjs';
import { payloadDeclaration, payloadProject, resolveLanding } from './miniapp-entry.mjs';

const HOST_WORKSPACE = join(REPO_ROOT, 'pnpm-workspace.yaml');
const HOST_LOCK = join(REPO_ROOT, 'pnpm-lock.yaml');
const HOST_MANIFEST = join(REPO_ROOT, 'Cargo.toml');
const DECLARATION = join(REPO_ROOT, 'scripts', 'miniapp-payload.json');
const SENTINEL = '# [upstream-sync]';
const REGION_KEY = 'absorbed frontend packages';
const WORKSPACE_CARD = 'pnpm-workspace.yaml';
const WORKSPACE_CARD_BODY = 'packages:\n';
const IMPORTERS_TABLE = 'importers:';
const PACKAGES_TABLE = 'packages:';
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies'];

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
  for (const [where, section] of snapshotSections(project)) {
    if (where.split('/').pop() !== TREE_PACKAGE_MANIFEST) continue;
    const directory = where.includes('/') ? where.slice(0, where.lastIndexOf('/')) : '.';
    const manifest = readManifest(section.text, `${project.id}/${where}`);
    const name = manifest?.name;
    if (typeof name === 'string' && name !== '' && !byName.has(name)) {
      byName.set(name, { directory, manifest, where, text: section.text });
    }
  }
  return byName;
}

/// The root a MiniApp payload is landed from: the tree's own root, which is where the card, the sources and the page of
/// that frontend stand. The absorbed-tree declaration names the frontend root as the tree root in the same reading, so
/// that reading answers here rather than a second copy of it.
function miniappRoot() {
  const payload = payloadDeclaration();
  const landing = resolveLanding(payload);
  if (!landing.endsWith(`${payload.appId}`)) {
    throw new Error(
      `[sync-absorbed-frontend] ${DECLARATION} lands ${payload.appId} at ${landing}, and the landing names a MiniApp other ` +
        'than the one that card names',
    );
  }
  const declared = absorbedProjects()
    .flatMap((project) => frontendRoots(project)
      .filter((root) => frontendMembership(project, root) === 'mini-app-payload')
      .map((root) => ({ project, root })));
  if (declared.length !== 1) {
    throw new Error(
      `[sync-absorbed-frontend] the declaration names ${declared.length} frontend root(s) as \`mini-app-payload\` ` +
        `(${declared.map(({ project, root }) => `${project.id}: ${JSON.stringify(root)}`).join(', ') || 'none'}), and a host ` +
        'carries one MiniApp landing',
    );
  }
  const [{ project, root }] = declared;
  if (project.id !== payload.source || root !== payload.root) {
    throw new Error(
      `[sync-absorbed-frontend] ${DECLARATION} lands ${payload.source}'s ${JSON.stringify(payload.root)}, and the declaration ` +
        `names ${project.id}'s ${JSON.stringify(root)} as the \`mini-app-payload\`: one payload is one landing`,
    );
  }
  return mirrorMember(project, root);
}

function relativeToRepo(path) {
  const cut = path.slice(REPO_ROOT.length + 1).split('\\').join('/');
  return cut === '' ? '.' : cut;
}

export function treeCards(projects) {
  const cards = new Map();
  for (const project of projects) {
    for (const [where, section] of snapshotSections(project)) {
      const at = join(mirrorRoot(project), ...where.split('/'));
      if (where.split('/').pop() === TREE_PACKAGE_MANIFEST) cards.set(at, section.text);
      if (where.split('/').pop() === TREE_MANIFEST && facesFrontend(project, where) && existsSync(dirname(at))) {
        cards.set(at, section.text);
      }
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

export function restoreTreeCards(projects, laid = new Map()) {
  let written = 0;
  for (const [at, text] of treeCards(projects)) {
    const project = projects.find((entry) => at.startsWith(mirrorRoot(entry)));
    const copies = [at];
    const copy = project === undefined ? undefined : laid.get(project.id);
    if (copy !== undefined && copy !== null) copies.push(join(copy, at.slice(mirrorRoot(project).length)));
    for (const place of copies) {
      if (existsSync(place)) continue;
      mkdirSync(dirname(place), { recursive: true });
      writeFileSync(place, cutCard(place, cardWithoutTestTables(text, excludedCard(project, place))), 'utf8');
      written += 1;
    }
  }
  return written;
}

export function excludedCard(project, place) {
  if (project === undefined) return MEMBER;
  const sections = snapshotSections(project);
  const root = sections.get(TREE_MANIFEST);
  if (root === undefined) return MEMBER;
  const directory = relative(mirrorRoot(project), place).split(sep).slice(0, -1).join('/');
  const text = root.text;
  const listed = (name) => (text.match(new RegExp(`^${name}\\s*=\\s*\\[([\\s\\S]*?)\\]`, 'm'))?.[1] ?? '')
    .split(/\r?\n/)
    .map((line) => /"([^"]+)"/.exec(line)?.[1])
    .filter((entry) => entry !== undefined)
    .map((entry) => entry.split('\\').join('/'));
  const holds = (entry) => directory === entry || directory.startsWith(`${entry}/`);
  if (listed('exclude').some(holds)) return EXCLUDED;
  return listed('members').some(holds) ? MEMBER : UNLISTED;
}

const TEST_TARGET_TABLES = ['test', 'bench'];

export function cardWithoutTestTables(text, standing) {
  if (standing === UNLISTED) return text;
  const raw = text.split(/(?<=\n)/);
  const out = [];
  let leaving = false;
  for (const line of raw) {
    const header = line.trim().match(/^\[\[?([^\]]+)\]\]?$/);
    if (header !== null) {
      const named = header[1].trim();
      leaving = TEST_TARGET_TABLES.includes(named) || named === 'dev-dependencies';
    }
    if (!leaving) out.push(line);
  }
  return out.join('');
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

function closureForProject(project, landing) {
  const roots = frontendRoots(project);
  if (roots.length === 0) return [];
  const byName = snapshotManifests(project);
  const byDirectory = new Map([...byName.values()].map((entry) => [entry.directory, entry]));
  const absence = strippedAbsence(project);
  const below = absence === null ? [] : absence.directories[0].split('/').filter((part) => part !== '');
  const wanted = new Set();
  const visited = new Set();
  const queue = [];
  for (const root of roots) {
    if (project.id === landing.id && mirrorMember(project, root) === landing.root) continue;
    if (frontendMembership(project, root) !== 'pnpm-closure') continue;
    const parts = root.split('/').filter((part) => part !== '' && part !== '.');
    const same = below.length === 0 || parts.slice(0, below.length).join('/') === below.join('/');
    const directory = below.length > 0 && same
      ? parts.slice(below.length).join('/') || '.'
      : root;
    if (!byDirectory.has(directory)) {
      throw new Error(
        `[sync-absorbed-frontend] ${project.id}: declared frontend root ${JSON.stringify(root)} carries no package.json in ` +
          'the snapshot the take wrote, so the closure has nothing to start from there',
      );
    }
    queue.push(directory);
  }
  while (queue.length > 0) {
    const asked = queue.shift();
    const entry = byByNameOrDirectory(byName, byDirectory, asked);
    if (entry === undefined) {
      throw new Error(
        `[sync-absorbed-frontend] ${project.id}: the snapshot carries no package.json for ${JSON.stringify(asked)}, and the ` +
          'closure reads every package it carries out of the snapshot',
      );
    }
    if (visited.has(entry.directory)) continue;
    visited.add(entry.directory);
    wanted.add(entry.directory);
    for (const name of workspaceDeps(entry.manifest, `${project.id}/${entry.where}`)) {
      if (!byName.has(name)) {
        throw new Error(
          `[sync-absorbed-frontend] ${project.id}: ${entry.where} resolves \`${name}\` through a \`workspace:\` spec, and no ` +
            'package.json in that tree declares that name',
        );
      }
      queue.push(name);
    }
  }
  const under = (directory) => (below.length === 0
    ? directory
    : [...below, ...(directory === '.' ? [] : directory.split('/'))].join('/'));
  return [...wanted]
    .map(under)
    .sort();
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

function renderRegion(lines, key, rows) {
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
  const anchor = kept.findIndex((line) => /^packages:/.test(line));
  if (anchor === -1) return kept.concat(['packages:'], body);
  const head = kept.slice(0, anchor + 1);
  if (/^packages:\s*\[\s*\]\s*$/.test(head[anchor])) head[anchor] = 'packages:';
  return head.concat(body, kept.slice(anchor + 1));
}

function render(hostText, paths) {
  const lines = renderRegion(hostText.split('\n'), REGION_KEY, paths.map((path) => `  - ${JSON.stringify(path)}`));
  return lines.join('\n');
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

function lockKey(path) {
  const keys = path.split('/').filter((part) => part !== '' && part !== '.');
  return keys.length === 0 ? '.' : keys.join('/');
}

function keyOf(line) {
  const stated = line.match(/^ {2}("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s#:][^:]*?)'?:(\s*\{\})?\s*$/u);
  if (stated === null) return null;
  if (stated[1].startsWith('"')) return JSON.parse(stated[1]);
  if (stated[1].startsWith("'")) return stated[1].slice(1, -1);
  return stated[1];
}

function lockName(path) {
  return /^[A-Za-z0-9_][\w.\-]*$/u.test(path) ? path : JSON.stringify(path);
}

const FIELD_LINE = /^ {4}([A-Za-z]+):$/u;

const DECLARED_LINE = /^ {6}([^:]+):(\s*\{\})?\s*$/u;

function quote(name) {
  return /^[A-Za-z0-9_][\w.\-]*$/u.test(name) ? name : `'${name}'`;
}

/// The rows a frontend member's importer is written from: the card of that member at the key it is laid at, and the lock. Each
/// field the card states is written at the key beside the version the lock resolved each specifier to, at whichever key the
/// lock resolves it: the member reads the same tree wherever that tree is laid, so a key that stands for it already is where
/// its specifiers stand. A field the card does not state is left out, so the key states what this tree declares and nothing
/// the lock happens to hold elsewhere. A specifier the tree states and no key resolves keeps the version its own importer
/// states, and a specifier no key states at all stops the run: a version this pass makes up is its own word.
function memberRows(where, entries) {
  const at = join(REPO_ROOT, ...where.split('/'), TREE_PACKAGE_MANIFEST);
  if (!existsSync(at)) {
    throw new Error(
      `[sync-absorbed-frontend] ${where} stands in ${HOST_WORKSPACE} and carries no ${TREE_PACKAGE_MANIFEST} in the mirror, so no ` +
        'entry stands where that member is read',
    );
  }
  const declared = JSON.parse(readFileSync(at, 'utf8'));
  const own = new Map();
  const resolved = new Map();
  for (const [key, held] of entries) {
    let field = null;
    for (const [lineAt, line] of held.entries()) {
      const opened = line.match(FIELD_LINE);
      if (opened !== null) {
        field = opened[1];
        continue;
      }
      const stated = line.match(DECLARED_LINE);
      if (field === null || stated === null) continue;
      const lines = held.slice(lineAt + 1, lineAt + 3).map((heldLine) => heldLine.replace(/^ {8}/u, ''));
      if (!resolved.has(stated[1])) resolved.set(stated[1], lines);
      if (key === lockKey(where) && !own.has(stated[1])) own.set(stated[1], lines);
    }
  }
  const rows = [];
  for (const dependency of DEPENDENCY_FIELDS) {
    const entriesOfField = Object.entries(declared[dependency] ?? {});
    if (entriesOfField.length === 0) continue;
    const states = entriesOfField.map(([name]) => quote(name));
    const kept = new Map();
    const missing = [];
    for (const [index, [name, specifier]] of entriesOfField.entries()) {
      const held = resolved.get(states[index]) ?? own.get(states[index]);
      const version = held
        ?.find((line) => line.startsWith('version: '))
        ?.slice('version: '.length);
      if (version === undefined) missing.push(name);
      else kept.set(states[index], [specifier, version]);
    }
    if (missing.length > 0) {
      throw new Error(
        `[sync-absorbed-frontend] ${where} declares ${missing.join(', ')} under \`${dependency}\`, and ${HOST_LOCK} states no ` +
          'version for it at any key: a version this pass wrote itself would be its own word rather than the trees\'',
      );
    }
    rows.push(`    ${dependency}:`);
    for (const [name, [specifier, version]] of kept) {
      rows.push(`      ${name}:`, `        specifier: ${specifier}`, `        version: ${version}`);
    }
  }
  return rows.length === 0
    ? [`  ${lockName(where)}: {}`]
    : [`  ${lockName(where)}:`, ...rows];
}

/// The importer tree the lock carries is the entry each frontend member is read at, and the member is the one the workspace
/// card lists: a key standing at a place no member is laid at is that same member read at two places. The lines of a member's
/// importer are taken from each key of the lock that carries that member's tree, and the field a line stands under decides
/// whether the member's card states it: what the member declares is written at the member's key, and a field it does not
/// declare is left out, because a key that states a field its card does not carry is that same tree written twice.
function renderLock(lockText, keys) {
  const lines = lockText.split(/\r?\n/);
  const { start, stop } = importerSpan(lines);
  const entries = collectEntries(lines, start, stop);
  const root = entries.get('.');
  if (root === undefined) {
    throw new Error(
      `[sync-absorbed-frontend] ${HOST_LOCK} holds no importer for the repository root, and that entry is where the tauri this ` +
        'chain starts is resolved',
    );
  }
  const rows = [...root, ...memberRows(keys[0], entries)];
  for (const where of keys.slice(1)) rows.push('', ...memberRows(where, entries));
  return [...lines.slice(0, start + 1), ...rows, '', ...lines.slice(stop)].join('\n');
}

function collectEntries(lines, start, stop) {
  const held = new Map();
  let at = start + 1;
  while (at < stop) {
    const key = keyOf(lines[at]);
    if (key === null) {
      at += 1;
      continue;
    }
    let end = at + 1;
    while (end < stop && keyOf(lines[end]) === null) end += 1;
    if (!held.has(key)) held.set(key, []);
    held.get(key).push(...lines.slice(at, end));
    at = end;
  }
  return held;
}

/// The places a frontend member is laid at, read off the workspace card this pass writes rather than off the listing it was
/// written from: the card is what the install reads, so it is what the lock is written against.
function laidMembers(hostText) {
  return statedPaths(hostText).map(lockKey);
}

export function syncAbsorbedFrontend({ check = false, quiet = false, directed = null } = {}) {
  if (!existsSync(HOST_WORKSPACE)) {
    throw new Error(`[sync-absorbed-frontend] ${HOST_WORKSPACE} stands nowhere, so no closure is in place to compare against`);
  }
  const read = readFileSync(HOST_WORKSPACE, 'utf8');
  const projects = absorbedProjects();
  const carrier = payloadProject(payloadDeclaration());
  const landing = { id: carrier.id, root: miniappRoot() };
  const collected = [];
  const elsewhere = [];
  let carried = 0;
  for (const project of projects) {
    for (const destination of frontendDestinations(project)) {
      if (destination.membership !== 'pnpm-closure') elsewhere.push(destination);
    }
    const paths = closureForProject(project, landing);
    if (paths.length === 0) continue;
    carried += 1;
    collected.push(...paths.map((path) => frontendMember(project, path)));
  }
  const unique = [...new Set(collected)].sort();
  const adopted = [...new Set([landing.root, ...frontendRoots(carrier).map((root) => mirrorMember(carrier, root))])];
  const written = statedPaths(read);
  const outside = adopted.filter((path) => unique.includes(path));
  if (outside.length > 0) {
    throw new Error(
      `[sync-absorbed-frontend] ${outside.join(', ')} is reached from a frontend root of ${landing.id} and is also a root the ` +
        'one frontend closure carries, and one root is resolved by one set of packages',
    );
  }
  const misplaced = elsewhere.filter((entry) => written.includes(frontendMember(carrier, entry.path)));
  if (misplaced.length > 0) {
    throw new Error(
      `[sync-absorbed-frontend] ${misplaced
        .map((entry) => `FRONTEND: ${entry.path} is ${entry.membership} and stands under ${segment().begin} of pnpm-workspace.yaml`)
        .join('; ')}`,
    );
  }
  for (const [at, text] of treeCards(projects)) {
    if (!existsSync(dirname(at))) continue;
    const project = projects.find((entry) => at.startsWith(mirrorRoot(entry)));
    writeFileSync(at, cardWithoutTestTables(text, excludedCard(project, at)), 'utf8');
  }
  const nextText = render(read, unique);
  const summary = `${unique.length} package(s) from ${carried} absorbed tree(s)`;
  const cards = projects.map((project) => {
    const at = join(mirrorRoot(project), WORKSPACE_CARD);
    const below = unique.map((path) => belowRoot(path, project)).filter((path) => path !== null);
    const rows = below.map((path) => `  - ${JSON.stringify(path)}`);
    return { at, text: `packages:\n${below.length === 0 ? '' : `${rows.join('\n')}\n`}` };
  });
  const lock = readFileSync(HOST_LOCK, 'utf8');
  const nextLock = renderLock(lock, laidMembers(nextText));
  const settled = cards.filter((card) => existsSync(card.at));
  const stale = nextText !== read
    || nextLock !== lock
    || settled.some(({ at, text }) => readFileSync(at, 'utf8') !== text);
  if (!stale) {
    if (!quiet) console.log(`[sync-absorbed-frontend] up to date: ${summary}`);
    return { packages: unique.length, projects: carried, changed: false };
  }
  if (check) {
    throw new Error(
      `[sync-absorbed-frontend] OUT OF DATE: host pnpm workspace and lock do not match the absorbed manifests (${summary}). ` +
        'Run `node scripts/sync-absorbed-frontend.mjs` to rewrite them.',
    );
  }
/// A card that stands nowhere stands outside this pass's face: the merge writes the card of the host it lands, and this
/// pass writes the cards of the trees it reads its members from. Writing one here would state the host as a second tree.
  for (const { at, text } of settled) writeFileSync(at, text, 'utf8');
  writeFileSync(HOST_WORKSPACE, nextText, 'utf8');
  if (nextLock !== lock) writeFileSync(HOST_LOCK, nextLock, 'utf8');
  if (!quiet) console.log(`[sync-absorbed-frontend] rewrote host pnpm workspace and lock: ${summary}`);
  return { packages: unique.length, projects: carried, changed: true };
}

export function refusedProjectArtifacts(project) {
  const face = stripRules(project);
  const root = mirrorRoot(project);
  const standing = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const nested = `${where}${entry.name}`;
      if (face.within(entry, where, root)) {
        standing.push(relativeToRepo(full));
        continue;
      }
      if (entry.isDirectory()) walk(full, `${nested}/`);
    }
  };
  if (existsSync(root)) walk(root, '');
  return standing;
}

export function refuseProjectArtifacts(projects) {
  const left = projects.flatMap((project) => refusedProjectArtifacts(project));
  if (left.length === 0) return;
  throw new Error(
    `[sync-absorbed-frontend] ${left.join(', ')} stands in an absorbed tree, and no run removes an artifact from a tree: a ` +
      'tree is taken whole and never written into, so a copy that stands is the copy, and a strip rule face removes only what ' +
      'the take wrote on its way in',
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    syncAbsorbedFrontend({ check: process.argv.includes('--check') });
    process.exit(0);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
