#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  REPO_ROOT,
  TREE_MANIFEST,
  TREE_WORKSPACE_CARD,
  absorbedProjects,
  carriedCardNames,
  crateCardOf,
  crateEntryOf,
  declaredPatchFiles,
  hiddenFromWalk,
  installStepFileOf,
  isDirectoryEntry,
  mechanism,
  mirrorRoot,
  mirrorDirectory,
  patchSource,
  productFace,
  shellFace,
  shellFrameDirectories,
  shellIsGivenUp,
  takeRoot,
  takeDirectory,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { frontendEntries, hostWorkspace, writeFrontendText } from './sync-absorbed-frontend.mjs';
import { VENDOR_SCRIPT, VENDOR_TREE } from './desktop-dev-build.mjs';
import { buildWrapper, cratesLock, seamHostCards, wrapperCardAt } from './install-rustc-wrapper.mjs';
import { wrapperBinary } from './build-environment.mjs';
import { syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';
import { readJsonText, splitLines } from './toml-lines.mjs';
import { standRun, pnpmEnvironment, targetDir, targetPath } from './target-dir.mjs';

const BENCH = 'lvpa-build-bench';

function readJson(at) {
  try {
    return readJsonText(readFileSync(at, 'utf8'), at);
  } catch (error) {
    throw new Error(`[sync-upstream] ${at} does not read as JSON (${error.message})`);
  }
}

function run(command, args, cwd, environment) {
  const settled = standRun(command, args, { cwd, environment, encoding: 'utf8' });
  if (settled.said !== '') process.stderr.write(`${settled.said}\n`);
  return settled;
}

function copyTree(from, to) {
  cpSync(from, to, { recursive: true, verbatimSymlinks: true });
}

export function landTree(project) {
  const at = takeRoot(project);
  mkdirSync(dirname(at), { recursive: true });
  run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPO_ROOT, process.env);
  carryStatedCards(project, at);
  return at;
}

function takeCleared() {
  rmSync(takeDirectory(), { recursive: true, force: true });
}

function mirrorCleared() {
  rmSync(mirrorDirectory(), { recursive: true, force: true });
}

function carryStatedCards(project, at) {
  if (mechanism(project) === 'python-payload') return;
  const held = carriedLines(project);
  for (const [where, section] of carriedTexts(project)) {
    if (held.has(where)) continue;
    const place = join(at, ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (existsSync(place)) continue;
    mkdirSync(dirname(place), { recursive: true });
    writeFileSync(place, section.text, 'utf8');
  }
}

function carriedLines(project) {
  return new Set(carriedCardNames(project).map((key) => key.split('\u0000')[1]));
}

function carriedTexts(project) {
  const root = takeRoot(project);
  const carried = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!hiddenFromWalk(project, entry.name)) walk(join(dir, entry.name), named);
        continue;
      }
      if (entry.name !== TREE_MANIFEST || hiddenFromWalk(project, entry.name)) continue;
      carried.push([named, { text: readFileSync(join(dir, entry.name), 'utf8') }]);
    }
  };
  if (existsSync(root)) walk(root, '');
  return carried;
}

function mirroredHomes(projects) {
  return new Set(projects.map((project) => mirrorRoot(project)).filter((root) => existsSync(root)));
}

function stripOne(project, homes) {
  const mirror = mirrorRoot(project);
  if (!existsSync(mirror)) throw new Error(`[sync-upstream] ${mirror} stands nowhere, and the strip acts on the mirror alone`);
  const kept = new Set();
  takeWorkspaceTables(mirror, mechanism(project), kept);
  takeDeclaredWorkspaceTables(project, mirror, declaredWorkspaceTables(project, takeRoot(project)), kept);
  const removed = stripFace(project, mirror, homes, kept);
  if (removed.length > 0) {
    console.log(`[sync-upstream] ${project.id}: removed ${removed.length} entr(ies) that speak on their own`);
  }
}

function declaredWorkspaceTables(project, from) {
  const declared = declaredWorkspaceRows(project);
  if (declared.size === 0) return [];
  const card = declaredWorkspaceCard(project, from, [...declared].join(', '));
  const keys = [];
  let inTable = false;
  for (const line of readFileSync(card, 'utf8').split('\n')) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (header !== null) {
      inTable = header[1].trim() === 'dependencies';
      continue;
    }
    if (!inTable) continue;
    const key = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line);
    if (key !== null && declared.has(key[1])) keys.push(key[1]);
  }
  return keys;
}

