#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT, pnpmEnvironment, run } from './target-dir.mjs';
import {
  TREE_MANIFEST,
  anchorsOneAt,
  carriedPatchEdges,
  declaredPatchFiles,
  faceFiles,
  hiddenFromWalk,
  mechanism,
  midwayPlaces,
  mirrorRoot,
  payloadLandingOf,
  seedAt,
  seriesHome,
  takeRoot,
  writtenPlaceOf,
  writtenProducts,
} from './absorbed-sources.mjs';
import { rootTableOf, syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildWrapper, cratesLock } from './install-rustc-wrapper.mjs';
import { wrapperBinary, wrapperCard } from './build-environment.mjs';
import { buildMiniApp, payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';

const CARRIED_TABLES = [
  { table: 'workspace.package', head: /^\s*\[workspace\.package\]/u },
  { table: 'workspace.dependencies', head: /^\s*\[workspace\.dependencies[.\]]/u },
  { table: 'patch.crates-io', head: /^\s*\[patch\.crates-io[.\]]/u },
  { table: 'profile', head: /^\s*\[profile[.\]]/u },
];

/** The take: each tree cloned at the branch the declaration names, into the one place the chain gives it. */
export function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    rmSync(at, { recursive: true, force: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
}

function landPayload(project) {
  const to = payloadLandingOf(project);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(dirname(to), { recursive: true });
  cpSync(takeRoot(project), to, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (at) => at === takeRoot(project) || !hiddenFromWalk(relative(takeRoot(project), at).split(sep).join('/')),
  });
}

function patchOne(name, place, site) {
  const at = join(mirrorRoot({ id: place.tree }), ...site.file.split('/'));
  if (site.writes !== undefined && site.anchors === undefined && site.removes === undefined) {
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
    for (const site of faceFiles(face, place)) patchOne(name, place, site);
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

function payload(projects, environment) {
  const declared = payloadDeclaration();
  const project = payloadProject(projects, declared);
  const product = buildMiniApp(project, declared, environment);
  for (const held of syncOpenAlgoFrontend(projects)) {
    console.log(`[sync-upstream] payload: ${held.id} stands landed at ${held.target} from the product at ${product}`);
  }
  console.log(`[sync-upstream] payload: the MiniApp of ${project.id} stands at ${payloadLandingOf(project)}`);
}

/** @returns {Promise<void>} */
export async function compose(projects, environment) {
  take(projects, environment);
  for (const project of projects) if (mechanism(project) === 'python-payload') landPayload(project);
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
