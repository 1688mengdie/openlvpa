#!/usr/bin/env node

import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { seedText } from './located.mjs';
import { readJsonText, readStringArray } from './toml-lines.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';

/** The one card of this repository that states the crates it adds to the tree whose workspace it composes. */
export const SEAM_ROOT = join(REPOSITORY_ROOT, 'crates', 'wiring');

export const DECLARATION_PATH = join(REPOSITORY_ROOT, 'scripts', 'absorbed-sources.json');

export const TREE_MANIFEST = 'Cargo.toml';

export const TREE_WORKSPACE_CARD = 'pnpm-workspace.yaml';

export const SERIES_HOME = 'openbitfun';

export const PAYLOAD_MECHANISM = 'python-payload';

export const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

const MECHANISMS = Object.freeze(['cargo-workspace', PAYLOAD_MECHANISM]);

const WORKING_ROOT_SEGMENT = '.lvpa';

const DATA_DIRECTORY = 'data';

const MINIAPPS_DIRECTORY = 'miniapps';

export const PRODUCT_PLACE = '成品仓';

export const USER_PLACE = '用户根';

/** The place every write of this chain stands below: the repository's own working root, and no place has another base. */
export function targetDir() {
  return join(REPOSITORY_ROOT, WORKING_ROOT_SEGMENT);
}

export function targetPath(...segments) {
  return join(targetDir(), ...segments);
}

export function readJsonIn(at) {
  return readJsonText(readFileSync(at, 'utf8'), at);
}

function declaration() {
  if (!existsSync(DECLARATION_PATH)) {
    throw new Error(`[absorbed-sources] the declaration is missing: ${DECLARATION_PATH}`);
  }
  return readJsonIn(DECLARATION_PATH);
}

/** The frontend roots a tree states, each with the way its dependencies stand resolved. */
export function frontend(project) {
  const declared = project?.sync?.frontend;
  if (declared === undefined || declared === null) return [];
  const roots = declared.roots;
  if (!Array.isArray(roots) || roots.length === 0) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares \`sync.frontend\` with no root`);
  }
  for (const root of roots) {
    if (typeof root?.path !== 'string' || root.path === '' || root.path.startsWith('/') || root.path.includes('..')) {
      throw new Error(`[absorbed-sources] the project \`${project?.id}\` names \`sync.frontend\` root path ${JSON.stringify(root?.path)}, which is not a path inside its root`);
    }
    if (!['pnpm-closure', 'own-resolver', 'mini-app-payload'].includes(root.membership)) {
      throw new Error(`[absorbed-sources] the project \`${project?.id}\` names \`sync.frontend\` root ${JSON.stringify(root.path)} with membership ${JSON.stringify(root.membership)}`);
    }
  }
  return roots.map((root) => ({ path: root.path, membership: root.membership }));
}

export function frontendRoots(project) {
  return frontend(project).map((root) => root.path);
}

export function payloadFrontendRoot(project) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) return null;
  const held = frontend(project).filter((root) => root.membership === 'mini-app-payload');
  if (held.length !== 1) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` names ${held.length} \`mini-app-payload\` root(s), and one root has one destination`);
  }
  return held[0].path;
}

