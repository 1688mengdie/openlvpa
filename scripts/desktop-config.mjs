import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import {
  REPO_ROOT,
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  absorbedProjects,
  crateCardOf,
  mirrorRoot,
  shellFace,
  shellFrame,
} from './absorbed-sources.mjs';
import { targetDir, targetPath } from './target-dir.mjs';

export { REPO_ROOT };

export const BUNDLE_PATH = 'bundle';
export const APP_ROOT = targetPath('run', ...shellCrateRoot(absorbedProjects()[0]).split('/'));

export function bundleDir() {
  return targetPath(BUILD_PROFILE, ...BUNDLE_PATH.split('/'));
}

export function carryBundle() {
  return bundleDir();
}

const BUILD_PROFILE = 'release';

const CLI = '@tauri-apps/cli';

function lockImporters() {
  const lock = readFileSync(join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8').split(/\r?\n/);
  const opened = lock.findIndex((row) => /^importers:\s*$/.test(row));
  if (opened === -1) {
    throw new Error('[desktop-config] pnpm-lock.yaml carries no importers table, so no package resolves a dependency here');
  }
  const closed = lock.findIndex((row, at) => at > opened && /^[A-Za-z]/.test(row));
  return lock.slice(opened + 1, closed === -1 ? lock.length : closed);
}

function resolvedTauriVersion() {
  const body = lockImporters();
  const at = body.indexOf('  .:');
  if (at === -1) {
    throw new Error('[desktop-config] pnpm-lock.yaml resolves no package for the repository root, so nothing names a tauri to start');
  }
  let next = body.length;
  for (let index = at + 1; index < body.length; index += 1) {
    if (/^\S/.test(body[index])) {
      next = index;
      break;
    }
  }
  const key = `      '${CLI}':`;
  const entry = body.slice(at + 1, next).indexOf(key);
  if (entry === -1) {
    throw new Error(
      `[desktop-config] pnpm-lock.yaml resolves no ${CLI} for the repository root, so this chain has no tauri to start; ` +
        `declare ${CLI} at the repository root`,
    );
  }
  const resolved = body
    .slice(at + 1 + entry, next)
    .map((row) => /^\s+version:\s*'?([^\s']+)'?\s*$/.exec(row))
    .find((found) => found !== null);
  if (resolved === undefined) {
    throw new Error(`[desktop-config] pnpm-lock.yaml declares ${CLI} at the repository root and resolves no version for it`);
  }
  return resolved[1];
}

function launcher(directory) {
  const manifest = join(directory, 'package.json');
  return existsSync(manifest)
    ? JSON.parse(readFileSync(manifest, 'utf8')).bin?.tauri ?? null
    : null;
}

const TAURI_PROGRAM = 'tauri';

const MODULES = 'node_modules';

/// The cli is resolved as a dependency of the repository root, so the install lays it in the root's modules and the launcher
/// it writes stands in the root's bin: the root is the importer the lock states it under, and no other dir holds it.
export function tauriCli() {
  const version = resolvedTauriVersion();
  const held = [join(REPO_ROOT, MODULES, ...CLI.split('/'))];
  const named = held.map((directory) => [directory, launcher(directory)]).find(([, bin]) => bin !== null);
  if (named === undefined) {
    throw new Error(
      `[desktop-config] pnpm-lock.yaml resolves ${CLI}@${version}, and this checkout holds no package.json for it under ` +
        `${held.join(' or ')}; the install step has not run against this checkout`,
    );
  }
  const launched = join(named[0], '..', '..', '.bin', process.platform === 'win32' ? `${TAURI_PROGRAM}.cmd` : TAURI_PROGRAM);
  if (!existsSync(launched)) {
    throw new Error(
      `[desktop-config] ${CLI}@${version} stands at ${named[0]} and its install laid no ${launched}, so no launcher says how ${TAURI_PROGRAM} starts`,
    );
  }
  return launched;
}

const SHELL_STANDS_ON = [TREE_PACKAGE_MANIFEST, ...strippedShellFrame()];

function strippedShellFrame() {
  const named = shellFace().frame?.[absorbedProjects()[0].id];
  return typeof named === 'string' && named !== '' ? [named] : [];
}

