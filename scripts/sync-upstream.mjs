#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT, pnpmEnvironment, run } from './target-dir.mjs';
import {
  TREE_MANIFEST,
  anchorsOneAt,
  carriedPatchEdges,
  declaredPatchFiles,
  faceFiles,
  mechanism,
  midwayPlaces,
  mirrorRoot,
  payloadLandingOf,
  seedAt,
  seriesHome,
  takeRoot,
  writesWholeFiles,
  writtenPlaceOf,
  writtenProducts,
} from './absorbed-sources.mjs';
import { rootTableOf, syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildWrapper, cratesLock } from './install-rustc-wrapper.mjs';
import { wrapperBinary, wrapperCard } from './build-environment.mjs';
import { buildMiniApp, payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { carriedResources } from '../crates/seams/openbitfun-miniapp/carried-resources.mjs';
import { snapshotPython } from '../crates/wiring/python-runtime.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';

const CARRIED_ROOT = 'resources';

const CARRIED_TABLES = [
  { table: 'workspace.package', head: /^\s*\[workspace\.package\]/u },
  { table: 'workspace.dependencies', head: /^\s*\[workspace\.dependencies[.\]]/u },
  { table: 'patch.crates-io', head: /^\s*\[patch\.crates-io[.\]]/u },
  { table: 'profile', head: /^\s*\[profile[.\]]/u },
];

function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    rmSync(at, { recursive: true, force: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
  console.log(`[sync-upstream] take: ${projects.map((project) => project.id).join(', ')} stand taken`);
}

function release(project, target) {
  return syncOpenAlgoFrontend(project, target);
}

function payload(projects, environment) {
  const declared = payloadDeclaration();
  const project = payloadProject(projects, declared);
  const product = buildMiniApp(project, declared, environment);
  for (const held of release(project, payloadLandingOf(project))) {
    console.log(`[sync-upstream] payload: ${held.id} stands released from the product at ${product} into ${held.target}`);
  }
  landCarried(project, declared);
}

export async function compose(projects, environment) {
  take(projects, environment);
  syncAbsorbedMembers();
  patches();
  payload(projects, environment);
  buildWrapper(environment);
  wrapperCard();
  cratesLock(environment);
  console.log(`[sync-upstream] wrapper: ${wrapperBinary()} is the one RUSTC_WRAPPER the environment carries, and ${relative(REPOSITORY_ROOT, wrapperCard())} is the same value for the builds that read a card`);
  fronts(projects, environment);
}

function patchOne(name, place, site, face) {
  const at = join(mirrorRoot({ id: place.tree }), ...site.file.split('/'));
  if (writesWholeFiles(face)) {
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, seedAt(site.writes), 'utf8');
    return;
  }
  if (!existsSync(at)) {
    throw new Error(
      `[sync-upstream] patches/${name} lands on ${place.tree}/${site.file}, and no file the take laid stands there: a declaration lands whole ` +
        'or not at all, so a site that stands nowhere is an anchor read off no tree',
    );
  }
  const source = readFileSync(at, 'utf8').replace(/\r\n/gu, '\n');
  const landed = anchorsOneAt(name, { ...site, tree: place.tree }, source);
  if (landed.text !== source) writeFileSync(at, landed.text, 'utf8');
}

/** One table of the root card, replaced whole by the rows the trees state under it. */
function restated(text, { table, head }, rows) {
  const lines = text.split('\n');
  const first = lines.findIndex((line) => head.test(line));
  if (first === -1) {
    throw new Error(`[sync-upstream] the root card carries no \`[${table}]\`, and the rows the trees state stand under that one head`);
  }
  const close = lines.findIndex((line, at) => at > first && /^\s*\[/u.test(line));
  const kept = table === 'profile' ? [] : [lines[first]];
  return [...lines.slice(0, first), ...kept, ...rows, ...lines.slice(close === -1 ? lines.length : close)].join('\n');
}

/**
 * Every declaration laid where it names, then the tables the root card carries from the trees restated in one place;
 * a crate a declaration brings stands as a row of the dependency table, the one reach every crate of the workspace reads.
 */
function patches() {
  const declared = declaredPatchFiles();
  const crates = new Map();
  for (const { name, place, face } of declared) {
    for (const site of faceFiles(face, place)) patchOne(name, place, site, face);
    for (const crate of Array.isArray(face?.crates) ? face.crates : []) crates.set(crate.key, crate);
  }
  const root = join(mirrorRoot(seriesHome()), TREE_MANIFEST);
  for (const carried of CARRIED_TABLES) {
    const rows = rootTableOf(carried.table);
    if (rows.length === 0) continue;
    const text = restated(readFileSync(root, 'utf8'), carried, rows);
    writeFileSync(root, carried.table === 'workspace.dependencies' ? carriedPatchEdges(TREE_MANIFEST, text, [...crates.values()]) : text, 'utf8');
  }
  console.log(`[sync-upstream] patches: ${declared.length} declaration(s) stand laid, and the root card carries the tables they add to`);
}

function fronts(projects, environment) {
  for (const project of projects) {
    if (mechanism(project) === 'python-payload') continue;
    const held = pnpmEnvironment(environment);
    run(process.execPath, [pnpmEntry(held), 'install', '--ignore-scripts', `--dir=${mirrorRoot(project)}`], mirrorRoot(project), held);
  }
}

function release(project, target) {
  return syncOpenAlgoFrontend(project, target);
}

function payload(projects, environment) {
  const declared = payloadDeclaration();
  const project = payloadProject(projects, declared);
  const product = buildMiniApp(project, declared, environment);
  for (const held of release(project, payloadLandingOf(project))) {
    console.log(`[sync-upstream] payload: ${held.id} stands released from the product at ${product} into ${held.target}`);
  }
  landCarried(project, declared);
}

/**
 * What one package carries beside its executable, laid at the root the host reads it back from: the app where
 * `PathManager::miniapps_dir` opens one, and the python the payload's closure runs on below the component root
 * `ManagedRuntimeResolver` reads. That root is the executable's `resources/<data namespace>`, the one place the release
 * writes and `packaged_resource_root` looks.
 */
function resourcePlace(carried) {
  const registry = join(mirrorRoot(seriesHome()), 'src', 'crates', 'contracts', 'core-types', 'src', 'product_identity.rs');
  const text = readFileSync(registry, 'utf8');
  const held = /pub const fn data_namespace\(\)\s*->\s*&'static str\s*\{\s*match option_env!"OPENBITFUN_DATA_NAMESPACE"\s*\{\s*Some\(value\) => value,\s*None => "([^"]+)"/u.exec(text);
  if (held === null) {
    throw new Error(`[sync-upstream] ${registry} states no data namespace, and the place a package carries its resources at is the place that registry names`);
  }
  return join(carried, held[1]);
}

function landCarried(project, declared) {
  carriedResources({
    resourceRoot: resourcePlace(join(mirrorRoot(seriesHome()), 'src', 'apps', 'desktop', CARRIED_ROOT)),
    python: snapshotPython(declared.python),
    landing: payloadLandingOf(project),
  });
}

export async function compose(projects, environment) {
  take(projects, environment);
  syncAbsorbedMembers();
  patches();
  payload(projects, environment);
  buildWrapper(environment);
  wrapperCard();
  cratesLock(environment);
  console.log(`[sync-upstream] wrapper: ${wrapperBinary()} is the one RUSTC_WRAPPER the environment carries, and ${relative(REPOSITORY_ROOT, wrapperCard())} is the same value for the builds that read a card`);
  fronts(projects, environment);
}

export function dissolve() {
  const products = writtenProducts();
  const inside = (at) => products.some(({ name }) => {
    const root = writtenPlaceOf(name);
    return at === root || at.startsWith(`${root}${sep}`);
  });
  const gone = midwayPlaces()
    .map(({ name }) => ({ name, at: writtenPlaceOf(name) }))
    .filter(({ at }) => !inside(at))
    .sort((left, right) => right.at.length - left.at.length || (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  for (const { at } of gone) rmSync(at, { recursive: true, force: true });
  console.log(`[sync-upstream] 消融: ${gone.map(({ name }) => name).join(', ')} leave the working root`);
}
