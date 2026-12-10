#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entriesOfTables, contentOf, lineTerminator, readJsonText, splitLines, tableEntries, tableLines, textLines } from './toml-lines.mjs';
import { REPOSITORY_ROOT, targetDir, targetPath } from './target-dir.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = REPOSITORY_ROOT;

export const DECLARATION_PATH = join(SCRIPT_DIR, 'absorbed-sources.json');

export const PATCH_DIRECTORY = join(SCRIPT_DIR, '..', 'patches');

export const PATCH_SUFFIX = '.patch.json';

export const LANDING_TREES = Object.freeze({ member: 'member:', frontend: 'frontend:' });

export const TREE_MANIFEST = 'Cargo.toml';

export const SYNTHESIS_STEP = '合成';

export const CHAIN_SHAPE_PATH = join(SCRIPT_DIR, '..', 'crates', 'wiring', 'shape', 'chain.json');

export const PAYLOAD_LANDING_PRODUCT = 'payload落点';

export const MIRROR_DIRECTORY = 'mirror';

export const SERIES_HOME = 'openbitfun';

export const TREE_PACKAGE_MANIFEST = 'package.json';

export const TREE_WORKSPACE_CARD = 'pnpm-workspace.yaml';

function declaration() {
  if (!existsSync(DECLARATION_PATH)) {
    throw new Error(`[absorbed-sources] the declaration is missing: ${DECLARATION_PATH}`);
  }
  return readJsonText(readFileSync(DECLARATION_PATH, 'utf8'), DECLARATION_PATH);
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

export function rootCardMerges() {
  const declared = declaration()?.rootCardMerges;
  if (declared === undefined) return [];
  if (!Array.isArray(declared) || declared.some((key) => typeof key !== 'string' || key === '')) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} states rootCardMerges as no list of keys`);
  }
  return [...declared];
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
  return treeFileOf(SERIES_HOME, 'mirror', NATIVE_CARD);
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
  const crate = crateDirectoryPath(project);
  if (!rootedAt(inside, root) && inside !== '' && crate !== '' && inside === crate) return cardPath(crate, root);
  return workspaceRow(project, entry);
}

function rootedAt(entry, base) {
  return base === '' || entry === base || entry.startsWith(`${base}/`);
}

export function frontendMember(entry) {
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
  const project = absorbedProjects().find((entry) => entry.id === parts[0]);
  if (project === undefined) {
    throw new Error(
      `[absorbed-sources] ${place} names no tree this repository lays, and a place below the take or the mirror opens on the id of one: ${absorbedProjects().map((entry) => entry.id).join(', ')}`,
    );
  }
  return mirrorRoot(project);
}

export function cardPath(value, base) {
  const stated = value.replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.').join('/');
  if (/^[A-Za-z]:\//.test(stated) || stated.startsWith('/') || base === '') return stated;
  return `${base}/${stated}`;
}

export const TAKE_DIRECTORY = 'take';

const NAMED_SEGMENT = /^[^\\/]+$/u;

export function asciiPath(segments) {
  const stray = segments.filter((segment) => !NAMED_SEGMENT.test(segment));
  if (stray.length !== 0) {
    throw new Error(`[absorbed-sources] ${segments.join(', ')} names ${stray.join(', ')} as one name below the working root, and a name there is one segment of a path`);
  }
  return targetPath(...segments);
}

export function takeRoot(project) {
  return join(takeDirectory(), project.id);
}

export function mirrorRoot(project) {
  return join(mirrorDirectory(), project.id);
}

export function takeDirectory() {
  return join(targetDir(), TAKE_DIRECTORY);
}

function chainShape() {
  if (!existsSync(CHAIN_SHAPE_PATH)) {
    throw new Error(`[absorbed-sources] ${CHAIN_SHAPE_PATH} stands nowhere, and the products of the steps stand stated there`);
  }
  return readJsonText(readFileSync(CHAIN_SHAPE_PATH, 'utf8'), CHAIN_SHAPE_PATH);
}

export function productPlace(product) {
  const holders = (chainShape().steps ?? []).filter((step) => (step?.writes ?? []).includes(product));
  if (holders.length !== 1) {
    throw new Error(
      `[absorbed-sources] ${CHAIN_SHAPE_PATH} states ${holders.length} steps writing ${JSON.stringify(product)}, and a product stands ` +
        'written by one step',
    );
  }
  return holders[0];
}

export function mirrorDirectory() {
  const product = productPlace(MIRROR_DIRECTORY);
  if (product.name !== SYNTHESIS_STEP) {
    throw new Error(
      `[absorbed-sources] ${CHAIN_SHAPE_PATH} states ${JSON.stringify(MIRROR_DIRECTORY)} written by the step ${product.name}, and the ` +
        `directory every tree of the product stands below is the one the \`${SYNTHESIS_STEP}\` step lays`,
    );
  }
  return join(targetDir(), MIRROR_DIRECTORY);
}

