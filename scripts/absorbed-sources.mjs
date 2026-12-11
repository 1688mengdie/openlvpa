#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { MEMBER_KINDS, applyAnchors, assertKind, lineEndOutsideGroups, onlyOne, seedText, seedUnitText } from './located.mjs';
import { contentOf, lineTerminator, readJsonText, splitLines, tableEntries, tableHead, textLines } from './toml-lines.mjs';
import { REPOSITORY_ROOT, targetDir, targetPath } from './target-dir.mjs';

const SCRIPT_DIR = join(REPOSITORY_ROOT, 'scripts');

export const DECLARATION_PATH = join(SCRIPT_DIR, 'absorbed-sources.json');

const PATCH_DIRECTORY = join(SCRIPT_DIR, '..', 'patches');

const PATCH_SUFFIX = '.patch.json';

export const LANDING_TREES = Object.freeze({ member: 'member:', frontend: 'frontend:' });

export const TREE_MANIFEST = 'Cargo.toml';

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
  if (declared === undefined || !Array.isArray(declared) || declared.some((key) => typeof key !== 'string' || key === '')) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} states rootCardMerges as no list of keys, and the root card takes the tables it names`);
  }
  return [...declared];
}

const NSH_RELEASE_CRATE = 'nsh-core';

const NSH_RELEASE_ROW = new RegExp(
  `^${NSH_RELEASE_CRATE}\\s*=\\s*\\{[^}]*\\bversion\\s*=\\s*"=([^"]+)"`,
  'mu',
);

const NSH_ASSET_MENTION = /(nsh[\w.-]*\.tar\.gz|nsh[\w.-]*\.zip)[\s\S]{1,60}?([0-9a-f]{64})(?![0-9a-f])/gu;

const NSH_ASSET_TARGETS = new Map([
  ['nsh-macos-arm64.tar.gz', 'darwin-arm64'],
  ['nsh-macos-x86_64.tar.gz', 'darwin-x64'],
  ['nsh-linux-x86_64.tar.gz', 'linux-x64'],
  ['nsh-linux-arm64.tar.gz', 'linux-arm64'],
  ['nsh-windows-x86_64.zip', 'win32-x64'],
]);

const NSH_COMPONENT = 'web';

const NSH_COMPONENT_ASSET = 'nsh-web.tar.gz';

const NSH_COMPONENT_ASSETS = new Map([[NSH_COMPONENT_ASSET, '25b0b940799c221c70b54a1e4716808fce2d1c844f84216d46f3bdda8ecfb32f']]);

const NSH_RELEASE_TREE = 'scripts';

export function nshRelease() {
  const tree = mirrorRoot(seriesHome());
  const card = join(tree, ...NATIVE_CARD.split('/'));
  const stated = NSH_RELEASE_ROW.exec(readFileSync(card, 'utf8'));
  if (stated === null) {
    throw new Error(
      `[absorbed-sources] ${card} states no \`${NSH_RELEASE_CRATE}\` row pinned to one version, and the release of the CLI this chain ` +
        'lays is the one the runner crates stand on',
    );
  }
  return {
    version: `v${stated[1]}`,
    assets: nshAssets(join(tree, NSH_RELEASE_TREE)),
    components: nshComponents(),
    root: join(writtenPlaceOf('nsh 落点'), stated[1]),
  };
}

function nshComponents() {
  const named = NSH_COMPONENT_ASSET;
  const sha256 = NSH_COMPONENT_ASSETS.get(named);
  if (sha256 === undefined) {
    throw new Error(
      `[absorbed-sources] the \`${NSH_COMPONENT}\` component of the nsh release stands pinned nowhere in this repository, and the ` +
        'release archives state no digest of it: that digest is this repository to state',
    );
  }
  const packed = `nsh/runtime/${NSH_COMPONENT}`;
  return Object.freeze({ [NSH_COMPONENT]: { asset: named, packed, directory: NSH_COMPONENT, sha256 } });
}

