#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DECLARATION_PATH,
  REPO_ROOT,
  absorbedProjects,
  buildConfigFiles,
  carriedNames,
  deshellFace,
  lockFiles,
  mirrorRoot,
  packageDirectory,
  projectRoot,
  settleEntries,
  settleRoot,
  settleTaken,
  settleTreesRoot,
  shellFace,
  shellFrame,
  snapshotStrippedAbsence,
  stripRules,
  takeRoot,
} from './absorbed-sources.mjs';
import { caretAllows, caretRange, hostDeclaredRanges, lockFields, lockSections, syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { syncAbsorbedFrontend } from './sync-absorbed-frontend.mjs';
import { tableLines } from './toml-lines.mjs';
import { PUT_BACK, LAND, wrapperBinary, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { targetDir } from './target-dir.mjs';

const NOTICE = join(REPO_ROOT, 'NOTICE');

const BENCH = 'lvpa-build-bench';

function fail(message) {
  process.stderr.write(`[sync-upstream] FATAL: ${message}\n`);
  process.exit(1);
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) fail(`${command} could not start: ${result.error.message}`);
  return result;
}

function copyTree(from, to) {
  cpSync(from, to, { recursive: true, verbatimSymlinks: true });
}

/// A tree is taken whole, so a copy that stands is set aside and taken again: a tree is
/// taken and never written into, and what stands there is the copy before this run.
function landTree(project) {
  const at = takeRoot(project);
  if (existsSync(at)) {
    console.log(`[sync-upstream] ${project.id}: ${at} stands from an earlier run and is replaced whole, so nothing it carries reaches the mirror`);
  }
  rmSync(at, { recursive: true, force: true });
  mkdirSync(dirname(at), { recursive: true });
  const cloned = run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPO_ROOT);
  if (cloned.status !== 0) {
    fail(`${project.id}: ${project.url} on ${project.branch} did not clone: ${(cloned.stderr ?? '').trim().split('\n').slice(-3).join(' ')}`);
  }
  return at;
}

/// The one card a tree states its window in is laid over with the window this repository states for
/// itself, and it is composed here rather than taken as the tree wrote it: the deshell step takes that
/// card out of the tree the mirror reads, so the face the mirror fills answers with is drawn where the
/// tree left it and nowhere else.
function writeDerivedFace(project, tree) {
  const frame = shellFrame(project);
  const named = buildConfigFiles(project).filter((name) => name === frame);
  if (named.length !== 1) {
    fail(`${project.id} carries no ${frame} among its build config files, and ${frame} is the card its window is drawn from`);
  }
  const at = join(tree, ...frame.split('/'));
  if (!existsSync(at)) fail(`${at} stands nowhere in ${project.id}, so the window this repository states stands nowhere`);
  const stated = JSON.parse(readFileSync(at, 'utf8'));
  const window = derivedWindow(project, tree);
  writeFileSync(at, `${JSON.stringify({ ...stated, ...window }, null, 2)}\n`, 'utf8');
}

/// The entries a card names, each with the word the card states beside it: a bundle resource keeps the share it is
/// copied to and a list stands as it is.
function entriesOf(named) {
  if (Array.isArray(named)) return named.map((value) => [value, undefined]);
  return Object.entries(named);
}

/// The entries a card states under one key, each keyed by where it is read from and carrying the word stated
/// beside it when the card states one: a bundle resource is copied to the share its own entry names.
function restated(named, at) {
  return entriesOf(named).map(([source, target]) => [resourceAt(at, source), target]);
}

/// One path a card states, restated from the directory the card is read at: a path the repository root answers is
/// answered from there, and a path already written from a directory below it is carried as the card wrote it.
function resourceAt(at, source) {
  const segments = String(source).split('/');
  if (segments[0] === '' || segments[0] === '.' || segments[0] === '..') return String(source);
  return relative(at, join(REPO_ROOT, ...segments)).split('\\').join('/');
}

