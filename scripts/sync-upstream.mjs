#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT, pnpmEnvironment, run } from './target-dir.mjs';
import {
  TREE_MANIFEST,
  absorbedProjects,
  anchorsOneAt,
  carriedPatchEdges,
  declaredPatchFiles,
  faceFiles,
  mechanism,
  midwayPlaces,
  mirrorRoot,
  seedAt,
  seriesHome,
  statedPlace,
  takeRoot,
  userRoot,
  wordsLanding,
} from './absorbed-sources.mjs';
import { rootTableOf, syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildWrapper, cratesLock } from './install-rustc-wrapper.mjs';
import { wrapperBinary, wrapperCard } from './build-environment.mjs';
import { payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { tableOf, tableText } from '../crates/seams/openalgo-words/table.mjs';
import { noticeText } from './notice.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';

const CARRIED_TABLES = [
  { table: 'workspace.package', head: /^\s*\[workspace\.package\]/u },
  { table: 'workspace.dependencies', head: /^\s*\[workspace\.dependencies[.\]]/u },
  { table: 'patch.crates-io', head: /^\s*\[patch\.crates-io[.\]]/u },
  { table: 'profile', head: /^\s*\[profile[.\]]/u },
];

/**
 * The notice every copy of this product carries: each tree it names stands where the declaration states it, so a notice
 * that names a place of its own is no notice of this product, and this one stops before it takes anything.
 */
function notice() {
  const stated = readFileSync(join(REPOSITORY_ROOT, 'NOTICE'), 'utf8');
  const carried = noticeText();
  if (stated !== carried) {
    throw new Error(`[sync-upstream] NOTICE names the trees this product stands on, and it states none of the ${absorbedProjects().length} tree(s) the declaration carries`);
  }
}

function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    rmSync(at, { recursive: true, force: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
  console.log(`[sync-upstream] take: ${projects.map((project) => project.id).join(', ')} stand taken`);
}

function payload(projects) {
  const declared = payloadDeclaration();
  const project = payloadProject(projects, declared);
  for (const { id, at } of syncOpenAlgoFrontend(project, hostEnvironment())) {
    console.log(`[sync-upstream] payload: ${id} stands landed, and the bundle the host embeds stands at ${relative(REPOSITORY_ROOT, at)}`);
  }
}

/**
 * The one directory the host reads its user data below, which is the place this chain states: the host resolves
 * `get_user_config_root()` from the environment the build carries, and the payload is released where the host reads it.
 */
function hostEnvironment() {
  return { OPENBITFUN_USER_ROOT: userRoot() };
}

export async function compose(projects, environment) {
  notice();
  take(projects, environment);
  syncAbsorbedMembers();
  patches();
  payload(projects);
  buildWrapper(environment);
  wrapperCard();
  cratesLock(environment);
  console.log(`[sync-upstream] wrapper: ${wrapperBinary()} is the one RUSTC_WRAPPER the environment carries, and ${relative(REPOSITORY_ROOT, wrapperCard())} is the same value for the builds that read a card`);
  fronts(projects, environment);
}

function patchOne(name, place, site, face) {
  const at = join(mirrorRoot({ id: place.tree }), ...site.file.split('/'));
  if (site.rows !== undefined) {
    if (!existsSync(at)) {
      throw new Error(`[sync-upstream] patches/${name} states the rows ${place.tree}/${site.file} carries, and no file the take laid stands there`);
    }
    writeFileSync(at, restateRows(readFileSync(at, 'utf8'), site), 'utf8');
    return;
  }
  if (site.name === undefined) {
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
  const sites = faceFiles(face, place).filter((entry) => entry.name !== undefined);
  const text = readFileSync(at, 'utf8').replace(/\r\n/gu, '\n');
  const landed = anchorsOneAt(name, { ...site, anchors: sites }, text);
  if (landed.text !== text) writeFileSync(at, landed.text, 'utf8');
}

/**
 * A card that states a list of what it carries, with this repository's own rows appended: the rows stand once in a card
 * read at compile time, and a second landing of the same list stands nowhere. The seed file states the rows whole, and the
 * list they stand in is the first one the card states, so the rows take that list's place.
 */
function restateRows(text, { rows }) {
  const open = text.indexOf(' = &[');
  if (open === -1) {
    throw new Error(`[sync-upstream] ${rows} states the rows a card carries, and the card the take laid opens no such list`);
  }
  const listed = seedAt({ file: rows });
  const body = listed
    .trim()
    .replace(/^&\[/u, '')
    .replace(/^\[/u, '')
    .replace(/\]$/u, '')
    .trim();
  return `${text.slice(0, open)} = &[\n${body}\n];\n${text.slice(text.indexOf('];', open) + 2).replace(/^\n/u, '')}`;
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
 * A declaration that hands a tree its words states the files they stand in, written whole from the seed's own data once
 * every site of the tree states them.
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
  words();
  console.log(`[sync-upstream] patches: ${declared.length} declaration(s) stand laid, and the root card carries the tables they add to`);
}

/**
 * The words of the tree a declaration hands over, written where a view of it reads them: the table every row the seed
 * states, the key type that names a row, and the reader over both, in the one module a view imports. The words stand in
 * the seed as data, so a view reads Chinese the moment the product is made and nothing is left to fill in.
 */
function words() {
  const landing = wordsLanding();
  const rows = tableOf(join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-words', 'zh'));
  writeFileSync(landing.module, tableText(rows), 'utf8');
  console.log(`[sync-upstream] words: ${rows.size} word(s) stand in ${relative(REPOSITORY_ROOT, landing.module)}`);
}

function fronts(projects, environment) {
  for (const project of projects) {
    if (mechanism(project) === 'python-payload') continue;
    const held = pnpmEnvironment(environment);
    run(process.execPath, [pnpmEntry(held), 'install', '--ignore-scripts', `--dir=${mirrorRoot(project)}`], mirrorRoot(project), held);
  }
}

export function dissolve() {
  const product = statedPlace('成品仓');
  const gone = midwayPlaces().filter(({ at }) => at !== product && !at.startsWith(`${product}${sep}`));
  for (const { at } of gone) rmSync(at, { recursive: true, force: true });
  console.log(`[sync-upstream] 消融: ${gone.map(({ name }) => name).join(', ')} leave the working root`);
}
