#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOSITORY_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : dirname(dirname(fileURLToPath(import.meta.url)));

const DECLARATION_PATH = join(REPOSITORY_ROOT, 'scripts', 'absorbed-sources.json');

const SERIES_MECHANISM = 'cargo-workspace';

const PAYLOAD_MECHANISM = 'python-payload';

const PAYLOAD_SERVED = '.';

const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

const SEAMS_PLACE = join(REPOSITORY_ROOT, 'crates', 'seams');

const BUILTIN_ASSETS_PLACE = [
  'src',
  'crates',
  'contracts',
  'product-domains',
  'src',
  'miniapp',
  'builtin',
  'assets',
];

const SEED_BUILTIN_ASSETS = ['crates', 'seams', 'edge', 'assets', 'openalgo'];

const PRODUCT_PLACE = '成品仓';

const WORK_PLACE = '中间区';

export const DOWNLOADS_ID = 'downloads';

export const CARRIED_DIRECTORIES = ['.git', '.github', 'node_modules', '__pycache__', '.venv'];

const TEST_ONLY_DIRECTORIES = ['__tests__', 'fixtures'];

const PAYLOAD_DROPPED_DIRECTORIES = ['.claude', 'audit', 'docs', 'download', 'tmp'];

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$|_tests\.rs$|\.test\.(py|ps1)$|^Dockerfile$/u;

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
  return project?.product === '.' ? SERIES_MECHANISM : PAYLOAD_MECHANISM;
}

export function compiledProjects() {
  return absorbedProjects().filter((project) => mechanism(project) === SERIES_MECHANISM);
}

export function backend(project) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) {
    throw new Error(`\`${project?.id}\` stands as no payload tree`);
  }
  return { served: PAYLOAD_SERVED };
}

export function payloadProject(projects, id) {
  const project = projects.find((held) => held.id === id);
  if (project === undefined) throw new Error(`no payload project \`${id}\` stands in the declaration`);
  return project;
}

export function seriesHome() {
  return absorbedProjects().find((project) => project.product === '.');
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
    layFresh(from, to, {
      verbatimSymlinks: true,
      filter: (at) => !hiddenFromWalk(relative(from, at)) && !relative(from, at).replace(/\\/gu, '/').startsWith('assets/openalgo'),
    });
    held.push(`${crate.at}:${crate.name}`);
  }
  layFresh(join(REPOSITORY_ROOT, ...SEED_BUILTIN_ASSETS), join(productRoot(), ...BUILTIN_ASSETS_PLACE, 'openalgo'));
  held.push(`${BUILTIN_ASSETS_PLACE.join('/')}/openalgo`);
  return held;
}

function shape() {
  const card = readJsonIn(SHAPE_PATH);
  return [...(card?.products ?? []), ...(card?.work ?? [])];
}

function placeAt(name) {
  const place = shape().find((held) => held.name === name);
  if (place === undefined) throw new Error(`no place \`${name}\` stands in the chain card`);
  return place.at;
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

export function seamRoot() {
  return mirrorRoot(seriesHome());
}

function hiddenFromWalk(where, dropped = []) {
  const parts = segmentsOf(where);
  if (parts.some((part) => part === 'tests' || CARRIED_DIRECTORIES.includes(part))) return true;
  if (parts.some((part) => TEST_ONLY_DIRECTORIES.includes(part))) return true;
  if (parts.some((part) => dropped.includes(part))) return true;
  return TEST_FILE.test(parts[parts.length - 1] ?? '');
}

export function layFresh(from, to, options) {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, {
    recursive: true,
    filter: (at) => at === from || !hiddenFromWalk(relative(from, at)),
    ...options,
  });
}

export function miniappBundlePlace(id) {
  return join(productRoot(), 'resources', 'miniapps', id);
}

export function payloadLanding(project) {
  return join(miniappBundlePlace(project.id), 'backend');
}

export function landPayload(served, project) {
  const bundle = payloadLanding(project);
  layFresh(served, bundle, {
    dereference: true,
    filter: (at) => at === served || !hiddenFromWalk(relative(served, at), PAYLOAD_DROPPED_DIRECTORIES),
  });
  return bundle;
}

export function landTreeCards() {
  for (const project of compiledProjects()) {
    const from = takeRoot(project);
    const to = mirrorRoot(project);
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from, { withFileTypes: true })) {
      if (hiddenFromWalk(entry.name)) continue;
      layFresh(join(from, entry.name), join(to, entry.name), { verbatimSymlinks: true });
    }
  }
}