const LANDINGS = Object.freeze({
  [MIRROR_DIRECTORY]: (segments) => join(mirrorDirectory(), ...segments),
  [PAYLOAD_LANDING_PRODUCT]: (segments) => join(mirrorDirectory(), ...segments),
});

export function landingDirectoryOf(product, segments) {
  if (!Object.hasOwn(LANDINGS, product)) {
    throw new Error(
      `[absorbed-sources] ${JSON.stringify(product)} is written by the step ${productPlace(product).name} and stands at no directory this ` +
        `repository reads: a landed place opens on ${Object.keys(LANDINGS).join(' or ')}`,
    );
  }
  return LANDINGS[product](segments);
}

const SOURCES = Object.freeze({ take: takeRoot, mirror: mirrorRoot });
export function sourceTree(source, id) {
  if (!Object.hasOwn(SOURCES, source)) {
    throw new Error(`[absorbed-sources] \`${String(source)}\` states no tree a card is read at, and the two this repository lays are ${Object.keys(SOURCES).join(' and ')}`);
  }
  return SOURCES[source](declaredProject(id, source));
}

export function installStepFileOf(id, relative) {
  const at = join(mirrorRoot(declaredProject(id, relative)), ...relative.split('/').filter((part) => part !== '' && part !== '.'));
  if (existsSync(at)) return at;
  throw new Error(`[absorbed-sources] ${at} stands nowhere, and a step below the install reads ${relative} there`);
}

export function declaredProject(id, relative) {
  const project = absorbedProjects().find((entry) => entry.id === id);
  if (project === undefined) {
    throw new Error(`[absorbed-sources] no project \`${id}\` is declared, so ${relative} is read below none`);
  }
  return project;
}

function formProject(id, relative) {
  return declaredProject(id, relative);
}

export function seriesHome() {
  const home = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  if (home === undefined) {
    throw new Error(`[absorbed-sources] no project \`${SERIES_HOME}\` is declared, and the mirror of that tree is where the root card stands`);
  }
  return home;
}

export function rootCardPath() {
  return targetPath(TREE_MANIFEST);
}