/// The tree a build reads stands at the mirror, which is the one place the settle face lays a whole take: the shell
/// tree is no exception, and the cards the shell stands on are read there rather than on a second copy beside it.
export function laidTree(project) {
  const built = mirrorRoot(project);
  if (project.id !== absorbedProjects()[0].id) return built;
  if (SHELL_STANDS_ON.some((name) => existsSync(join(built, ...name.split('/'))))) return built;
  throw new Error(
    `[desktop-config] the shell tree stands nowhere at ${built}, and the shell face names bench ${JSON.stringify(shellFace().bench)} ` +
      'as a card inside that tree',
  );
}

export function shellCrateRoot(project) {
  return shellFrame(project).split('/').slice(0, -1).join('/');
}

export function shellCrateDirectory() {
  const declared = absorbedProjects()[0];
  return join(laidTree(declared), ...shellCrateRoot(declared).split('/'));
}

/// The card a tree states at one place below its root, read where the mirror lays the tree: the mirror is the one copy the
/// take lands and every step after it writes, so a card is read off that copy and off no snapshot of the same tree.
function mirrorCardOf(project, where) {
  const at = join(mirrorRoot(project), ...where.split('/'));
  return existsSync(at) ? readFileSync(at, 'utf8') : null;
}

function crateSeries() {
  const declared = absorbedProjects()[0];
  const frame = shellCrateRoot(declared);
  const workspace = mirrorCardOf(declared, TREE_MANIFEST);
  if (workspace === null) {
    throw new Error(`[desktop-config] the mirror of ${declared.id} carries no ${TREE_MANIFEST}, so the shell crate stands stated nowhere`);
  }
  const listed = [...workspace.matchAll(/^\s*"([^"]+)"\s*,?\s*$/gmu)].map((found) => found[1]);
  if (!listed.includes(frame)) {
    throw new Error(`[desktop-config] the workspace card ${declared.id} carries lists no ${frame}, so the shell crate stands stated nowhere`);
  }
  const card = mirrorCardOf(declared, `${frame}/${TREE_MANIFEST}`);
  if (card !== null) {
    const name = assigned(card, 'name');
    const series = assigned(card, 'version') ?? (/^version\.workspace\s*=\s*true/m.test(card) ? workspaceVersion(workspace) : undefined);
    if (name !== undefined && series !== undefined) return series;
    throw new Error(`[desktop-config] the card ${frame}/${TREE_MANIFEST} states no package name and series, so no shell is started`);
  }
  throw new Error(`[desktop-config] the mirror of ${declared.id} carries no ${frame}/${TREE_MANIFEST}, so the shell crate stands stated nowhere`);
}

function workspaceVersion(workspace) {
  const rows = workspace.split(/\r?\n/);
  const opened = rows.findIndex((row) => row.trim() === '[workspace.package]');
  if (opened === -1) return undefined;
  for (const row of rows.slice(opened + 1)) {
    if (/^\s*\[/.test(row)) return undefined;
    if (/^\s*version\s*=/.test(row)) return assigned(row, 'version');
  }
  return undefined;
}

function shellCrate() {
  const declared = absorbedProjects()[0];
  const card = mirrorCardOf(declared, `${shellCrateRoot(declared)}/${TREE_MANIFEST}`);
  const name = card === null ? undefined : assigned(card, 'name');
  if (name === undefined) {
    throw new Error(`[desktop-config] the mirror of ${declared.id} states no package name for the shell crate, so the binary the shell starts stands named nowhere`);
  }
  return name;
}

function assigned(card, key) {
  return card.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]+)"`, 'm'))?.[1];
}

export const ROOT_CONFIG_NAME = 'tauri.conf.json';

/// The card this chain states, and the card a tauri of another name reads beside it: the root is laid again per launch, and a
/// card of that second name left from a launch behind is a card no step here wrote.
export const ROOT_CONFIG_NAMES = [ROOT_CONFIG_NAME, 'tauri.conf.json5'];

/// The card the bundle reads states the icon it packs and nothing else of the bundle: every other leaf of that table is
/// taken off the card the tree ships before it is merged into the root this chain states, so one leaf of the bundle face
/// stands stated in one place.
const BUNDLE_FACE_KEYS = ['icon'];