/// The window this repository states is drawn into the card tauri reads before the strip takes that card out of
/// the tree the mirror reads: a card the mirror carries and tauri would open is read out of the crate's own
/// directory, so every bundled resource it names is restated from the directory each layer is built on, because
/// tauri answers a resource path with nothing but this face and a path written from the repository root answers
/// nowhere from the crate.
function derivedWindow(project, tree) {
  const { card } = shellFace();
  const resources = card.bundle?.resources;
  if (resources === undefined) return card;
  return {
    ...card,
    bundle: {
      ...card.bundle,
      resources: Object.fromEntries(restated(resources, resourceRoot(project, tree))),
    },
  };
}

/// The directory a bundled resource is answered from, which is the one the layer the build produced is laid on:
/// the bench carries a tree whole, so every directory of it that a card on the tree names stands at that path.
function resourceRoot(project, tree) {
  const [root] = String(Object.keys(shellFace().card.bundle.resources)[0] ?? '').split('/');
  const declared = absorbedProjects().find((entry) => entry.root === root);
  if (declared === undefined) {
    fail(`${root} is named as a bundle resource, and it is no absorbed tree this repository takes`);
  }
  return join(targetDir(), BENCH, declared.id);
}

/// A tree reaches the mirror as the static source the strip and the deshell step left: the entries that face
/// names leave the tree whole and the block it cuts stays in the file it cut, so the mirror keeps the entries
/// a build root, a lock or a card stood at, and every count the strip's own walking compares is taken on one
/// copy. The same table the take reads decides what a tree carries and what the mirror carries, so the two
/// readings are one list.
function mirrorTrees(projects, rootOf) {
  for (const project of projects) {
    const from = rootOf(project);
    const to = mirrorRoot(project);
    rmSync(to, { recursive: true, force: true });
    if (!existsSync(from)) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyTree(from, to);
    for (const where of settleEntries(project, from)) {
      rmSync(join(to, ...where.split('/')), { recursive: true, force: true });
    }
    console.log(`[sync-upstream] ${project.id}: ${from} stands mirrored at ${to}`);
  }
}

function strip(projects) {
  for (const project of projects) {
    const root = projectRoot(project);
    if (!existsSync(root)) continue;
    const removed = stripFace(project, root);
    if (removed.length > 0) {
      console.log(`[sync-upstream] ${project.id}: removed ${removed.length} entr(ies) that speak on their own`);
    }
    if (!existsSync(root)) fail(`${project.id}: the strip left no directory at ${root}, and a tree is stripped rather than deleted`);
  }
  const declaration = JSON.parse(readFileSync(DECLARATION_PATH, 'utf8'));
  if (!Array.isArray(declaration?.projects) || declaration.projects.length === 0) {
    fail(`${DECLARATION_PATH} declares no projects`);
  }
}

/// The one rule face the strip applies, whatever directory it is pointed at: the taken copy and
/// the copy the mirror reads are filtered by the same walk, so neither keeps a build root of its own.
function stripFace(project, root) {
  const face = stripRules(project);
  const shell = new Set(carriedNames(project, root));
  const removed = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const named = `${where}${entry.name}`;
      if (shell.has(entry.name)) continue;
      if (face.spares(entry, root)) {
        walk(full, `${named}/`);
        continue;
      }
      if (face.within(entry.name)) {
        rmSync(full, { recursive: true, force: true });
        removed.push(named);
        continue;
      }
      if (entry.isDirectory()) walk(full, `${named}/`);
    }
  };
  walk(root, '');
  return removed;
}

