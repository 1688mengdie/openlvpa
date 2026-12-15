#!/usr/bin/env node

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const DECLARATION_PATH = join(REPOSITORY_ROOT, 'scripts', 'absorbed-sources.json');

export const TREE_MANIFEST = 'Cargo.toml';

const PAYLOAD_MECHANISM = 'python-payload';

const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

const PRODUCT_PLACE = '成品仓';

const WORK_PLACE = '中间区';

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
  return readJsonIn(DECLARATION_PATH);
}

export function absorbedProjects() {
  return declaration()?.projects;
}

export function mechanism(project) {
  return project?.sync?.mechanism;
}

export function compiledProjects() {
  return absorbedProjects().filter((project) => mechanism(project) !== PAYLOAD_MECHANISM);
}

export function backend(project) {
  return project.sync.backend;
}

export function payloadProject(projects, id) {
  const project = projects.find((held) => held.id === id);
  if (project === undefined) throw new Error(`no payload project \`${id}\` stands in the declaration`);
  return project;
}

export function seriesHome() {
  return absorbedProjects().find((project) => project.product === '.' && mechanism(project) === 'cargo-workspace');
}

export function adapterCrates() {
  return readJsonIn(ADAPTER_CARD).crates.map((crate) => ({ name: crate?.name, at: segmentsOf(crate?.at).join('/') }));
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
  return { places: [...(card?.products ?? []), ...(card?.work ?? [])], entrances: card?.entrances ?? [] };
}

function placeAt(name) {
  const place = shape().places.find((held) => held.name === name);
  if (place === undefined) throw new Error(`no place \`${name}\` stands in the chain card`);
  return place.at;
}

export function entranceOf(name) {
  const entrance = shape().entrances.find((held) => held.name === name);
  if (entrance === undefined) throw new Error(`no entrance \`${name}\` stands in the chain card`);
  return entrance;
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
  return mirrorRoot(project);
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

