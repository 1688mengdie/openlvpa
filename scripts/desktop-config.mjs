import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import {
  REPO_ROOT,
  TREE_PACKAGE_MANIFEST,
  absorbedProjects,
  mirrorRoot,
  shellFace,
  shellFrame,
  snapshotMemberText,
  snapshotSections,
} from './absorbed-sources.mjs';
import { targetDir, targetPath } from './target-dir.mjs';

export { REPO_ROOT };

export const WORK_DIR = targetPath('run');
export const APP_ROOT = join(WORK_DIR, 'app');
export const BUNDLE_PATH = 'bundle';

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
    const tree = mirrorRoot(project);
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
  const stated = process.env.BUNDLE_PROFILE;
  if (stated !== undefined && stated !== '' && !/^[A-Za-z0-9_-]+$/.test(stated)) {
    throw new Error(`[desktop-config] BUNDLE_PROFILE is ${JSON.stringify(stated)}, which is no crate profile name, so no package dir stands under it`);
  }
  return targetPath(stated === undefined || stated === '' ? 'release' : stated, ...BUNDLE_PATH.split('/'));
}

export function productPath() {
  return relative(targetDir(), bundleDir()).split(sep).join('/');
}

export function carriedBundle() {
  return join(targetDir(), ...productPath().split('/'));
}

