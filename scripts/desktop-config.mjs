import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  REPO_ROOT,
  TREE_PACKAGE_MANIFEST,
  absorbedProjects,
  mirrorRoot,
  projectRoot,
  shellFace,
  shellFrame,
  settleRoot,
  snapshotMemberText,
  snapshotSections,
} from './absorbed-sources.mjs';
import { targetDir, targetPath } from './target-dir.mjs';

export { REPO_ROOT };

export const WORK_DIR = targetPath('run');
export const APP_ROOT = join(WORK_DIR, 'app');
export const RUN_DIR = 'run';
export const BENCH_ROOT = WORK_DIR;
export const BUNDLE_PATH = 'release/bundle';

const TREE_GENERATED = ['gen', 'target', '.tauri', 'dist'];

function inside(root, path) {
  const normalized = resolve(path);
  return normalized === resolve(root) || normalized.startsWith(`${resolve(root)}${sep}`);
}

export function knownTreeArtifacts() {
  const found = new Set();
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const nested = join(dir, entry.name);
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      if (TREE_GENERATED.includes(entry.name)) {
        found.add(nested.split('\\').join('/'));
        continue;
      }
      walk(nested);
    }
  };
  for (const project of absorbedProjects()) walk(mirrorRoot(project));
  return found;
}

export function treeArtifacts(before) {
  const now = knownTreeArtifacts();
  if (before === undefined) return [...now].sort();
  return [...now].filter((path) => !before.has(path)).sort();
}

export function assertOutsideTrees(path, what) {
  for (const project of absorbedProjects()) {
    const tree = projectRoot(project);
    if (inside(tree, path)) {
      throw new Error(
        `[desktop-config] ${what} is ${path}, which stands inside ${tree}: an absorbed tree is no build root, so nothing tauri ` +
          'writes lands there and this pass stops before it writes one',
      );
    }
  }
  return path;
}

export function bundleDir() {
  return targetPath(...BUNDLE_PATH.split('/'));
}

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

export function tauriCli() {
  const version = resolvedTauriVersion();
  const held = [join(REPO_ROOT, MODULES, ...CLI.split('/'))];
  const named = held.map((directory) => [directory, launcher(directory)]).find(([, bin]) => bin !== null);
  if (named !== undefined) return join(named[0], named[1]);
  throw new Error(
    `[desktop-config] pnpm-lock.yaml resolves ${CLI}@${version}, and this checkout holds no package.json for it under ` +
      `${held.join(' or ')}; the install step has not run against this checkout`,
  );
}

/// The directory the install lays one tree at inside the host: the shell's own tree is the host itself, and every other
/// tree stands at the place it is read at below the repository root. A window is written from the repository root, so a
/// face the window reaches inside a tree is read at that same relative place inside the host, and a tree laid anywhere
/// else would answer a window's path with nothing.
export function laidTree(project) {
  const declared = absorbedProjects()[0];
  const host = join(targetDir(), RUN_DIR, declared.id);
  if (project.id === declared.id) return host;
  return join(host, ...project.root.split('/').filter((segment) => segment !== ''));
}

/// The directory a copy of a tree is read at: a copy of an absorbed tree is read as that tree, so the place a copy
/// stands at below the repository root is the tree's own declared place, and a file the tree states is read at its
/// declared path whichever copy is spoken of. A copy laid anywhere else would answer a path with nothing the tree says.
export function copyOf(project) {
  return project.root;
}

/// The crate directory of this repository's own seam crates, which is where the shell this repository compiles stands.
export function shellCrateRoot(project) {
  return shellFrame(project).split('/').slice(0, -1).join('/');
}

/// The directory the shell crate is compiled from: the host the install laid the tree at, which is the one directory
/// that carries the tree's crate, its card and the window card this chain merges over. A tree carries no card of its
/// own after the strip walked it, and the bench root is no host of a crate, so neither is a root a build of the shell
/// starts from.
export function shellCrateDirectory() {
  const declared = absorbedProjects()[0];
  return join(targetDir(), RUN_DIR, declared.root, ...shellCrateRoot(declared).split('/'));
}