function declaredWorkspaceCard(project, from, rows) {
  const card = join(from, ...crateCardOf(project).split('/').filter((part) => part !== '' && part !== '.'));
  if (!existsSync(card)) {
    throw new Error(
      `[sync-upstream] ${card} stands nowhere, and the rows ${rows} the declaration states as workspace dependencies are read ` +
        'off that card alone',
    );
  }
  return card;
}

function takeDeclaredWorkspaceTables(project, root, keys, cut) {
  if (keys.length === 0) return;
  const at = declaredWorkspaceCard(project, root, keys.join(', '));
  const lines = readFileSync(at, 'utf8').split('\n');
  let inTable = false;
  const kept = [];
  for (const line of lines) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (header !== null) inTable = header[1].trim() === 'dependencies';
    const key = inTable ? /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line) : null;
    if (key !== null && keys.includes(key[1])) statedPath(line, cut);
    if (key === null || !keys.includes(key[1])) kept.push(line);
  }
  const text = kept.join('\n');
  if (text !== lines.join('\n')) writeFileSync(at, text, 'utf8');
}

function declaredWorkspaceRows(project) {
  const held = project?.sync?.workspaceDependencies;
  if (held === undefined || held === null) return new Set();
  if (typeof held !== 'object' || Array.isArray(held)) {
    throw new Error(
      `[absorbed-sources] the project \`${project?.id}\` declares \`sync.workspaceDependencies\` as ${JSON.stringify(held)}, ` +
        'which is not an object keyed by the package whose row it states',
    );
  }
  return new Set(Object.keys(held).filter((name) => !name.startsWith('_')));
}

function writeDerivedFace(project, tree) {
  const face = shellFace();
  if (face === null) return;
  const at = join(tree, ...shellFrameDirectories(project));
  if (!existsSync(at)) return;
  const stated = readJson(at);
  const window = derivedWindow(face, tree);
  writeFileSync(at, `${JSON.stringify({ ...stated, ...window }, null, 2)}\n`, 'utf8');
}

function entriesOf(named) {
  if (Array.isArray(named)) return named.map((value) => [value, undefined]);
  return Object.entries(named);
}

function restated(named, at) {
  return entriesOf(named).map(([source, target]) => [resourceAt(at, source), target]);
}

function resourceAt(at, source) {
  const segments = String(source).split('/');
  if (segments[0] === '' || segments[0] === '.' || segments[0] === '..') return String(source);
  return relative(at, join(REPO_ROOT, ...segments)).split('\\').join('/');
}

function derivedWindow(face, tree) {
  const { card } = face;
  const resources = card.bundle?.resources;
  if (resources === undefined) return card;
  return {
    ...card,
    bundle: {
      ...card.bundle,
      resources: Object.fromEntries(restated(resources, resourceRoot(tree))),
    },
  };
}

function resourceRoot(tree) {
  const [root] = String(Object.keys(shellFace().card.bundle.resources)[0] ?? '').split('/');
  const declared = absorbedProjects().find((entry) => entry.id === root);
  return targetPath(BENCH, declared === undefined ? root : declared.id);
}

function mirrorTake(project, from, homes) {
  const to = mirrorRoot(project);
  mkdirSync(dirname(to), { recursive: true });
  copyTree(from, to);
  mirrorPatchSources(project, to);
  strippedCards(project, to, homes);
  console.log(`[sync-upstream] ${project.id}: ${from} stands mirrored at ${to}, carrying what the strip left`);
}

const STRIPPED_CARD = '# [upstream-sync]';

const PATH_ROW = /\bpath\s*=\s*"([^"]*)"/u;

function strippedCards(project, root, homes) {
  const cards = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (hiddenFromWalk(project, entry.name) || homes.has(resolve(dir, entry.name))) continue;
        walk(join(dir, entry.name), named);
        continue;
      }
      if (entry.name !== TREE_MANIFEST || hiddenFromWalk(project, entry.name)) continue;
      cards.push([named, readFileSync(join(dir, entry.name), 'utf8')]);
    }
  };
  walk(root, '');
  const taken = cards.filter(([, text]) => statesTheWorkspace(text)).map(([where]) => where);
  for (const [where, text] of cards) {
    const held = strippedCard(project, where, text, taken);
    if (held !== text) writeFileSync(join(root, ...where.split('/')), held, 'utf8');
  }
}

