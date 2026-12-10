#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  REPO_ROOT,
  REPOSITORY_TREE,
  TREE_MANIFEST,
  TREE_WORKSPACE_CARD,
  absorbedProjects,
  buildConfigFiles,
  carriedCardNames,
  crateCardOf,
  crateEntryOf,
  declaredPatchFiles,
  declaredProject,
  hiddenFromWalk,
  installStepFileOf,
  isDirectoryEntry,
  mechanism,
  memberLanding,
  mirrorRoot,
  mirrorDirectory,
  mirrorRootOf,
  patchSource,
  payloadLandingOf,
  productFace,
  rootCardPath,
  seedRootCard,
  seriesHome,
  shellFace,
  shellFrameDirectories,
  shellIsGivenUp,
  takeRoot,
  takeDirectory,
  treeFile,
  treeMember,
} from './absorbed-sources.mjs';
import { managedPythonCard, managedPythonResource } from './prepare-managed-python.mjs';
import { inheritedPackageFields, syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { frontendEntries, hostWorkspace, writeFrontendText } from './sync-absorbed-frontend.mjs';
import { VENDOR_SCRIPT, VENDOR_TREE } from './desktop-dev-build.mjs';
import { buildWrapper, cratesLock, seamHostCards, wrapperCardAt } from './install-rustc-wrapper.mjs';
import { ownEnvironment, wrapperBinary } from './build-environment.mjs';
import { nsh } from './nsh-tool.mjs';
import { buildMiniApp, landMiniApp, payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';
import { readJsonText, splitLines, tableHead, textLines } from './toml-lines.mjs';
import { standRun, chainEnvironment, pnpmEnvironment, targetDir, targetPath } from './target-dir.mjs';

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

const HOST_VARIABLES = [
  ['PATH', 'Path'],
  ['PATHEXT', 'Pathext'],
  ['COMSPEC', 'ComSpec'],
  ['SYSTEMROOT', 'SystemRoot'],
  ['SYSTEMDRIVE', 'SystemDrive'],
  ['WINDIR', 'windir'],
  ['TEMP', 'Temp'],
  ['TMP', 'Tmp'],
  ['APPDATA', 'Appdata'],
  ['LOCALAPPDATA', 'LocalAppdata'],
  ['USERPROFILE', 'UserProfile'],
  ['HOME', 'Home'],
  ['HOMEDRIVE', 'Homedrive'],
  ['HOMEPATH', 'Homepath'],
  ['PROGRAMFILES', 'ProgramFiles'],
  ['PROGRAMFILES(X86)', 'ProgramFiles(x86)'],
  ['PROGRAMDATA', 'ProgramData'],
  ['ALLUSERSPROFILE', 'AllUsersProfile'],
  ['USERNAME', 'UserName'],
  ['USERDOMAIN', 'UserDomain'],
  ['OS', 'Os'],
  ['PROCESSOR_ARCHITECTURE', 'ProcessorArchitecture'],
  ['NUMBER_OF_PROCESSORS', 'NumberOfProcessors'],
  ['COMPUTERNAME', 'ComputerName'],
  ['CARGO_HOME', 'CargoHome'],
  ['RUSTUP_HOME', 'RustupHome'],
  ['CARGO_TARGET_DIR', 'CargoTargetDir'],
  ['RUSTC_WRAPPER', 'RustcWrapper'],
  ['LANG', 'Lang'],
  ['CI', 'Ci'],
  ['GITHUB_PATH', 'GithubPath'],
];

export function hostEnvironment() {
  const held = {};
  for (const [stated, cased] of HOST_VARIABLES) {
    const value = process.env[stated] ?? process.env[cased];
    if (value === undefined) continue;
    held[stated] = value;
    held[cased] = value;
  }
  return chainEnvironment(held);
}

function copyTree(from, to) {
  cpSync(from, to, { recursive: true, verbatimSymlinks: true });
}

export function landTree(project, environment) {
  const at = takeRoot(project);
  mkdirSync(dirname(at), { recursive: true });
  rmSync(at, { recursive: true, force: true });
  run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPO_ROOT, environment);
  run('git', ['-C', at, 'sparse-checkout', 'disable'], REPO_ROOT, environment);
  carryStatedCards(project, at);
  const home = seriesHome();
  carryStatedCards(home, at);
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
  const cards = takenCards(project, to, homes);
  mirrorPatchSources(project, to);
  strippedCards(project, to, cards);
  console.log(`[sync-upstream] ${project.id}: ${from} stands mirrored at ${to}, carrying what the strip left`);
}

function takenCards(project, root, homes) {
  const cards = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (hiddenFromWalk(project, entry.name) || homes.has(resolve(dir, entry.name))) continue;
        walk(join(dir, entry.name), named);
        continue;
      }
      if (entry.name === TREE_MANIFEST && !hiddenFromWalk(project, entry.name)) cards.push([named, readFileSync(join(dir, entry.name), 'utf8')]);
    }
  };
  if (existsSync(root)) walk(root, '');
  return cards;
}