/// The crate the shell is compiled from, named by `tauri-face.json`: the crate whose directory the tree's
/// own workspace card lists, with the name and the series its card writes. The strip takes that card out of
/// the tree, so it is read out of the copy the take kept, and the workspace's own series answers for a
/// crate that inherits one. `tauri.conf.json` keeps the name `mainBinaryName` carries, so only the series is
/// read here.
function crateSeries() {
  const declared = absorbedProjects()[0];
  const { crate: named } = shellFace();
  const frame = shellCrateRoot(declared);
  const workspace = snapshotMemberText(declared);
  const listed = [...workspace.matchAll(/^\s*"([^"]+)"\s*,?\s*$/gmu)].map((found) => found[1]);
  if (!listed.includes(frame)) {
    throw new Error(`[desktop-config] the workspace card ${declared.id} carries lists no ${frame}, so the shell crate stands stated nowhere`);
  }
  const card = snapshotSections(declared).get(`${frame}/Cargo.toml`)?.text;
  if (card === undefined) {
    throw new Error(`[desktop-config] ${declared.snapshotFile} keeps no card for ${frame}/Cargo.toml, so the shell crate stands stated nowhere`);
  }
  const name = assigned(card, 'name');
  const inherited = /^version\.workspace\s*=\s*true/m.test(card);
  const series = assigned(card, 'version') ?? (inherited ? assigned(readFileSync(join(REPO_ROOT, 'Cargo.toml'), 'utf8'), 'version') : undefined);
  if (name === undefined || series === undefined) {
    throw new Error(`[desktop-config] the card of ${frame} states no package name and series, so no shell is started`);
  }
  if (typeof named.name === 'string' && named.name !== name) {
    throw new Error(`[desktop-config] tauri-face.json names the shell crate ${named.name} and the card of ${frame} names itself ${name}`);
  }
  if (typeof named.version === 'string') return named.version;
  return series;
}

/// The name `tauri.conf.json` carries as the binary it starts, read from the card of the crate it is built
/// from, so the card `tauri-face.json` holds states no name of its own.
function shellCrate() {
  const declared = absorbedProjects()[0];
  const frame = shellCrateRoot(declared);
  const card = snapshotSections(declared).get(`${frame}/Cargo.toml`)?.text ?? '';
  const name = assigned(card, 'name');
  if (name === undefined) {
    throw new Error(`[desktop-config] the card of ${frame} states no package name, so the binary the shell starts stands named nowhere`);
  }
  return name;
}

function assigned(card, key) {
  return card.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]+)"`, 'm'))?.[1];
}

export const ROOT_CONFIG_NAME = 'tauri.conf.json';

export function rootConfigPath() {
  return join(APP_ROOT, ROOT_CONFIG_NAME);
}

/// The place one path of this repository is answered from the card tauri reads: the card it reads is the one
/// standing beside the shell crate, and the card this chain hands it is merged over that one before a single
/// path is answered, so every relative path it states -- `frontendDist`, an icon, a resource, an entitlements
/// file -- is answered from the crate's own directory.
function place(path) {
  return relative(shellCrateDirectory(), path).split('\\').join('/');
}

/// Every path the card carries is this repository's own and every one of them is answered from the shell
/// crate's directory, so a path written from the repository root is restated from that directory. A bundle
/// resource is the one exception, and it is stated by the card tauri reads alone: the build that leaves it is the
/// bench, and the shell face beside the crate's own card names that bench from the directory it stands in.
function anchored(config) {
  const carried = {
    'bundle.macOS.entitlements': false,
    'bundle.icon': true,
    'bundle.macOS.dmg.background': false,
  };
  for (const [path, listed] of Object.entries(carried)) {
    const held = readByPath(config, path);
    if (held === undefined) continue;
    const written = (listed ? held : [held]).map((name) => carry(name));
    setByPath(config, path, listed ? written : written[0]);
  }
  return config;
}