function statesTheWorkspace(text) {
  return splitLines(text).some((line) => line.trim() === '[workspace]');
}

function strippedCard(project, where, text, taken) {
  const rows = splitLines(text).map((line) => {
    const held = walkedRow(project, where, line, taken);
    return held === null ? line : held;
  });
  return rows.join('\n');
}

function walkedRow(project, where, line, taken) {
  const outside = outsideTheMirror(project, where, line, taken);
  if (outside === null) return null;
  const root = where === TREE_MANIFEST && /^\s*(members|default-members)\s*=/u.test(line);
  return root ? `${STRIPPED_CARD} the member ${outside} leaves` : `${STRIPPED_CARD} ${outside} leaves, and a path row read it`;
}

const EXCLUDED = /^\s*exclude\s*=/u;

function outsideTheMirror(project, where, line, taken) {
  const stated = PATH_ROW.exec(line);
  if (stated === null) return null;
  const at = resolve(join(mirrorRoot(project), ...where.split('/').slice(0, -1)), ...stated[1].split('/').filter((part) => part !== ''));
  const under = relative(mirrorRoot(project), at);
  if (under !== '' && (under.startsWith('..') || isAbsolute(under))) return null;
  if (existsSync(at)) return null;
  const named = (where === TREE_MANIFEST ? under : [where.split('/').slice(0, -1).join('/'), under].filter((part) => part !== '').join('/')).split(sep).join('/');
  return taken.includes(named) || EXCLUDED.test(line) ? null : named;
}

function mirrorPatchSources(project, to) {
  const carriedRoot = join(REPO_ROOT, 'third_party');
  if (!existsSync(carriedRoot)) return;
  for (const entry of readdirSync(carriedRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const carried = join(carriedRoot, entry.name);
    const laid = join(to, 'third_party', entry.name);
    if (resolve(carried) === resolve(laid) || !existsSync(join(carried, TREE_MANIFEST))) continue;
    rmSync(laid, { recursive: true, force: true });
    mkdirSync(dirname(laid), { recursive: true });
    copyTree(carried, laid);
    console.log(`[sync-upstream] ${project.id}: ${entry.name} stands carried here at third_party/${entry.name}`);
  }
}

function windowFace(project) {
  const shell = productFace(project);
  if (shell.face !== 'Window') return null;
  return { directory: shell.directory.split('/').filter((part) => part !== ''), files: [] };
}

function stripFace(project, root, homes, taken) {
  const window = windowFace(project);
  const frame = shellIsGivenUp(project) ? shellFrameDirectories(project) : [];
  const scripts = buildScriptHomes(root);
  const removed = [];
  removed.push(...cutWindowFace(project, root, window));
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (homes.has(resolve(dir, entry.name))) continue;
      if (hiddenFromWalk(project, entry.name) && !taken.has(join(mirrorRoot(project), where, entry.name).split(sep).join('/'))) {
        rmSync(join(dir, entry.name), { recursive: true, force: true });
        removed.push(`${where}${entry.name}`);
        continue;
      }
      if (isDirectoryEntry(entry) && crateEntryOf(project, entry.name, where)) continue;
      if (givenUpFrame(entry, where, frame)) continue;
      if (entry.isDirectory() && scripts.has(`${where}${entry.name}/`)) continue;
      if (entry.isDirectory()) walk(join(dir, entry.name), `${where}${entry.name}/`);
    }
  };
  walk(root, '');
  return removed;
}

function givenUpFrame(entry, where, frame) {
  return where.split('/').filter((part) => part !== '').length === 0 && frame.includes(entry.name);
}

function buildScriptHomes(root) {
  const homes = new Set();
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = `${where}${entry.name}`;
      if (entry.isDirectory()) {
        walk(join(dir, entry.name), `${named}/`);
        continue;
      }
      if (entry.name !== TREE_MANIFEST) continue;
      const stated = readFileSync(join(dir, entry.name), 'utf8').match(/^\s*build\s*=\s*"([^"]+)"/m);
      if (stated === null) continue;
      const parts = stated[1].split(/[\\/]/).filter((part) => part !== '');
      if (parts.length > 1) homes.add(`${where}${parts.slice(0, -1).join('/')}/`);
    }
  };
  walk(root, '');
  return homes;
}

