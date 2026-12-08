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
  memberLanding,
  mirrorRoot,
  mirrorDirectory,
  patchSource,
  productFace,
  rootCardPath,
  shellFace,
  shellFrameDirectories,
  shellIsGivenUp,
  takeRoot,
  takeDirectory,
  treeAt,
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
  const removed = stripFace(project, mirror, homes, new Set());
  if (removed.length > 0) {
    console.log(`[sync-upstream] ${project.id}: removed ${removed.length} entr(ies) that speak on their own`);
  }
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
  const taken = cards.filter(([where]) => statesTheWorkspace(project, where)).map(([where]) => where);
  const nested = mechanism(project) === 'cargo-workspace' ? nestedWorkspaceRoots(project, cards) : new Set();
  for (const [where, text] of cards) {
    const stated = where === crateCardOf(project) ? treeRootStated(text) : text;
    const held = nested.has(where) ? stated : strippedCard(project, where, stated, taken);
    if (held !== stated) writeFileSync(join(root, ...where.split('/')), held, 'utf8');
  }
  const fields = mechanism(project) === 'cargo-workspace' ? workspaceFields(cards, crateCardOf(project)) : new Map();
  const nestedFields = mechanism(project) === 'cargo-workspace' ? nestedWorkspaceFields(project) : new Map();
  const statesWorkspace = mechanism(project) === 'cargo-workspace' ? crateCardOf(project) : null;
  for (const [where] of cards) {
    const held = readFileSync(join(root, ...where.split('/')), 'utf8');
    const atRoot = where === statesWorkspace;
    const kept = tablesStated(held, atRoot ? fields : nestedFields, atRoot);
    if (kept !== held) writeFileSync(join(root, ...where.split('/')), kept, 'utf8');
  }
  for (const [where] of cards) {
    if (where.split('/').pop() !== TREE_MANIFEST) continue;
    const held = readFileSync(join(root, ...where.split('/')), 'utf8');
    for (const line of splitLines(held)) {
      const stated = PATH_ROW.exec(line);
      if (stated === null) continue;
      const at = resolve(join(mirrorRoot(project), ...where.split('/').slice(0, -1)), ...stated[1].split('/').filter((part) => part !== ''));
      if (existsSync(at)) continue;
      throw new Error(
        `[sync-upstream] ${where} of ${project.id} states ${JSON.stringify(line.trim())}, which resolves to ${at}, and no take carries a tree ` +
          'there: a card this run lays names only the directories the take lays',
      );
    }
  }
}

const INHERITED_FIELD = /^\s*([A-Za-z0-9_-]+)\.workspace\s*=\s*true\s*(?:#.*)?$/u;

function inheritedFields(text) {
  const fields = new Map();
  let head = '';
  for (const line of splitLines(text)) {
    const named = line.trim().match(/^\[([^\]]+)\]$/u);
    if (named !== null) {
      head = named[1];
      continue;
    }
    const inherited = head === 'workspace.package' ? line.match(INHERITED_FIELD) : null;
    if (inherited === null) continue;
    const stated = line.slice(line.indexOf('=') + 1).replace(/^[^"]*"([^"]*)".*/u, '$1').trim();
    fields.set(inherited[1], stated);
  }
  return fields;
}

function workspaceFields(cards, rootCard) {
  const root = new Map(cards).get(rootCard);
  const stated = root === undefined ? new Map() : inheritedFields(root);
  for (const [where, text] of cards) {
    if (where === rootCard) continue;
    for (const [field, held] of inheritedFields(text)) {
      if (!stated.has(field)) stated.set(field, held);
    }
  }
  return stated;
}

function nestedWorkspaceFields(project) {
  const declared = project.sync?.workspacePackage;
  if (declared === undefined) return new Map();
  if (typeof declared !== 'object' || declared === null || Array.isArray(declared)) {
    throw new Error(
      `[sync-upstream] \`sync.workspacePackage\` of ${project.id} is stated as ${JSON.stringify(declared)}, and the fields a nested ` +
        'workspace inherits are an object of stated values',
    );
  }
  const held = new Map();
  for (const [field, value] of Object.entries(declared)) {
    if (typeof value !== 'string' || value === '') {
      throw new Error(`[sync-upstream] \`sync.workspacePackage.${field}\` of ${project.id} states ${JSON.stringify(value)}, and a field a nested workspace inherits states one value`);
    }
    held.set(field, JSON.stringify(value));
  }
  return held;
}

function tablesStated(held, fields, root) {
  const rows = [];
  let head = '';
  let sealing = false;
  let opened = false;
  let stated = false;
  const written = new Set();
  const rustVersion = fields.get('rust-version');
  for (const line of splitLines(held)) {
    const named = line.trim().match(/^\[([^\]]+)\]$/u);
    if (named !== null) {
      if (rustVersion !== undefined && head === 'package' && opened && !stated) rows.push(`rust-version = ${rustVersion}`);
      head = named[1];
      sealing = root && /^workspace(?:\.dependencies)?$/u.test(head);
      opened = head === 'package';
      stated = false;
      rows.push(line);
      if (head === 'workspace.package') {
        for (const [field, value] of fields) {
          rows.push(`${field} = ${value}`);
          written.add(field);
        }
      }
      continue;
    }
    if (head === 'workspace.package' && written.size !== 0) {
      const field = line.trim().match(/^"?([A-Za-z0-9_-]+)"?\s*=/u);
      if (field !== null && written.has(field[1])) continue;
    }
    if (root && head === 'package' && rustVersion !== undefined && /^\s*(?:"rust-version"|rust-version)\s*=/u.test(line)) {
      if (stated) continue;
      rows.push(`rust-version = ${rustVersion}`);
      stated = true;
      continue;
    }
    if (sealing && /^\s*[A-Za-z0-9_-]+\s*=/u.test(line)) continue;
    rows.push(line);
  }
  if (rustVersion !== undefined && head === 'package' && opened && !stated) rows.push(`rust-version = ${rustVersion}`);
  return rows.join('\n');
}

const TAKEN_TABLE = /^[ \t]*\[(?:workspace\.|profile[.\]]|patch[.\]])/;

function statesTheWorkspace(project, where) {
  return where === crateCardOf(project);
}

function treeRootStated(text) {
  const lines = splitLines(text);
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
  }
  return kept.join('\n');
}