/// One path the card states, restated from the directory the card this chain serves is read at: the card is
/// written from the repository root and is answered from the shell crate's directory, so a path carried
/// unchanged would resolve against the crate and find nothing. A path written under a tree is carried from the copy
/// the install laid the tree at, because the strip keeps no card in the tree itself: a tree laid at its own place inside
/// the host is read there, and one laid under a bench directory of its own is read where that bench stands. A path
/// the tree states as a build input is carried from the settled copy of that file, since the take settles every
/// one of them before the strip walks the tree and the settlement is the one reading the build is run from.
function carry(name) {
  const segments = name.split('/');
  const declared = absorbedProjects().find((project) => segments[0] === project.id);
  if (declared === undefined) {
    const from = join(REPO_ROOT, ...segments);
    if (!existsSync(from)) {
      throw new Error(`[desktop-config] ${name} is written where the shell's card stands and ${from} stands nowhere to carry it from`);
    }
    return place(from);
  }
  const under = segments.slice(1).join('/');
  const from = [join(laidTree(declared), ...segments.slice(1)), join(settleRoot(declared), ...segments.slice(1))]
    .find((at) => existsSync(at));
  if (from === undefined) {
    throw new Error(`[desktop-config] ${name} is written where the shell's card stands and neither the tree laid at ${laidTree(declared)} nor the settlement at ${settleRoot(declared)} carries ${under}`);
  }
  return place(from);
}

function holderOf(config, path) {
  const keys = path.split('.');
  const last = keys.pop();
  return { holder: keys.reduce((held, key) => (held[key] ??= {}), config), last };
}

function readByPath(config, path) {
  return path.split('.').reduce((held, key) => held?.[key], config);
}

function setByPath(config, path, value) {
  const { holder, last } = holderOf(config, path);
  holder[last] = value;
}

const BENCH_NEIGHBOURS = ['design-system', 'scripts'];

const BENCH_ARTIFACTS = ['node_modules', '.git'];

const BUILD_BENCH = 'lvpa-build-bench';

function buildBench(project) {
  return join(targetDir(), BUILD_BENCH, project.id);
}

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

const BENCH_REACHES = ['design-system', 'scripts', 'third_party'];

/// The directory a card on the bench resolves its `../..` against, which is the host root: the segments the tree
/// holds the card at, less its last two, because a member is carried by the place a card standing at its own root
/// reaches it from and every card on the bench stands at least that deep.
function hostBase(segments) {
  return segments.slice(0, -2);
}

/// The members this repository's workspace holds under the tree, each by the place it stands at from the tree root
/// and the segments the tree holds it at. The tree is the root every place in this listing is stated from, so a
/// segment list of one element is the tree's own top directory and the deeper lists are walked from it.
function treeDirectories(tree) {
  const top = new Map();
  for (const entry of readdirSync(tree, { withFileTypes: true })) {
    if (!entry.isDirectory() || BENCH_ARTIFACTS.includes(entry.name)) continue;
    top.set(entry.name, [entry.name]);
  }
  return top;
}

/// The members this repository's workspace lists, each by the place it stands at from the tree root and the
/// segments the tree holds it at. The card states every one of them against the repository root, which is two
/// levels above the tree the bench carries, so the tree's own prefix is read off each entry there: the place a
/// member is carried to and listed by is what that root leaves, and the segments are that same place walked from
/// the tree root. A listed path outside the tree is one no copy beside the frontend answers to and is not a member
/// of the bench, and a member the tree carries no card at is one the bench would list and resolve nowhere.
function listedMembers(tree) {
  const project = treeOfPlace(tree);
  if (project === undefined) return new Map();
  /// A member is listed against the mirror each tree stands at, and the bench carries the tree under its own
  /// root: so the prefix read off an entry is the one part of the mirror root below the work root.
  const parts = mirrorRoot(project).replace(/\\/g, '/').split('/').filter(Boolean);
  const root = parts.slice(parts.lastIndexOf('mirror')).join('/');
  const held = new Map();
  for (const entry of readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8').split(/\r?\n/)) {
    const where = /^\s*-\s*"([^"]+)"\s*$/u.exec(entry)?.[1];
    if (where === undefined) continue;
    if (!where.startsWith(`${root}/`)) continue;
    const place = where.slice(root.length + 1);
    const segments = place.split('/');
    if (!existsSync(join(tree, ...segments, TREE_PACKAGE_MANIFEST))) {
      throw new Error(
        `[desktop-config] this repository's workspace lists ${where}, and ${join(tree, ...segments)} carries no card, so the member the` +
          ' bench would list stands nowhere',
      );
    }
    held.set(place, segments);
  }
  return held;
}

