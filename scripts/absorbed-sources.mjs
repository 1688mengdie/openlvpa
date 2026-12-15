#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const DECLARATION_PATH = join(REPOSITORY_ROOT, 'scripts', 'absorbed-sources.json');

export const TREE_MANIFEST = 'Cargo.toml';

const PAYLOAD_MECHANISM = 'python-payload';

const BACKEND_KEYS = Object.freeze(['root', 'entry', 'requirements', 'served']);

const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

const CRATE_CARD = 'Cargo.toml';

const MECHANISMS = Object.freeze(['cargo-workspace', PAYLOAD_MECHANISM]);

const PRODUCT_PLACE = '成品仓';

const WORK_PLACE = '中间区';

const ENTRANCE_KEYS = Object.freeze(['name']);

const REWRITE_TOOLING = ['crates', 'seams', 'rewrite'];

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

const MINIAPP_META_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-meta.json');

const MINIAPP_UI_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-ui.js');

const MINIAPP_WORDINGS_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-wordings.json');

const MINIAPP_INDEX_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-index.html');

const MINIAPP_STYLE_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-style.css');

const MINIAPP_WORKER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-worker.js');

export function readJsonIn(at) {
  const text = readFileSync(at, 'utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${at} is not readable as JSON (${error.message})`);
  }
}

function declaration() {
  if (!existsSync(DECLARATION_PATH)) {
    throw new Error(`[absorbed-sources] the declaration is missing: ${DECLARATION_PATH}`);
  }
  return readJsonIn(DECLARATION_PATH);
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
    if (
      project.product !== '.' &&
      (project.product.startsWith('/') ||
        project.product.startsWith('\\') ||
        isAbsolute(project.product) ||
        segmentsOf(project.product).includes('..') ||
        segmentsOf(project.product).join('/') !== project.product)
    ) {
      throw new Error(`[absorbed-sources] the project \`${project.id}\` names \`product\` as ${JSON.stringify(project.product)}, which is not a path inside the product root`);
    }
    if (ids.has(project.id)) {
      throw new Error(`[absorbed-sources] two projects declare the id \`${project.id}\`, so a take cannot be addressed to one of them`);
    }
    ids.add(project.id);
    mechanism(project);
    if (mechanism(project) === PAYLOAD_MECHANISM) backend(project);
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

export function backend(project) {
  for (const key of BACKEND_KEYS) {
    const stated = project?.sync?.backend?.[key];
    if (typeof stated !== 'string' || stated.length === 0) {
      throw new Error(`[absorbed-sources] the project \`${project?.id}\` states \`sync.backend.${key}\` as ${JSON.stringify(stated)}, and the payload states where its program is read`);
    }
  }
  return project.sync.backend;
}

export function payloadProject(projects, id) {
  const held = projects.find((project) => project.id === id);
  if (held === undefined) {
    throw new Error(`[absorbed-sources] no absorbed tree is declared under the id ${JSON.stringify(id)}, so no payload stands stated`);
  }
  if (mechanism(held) !== PAYLOAD_MECHANISM) {
    throw new Error(`[absorbed-sources] the project \`${held.id}\` declares \`sync.mechanism\` as ${JSON.stringify(held.sync.mechanism)}, which carries no payload`);
  }
  return held;
}

export function seriesHome() {
  const homes = absorbedProjects().filter((project) => project.product === '.' && mechanism(project) === 'cargo-workspace');
  if (homes.length !== 1) {
    throw new Error(`[absorbed-sources] ${homes.length} cargo workspaces stand at the product root, and one root has one root card`);
  }
  return homes[0];
}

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
    return { name, at };
  });
}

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
        throw new Error(`[absorbed-sources] ${SHAPE_PATH} states ${JSON.stringify(entrance)}, and an entrance states its name`);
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
  return { name: held.name };
}

export function shapeEntrances() {
  return shape().entrances.map((entrance) => ({ name: entrance.name }));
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

function hiddenFromWalk(where) {
  const parts = segmentsOf(where);
  return (
    parts.some((part) => CARRIED_DIRECTORIES.includes(part)) ||
    parts.join('/') === REWRITE_TOOLING.join('/') ||
    parts.join('/').startsWith(`${REWRITE_TOOLING.join('/')}/`)
  );
}

export function miniappDir(project) {
  return join(productRoot(), ...segmentsOf(project.product));
}

export function miniappSourceFiles() {
  return [
    ['index.html', MINIAPP_INDEX_CARD],
    ['style.css', MINIAPP_STYLE_CARD],
    ['ui.js', MINIAPP_UI_CARD],
    ['worker.js', MINIAPP_WORKER_CARD],
  ];
}

export function landMiniApp(project) {
  const at = miniappDir(project);
  mkdirSync(join(at, 'source'), { recursive: true });
  cpSync(MINIAPP_META_CARD, join(at, 'meta.json'));
  cpSync(MINIAPP_WORDINGS_CARD, join(at, 'source', 'wordings.json'));
  for (const [name, card] of miniappSourceFiles()) {
    cpSync(card, join(at, 'source', name));
  }
  writeFileSync(
    join(at, 'package.json'),
    `${JSON.stringify({ name: `miniapp-${project.id}`, private: true, dependencies: {} }, null, 2)}\n`,
  );
  writeFileSync(join(at, 'storage.json'), '{}\n');
  return at;
}

export function payloadPlace() {
  return workPath('openalgo-payload');
}

export function miniappBundlePlace(id) {
  return join(productRoot(), 'resources', 'miniapps', id);
}

export function landPayload(payload, project) {
  const at = landMiniApp(project);
  cpSync(payload, at, { recursive: true, dereference: true });
  const bundle = miniappBundlePlace(project.id);
  rmSync(bundle, { recursive: true, force: true });
  cpSync(payload, bundle, { recursive: true, dereference: true });
  return at;
}

export function landTreeCards() {
  for (const project of compiledProjects()) {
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
  for (const project of absorbedProjects().filter((held) => mechanism(held) === PAYLOAD_MECHANISM)) {
    rmSync(mirrorRoot(project), { recursive: true, force: true });
    rmSync(miniappBundlePlace(project.id), { recursive: true, force: true });
  }
}

