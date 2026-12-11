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
  userDataDirectory,
  wordsLanding,
  writesWholeFiles,
  writtenPlaceOf,
  writtenProducts,
} from './absorbed-sources.mjs';
import { rootTableOf, syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildWrapper, cratesLock } from './install-rustc-wrapper.mjs';
import { wrapperBinary, wrapperCard } from './build-environment.mjs';
import { buildMiniApp, payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { carriedResources } from '../crates/seams/openbitfun-miniapp/carried-resources.mjs';
import { carriedPython, pythonMinor } from '../crates/wiring/python-runtime.mjs';
import { readingText, sourcesOf, tableOf, tableText } from '../crates/seams/openalgo-words/assemble.mjs';
import { seedOf } from '../crates/seams/openalgo-words/seed.mjs';
import { translated } from '../crates/seams/openalgo-words/generate.mjs';
import { seedText } from './located.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';

const CARRIED_ROOT = 'resources';

const CARRIED_RUNTIMES = 'runtimes';

const RUNTIME_PYTHON = 'python';

const RUNTIME_CURRENT = 'current';

const RUNTIME_REQUIREMENTS = 'requirements.txt';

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
  landCarried(project, declared, environment);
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
    if (!existsSync(seedAt(site.writes))) return;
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
 * states, then the helpers over it. A sentence a site of that tree renders and the seed states no Chinese for is
 * reported rather than left in English, so no view lands half translated.
 */
function words() {
  const landing = wordsLanding();
  const seed = seedOf(join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-words', 'zh'));
  const table = tableOf(seed);
  const stated = new Map(table.rows);
  const missing = [];
  for (const at of sourcesOf(landing.root)) {
    for (const site of translated(readFileSync(at, 'utf8'), {}).sites) {
      if (!stated.has(site.key)) missing.push({ ...site, where: relative(landing.root, at) });
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `[sync-upstream] ${missing.length} word(s) ${landing.root} renders stand under no Chinese row of the table, the first at ` +
        `${missing[0].where} as ${JSON.stringify(missing[0].value)}: a view that reads its English back through a table is no Chinese view`,
    );
  }
  writeFileSync(landing.table, tableText(table.rows), 'utf8');
  writeFileSync(landing.reader, readingText(seedText('crates/seams/openalgo-words/i18n.ts')), 'utf8');
  console.log(`[sync-upstream] words: ${table.stated} word(s) stand in ${relative(REPOSITORY_ROOT, landing.table)} and ${relative(REPOSITORY_ROOT, landing.reader)}`);
}

function fronts(projects, environment) {
  for (const project of projects) {
    if (mechanism(project) === 'python-payload') continue;
    const held = pnpmEnvironment(environment);
    run(process.execPath, [pnpmEntry(held), 'install', '--ignore-scripts', `--dir=${mirrorRoot(project)}`], mirrorRoot(project), held);
  }
}

/**
 * What one package carries beside its executable, laid where `release_carried` reads it back: the app where
 * `PathManager::miniapps_dir` opens one, and the python the payload's closure runs on below the component root
 * `ManagedRuntimeResolver` reads. The interpreter is built at the minor the closure the backend installs states, and it
 * stands on a host that holds no python of its own. No value of the product is read here — the host resolves the carried
 * root from its own compile-time identity, so this chain names only the path from `resources/` down.
 */
function landCarried(project, declared, environment) {
  const held = payloadLandingOf(project);
  carriedResources({
    resourceRoot: join(mirrorRoot(seriesHome()), 'src', 'apps', 'desktop', CARRIED_ROOT),
    python: carriedPython({
      root: join(userDataDirectory(), CARRIED_RUNTIMES, RUNTIME_PYTHON, RUNTIME_CURRENT),
      minor: pythonMinor(readFileSync(join(held, RUNTIME_REQUIREMENTS), 'utf8')),
      environment,
    }),
    landing: held,
  });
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