/// The members one tree's own workspace card states, each by the place it stands at from that card's root: a card
/// lists a member either by the one path it stands at or by a pattern whose star names the directories matching it,
/// and a directory matching the pattern is a member exactly as a named one is.
function treeMembers(card) {
  const root = dirname(card);
  const held = new Map();
  for (const entry of readFileSync(card, 'utf8').split(/\r?\n/)) {
    const where = /^\s*-\s*"([^"]+)"\s*$/u.exec(entry)?.[1];
    if (where === undefined) continue;
    const star = where.indexOf('*');
    if (star === -1) {
      held.set(where, where.split('/'));
      continue;
    }
    const prefix = where.slice(0, where.lastIndexOf('/', star) + 1);
    const at = join(root, ...prefix.split('/').filter(Boolean));
    if (!existsSync(at)) continue;
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      if (!entry.isDirectory() || BENCH_ARTIFACTS.includes(entry.name)) continue;
      const place = `${prefix}${entry.name}`;
      if (!existsSync(join(root, ...place.split('/'), TREE_PACKAGE_MANIFEST))) continue;
      held.set(place, place.split('/'));
    }
  }
  return held;
}

/// Every package card a directory carries, and the directory it stands in, at every depth below it.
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

/// The members the bench carries beside its own frontend, each a place from the tree root, the paths the tree holds
/// it at, and the place the frontend itself is laid at, which is the one place no copy is laid beside it.
/// A card on the bench reaches the rest of the tree by a relative path, and a relative path from a card is answered
/// against where that card stands: a card is laid at the place the tree holds it from the root the frontend's own
/// resolution stops at, so the whole subtree of that root is walked, the cards under it are listed as members, and
/// every file beside them is carried along whether it stands in a member or not. A listed member outside that
/// subtree is answered at its own place from the tree root, which is where its card reaches its own neighbours from.
/// How deep a member stands in the tree decides nothing about where a card reaches it; the root a card resolves
/// against decides it. A listed member the tree does not carry is one no copy can be taken from, and the chain stops
/// there.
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

/// The cards the tree holds under one subtree, each with the place it is carried to from the host root: a card the
/// listing already answers to is one the workspace roots of the bench stands over and is skipped, and the rest are
/// the members the tree keeps beside the frontend on packages of its own. The directory the walk starts at is the
/// host root itself, and a card standing there is listed as the dot that root's own card is listed by.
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

/// A member the bench carries beside its own frontend, laid under the bench root at the place the listing names
/// it by, because a card on the bench reaches it two levels above itself: the tree root joined to the segments is
/// where the tree holds it, and the place is stated from that same root.
function neighbour(host, tree, [place, segments], base = []) {
  copyTree(join(tree, ...segments), join(host, ...base, ...place.split('/')));
}

/// The card a workspace with no card of its own carries: a name for the root and nothing else, so a member it
/// stands over is resolved through the closure rather than through a card the tree never wrote for that root.
/// The absorbed tree a directory stands in: a caller names the tree by one of the two places it is read at,
/// the directory the take lands and the mirror the merge writes, and a directory under either answers for
/// the tree rather than for no tree at all.
function treeOfPlace(at) {
  const held = absorbedProjects();
  const places = held.flatMap((entry) => [projectRoot(entry), mirrorRoot(entry)]);
  return held.find((entry) => projectRoot(entry) === at || mirrorRoot(entry) === at)
    ?? held.find((entry) => places.some((place) => at.startsWith(`${place}\\`) || at.startsWith(`${place}/`)));
}

function hostCard(tree) {
  const project = treeOfPlace(tree);
  const text = project === undefined ? undefined : snapshotSections(project).get(HOST_MANIFEST)?.text;
  const named = text === undefined ? undefined : JSON.parse(text).name;
  return `${JSON.stringify({ name: typeof named === 'string' && named !== '' ? named : 'shell-bench', private: true }, null, 2)}\n`;
}