/// The card this chain states is one file, written before tauri reads it and taken off after tauri ends, and the cli is
/// handed that one file: a card written under one root and handed from another is two statements of one card.
export function rootConfigPath() {
  return join(APP_ROOT, ROOT_CONFIG_NAME);
}

const SHELL_FACE_KEYS = ['productName', 'identifier', 'bundle'];

const ICONS_ROOT = 'icons';

/// The name the bundle reads the packed icon under whatever its own list names: the executable packs the icon by this path,
/// so a root that carries none there hands the bundler no ico to pack.
const ICON_NAME = 'icon.ico';

/// An icon the shell face states stands on the tree that carries it, and the root this chain states carries it as content of
/// the application: the bundle reads every icon below the root it reads the card from, and it reads `icons/icon.ico` there
/// whether the card names that file or not, so one source stands at the place the card names and at the name the bundle
/// looks for. A source no tree gives stops the chain here, before tauri reads a card that names an icon standing nowhere.
function laidIcons(icon) {
  const laid = icon.map((name) => {
    const from = rootedPath(name);
    if (from === null) {
      throw new Error(`[desktop-config] the shell face names ${name} as an icon, and an icon stands at a file rather than at the product this chain carries`);
    }
    return { file: name.split('/').pop(), from };
  });
  const source = laid.find((held) => held.file.endsWith('.ico'));
  if (source === undefined) {
    throw new Error(`[desktop-config] the shell face names no .ico among ${icon.join(', ')}, and the bundle packs an icon only from ${ICONS_ROOT}/${ICON_NAME}`);
  }
  if (source.file !== ICON_NAME) laid.push({ file: ICON_NAME, from: source.from });
  return laid;
}

function cardWithout(card, keys) {
  const held = { ...card };
  for (const key of keys) delete held[key];
  return held;
}

/// A leaf the shell face states and the card tauri merges over states too is stated once: the face is the one place this
/// chain states it, so the merged card is taken down to the leaves that face leaves alone.
export function mergedCard() {
  const at = join(shellCrateDirectory(), ROOT_CONFIG_NAME);
  if (!existsSync(at)) {
    throw new Error(`[desktop-config] ${at} stands nowhere, and it is the card tauri merges this card over`);
  }
  return cardWithout(JSON.parse(readFileSync(at, 'utf8')), SHELL_FACE_KEYS);
}

const BENCH_ARTIFACTS = ['node_modules', '.git'];

const SHELL_BUILD_SCRIPT = 'build:desktop';

function copyTree(from, into, skip = BENCH_ARTIFACTS, held = new Set()) {
  if (!existsSync(from)) return;
  mkdirSync(into, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (skip.includes(entry.name)) continue;
    const source = join(from, entry.name);
    const destination = join(into, entry.name);
    if (entry.isDirectory()) {
      copyTree(source, destination, held.has(source) ? BENCH_ARTIFACTS : skip, held);
      continue;
    }
    if (!entry.isFile()) continue;
    writeFileSync(destination, readFileSync(source));
  }
}

const HOST_MANIFEST = 'package.json';

function hostBase(segments) {
  return segments.slice(0, -2);
}

function treeMembers(card) {
  const root = dirname(card);
  const held = new Map();
  for (const entry of readFileSync(card, 'utf8').split(/\r?\n/)) {
    const where = /^\s*-\s*"([^"]+)"\s*$/u.exec(entry)?.[1];
    if (where === undefined) continue;
    const star = where.indexOf('*');
    if (star === -1) {
      held.set(plainPath(where), plainPath(where).split('/'));
      continue;
    }
    const prefix = where.slice(0, where.lastIndexOf('/', star) + 1);
    const at = join(root, ...plainPath(prefix).split('/').filter(Boolean));
    if (!existsSync(at)) continue;
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      if (!entry.isDirectory() || BENCH_ARTIFACTS.includes(entry.name)) continue;
      const place = plainPath(`${prefix}${entry.name}`);
      if (!existsSync(join(root, ...place.split('/'), TREE_PACKAGE_MANIFEST))) continue;
      held.set(place, place.split('/'));
    }
  }
  return held;
}