/// The window one tree was built around leaves the tree the mirror reads: the entries that face names
/// leave the crate directory whole, and the crate that stays a member keeps none of them. The build
/// input those entries are stated in loses the block the face names, so the crate compiles as the
/// backend it is rather than as the shell it was drawn for.
function deshell(projects, rootOf) {
  for (const project of projects) {
    const face = deshellFace(project);
    const absence = snapshotStrippedAbsence(project);
    const within = absence === null
      ? dirname(join(rootOf(project), ...shellFrame(project).split('/')))
      : join(rootOf(project), ...absence.directories[0].split('/').filter((part) => part !== ''));
    for (const name of face.names) {
      const at = join(within, ...name.split('/'));
      if (existsSync(at)) rmSync(at, { recursive: true, force: true });
    }
    const byFile = new Map();
    for (const block of face.blocks) {
      if (!byFile.has(block.file)) byFile.set(block.file, []);
      byFile.get(block.file).push(block);
    }
    for (const [file, blocks] of byFile) {
      const at = join(rootOf(project), ...file.split('/'));
      if (!existsSync(at)) fail(`${project.id} states a block face in ${file} and ${at} stands nowhere`);
      const text = readFileSync(at, 'utf8').replace(/\r\n/g, '\n');
      const cuts = [];
      for (const block of blocks) {
        const opens = text.indexOf(block.opens);
        /// A block the face names and the file no longer carries is a block already taken out: the step
        /// removes it where it stands, so a second pass over a tree this step has already deshelled reads
        /// the absence as its own earlier work rather than as a face standing nowhere.
        if (opens === -1) continue;
        const end = blockEnd(text, opens, block.opens.length);
        if (end === -1) fail(`${project.id}: the block in ${file} closes nowhere, so the face cannot be cut by brace depth`);
        cuts.push([opens, end]);
      }
      /// The boundary lines are read only where a block is about to leave: a file this step already
      /// deshelled carries neither the block nor the lines that stood inside it.
      if (cuts.length > 0) {
        for (const kept of [...new Set(blocks.flatMap((block) => block.retains))]) {
          if (!text.includes(kept)) {
            fail(`${project.id}: ${file} carries no \`${kept}\`, and that line is the boundary the crate stays a member on`);
          }
        }
      }
      let left = text;
      for (const [opens, end] of [...cuts].sort((one, other) => other[0] - one[0])) {
        left = `${left.slice(0, opens)}${left.slice(end)}`;
      }
      writeFileSync(at, left, 'utf8');
    }
  }
}

/// The block a face names ends where the block it states closes. A face states its block by its own text,
/// so the first `{` the opening text carries is where the depth starts, and a block whose text already
/// closes is cut at the end of that text and reaches into nothing after it. A face that states a place
/// rather than a block states no `{` of its own, and its block is the one the depth closes from there on.
function blockEnd(text, from, opensLength) {
  const limit = from + opensLength;
  let at = from;
  while (at < limit && text[at] !== '{') at += 1;
  if (at >= limit) {
    at = text.indexOf('{', limit);
    if (at < 0) return limit;
  }
  let depth = 0;
  for (; at < text.length; at += 1) {
    if (text[at] === '{') depth += 1;
    else if (text[at] === '}') {
      depth -= 1;
      if (depth === 0) return Math.max(at + 1, limit);
    }
  }
  return limit;
}

/// A patch states its head on two words: the domain it lands in, before the colon, and why. The tree is
/// the first segment of the `file` it anchors on, because a file outside every declared tree is a file no
/// take carries -- the head's word names the place the rewritten bytes go, and that is a face rather than
/// a tree, so reading it as the tree would ask a domain to be a repository.
function patches(projects) {
  const files = readdirSync(join(REPO_ROOT, 'patches')).filter((name) => name.endsWith('.patch.json'));
  const claimed = new Set();
  for (const name of files) {
    const face = JSON.parse(readFileSync(join(REPO_ROOT, 'patches', name), 'utf8'));
    if (typeof face?.landed !== 'string' || !face.landed.includes(':')) {
      fail(`patches/${name} carries no \`landed\` head, so nothing says which domain it lands in`);
    }
    if (typeof face.file !== 'string' || face.file === '') {
      fail(`patches/${name} names no \`file\`, so nothing says which tree it anchors in`);
    }
    const anchored = face.file.split('/')[0];
    const project = projects.find((one) => one.id === anchored || one.root === anchored);
    if (project === undefined) {
      fail(`patches/${name} anchors on ${face.file}, whose first segment is no absorbed tree this repository takes`);
    }
    claimed.add(project.id);
  }
  console.log(
    `[sync-upstream] patches: ${files.length} declaration(s) stand under patches/, `
      + `landing in ${[...claimed].join(', ') || 'no tree'}`,
  );
}

