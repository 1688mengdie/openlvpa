#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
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

const DECLARED_LINE = /^ {6}([^:]+):(\s*\{\})?\s*$/u;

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

/// The version the lock states for one name, read over the whole lock rather than off the importer entries: an importer
/// states a version only under the name itself, and a package that reaches a dependency at any other name states it off a
/// table of its own. Under the `packages` table a version stands in the key that names the package rather than in a line of
/// its own, so the name this pass asks about is the one the key carries before the `@` that opens its version or its peer
/// set, and after the `>` a resolution states where a package stands twice. Only a released version is a version a card's
/// range can be read against, and the released ones stand first: a range states which release it takes, and a peer set
/// says nothing about that.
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
  for (const [name, held] of resolved) {
    const releases = held.filter((version) => RELEASE.test(version.split('(')[0]));
    resolved.set(name, [...releases, ...held.filter((version) => !releases.includes(version))]);
  }
  return resolved;
}

const RELEASE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

/// The version a reading of the lock states, read down to the release it names: a reading closes over its peers after the
/// `(` that follows the release, and the release it names is the bare version.
function bareVersion(one) {
  const opens = one.lastIndexOf('(');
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

/// The resolutions the lock states at one version of one name, each read off the key that states it: a key names the
/// package before the `@` that opens its version and carries its peer set after it, and that whole version — the release and
/// the peers it stands with — is how the lock says which reading of a dependency is in reach. The versions the lock states on
/// their own are the ones no key carries a peer set for, and a reading that closes over peers is not one of them.
function resolutionsAt(lines) {
  const stated = new Map();
  const alone = new Map();
  for (const line of lines) {
    const named = namedBy(line);
    if (named === null) continue;
    if (!RELEASE.test(named.version)) continue;
    const held = stated.get(quote(named.name)) ?? [];
    if (!held.includes(named.reading)) held.push(named.reading);
    stated.set(quote(named.name), held);
    if (bareVersion(named.reading) === named.reading) alone.set(quote(named.name), held);
  }
  return {
    at: (name, version) => (stated.get(name) ?? []).filter((held) => bareVersion(held) === version),
    aloneAt: (name) => alone.get(name) ?? [],
  };
}

/// The reading of one version of one name the lock holds: each key of the `packages` or `snapshots` table states the name
/// before the `@` that opens the version and the peer set the reading stands with after it. A range names the version and not
/// the peers, so the row is written at the reading the version is laid at: where the lock states the version on its own that
/// reading stands first, because a dependency whose peers the card does not declare is laid from the version stated alone, and
/// where it reaches only readings that close over peers the one closing over the fewest is taken.
function shareOf(held, alone) {
  const peers = (one) => (one.includes('(') ? one.length - one.indexOf('(') : Infinity);
  const stated = [...alone.filter((one) => held.includes(one)), ...held.filter((one) => !one.includes('(') && !alone.includes(one))];
  const bare = [...new Set(stated)];
  if (bare.length > 0) return bare[0];
  return held.reduce((best, one) => (peers(one) < peers(best) ? one : best), held[0]);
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

/// The releases of one name a card's range takes, in the order a range names them: the release the range opens at stands
/// first, and every release the same range reaches after it follows — a caret on a zero major reaches only below the next of
/// the two numbers the range states, the way npm reads one.
function takenVersions(op, version, releases) {
  const named = releases.filter((held) => held.split('(')[0] === version);
  const bound = upper(op ?? '^', version);
  const later = releases
    .filter((held) => compare(held.split('(')[0], version) > 0 && compare(held.split('(')[0], bound) < 0);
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
/// waited at, and where the lock carries a resolution of it the row is written at that resolution, peers and all, because a
/// resolution says which reading of the dependency is in reach. Where the lock carries no resolution of the version the range
/// names but carries one of a later version the very range takes, that later resolution is the reading of the same range and
/// the row is written at it: npm reads `^18.3.1` as `18.3.1` up to the version below the next of the two numbers the range
/// states, and the row states the resolution the lock reaches rather than the number the range opens at. A range the lock
/// carries no resolution the range takes is written as the range itself, and reported, because no reading the lock holds is
/// one this range asks for. A specifier that is a version without a caret, a tilde or a comparison is read the same way: the
/// version is the row where the lock carries it, and its resolution where the lock carries one, because a card naming a
/// release names exactly that reading. The importer stands at the place the card stands at, which is the entry the workspace
/// card lists for it: the lock states no place of its own, because the install reads the card and finds the importer the card's
/// entry names.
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
      if (range === null) {
        kept.set(quote(name), [specifier, stated.find((held) => held.startsWith(specifier.trim())) ?? specifier]);
        continue;
      }
      const taken = takenVersions(range.groups.op, range.groups.version, stated)[0];
      if (taken === undefined) {
        kept.set(quote(name), [specifier, specifier]);
        dropped.push(
          `${where}: ${name} ${specifier} is stated at ${name}@${range.groups.version}, and the lock this pass reads states no ` +
            'version the range takes',
        );
        continue;
      }
      const held = keysOf.at(quote(name), taken);
      kept.set(quote(name), [specifier, shareOf(held, keysOf.aloneAt(quote(name))) ?? taken]);
    }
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

/// Each importer the lock carries is the entry one member of this workspace is read at, and a member's key is the place the
/// workspace card lays it at counted from the root the lock stands at, not from the tree it was taken from: a key that names
/// the member at a place the card does not lay it at is the same member read at two places, and the install that reads a card
/// under one key finds the other key stating it instead. The keys the lock already carries are therefore read back at the
/// place their member stands at, and every other key is carried through as it stands. A key is moved only where the card lays
/// that member at one place: a card two members declare a name for names no one place, so the key stands where it is.
function repointKeys(lockText, keys) {
  const lines = lockText.split(/\r?\n/);
  const { start, stop } = importerSpan(lines);
  const placed = new Map();
  for (const where of keys) {
    const at = join(REPO_ROOT, ...where.split('/'), TREE_PACKAGE_MANIFEST);
    if (!existsSync(at)) continue;
    const name = JSON.parse(readFileSync(at, 'utf8')).name;
    if (typeof name !== 'string' || name === '') continue;
    const held = quote(name);
    placed.set(held, placed.has(held) ? null : where);
  }
  const kept = [];
  let cursor = start + 1;
  while (cursor < stop) {
    const key = importerKey(lines[cursor]);
    if (key === null) {
      cursor += 1;
      continue;
    }
    const rows = [];
    let next = cursor + 1;
    while (next < stop && importerKey(lines[next]) === null) {
      rows.push(lines[next]);
      next += 1;
    }
    const target = placed.get(quote(key));
    const written = target === undefined || target === null ? key : target;
    kept.push(`  ${lockName(written)}:`, ...rows);
    cursor = next;
  }
  return [...lines.slice(0, start + 1), ...kept, ...lines.slice(stop)].join('\n');
}

/// The importer tree the lock carries is the entry each member of this workspace is read at, and the members are the ones the
/// workspace card lists beside the root of this repository: a key standing at a place no member is laid at is that same
/// member read at two places. Every importer is written out of the card it stands on, the repository root's included, because
/// the root is where the tauri that starts this chain resolves and a lock that leaves it out carries no frontend closure of
/// the root at all. A field the card does not declare is left out, because a key that states a field its card does not carry
/// is that same tree written twice. The version a dependency is read at is the one the lock states for it outside the importer
/// entries, at the resolution the lock holds for the release the card's range takes: a range states which release it waits at,
/// and the lock's `packages` and `snapshots` keys say which reading of that release is in reach, peers and all. A member the
/// card lists whose importer this pass writes no entry for stops the run: the lock would carry the member at no place the
/// card names, and the install would report the card's entry as a specifier the lock never saw.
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
  const unwritten = missingResolutions(after);
  if (unwritten.length > 0) {
    throw new Error(
      `[sync-absorbed-frontend] ${HOST_LOCK} states ${unwritten.join(', ')} as the reading of a dependency and carries no entry for ` +
        'it below the importers, so the install finds a version the lock never resolved',
    );
  }
  return { text: resetMemberLinks(after, names).join('\n'), dropped };
}

const RESOLVED_ROW = /^ {8}version: (?!link:)(.+)$/u;

/// The readings a row of the importers names that no entry of the lock below the importers states: an importer row states the
/// version a dependency is read at, and the lock resolves that reading in an entry named after it, so a row naming a reading the
/// lock carries no entry for is a dependency no install can lay out, and the install stops rather than falling back to a resolution
/// of its own. A row that states a range or a tag leaves the reading to the resolver and names no entry of its own.
function missingResolutions(lines) {
  const { start } = importerSpan(lines);
  const stated = new Set();
  for (const line of lines.slice(start + 1)) {
    const entry = namedBy(line);
    if (entry === null) continue;
    stated.add(`${entry.name}@${entry.reading}`);
    if (bareVersion(entry.reading) === entry.version) stated.add(`${entry.name}@${entry.version}`);
  }
  const missing = [];
  let dependency = null;
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ')) continue;
    if (/^ {6}/u.test(line)) {
      const declared = DECLARED_LINE.exec(line);
      if (declared !== null) dependency = declared[1];
      continue;
    }
    const version = RESOLVED_ROW.exec(line);
    if (version === null || dependency === null) continue;
    const key = `${dependency}@${version[1]}`;
    if (stated.has(key) || missing.includes(key)) continue;
    missing.push(key);
  }
  return missing;
}