function nshAssets(tree) {
  const assets = {};
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const at = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules') walk(at);
        continue;
      }
      for (const found of readFileSync(at, 'utf8').matchAll(NSH_ASSET_MENTION)) {
        const platform = NSH_ASSET_TARGETS.get(found[1]);
        if (platform === undefined) continue;
        if (assets[platform] !== undefined && assets[platform].sha256 !== found[2]) {
          throw new Error(
            `[absorbed-sources] ${at} states ${found[1]} as ${found[2]} and ${assets[platform].source} states it as ` +
              `${assets[platform].sha256}, and the digest of one archive is stated once`,
          );
        }
        assets[platform] = { asset: found[1], sha256: found[2], source: at };
      }
    }
  };
  walk(tree);
  const missing = [...NSH_ASSET_TARGETS.values()].filter((platform) => assets[platform] === undefined);
  if (missing.length !== 0) {
    throw new Error(
      `[absorbed-sources] ${tree} states the archive of no platform ${missing.join(', ')}, and the release this chain lays covers every ` +
        'platform a download stands for',
    );
  }
  return Object.freeze(
    Object.fromEntries(Object.entries(assets).map(([platform, { asset, sha256 }]) => [platform, { asset, sha256 }])),
  );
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
    assertMechanismPairing(project);
    frontend(project);
  }
  return projects.filter((entry) => isProject(entry));
}

export function compiledProjects() {
  return absorbedProjects().filter((project) => mechanism(project) !== 'python-payload');
}

const NATIVE_CARD = 'src/apps/desktop-nsh/native/Cargo.toml';

export function treeFile(project, source, relative) {
  const root = sourceTree(source, project.id);
  const at = join(root, ...relative.split('/').filter((part) => part !== '' && part !== '.'));
  if (existsSync(at)) return at;
  const laid = existsSync(root);
  throw new Error(
    laid
      ? `[absorbed-sources] ${root} carries no ${relative}, and the ${source} tree states it`
      : source === 'seed'
        ? `[absorbed-sources] ${root} stands nowhere, and the seed carries that tree as it is taken: a run reads no ${relative} of it before the tree stands`
        : `[absorbed-sources] ${root} stands nowhere, and no 合成 has landed there yet: run the \`合成\` step before a step reads ${relative} of it`,
  );
}

function treeFileOf(id, source, relative) {
  return treeFile(declaredProject(id, relative), source, relative);
}

export function nativeCard() {
  return treeFileOf(SERIES_HOME, 'mirror', NATIVE_CARD);
}

export function treeMember(entry) {
  return entry.split('/').filter((part) => part !== '' && part !== '.').join('/');
}

export function namedInsideTree(entry) {
  if (typeof entry !== 'string' || entry === '' || entry.startsWith('/') || entry.split('/').includes('..')) {
    throw new Error(
      `[absorbed-sources] a declaration names the file ${JSON.stringify(entry)}, and a file of it stands below the root the ` +
        'declaration lands in rather than outside it',
    );
  }
  return treeMember(entry);
}

/// The text a declaration writes at one site: `writes` states the seed file it lands whole, or the seed file and the
/// unit that file carries, and the unit's own body is what lands.
export function seedAt(writes) {
  const held = typeof writes === 'string' ? writes : writes?.file;
  if (typeof held !== 'string' || held === '') {
    throw new Error(`a declaration states ${JSON.stringify(writes)} where the text it lands stands, and a site names a seed file`);
  }
  const text = seedText(join(REPOSITORY_ROOT, ...namedInsideTree(held).split('/')));
  if (typeof writes === 'string') return text;
  return unitTextAt(text, writes, held);
}

function unitTextAt(text, writes, held) {
  if (typeof writes.name !== 'string' || writes.name === '') {
    throw new Error(`a declaration names ${JSON.stringify(held)} and no unit of it, and a seed file carries the unit a site lands`);
  }
  const host = MEMBER_KINDS.includes(writes.kind) && typeof writes.host === 'string' && writes.host !== '' ? writes.host : undefined;
  return seedUnitText(text, writes.name, writes.kind, held, writes.through, host);
}