function cardsBelow(at) {
  const cards = [];
  if (existsSync(join(at, TREE_PACKAGE_MANIFEST))) cards.push(at);
  if (!existsSync(at)) return cards;
  for (const entry of readdirSync(at, { withFileTypes: true })) {
    if (!entry.isDirectory() || BENCH_ARTIFACTS.includes(entry.name)) continue;
    cards.push(...cardsBelow(join(at, entry.name)));
  }
  return cards;
}

function neighbours(frontend, workspace, tree) {
  const frontendDir = workspace.get(relative(tree, frontend).split(sep).join('/'));
  const base = frontendDir === undefined ? [] : hostBase(frontendDir);
  const within = (segments) => base.every((segment, at) => segments[at] === segment);
  const carried = new Map();
  for (const [place, segments] of workspace) {
    if (segments === frontendDir) continue;
    if (!existsSync(join(tree, ...segments))) {
      throw new Error(
        `[desktop-config] the workspace lists ${place}, and ${join(tree, ...segments)} stands nowhere for the bench to carry it from`,
      );
    }
    carried.set(within(segments) ? segments.slice(base.length).join('/') : place, segments);
  }
  for (const [place, segments] of reachedCards(join(tree, ...base), base, workspace)) {
    if (carried.has(place)) continue;
    carried.set(place, segments);
  }
  return { carried, frontend: frontendDir === undefined ? undefined : frontendDir.join('/'), base };
}

function reachedCards(at, base, workspace) {
  const listed = new Set([...workspace.values()].map((segments) => segments.join('/')));
  return cardsBelow(at)
    .map((card) => relative(at, card).split(sep).filter(Boolean))
    .filter((segments) => !listed.has([...base, ...segments].join('/')))
    .map((segments) => {
      const place = [...base, ...segments];
      return [place.join('/') === '' ? '.' : place.join('/'), place];
    });
}

function neighbour(host, tree, [place, segments], base = []) {
  copyTree(join(tree, ...segments), join(host, ...base, ...place.split('/')));
}

function treeOfPlace(at) {
  const held = absorbedProjects();
  const shell = laidTree(held[0]);
  return held.find((entry) => mirrorRoot(entry) === at || laidTree(entry) === at)
    ?? held.find((entry) => entry.id === held[0].id && (at === shell || at.startsWith(`${shell}\\`) || at.startsWith(`${shell}/`)));
}

function hostCard(tree) {
  const project = treeOfPlace(tree);
  const text = project === undefined ? null : mirrorCardOf(project, HOST_MANIFEST);
  const named = text === null ? undefined : JSON.parse(text).name;
  return `${JSON.stringify({ name: typeof named === 'string' && named !== '' ? named : 'shell-bench', private: true }, null, 2)}\n`;
}

export function webUiBench() {
  const tree = laidTree(absorbedProjects()[0]);
  const { card, bench: named } = shellFace();
  if (typeof named !== 'string' || named === '') {
    throw new Error('[desktop-config] the shell face names no bench, so nothing says where its frontend is built');
  }
  const root = absorbedProjects()[0].root.split('/');
  const held = named.split('/');
  const rest = held.slice(root.length);
  if (root.some((segment, at) => held[at] !== segment) || rest.length === 0) {
    throw new Error(
      `[desktop-config] the shell face names its bench as ${JSON.stringify(named)}, and a bench is the shell tree's own root followed by the place its frontend stands`,
    );
  }
  const host = tree;
  if (rest.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new Error(
      `[desktop-config] the shell face names its bench as ${JSON.stringify(named)}, and the place its frontend stands at is no segment a path is written from`,
    );
  }
  const bench = join(host, ...rest);
  return { bench, card, host, tree };
}

/// A name the card writes begins with the root of the tree that card belongs to, and that root is where the take lays the
/// tree: a name stated `.lvpa/mirror/openbitfun/icons/閳ヮ泦 or `.lvpa/mirror/openbitfun/Entitlements.plist` stands on the tree.
/// A name the card writes without a tree root is a place on the crate the card belongs to, not on the repository root beside
/// it. A place on the product the chain builds itself falls away: that product is built where the bench stands, and the card
/// reads it there rather than here.
function rootedPath(name) {
  const segments = name.split('/');
  const declared = absorbedProjects().find((project) => segments
    .slice(0, project.root.split('/').length)
    .every((segment, at) => segment === project.root.split('/')[at]));
  const at = declared === undefined
    ? resolve(shellCrateDirectory(), name)
    : join(laidTree(declared), ...segments.slice(declared.root.split('/').length));
  const product = resolve(builtDist()).toLowerCase();
  if (at.toLowerCase() === product || at.toLowerCase().startsWith(`${product}\\`)) return null;
  if (!existsSync(at)) {
    throw new Error(`[desktop-config] ${name} is written against a tree, and the tree the card belongs to carries none at ${at}`);
  }
  return at;
}