function cutWindowFace(project, root, window) {
  if (window === null) return [];
  const dir = join(root, ...window.directory);
  if (!existsSync(dir)) {
    throw new Error(
      `[sync-upstream] ${dir} stands nowhere, and ${project.id} gives up the window standing there: the input files an installer ` +
        'carries of that window are read at no place',
    );
  }
  const removed = [];
  for (const inside of window.files) {
    const at = join(dir, ...inside.split('/').filter((part) => part !== ''));
    rmSync(at, { recursive: true, force: true });
    removed.push(`${window.directory.join('/')}/${inside}`);
  }
  takeWorkspaceTables(dir, mechanism(project));
  return removed;
}

export function takeWorkspaceTables(dir, mechanismOfTree, cut) {
  const card = join(dir, TREE_MANIFEST);
  if (!existsSync(card)) return;
  if (mechanismOfTree !== 'cargo-workspace') return;
  const lines = readFileSync(card, 'utf8').split('\n');
  if (resolve(dir) === resolve(REPO_ROOT) || resolve(dir) === resolve(targetDir())) return;
  const kept = [];
  let inside = false;
  let taken = false;
  for (const line of lines) {
    if (line.startsWith(SNAPSHOT_SEGMENT)) {
      inside = true;
      continue;
    }
    if (line.startsWith(SNAPSHOT_SEGMENT_END)) {
      inside = false;
      continue;
    }
    if (inside) continue;
    if (/^[ \t]*\[/.test(line)) taken = TAKEN_TABLE.test(line);
    if (!taken) kept.push(line);
    else statedPath(line, cut);
  }
  const text = kept.join('\n');
  if (text !== lines.join('\n')) writeFileSync(card, text, 'utf8');
}

function statedPath(line, cut) {
  const stated = PATH_ROW.exec(line);
  if (stated !== null) cut.add(stated[1].split('/').filter((part) => part !== '' && part !== '.').join('/'));
}

const TAKEN_TABLE = /^[ \t]*\[(?:workspace\.|profile[.\]]|patch[.\]])/;

const SNAPSHOT_SEGMENT = '# >>> lvpa-snapshot';

const SNAPSHOT_SEGMENT_END = '# <<< lvpa-snapshot';

function patches(projects) {
  const declared = declaredPatchFiles();
  const claimed = new Set();
  const landed = [];
  for (const { name, face, files } of declared) {
    const stated = face?.landed;
    if (typeof stated !== 'string' || !stated.includes(':')) {
      landed.push(`${name}: states no \`landed\`, so it names no place and is read by no step`);
      continue;
    }
    if (files.length === 0) {
      landed.push(`${name}: names no source, so it is read by no step`);
      continue;
    }
    for (const entry of files) {
      const anchored = entry.file.split('/')[0];
      const project = projects.find((one) => one.id === anchored);
      if (project === undefined) {
        landed.push(`${name}: names ${entry.file}, and no declared tree stands at ${anchored}`);
        continue;
      }
      claimed.add(project.id);
      landed.push(applyPatch(name, face, entry, project));
    }
  }
  console.log(
    `[sync-upstream] patches: ${declared.length} declaration(s) stand under patches/, `
      + `landing in ${[...claimed].join(', ') || 'no tree'}`,
  );
  for (const where of landed) console.log(`[sync-upstream] patches: ${where}`);
  return new Set(['patched']);
}

function applyPatch(name, face, entry, project) {
  const where = face.landed.split(':')[0].trim();
  if (where !== 'member') return `${name} lands as ${where} and is not read here`;
  if (entry.replacements.length === 0) return `${name} states no body in ${entry.file} and changes no source`;
  const file = mirrorFile(entry.file);
  if (file === null) return `${name} anchors on ${entry.file}, and the mirror carries no such source`;
  const source = readFileSync(file, 'utf8');
  const landed = patchSource(source, { replacements: entry.replacements });
  if (landed.text !== source) writeFileSync(file, landed.text, 'utf8');
  const missed = landed.lost.map((one) => `${JSON.stringify(one.find)} stands ${one.count} times`);
  return missed.length === 0
    ? `${name} lands ${landed.stated} statement(s) in ${entry.file}`
    : `${name} lands part of ${entry.file} and ${missed.join(', ')}`;
}