/// The bench the shell's frontend is built on: the tree's frontend mirrored whole under the work root, the
/// neighbours its cards reach laid beside the work root, and its own workspace card and lock written beside
/// them, so a build run on the bench writes outside every absorbed tree. `build.bench` is a host and the place
/// the frontend's card stands inside it: the first segment is the host under the work root, the whole of it is
/// the `bench`, and the rest is the place that frontend stands at in the mirror. The `dist` is the directory
/// the card's own build states, which is `dist` directly under the host: its `outDir` is written from the
/// place the card stands, and that place is two levels below the host. Nothing is laid here: this is where
/// the bench stands, and the step that lays it is the one that clears it first.
export function webUiBench() {
  const tree = mirrorRoot(absorbedProjects()[0]);
  const { card, bench: named } = shellFace();
  if (typeof named !== 'string' || named === '') {
    throw new Error('[desktop-config] the shell face names no bench, so nothing says where its frontend is built');
  }
  const [first, ...rest] = named.split('/');
  if (first === '' || rest.length === 0) {
    throw new Error(
      `[desktop-config] the shell face names its bench as ${JSON.stringify(named)}, and a bench is a host and the place a card stands inside it`,
    );
  }
  const host = join(BENCH_ROOT, first);
  if (rest.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new Error(
      `[desktop-config] the shell face names its bench as ${JSON.stringify(named)}, and the place its frontend stands at is no segment a path is written from`,
    );
  }
  const bench = join(host, ...rest);
  const dist = join(host, 'dist');
  const from = join(tree, ...rest);
  if (!existsSync(from)) {
    throw new Error(`[desktop-config] ${from} stands nowhere, so the shell face has no frontend to build`);
  }
  /// The host the frontend stands at is the one the tree's bench stands at: the bench a build is run on is that
  /// host itself, so the tree reaches it whole rather than a second copy of it beside it.
  return { bench, dist, card, host, tree, from, place: rest };
}

/// The bench laid over what stood there before it: the work root is cleared so the bench holds the members
/// this pass states and nothing a pass before it left, and the next install reads its cards off it. A reader
/// of the bench names where it stands and lays nothing, so a build that has already run on it stands.
export function layWebUiBench() {
  /// The bench the shell face names stands at the host root the tree's own bench stands at: both of them are one
  /// copy of one tree, and a work root that names them as two would lay the same frontend down twice.
  return webUiBench();
}
/// The block this repository's workspace card states under one key, as the lines it states it in and ending at the
/// close of the file: a key the card does not state is one it answers nowhere, and is left unanswered here rather
/// than answered with a word of this script's own.
function workspaceBlock(key) {
  const lines = readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim().startsWith(`${key}:`));
  if (start === -1) return '';
  const end = lines.findIndex((line, at) => at > start && /^\S/.test(line));
  return `${lines.slice(start, end === -1 ? lines.length : end).join('\n')}\n`;
}

/// The build scripts the bench's own closure holds that this repository's card answers no word for, each with the
/// reason the refusal stands: a no-op `preinstall`, a postinstall that only warns, an accelerator whose consumer
/// already carries a fallback, a native module that loads a prebuilt platform package instead of compiling one, a
/// driver download no card of the bench reaches, and a helper `chmod` that finds no file on this platform. A package
/// whose script none of these answers is one the bench states no word for either, and the chain stops rather than
/// writing a word beside it: a build either runs or does not, and a key nothing decides is one pnpm fills with a
/// placeholder of its own. The list is the closure the bench resolves and nothing else: `pnpm.onlyBuiltDependencies`
/// is what pnpm reads the question out of, and the tree states two entries there this list cannot reach -- `sharp`,
/// whose `install` is a native compile the shell decodes its icons with, and the tree's own root, whose `postinstall`
/// writes the assets the frontend reads -- so neither is a word nobody wrote.
const BENCH_BUILDS_REFUSED = new Map([
  ['@deepseek-ai/dsh-subprocess-local', 'its postinstall chmods node-pty\'s prebuilt helper, which no Windows prebuild carries'],
  ['@google/genai', 'its preinstall is an echo no-op'],
  ['edgedriver', 'a driver download reached through @wdio/utils, which no card of the bench resolves'],
  ['geckodriver', 'a driver download reached through @wdio/utils, which no card of the bench resolves'],
  ['koffi', 'it loads the prebuilt @koromix/koffi-<platform> package and ships no compiled addon of its own'],
  ['msgpackr-extract', 'msgpackr carries it as an optional accelerator and falls back to pure javascript'],
  ['node-pty', 'it ships the prebuilt win32-x64 pty.node it loads'],
  ['protobufjs', 'its postinstall returns before doing anything when the package states no version scheme'],
]);

