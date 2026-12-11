#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { REPOSITORY_ROOT, pnpmEnvironment, run } from './target-dir.mjs';
import {
  TREE_MANIFEST,
  absorbedProjects,
  declaredSeams,
  faceFiles,
  mechanism,
  mirrorRoot,
  seedAt,
  seriesHome,
  seamEdges,
  takeRoot,
  userRoot,
} from './absorbed-sources.mjs';
import { rootTableOf, syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildWrapper, cratesLock } from './install-rustc-wrapper.mjs';
import { wrapperBinary, wrapperCard } from './build-environment.mjs';
import { payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { noticeText } from './notice.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';

const CARRIED_TABLES = [
  { table: 'workspace.package', head: /^\s*\[workspace\.package\]/u },
  { table: 'workspace.dependencies', head: /^\s*\[workspace\.dependencies[.\]]/u },
  { table: 'patch.crates-io', head: /^\s*\[patch\.crates-io[.\]]/u },
  { table: 'profile', head: /^\s*\[profile[.\]]/u },
];

/** The one card the seam crates land through rows of: the crate the two providers are read at, which is where a seam crate is read. */
const SEAM_CARRIER = 'third_party/agent-sdk/src/crates/providers/Cargo.toml';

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

function payload(projects, environment) {
  const declared = payloadDeclaration();
  const project = payloadProject(projects, declared);
  const laid = (view, site, text) => {
    const at = join(mirrorRoot({ id: view.tree }), ...site.file.split('/'));
    return existsSync(at) ? readFileSync(at, 'utf8') : text;
  };
  for (const { id, at } of syncOpenAlgoFrontend(project, environment, laid)) {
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
  seams();
  buildWrapper(environment);
  wrapperCard();
  cratesLock(environment);
  console.log(`[sync-upstream] wrapper: ${wrapperBinary()} is the one RUSTC_WRAPPER the environment carries, and ${relative(REPOSITORY_ROOT, wrapperCard())} is the same value for the builds that read a card`);
  fronts(projects, environment);
  payload(projects, hostEnvironment());
}

/** One site of a declaration laid where it states: the text the seed states at that file, made stand. */
function seamSite(place, site) {
  const at = join(mirrorRoot({ id: place.tree }), ...site.file.split('/'));
  if (site.rows !== undefined) {
    if (!existsSync(at)) {
      throw new Error(`[sync-upstream] ${place.landed} states the rows ${place.tree}/${site.file} carries, and no file the take laid stands there`);
    }
    writeFileSync(at, restateRows(readFileSync(at, 'utf8'), site), 'utf8');
    return;
  }
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, seedAt(site.writes), 'utf8');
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
 * Every declaration laid where it names, then the tables the root card carries from the trees restated in one place; a
 * crate a declaration brings stands as a row of the dependency table, the one reach every crate of the workspace reads.
 */
function seams() {
  const declared = declaredSeams();
  const crates = new Map();
  for (const { place, face } of declared) {
    for (const site of faceFiles(face, place)) seamSite(place, site);
    for (const crate of Array.isArray(face?.crates) ? face.crates : []) crates.set(crate.key, crate);
  }
  const root = join(mirrorRoot(seriesHome()), TREE_MANIFEST);
  for (const carried of CARRIED_TABLES) {
    const rows = rootTableOf(carried.table);
    if (rows.length === 0) continue;
    let text = restated(readFileSync(root, 'utf8'), carried, rows);
    if (carried.table === 'workspace.dependencies' && crates.size > 0) {
      text = seamEdges(SEAM_CARRIER, text, [...crates.values()]);
    }
    writeFileSync(root, text, 'utf8');
  }
  console.log(`[sync-upstream] seams: ${declared.length} declaration(s) stand laid, and the root card carries the tables they add to`);
}

function fronts(projects, environment) {
  for (const project of projects) {
    if (mechanism(project) === 'python-payload') continue;
    const held = pnpmEnvironment(environment);
    run(process.execPath, [pnpmEntry(held), 'install', '--ignore-scripts', `--dir=${mirrorRoot(project)}`], mirrorRoot(project), held);
  }
}