/// The one lock a tree carries is taken down where the take meets it: a tree is a heap of static
/// source, and a lock resolved by that tree answers which versions that tree read rather than
/// which versions the merged graph resolves. The files are named by the strip face rather than
/// by one path, so a lock at any depth of any declared tree leaves here and nowhere else.
function dropLocks(project, root) {
  const dropped = lockFiles(project, root);
  for (const where of dropped) {
    rmSync(join(root, ...where.split('/')), { force: true });
  }
  return dropped;
}

/// The taken copy is filtered by the strip, the window this repository states is drawn into it, and the
/// face the tree gives up is taken out, before anything is read out of it: a block face is cut from the
/// same copy the strip already walked, so the file the mirror reads is the file that was cut. Every entry
/// that copy is about to lose is copied out before the first removal, so the merge reads the tree as it
/// was taken and not the copies already stripped.
function stripTaken(project) {
  const source = takeRoot(project);
  const settled = settleTaken(project);
  writeDerivedFace(project, source);
  stripFace(project, source);
  const locks = dropLocks(project, source);
  console.log(`[sync-upstream] ${project.id}: ${settled.length} entr(ies) the strip removes stand at ${settleRoot(project)}`);
  if (locks.length > 0) {
    console.log(`[sync-upstream] ${project.id}: ${locks.length} lock(s) taken down with the strip`);
  }
}

/// The tree the take writes is the taken copy as the strip left it: whatever stood where the mirror
/// reads first is set aside whole, so a build root that stood in it, tracked or copied in by hand,
/// reaches nothing this run writes. A tree whose root names no directory of its own is the taken copy
/// itself, and the strip already ran on it: nothing is copied a second time.
function writeTree(project) {
  const source = takeRoot(project);
  const destination = projectRoot(project);
  if (resolve(source) === resolve(destination)) return;
  if (existsSync(destination)) {
    console.log(`[sync-upstream] ${project.id}: ${destination} stands from an earlier run and is replaced whole, so nothing it carries reaches the mirror`);
  }
  rmSync(destination, { recursive: true, force: true });
  mkdirSync(dirname(destination), { recursive: true });
  copyTree(source, destination);
  if (!existsSync(destination)) {
    fail(`${project.id}: the strip left no directory at ${destination}, and a tree is stripped rather than deleted`);
  }
}