/// The packages the tree states its build scripts under, as the one key pnpm asks: a name there is a word the tree
/// wrote about its own build, and one answered in the allow list as a refusal is a build the tree asked for and the
/// bench then skipped.
function statedBuilds(host) {
  let card;
  try {
    card = JSON.parse(readFileSync(join(host, TREE_PACKAGE_MANIFEST), 'utf8'));
  } catch {
    return [];
  }
  const stated = card?.pnpm?.onlyBuiltDependencies;
  return Array.isArray(stated) ? stated.filter((name) => typeof name === 'string') : [];
}

/// The names a card states as its dependencies, across every channel a resolver reads: the closure a bench resolves
/// is the one its cards state, and a name stated in any of these is one the install tries to place.
const DEPENDENCY_KEYS = ['dependencies', 'devDependencies', 'optionalDependencies'];

/// The root one package is resolved from, as the lock states it: a member's own directory, and for every package
/// beside it the directory its card stands in. A workspace link stays inside the bench and a registry package stays
/// under the modules directory, which is where the packages a bench resolves actually stand.
const MODULES = 'node_modules';

/// The cards the bench states, each the directory it stands in: the members its workspace card lists, which is the
/// only word about what the bench is made of.
function benchCards(host, members) {
  return members.map((where) => join(host, ...where.split('/'))).filter((at) => existsSync(join(at, TREE_PACKAGE_MANIFEST)));
}

/// The card a package is read from, resolved the way a resolver walks: from the directory asking, up each directory,
/// taking the first place the name stands at, and inside that place the name's own directory. Every directory asked
/// is the one it really stands in, because a package the install placed is a link into the modules directory and its
/// own dependencies stand beside the resolved directory rather than beside the link: a walk that never leaves the
/// link reaches no package the install placed beside it. A name nothing resolves is one the install places nowhere,
/// and says nothing about a build.
function resolvedCard(from, name, host) {
  const start = existsSync(from) ? realpathSync(from) : from;
  for (let at = start; ; at = dirname(at)) {
    const held = join(at, MODULES, ...name.split('/'));
    if (existsSync(join(held, TREE_PACKAGE_MANIFEST))) return realpathSync(held);
    if (at === dirname(at)) return undefined;
  }
  return undefined;
}

/// Every package the bench's closure reaches that states a build script, by name: the members' cards are opened, the
/// names they state are resolved to the cards the install placed, and each of those cards is opened in turn, so the
/// walk covers the closure the bench actually resolves rather than the packages one install happened to refuse. A
/// package stating `install`, `preinstall` or `postinstall` is one holding a script the bench resolves a word about,
/// and a package the bench places nowhere is one no script of it runs here.
function buildScriptPackages(host, members) {
  const found = new Set();
  const seen = new Set();
  const queue = benchCards(host, members);
  while (queue.length > 0) {
    const at = queue.shift();
    if (seen.has(at)) continue;
    seen.add(at);
    let card;
    try {
      card = JSON.parse(readFileSync(join(at, TREE_PACKAGE_MANIFEST), 'utf8'));
    } catch {
      continue;
    }
    const scripts = card?.scripts ?? {};
    if (typeof card?.name === 'string' && ['install', 'preinstall', 'postinstall'].some((key) => typeof scripts[key] === 'string')) {
      found.add(card.name);
    }
    for (const key of DEPENDENCY_KEYS) {
      for (const name of Object.keys(card?.[key] ?? {})) {
        const resolved = resolvedCard(at, name, host);
        if (resolved !== undefined && !seen.has(resolved)) queue.push(resolved);
      }
    }
  }
  return [...found];
}