export function lockPath() {
  return join(targetDir(), 'Cargo.lock');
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

export const ROOT_DEPENDENCIES_TABLE = 'workspace.dependencies';

const SNAPSHOT_CARD_NAMES = [TREE_MANIFEST, TREE_PACKAGE_MANIFEST, TREE_WORKSPACE_CARD];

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

function rootCardRow(project, key, place) {
  const under = relative(mirrorRoot(project), place).split(sep).join('/');
  if (under === '..' || under.startsWith('../') || isAbsolute(under)) {
    throw new Error(
      `[absorbed-sources] a row of the root card states \`${key}\` at ${place}, which stands outside ${mirrorRoot(project)} and so ` +
        'names no member of that workspace',
    );
  }
  return cardPath(under, '');
}

function rootEdgePath(project, crate) {
  const declared = declarationOf(project)?.sync?.workspaceDependencies?.[crate.key]?.path;
  if (typeof declared !== 'string' || declared === '') {
    throw new Error(
      `[absorbed-sources] patches/ requires \`${crate.key}\` of ${project.id} and \`sync.workspaceDependencies\` in ` +
        `${DECLARATION_PATH} states no \`path\` for it: the place that crate stands at is declared once, and a row of the root ` +
        'card reads it from there',
    );
  }
  const place = join(mirrorRoot(project), ...declared.split('/').filter((part) => part !== '' && part !== '.'));
  return rootCardRow(project, crate.key, place);
}

export function rootEdgeOf(project, crate) {
  return `${crate.key} = { ${[`path = ${JSON.stringify(rootEdgePath(project, crate))}`, featureRow(crate.features)].join(', ')} }`;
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

export function requiredTable(crate, text) {
  const declared = crate.table;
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

export function carriedPatchEdges(project, where, text, crates) {
  if (crates.length === 0) return text;
  const root = where === TREE_MANIFEST && mechanism(project) === 'cargo-workspace';
  const tableOf = (crate) => (root ? ROOT_DEPENDENCIES_TABLE : requiredTable(crate, text));
  const rowOf = (crate) => (root ? rootEdgeOf(project, crate) : memberEdgeOf(crate));
  const fresh = crates.filter((crate) => !memberDependencyKeys(text).has(crate.key));
  if (fresh.length === 0) return text;
  const run = lineTerminator(text);
  const lines = textLines(text);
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
  const lines = textLines(text);
  const held = rootDependencyKeys(text);
  const keyed = new Set();
  const fresh = [];
  for (const crate of crates) {
    if (keyed.has(crate.key)) continue;
    keyed.add(crate.key);
    if (held.has(crate.key)) relandRootRow(project, lines, crate);
    else fresh.push(crate);
  }
  const run = lineTerminator(text);
  if (fresh.length === 0) return lines.join(run);
  const at = rootTableEnd(lines);
  lines.splice(at, 0, ...fresh.map((crate) => rootEdgeOf(project, crate)));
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
    if (stated === null) return;
    const landed = /^(?:\.\.\/)+/u.test(stated[1])
      ? rootEdgePath(project, crate)
      : cardPath(stated[1], cardBase(mirrorRoot(project)));
    lines[line] = lines[line].replace(stated[0], `path = ${JSON.stringify(landed)}`);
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

export function rootDependencyKeys(lines) {
  const stated = textLines(lines);
  const tables = stated.includes(`[${ROOT_DEPENDENCIES_TABLE}]`) ? [ROOT_DEPENDENCIES_TABLE] : [''];
  return new Set(tables.flatMap((table) => statementKeys(stated.join('\n'), table).map((row) => row.key)));
}

function emptyHead(stated) {
  if (/^\[+\s*\]+\s*$/u.test(stated)) return true;
  const rows = stated.match(/^\[+\s*([\s\S]*?)\s*\]+\s*$/u);
  return rows !== null && rows[1].split(',').every((row) => row.trim() === '');
}

function rootTableEnd(lines) {
  const open = rootTableAt(lines);
  if (open < 0) return -1;
  let at = open + 1;
  let last = open;
  while (at < lines.length && !/^\s*\[/u.test(lines[at])) {
    if (lines[at].trim() !== '' && !emptyHead(lines[at].trim())) last = at;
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

const ANCHOR_LEAD = /^\s*<[A-Za-z][^\s/>]*/u;

const WRITTEN_TAG = /<html\b[^>]*\blang\s*=\s*"(?<locale>[^"]*)"/gu;

const PAYLOAD_CARD = join(SCRIPT_DIR, 'miniapp-payload.json');

/** The word the tree a declaration lands in is written in, or `null` where that tree is no payload and states none. */
function payloadLocale(project, where) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) return null;
  if (!existsSync(PAYLOAD_CARD)) {
    throw new Error(`[absorbed-sources] ${where} lands as a MiniApp, and ${PAYLOAD_CARD} stands nowhere to state the word it is written in`);
  }
  const stated = readJsonText(readFileSync(PAYLOAD_CARD, 'utf8'), PAYLOAD_CARD)?.locale;
  if (typeof stated !== 'string' || stated === '') {
    throw new Error(`[absorbed-sources] ${where} lands as a MiniApp, and ${PAYLOAD_CARD} states no \`locale\` for the word it is written in`);
  }
  return stated;
}

/** The one place a landed name is read: `member:` names a tree, `frontend:` names a root inside a tree. */
export function landedPlace(declarationName, stated, projects) {
  const name = declarationName.endsWith(PATCH_SUFFIX) ? `patches/${declarationName}` : declarationName;
  if (typeof stated !== 'string' || stated.trim() === '') {
    throw new Error(
      `[absorbed-sources] ${name} states no \`landed\`, and a declaration names the place it lands at as ` +
        `${Object.values(LANDING_TREES).map((prefix) => `\`${prefix}<tree>/<root>\``).join(' or ')}`,
    );
  }
  const held = stated.trim();
  const form = Object.entries(LANDING_TREES).find(([, prefix]) => held.startsWith(prefix));
  if (form === undefined) {
    throw new Error(
      `[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and a declaration lands at ` +
        `${Object.values(LANDING_TREES).map((prefix) => `\`${prefix}<tree>/<root>\``).join(' or ')}: another place is one no step reads`,
    );
  }
  const [form_, prefix] = form;
  const named = held.slice(prefix.length).split('/');
  if (named.length !== 2 || named.some((part) => part === '' || part === '.' || part === '..')) {
    throw new Error(
      `[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and a declaration names the tree it lands in and the root inside ` +
        `that tree as \`${prefix}<tree>/<root>\`: two segments and no third`,
    );
  }
  const tree = projects.find((entry) => entry.id === named[0]);
  if (tree === undefined) {
    throw new Error(
      `[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and no declared tree stands at ${JSON.stringify(named[0])}: a ` +
        'declaration lands inside a tree this repository declares and at no other place',
    );
  }
  if (form_ === 'member') return { name, landing: form_, landed: held, tree: named[0], root: '' };
  if (frontend(tree) === null) {
    throw new Error(
      `[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and the tree \`${tree.id}\` declares no \`sync.frontend\`: a frontend ` +
        'declaration lands inside a root a tree states',
    );
  }
  if (!frontendRoots(tree).includes(named[1])) {
    throw new Error(
      `[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and the tree \`${tree.id}\` states the roots ` +
        `${frontendRoots(tree).map((root) => JSON.stringify(root)).join(', ')}: a frontend declaration lands inside a root its tree states`,
    );
  }
  return { name, landing: form_, landed: held, tree: named[0], root: named[1] };
}

/** The name a landed file stands at below the place it lands in: stated below that place, and read below it once. */
export function strippedName(place, stated) {
  const held = String(stated).replace(/\\/g, '/');
  if (place?.landing === 'member') return treeMember(held);
  const below = `${LANDING_TREES.frontend}${place.tree}/${place.root}/`;
  const at = held.indexOf(below);
  if (at === -1) {
    throw new Error(
      `[absorbed-sources] a declaration names ${JSON.stringify(stated)}, and a file of it stands below the root the declaration ` +
        `lands as ${JSON.stringify(place.landed)}`,
    );
  }
  return treeMember(held.slice(at + below.length));
}

export function checkAnchors(name, replacements, landed) {
  const where = name === undefined ? 'a declaration' : `patches/${name}`;
  for (const { find, replace } of replacements) {
    const head = find.trimStart();
    if (!head.startsWith('<')) continue;
    if (!ANCHOR_LEAD.test(find)) {
      throw new Error(
        `[absorbed-sources] ${where} opens its anchor ${JSON.stringify(find)} on no tag head, and an anchor on a document opens on the ` +
          'name of the element it lands in rather than inside one',
      );
    }
    const written = [...replace.matchAll(new RegExp(WRITTEN_TAG.source, 'gu'))].map((one) => one.groups.locale);
    if (written.length === 0) continue;
    const locale = payloadLocale(formProject(landedPlace(name, landed, absorbedProjects()).tree, name), where);
    const wrong = written.filter((stated) => stated !== locale);
    if (wrong.length !== 0) {
      throw new Error(
        `[absorbed-sources] ${where} writes \`lang="${wrong[0]}"\` into a document it lands as ${JSON.stringify(landed)}, and the word ` +
          `that document is written in is the locale the payload states, ${JSON.stringify(locale)}`,
      );
    }
  }
}

export function patchSource(source, face, name) {
  const landed = face?.landed ?? null;
  const replacements = (face?.replacements ?? []).filter(
    (replacement) => typeof replacement?.find === 'string' && replacement.find !== '' && typeof replacement?.replace === 'string',
  );
  checkAnchors(name, replacements, landed);
  let text = flatten(source);
  const lost = [];
  for (const [stated, { find, replace }] of replacements.entries()) {
    const count = occurrences(text, find);
    if (count !== 1) {
      lost.push({ find, count, order: stated + 1 });
      return { text, stated: replacements.length, lost };
    }
    const at = text.indexOf(find);
    text = `${text.slice(0, at)}${replace}${text.slice(at + find.length)}`;
  }
  return { text, stated: replacements.length, lost };
}

export function flatten(text) {
  return text.split('\r\n').join('\n');
}

function occurrences(text, find) {
  return text.split(find).length - 1;
}

export function faceFiles(face, place) {
  const replacementsOf = (stated) =>
    (stated ?? []).map((replacement) => ({
      ...replacement,
      find: typeof replacement?.find === 'string' ? flatten(replacement.find) : replacement?.find,
      replace: typeof replacement?.replace === 'string' ? flatten(replacement.replace) : replacement?.replace,
    }));
  const laid = (entry) => {
    const replacements = replacementsOf(entry.replacements);
    const body = typeof entry?.body === 'string' && entry.body !== '' ? flatten(entry.body) : undefined;
    if (replacements.length === 0 && body === undefined) return null;
    return { file: entry.file, replacements, ...(body === undefined ? {} : { body }) };
  };
  const shared = Array.isArray(face?.shared)
    ? face.shared.flatMap((entry) =>
        (entry?.applies ?? []).map((file) => laid({ file, replacements: entry.replacements })).filter((entry) => entry !== null),
      )
    : [];
  const own = [];
  for (const entry of Array.isArray(face?.files) ? face.files : typeof face?.file === 'string' && face.file !== '' ? [face] : []) {
    if (typeof entry?.file !== 'string' || entry.file === '') continue;
    const held = laid(entry);
    if (held !== null) own.push(held);
  }
  return shared
    .concat(own)
    .map((entry) => ({ ...entry, file: strippedName(place, entry.file), replacements: entry.replacements }));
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
    if (crate.path !== undefined) {
      throw new Error(
        `[absorbed-sources] patches/${name} states \`path\` for \`${crate.key}\`, and the place that crate stands at is declared ` +
          'once, in `sync.workspaceDependencies`: a patch names the crates it reads and never where they stand',
      );
    }
    return { key: crate.key, features };
  });
}

export function declaredPatchFiles() {
  if (!existsSync(PATCH_DIRECTORY)) return [];
  const projects = absorbedProjects();
  const held = [];
  for (const name of readdirSync(PATCH_DIRECTORY).filter((entry) => entry.endsWith(PATCH_SUFFIX)).sort()) {
    const face = readJsonText(readFileSync(join(PATCH_DIRECTORY, name), 'utf8'), `[absorbed-sources] patches/${name}`);
    const place = landedPlace(name, face?.landed, projects);
    held.push({ name, face, place, files: faceFiles(face, place) });
  }
  return held;
}

export function declaredPatchCrates() {
  const held = [];
  for (const { name, face, files } of declaredPatchFiles()) {
    if (files.length === 0) continue;
    const tree = files[0].file.split('/')[0];
    for (const crate of patchCrateEdges(name, face)) held.push({ name, tree, ...crate });
  }
  return held;
}

export function patchesAt(project, where) {
  return declaredPatchFiles()
    .filter(({ place, files }) => place.tree === project.id && files.some((entry) => entry.file === where))
    .map(({ name, face, place, files }) => ({ name, face, place, files }));
}

export function patchedCrateEdges(project) {
  const edges = [];
  for (const { tree, key, features } of declaredPatchCrates()) {
    if (tree !== project.id) continue;
    const at = edges.find((one) => one.key === key);
    if (at === undefined) {
      edges.push({ key, features: [...features] });
      continue;
    }
    for (const name of features) if (!at.features.includes(name)) at.features.push(name);
  }
  return edges;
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
    const missed = [];
    const text = [
      ...patchesAt(project, where).flatMap((patch) => patch.files
        .filter((one) => one.file === where)
        .map((entry) => ({ ...entry, landed: patch.face.landed, name: patch.name }))),
      { landed: null, name: null, replacements: [] },
    ].reduce((held, entry) => {
      const landed = patchSource(held, entry, entry.name);
      for (const one of landed.lost) missed.push({ name: entry.name, file: where, ...one });
      return landed.text;
    }, card.text);
    held.set(where, { text, missed });
  }
  return held;
}