/// The one lock at the repository root is the graph this mirror resolves, and a resolved graph is read off the cards
/// that stand when it is read: a tree taken whole resolved a graph of its own before this repository ever read it, and
/// that reading is what this step takes down, folded into the root. A name the root states a range for is answered at
/// that range, and one it states no range for is answered where the tree resolved it; a name the root's own range
/// answers neither way is reported rather than one tree's series standing over the other's. What stands after this is
/// the reading the next resolution of the root starts from.
/// What one tree's reading adds to the root's are the packages the root answers for nowhere yet, and the sections that
/// tree's lock states beside its packages: a package the root already answers for is the root's to answer, not this
/// tree's to state twice.
/// The one lock at the repository root is the graph this mirror resolves, and a resolved graph is read off
/// the cards that stand when it is read. A tree took its own reading before this repository read it, and that
/// reading is neither the mirror's nor a floor under it: the cards this step wrote are the graph, so the lock
/// is resolved off them and off nothing a tree resolved for itself. What each tree read is stated for the
/// record -- a name it answered at a series the mirror's cards no longer reach is a difference worth seeing --
/// and none of those lines reaches the lock.
function mergeSettledLocks(projects) {
  const at = join(REPO_ROOT, 'Cargo.lock');
  const theirs = new Map();
  for (const project of projects) {
    const source = settledLockAt(project);
    if (!existsSync(source)) {
      fail(
        `${source} stands nowhere, and it is ${project.id}'s own resolved graph: a run of this step alone reads the copies an ` +
          'earlier take settled',
      );
    }
    for (const entry of readLock(source, normalizedLock(readFileSync(source, 'utf8'))).entries.values()) {
      const at_ = theirs.get(entry.name);
      if (at_ === undefined) theirs.set(entry.name, new Set([entry.version]));
      else at_.add(entry.version);
    }
  }
  rmSync(at, { force: true });
  const settled = spawnSync(wrapperBinary(), [LAND], { cwd: REPO_ROOT, encoding: 'utf8', env: wrapperEnvironment() });
  if (settled.error || settled.status !== 0) {
    fail(`${at} could not be resolved off the cards this step wrote: ${(settled.stderr ?? settled.error?.message ?? '').trim().split('\n').slice(-4).join(' ')}`);
  }
  let generated;
  try {
    generated = spawnSync('cargo', ['generate-lockfile', '--offline'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: wrapperEnvironment() });
  } finally {
    spawnSync(wrapperBinary(), [PUT_BACK], { cwd: REPO_ROOT, encoding: 'utf8', env: wrapperEnvironment() });
  }
  if (generated.error || generated.status !== 0) {
    fail(`${at} could not be resolved off the cards this step wrote: ${(generated.stderr ?? generated.error?.message ?? '').trim().split('\n').slice(-4).join(' ')}`);
  }
  if (!existsSync(at)) {
    fail(`${at} stands nowhere after the reading, and it is the one lock the mirror resolves into`);
  }
  const resolved = readLock(at, normalizedLock(readFileSync(at, 'utf8')));
  const apart = [...theirs].filter(([name, series]) => {
    const mine = resolved.entries.values().filter((entry) => entry.name === name).map((entry) => entry.version);
    return mine.length > 0 && mine.every((version) => !series.has(version));
  });
  console.log(
    `[sync-upstream] merge: ${resolved.entries.size} package(s) resolved off the cards, and ${projects.map((project) => project.id).join(' and ')} `
      + `read ${apart.length} name(s) at a series the mirror does not: ${apart.map(([name]) => name).join(', ') || 'none'}`,
  );
}

/// The lock one tree resolved for itself, at the directory that tree's own crate root stands at: a tree whose root is
/// a workspace root carries its graph at that root, and a tree that hands in a crate below its root resolved at that
/// crate, which is the directory the tree's own lock stands in.
function settledLockAt(project) {
  const root = settleRoot(project);
  const crate = packageDirectory(project);
  return crate === '' ? join(root, 'Cargo.lock') : join(root, ...crate.split('/'), 'Cargo.lock');
}

/// Lock lines in the one spelling a lock is read in, which is the shape cargo writes a lock with and no other.
function normalizedLock(text) {
  return text.replace(/\r\n/g, '\n');
}

const PACKAGE_SECTION = '[[package]]';

/// One lock, read as the packages it answers for and the sections it states beside them, each package carrying the
/// lines it stands on: a package that names no version answers no reading, so the lock stops here rather than losing it.
/// A section that answers for no package of its own is read as the section it is, under its own header, whatever fields
/// it states: a lock keeps beside its packages the patch edges it resolved nothing to, and those name a package too.
function readLock(where, text) {
  const { head, sections } = lockSections(text);
  const entries = new Map();
  const beside = [];
  const hostVersion = hostPackageVersion();
  for (const section of sections) {
    if (section.header !== PACKAGE_SECTION) {
      beside.push(section);
      continue;
    }
    const fields = lockFields(section);
    if (fields.name === undefined) {
      throw new Error(`${where} carries a ${section.header} entry that names no package, so nothing says what it answers for`);
    }
    if (fields.version === undefined) {
      throw new Error(
        `${where} carries a ${section.header} entry named ${JSON.stringify(fields.name)} and no version, so its packages cannot be told apart`,
      );
    }
    const entry = { name: fields.name, version: fields.version, lines: section.lines, from: where };
    if (FROM_ELSEWHERE.test(fields.source ?? '')) {
      entries.set(`${fields.name} ${fields.version}`, entry);
      continue;
    }
    const stood = entries.get(fields.name);
    if (stood === undefined || stood.version === hostVersion) entries.set(fields.name, entry);
    else if (entry.version !== hostVersion) {
      console.log(
        `[sync-upstream] merge: ${where} states ${fields.name} ${fields.version} where ${stood.from} states it ${stood.version}, ` +
          `and ${hostVersion === null ? 'the repository root states no [workspace.package] version' : `the repository root states [workspace.package] version ${hostVersion}`} ` +
          `for neither, so ${fields.name} ${stood.version} is kept`,
      );
    }
  }
  return { where, head, entries, beside };
}

