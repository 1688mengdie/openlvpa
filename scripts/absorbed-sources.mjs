#!/usr/bin/env node

import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const DECLARATION_PATH = join(REPOSITORY_ROOT, 'scripts', 'absorbed-sources.json');

export const TREE_MANIFEST = 'Cargo.toml';

const PAYLOAD_MECHANISM = 'python-payload';

const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

const ADAPTER_MEMBER = /^\s*name\s*=\s*"([^"]+)"/mu;

const CRATE_CARD = 'Cargo.toml';

const MECHANISMS = Object.freeze(['cargo-workspace', PAYLOAD_MECHANISM]);

const PRODUCT_PLACE = '成品仓';

const WORK_PLACE = '中间区';

const ENTRANCE_KEYS = Object.freeze(['name', 'at', 'script']);

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

/** The one page a built frontend roots at, and the one card a frontend root states its scripts in. */
const PAGE = 'index.html';

const PACKAGE_CARD = 'package.json';

export function readJsonIn(at) {
  const text = readFileSync(at, 'utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${at} is not readable as JSON (${error.message})`);
  }
}

function readStringArray(text, key, sourceName) {
  const lines = text.split('\n');
  const open = new RegExp(`^\\s*${key}\\s*=\\s*\\[`);
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (open.test(lines[i])) {
      start = i + 1;
      break;
    }
  }
  if (start === -1) {
    throw new Error(`${sourceName}: no "${key} = [" array found`);
  }
  const entries = [];
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*\]/.test(line)) {
      return entries;
    }
    const trimmed = (line.endsWith('\r') ? line.slice(0, -1) : line).trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    const match = trimmed.match(/^"([^"]+)"\s*,?$/);
    if (!match) {
      throw new Error(`${sourceName}:${i + 1}: expected a quoted path, found: ${trimmed}`);
    }
    entries.push(match[1]);
  }
  throw new Error(`${sourceName}: "${key}" array is not closed`);
}

export function memberRows() {
  const rows = [];
  for (const project of compiledProjects()) {
    const text = readFileSync(takenCard(project), 'utf8');
    const prefix = relative(mirrorRoot(project), productRoot()).split(sep).join('/');
    for (const entry of readStringArray(text, 'members', `${project.id}/${TREE_MANIFEST}`)) {
      if (entry === '.') continue;
      const member = prefix === '' ? treeMember(entry) : `${prefix}/${treeMember(entry)}`;
      rows.push(member);
    }
  }
  return [...new Set(rows)];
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
    for (const key of ['path', 'command']) {
      const value = root?.[key];
      if (value !== undefined && (typeof value !== 'string' || value === '' || value.startsWith('/') || value.includes('..'))) {
        throw new Error(`[absorbed-sources] the project \`${project?.id}\` names \`sync.frontend\` root ${key} ${JSON.stringify(value)}, which is not a path inside its root`);
      }
    }
    if (!['pnpm-closure', 'own-resolver', 'mini-app-payload'].includes(root.membership)) {
      throw new Error(`[absorbed-sources] the project \`${project?.id}\` names \`sync.frontend\` root ${JSON.stringify(root.path)} with membership ${JSON.stringify(root.membership)}`);
    }
  }
  return roots.map((root) => ({ path: root.path, membership: root.membership, command: root.command, base: root.base }));
}

function payloadFrontendRoot(project) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) return null;
  const held = frontend(project).filter((root) => root.membership === 'mini-app-payload');
  if (held.length !== 1) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` names ${held.length} \`mini-app-payload\` root(s), and one root has one destination`);
  }
  const [one] = held;
  if (typeof one.command !== 'string' || one.command === '') {
    throw new Error(`[absorbed-sources] the project \`${project.id}\` names \`sync.frontend\` root ${JSON.stringify(one.path)}, which states no \`command\`, and the page of it stands built by nothing`);
  }
  return one.path;
}

export function absorbedProjects() {
  const projects = declaration()?.projects;
  if (!Array.isArray(projects) || projects.length === 0) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} declares no projects, so there is no tree to take`);
  }
  const ids = new Set();
  for (const project of projects) {
    for (const key of ['id', 'product', 'url', 'branch']) {
      if (typeof project?.[key] !== 'string' || project[key].length === 0) {
        throw new Error(`[absorbed-sources] a project entry is missing \`${key}\`: ${JSON.stringify(project)}`);
      }
    }
    if (project.product !== '.' && (project.product.startsWith('/') || project.product.startsWith('\\') || isAbsolute(project.product) || segmentsOf(project.product).includes('..') || segmentsOf(project.product).join('/') !== project.product)) {
      throw new Error(`[absorbed-sources] the project \`${project.id}\` names \`product\` as ${JSON.stringify(project.product)}, which is not a path inside the product root`);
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
  const homes = absorbedProjects().filter((project) => project.product === '.' && mechanism(project) === 'cargo-workspace');
  if (homes.length !== 1) {
    throw new Error(`[absorbed-sources] ${homes.length} cargo workspaces stand at the product root, and one root has one root card`);
  }
  return homes[0];
}

/**
 * The crates this repository adds to the product: the name each one is named by, and the directory it stands at below the
 * product root. One card states them once, and a name it states is the name the crate's own card states.
 */