const INSTALLED_DIRECTORIES = ['node_modules'];

const CARD_KINDS = new Map(SNAPSHOT_CARD_NAMES.map((name) => [name, name === TREE_PACKAGE_MANIFEST ? 'json' : 'toml']));

function cardKindOf(name) {
  if (!CARD_KINDS.has(name)) {
    throw new Error(
      `[absorbed-sources] ${name} is read as a card and ${SNAPSHOT_CARD_NAMES.join(' and ')} are the card names the mirror ` +
        'carries, so no reader opens a name that list leaves out',
    );
  }
  return CARD_KINDS.get(name);
}

export function mirrorCards(project) {
  const root = mirrorRoot(project);
  const held = new Map();
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!hiddenFromWalk(project, entry.name)) walk(join(dir, entry.name), named);
        continue;
      }
      if (!CARD_KINDS.has(entry.name) || hiddenFromWalk(project, entry.name)) continue;
      if (!existsSync(join(dir, entry.name))) continue;
      held.set(named, { kind: cardKindOf(entry.name), text: readFileSync(join(dir, entry.name), 'utf8') });
    }
  };
  if (existsSync(root)) walk(root, '');
  for (const where of takenCardsOf(project)) {
    const name = where.split('/').pop();
    if (!held.has(where)) held.set(where, { kind: cardKindOf(name), text: '' });
  }
  return held;
}