const rootedAt = (one, base) => base === '' || one === base || one.startsWith(`${base}/`);

export function memberRow(project, entry) {
  const root = cardBase(mirrorRoot(project));
  const inside = treeMember(entry);
  return rootedAt(inside, root) ? inside : cardPath(inside, root);
}

export function memberLanding(project, entry) {
  const inside = treeMember(entry);
  return inside === '' ? mirrorRoot(project) : join(mirrorRoot(project), ...inside.split('/'));
}

export function workspaceRow(project, entry) {
  if (mechanism(project) === 'python-payload') {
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

export function cardPath(value, base) {
  const stated = segmentsOf(value).join('/');
  if (/^[A-Za-z]:\//.test(stated) || stated.startsWith('/') || base === '') return stated;
  return `${base}/${stated}`;
}

function segmentsOf(place) {
  return String(place).replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.');
}

export function takeRoot(project) {
  return join(writtenPlaceOf('取料处'), project.id);
}

export function mirrorRoot(project) {
  return join(writtenPlaceOf('成品仓'), project.id);
}

const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

function readChain() {
  return readJsonText(readFileSync(SHAPE_PATH, 'utf8'), SHAPE_PATH);
}

export function writtenProducts() {
  return readChain().products ?? [];
}

export function midwayPlaces() {
  return readChain().midway ?? [];
}

export function writtenPlaceOf(name) {
  return join(targetDir(), ...namedPlace(name).at.split('/').filter((part) => part !== ''));
}

function namedPlace(name) {
  const places = [...writtenProducts(), ...midwayPlaces()];
  const held = places.find((place) => place.name === name);
  if (held === undefined) {
    throw new Error(
      `[absorbed-sources] ${name} is no place crates/wiring/shape/chain.json states, and a place below the working root opens on ` +
        `the name that card states: ${places.map((place) => place.name).join(', ')}`,
    );
  }
  return held;
}

export function miniappsDirectory() {
  return writtenPlaceOf('payload 落点');
}

const SOURCES = Object.freeze({ seed: takeRoot, mirror: mirrorRoot });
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
  const series = crate.version === null || crate.version === undefined ? null : `version = ${JSON.stringify(crate.version)}`;
  return `${crate.key} = { ${[`path = ${JSON.stringify(rootEdgePath(project, crate))}`, series, featureRow(crate.features)].filter((row) => row !== null).join(', ')} }`;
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

const WRITTEN_TAG = /<[A-Za-z][^\s/>]*\b[^\s=>/]*\s*=\s*"(?<locale>[a-z]{2}(?:-[A-Za-z]+)*)"/gu;

const PAYLOAD_CARD = join(SCRIPT_DIR, 'miniapp-payload.json');

function payloadLocale(project, where) {
  if (mechanism(project) !== 'python-payload') return null;
  if (!existsSync(PAYLOAD_CARD)) {
    throw new Error(`[absorbed-sources] ${where} lands as a MiniApp, and ${PAYLOAD_CARD} stands nowhere to state the word it is written in`);
  }
  const stated = readJsonText(readFileSync(PAYLOAD_CARD, 'utf8'), PAYLOAD_CARD)?.locale;
  if (typeof stated !== 'string' || stated === '') {
    throw new Error(`[absorbed-sources] ${where} lands as a MiniApp, and ${PAYLOAD_CARD} states no \`locale\` for the word it is written in`);
  }
  return stated;
}

/** `member:` names a tree, `frontend:` names a root inside a tree. */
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
  const named = segmentsOf(held.slice(prefix.length));
  if (named.length === 0) {
    throw new Error(
      `[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and a declaration names the tree it lands in and the root inside ` +
        `that tree as \`${prefix}<tree>/<root>\`: the tree first`,
    );
  }
  const tree = projects.find((entry) => entry.id === named[0]);
  if (tree === undefined) {
    throw new Error(
      `[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and no declared tree stands at ${JSON.stringify(named[0])}: a ` +
        'declaration lands inside a tree this repository declares and at no other place',
    );
  }
  if (form_ === 'member') return { name, landing: form_, prefix, landed: held, tree: named[0] };
  if (frontend(tree) === null) {
    throw new Error(
      `[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and the tree \`${tree.id}\` declares no \`sync.frontend\`: a frontend ` +
        'declaration lands inside a root a tree states',
    );
  }
  const roots = frontendRoots(tree).map(segmentsOf);
  const hugs = (parts, root) => root.every((part, at) => parts[at] === part);
  const root = [...roots].sort((one, two) => two.length - one.length).find((one) => hugs(named.slice(1), one));
  if (root === undefined) {
    throw new Error(
      `[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and the tree \`${tree.id}\` states the roots ` +
        `${frontendRoots(tree).map((one) => JSON.stringify(one)).join(', ')}: a frontend declaration lands inside a root its tree states`,
    );
  }
  return { name, landing: form_, prefix, landed: held, tree: named[0], root: root.join('/') };
}

export function strippedName(place, stated) {
  const held = segmentsOf(typeof stated === 'string' && stated.startsWith(place.prefix) ? stated.slice(place.prefix.length) : stated);
  const named = segmentsOf(place.tree);
  const own = named.every((part, at) => held[at] === part) ? held.slice(named.length) : null;
  const root = place.landing === 'member' ? [] : segmentsOf(place.root);
  const inside = own !== null && root.every((part, at) => own[at] === part) ? own.slice(root.length) : null;
  if (inside !== null && inside.length !== 0) return inside.join('/');
  throw new Error(
    `[absorbed-sources] a declaration names ${JSON.stringify(stated)}, and a file of it stands below the place the declaration ` +
      `lands as ${JSON.stringify(place.landed)}`,
  );
}

/// The text a declaration lays on one file of a tree: every site it states reads one named unit, and no site of it
/// writes a word that document states in another word than the locale the payload names.
export function anchorsOneAt(name, entry, source) {
  const where = name === undefined ? 'a declaration' : `patches/${name}`;
  const locale = payloadLocale(declaredProject(entry.tree, where), where);
  const sites = [...(entry.anchors ?? []), ...(entry.removes ?? [])];
  for (const site of sites) {
    if (site.writes === undefined) continue;
    for (const one of seedAt(site.writes).matchAll(new RegExp(WRITTEN_TAG.source, 'gu'))) {
      if (one.groups.locale === locale) continue;
      throw new Error(
        `[absorbed-sources] ${where} writes \`lang="${one.groups.locale}"\` into ${entry.file}, and the word that document is written in ` +
          `is the locale the payload states, ${JSON.stringify(locale)}`,
      );
    }
  }
  for (const site of sites) {
    if (site.writes === undefined || typeof site.writes !== 'object' || site.writes?.at !== 'imports') continue;
    const seed = seedText(join(REPOSITORY_ROOT, ...namedInsideTree(typeof site.writes === 'string' ? site.writes : site.writes.file).split('/')));
    site.opened = readImports(seed).map((one) => one.text).join('\n');
    site.opens = readImports(source).reduce((at, one) => Math.max(at, one.end), 0);
  }
  const text = applyAnchors(entry, source, where, anchorAt);
  return { text, stated: sites.length };
}

/// The one place a named unit of the landed file is found: every site of a declaration stands in the file the
/// declaration names, so the host a member stands in and the name it runs through are the site's own, and the file a
/// seed text is read off is the one whose unit the site states.
function anchorAt(writes, source, name, kind, where, host, file, through) {
  const site = onlyOne(source, name, kind, where, host, file, through);
  const written = writes === undefined ? source.slice(site.start, site.end) : seedAt(writes);
  return { ...site, written };
}

/// The files a declaration lands on: every entry names the unit it lays there as a seed file and the name the unit
/// carries in that file, and a file of a declaration stands once.
export function faceFiles(face, place) {
  const laid = (entry, files) => files.map((file) => ({ file: strippedName(place, file), ...namedSites(entry) }));
  const applies = Array.isArray(face?.applies) ? face.applies.flatMap((entry) => laid(entry, Array.isArray(entry?.files) ? entry.files : [])) : [];
  const own = (Array.isArray(face?.anchors) ? face.anchors : []).filter((entry) => typeof entry?.file === 'string' && entry.file !== '').map((entry) => ({ file: strippedName(place, entry.file), ...namedSites(entry) }));
  const lands = (Array.isArray(face?.lands) ? face.lands : []).filter((entry) => typeof entry?.file === 'string' && entry.file !== '').map((entry) => ({ file: strippedName(place, entry.file), writes: entry.writes }));
  const removes = (Array.isArray(face?.removes) ? face.removes : []).filter((entry) => typeof entry?.file === 'string' && entry.file !== '').map((entry) => ({ file: strippedName(place, entry.file), ...namedSites({ removes: entry.removes }) }));
  return applies.concat(own, lands, removes);
}

function namedSites(entry) {
  const sites = (key) => (Array.isArray(entry?.[key]) ? entry[key] : []).map((site) => {
    assertKind(site?.name, site?.kind);
    const writes = typeof site.writes === 'object' && site.writes !== null && site.host !== undefined ? { ...site.writes, host: site.host } : site.writes;
    return { name: site.name, kind: site.kind, ...(site.host === undefined ? {} : { host: site.host }), ...(site.through === undefined ? {} : { through: site.through }), writes };
  });
  return { ...(entry.writes === undefined ? {} : { writes: entry.writes }), ...(entry.anchors === undefined ? {} : { anchors: sites('anchors') }), ...(entry.removes === undefined ? {} : { removes: sites('removes') }) };
}

export function importLanded(standing, seed) {
  return standing === null ? seed : carryNames(readImports(standing), seed);
}

/// The names a whole-file landing reads are the ones the file it replaces already binds and the ones its own head
/// states: the standing imports stand first and whole, and a seed line whose names none of them binds follows them,
/// while the seed's own head leaves the body alone.
function carryNames(standing, seed) {
  const seedHead = readImports(seed);
  const body = seedHead.length === 0 ? seed : seed.slice(seedHead[seedHead.length - 1].end).replace(/^\n/u, '');
  if (standing.length === 0) return seed;
  const bound = new Set(standing.flatMap((one) => one.names));
  const kept = [];
  for (const one of seedHead) {
    if (one.names.every((name) => bound.has(name))) continue;
    one.names.forEach((name) => bound.add(name));
    kept.push(one.text);
  }
  const head = standing.map((one) => one.text).concat(kept).join('\n');
  return `${head}\n\n${body.replace(/^\n+/u, '')}`;
}

/// The import statements a text opens with, each with the names it binds: the run of statements at the head of the file,
/// so a statement a body states below that run is no import the file opens with.
function readImports(text) {
  const found = [];
  for (const row of text.matchAll(IMPORT_LEAD)) {
    if (!/^\s*$/u.test(text.slice(found.length === 0 ? 0 : found[found.length - 1].end, row.index))) break;
    const end = lineEndOutsideGroups(text, row.index + row[0].length);
    const whole = text.slice(row.index, end);
    const names = importedNames(whole);
    const [first] = names;
    found.push({
      start: row.index,
      end,
      text: whole.trim(),
      names,
      stated: first === undefined ? () => whole.trim() : (name) => whole.replace(first, name).trim(),
    });
  }
  return found;
}

function importedNames(text) {
  const held = text.match(/^[ \t]*import[ \t]+([\s\S]*?)[ \t\r\n]*$/u);
  const clause = held === null ? '' : held[1];
  const names = clause.includes('{')
    ? clause.slice(clause.indexOf('{') + 1, clause.lastIndexOf('}')).split(',')
    : clause.replace(/\{[^}]*\}/gu, '').replace(/\s+from\s+[\s\S]*$/u, '').split(',');
  return names.map((part) => part.split(/\s+as\s+/u).pop().trim().replace(/^type\s+/u, '')).filter((name) => name !== '' && !name.startsWith('*'));
}

const IMPORT_LEAD = /(?:^|\n)[ \t]*import[ \t]+/gu;

export function flatten(text) {
  return text.split('\r\n').join('\n');
}


function patchCrateEdges(name, face) {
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
  const carried = payloadLands();
  const held = [];
  for (const name of readdirSync(PATCH_DIRECTORY).filter((entry) => entry.endsWith(PATCH_SUFFIX)).sort()) {
    const face = readJsonText(readFileSync(join(PATCH_DIRECTORY, name), 'utf8'), `[absorbed-sources] patches/${name}`);
    const place = landedPlace(name, face?.landed, projects);
    const files = faceFiles(face, place);
    held.push({ name, face, place, files, carried: carried.includes(name) });
  }
  return held;
}

function payloadLands() {
  if (!existsSync(PAYLOAD_CARD)) return [];
  const lands = readJsonText(readFileSync(PAYLOAD_CARD, 'utf8'), PAYLOAD_CARD)?.lands;
  return Array.isArray(lands) ? lands.filter((name) => typeof name === 'string') : [];
}

function declaredPatchCrates() {
  const held = [];
  for (const { name, face, place, files } of declaredPatchFiles()) {
    if (files.length === 0) continue;
    for (const crate of patchCrateEdges(name, face)) held.push({ name, tree: place.tree, ...crate });
  }
  return held;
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
  if (held === undefined) {
    throw new Error(
      `[absorbed-sources] the mirror of ${project.id} carries no ${name} at its root, and the readers of that name open it off that ` +
        'card alone',
    );
  }
  return name === TREE_PACKAGE_MANIFEST ? rootCardOf(project, readJsonText(held.text, `${project.id}/${name}`)) : held.text;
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

function rootCardText(project) {
  return readFileSync(treeFile(project, 'seed', crateCardOf(project)), 'utf8');
}

export function snapshotSections(project) {
  const declared = declarationOf(project);
  const taken = takenCardsOf(declared);
  const wheres = statedWheres(declared);
  const problem = snapshotReadingProblem(declared);
  if (problem !== null) throw new Error(`[absorbed-sources] ${problem}`);
  const carried = mirrorCards(declared);
  const kept = [];
  for (const where of wheres.sort()) {
    const held = where === snapshotMemberOf(declared)
      ? rootCardText(declared)
      : carried.get(where)?.text ?? null;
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

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

export function directoryOf(where) {
  return where.includes('/') ? where.slice(0, where.lastIndexOf('/')) : '';
}

function statesAWorkspace(at, text) {
  return at !== null && splitLines(text).some((line) => tableHead(line.trim()) === 'workspace');
}

export function independentCrateRoots(project, cards) {
  const product = directoryOf(crateCardOf(project));
  const held = new Map([...cards].map(([where]) => [where, product]));
  if (statesAWorkspace(product, cards.get(crateCardOf(project)) ?? '')) return held;
  for (const [where, text] of cards) {
    if (where === crateCardOf(project)) continue;
    const at = directoryOf(where);
    if (!statesAWorkspace(at, text)) continue;
    if (!excludedFromProduct(project, at, cards)) continue;
    for (const [below, above] of held) {
      if (above === product && inDirectory(directoryOf(below), at)) held.set(below, at);
    }
  }
  return held;
}

function inDirectory(at, root) {
  return (root === '' && at !== '') || (root !== '' && (at === root || at.startsWith(`${root}/`)));
}

function excludedFromProduct(project, at, cards) {
  const root = (cards.get(crateCardOf(project)) ?? '').split(/\r|\n/u);
  const open = root.findIndex((line) => /^\s*exclude\s*=\s*\[/u.test(line));
  if (open === -1) return false;
  const named = at.split('/').filter((part) => part !== '').join('/');
  for (const line of root.slice(open + 1)) {
    if (/^[ \t]*\]/u.test(line)) return false;
    const entry = /^[ \t]*"([^"]*)"/u.exec(line);
    if (entry !== null && entry[1].replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.').join('/') === named) return true;
  }
  return false;
}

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

export function stripManifest(project) {
  const face = declaration().strip;
  if (typeof face !== 'object' || face === null || Array.isArray(face)) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} states no \`strip\` table, so no name states what a take leaves`);
  }
  return { project, root: mirrorRoot(project), [EXCLUDED_CRATES]: excludedCrates(face), [EXCLUDED_FROM_VENDOR]: face[EXCLUDED_FROM_VENDOR] ?? [] };
}