function nestedWorkspaceRoots(project, cards) {
  const stated = new Map(cards);
  const root = stated.get(crateCardOf(project)) ?? '';
  const excluded = new Set(
    readCardArray(root, 'exclude').map((entry) => entry.split('/').filter((part) => part !== '' && part !== '.').join('/')),
  );
  return new Set(
    [...stated].filter(([where, text]) => {
      if (where === crateCardOf(project)) return false;
      if (where.split('/').pop() !== TREE_MANIFEST) return false;
      if (!/^[ \t]*\[workspace\][ \t]*$/m.test(text)) return false;
      const directory = where.split('/').slice(0, -1).join('/');
      return excluded.has(directory) || !memberOfRoot(root, directory);
    }).map(([where]) => where),
  );
}

function memberOfRoot(root, directory) {
  return readCardArray(root, 'members')
    .some((entry) => entry === directory || directory.startsWith(`${entry}/`) || entry === (`${directory}`));
}

function readCardArray(text, key) {
  const lines = splitLines(text);
  const opened = lines.findIndex((line) => new RegExp(`^\\s*${key}\\s*=\\s*\\[`, 'u').test(line));
  if (opened === -1) return [];
  const entries = [];
  for (let at = opened + 1; at < lines.length; at += 1) {
    const stated = lines[at].trim();
    if (/^\]/u.test(stated)) break;
    const named = stated.match(/^"([^"]+)"\s*,?\s*(?:#.*)?$/u);
    if (named !== null) entries.push(named[1]);
  }
  return entries;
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
  return removed;
}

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
  const file = mirrorFile(project, entry.file);
  if (file === null) return `${name} anchors on ${entry.file}, and the mirror carries no such source`;
  const source = readFileSync(file, 'utf8');
  const landed = patchSource(source, { replacements: entry.replacements });
  if (landed.text !== source) writeFileSync(file, landed.text, 'utf8');
  const missed = landed.lost.map((one) => `${JSON.stringify(one.find)} stands ${one.count} times`);
  return missed.length === 0
    ? `${name} lands ${landed.stated} statement(s) in ${entry.file}`
    : `${name} lands part of ${entry.file} and ${missed.join(', ')}`;
}

function mirrorFile(project, stated) {
  const inside = treeAt(stated);
  if (inside === null || resolve(inside) !== resolve(mirrorRoot(project))) return null;
  const file = memberLanding(project, stated.split('/').slice(1).join('/'));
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
  const closures = [...new Set(compiledTrees(projects).map((tree) => mirrorRoot(tree)))];
  for (const closure of closures) {
    const environment = pnpmEnvironment();
    run(process.execPath, [pnpmEntry(environment), 'install', '--ignore-scripts', `--dir=${closure}`], closure, environment);
    console.log(`[sync-upstream] frontend: ${APP} reads the closure ${join(closure, TREE_WORKSPACE_CARD)} lays`);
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