export function mirrorTomlCards(project) {
  return new Map([...mirrorCards(project)].filter(([, card]) => card.kind === 'toml'));
}

export function mirrorCardOf(project, name) {
  const held = mirrorCards(project).get(name);
  if (held !== undefined) return held.text;
  throw new Error(
    `[absorbed-sources] the mirror of ${project.id} carries no ${name} at its root, and the readers of that name open it off that ` +
      'card alone',
  );
}

export function carriedCardNames(project) {
  const root = takeRoot(project);
  const cards = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!hiddenFromWalk(project, entry.name)) walk(join(dir, entry.name), named);
        continue;
      }
      if (!SNAPSHOT_CARD_NAMES.includes(entry.name) || hiddenFromWalk(project, entry.name)) continue;
      cards.push(`${project.id}\u0000${named}`);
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

function rootCardText(project) {
  return readFileSync(treeFile(project, 'take', crateCardOf(project)), 'utf8');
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
    const held = where === snapshotMemberOf(declared)
      ? rootCardText(declared)
      : carriedText(patched, carried, where);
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
      `[absorbed-sources] ${mirrorRoot(declared)} carries no ${where} to derive the member manifest of ${declared.id} from, and an empty ` +
      'member manifest stands written nowhere',
    );
  }
  return held.text;
}

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