/// The allow list the bench states: every package the bench's own closure reaches that holds a build script,
/// answered once each. A package this repository's card answers is answered as that card states it, and one it does
/// not answer is refused with the reason above. A package the bench holds a script under and neither answers stops
/// here, because a bench resolving builds on a word nobody wrote is a bench pnpm writes a placeholder into.
function benchAllowBuilds(packages, host) {
  const stated = new Map(
    [...workspaceBlock('allowBuilds').split(/\r?\n/).map((line) => /^\s+(.+?):\s*(.+?)\s*$/.exec(line)).filter(Boolean)]
      .map((found) => [found[1].replace(/^'|'$/g, ''), found[2]]),
  );
  const asked = new Set(statedBuilds(host));
  const answered = new Map([...stated]);
  for (const name of packages) {
    if (answered.has(name) && !asked.has(name)) continue;
    const why = BENCH_BUILDS_REFUSED.get(name);
    if (why === undefined) {
      throw new Error(
        `[desktop-config] the bench's closure holds a build script under ${name}, and neither this repository's card nor this script answers it, ` +
          'so the install that follows resolves a build nobody decided',
      );
    }
    answered.set(name, asked.has(name) ? true : false);
  }
  return answered;
}

/// The bench laid: the work root cleared of the pass before it, the members the frontend's cards reach laid
/// beside it, the frontend mirrored on it, and the workspace card and lock written beside them, so one reading of
/// the bench stands here and the build that runs on it reads its members out of a workspace of its own. A member
/// is listed by the place it stands at from that root, which is where it was carried to and not the deeper place
/// the tree keeps it at, the frontend by the place it is mirrored to, and no place the bench carries no card at is
/// listed: a member the listing cannot resolve is one no workspace of the bench stands over.
/// The places one card's own commands point at: a card that reaches a neighbour by the directory it stands at
/// names that neighbour as a member the build reads, and a workspace that stood those members nowhere would
/// have the build run over a directory no card answers for. Only the tree's own directories count, because a
/// place above it is one this bench does not carry.
/// A place written with `/` as its separator, with the `.` and `..` segments a card may spell left resolved
/// against the place the card stands at: a card states its neighbour from where it is, and the workspace lists
/// every member from the tree root.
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
    for (const found of command.matchAll(/--dir\s+(\S+)/g)) held.push(found[1].replace(/^['"]|['"]$/g, ''));
  }
  return held;
}

function writeMembers(host, bench, tree, from, listed) {
  const reached = new Set();
  const project = treeOfPlace(tree);
  const cards = project === undefined ? new Map() : snapshotSections(project);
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
  const builds = benchAllowBuilds(buildScriptPackages(host, benchMembers), host);
  rmSync(host, { recursive: true, force: true });
  for (const entry of carried) {
    neighbour(host, tree, entry, base);
  }
  copyTree(join(tree, ...base), join(host, ...base), BENCH_ARTIFACTS, roots);
  /// A member's card is read off the snapshot rather than off the tree, because the strip takes every card
  /// out of the tree and the bench is the mirror: what stands here answers for the place the workspace lists
  /// even where the tree it was taken from answers for that place with nothing.
  for (const where of read.keys()) {
    const at = join(host, ...base, ...where.split('/'), TREE_PACKAGE_MANIFEST);
    if (existsSync(at)) continue;
    const text = cards.get(`${where}/${TREE_PACKAGE_MANIFEST}`)?.text;
    if (text === undefined) continue;
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, text, 'utf8');
  }
  writeFileSync(join(host, HOST_MANIFEST), hostCard(tree));
  writeFileSync(
    join(host, 'pnpm-workspace.yaml'),
    `packages:\n${benchMembers.map((where) => `  - ${JSON.stringify(where)}\n`).join('')}allowBuilds:\n${[...builds]
      .map(([name, build]) => `  ${JSON.stringify(name)}: ${build}\n`)
      .join('')}`,
  );
}

