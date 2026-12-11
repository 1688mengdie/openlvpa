#!/usr/bin/env node

import { cpSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { seedText } from './located.mjs';
import { readJsonText, readStringArray, tableHead } from './toml-lines.mjs';
import { SEAM_CRATES } from './own-crates.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const SCRIPT_DIR = join(REPOSITORY_ROOT, 'scripts');

export const DECLARATION_PATH = join(SCRIPT_DIR, 'absorbed-sources.json');

const SEAM_DIRECTORY = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams');

const SEAM_SUFFIX = '.json';

export const LANDING_TREES = Object.freeze({ member: 'member:', frontend: 'frontend:' });

export const TREE_MANIFEST = 'Cargo.toml';

export const TREE_WORKSPACE_CARD = 'pnpm-workspace.yaml';

export const SERIES_HOME = 'openbitfun';

const PAYLOAD_MECHANISM = 'python-payload';

const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

const MECHANISMS = Object.freeze(['cargo-workspace', 'python-payload']);

/** The place every write of this chain stands below: the repository's own working root, and no place has another base. */
export function targetDir() {
  return join(REPOSITORY_ROOT, WORKING_ROOT_SEGMENT);
}

const WORKING_ROOT_SEGMENT = '.lvpa';

export function targetPath(...segments) {
  return join(targetDir(), ...segments);
}

function declaration() {
  if (!existsSync(DECLARATION_PATH)) {
    throw new Error(`[absorbed-sources] the declaration is missing: ${DECLARATION_PATH}`);
  }
  return readJsonText(readFileSync(DECLARATION_PATH, 'utf8'), DECLARATION_PATH);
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
 * 落位只有一条：原料树内的相对路径在成品中原样保持。一棵树站在成品仓的 `<树 id>` 下，
 * 于是 `src/crates/services/services-core` 在原料树里是什么，在成品里就是
 * `openbitfun/src/crates/services/services-core`，没有第二处推导。
 */
export function mirrorRoot(project) {
  return join(statedPlace(PRODUCT_PLACE), project.id);
}

const PRODUCT_PLACE = '成品仓';

export function takeRoot(project) {
  return join(statedPlace('取料处'), project.id);
}

function readChain() {
  return readJsonText(readFileSync(SHAPE_PATH, 'utf8'), SHAPE_PATH);
}

/** The one card that states every place of the chain, in the order it states them. */
function statesPlaces() {
  const chain = readChain();
  const places = [...(chain.products ?? []), ...(chain.midway ?? [])];
  if (places.length === 0) {
    throw new Error(`[absorbed-sources] ${SHAPE_PATH} states no place, and this chain writes none it does not state there`);
  }
  for (const place of places) {
    if (typeof place?.name !== 'string' || place.name === '' || typeof place?.at !== 'string' || segmentsOf(place.at).length === 0) {
      throw new Error(`[absorbed-sources] ${SHAPE_PATH} states ${JSON.stringify(place)} as a place, and a place states a name and a path below the working root`);
    }
  }
  return places;
}

export function writtenProducts() {
  return readChain().products ?? [];
}

/** The one place the chain states: the product root it writes, and every midway place it dissolves at the end. */
export function statedPlace(name) {
  const held = statesPlaces().find((place) => place.name === name);
  if (held === undefined) {
    throw new Error(
      `[absorbed-sources] ${name} is no place crates/wiring/shape/chain.json states: ${statesPlaces().map((place) => place.name).join(', ')}`,
    );
  }
  return join(targetDir(), ...segmentsOf(held.at));
}

/** The midway places the card states, deepest first: what a run lays on the way and no product carries. */
export function midwayPlaces() {
  return (readChain().midway ?? [])
    .map(({ name, at }) => ({ name, at: join(targetDir(), ...segmentsOf(at)) }))
    .sort((left, right) => right.at.length - left.at.length || (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
}

/**
 * The directory the host opens an app under: `miniapps_dir` is `user_data_dir().join("miniapps")`, and `user_data_dir` is
 * `get_user_config_root().join("data")`. The user root this installation releases into is stated once, in
 * crates/wiring/shape/chain.json, and this is the one derivation from it.
 */
export function miniappsDirectory() {
  return join(userDataDirectory(), MINIAPPS_DIRECTORY);
}

/** The data root the host opens an app under: the user root this installation releases into, and the `data` directory `user_data_dir` joins it to. */
export function userDataDirectory() {
  return join(userRoot(), DATA_DIRECTORY);
}

const DATA_DIRECTORY = 'data';

const MINIAPPS_DIRECTORY = 'miniapps';

const USER_PLACE = '用户根';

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

export function buildConfigFiles(project) {
  const declared = project?.sync?.buildConfigFiles;
  if (!Array.isArray(declared) || declared.length === 0) {
    throw new Error(`[absorbed-sources] the project \`${project?.id}\` declares no \`sync.buildConfigFiles\``);
  }
  return declared.map(treeMember);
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

/** The member rows the root card carries: every row the trees state, under the place their tree stands at, then each crate this repository owns. */
export function memberRows() {
  const rows = [];
  for (const project of compiledProjects()) {
    for (const entry of crateMembers(project)) {
      if (entry === '.') continue;
      rows.push(`"${project.id}/${treeMember(entry)}",`);
    }
  }
  const root = join(rootCardPath(), '..');
  for (const crate of SEAM_CRATES) {
    rows.push(`"${relative(root, join(targetDir(), ...segmentsOf(crate))).split(sep).join('/')}",`);
  }
  return [...new Set(rows)];
}

function crateMembers(project) {
  const text = readFileSync(treeFile(project, 'seed', TREE_MANIFEST), 'utf8');
  return readStringArray(text, 'members', `${project.id}/${TREE_MANIFEST}`);
}

/**
 * A tree laid whole under the place the chain gives its id, no path shortened. What the take leaves out is what
 * `hiddenFromWalk` names and nothing else.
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
  }
}

/** The site a declaration names, read as a file inside the tree it lands in. */
export function siteOf(place, site) {
  return { ...site, file: siteFile(place, site.file) };
}

const CARRIED_DIRECTORIES = ['.git', 'node_modules'];

export function hiddenFromWalk(where) {
  return segmentsOf(where).some((part) => CARRIED_DIRECTORIES.includes(part));
}

export function miniAppId() {
  const card = readJsonText(readFileSync(join(SCRIPT_DIR, 'miniapp-payload.json'), 'utf8'), 'miniapp-payload.json');
  if (typeof card?.appId !== 'string' || card.appId === '') {
    throw new Error('[absorbed-sources] scripts/miniapp-payload.json names no `appId`, and the app of a landed payload stands at no directory without one');
  }
  return card.appId;
}

/** The host opens the app of a landed payload as `miniapps_dir/<app id>/meta.json`. */
export function payloadLandingOf(project) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) return null;
  return join(miniappsDirectory(), miniAppId());
}

export function payloadFrontendOf(project) {
  return join(payloadLandingOf(project), ...segmentsOf(payloadFrontendRoot(project)));
}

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

/** The one file this repository states the text of a landing in, read whole; a unit of a source is named by its own name. */
export function seedAt(writes) {
  const held = typeof writes === 'string' ? writes : writes?.file;
  if (typeof held !== 'string' || held === '') {
    throw new Error(`a declaration states ${JSON.stringify(writes)} where the text it lands stands, and a site names a seed file`);
  }
  const rows = typeof writes === 'string' ? undefined : writes.rows;
  return seedText(join(REPOSITORY_ROOT, ...segmentsOf(rows ?? held)));
}

/** `member:` names a tree, `frontend:` names a root inside a tree, and the rest of the name is the path inside it. */
export function landedPlace(declarationName, stated, projects) {
  const name = declarationName.endsWith(SEAM_SUFFIX) ? `crates/wiring/seams/${declarationName}` : declarationName;
  if (typeof stated !== 'string' || stated.trim() === '') {
    throw new Error(`[absorbed-sources] ${name} states no \`landed\`, and a declaration names the place it lands as \`member:<tree>/<path>\` or \`frontend:<tree>/<path>\``);
  }
  const held = stated.trim();
  const form = Object.entries(LANDING_TREES).find(([, prefix]) => held.startsWith(prefix));
  if (form === undefined) {
    throw new Error(`[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and a declaration lands at ${Object.values(LANDING_TREES).map((prefix) => `\`${prefix}<tree>/<path>\``).join(' or ')}`);
  }
  const [landing, prefix] = form;
  const named = segmentsOf(held.slice(prefix.length));
  if (named.length === 0) {
    throw new Error(`[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and a declaration names the tree it lands in first`);
  }
  const tree = projects.find((entry) => entry.id === named[0]);
  if (tree === undefined) {
    throw new Error(`[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and no declared tree stands at ${JSON.stringify(named[0])}`);
  }
  const path = named.slice(1).join('/');
  if (landing === 'member') return { name, landing, prefix, landed: held, tree: tree.id, root: '', path };
  const inside = named.slice(1);
  const root = frontendRoots(tree).map(segmentsOf).sort((one, two) => two.length - one.length).find((one) => one.every((part, at) => inside[at] === part));
  if (root === undefined) {
    throw new Error(`[absorbed-sources] ${name} lands ${JSON.stringify(held)}, and the tree \`${tree.id}\` states the roots ${frontendRoots(tree).map((one) => JSON.stringify(one)).join(', ')}`);
  }
  return { name, landing, prefix, landed: held, tree: tree.id, root: root.join('/'), path: inside.slice(root.length).join('/') };
}

/**
 * The file a site lands on: the declaration's own place, then the path it names. An absolute path is an
 * upstream-whole path and stands under the tree unshortened; a relative one stands under the place.
 */
export function siteFile(place, stated) {
  const held = segmentsOf(stated);
  if (typeof stated === 'string' && (stated.startsWith('/') || /^[A-Za-z]:/u.test(stated))) return held.slice(segmentsOf(place.tree).length).join('/');
  const under = segmentsOf(place.path);
  const own = held.slice(0, under.length).every((part, at) => under[at] === part);
  const kept = own ? held.slice(under.length) : held;
  if (kept.length === 0) {
    throw new Error(`[absorbed-sources] a declaration of ${place.landed} names ${JSON.stringify(stated)}, and a file of it stands below the place the declaration lands at`);
  }
  return kept.join('/');
}

export function faceFiles(face, place) {
  const held = [];
  for (const entry of Array.isArray(face?.lands) ? face.lands : []) {
    if (typeof entry?.file !== 'string' || entry.file === '') continue;
    const site = siteOf(place, entry);
    held.push({ file: site.file, ...namedSites({ ...site, rows: entry.rows }) });
  }
  return held;
}

function namedSites(entry) {
  return {
    ...(entry.writes === undefined ? {} : { writes: entry.writes }),
    ...(entry.rows === undefined ? {} : { rows: entry.rows }),
  };
}

/** Every declaration this repository states, read off the one directory they stand in. */
export function declaredSeams() {
  if (!existsSync(SEAM_DIRECTORY)) return [];
  const projects = absorbedProjects();
  return readdirSync(SEAM_DIRECTORY)
    .filter((entry) => entry.endsWith(SEAM_SUFFIX))
    .sort()
    .map((name) => {
      const face = readJsonText(readFileSync(join(SEAM_DIRECTORY, name), 'utf8'), `crates/wiring/seams/${name}`);
      const place = landedPlace(name, face?.landed, projects);
      return { name, face, place, files: faceFiles(face, place) };
    });
}

/**
 * The rows a seam crate lands as, under the table of the card that carries it: a target under the root card read by no
 * single crate, and a member card reached by the one crate that reads it.
 */
export function seamEdges(card, text, crates) {
  if (crates.length === 0) return text;
  const table = card === TREE_MANIFEST ? 'workspace.dependencies' : 'dependencies';
  const fresh = crates.filter((crate) => !memberDependencyKeys(text).has(crate.key));
  if (fresh.length === 0) return text;
  const run = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split('\n');
  const at = tableEnd(lines, table);
  if (at < 0) {
    throw new Error(`[absorbed-sources] the card ${card} carries no \`[${table}]\`, and a seam crate lands in a row that table is the reach of`);
  }
  const rows = fresh.map((crate) => `${crate.key} = { ${['path = ' + JSON.stringify(relative(dirname(card), crate.path).split(sep).join('/')), 'workspace = true', featureRow(crate.features)].filter((row) => row !== null).join(', ')} }`);
  lines.splice(at, 0, ...rows);
  return lines.join(run);
}

function featureRow(features) {
  return features.length === 0 ? null : `features = [${features.map((name) => JSON.stringify(name)).join(', ')}]`;
}

function tableEnd(lines, table) {
  const dotted = new RegExp(`^\\s*${table.replace('.', '\\.')}\\.`, 'u');
  const open = lines.findIndex((line) => tableHead(line.trim()) === table || dotted.test(line));
  if (open < 0) return -1;
  let at = open + 1;
  let last = open;
  while (at < lines.length && !/^\s*\[/u.test(lines[at])) {
    if (lines[at].trim() !== '') last = at;
    at += 1;
  }
  return last + 1;
}

export function memberDependencyKeys(text) {
  const keys = new Set();
  let under = false;
  for (const line of text.split('\n')) {
    const head = tableHead(line.trim());
    if (head !== null) {
      under = /^(?:target\..+\.)?(?:dev-|build-)?dependencies$/u.test(head);
      continue;
    }
    if (!under) continue;
    const named = /^\s*([A-Za-z0-9_-]+)\s*=/u.exec(line);
    if (named !== null) keys.add(named[1]);
  }
  return keys;
}