export function absorbedProjects() {
  const projects = declaration()?.projects;
  if (!Array.isArray(projects) || projects.length === 0) {
    throw new Error(`[absorbed-sources] ${DECLARATION_PATH} declares no projects, so there is no tree to take`);
  }
  const ids = new Set();
  for (const project of projects) {
    for (const key of ['id', 'url', 'branch']) {
      if (typeof project?.[key] !== 'string' || project[key].length === 0) {
        throw new Error(`[absorbed-sources] a project entry is missing \`${key}\`: ${JSON.stringify(project)}`);
      }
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
  const home = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  if (home === undefined) {
    throw new Error(`[absorbed-sources] no project \`${SERIES_HOME}\` is declared, and the mirror of that tree is where the root card stands`);
  }
  return home;
}

/**
 * 成品即镜像仓根：一棵树站在成品的 `<树 id>` 下，于是 `src/crates/services/services-core` 在原料树里是什么，
 * 在成品里就是 `<树 id>/src/crates/services/services-core`，没有第二处推导。成品之间由根卡连成一份。
 */
export function mirrorRoot(project) {
  return productRoot().join(project.id);
}

export function takeRoot(project) {
  return join(statedPlace('取料处'), project.id);
}

/** The one card that states every place of the chain, in the order it states them. */
function statesPlaces() {
  const chain = readJsonIn(SHAPE_PATH);
  const places = [...(chain.products ?? []), ...(chain.midway ?? [])];
  if (places.length === 0) {
    throw new Error(`[absorbed-sources] ${SHAPE_PATH} states no place, and this chain writes none it does not state there`);
  }
  for (const place of places) {
    if (typeof place?.name !== 'string' || place.name === '' || typeof place?.at !== 'string' || place.at.replace(/\\/gu, '/').split('/').includes('..')) {
      throw new Error(`[absorbed-sources] ${SHAPE_PATH} states ${JSON.stringify(place)} as a place, and a place states a name and a path at or below the working root`);
    }
  }
  return places;
}

/** The one place the chain states by a name: every tree of the product stands below it, and the user root is one of them. */
export function statedPlace(name) {
  const held = statesPlaces().find((place) => place.name === name);
  if (held === undefined) {
    throw new Error(`[absorbed-sources] ${name} is no place crates/wiring/shape/chain.json states: ${statesPlaces().map((place) => place.name).join(', ')}`);
  }
  return join(targetDir(), ...segmentsOf(held.at));
}

/** The product root: the mirror the trees stand in, which is the directory the two entrances run at. */
export function productRoot() {
  return statedPlace(PRODUCT_PLACE);
}

/**
 * The directory the host opens an app under: `miniapps_dir` is `user_data_dir().join("miniapps")`, and `user_data_dir` is
 * `get_user_config_root().join("data")`. The user root this installation releases into is stated once, in
 * crates/wiring/shape/chain.json, and this is the one derivation from it.
 */
export function miniappsDirectory() {
  return join(userDataDirectory(), MINIAPPS_DIRECTORY);
}

export function userDataDirectory() {
  return join(userRoot(), DATA_DIRECTORY);
}

/** The root `get_user_config_root()` reads, which is both the place the chain states and the directory the host's own builds resolve. */
export function userRoot() {
  return statedPlace(USER_PLACE);
}

const SOURCES = Object.freeze({ seed: takeRoot, mirror: mirrorRoot });

export function sourceTree(source, id) {
  if (!Object.hasOwn(SOURCES, source)) {
    throw new Error(`[absorbed-sources] \`${String(source)}\` states no tree a card is read at, and the two this repository lays are ${Object.keys(SOURCES).join(' and ')}`);
  }
  return SOURCES[source](declaredProject(id, source));
}

export function treeFile(project, source, where) {
  const root = sourceTree(source, project.id);
  const at = join(root, ...segmentsOf(where));
  if (existsSync(at)) return at;
  throw new Error(
    existsSync(root)
      ? `[absorbed-sources] ${root} carries no ${where}, and the ${source} tree states it`
      : `[absorbed-sources] ${root} stands nowhere: a run reads no ${where} of it before the tree stands`,
  );
}

export function declaredProject(id, what) {
  const project = absorbedProjects().find((entry) => entry.id === id);
  if (project === undefined) {
    throw new Error(`[absorbed-sources] no project \`${id}\` is declared, so ${what} is read below none`);
  }
  return project;
}

export function segmentsOf(place) {
  return String(place ?? '').replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.');
}

export function treeMember(entry) {
  if (typeof entry !== 'string' || entry === '' || entry.startsWith('/') || segmentsOf(entry).includes('..')) {
    throw new Error(`[absorbed-sources] ${JSON.stringify(entry)} climbs above the tree root, and a member stands inside it`);
  }
  return segmentsOf(entry).join('/');
}

export function rootCardPath() {
  return targetPath(TREE_MANIFEST);
}

/** The card at which one tree states its crate members, its package data and its dependency rows. */
export function crateCardOf(project) {
  return TREE_MANIFEST;
}

export function packageScript() {
  const home = seriesHome();
  const declared = home?.sync?.packageScript;
  const entry = declared?.entry;
  if (typeof entry !== 'string' || entry === '' || entry.startsWith('/') || entry.includes('..')) {
    throw new Error(`[absorbed-sources] the project \`${home.id}\` declares \`sync.packageScript.entry\` as ${JSON.stringify(entry)}, which is no path inside its root`);
  }
  if (typeof declared?.profile !== 'string' || declared.profile === '') {
    throw new Error(`[absorbed-sources] the project \`${home.id}\` declares \`sync.packageScript.profile\` as ${JSON.stringify(declared?.profile)}`);
  }
  return { project: home, entry: join(mirrorRoot(home), ...segmentsOf(entry)), profile: declared.profile };
}

/**
 * The directory the series home keeps its native shell in, stated by the tree rather than inferred from a name: the
 * shell is a Cargo workspace of its own, so the root card excludes this one place and the shell card says its members.
 */
export function shellCardOf(project) {
  const declared = project?.sync?.shell;
  const entry = typeof declared?.entry === 'string' ? declared.entry : null;
  if (entry === null || entry === '' || entry.startsWith('/') || entry.includes('..')) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares \`sync.shell.entry\` as ${JSON.stringify(declared?.entry)}, which is no path inside its root`);
  }
  return segmentsOf(entry).join('/');
}