const STRIPPED_CARD = '# [upstream-sync]';

const PATH_ROW = /\bpath\s*=\s*"([^"]*)"/u;

function strippedCards(project, root, cards) {
  const taken = cards.filter(([where]) => statesTheWorkspace(project, where)).map(([where]) => where);
  const stated = new Map(cards);
  const roots = mechanism(project) === 'cargo-workspace' ? workspaceRoots(project, stated) : new Map();
  const stored = [];
  for (const [where, text] of stated) {
    if (!roots.has(where)) {
      stored.push([where, { text, fields: new Map() }]);
      continue;
    }
    stored.push([where, { text, fields: inheritedPackageFields(project, where) }]);
  }
  for (const [where, { text, fields }] of stored) {
    const hole = where === crateCardOf(project) ? treeRootStated(text) : text;
    const kept = tablesStated(strippedCard(project, where, hole, taken), fields, where === crateCardOf(project));
    if (kept !== text) writeFileSync(join(root, ...where.split('/')), kept, 'utf8');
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

function tablesStated(held, fields, sealed) {
  const rows = [];
  let head = '';
  let sealing = false;
  for (const line of splitLines(held)) {
    const named = tableHead(line.trim());
    if (named !== null) {
      head = named;
      sealing = sealed && /^workspace(?:\.dependencies)?$/u.test(head);
      rows.push(line);
      continue;
    }
    if (sealing && /^\s*[A-Za-z0-9_-]+\s*=/u.test(line)) continue;
    if (head === 'package') {
      const field = line.trim().match(/^"?([A-Za-z0-9_-]+)"?\s*=/u);
      if (field !== null && fields.has(field[1])) {
        rows.push(`${field[1]} = ${fields.get(field[1])}`);
        continue;
      }
    }
    rows.push(line);
  }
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

const LISTED_ROW = /^"([^"]*)"\s*,?\s*(?:#.*)?$/u;

function listedRows(text, key) {
  const lines = textLines(text);
  const opened = lines.findIndex((line) => new RegExp(`^\\s*${key}\\s*=\\s*\\[`, 'u').test(line));
  if (opened === -1) return [];
  const rows = [];
  for (const line of lines.slice(opened + 1)) {
    if (/^\s*\]/u.test(line)) return rows;
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const named = trimmed.match(LISTED_ROW);
    if (named === null) {
      throw new Error(`[sync-upstream] \`${key}\` states ${JSON.stringify(trimmed)}, which reads as no entry of that list`);
    }
    rows.push(named[1]);
  }
  throw new Error(`[sync-upstream] \`${key}\` opens a list no line closes`);
}

export function workspaceRoots(project, cards) {
  const product = directoryOf(crateCardOf(project));
  const held = new Map([...cards].map(([where]) => [where, product]));
  for (const [where, text] of cards) {
    if (where === crateCardOf(project)) continue;
    const at = directoryOf(where);
    if (!statesAWorkspace(at, text) || !excludedFromProduct(project, at, cards)) continue;
    for (const [below, above] of held) {
      if (above === product && inDirectory(directoryOf(below), at)) held.set(below, at);
    }
  }
  return held;
}

function inDirectory(at, root) {
  return (root === '' && at !== '') || (root !== '' && (at === root || at.startsWith(`${root}/`)));
}

function excludedFromProduct(project, at, cards) {
  const listed = listedRows(cards.get(crateCardOf(project)) ?? '', 'exclude');
  const named = at.split('/').filter((part) => part !== '');
  return listed.some((entry) => {
    const stated = entry.replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.');
    return stated.length === named.length && stated.every((part, index) => named[index] === part);
  });
}

function statesAWorkspace(at, text) {
  return at !== null && splitLines(text).some((line) => tableHead(line.trim()) === 'workspace');
}

