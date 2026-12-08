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
    `[absorbed-sources] the project \`${project?.id}\` states \`heldNames\`, and a tree's place is its \`id\` alone: ` +
      'write the id the take addresses the tree by and drop the name list',
  );
}

function rejectLegacyRoot(project) {
  if (project?.root === undefined) return;
  throw new Error(
    `[absorbed-sources] the project \`${project?.id}\` states \`root\` as ${JSON.stringify(project.root)}, and a tree's place is ` +
      'read off `targetDir()` alone: drop the key and let `takeRoot()` and `mirrorRoot()` answer where the tree stands',
  );
}

function registeredProject(project) {
  const projects = readDeclaration();
  if (!Array.isArray(projects)) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} declares no projects, so no entry is there to read`);
  }
  const held = projects.find((entry) => entry?.id === project?.id);
  if (held !== undefined) {
    rejectLegacyHeldNames(held);
    rejectLegacyRoot(held);
  }
  return held;
}

export function absorbedProjects() {
  const projects = readDeclaration();
  if (!Array.isArray(projects) || projects.length === 0) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} declares no projects, so there is no tree to take`);
  }
  const ids = new Set();
  for (const project of projects.filter((entry) => isProject(entry))) {
    rejectLegacyHeldNames(project);
    rejectLegacyRoot(project);
    for (const key of ['id', 'url', 'branch']) {
      if (typeof project?.[key] !== 'string' || project[key].length === 0) {
        throw new Error(`[absorbed-sources] a project entry is missing \`${key}\`: ${JSON.stringify(project)}`);
      }
    }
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

export function compiledProjects() {
  return absorbedProjects().filter((project) => mechanism(project) !== 'python-payload');
}

export const NATIVE_CARD = 'src/apps/desktop-nsh/native/Cargo.toml';

export function treeFile(project, source, relative) {
  const root = sourceTree(source, project.id);
  const at = join(root, ...relative.split('/').filter((part) => part !== '' && part !== '.'));
  if (existsSync(at)) return at;
  const laid = existsSync(root);
  throw new Error(
    laid
      ? `[absorbed-sources] ${root} carries no ${relative}, and the ${source} lands that tree before any step reads it`
      : `[absorbed-sources] ${root} stands nowhere, and no ${source} has landed there yet: run the \`${source === 'take' ? '取料' : '合成'}\` step before a step reads ${relative} of it`,
  );
}

export function treeFileOf(id, source, relative) {
  return treeFile(declaredProject(id, relative), source, relative);
}

export function nativeCard() {
  return treeFileOf(SERIES_HOME, takeRoot, NATIVE_CARD);
}

export function treeMember(entry) {
  return entry.split('/').filter((part) => part !== '' && part !== '.').join('/');
}

export function memberRow(project, entry) {
  const root = cardBase(mirrorRoot(project));
  const inside = treeMember(entry);
  return rootedAt(inside, root) ? inside : cardPath(inside, root);
}

export function memberLanding(project, entry) {
  const inside = treeMember(entry);
  return inside === '' ? mirrorRoot(project) : join(mirrorRoot(project), ...inside.split('/'));
}

export function joinsWorkspace(project) {
  return mechanism(project) !== 'python-payload';
}

export function workspaceRow(project, entry) {
  if (!joinsWorkspace(project)) {
    throw new Error(
      `[absorbed-sources] ${project?.id} reaches no Cargo face, and a row of the root card naming it reads a member no card ` +
        'states and no workspace resolves',
    );
  }
  return memberRow(project, entry);
}

export function workspaceEntry(project, entry) {
  const root = cardBase(mirrorRoot(project));
  const inside = treeMember(entry);
  if (rootedAt(inside, root)) return inside;
  if (inside === '') return root;
  const crate = crateDirectoryPath(project);
  return crate !== '' && inside === crate ? cardPath(crate, root) : `${root}/${inside}`;
}

function rootedAt(entry, base) {
  return base === '' || entry === base || entry.startsWith(`${base}/`);
}

export function frontendMember(project, entry) {
  const inside = treeMember(entry);
  return inside === '' ? '.' : inside;
}

export function cardBase(root) {
  const from = dirname(rootCardPath());
  const under = relative(from, root);
  if (under === '') return '';
  if (under === '..' || under.startsWith(`..${sep}`) || isAbsolute(under)) {
    throw new Error(`[absorbed-sources] ${root} stands outside ${from}, and a row the root card states is read from the directory that card stands in`);
  }
  return under.split(sep).join('/');
}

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

export const TAKE_DIRECTORY = 'take';

export const MIRROR_DIRECTORY = 'mirror';

const ASCII_SEGMENT = /^[A-Za-z0-9._-]*$/u;

export function asciiPath(segments) {
  const stated = segments.map((segment) => segment.trim().replace(/^['"]|['"]$/gu, ''));
  const stray = stated.filter((segment) => !ASCII_SEGMENT.test(segment));
  if (stray.length !== 0) {
    throw new Error(`[absorbed-sources] ${segments.join(', ')} names ${stray.join(', ')} below the working root, and every segment there is ASCII`);
  }
  return targetPath(...stated);
}

export function takeRoot(project) {
  return join(targetDir(), TAKE_DIRECTORY, project.id);
}

export function mirrorRoot(project) {
  return join(targetDir(), MIRROR_DIRECTORY, project.id);
}

const SOURCES = Object.freeze({ take: takeRoot, mirror: mirrorRoot });

export function sourceTree(source, id) {
  const held = SOURCES[source];
  if (held === undefined) {
    throw new Error(`[absorbed-sources] \`${source}\` states no tree a card is read at, and the two this repository lays are ${Object.keys(SOURCES).join(' and ')}`);
  }
  return held(declaredProject(id, source));
}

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

export function walksInto(project, face, entry, where, root) {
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

function cratePlaces(project, key) {
  const places = [];
  const root = mirrorRoot(project);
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

export function cratePlacePath(project, key) {
  const place = cratePlaces(project, key)[0];
  if (place === undefined) {
    throw new Error(
      `[absorbed-sources] patches/ requires \`${key}\` of ${project.id}, and no card of that tree states a place of it: a ` +
        'requirement stands on the row the tree states, and no row of it stands anywhere',
    );
  }
  return rootCardRow(project, key, place.at);
}

export function rootEdgeOf(project, crate) {
  const path = crate.path === null || crate.path === undefined
    ? cratePlacePath(project, crate.key)
    : rootCardRow(project, crate.key, join(mirrorRoot(project), ...crate.path.split('/').filter((part) => part !== '' && part !== '.')));
  return `${crate.key} = { ${[`path = ${JSON.stringify(path)}`, featureRow(crate.features)].join(', ')} }`;
}

export function memberEdgeOf(crate) {
  return `${crate.key} = { ${['workspace = true', featureRow(crate.features)].join(', ')} }`;
}

export function featureNames(stated) {
  return stated.replace(/^\[/, '').replace(/\]$/, '').split(',')
    .map((name) => name.trim().match(/^"(.*)"$/u)?.[1] ?? name.trim().match(/^'(.*)'$/u)?.[1] ?? name.trim())
    .filter((name) => name !== '');
}

export function featureRow(features) {
  return features.length === 0 ? null : `features = [${features.map((name) => JSON.stringify(name)).join(', ')}]`;
}

export function requiredTable(project, crate, text) {
  const declared = cratePlaces(project, crate.key)[0]?.table;
  return declared !== undefined && dependencyTables(text).includes(declared) ? declared : MEMBER_DEPENDENCIES_TABLE;
}

export function memberDependencyKeys(text) {
  return new Set(
    [...new Set(dependencyTables(text))].flatMap((table) => (
      tableEntries(text, table, TREE_MANIFEST).map((stated) => stated.key)
    )),
  );
}

function dependencyTables(text) {
  const heads = splitLines(text).map((line) => line.trim().match(/^\[([^\]]+)\]$/u)?.[1].trim() ?? '');
  return heads.filter((head) => CARRIED_EDGE_TABLES.test(head));
}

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

function memberKey(stated) {
  return stated.split('.').map((part) => part.replace(/^["']|["']$/gu, '')).pop();
}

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

export function rootDependencyKeys(text) {
  const tables = text.match(ROOT_DEPENDENCIES_TABLE) === null ? [''] : [ROOT_DEPENDENCIES_TABLE];
  return new Set(tables.flatMap((table) => statementKeys(text, table).map((row) => row.key)));
}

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

function rootTableAt(lines) {
  const open = lines.findIndex((line) => line.trim() === `[${ROOT_DEPENDENCIES_TABLE}]`);
  if (open >= 0) return open;
  const stated = new RegExp(`^\\s*${ROOT_DEPENDENCIES_TABLE.replace('.', '\\.')}\\.[A-Za-z0-9_-]+\\s*=`, 'u');
  return lines.findIndex((line) => stated.test(line));
}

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

export function patchSourceFiles(name, face) {
  if (Array.isArray(face?.files)) {
    return face.files
      .filter((entry) => typeof entry?.file === 'string' && entry.file !== '')
      .map((entry) => ({ name, file: entry.file.replace(/\\/g, '/'), replacements: entry.replacements ?? [] }));
  }
  if (typeof face?.file !== 'string' || face.file === '') return [];
  return [{ name, file: face.file.replace(/\\/g, '/'), replacements: face.replacements ?? [] }];
}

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

export function patchesAt(project, where) {
  const held = [];
  for (const { name, face, files } of declaredPatchFiles()) {
    for (const entry of files) {
      if (entry.file !== `${project.id}/${where}`) continue;
      held.push({ name, face, file: entry.file, replacements: entry.replacements });
    }
  }
  return held;
}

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

export function patchedCrateEdges(project) {
  const edges = new Map();
  for (const { tree, key, landed, features, path } of declaredPatchCrates()) {
    if (tree !== project.id) continue;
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
  const cards = mirrorCards(project);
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

export function mirrorCards(project) {
  const root = mirrorRoot(project);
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
  return cardsWithoutStrippedTargets(face, held, root);
}

function cardsWithoutStrippedTargets(face, held, root) {
  const cards = new Map();
  for (const [where, card] of held) {
    const taken = card.kind === 'toml' && where !== TREE_MANIFEST ? strippedTargets(face, where, card.text, root) : new Set();
    const text = taken.size === 0 ? card.text : card.text.replace(TARGET_ROW, (row, kind, body) => (taken.has(targetOf(kind, body)) ? '' : row));
    cards.set(where, text === card.text ? card : { kind: card.kind, text });
  }
  return cards;
}

const TARGET_ROW = /^[ \t]*\[\[\s*(test|bench|example)\s*\]\][ \t]*\r?\n((?:(?![ \t]*\[)[^\r\n]*(?:\r?\n|$))*)/gmu;

const TARGET_DIRECTORIES = Object.freeze({ test: 'tests', bench: 'benches', example: 'examples' });

function strippedTargets(face, where, text, root) {
  const directory = directoryOf(where);
  const taken = new Set();
  for (const [, kind, body] of text.matchAll(TARGET_ROW)) {
    const stated = body.match(/^[ \t]*path[ \t]*=[ \t]*"([^"]*)"/mu)?.[1];
    const at = stated === undefined ? `${directory}/${TARGET_DIRECTORIES[kind]}` : directoryOf(resolvedPlace(directory, stated));
    const parts = at.split('/').filter((part) => part !== '');
    const named = parts.pop();
    if (named !== undefined && face.strip({ name: named, isDirectory: () => true }, parts.join('/'), root)) taken.add(targetOf(kind, body));
  }
  return taken;
}

function targetOf(kind, body) {
  return `${kind} ${body.match(/^[ \t]*name[ \t]*=[ \t]*"([^"]*)"/mu)?.[1] ?? ''}`;
}

export function carriedCardNames(project) {
  return carriedByTree(project, stripRules(project), takeRoot(project)).map((where) => `${project.id}\u0000${where}`);
}

export function carriedByTree(project, face, root) {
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

function statedWheres(project) {
  return [...mirrorCards(project).keys()].filter((where) => !INSTALLED_DIRECTORIES.some((name) => where.split('/').includes(name)));
}

function carriedText(patched, carried, where) {
  const landed = patched.get(where)?.text;
  return landed !== undefined && landed !== '' ? landed : carried.get(where)?.text ?? null;
}

export function snapshotSections(project) {
  const declared = declarationOf(project);
  const taken = takenCardsOf(declared);
  const wheres = statedWheres(declared);
  const problem = snapshotReadingProblem(declared);
  if (problem !== null) throw new Error(`[absorbed-sources] ${problem}`);
  const carried = mirrorCards(declared);
  const patched = patchedCards(declared);
  const kept = [];
  for (const where of wheres.sort()) {
    const held = carriedText(patched, carried, where);
    if (held === null && !taken.has(where)) {
      throw new Error(
        `[absorbed-sources] ${mirrorRoot(declared)} carries no ${where}, and the declaration states no card of ${declared.id} there: ` +
          'the mirror lands the stripped tree and the declaration states its cards, so a card neither states stands written nowhere',
      );
    }
    kept.push([where, { kind: where.split('/').pop() === TREE_PACKAGE_MANIFEST ? 'json' : 'toml', text: held ?? '' }]);
  }
  return new Map(kept);
}

export function frontendCards(project) {
  const listed = workspaceFiles(mirrorRoot(project));
  return new Map(
    [...snapshotSections(project)].filter(([where]) => {
      if (where.split('/').pop() !== TREE_PACKAGE_MANIFEST) return false;
      const at = directoryOf(where);
      if (listed.length !== 0) return listed.includes(at === '' ? '.' : at);
      return frontendRoots(project).some((root) => (root === '.' ? '' : root) === at);
    }),
  );
}

function snapshotReadingProblem(declared) {
  const why = memberCardProblem(declared);
  if (why === null) return null;
  return `${mirrorRoot(declared)} carries ${why}`;
}

function memberCardProblem(project) {
  const own = snapshotMemberOf(project);
  if (own === '') return null;
  return own === crateCardOf(project)
    ? null
    : `${TREE_MANIFEST} and ${own} both, and a tree states its dependencies in one crate`;
}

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

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

export function workspaceDirectories(project) {
  const taken = mirrorCards(project);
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

export const WORKSPACE_CARD_NAME = 'pnpm-workspace.yaml';

function directoryOf(where) {
  return where.includes('/') ? where.slice(0, where.lastIndexOf('/')) : '';
}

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

export const EXCLUDED_CRATES = 'excludedCrates';

export const EXCLUDED_FROM_VENDOR = 'excludedFromVendor';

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

export function stripManifest(project) {
  const face = declaration().strip;
  if (typeof face !== 'object' || face === null || Array.isArray(face)) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} states no \`strip\` table, so no name states what a take leaves`);
  }
  return { project, ...face };
}

export function stripRules(project) {
  const face = stripManifest(project);
  return {
    strip: (entry, where, root) => {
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

const ROOT_CARDS = Object.freeze([TREE_MANIFEST, TREE_PACKAGE_MANIFEST]);

function rootCard(entry, at) {
  if (isDirectoryEntry(entry) || !ROOT_CARDS.includes(nameOf(entry))) return false;
  const inside = at.split('/').filter((part) => part !== '' && part !== '.');
  return !inside.includes('..') && inside.length === 0;
}

function isDirectoryEntry(entry) {
  return typeof entry !== 'string' && entry.isDirectory();
}

function memberList(members, entryName, where) {
  return entryName === TREE_WORKSPACE_CARD && members && where.split('/').every((part) => part === '');
}

function workspaceFiles(root) {
  return workspaceMembers(root) ?? [];
}

export function workspaceMembers(root) {
  return existsSync(join(root, TREE_WORKSPACE_CARD)) ? listedMembers(root) : null;
}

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

function workspaceMember(project, root, at) {
  const parts = at.split('/');
  const card = parts.pop();
  const holds = parts.join('/');
  return (card === TREE_PACKAGE_MANIFEST || card === TREE_WORKSPACE_CARD) && workspaceFiles(root).includes(holds);
}

function workspaceCards(project, root) {
  return new Set(workspaceFiles(root).flatMap((member) => (
    member === '.' ? [TREE_PACKAGE_MANIFEST] : [`${member}/${TREE_PACKAGE_MANIFEST}`, `${member}/${TREE_WORKSPACE_CARD}`]
  )));
}

export const NATIVE_ONLY_EDGES = ['wry = { workspace = true }', 'webview2-com = { workspace = true }'];

export const MEMBER = 'member';
export const EXCLUDED = 'excluded';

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
  return declared.replace(/\/+$/, '').split('/').filter((part) => part !== '' && part !== '.').join('/');
}

function syncDirectory(project, key) {
  const declared = project?.sync?.[key];
  return declared === undefined ? '' : syncPath(project, key);
}

export function packageManifestPath(project) {
  return syncPath(project, 'packageManifest');
}

export const PACKAGE_MANAGER_KEYS = Object.freeze(['packageManifest', 'shellDirectory']);

function packageManagerRoot(project) {
  const at = packageManifestPath(project);
  return at === '' ? '' : directoryOf(at);
}

export function shellDirectory(project) {
  return syncDirectory(project, 'shellDirectory');
}

export function crateDirectoryPath(project) {
  const declared = project?.sync?.backendDirectory;
  if (declared === undefined) return '';
  return syncPath(project, 'backendDirectory');
}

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

export function strippedDirectoryPath(project, root = mirrorRoot(project)) {
  return join(root, ...syncPath(project, 'shellDirectory').split('/').filter(Boolean));
}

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
    path: root.path === '.' ? project.id : `${project.id}/${root.path}`,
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

const SEED_CARD = join(REPO_ROOT, TREE_PACKAGE_MANIFEST);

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
