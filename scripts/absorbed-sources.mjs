#!/usr/bin/env node

import { cpSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { MEMBER_KINDS, applyAnchors, onlyOne, seedText, seedUnitText } from './located.mjs';
import { readJsonText, readStringArray, tableHead } from './toml-lines.mjs';
import { SEAM_CRATES } from './own-crates.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const SCRIPT_DIR = join(REPOSITORY_ROOT, 'scripts');

export const DECLARATION_PATH = join(SCRIPT_DIR, 'absorbed-sources.json');

const PATCH_DIRECTORY = join(SCRIPT_DIR, '..', 'patches');

const PATCH_SUFFIX = '.patch.json';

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
 * The directory the host opens an app under: `miniapps_dir` is `user_data_dir().join("miniapps")`, which is the user
 * root this installation keeps below `data`. The joins are read off the reader rather than restated, so the seed lands a
 * payload where the host opens one and a second landing of the same directory stands nowhere.
 */
export function miniappsDirectory() {
  return join(userDataDirectory(), MINIAPPS_DIRECTORY);
}

/** The data root this installation opens an app under: the user root, and the `data` directory `user_data_dir` joins it to. */
export function userDataDirectory() {
  return join(targetPath(), 'data');
}

const MINIAPPS_DIRECTORY = 'miniapps';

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

/** The vendor directories a tree's own `[patch.crates-io]` names, which the vendor prune keeps. */
export function patchSources(project) {
  const held = new Set();
  for (const line of readFileSync(treeFile(project, 'seed', TREE_MANIFEST), 'utf8').split('\n')) {
    const named = /\bpath\s*=\s*"([^"]*)"/u.exec(line);
    if (named !== null) held.add(segmentsOf(named[1]).slice(0, 2).join('/'));
  }
  return held;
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