export function shellConfig() {
  const { bench, dist } = webUiBench();
  const base = mergedCard();
  const paths = anchored(base);
  assertOutsideTrees(APP_ROOT, 'the tauri application root');
  rmSync(APP_ROOT, { recursive: true, force: true });
  mkdirSync(APP_ROOT, { recursive: true });
  const path = rootConfigPath();
  const config = {
    version: crateSeries(),
    mainBinaryName: shellCrate(),
    build: {
      beforeDevCommand: `pnpm --dir ${relative(REPO_ROOT, bench).split('\\').join('/')} run dev`,
      beforeBuildCommand: `pnpm --dir ${relative(REPO_ROOT, bench).split('\\').join('/')} run build:desktop`,
      frontendDist: place(dist),
    },
    bundle: {
      ...restatedPaths(paths),
    },
  };
  assertStated(config, paths);
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  return { path, config, dist };
}

/// The leaves the card tauri reads states from the repository root, as this chain states them from the
/// directory the crate stands in: that card is read out of the crate's directory, so a path written from the
/// repository root answers nowhere there, and this card is the one place it is answered. Only a leaf that is
/// a path is restated; every leaf beside it states a value this directory says nothing about, so it is left
/// to the card that already states it, and one that card does not state is left absent here rather than
/// answered with a word of this script's own.
const RESTATED_PATHS = ['icon', 'macOS.entitlements', 'macOS.dmg.background', 'resources'];

function restatedPaths(card) {
  const paths = {};
  for (const path of RESTATED_PATHS) {
    const held = readByPath(card.bundle ?? {}, path);
    if (held !== undefined) setByPath({ bundle: paths }, `bundle.${path}`, held);
  }
  return paths;
}

/// The keys this chain states whole where the card tauri reads carries them already and no place can answer for
/// each leaf: `version` overrules the series beside it, and a path the card tauri reads states from the repository
/// root is restated here because that card is read from the crate's directory and that path answers nowhere
/// there. Every other leaf kept beside them is written against a place this chain answers from.
const OVERRULED = new Set(['version', 'bundle.icon', 'bundle.macOS.entitlements', 'bundle.macOS.dmg.background', 'bundle.resources']);

function overruled(path) {
  return [...OVERRULED].some((key) => path === key || path.startsWith(`${key}.`));
}

function leavesOf(state, prefix = '', held = new Map()) {
  for (const [key, value] of Object.entries(state)) {
    const path = prefix === '' ? key : `${prefix}.${key}`;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      leavesOf(value, path, held);
      continue;
    }
    held.set(path, value);
  }
  return held;
}

function assertStated(config, base) {
  const stated = leavesOf(base);
  const repeated = [...leavesOf(config)].filter(([path, value]) => !overruled(path) && stated.has(path) && stated.get(path) === value);
  if (repeated.length !== 0) {
    throw new Error(
      `[desktop-config] the card this chain serves states ${repeated.map(([path]) => path).join(', ')}, and tauri reads that same leaf out of the card it already holds`,
    );
  }
  return config;
}

/// The card the shell crate carries, which tauri reads out of the crate's own directory and merges this
/// chain's card over: the card is read where tauri reads it, so a leaf read here is the leaf it will answer.
function mergedCard() {
  const declared = absorbedProjects()[0];
  const at = join(shellCrateDirectory(), ROOT_CONFIG_NAME);
  if (existsSync(at)) return JSON.parse(readFileSync(at, 'utf8'));
  /// This repository composes the window itself, and the card that carried it before the strip walked the tree is the
  /// one standing over the crate, in the copy the install laid it: that copy is the tree's last word on the window, and
  /// it is read exactly where the card beside the crate no longer stands.
  const bench = join(targetDir(), 'lvpa-build-bench', declared.id, ...shellFrame(declared).split('/'));
  if (existsSync(bench)) return JSON.parse(readFileSync(bench, 'utf8'));
  throw new Error(`[desktop-config] ${at} and ${bench} stand nowhere, and one of them is the card tauri merges this card over`);
}