export function workspaceDirectories(project) {
  const taken = mirrorCards(project);
  const found = new Set();
  for (const where of taken.keys()) {
    if (where.split('/').pop() === TREE_WORKSPACE_CARD) found.add(directoryOf(where));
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
      for (const target of directoryCommands(section.text, where)) {
        const at = resolvedPlace(holds, target);
        if (at === null || found.has(at)) continue;
        found.add(at);
        added = true;
      }
    }
  }
  return [...found];
}

export function directoryOf(where) {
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

export function directoryCommands(text, where) {
  const held = [];
  const card = readJsonText(text, where);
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

function speaksAlone(manifest, name, above, directory) {
  const named = (key) => {
    const face = manifest[SPEAKS_ALONE[key]];
    if (!Array.isArray(face)) {
      throw new Error(`[absorbed-sources] \`${SPEAKS_ALONE[key]}\` in the strip manifest is no array, so a name it states leaves nowhere`);
    }
    return face;
  };
  const here = [...above, name].join('/');
  if (workspaceMember(manifest.root, here)) return false;
  if (directory && named('directories').includes(name)) return true;
  if (named('names').includes(name) && !workspaceCards(manifest.root).has(here)) return true;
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
  return { project, root: mirrorRoot(project), ...face };
}

export function hiddenFromWalk(project, name) {
  if (CARRIED_DIRECTORIES.includes(name)) return true;
  const head = stripManifest(project);
  return leftByTake(head, name) || excludedCrates(head).includes(name);
}

export function crateEntryOf(project, name, where) {
  if (mechanism(project) === 'cargo-workspace') {
    const directory = crateDirectoryPath(project);
    return directory !== '' && where === '' && name === directory.split('/')[0];
  }
  return where === '' && (name === 'src' || name === 'build.rs' || name === TREE_MANIFEST);
}

export function isDirectoryEntry(entry) {
  return typeof entry !== 'string' && entry.isDirectory();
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

function workspaceMember(root, at) {
  const parts = at.split('/');
  const card = parts.pop();
  const holds = parts.join('/');
  return (card === TREE_PACKAGE_MANIFEST || card === TREE_WORKSPACE_CARD) && workspaceFiles(root).includes(holds);
}

function workspaceCards(root) {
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
    held = readJsonText(readFileSync(where, 'utf8'), where);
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

const FRONTEND_PRODUCT_KEYS = ['source', 'artifact', 'command'];

export function frontendProduct(project) {
  const declared = project?.sync?.frontend;
  const root = payloadFrontendRoot(project);
  if (root === null) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` names no \`sync.frontend\` root as \`mini-app-payload\`, so no product of it is ` +
        'built or read',
    );
  }
  const stated = {};
  for (const key of FRONTEND_PRODUCT_KEYS) {
    const value = declared?.[key];
    if (typeof value !== 'string' || value === '') {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` names \`sync.frontend.${key}\` as ${JSON.stringify(value)}, and the product ` +
          `of its root ${JSON.stringify(root)} is built and read below that root unless that key states the root itself as \`.\``,
      );
    }
    const kept = value
      .split('/')
      .filter((part) => part !== '' && part !== '.')
      .map((part) => treeMember(part));
    if (kept.includes('..')) {
      throw new Error(
        `[absorbed-sources] the project \`${project?.id}\` names \`sync.frontend.${key}\` as ${JSON.stringify(value)}, which stands ` +
          `outside its root ${JSON.stringify(root)}`,
      );
    }
    stated[key] = kept.join('/');
  }
  return { ...stated, root: join(root, ...splitPlace(stated.source)) };
}

const PAYLOAD_MECHANISM = 'python-payload';

const MINIAPP_META = 'meta.json';

const MINIAPP_PACKAGE = 'package.json';

const MINIAPP_SOURCE_DIR = 'source';

const MINIAPP_SOURCE_FILES = ['index.html', 'style.css', 'ui.js', 'worker.js'];

/**
 * The directory the app of a landed payload tree stands at, or `null` where the tree is no payload. The host opens that app below
 * the landing the `合成` step writes, at the id the identity card states rather than the tree it was landed from.
 */
export function payloadLandingOf(project) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) return null;
  return landingDirectoryOf(PAYLOAD_LANDING_PRODUCT, [miniAppId(project)]);
}

