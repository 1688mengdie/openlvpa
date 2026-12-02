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
  return /^[A-Za-z0-9_][\w.\-]*$/u.test(path) && !/\d/u.test(path) ? path : JSON.stringify(path);
}

const DECLARED_LINE = /^ {6}([^:]+):(\s*\{\})?\s*$/u;

function quote(name) {
  return /^[A-Za-z0-9_][\w.\-]*$/u.test(name) ? name : `'${name}'`;
}

const WORKSPACE_SPEC = /^workspace:(\^|~|\*|)(.*)$/u;

/// The relative link a member's node_modules entry carries to another member: counted from the directory of the member the
/// link stands in, which is where the link is read, down to the directory that member's card stands at, not to the places
/// this pass happens to write them from.
function memberLink(from, to) {
  return relative(join(REPO_ROOT, ...from.split('/')), join(REPO_ROOT, ...to.split('/'))).split(sep).join('/');
}

function workspaceSpec(specifier) {
  if (typeof specifier !== 'string') return null;
  const found = WORKSPACE_SPEC.exec(specifier);
  return found === null ? null : { range: found[1], rest: found[2] };
}

/// The version the lock states for one name, read over the whole lock rather than off the importer entries: an importer
/// states a version only under the name itself, and a package that reaches a dependency at any other name states it off a
/// table of its own. Under the `packages` table a version stands in the key that names the package rather than in a line of
/// its own, so the name this pass asks about is the one the key carries before the `@` that opens its version or its peer
/// set, and after the `>` a resolution states where a package stands twice.
function resolvedVersions(lines) {
  const resolved = new Map();
  const hold = (name, version) => {
    const held = resolved.get(quote(name)) ?? [];
    if (!held.includes(version)) held.push(version);
    resolved.set(quote(name), held);
  };
  lines.forEach((line, at) => {
    const stated = line.match(DECLARED_LINE);
    if (stated === null) return;
    const version = lines.slice(at + 1, at + 3)
      .map((held) => held.replace(/^ {8}/u, ''))
      .find((held) => held.startsWith('version: '));
    if (version !== undefined) hold(stated[1], version.slice('version: '.length));
  });
  for (const line of lines) {
    const key = line.match(/^ {2}("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s#:][^:]*?):(?: |$)/u);
    if (key === null) continue;
    const name = key[1].startsWith("'") ? key[1].slice(1, -1) : key[1].startsWith('"') ? JSON.parse(key[1]) : key[1];
    const opens = name.lastIndexOf('@');
    if (opens <= 0) continue;
    const version = name.slice(opens + 1).split('>')[0];
    if (version === '' || version === name) continue;
    hold(name.slice(0, opens), version);
  }
  return resolved;
}

/// The rows of one importer, written against the card that importer stands on and against the versions the lock resolves:
/// which member a `workspace:` specifier links to, and what a specifier the lock holds no version for stops the run. A
/// specifier the lock resolves is written the version it resolves to, wherever that version stands. The repository root is
/// an importer like any other, and its card is the one at the root of this repository.
function importerRows(where, nameOfWhere, resolved) {
  const at = where === '.'
    ? join(REPO_ROOT, TREE_PACKAGE_MANIFEST)
    : join(REPO_ROOT, ...where.split('/'), TREE_PACKAGE_MANIFEST);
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
    const states = entriesOfField.map(([name]) => quote(name));
    const kept = new Map();
    for (const [index, [name, specifier]] of entriesOfField.entries()) {
      const target = workspaceSpec(specifier) === null ? undefined : nameOfWhere.get(name);
      if (target !== undefined) {
        kept.set(states[index], [specifier, `link:${memberLink(where, target)}`]);
        continue;
      }
      const version = resolved.get(states[index])?.[0];
      if (version === undefined) {
        throw new Error(
          `[sync-absorbed-frontend] ${where} declares ${name} under \`${dependency}\`, and neither a card under ` +
            `${HOST_WORKSPACE}'s members declares that name nor ${HOST_LOCK} states a version for it at any key: a version this ` +
            'pass wrote itself would be its own word rather than the trees\'',
        );
      }
      kept.set(states[index], [specifier, version]);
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

/// The name each member of the workspace card is read by, taken off the card the member stands on.
function memberNames(keys) {
  const names = new Map();
  for (const where of keys) {
    const at = join(REPO_ROOT, ...where.split('/'), TREE_PACKAGE_MANIFEST);
    if (!existsSync(at)) continue;
    const name = JSON.parse(readFileSync(at, 'utf8')).name;
    if (typeof name === 'string' && name !== '' && !names.has(name)) names.set(name, where);
  }
  return names;
}

/// The importer tree the lock carries is the entry each member of this workspace is read at, and the members are the ones the
/// workspace card lists beside the root of this repository: a key standing at a place no member is laid at is that same
/// member read at two places. Every importer is written out of the card it stands on, the repository root's included, because
/// the root is where the tauri that starts this chain resolves and a lock that leaves it out carries no frontend closure of
/// the root at all. A field the card does not declare is left out, because a key that states a field its card does not carry
/// is that same tree written twice.
function renderLock(lockText, keys) {
  const lines = lockText.split(/\r?\n/);
  const { start, stop } = importerSpan(lines);
  const resolved = resolvedVersions([...lines.slice(0, start), ...lines.slice(stop)]);
  const names = memberNames(keys);
  const rows = [...importerRows('.', names, resolved)];
  for (const where of keys) rows.push('', ...importerRows(where, names, resolved));
  const held = [...lines.slice(0, start + 1), ...rows];
  if (held[held.length - 1] !== '' || lines[stop] === '') held.push('');
  const settled = resetMemberLinks([...held, ...lines.slice(stop)], names);
  return settled.join('\n');
}

const DEPENDENCY_SPECIFIER = /^ {6}([^:]+):(\s*\{\})?\s*$/u;

const LINKED_VERSION = /^( {8}version: )link:/u;

/// The rows of the one lock this repository holds, with every `workspace:` link in it counted from the member it stands in to
/// the member it links: a link counts the places the two cards stand at, read off the one workspace card that names them.
/// `members` is that card's answer, and a link whose member the card names nowhere stops the run rather than standing counted
/// from a depth this pass made up.
function resetMemberLinks(lines, members) {
  const names = new Map(members);
  const held = [];
  const at = new Map();
  let importer = null;
  let name = null;
  for (const line of lines) {
    const specifier = line.match(DEPENDENCY_SPECIFIER);
    if (importer !== null && specifier !== null) {
      name = specifier[1].startsWith("'") ? specifier[1].slice(1, -1) : specifier[1];
      at.set([importer, name].join('\u0000'), held.length);
      held.push(line);
      continue;
    }
    const linked = line.match(LINKED_VERSION);
    if (linked !== null && importer !== null && name !== null) {
      const stated = at.get([importer, name].join('\u0000'));
      const declared = stated === undefined ? undefined : held[stated + 1]?.trim();
      if (declared !== undefined && workspaceSpec(declared.slice('specifier: '.length)) !== null) {
        if (!names.has(name)) {
          throw new Error(
            `[sync-absorbed-frontend] ${HOST_LOCK} links \`${name}\` from ${importer} through a \`workspace:\` specifier, and ` +
              `${HOST_WORKSPACE} names no member that card declares that name at: the link stands counted from a depth nothing states`,
          );
        }
        held.push(`${linked[1]}link:${memberLink(importer, names.get(name))}`);
        continue;
      }
    }
    const key = keyOf(line);
    if (key !== null && !line.startsWith('    ')) {
      importer = key;
      name = null;
    }
    held.push(line);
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