/// A name a card states, read as a place from where the card stands: a target that climbs above the card names no place
/// this chain lays a member at.
export function plainPath(named) {
  const held = [];
  for (const segment of named.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (held.length === 0) return `../${held.join('/')}`;
      held.pop();
      continue;
    }
    held.push(segment);
  }
  return held.join('/');
}

/// Every directory one card states as a place its scripts run a command in: the `--dir` a package manager is handed.
export function dirCommands(text) {
  const held = [];
  let card;
  try {
    card = JSON.parse(text);
  } catch {
    return held;
  }
  for (const command of Object.values(card.scripts ?? {})) {
    if (typeof command !== 'string') continue;
    for (const found of command.matchAll(/--dir\s+(\S+)/gu)) held.push(found[1].replace(/^['"]|['"]$/gu, ''));
  }
  return held;
}

/// The frontend is built where the bench it is built from stands, and the card this chain states reads that dir: one place
/// states where the product lands, so no step carries a second copy of it to a dir of its own.
function builtDist() {
  return join(webUiBench().bench, BUILD_OUTPUT);
}

const BUILD_OUTPUT = 'dist';

/// A card lists its members by the place each stands at below the card that lists them, so the link a member is read through
/// counts to that place: `base` is the directory the laid card stands at, and a member outside it is no row that card can
/// name.
function memberRows(base, members) {
  return members.map((segments) => {
    if (segments.slice(0, base.length).some((segment, at) => segments[at] !== base[at])) {
      throw new Error(
        `[desktop-config] a member stands at ${segments.join('/')}, outside ${base.length === 0 ? 'the card' : base.join('/')}, ` +
          'and the card laid there lists its members by the place each stands at below it',
      );
    }
    const at = plainPath(segments.slice(base.length).join('/'));
    return at === '' ? '.' : at;
  });
}

function memberCards(tree) {
  const project = treeOfPlace(tree);
  const cards = new Map();
  if (project === undefined) return cards;
  for (const where of cardsBelow(join(mirrorRoot(project), ...shellCrateRoot(project).split('/')))) {
    const at = relative(mirrorRoot(project), join(where, TREE_PACKAGE_MANIFEST)).split(sep).join('/');
    cards.set(at, { text: readFileSync(join(where, TREE_PACKAGE_MANIFEST), 'utf8') });
  }
  return cards;
}

function writeMembers(host, bench, tree, from, listed) {
  const cards = memberCards(tree);
  const reached = new Set();
  for (const where of listed.keys()) {
    const text = cards.get(`${where}/${TREE_PACKAGE_MANIFEST}`)?.text;
    if (text === undefined) continue;
    reached.add(where);
    for (const named of dirCommands(text)) {
      const at = plainPath(`${where}/${named}`);
      if (at.startsWith('..')) continue;
      if (cards.get(`${at}/${TREE_PACKAGE_MANIFEST}`) === undefined) continue;
      reached.add(at);
    }
  }
  const read = new Map([...listed, ...[...reached].map((where) => [where, where.split('/')])]);
  const { carried, frontend, base } = neighbours(from, read, tree);
  const roots = new Set([...carried.values(), ...(frontend === undefined ? [] : [frontend])]);
  const members = [...read.keys()].filter(
    (where) => cards.get(`${where}/${TREE_PACKAGE_MANIFEST}`) !== undefined
      || existsSync(join(tree, ...where.split('/'), TREE_PACKAGE_MANIFEST)),
  );
  const inner = members
    .map((where) => [where, join(tree, ...where.split('/'), 'pnpm-workspace.yaml')])
    .filter(([, card]) => existsSync(card))
    .flatMap(([where, card]) => [...treeMembers(card)].map(([place]) => `${where}/${place}`));
  const benchMembers = [...new Set([...members, ...inner])].filter(
    (where) => cards.get(`${where}/${TREE_PACKAGE_MANIFEST}`) !== undefined
      || existsSync(join(tree, ...where.split('/'), TREE_PACKAGE_MANIFEST)),
  );
  const rows = memberRows(base, benchMembers.map((where) => where.split('/')));
  rmSync(host, { recursive: true, force: true });
  for (const entry of carried) {
    neighbour(host, tree, entry, base);
  }
  copyTree(join(tree, ...base), join(host, ...base), BENCH_ARTIFACTS, roots);
  mkdirSync(host, { recursive: true });
  for (const where of read.keys()) {
    const at = join(host, ...base, ...where.split('/'), TREE_PACKAGE_MANIFEST);
    if (existsSync(at)) continue;
    const text = cards.get(`${where}/${TREE_PACKAGE_MANIFEST}`)?.text;
    if (text === undefined) continue;
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, text, 'utf8');
  }
  writeFileSync(join(host, HOST_MANIFEST), hostCard(tree));
  writeFileSync(join(host, 'pnpm-workspace.yaml'), `packages:\n${rows.map((where) => `  - ${JSON.stringify(where)}\n`).join('')}`);
}

/// The root is handed whole: the bundle writes its package below the root it resolves every relative path from, and a place
/// written against one root but handed from another puts the package where no step of this chain reads. The bundle does not
/// write into the tree the root is laid on, so the root is laid there. A launch reads the frontend out of one of two places
/// and reads nothing from the other, so the card states only the one that launch reads.
export function shellConfig(command) {
  const { bench } = webUiBench();
  const card = shellFace();
  const base = mergedCard();
  const product = productName(card.card.productName);
  const icons = laidIcons(card.card.bundle?.icon ?? []);
  rmSync(APP_ROOT, { recursive: true, force: true });
  mkdirSync(APP_ROOT, { recursive: true });
  const path = rootConfigPath();
  rmSync(path, { force: true });
  const build = command === 'dev'
    ? {
      beforeDevCommand: `pnpm --dir ${landedBench(bench)} run dev`,
      devUrl: card.card.build?.devUrl,
    }
    : { frontendDist: builtDist() };
  const config = {
    ...base,
    productName: product,
    identifier: card.card.identifier ?? base.identifier,
    version: crateSeries(),
    mainBinaryName: shellCrate(),
    build,
    bundle: {
      ...cardWithout(base.bundle ?? {}, BUNDLE_FACE_KEYS),
      icon: icons.map((held) => `${ICONS_ROOT}/${held.file}`),
    },
  };
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  for (const held of icons) {
    mkdirSync(join(APP_ROOT, ...ICONS_ROOT.split('/')), { recursive: true });
    writeFileSync(join(APP_ROOT, ...ICONS_ROOT.split('/'), held.file), readFileSync(held.from));
  }
  return { path, config, dist: builtDist() };
}

function productName(named) {
  if (typeof named !== 'string' || named === '') {
    throw new Error('[desktop-config] the shell face states no productName, so the package tauri writes stands named nowhere');
  }
  return named;
}

/// The one command that builds the frontend the card states: the bench the shell face names, run by the script its card
/// declares. Tauri starts no command of its own, so the chain that answers for this dist is the only place it is built.
export function shellBuildCommand() {
  const { bench } = webUiBench();
  const at = landedBench(bench);
  const card = JSON.parse(readFileSync(join(bench, TREE_PACKAGE_MANIFEST), 'utf8'));
  const stated = card.scripts?.[SHELL_BUILD_SCRIPT];
  if (typeof stated !== 'string' || stated === '') {
    throw new Error(
      `[desktop-config] ${join(bench, TREE_PACKAGE_MANIFEST)} declares no \`${SHELL_BUILD_SCRIPT}\` script, so the frontend the ` +
        'card states is built by no command this chain can name',
    );
  }
  return `pnpm --dir ${at} run ${SHELL_BUILD_SCRIPT}`;
}

function landedBench(bench) {
  if (!existsSync(join(bench, TREE_PACKAGE_MANIFEST))) {
    throw new Error(
      `[desktop-config] ${bench} carries no ${TREE_PACKAGE_MANIFEST}, so the card states a frontend command in a place pnpm resolves no package at`,
    );
  }
  return bench.split('\\').join('/');
}