/** The app id the MiniApp of a payload tree answers to, read from the identity card the tree declares. */
export function miniAppId(project) {
  const declaration = readJsonText(readFileSync(DECLARATION, 'utf8'), DECLARATION);
  if (typeof declaration?.appId !== 'string' || declaration.appId === '') {
    throw new Error(`[absorbed-sources] ${DECLARATION} names no \`appId\`, and the app of ${project.id} stands at no directory without one`);
  }
  return declaration.appId;
}

/**
 * The files that make up an openable app, in the one shape the host reads: `meta.json`, the four required files below
 * `source/`, and the `package.json` the dependencies of that source directory are read from.
 */
export function miniAppFilesOf(project) {
  const root = payloadLandingOf(project);
  return [MINIAPP_META, MINIAPP_PACKAGE, ...MINIAPP_SOURCE_FILES.map((name) => `${MINIAPP_SOURCE_DIR}/${name}`)].map((name) => {
    const at = join(root, ...name.split('/'));
    if (!existsSync(at) || !statSync(at).isFile()) {
      throw new Error(
        `[absorbed-sources] ${at} stands nowhere, and the host opens a MiniApp through that file: a tree that carries an app carries ` +
          'every file the reader asks for',
      );
    }
    return at;
  });
}

export function frontendTrees(project) {
  return project;
}

