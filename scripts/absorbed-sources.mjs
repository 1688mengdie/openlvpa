#!/usr/bin/env node

import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { readJsonText, readStringArray, tableHead } from './toml-lines.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const DECLARATION_PATH = join(REPOSITORY_ROOT, 'scripts', 'absorbed-sources.json');

export const TREE_MANIFEST = 'Cargo.toml';

const SERIES_HOME = 'openbitfun';

const PAYLOAD_MECHANISM = 'python-payload';

const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

const MECHANISMS = Object.freeze(['cargo-workspace', PAYLOAD_MECHANISM]);

const PRODUCT_PLACE = '成品仓';

const WORK_PLACE = '中间区';

const ENTRANCE_KEYS = Object.freeze(['name', 'at', 'script']);

const CARRIED_TABLES = /^(?:workspace|workspace\.package|workspace\.dependencies|patch\.crates-io|profile(?:\..+)?)$/u;

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

export function readJsonIn(at) {
  return readJsonText(readFileSync(at, 'utf8'), at);
}

function declaration() {
  if (!existsSync(DECLARATION_PATH)) {
    throw new Error(`[absorbed-sources] the declaration is missing: ${DECLARATION_PATH}`);
  }
  return readJsonIn(DECLARATION_PATH);
}

function frontend(project) {
  const declared = project?.sync?.frontend;
  if (declared === undefined || declared === null) return [];
  const roots = declared.roots;
  if (!Array.isArray(roots) || roots.length === 0) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares \`sync.frontend\` with no root`);
  }
  for (const root of roots) {
    if (typeof root?.path !== 'string' || root.path === '' || root.path.startsWith('/') || root.path.includes('..')) {
      throw new Error(`[absorbed-sources] the project \`${project?.id}\` names \`sync.frontend\` root path ${JSON.stringify(root?.path)}, which is not a path inside its root`);
    }
    if (!['pnpm-closure', 'own-resolver', 'mini-app-payload'].includes(root.membership)) {
      throw new Error(`[absorbed-sources] the project \`${project?.id}\` names \`sync.frontend\` root ${JSON.stringify(root.path)} with membership ${JSON.stringify(root.membership)}`);
    }
  }
  return roots.map((root) => ({ path: root.path, membership: root.membership }));
}

function payloadFrontendRoot(project) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) return null;
  const held = frontend(project).filter((root) => root.membership === 'mini-app-payload');
  if (held.length !== 1) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` names ${held.length} \`mini-app-payload\` root(s), and one root has one destination`);
  }
  return held[0].path;
}

export function absorbedProjects() {
  const projects = declaration()?.projects;
  if (!Array.isArray(projects) || projects.length === 0) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} declares no projects, so there is no tree to take`);
  }
  const ids = new Set();
  for (const project of projects) {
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
    frontend(project);
  }
  return projects;
}

export function mechanism(project) {
  const declared = project?.sync?.mechanism;
  if (!MECHANISMS.includes(declared)) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` declares \`sync.mechanism\` as ${JSON.stringify(declared)}, which is not one of ${MECHANISMS.join(', ')}`,
    );
  }
  return declared;
}

export function compiledProjects() {
  return absorbedProjects().filter((project) => mechanism(project) !== PAYLOAD_MECHANISM);
}

export function seriesHome() {
  const home = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  if (home === undefined) {
    throw new Error(`[absorbed-sources] no project \`${SERIES_HOME}\` is declared, and the mirror of that tree is where the root card stands`);
  }
  return home;
}

function shape() {
  const card = readJsonIn(SHAPE_PATH);
  const places = [...(card?.products ?? []), ...(card?.work ?? [])];
  const entrances = card?.entrances ?? [];
  if (places.length === 0 || entrances.length === 0) {
    throw new Error(`[absorbed-sources] ${SHAPE_PATH} states no place or no entrance, and this chain writes only where it states`);
  }
  const at = places.map((place) => {
    const held = segmentsOf(place?.at);
    if (typeof place?.name !== 'string' || place.name === '' || held.length === 0 || held.includes('..') || !held[0].startsWith('.')) {
      throw new Error(`[absorbed-sources] ${SHAPE_PATH} states ${JSON.stringify(place)}, and a place states a name and a path below one hidden directory of the repository root`);
    }
    return held.join('/');
  });
  for (let i = 0; i < at.length; i += 1) {
    for (let j = i + 1; j < at.length; j += 1) {
      if (at[i].startsWith(`${at[j]}/`) || at[j].startsWith(`${at[i]}/`) || at[i] === at[j]) {
        throw new Error(`[absorbed-sources] ${SHAPE_PATH} states ${at[i]} and ${at[j]}, and one place holds one writer`);
      }
    }
  }
  for (const entrance of entrances) {
    for (const key of ENTRANCE_KEYS) {
      if (typeof entrance?.[key] !== 'string' || entrance[key] === '' || segmentsOf(entrance[key]).includes('..')) {
        throw new Error(`[absorbed-sources] ${SHAPE_PATH} states ${JSON.stringify(entrance)}, and an entrance states a name, where it runs and what it runs`);
      }
    }
  }
  return { places, entrances };
}

function placeAt(name) {
  const { places } = shape();
  const held = places.find((place) => place.name === name);
  if (held === undefined) {
    throw new Error(`[absorbed-sources] ${name} is no place ${SHAPE_PATH} states: ${places.map((place) => place.name).join(', ')}`);
  }
  return held.at;
}