/** The member rows the root card carries: every row the trees state, under the place their tree stands at. */
export function memberRows() {
  const rows = [];
  for (const project of compiledProjects()) {
    for (const entry of crateMembers(project)) {
      if (entry === '.') continue;
      rows.push(`"${project.id}/${treeMember(entry)}",`);
    }
  }
  return [...new Set(rows)];
}

function crateMembers(project) {
  const text = readFileSync(treeFile(project, 'seed', TREE_MANIFEST), 'utf8');
  return readStringArray(text, 'members', `${project.id}/${TREE_MANIFEST}`);
}

/**
 * A tree laid whole under the place the chain gives its id, no path shortened, and the tree's own workspace card read off
 * the same rows the seed card carries: a tree that states no `members` drops that one table as it lands.
 */
export function landTreeCards(projects) {
  for (const project of projects) {
    if (mechanism(project) === PAYLOAD_MECHANISM) continue;
    const from = takeRoot(project);
    const to = mirrorRoot(project);
    if (!existsSync(from)) {
      throw new Error(`[absorbed-sources] ${from} stands nowhere, and the take of ${project.id} reads every file of it below that place`);
    }
    cpSync(from, to, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (at) => at === from || !hiddenFromWalk(relative(from, at).split(sep).join('/')),
    });
    const card = join(to, TREE_MANIFEST);
    const text = readFileSync(card, 'utf8');
    if (!MEMBERS.test(text)) writeFileSync(card, text.replace(MEMBERS, ''), 'utf8');
  }
}

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

/** The one row a tree states of the crates it builds, which a card laid in this product has to state. */
const MEMBERS = /^\s*members\s*=/mu;

export function hiddenFromWalk(where) {
  return segmentsOf(where).some((part) => CARRIED_DIRECTORIES.includes(part));
}

export function miniAppId() {
  const card = readJsonIn(join(REPOSITORY_ROOT, 'scripts', 'miniapp-payload.json'));
  if (typeof card?.appId !== 'string' || card.appId === '') {
    throw new Error('[absorbed-sources] scripts/miniapp-payload.json names no `appId`, and the app of a landed payload stands at no directory without one');
  }
  return card.appId;
}

/** The host opens the app of a landed payload below `miniapps_dir`, under the id its own card states. */
export function payloadLandingOf(project) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) return null;
  return join(miniappsDirectory(), miniAppId());
}

export function payloadFrontendOf(project) {
  return join(payloadLandingOf(project), ...segmentsOf(payloadFrontendRoot(project)));
}

/** The built tree a tree states, and the page it stands built into: the product the host reads, laid by the take. */
export function frontendProduct(project) {
  const declared = project?.sync?.frontend;
  const root = payloadFrontendRoot(project);
  if (root === null) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` names no \`sync.frontend\` root as \`mini-app-payload\`, so no product of it is built`);
  }
  const stated = {};
  for (const key of ['source', 'artifact', 'command']) {
    const value = declared?.[key];
    if (typeof value !== 'string' || value === '') {
      throw new Error(`[absorbed-sources] the project \`${project.id}\` names \`sync.frontend.${key}\` as ${JSON.stringify(value)}, and the product of its root is built and read below that root unless that key states the root itself as \`.\``);
    }
    stated[key] = segmentsOf(value).join('/');
  }
  return { ...stated, root: join(payloadFrontendOf(project), ...segmentsOf(stated.source)) };
}

/** The text one seed file states, read whole: a seed file states the body a site lands, and never the source around it. */
export function seedAt(writes) {
  if (typeof writes !== 'string' || writes === '') {
    throw new Error(`a site states ${JSON.stringify(writes)} where the body it lands stands, and a site names a seed file`);
  }
  return seedText(join(REPOSITORY_ROOT, ...segmentsOf(writes)));
}