export function adapterCrates() {
  if (!existsSync(ADAPTER_CARD)) {
    throw new Error(`[absorbed-sources] ${ADAPTER_CARD} stands nowhere, and it is the one statement of the crates this product adds`);
  }
  const crates = readJsonIn(ADAPTER_CARD)?.crates;
  if (!Array.isArray(crates) || crates.length === 0) {
    throw new Error(`[absorbed-sources] ${ADAPTER_CARD} names no crate, and every crate it names stands below the tree it is added to`);
  }
  const named = new Set();
  return crates.map((crate) => {
    const name = crate?.name;
    const at = segmentsOf(crate?.at).join('/');
    if (typeof name !== 'string' || name === '' || at === '') {
      throw new Error(`[absorbed-sources] ${ADAPTER_CARD} states ${JSON.stringify(crate)}, and a crate it adds stands stated by a name and a directory`);
    }
    if (named.has(name)) {
      throw new Error(`[absorbed-sources] ${ADAPTER_CARD} names two crates ${name}, so the one that answers to it is no one`);
    }
    named.add(name);
    const card = join(REPOSITORY_ROOT, ...segmentsOf(at), CRATE_CARD);
    const stated = existsSync(card) ? ADAPTER_MEMBER.exec(readFileSync(card, 'utf8'))?.[1] : undefined;
    if (stated !== name) {
      throw new Error(`[absorbed-sources] ${ADAPTER_CARD} names ${name} at ${at}, and ${card} states the package ${JSON.stringify(stated)} there`);
    }
    return { name, at };
  });
}

/** Every crate this repository adds, copied whole into the product at the directory the one card states it at. */
export function landAdapters() {
  const held = [];
  for (const crate of adapterCrates()) {
    const from = join(REPOSITORY_ROOT, ...segmentsOf(crate.at));
    const to = join(productRoot(), ...segmentsOf(crate.at));
    cpSync(from, to, {
      recursive: true,
      filter: (at) => !relative(from, at).split(sep).includes('target'),
    });
    held.push(`${crate.at}:${crate.name}`);
  }
  return held;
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
  return join(productRoot(), ...segmentsOf(project.product));
}

export function segmentsOf(place) {
  return String(place ?? '').replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.');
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

function hiddenFromWalk(where) {
  return segmentsOf(where).some((part) => CARRIED_DIRECTORIES.includes(part));
}

export function landTreeCards() {
  for (const project of absorbedProjects()) {
    const from = takeRoot(project);
    const to = mirrorRoot(project);
    if (!existsSync(from)) {
      throw new Error(`[absorbed-sources] ${from} stands nowhere, and the take of ${project.id} reads every file of it below that place`);
    }
    rmSync(to, { recursive: true, force: true });
    cpSync(from, to, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (at) => at === from || !hiddenFromWalk(relative(from, at).split(sep).join('/')),
    });
  }
}

/** The page root of the tree that carries one, below the place it is built at or below the product it is laid in, and the base the page built there addresses every one of its files at. */
export function frontendRoot(project, base) {
  const held = payloadFrontendRoot(project);
  if (held === null) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` names no \`sync.frontend\` root as \`mini-app-payload\`, so no product of it is built`);
  }
  return { root: join(base(project), ...segmentsOf(held)), path: segmentsOf(held).join('/'), base: frontendBase(project) };
}

/** The base the built page addresses every one of its files at, off the one declaration the project states. */
function frontendBase(project) {
  const held = frontend(project).filter((root) => root.membership === 'mini-app-payload');
  const one = held.length === 1 ? held[0] : {};
  if (typeof one.base !== 'string' || one.base === '') {
    throw new Error(`[absorbed-sources] the project \`${project.id}\` names \`sync.frontend\` root base ${JSON.stringify(one.base)}, and a base is the root the page it builds answers every one of its files at`);
  }
  return one.base;
}

/**
 * The row a page root states its build by, read off the root's own card: the body of the script that builds its page.
 */
export function frontendScript(project) {
  const held = frontend(project).filter((root) => root.membership === 'mini-app-payload');
  const one = held.length === 1 ? held[0] : {};
  const stated = typeof one.command === 'string' ? one.command : '';
  const card = join(frontendRoot(project, takeRoot).root, PACKAGE_CARD);
  const body = readJsonIn(card)?.scripts?.[stated];
  if (stated === '' || typeof body !== 'string' || body === '') {
    throw new Error(`[absorbed-sources] the project \`${project.id}\` names \`sync.frontend\` root with command ${JSON.stringify(stated)}, and ${card} states no such script, so the page of its root stands built by nothing`);
  }
  return { body };
}

/** The page the tree built: the one place the page of this product stands, in the product and nowhere else. */
export function frontendProduct(project) {
  const value = project?.sync?.frontend?.artifact;
  if (typeof value !== 'string' || value === '') {
    throw new Error(`[absorbed-sources] the project \`${project.id}\` names \`sync.frontend.artifact\` as ${JSON.stringify(value)}, and the product of its root is built and read below that root unless that key states the root itself as \`.\``);
  }
  const { root } = frontendRoot(project, mirrorRoot);
  const artifact = join(root, ...segmentsOf(value));
  if (relative(root, artifact).split(sep).includes('..')) {
    throw new Error(`[absorbed-sources] the project \`${project.id}\` names \`sync.frontend.artifact\` as ${JSON.stringify(value)}, which is no path inside its own root ${root}`);
  }
  if (!existsSync(join(artifact, PAGE))) {
    throw new Error(`[absorbed-sources] ${join(artifact, PAGE)} stands nowhere, and the page the host runs is the one the tree built`);
  }
  return { root, artifact };
}