/// The one spelling a lock states a package it did not resolve from a registry or a repository in: a package read off a
/// directory under the root stands there without a source, and one read off a directory elsewhere names that directory.
const FROM_ELSEWHERE = /^(registry\+|git\+|path\+)/;

/// The version the repository root states for the packages of its own workspace, read off the card as it stands beside
/// this file: a package of the root's workspace is one root answering it, so the root's version is the one it stands at.
function hostPackageVersion() {
  const fields = lockFields({ lines: tableLines(readFileSync(join(REPO_ROOT, 'Cargo.toml'), 'utf8'), 'workspace.package') });
  return fields.version === undefined ? null : fields.version;
}

/// One tree's resolved packages, folded into the copy the repository root answers for itself: a name the root states a
/// range for holds at the range that range answers, and one it states no range for holds where that tree resolved it.
///
/// A name a lock carries at more than one version is one Cargo may hold at more than one version, and the range the
/// root's card states is the series that card reaches rather than a floor under every series of that name: a name
/// several crates reach through their own cards stands at each of them, so only a name both readings hold at one
/// series, and the root's own range answers neither, is a name the two readings disagree about.
function foldLock(lock, held, declared) {
  const seriesOf = (entries) => {
    const series = new Map();
    for (const entry of entries.values()) {
      const at = series.get(entry.name);
      if (at === undefined) series.set(entry.name, new Set([entry.version]));
      else at.add(entry.version);
    }
    return series;
  };
  const theirs = seriesOf(held.entries);
  const ours = seriesOf(lock.entries);
  const folded = new Map();
  for (const [key, entry] of lock.entries) {
    const same = held.entries.get(key);
    if (same === undefined) {
      folded.set(key, entry);
      continue;
    }
    const range = declared.get(entry.name);
    if (range === undefined) continue;
    if (answeredBy(range, same.version) !== null) continue;
    if (answeredBy(range, entry.version) !== null) continue;
    if (ours.get(entry.name).size > 1 || theirs.get(entry.name).size > 1) continue;
    fail(
      `${lock.where} resolves ${key} and ${held.where} states ${same.name} ${same.version} for the same name, and the root ` +
        `states ${JSON.stringify(range)} for it: one lock answers a name at one series, and the root's own range answers ` +
        'neither of the two, so the series it asks for is in neither reading',
    );
  }
  return folded;
}

/// The version a stated range answers, and nothing where it answers none: a range this step cannot read answers none
/// as well, so a card is never taken for a range it does not state.
function answeredBy(range, version) {
  const parsed = caretRange(range);
  if (parsed === null) return null;
  return caretAllows(parsed, version) ? version : null;
}

/// The lock written back: every package it answers for once, ordered by name and then by version as cargo orders a
/// lock, and beside them the sections the lock states that answer for no package of its own. A package no card reaches
/// any more leaves with the lines it stood on, so nothing stands in the lock that the cards do not.
function renderLock(lock) {
  const order = [...lock.entries.values()].sort((one, other) => (one.name === other.name
    ? one.version.localeCompare(other.version, 'en', { numeric: true })
    : one.name < other.name ? -1 : 1));
  const packages = order.flatMap((entry) => (entry.lines[entry.lines.length - 1] === ''
    ? entry.lines
    : [...entry.lines, '']));
  const beside = lock.beside.flatMap((section) => (section.lines[section.lines.length - 1] === ''
    ? section.lines
    : [...section.lines, '']));
  return [...lock.head, ...packages, ...beside].join('\n');
}