function mirrorFile(stated) {
  const root = targetDir();
  const file = resolve(join(root, ...stated.split('/').filter((part) => part !== '' && part !== '.')));
  const inside = relative(root, file).split('/').join('/');
  if (inside === '' || inside === '..' || inside.startsWith('../') || isAbsolute(inside)) return null;
  return existsSync(file) ? file : null;
}

function takeLocks(project) {
  const root = takeRoot(project);
  const locks = carriedLocks(root).filter((where) => CRATE_LOCK.test(where));
  for (const where of locks) rmSync(join(root, ...where.split('/')), { force: true });
  if (locks.length > 0) {
    console.log(
      `[sync-upstream] ${project.id}: ${locks.length} lock(s) leave the take, and the root resolves the one lock: ${locks.join(', ')}`,
    );
  }
  return locks;
}

const CRATE_LOCK = /(?:^|\/)Cargo\.lock$/u;

function carriedLocks(root) {
  const held = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== '.git' && entry.name !== 'node_modules') walk(join(dir, entry.name), named);
        continue;
      }
      if (LOCK_FILE.test(entry.name)) held.push(named);
    }
  };
  if (existsSync(root)) walk(root, '');
  return held;
}

const LOCK_FILE = /^lock\.ya?ml$|^pnpm-lock\.ya?ml$|^package-lock\.json$|^npm-shrinkwrap\.json$|^yarn\.lock$|^bun\.lockb?$|^Cargo\.lock$/u;

function take(projects) {
  takeCleared();
  for (const project of projects) landTree(project);
}

function compiledTrees(projects) {
  return projects.filter((project) => mechanism(project) !== 'python-payload');
}

function landMirror(project, homes) {
  const take = takeRoot(project);
  if (!existsSync(take)) return;
  writeDerivedFace(project, take);
  takeLocks(project);
  mirrorTake(project, take, homes);
  stripOne(project, homes);
}

function writeCards() {
  const card = frontendEntries();
  syncAbsorbedMembers();
  writeFrontendText(hostWorkspace(), card.nextText);
  console.log(`[sync-upstream] 合成: ${card.packages} frontend member(s) stand in the workspace card this run laid`);
  seamHostCards();
}

const APP = 'src/apps/desktop-nsh';

function installWrapper() {
  buildWrapper();
  wrapperCardAt();
  cratesLock();
  console.log(`[sync-upstream] wrapper: ${wrapperBinary()} is in place`);
}

function frontend(projects) {
  for (const tree of compiledTrees(projects)) {
    const root = mirrorRoot(tree);
    const environment = pnpmEnvironment();
    run(process.execPath, [pnpmEntry(environment), 'install', '--ignore-scripts'], root, environment);
    console.log(`[sync-upstream] frontend: ${APP} reads the closure ${join(root, TREE_WORKSPACE_CARD)} lays`);
  }
  const script = installStepFileOf(VENDOR_TREE, VENDOR_SCRIPT);
  run(process.execPath, [script], dirname(dirname(script)), pnpmEnvironment());
  console.log(`[sync-upstream] vendor: ${VENDOR_SCRIPT} wrote every renderer the app cards name`);
}

function payload() {
  for (const held of syncOpenAlgoFrontend()) {
    console.log(`[sync-upstream] payload: ${held.id} stands landed at ${held.target}, the copy an installer carries`);
  }
}

function compose(projects) {
  mirrorCleared();
  const homes = mirroredHomes(projects);
  for (const project of projects) landMirror(project, homes);
  writeCards();
  installWrapper();
  patches(projects);
  frontend(projects);
  payload();
}

function dissolve() {
  takeCleared();
}

export const STEPS = new Map([
  ['取料', (projects) => take(projects)],
  ['合成', (projects) => compose(projects)],
  ['消融', () => dissolve()],
]);

export function runStep(name) {
  const held = STEPS.get(name);
  if (held === undefined) throw new Error(`[sync-upstream] no step stands under the name ${name}: this run stands still`);
  held(absorbedProjects());
  process.stdout.write(`[sync-upstream] ${name}: done\n`);
}