const payloadFrontendRoots = new Map();

export function payloadFrontendRootOf(project) {
  const held = payloadFrontendRoots.get(project.id);
  if (held !== undefined) return held;
  const root = join(payloadRootOf(project), ...splitPlace(frontendProduct(project).root));
  if (!existsSync(join(root, TREE_PACKAGE_MANIFEST))) {
    throw new Error(
      `[absorbed-sources] ${join(root, TREE_PACKAGE_MANIFEST)} stands nowhere, and the frontend root of ${project.id} is the one its ` +
        '`取料` step laid there: the closure this run installs reads the card that root states',
    );
  }
  payloadFrontendRoots.set(project.id, root);
  return root;
}

function splitPlace(place) {
  return place.split('/').filter((part) => part !== '');
}

export function frontendWorkspaceCard(project) {
  const stated = project?.sync?.frontend?.workspaceSettings;
  if (!Array.isArray(stated) || stated.some((row) => typeof row !== 'string' || row === '')) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` states \`sync.frontend.workspaceSettings\` as ${JSON.stringify(stated)}, and the card ` +
        'the closure install reads below its frontend root is written as the rows the tree declares',
    );
  }
  return stated.join('\n');
}

export function mirrorRootOf(project) {
  if (mechanism(project) === PAYLOAD_MECHANISM) {
    throw new Error(
      `[absorbed-sources] the project \`${project.id}\` is a \`${PAYLOAD_MECHANISM}\` tree, which the \`取料\` step lays and the mirror never ` +
        'carries: its frontend stands at no place of the mirror',
    );
  }
  return mirrorRoot(project);
}

export function payloadRootOf(project) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) {
    throw new Error(
      `[absorbed-sources] the project \`${project.id}\` is not a \`${PAYLOAD_MECHANISM}\` tree, so no \`取料\` step lays a payload frontend ` +
        'of it',
    );
  }
  const taken = takeRoot(project);
  if (!existsSync(taken)) {
    throw new Error(
      `[absorbed-sources] ${taken} stands nowhere, and the frontend of ${project.id} is the one its \`取料\` step lands there: a ` +
        'product this run builds reads the tree that step laid',
    );
  }
  return taken;
}

export function clientCard(text) {
  const card = readJsonText(text, TREE_PACKAGE_MANIFEST);
  if (card.dependencies !== undefined) delete card.dependencies.openalgo;
  return `${JSON.stringify(card, null, 2)}\n`;
}

export function frontendProductRoot(project) {
  const { artifact } = frontendProduct(project);
  return join(payloadFrontendRootOf(project), ...splitPlace(artifact));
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
  if (declared === null) return [];
  return declared.roots.map((root) => root.path);
}

export function payloadFrontendRoot(project) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) return null;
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

export function payloadTrees(projects) {
  return projects.filter((project) => payloadFrontendRoot(project) !== null);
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

export function seedRootCard(card) {
  const taken = readFileSync(treeFile(seriesHome(), 'take', TREE_PACKAGE_MANIFEST), 'utf8');
  const terminator = taken.includes('\r\n') ? '\r\n' : '\n';
  for (const [key, value] of rootCardSettings()) card[key] = JSON.parse(value);
  const merges = rootCardMerges();
  if (merges.length === 0) return `${JSON.stringify(card, null, 2)}${terminator}`;
  const held = readJsonText(taken, TREE_PACKAGE_MANIFEST);
  for (const key of merges) {
    const stated = held?.[key];
    if (typeof stated !== 'object' || stated === null || Array.isArray(stated)) {
      throw new Error(
        `[absorbed-sources] ${DECLARATION_PATH} merges \`${key}\` into the root card and the card of ${SERIES_HOME} states it as ` +
          `${JSON.stringify(stated)}, and one card takes the table another states`,
      );
    }
    card[key] = stated;
  }
  return `${JSON.stringify(card, null, 2)}${terminator}`;
}