export function hiddenFromWalk(project, name) {
  if (CARRIED_DIRECTORIES.includes(name)) return true;
  return leftByTake(stripManifest(project), name);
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

export const NATIVE_ONLY_EDGES = ['wry = { workspace = true }', 'webview2-com = { workspace = true }'];

export function nativeOnlyCards() {
  return [join('src', 'apps', 'desktop', TREE_MANIFEST)];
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

export function crateMemberEntry(project) {
  return crateDirectoryPath(project);
}

export function memberCard(project) {
  return workspaceRow(project, crateCardOf(project));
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
  const where = join(REPOSITORY_ROOT, ...named.replace(/^\.\//, '').split('/'));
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

export function packageScript() {
  const home = seriesHome();
  const declared = home?.sync?.packageScript;
  const entry = declared?.entry;
  if (typeof entry !== 'string' || entry === '' || entry.startsWith('/') || entry.includes('..')) {
    throw new Error(
      `[absorbed-sources] the project \`${home?.id}\` declares \`sync.packageScript.entry\` as ${JSON.stringify(entry)}, which is no path ` +
        'inside its declared root',
    );
  }
  const profile = declared?.profile;
  if (typeof profile !== 'string' || profile === '') {
    throw new Error(`[absorbed-sources] the project \`${home?.id}\` declares \`sync.packageScript.profile\` as ${JSON.stringify(profile)}`);
  }
  return { project: home, entry: join(mirrorRoot(home), ...treeMember(entry).split('/')), profile };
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

const PAYLOAD_MECHANISM = 'python-payload';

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
  return { ...stated, root: join(payloadFrontendOf(project), ...splitPlace(stated.source)) };
}

export function miniAppId(project) {
  const declaration = readJsonText(readFileSync(PAYLOAD_CARD, 'utf8'), PAYLOAD_CARD);
  if (typeof declaration?.appId !== 'string' || declaration.appId === '') {
    throw new Error(`[absorbed-sources] ${PAYLOAD_CARD} names no \`appId\`, and the app of ${project.id} stands at no directory without one`);
  }
  return declaration.appId;
}

/** The host opens the app of a landed payload as `miniapps_dir/<app id>/meta.json`. */
export function payloadLandingOf(project) {
  if (mechanism(project) !== 'python-payload') return null;
  return join(miniappsDirectory(), miniAppId(project));
}

function splitPlace(place) {
  return place.split('/').filter((part) => part !== '');
}

export function payloadFrontendOf(project) {
  const landing = payloadLandingOf(project);
  return join(landing, ...splitPlace(payloadFrontendRoot(project)));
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

export function rootCardOf(project, card) {
  for (const [key, value] of rootCardSettings()) card[key] = JSON.parse(value);
  for (const key of rootCardMerges()) {
    const stated = card?.[key];
    if (typeof stated !== 'object' || stated === null || Array.isArray(stated)) {
      throw new Error(
        `[absorbed-sources] ${DECLARATION_PATH} merges \`${key}\` into the root card and the card of ${project.id} states it as ` +
          `${JSON.stringify(stated)}, and one card takes the table another states`,
      );
    }
  }
  return `${JSON.stringify(card, null, 2)}\n`;
}

export function rootCardSeed(card) {
  const terminator = readFileSync(treeFile(seriesHome(), 'seed', TREE_PACKAGE_MANIFEST), 'utf8').includes('\r\n') ? '\r\n' : '\n';
  for (const [key, value] of rootCardSettings()) card[key] = JSON.parse(value);
  if (rootCardMerges().length === 0) return `${JSON.stringify(card, null, 2)}${terminator}`;
  return rootCardOf(seriesHome(), card);
}
