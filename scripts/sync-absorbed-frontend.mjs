#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  workspaceMembers,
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
const TREE_WORKSPACE_ONLY = new Set(['shamefullyHoist']);

/// A tree that lists no member of its own stands no package the install resolves through a card of this repository: every card
/// below it is a package the tree carries, and the list its own workspace card states is the one this step carries.
function closureForProject(project) {
  return workspaceMembers(mirrorRoot(project)) ?? [];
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
/// an entry of its own. A spec a card resolves through `workspace:` names a member of the same tree rather than a second one.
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
    const paths = closureForProject(project);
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

/// The importer table of the lock this step resolves is written from the cards the workspace members stand on and from the
/// resolutions the lock states of them: a lock a package manager resolves carries that table already, so this step writes the
/// table of a lock and resolves no version of its own — the versions are the install's, and a second resolution here is a second
/// answer to the one question the install settles.
///
/// The card this step writes states the members and the ranges, and the versions the members read are the releases the install
/// picks for them: a row of an importer states a release the registry answers for, and only an install answers it.
export function syncAbsorbedFrontend({ quiet = false } = {}) {
  const { nextText, unique, carried } = frontendMembers();
  const summary = `${unique.length} package(s) from ${carried} absorbed tree(s)`;
  restoreTreeCards(absorbedProjects());
  for (const [at, { project, where, stated }] of treeCards(absorbedProjects())) {
    if (!existsSync(dirname(at))) continue;
    const target = join(mirrorRoot(project), ...where.split('/'));
    writeFileSync(target, cardWithoutTestTables(stated, excludedCard(project, at) === UNLISTED ? null : dirname(target)), 'utf8');
  }
  writeFileSync(HOST_WORKSPACE, nextText, 'utf8');
  resolveLock();
  if (!quiet) console.log(`[sync-absorbed-frontend] rewrote host pnpm workspace card and resolved its lock: ${summary}`);
  return { packages: unique.length, projects: carried };
}

/// The one resolution of the lock: the install reads the card this step just wrote, so the lock it leaves stands over that card
/// and over no earlier one, and every importer row written afterwards is read off the lock this resolution settled.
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
