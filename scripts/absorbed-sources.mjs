#!/usr/bin/env node

import { cpSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOSITORY_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : dirname(dirname(fileURLToPath(import.meta.url)));

const DECLARATION_PATH = join(REPOSITORY_ROOT, 'scripts', 'absorbed-sources.json');

const PAYLOAD_MECHANISM = 'python-payload';

const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

const SEAMS_PLACE = join(REPOSITORY_ROOT, 'crates', 'seams');

const PRODUCT_PLACE = '成品仓';

const WORK_PLACE = '中间区';

export const CARRIED_DIRECTORIES = ['.git', 'node_modules', '__pycache__', '.venv'];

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

function crateCard(dir) {
  const at = join(SEAMS_PLACE, dir, 'Cargo.toml');
  const lines = readFileSync(at, 'utf8').split(/\r?\n/u);
  let section = '';
  let name;
  for (const line of lines) {
    const header = /^\[([^\]]+)\]/u.exec(line.trim());
    if (header !== null) {
      section = header[1].trim();
      if (section === 'workspace') return null;
      continue;
    }
    const declared = /^name\s*=\s*"([^"]+)"/u.exec(line.trim());
    if (section === 'package' && declared !== null) name = declared[1];
  }
  return name === undefined ? null : { name, at: `crates/seams/${dir}` };
}

export function adapterCrates() {
  return readdirSync(SEAMS_PLACE, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => crateCard(entry.name))
    .filter((crate) => crate !== null);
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
  return parts.some((part) => CARRIED_DIRECTORIES.includes(part));
}

export function miniappBundlePlace(id) {
  return join(productRoot(), 'resources', 'miniapps', id);
}

export function builtinAssetPlace(id) {
  return join(
    productRoot(),
    ...segmentsOf('src/crates/contracts/product-domains/src/miniapp/builtin/assets'),
    id,
  );
}

export function payloadLanding(project) {
  return join(miniappBundlePlace(project.id), 'backend');
}

export function landPayload(served, project) {
  const bundle = payloadLanding(project);
  mkdirSync(bundle, { recursive: true });
  cpSync(served, bundle, {
    recursive: true,
    dereference: true,
    filter: (at) => at === served || !hiddenFromWalk(relative(served, at).split(sep).join('/')),
  });
  return bundle;
}

export function landTreeCards() {
  for (const project of compiledProjects()) {
    const from = takeRoot(project);
    const to = mirrorRoot(project);
    cpSync(from, to, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (at) => at === from || !hiddenFromWalk(relative(from, at).split(sep).join('/')),
    });
  }
}