export function carryBundle() {
  const carried = carriedBundle();
  const tauri = join(shellCrateDirectory(), TREE_GENERATED[1], 'release', ...BUNDLE_PATH.split('/'));
  if (existsSync(carried)) {
    throw new Error(`[desktop-config] ${carried} carries a package before tauri writes one, so the package this chain states would stand over a dir no build made`);
  }
  if (!existsSync(tauri)) {
    throw new Error(`[desktop-config] tauri wrote no package at ${tauri}, so this chain carries nothing to ${carried}`);
  }
  mkdirSync(dirname(carried), { recursive: true });
  renameSync(tauri, carried);
  return carried;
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

const TAURI_PROGRAM = 'tauri';

export function tauriCli() {
  const version = resolvedTauriVersion();
  const held = [join(targetDir(), MODULES, ...CLI.split('/')), join(REPO_ROOT, MODULES, ...CLI.split('/'))];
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

function place(path) {
  return relative(shellCrateDirectory(), path).split('\\').join('/');
}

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

function carry(name) {
  return place(rootedPath(laidTree(absorbedProjects()[0]), name));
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

function treeDirectories(tree) {
  const top = new Map();
  for (const entry of readdirSync(tree, { withFileTypes: true })) {
    if (!entry.isDirectory() || BENCH_ARTIFACTS.includes(entry.name)) continue;
    top.set(entry.name, [entry.name]);
  }
  return top;
}

function listedMembers(tree) {
  const project = treeOfPlace(tree);
  if (project === undefined) return new Map();
  const root = mirrorRoot(project).replace(/\\/g, '/');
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
  const text = project === undefined ? undefined : snapshotSections(project).get(HOST_MANIFEST)?.text;
  const named = text === undefined ? undefined : JSON.parse(text).name;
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
  const from = join(tree, ...rest);
  if (!existsSync(from)) {
    throw new Error(`[desktop-config] ${from} stands nowhere, so the shell face has no frontend to build`);
  }
  return { bench, card, host, tree, from, place: rest };
}

export function layWebUiBench() {
  return webUiBench();
}

function rootedPath(root, name) {
  const segments = name.split('/');
  const declared = absorbedProjects().find((project) => segments[0] === project.root);
  if (declared === undefined) {
    const at = join(REPO_ROOT, ...segments);
    if (!existsSync(at)) {
      throw new Error(`[desktop-config] ${name} is written against a tree, and neither this repository nor a shell tree root carries it`);
    }
    return at;
  }
  return join(laidTree(declared), ...segments.slice(1));
}

function workspaceBlock(key) {
  const lines = readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim().startsWith(`${key}:`));
  if (start === -1) return '';
  const end = lines.findIndex((line, at) => at > start && /^\S/.test(line));
  return `${lines.slice(start, end === -1 ? lines.length : end).join('\n')}\n`;
}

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

const DEPENDENCY_KEYS = ['dependencies', 'devDependencies', 'optionalDependencies'];

const MODULES = 'node_modules';

function benchCards(host, members) {
  return members.map((where) => join(host, ...where.split('/'))).filter((at) => existsSync(join(at, TREE_PACKAGE_MANIFEST)));
}

function resolvedCard(from, name, host) {
  const start = existsSync(from) ? realpathSync(from) : from;
  for (let at = start; ; at = dirname(at)) {
    const held = join(at, MODULES, ...name.split('/'));
    if (existsSync(join(held, TREE_PACKAGE_MANIFEST))) return realpathSync(held);
    if (at === dirname(at)) return undefined;
  }
  return undefined;
}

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
  const rows = memberRows(base, benchMembers.map((where) => where.split('/')));
  const builds = benchAllowBuilds(buildScriptPackages(host, benchMembers), host);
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
  writeFileSync(
    join(host, 'pnpm-workspace.yaml'),
    `packages:\n${rows.map((where) => `  - ${JSON.stringify(where)}\n`).join('')}allowBuilds:\n${[...builds]
      .map(([name, build]) => `  ${JSON.stringify(name)}: ${build}\n`)
      .join('')}`,
  );
}

const DIST_MARKER = 'lvpa-dist-source.json';

/// The frontend is built and installed at the place the card the chain serves states, and the build reads the mirror:
/// this one function states where that place stands, and tauri reads no second copy of it.
function builtDist() {
  const { host } = webUiBench();
  return join(host, 'dist');
}

export function shellConfig() {
  const { bench } = webUiBench();
  const base = mergedCard();
  const paths = anchored(base);
  const dist = builtDist();
  assertOutsideTrees(APP_ROOT, 'the tauri application root');
  rmSync(APP_ROOT, { recursive: true, force: true });
  mkdirSync(APP_ROOT, { recursive: true });
  const path = rootConfigPath();
  const written = join(APP_ROOT, ...BUNDLE_PATH.split('/'));
  const config = {
    version: crateSeries(),
    mainBinaryName: shellCrate(),
    build: {
      beforeDevCommand: `pnpm --dir ${landedBench(bench)} run dev`,
      frontendDist: place(written),
    },
    bundle: {
      ...restatedPaths(paths),
    },
  };
  assertStated(config, paths);
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  return { path, config, dist, written };
}

/// The frontend is built on the mirror and carried to the place the card states, so tauri reads one dir rather than
/// a second checkout of the frontend.
export function carryDist(written) {
  const from = builtDist();
  if (resolve(from) === resolve(written)) return written;
  if (!existsSync(join(from, 'index.html'))) {
    throw new Error(`[desktop-config] the frontend built at ${from} names no index.html, so the card states a dir nothing fills`);
  }
  rmSync(written, { recursive: true, force: true });
  mkdirSync(dirname(written), { recursive: true });
  cpSync(from, written, { recursive: true, verbatimSymlinks: true });
  writeFileSync(join(written, DIST_MARKER), `${JSON.stringify({ source: from.split('\\').join('/') }, null, 2)}\n`);
  return written;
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

const RESTATED_PATHS = ['icon', 'macOS.entitlements', 'macOS.dmg.background', 'resources'];

function restatedPaths(card) {
  const paths = {};
  for (const path of RESTATED_PATHS) {
    const held = readByPath(card.bundle ?? {}, path);
    if (held !== undefined) setByPath({ bundle: paths }, `bundle.${path}`, path === 'resources' ? restatedResources(held) : held);
  }
  return paths;
}

function restatedResources(resources) {
  const held = {};
  for (const [name, placed] of Object.entries(resources)) {
    if (placed === undefined) {
      throw new Error(
        `[desktop-config] the shell face gives ${name} no place under the bundle, and a resource carried into a package stands at a named place`,
      );
    }
    const from = rootedPath(laidTree(absorbedProjects()[0]), name);
    if (!existsSync(from)) {
      throw new Error(
        `[desktop-config] the shell face carries ${name} into the package and ${from} stands nowhere, so the bundle would state a resource no tree gives`,
      );
    }
    held[place(from)] = String(placed);
  }
  return held;
}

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

function mergedCard() {
  const at = join(shellCrateDirectory(), ROOT_CONFIG_NAME);
  if (!existsSync(at)) {
    throw new Error(`[desktop-config] ${at} stands nowhere, and it is the card tauri merges this card over`);
  }
  return JSON.parse(readFileSync(at, 'utf8'));
}