/// Every tree is taken, filtered and written before the first card is read out of any of them, and
/// nothing is read out of its settled copy before all of them stand: the merge is the last reader of those
/// copies, so the taken copies leave here and the settled ones stay until it has read them.
function take(projects) {
  for (const project of projects) {
    landTree(project);
    stripTaken(project);
    writeTree(project);
  }
  rmSync(join(targetDir(), 'take'), { recursive: true, force: true });
  return { projects };
}

/// The merge reads every tree's own manifest out of the copy the take settled, which is the tree before the
/// strip removed what it removes, and both copies leave once every tree has been read: a run of this step
/// alone reads the copies an earlier take left, and carrying them past it would be a reading of this
/// repository's own stripped trees.
function merge(projects) {
  const members = syncAbsorbedMembers({ check: false, settleRoot, frontend: syncAbsorbedFrontend });
  process.stdout.write(
    `[sync-upstream] merge: ${projects.map((project) => project.id).join(', ')} speak from the repository root alone, and the shell ` +
      `face stands at ${shellFace().where}\n`,
  );
  if (members.pending !== undefined) return { pending: members.pending };
  mergeSettledLocks(projects);
  rmSync(settleTreesRoot(), { recursive: true, force: true });
  return { merged: true };
}

/// NOTICE names each tree's remote and branch in one section, and the declaration names
/// the same two. A tree whose two readings part is a tree taken from somewhere other than
/// what is claimed for it, so this step compares the two and stops on a difference.
function compareWithNotice(projects) {
  const notice = readFileSync(NOTICE, 'utf8');
  for (const project of projects) {
    const section = notice.split(/\n(?=\d+\.\s)/u).find((part) => new RegExp(`^\\s*Remote:\\s+${project.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'mu').test(part));
    if (section === undefined) {
      fail(`${project.id}: NOTICE names no section for ${project.url}, and a tree is taken from what NOTICE names`);
    }
    const branch = section.match(/^\s*Branch:\s+(\S+)\s*$/mu)?.[1];
    if (branch !== project.branch) {
      fail(`${project.id}: NOTICE names ${branch ?? 'no branch'} for ${project.url} and ${DECLARATION_PATH} names ${project.branch}`);
    }
  }
}

const STEPS = new Map([
  ['take', (projects) => take(projects)],
  ['absorb', (projects) => { compareWithNotice(projects); }],
  ['mirror', (projects) => mirrorTrees(projects, projectRoot)],
  ['strip', (projects) => strip(projects)],
  ['deshell', (projects) => deshell(projects, projectRoot)],
  ['merge', (projects) => merge(projects)],
  ['patches', (projects) => patches(projects)],
]);

/// The cards stand in the mirror and nowhere else, so the step that writes them reads a tree that is already
/// mirrored whole: `mirror` copies the two trees whole, and only then does `merge` write the members and the
/// frontend cards into the copies, reading each card where the tree it came from states it. A tree is taken,
/// stripped and deshelled after its copy stands, so what a card states stays that tree's word rather than
/// this repository's reading of it. A `[patch.crates-io]` edge the merge lands names the mirrored tree as
/// well, so `patches` is read after the two cards stand and not before them.
const ORDER = ['take', 'absorb', 'mirror', 'strip', 'deshell', 'merge', 'patches'];

function runSteps(names) {
  const projects = absorbedProjects();
  for (const name of names) {
    const step = STEPS.get(name);
    if (step === undefined) fail(`${name} is not a step this file carries: ${ORDER.join(', ')}`);
    const settled = step(projects);
    if (settled === undefined || settled.pending === undefined) {
      process.stdout.write(`[sync-upstream] ${name}: done\n`);
      continue;
    }
    process.stdout.write(
      `[sync-upstream] ${name}: the generated tables stand as they were written, and the graph read after them resolves no ` +
        `instance of one crate:\n${settled.pending}\n`,
    );
    return;
  }
}

const requested = process.argv.slice(2);
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  if (requested.length === 0) runSteps(ORDER);
  else runSteps(requested);
}