/** Whether a declaration's sites land only on files the take laid: a `lands` entry writes the whole file, so no file stands there first. */
export function writesWholeFiles(face) {
  return Array.isArray(face?.lands) && face.lands.some((entry) => typeof entry?.file === 'string' && entry.file !== '');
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

/** The text a declaration writes at one site, read off one file this repository states. */
export function seedAt(writes) {
  const held = typeof writes === 'string' ? writes : writes?.file;
  if (typeof held !== 'string' || held === '') {
    throw new Error(`a declaration states ${JSON.stringify(writes)} where the text it lands stands, and a site names a seed file`);
  }
  const text = seedText(join(REPOSITORY_ROOT, ...segmentsOf(held)));
  if (typeof writes === 'string') return text;
  if (typeof writes.name !== 'string' || writes.name === '') {
    throw new Error(`a declaration names ${JSON.stringify(held)} and no unit of it, and a seed file carries the unit a site lands`);
  }
  const host = MEMBER_KINDS.includes(writes.kind) && typeof writes.host === 'string' && writes.host !== '' ? writes.host : undefined;
  return seedUnitText(text, writes.name, writes.kind, held, writes.through, host);
}

/** `member:` names a tree, `frontend:` names a root inside a tree, and the rest of the name is the path inside it. */
export function landedPlace(declarationName, stated, projects) {
  const name = declarationName.endsWith(PATCH_SUFFIX) ? `patches/${declarationName}` : declarationName;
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

/** The text a declaration lays on one upstream file: every site it states stands in that file. */
export function anchorsOneAt(name, entry, source) {
  const where = name === undefined ? 'a declaration' : `patches/${name}`;
  const text = applyAnchors(entry, source, where, (writes, from, unit, kind, site, host, file, through) => {
    const one = onlyOne(from, unit, kind, site, host, file, through);
    return { ...one, written: writes === undefined ? from.slice(one.start, one.end) : seedAt(writes) };
  });
  return { text, stated: [...(entry.anchors ?? []), ...(entry.removes ?? [])].length };
}

export function faceFiles(face, place) {
  const held = [];
  for (const entry of Array.isArray(face?.applies) ? face.applies : []) {
    for (const file of Array.isArray(entry?.files) ? entry.files : []) held.push({ file: siteFile(place, file), ...namedSites(entry) });
  }
  for (const key of ['anchors', 'lands', 'removes']) {
    for (const entry of Array.isArray(face?.[key]) ? face[key] : []) {
      if (typeof entry?.file !== 'string' || entry.file === '') continue;
      const site = siteOf(place, entry);
      held.push({ file: site.file, ...namedSites({ ...site, rows: entry.rows }) });
    }
  }
  const heads = Array.isArray(face?.heads) ? face.heads.filter((one) => typeof one === 'string' && one !== '') : [];
  return held.map((entry) => (heads.length === 0 ? entry : { ...entry, heads }));
}

function namedSites(entry) {
  const sites = (key) => (Array.isArray(entry?.[key]) ? entry[key] : []).map((site) => ({
    name: site.name,
    kind: site.kind,
    ...(site.host === undefined ? {} : { host: site.host }),
    ...(site.through === undefined ? {} : { through: site.through }),
    ...(site.writes === undefined ? {} : { writes: site.writes }),
    ...(site.rows === undefined ? {} : { rows: site.rows }),
    ...(site.file === undefined ? {} : { file: site.file }),
  }));
  return {
    ...(entry.writes === undefined ? {} : { writes: entry.writes }),
    ...(entry.rows === undefined ? {} : { rows: entry.rows }),
    ...(entry.anchors === undefined ? {} : { anchors: sites('anchors') }),
    ...(entry.removes === undefined ? {} : { removes: sites('removes') }),
  };
}

export function declaredPatchFiles() {
  if (!existsSync(PATCH_DIRECTORY)) return [];
  const projects = absorbedProjects();
  const carried = payloadLands();
  return readdirSync(PATCH_DIRECTORY)
    .filter((entry) => entry.endsWith(PATCH_SUFFIX))
    .sort()
    .map((name) => {
      const face = readJsonText(readFileSync(join(PATCH_DIRECTORY, name), 'utf8'), `[absorbed-sources] patches/${name}`);
      const place = landedPlace(name, face?.landed, projects);
      return { name, face, place, files: faceFiles(face, place), carried: carried.includes(name) };
    });
}

/** The one declaration that hands the words of its tree to this repository: the root it reads and the two files it stands in. */
export function wordsLanding() {
  const held = declaredPatchFiles().filter((entry) => entry.face?.words !== undefined);
  if (held.length !== 1) {
    throw new Error(`[absorbed-sources] ${held.length} declaration(s) of ${PATCH_DIRECTORY} state a \`words\` landing, and the words of one tree stand in one place of it`);
  }
  const { face, place } = held[0];
  const declared = face.words;
  const under = declared?.under;
  if (typeof under !== 'string' || under === '' || under.startsWith('/') || under.includes('..')) {
    throw new Error(`[absorbed-sources] patches/${held[0].name} states \`words.under\` as ${JSON.stringify(under)}, and the words stand below a directory of the tree they are read from`);
  }
  const inside = (key) => {
    const stated = declared[key];
    if (typeof stated !== 'string' || stated === '' || stated.startsWith('/') || stated.includes('..')) {
      throw new Error(`[absorbed-sources] patches/${held[0].name} states \`words.${key}\` as ${JSON.stringify(stated)}, and a file of the words stands inside the tree they are read from`);
    }
    return join(mirrorRoot({ id: place.tree }), ...segmentsOf(under), ...segmentsOf(stated));
  };
  const table = inside('table');
  const reader = inside('reader');
  const specifier = relative(dirname(reader), table).split(sep).join('/');
  return Object.freeze({
    root: join(mirrorRoot({ id: place.tree }), ...segmentsOf(under)),
    table,
    reader,
    specifier: specifier.startsWith('.') ? specifier : `./${specifier}`,
  });
}

function payloadLands() {
  const at = join(SCRIPT_DIR, 'miniapp-payload.json');
  if (!existsSync(at)) return [];
  const lands = readJsonText(readFileSync(at, 'utf8'), at)?.lands;
  return Array.isArray(lands) ? lands.filter((name) => typeof name === 'string') : [];
}

/** The table a card carries a crate row under: the root card reaches every crate of the workspace, a member card reaches its own. */
export function carriedPatchEdges(where, text, crates) {
  if (crates.length === 0) return text;
  const root = where === TREE_MANIFEST;
  const table = root ? 'workspace.dependencies' : 'dependencies';
  const fresh = crates.filter((crate) => !memberDependencyKeys(text).has(crate.key));
  if (fresh.length === 0) return text;
  const run = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split('\n');
  const at = tableEnd(lines, table);
  if (at < 0) {
    throw new Error(`[absorbed-sources] the card ${where} carries no \`[${table}]\`, and patches/ requires a crate that table is the reach of`);
  }
  const rows = fresh.map((crate) => (root
    ? `${crate.key} = { ${['workspace = true', featureRow(crate.features)].filter((row) => row !== null).join(', ')} }`
    : memberEdgeOf(crate)));
  lines.splice(at, 0, ...rows);
  return lines.join(run);
}

function memberEdgeOf(crate) {
  return `${crate.key} = { ${['workspace = true', featureRow(crate.features)].filter((row) => row !== null).join(', ')} }`;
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