/// The importer a row of the lock opens, read off the key that stands at the importer's own depth: the name is printed as the
/// lock prints it, bare where that is unambiguous and quoted where it is a name the lock quotes.
function importerKey(line) {
  const key = line.match(/^ {2}("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s#:][^:]*?):(?: |$)/u);
  if (key === null) return null;
  return key[1].startsWith('"') ? JSON.parse(key[1]) : key[1].startsWith("'") ? key[1].slice(1, -1) : key[1];
}

const SPECIFIER_ROW = /^ {8}specifier: /u;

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
    const specifier = line.match(DECLARED_LINE);
    if (importer !== null && specifier !== null) {
      name = specifier[1].startsWith('"') ? JSON.parse(specifier[1]) : specifier[1].startsWith("'") ? specifier[1].slice(1, -1) : specifier[1];
      at.set([importer, name].join('\u0000'), held.length);
      held.push(line);
      continue;
    }
    const linked = line.match(LINKED_VERSION);
    if (linked !== null && importer !== null && name !== null) {
      const stated = at.get([importer, name].join('\u0000'));
      const declared = stated === undefined ? undefined : held[stated + 1]?.trim();
      if (declared !== undefined && SPECIFIER_ROW.test(declared) && workspaceSpec(declared.slice('specifier: '.length)) !== null) {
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
  const sources = projects.map((one) => join(mirrorRoot(one), 'pnpm-lock.yaml'));
  const laid = sources.filter((at) => existsSync(at));
  const roots = projects.map((one) => join(mirrorRoot(one), TREE_PACKAGE_MANIFEST)).filter((at) => existsSync(at));
  const lock = readFileSync(HOST_LOCK, 'utf8');
  const members = laidMembers(nextText);
  const repointed = repointKeys(lock, members);
  const rewritten = renderLock(repointed, members);
  const nextLock = rewritten.text;
  const relaid = sources.map((at) => ({ at, text: nextLock }));
  for (const note of rewritten.dropped) console.log(`[sync-absorbed-frontend] ${note}`);
  const settled = relaid;
  const stale = nextText !== read
    || nextLock !== lock
    || settled.some(({ at, text }) => (existsSync(at) ? readFileSync(at, 'utf8') : null) !== text);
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
  for (const at of settled.map((one) => one.at)) writeFileSync(at, nextLock, 'utf8');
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