function directoryOf(where) {
  const at = where.lastIndexOf('/');
  return at === -1 ? '' : where.slice(0, at);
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

const PAYLOAD_MECHANISM = 'python-payload';

const MINIAPP_DECLARATION = 'scripts/miniapp-payload.json';

function payloadTree(project) {
  return mechanism(project) === PAYLOAD_MECHANISM;
}

function patches(projects) {
  const declared = declaredPatchFiles();
  const claimed = new Set();
  const landed = [];
  for (const { name, face, place, files } of declared) {
    if (payloadTree(declaredProject(place.tree))) {
      landed.push(`${name}: lands as ${place.landed}, and the payload carries it under ${MINIAPP_DECLARATION}`);
      continue;
    }
    if (face.files?.[0]?.file.startsWith(`${REPOSITORY_TREE}/`)) {
      applyRepositoryPatch(name, files);
      landed.push(`${name}: anchors on ${REPOSITORY_TREE}/, and no take is laid there`);
      continue;
    }
    if (files.length === 0) {
      landed.push(`${name}: names no source, so it is read by no step`);
      continue;
    }
    const project = projects.find((one) => one.id === place.tree);
    if (project === undefined) {
      throw new Error(`[sync-upstream] ${name} lands in ${JSON.stringify(place.tree)}, and no project of this run stands at that id`);
    }
    claimed.add(project.id);
    const notes = files.map((entry) => applyPatch(name, face, entry, project));
    const laid = notes.some((one) => one.laid);
    if (!laid) {
      throw new Error(
        `[sync-upstream] ${name} lands in ${project.id} and lays nothing of it: ${notes.map((one) => one.said).join('; ')}. A declaration lands ` +
          'whole or not at all, so a file of it that stands nowhere and states no body is a rewrite of a source the take does not carry',
      );
    }
    for (const one of notes) landed.push(`${name} ${one.said}`);
  }
  console.log(
    `[sync-upstream] patches: ${declared.length} declaration(s) stand under patches/, `
      + `landing in ${[...claimed].join(', ') || 'no tree'}`,
  );
  for (const where of landed) console.log(`[sync-upstream] patches: ${where}`);
  return new Set(['patched']);
}

function applyRepositoryPatch(name, files) {
  for (const entry of files) {
    const landed = patchSource(entry.file, { landed: null, replacements: entry.replacements.map((one) => ({ ...one, find: one.find.replace(/\r\n/g, '\n') })) }, name);
    const missed = landed.lost.map((one) => `${JSON.stringify(one.find)} stands ${one.count} times`);
    if (missed.length !== 0) {
      throw new Error(`[sync-upstream] ${name} lands part of ${entry.file} and ${missed.join(', ')}, and a file landed in part carries the statements that read what the missed one was to state`);
    }
    const at = join(REPO_ROOT, ...entry.file.split('/'));
    if (readFileSync(at, 'utf8').replace(/\r\n/g, '\n') === landed.text) continue;
    writeFileSync(at, landed.text, 'utf8');
  }
}

function applyPatch(name, face, entry, project) {
  if (entry.body !== undefined) {
    const at = join(mirrorRootOf(project), ...treeMember(entry.file).split('/'));
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, entry.body, 'utf8');
    return { laid: true, said: `writes ${entry.file}` };
  }
  const landed = patchSource(entry.file, { landed: face.landed, replacements: entry.replacements.map((one) => ({ ...one, find: one.find.replace(/\r\n/g, '\n') })) }, name);
  const missed = landed.lost.map((one) => `${JSON.stringify(one.find)} stands ${one.count} times`);
  if (missed.length !== 0) {
    throw new Error(
      `[sync-upstream] ${name} lands part of ${entry.file} and ${missed.join(', ')}, and a declaration lands whole or not at all: a file landed ` +
        'in part carries the statements that read what the missed one was to state',
    );
  }
  if (landed.text === '') return { laid: false, said: `anchors on ${entry.file}, and the mirror carries no such source` };
  const at = join(mirrorRootOf(project), ...treeMember(entry.file).split('/'));
  if (!existsSync(at)) {
    throw new Error(`[sync-upstream] ${name} lands ${landed.stated} statement(s) in ${entry.file}, and that file is no source the take carries`);
  }
  if (landed.text === readFileSync(at, 'utf8').replace(/\r\n/g, '\n')) return { laid: true, said: `lands ${landed.stated} statement(s) in ${entry.file}` };
  writeFileSync(at, landed.text, 'utf8');
  return { laid: true, said: `lands ${landed.stated} statement(s) in ${entry.file}` };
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

function take(projects, environment) {
  takeCleared();
  for (const project of projects) landTree(project, environment);
  managedPython();
}

function compiledTrees(projects) {
  return projects.filter((project) => mechanism(project) !== 'python-payload');
}

/** The python a package carries is taken once, at the digest the card states, before `合成` reads it beside the tree. */
function managedPython() {
  for (const triple of Object.keys(managedPythonCard().assets)) managedPythonResource(triple);
  console.log(`[sync-upstream] python: the interpreter the card states is unpacked below the working root`);
}

function landMirror(project, homes) {
  const take = takeRoot(project);
  writeDerivedFace(project, take);
  takeLocks(project);
  mirrorTake(project, take, homes);
  stripOne(project, homes);
  for (const stated of buildConfigFiles(project)) {
    installStepFileOf(project.id, stated);
  }
}

function writeCards() {
  const card = frontendEntries();
  syncAbsorbedMembers();
  writeFrontendText(hostWorkspace(), card.nextText);
  console.log(`[sync-upstream] 合成: ${card.packages} frontend member(s) stand in the workspace card this run laid`);
  seamHostCards();
}

const APP = 'src/apps/desktop-nsh';

const WEB_TARGET = 'web';

async function webComponent(environment) {
  run(await nsh(environment), ['component', 'add', WEB_TARGET], REPO_ROOT, environment);
}

function installWrapper(environment) {
  buildWrapper(environment);
  wrapperCardAt();
  cratesLock(environment);
  console.log(`[sync-upstream] wrapper: ${wrapperBinary()} is in place`);
}

function frontend(projects, environment) {
  const closures = [...new Set(compiledTrees(projects).map((tree) => mirrorRoot(tree)))];
  for (const closure of closures) {
    const held = pnpmEnvironment(environment);
    run(process.execPath, [pnpmEntry(held), 'install', '--ignore-scripts', `--dir=${closure}`], closure, held);
    console.log(`[sync-upstream] frontend: ${APP} reads the closure ${join(closure, TREE_WORKSPACE_CARD)} lays`);
  }
  const script = installStepFileOf(VENDOR_TREE, VENDOR_SCRIPT);
  run(process.execPath, [script], dirname(dirname(script)), pnpmEnvironment(environment));
  console.log(`[sync-upstream] vendor: ${VENDOR_SCRIPT} wrote every renderer the app cards name`);
}

function payload(projects, environment) {
  const declared = payloadDeclaration();
  const project = payloadProject(declared);
  if (!projects.includes(project)) {
    throw new Error(
      `[sync-upstream] ${MINIAPP_DECLARATION} lands the MiniApp of ${project.id}, and no project of this step stands at that id`,
    );
  }
  const payloadMirror = payloadLandingOf(project);
  landMiniApp(project, declared);
  const product = buildMiniApp(project, declared, environment);
  for (const held of syncOpenAlgoFrontend()) {
    console.log(`[sync-upstream] payload: ${held.id} stands landed at ${held.target} from the product at ${product}`);
  }
  return payloadMirror;
}

async function compose(projects, environment) {
  const own = ownEnvironment(environment);
  mirrorCleared();
  const homes = mirroredHomes(projects);
  for (const project of projects) {
    if (payloadTree(project)) continue;
    landMirror(project, homes);
  }
  payload(projects, own);
  writeCards();
  installWrapper(own);
  patches(projects);
  await webComponent(own);
  frontend(projects, own);
  const card = rootCardPath();
  const seeded = seedRootCard(readJson(card));
  if (readFileSync(card, 'utf8') !== seeded) {
    throw new Error(
      `[sync-upstream] ${card} stands read back as another text than this repository seeds it, and rootCard() of ` +
        'sync-absorbed-members is the one writer of that card',
    );
  }
}

function dissolve() {
  takeCleared();
}

export const STEPS = new Map([
  ['取料', (projects, environment) => take(projects, environment)],
  ['合成', (projects, environment) => compose(projects, environment)],
  ['消融', () => dissolve()],
]);

export async function runStep(name, environment) {
  const held = STEPS.get(name);
  if (held === undefined) throw new Error(`[sync-upstream] no step stands under the name ${name}: this run stands still`);
  await held(absorbedProjects(), environment);
  process.stdout.write(`[sync-upstream] ${name}: done\n`);
}