export function entranceOf(name) {
  const { entrances } = shape();
  const held = entrances.find((entrance) => entrance.name === name);
  if (held === undefined) {
    throw new Error(`[absorbed-sources] ${name} is no entrance ${SHAPE_PATH} states: ${entrances.map((entrance) => entrance.name).join(', ')}`);
  }
  return { name: held.name, at: held.at, script: held.script };
}

export function statedPlace(name) {
  return join(REPOSITORY_ROOT, ...segmentsOf(placeAt(name)));
}

export function productRoot() {
  return statedPlace(PRODUCT_PLACE);
}

export function workPath(...segments) {
  return join(statedPlace(WORK_PLACE), ...segments);
}

export function takeRoot(project) {
  return workPath(project.id);
}

export function mirrorRoot(project) {
  return join(productRoot(), project.id);
}

const SOURCES = Object.freeze({ mirror: mirrorRoot });

export function sourceTree(source, id) {
  if (!Object.hasOwn(SOURCES, source)) {
    throw new Error(`[absorbed-sources] \`${String(source)}\` states no root a card is read at, and the one this repository lays is ${Object.keys(SOURCES).join(', ')}`);
  }
  const project = absorbedProjects().find((entry) => entry.id === id);
  if (project === undefined) {
    throw new Error(`[absorbed-sources] no project \`${id}\` is declared, so a ${source} tree is read below none`);
  }
  return SOURCES[source](project);
}

export function segmentsOf(place) {
  return String(place ?? '').replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.');
}

export function rootCardPath() {
  return join(productRoot(), TREE_MANIFEST);
}

export function crateCardOf(project) {
  return TREE_MANIFEST;
}

export function shellCardOf(project) {
  const declared = project?.sync?.shell;
  const entry = typeof declared?.entry === 'string' ? declared.entry : null;
  if (entry === null || entry === '' || entry.startsWith('/') || entry.includes('..')) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares \`sync.shell.entry\` as ${JSON.stringify(declared?.entry)}, which is no path inside its root`);
  }
  return segmentsOf(entry).join('/');
}

function takenCard(project) {
  const card = join(takeRoot(project), TREE_MANIFEST);
  if (!existsSync(card)) {
    throw new Error(`[absorbed-sources] ${card} stands nowhere, and the rows the root card states are read off it`);
  }
  return card;
}

function treeMember(entry) {
  if (typeof entry !== 'string' || entry === '' || entry.startsWith('/') || segmentsOf(entry).includes('..')) {
    throw new Error(`[absorbed-sources] ${JSON.stringify(entry)} climbs above the tree root, and a member stands inside it`);
  }
  return segmentsOf(entry).join('/');
}

export function memberRows() {
  const rows = [];
  for (const project of compiledProjects()) {
    const text = readFileSync(takenCard(project), 'utf8');
    for (const entry of readStringArray(text, 'members', `${project.id}/${TREE_MANIFEST}`)) {
      if (entry === '.') continue;
      rows.push(`"${project.id}/${treeMember(entry)}",`);
    }
  }
  return [...new Set(rows)];
}

function withoutCarriedTables(text) {
  const kept = [];
  let carried = false;
  for (const line of text.split('\n')) {
    const head = tableHead(line.trim());
    if (head !== null) carried = CARRIED_TABLES.test(head);
    if (!carried) kept.push(line);
  }
  return `${kept.join('\n').trimEnd()}\n`;
}

function hiddenFromWalk(where) {
  return segmentsOf(where).some((part) => CARRIED_DIRECTORIES.includes(part));
}

export function landTreeCards() {
  for (const project of absorbedProjects()) {
    const from = takeRoot(project);
    const to = sourceTree('mirror', project.id);
    if (!existsSync(from)) {
      throw new Error(`[absorbed-sources] ${from} stands nowhere, and the take of ${project.id} reads every file of it below that place`);
    }
    rmSync(to, { recursive: true, force: true });
    cpSync(from, to, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (at) => at === from || !hiddenFromWalk(relative(from, at).split(sep).join('/')),
    });
    const card = join(to, TREE_MANIFEST);
    if (existsSync(card)) writeFileSync(card, withoutCarriedTables(readFileSync(card, 'utf8')), 'utf8');
  }
}

function payloadFrontendOf(project) {
  return join(takeRoot(project), ...segmentsOf(payloadFrontendRoot(project)));
}

export function frontendProduct(project) {
  const declared = project?.sync?.frontend;
  const root = payloadFrontendRoot(project);
  if (root === null) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` names no \`sync.frontend\` root as \`mini-app-payload\`, so no product of it is built`);
  }
  const stated = {};
  for (const key of ['source', 'artifact', 'command']) {
    const value = declared?.[key];
    if (typeof value !== 'string' || value === '') {
      throw new Error(`[absorbed-sources] the project \`${project.id}\` names \`sync.frontend.${key}\` as ${JSON.stringify(value)}, and the product of its root is built and read below that root unless that key states the root itself as \`.\``);
    }
    stated[key] = segmentsOf(value).join('/');
  }
  return { ...stated, root: join(payloadFrontendOf(project), ...segmentsOf(stated.source)) };
}
