#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DECLARATION_PATH,
  REPO_ROOT,
  TREE_MANIFEST,
  absorbedProjects,
  buildConfigFiles,
  carriedNames,
  deshellFace,
  lockFiles,
  mirrorRoot,
  projectRoot,
  settleEntries,
  settleKeys,
  settleRoot,
  settleTaken,
  shellFace,
  shellFrame,
  snapshotStrippedAbsence,
  stripRules,
  takeRoot,
} from './absorbed-sources.mjs';
import { caretAllows, caretRange, lockFields, lockSections, syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { syncAbsorbedFrontend } from './sync-absorbed-frontend.mjs';
import { tableLines } from './toml-lines.mjs';
import { PUT_BACK, LAND, wrapperBinary, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { targetDir } from './target-dir.mjs';

const NOTICE = join(REPO_ROOT, 'NOTICE');

const BENCH = 'lvpa-build-bench';

/// The one table of the edges this repository lands in an absorbed tree's card, which the merge reads for the series a
/// root card states and for the series a native library resolves at.
const LANDED_EDGES = join(REPO_ROOT, 'scripts', 'extended-dependencies.json');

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
/// readings are one list, and the keys it names are carried by the mirror as well: the take settles each of them
/// out of the tree before the strip walks it, so a mirror missing one is a tree whose build input stands nowhere.
function mirrorTrees(projects, rootOf) {
  const builds = new Set(projects.flatMap((project) => settleKeys(project)));
  for (const project of projects) {
    const from = rootOf(project);
    const to = mirrorRoot(project);
    rmSync(to, { recursive: true, force: true });
    if (!existsSync(from)) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyTree(from, to);
    for (const where of settleEntries(project, from)) {
      if (builds.has(where)) continue;
      rmSync(join(to, ...where.split('/')), { recursive: true, force: true });
    }
    mirrorPatchSources(project, to);
    console.log(`[sync-upstream] ${project.id}: ${from} stands mirrored at ${to}`);
  }
}

/// The copies an edge of this repository's own points at, carried beside the tree: `[patch.crates-io]` names
/// `third_party/<crate>` relative to the mirror root, and a tree that keeps its own fork at that path has the
/// copy the edge answers already. A copy this repository carries at the repository root reaches a mirror that
/// stands nowhere else, so it is laid at the path the edge names and looked for nowhere else: a crate no
/// directory of this repository carries is one the tree states, whose snapshot is the only reading of it.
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

/// The crates the window is built around and no capability of the tree is: a tree that keeps one of them states the
/// shell it was drawn for, and the crate that stays a member answers for none of them.
const SHELL_ONLY = ['tauri-plugin-clipboard-manager', 'tauri-plugin-dialog', 'tauri-plugin-updater'];

/// The edges a tree's patch table holds down to one series: the tree publishes the card below each of them, and an edge
/// the tree keeps fixes one series of the window for the tree's own cards too. An edge fixes the series the card below it
/// states the package as, whatever its feature selection, so the table's entry and the cards' entries name the same
/// crate. The table belongs to the tree's own workspace card, since a patch reaches one workspace and no deeper. A tree
/// that publishes no card below a patch edge names one here, and the table stands in that tree's card alone.
const PATCH_HELD = [];

/// The edges the edges table lands, as the key each root card states them under and the series this repository answers:
/// a member of a tree reaches one of them through its root card alone, so the series a tree wrote there is the one every
/// member of that tree is built against.
function landedRootEdges() {
  if (!existsSync(LANDED_EDGES)) return new Map();
  const table = JSON.parse(readFileSync(LANDED_EDGES, 'utf8'));
  const edges = new Map();
  for (const [at, rows] of Object.entries(table)) {
    if (at.startsWith('_')) continue;
    for (const row of rows) {
      if (typeof row?.package !== 'string' || typeof row.version !== 'string') continue;
      if (!edges.has(row.package)) edges.set(row.package, row.version);
    }
  }
  return edges;
}

/// The root card of every tree, landed at the series the edges table states: the merge reads that card for the one set of
/// members a tree hands in, and the host is laid from it, so a series the tree wrote where this repository answered
/// another stands nowhere the host reads.
function landRootCards(projects) {
  const edges = landedRootEdges();
  if (edges.size === 0) return;
  for (const project of projects) {
    for (const key of settleKeys(project)) {
      if (key !== TREE_MANIFEST) continue;
      const card = join(settleRoot(project), ...key.split('/'));
      if (!existsSync(card)) continue;
      const text = landRootTable(readFileSync(card, 'utf8'), edges);
      if (text === null) continue;
      writeFileSync(card, text, 'utf8');
    }
  }
}

/// One root card with every edge the table lands stated in its own `[workspace.dependencies]`: the series stands in place
/// of the one the tree wrote, a key the card states nowhere is added to that table, and every line every other table
/// states stands as the tree wrote it.
function landRootTable(text, edges) {
  const rows = text.split('\n');
  const open = rows.findIndex((row) => row.trim() === '[workspace.dependencies]');
  if (open === -1) return null;
  const close = rows.findIndex((row, at) => at > open && /^\s*\[/.test(row));
  const end = close === -1 ? rows.length : close;
  const written = [...rows];
  let added = 0;
  let changed = false;
  for (const [key, version] of edges) {
    const held = rows
      .slice(open + 1, end)
      .find((row) => /^\s*([A-Za-z0-9_-]+)\s*=/.exec(row)?.[1] === key);
    const line = landEdgeLine(key, version, held);
    if (line === null) continue;
    if (held === undefined) {
      written.splice(end + added, 0, line);
      added += 1;
      changed = true;
      continue;
    }
    if (line === held) continue;
    written[rows.indexOf(held)] = line;
    changed = true;
  }
  return changed ? written.join('\n') : null;
}

/// One line of a root card's table landed at a series: a card that states the edge keeps every field it wrote beside the
/// series, and a card that states none is written as the table states it.
function landEdgeLine(key, version, held) {
  const landed = `version = "${version}"`;
  if (held === undefined) return `${key} = { ${landed} }`;
  const stated = held.match(/^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/);
  if (stated === null) return null;
  const [, indent, named, assign, value] = stated;
  const bare = value.replace(/\s+#[^\n"]*$/, '').trim();
  if (!bare.startsWith('{')) return `${indent}${named}${assign}{ ${landed} }`;
  const rest = bare
    .slice(1)
    .replace(/\}\s*(?:#.*)?$/, '')
    .split(',')
    .map((field) => field.trim())
    .filter((field) => field !== '' && !/^version\s*=/.test(field))
    .join(', ');
  return `${indent}${named}${assign}{ ${landed}${rest === '' ? '' : `, ${rest}`} }`;
}

/// The package a card below a patch edge states itself as, which is the name the tree's patch table answers for.
function patchPackage(root, directory) {
  const card = join(root, ...directory.split('/'), TREE_MANIFEST);
  if (!existsSync(card)) return null;
  const name = /^\s*name\s*=\s*"([^"]+)"/m.exec(readFileSync(card, 'utf8'))?.[1];
  return name === undefined ? null : name;
}

/// The version the card below a patch edge states for its package, read wherever the tree stands, since a card one copy
/// gives up stands in the other.
function patchVersion(root, directory) {
  const card = join(root, ...directory.split('/'), TREE_MANIFEST);
  if (!existsSync(card)) return null;
  const version = /^\s*version\s*=\s*"([^"]+)"/m.exec(readFileSync(card, 'utf8'))?.[1];
  return version === undefined ? null : version;
}

/// The version a patched directory is fixed at, read off the card the tree publishes below that directory: a vendor
/// publishes its card as `Cargo.toml.orig` and cargo normalizes `Cargo.toml` beside it, and the strip keeps neither of
/// the cards, so the card the tree took its patch by is the one that stands whenever the directory does.
function patchPatchedVersion(root, directory) {
  const at = join(root, ...directory.split('/'));
  if (!existsSync(at)) return null;
  for (const name of [`${TREE_MANIFEST}.orig`, TREE_MANIFEST]) {
    const card = join(at, name);
    if (!existsSync(card)) continue;
    const version = /^\s*version\s*=\s*"([^"]+)"/m.exec(readFileSync(card, 'utf8'))?.[1];
    if (version !== undefined) return version;
  }
  return null;
}

/// One card with the line of every crate `held` names replaced by the line the tree was fixed at: the card states the
/// crate at the top of its own root table or as an entry of a table its members reach it through, and both are that
/// card's word about the one crate, so both stand stated once. A card stating one of them nowhere keeps the table it
/// states the others in, and the line is added to that table.
function patchHeldOut(text, held) {
  const rows = text.split('\n');
  const stated = new Map();
  const kept = [];
  for (const row of rows) {
    const line = row.replace(/\r$/, '');
    const key = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line)?.[1];
    if (key === undefined || !held.has(key)) {
      kept.push(row);
      continue;
    }
    if (!stated.has(key)) stated.set(key, kept.length);
    const { version } = held.get(key);
    const statedHere = `{ version = "${version}", default-features = false }`;
    kept.push(row.endsWith('\r') ? `${statedHere}\r` : statedHere);
  }
  const absent = [...held].filter(([key]) => !stated.has(key));
  if (absent.length !== 0) {
    const open = kept.findIndex((row) => row.trim() === '[workspace.dependencies]');
    if (open === -1) return text;
    kept.splice(open + 1, 0, ...absent.map(([key, { version }]) => `${key} = { version = "${version}", default-features = false }`));
  }
  return kept.join('\n');
}

/// The series a tree's patch tables state, read off the tree the tables point at, which is the mirror, and off nothing a
/// take left beside it: the card below each edge is the one that says which crate that is.
const HELD_SERIES = new Map();

function readHeldSeries(project) {
  const held = new Map();
  const root = mirrorRoot(project);
  for (const [crate, directory] of PATCH_HELD) {
    const version = patchPatchedVersion(root, directory);
    if (version === null || version === undefined) continue;
    held.set(crate, { version, defaulted: false });
  }
  HELD_SERIES.set(project.id, held);
}

/// The cards a shell's closure leaves: every crate card of a tree, and the tree's own workspace card, which states the
/// window the shell is built around.
function shellClosureCards(project) {
  return [
    ...new Set([
      ...deshellFace(project).inputs.filter((file) => file.endsWith('Cargo.toml')),
      'Cargo.toml',
    ]),
  ];
}

/// A card with the series a tree's patch tables hold down taken out of it, read where the card stands in the copy this
/// step writes: the tree publishes the card below each edge, so no series is written down again here.
function patchHeldCards(projects) {
  const written = [];
  for (const project of projects) {
    const held = HELD_SERIES.get(project.id) ?? new Map();
    if (held.size === 0) continue;
    for (const file of shellClosureCards(project)) {
      const copy = join(mirrorRoot(project), ...file.split('/'));
      if (!existsSync(copy)) continue;
      const raw = readFileSync(copy, 'utf8');
      const text = patchHeldOut(raw, held);
      if (text === raw) continue;
      writeFileSync(copy, text, 'utf8');
      written.push(copy);
    }
  }
  return written;
}

/// The directory a tree's window entries stand in, read off the shell face and the snapshot rather than
/// off the tree: the directory the window card stands in, or the directory the tree states the card was
/// given up from, answered below whichever root of that tree is read.
function windowDirectory(project, root) {
  const absence = snapshotStrippedAbsence(project);
  return absence === null
    ? dirname(join(root, ...shellFrame(project).split('/')))
    : join(root, ...absence.directories[0].split('/').filter((part) => part !== ''));
}

/// The entries that face names leave one root of a tree whole, and nothing of the block face: a directory
/// the face names is a window the crate was built around, so a root that carries it as the mirror does is a
/// root still holding the shell. A root that stands nowhere carries no window, and a name it stands without
/// is one that root never took.
function dropWindowDirectory(project, root) {
  if (!existsSync(root)) return;
  const within = windowDirectory(project, root);
  for (const name of deshellFace(project).names) {
    const at = join(within, ...name.split('/'));
    if (existsSync(at)) rmSync(at, { recursive: true, force: true });
  }
}

/// The window one tree was built around leaves the mirror that tree is read at: the entries that face names leave the
/// crate directory whole, and the crate that stays a member keeps none of them. The build input those entries are stated
/// in loses the block the face names, so the crate compiles as the backend it is rather than as the shell it was drawn
/// for.
function deshell(projects) {
  /// The patch tables are read off the mirror the cards stand in before any card of it leaves this step.
  for (const project of projects) readHeldSeries(project);
  for (const project of projects) dropWindowDirectory(project, mirrorRoot(project));
  for (const project of projects) {
    const root = mirrorRoot(project);
    const face = deshellFace(project);
    dropWindowDirectory(project, root);
    const byFile = new Map();
    for (const block of face.blocks) {
      if (!byFile.has(block.file)) byFile.set(block.file, []);
      byFile.get(block.file).push(block);
    }
    for (const [file, blocks] of byFile) {
      const at = join(root, ...file.split('/'));
      if (!existsSync(at)) fail(`${project.id} states a block face in ${file} and ${at} stands nowhere`);
      const text = readFileSync(at, 'utf8').replace(/\r\n/g, '\n');
      const kept = [...new Set(blocks.flatMap((block) => block.retains))];
      const cuts = [];
      for (const block of blocks) {
        const opens = text.indexOf(block.opens);
        /// A block the face names and the file no longer carries is a block already taken out, and only where
        /// every line the face names as that file's boundary still stands: the step removes the block and leaves
        /// the boundary it was cut against, so a second pass over a tree this step deshelled reads the absence as
        /// its own earlier work. A file that lost the boundary as well is a face that drifted off the tree, not a
        /// face already answered.
        if (opens === -1) {
          const missing = block.retains.filter((line) => !text.includes(line));
          if (missing.length > 0) {
            fail(
              `${project.id}: ${file} carries neither the block ${block.opens.split('\n')[0].trim()} opens nor the boundary ` +
                `\`${missing[0]}\` the face names for it, so the face stands off the file it was written against`,
            );
          }
          continue;
        }
        const end = blockEnd(text, opens, block.opens.length);
        if (end === -1) fail(`${project.id}: the block in ${file} closes nowhere, so the face cannot be cut by brace depth`);
        cuts.push([opens, end]);
      }
      /// The boundary every block of this file was cut against is read on every pass, whether or not a block is
      /// about to leave: a boundary line stands outside the blocks the face cuts, so a file that lost one lost the
      /// edge the crate stays a member on and not the face's own earlier work.
      for (const line of kept) {
        if (!text.includes(line)) {
          fail(`${project.id}: ${file} carries no \`${line}\`, and that line is the boundary the crate stays a member on`);
        }
      }
      let left = text;
      for (const [opens, end] of [...cuts].sort((one, other) => other[0] - one[0])) {
        left = `${left.slice(0, opens)}${left.slice(end)}`;
      }
      writeFileSync(at, left, 'utf8');
    }
  }
  /// The shell's own crates are the window's closure and never a capability: a crate the shell is built around only
  /// places it in the tree's graph, and a tree that answers for an edge it does not reach is a tree this step reads as
  /// having handed the window up.
  for (const project of projects) {
    for (const file of shellClosureCards(project)) {
      const copy = join(mirrorRoot(project), ...file.split('/'));
      if (!existsSync(copy)) continue;
      const raw = readFileSync(copy, 'utf8');
      let text = raw;
      for (const crate of SHELL_ONLY) {
        text = text
          .split('\n')
          .filter((line) => !(line.trim().startsWith(`${crate} =`) || line.trim().startsWith(`${crate}=`)))
          .join('\n');
      }
      if (text !== raw) writeFileSync(copy, text, 'utf8');
    }
  }
  patchHeldCards(projects);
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
/// a tree, so reading it as the tree would ask a domain to be a repository. What a declaration rewrites and
/// what it carries are replayed on the copy the host lands, so this step reads the head and rewrites nothing.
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
  for (const project of projects) {
    if (claimed.has(project.id)) continue;
    const outside = unstatedPatchEdges(project);
    if (outside.length !== 0) {
      fail(`${project.id} states ${outside.join(', ')} in [patch.crates-io] and no declaration under patches/ lands in that tree, `
        + 'so the merge writes an edge there this repository never settled');
    }
  }
}

/// The patch edges a tree states that no declaration of this repository reaches: a card a patch edge its own tree wrote
/// states is not the card this repository builds from, and a tree admitted at that edge alone resolves the crate that card
/// stands at. The edges `PATCH_HELD` names are the tree's own reading of a patch table and leave with `HELD_SERIES`; one
/// left here is an edge whose series is a tree's word standing where this repository answered nothing. A tree whose root
/// card the merge wrote nowhere states no table here, and an edge no card states is no edge this step answers for.
function unstatedPatchEdges(project) {
  const at = join(mirrorRoot(project), TREE_MANIFEST);
  if (!existsSync(at)) return [];
  const held = new Set(PATCH_HELD.map(([crate]) => crate));
  return patchTableRows(readFileSync(at, 'utf8'))
    .map((line) => /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line)?.[1])
    .filter((key) => key !== undefined && !held.has(key));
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

/// The one lock at the repository root is the graph this mirror resolves, and a resolved graph is read off
/// the cards that stand when it is read. A tree took its own reading before this repository read it, and that
/// reading is neither the mirror's nor a floor under it: the cards this step wrote are the graph, so the lock
/// is resolved off them and off nothing a tree resolved for itself.
function mergeSettledLocks(projects) {
  const at = join(REPO_ROOT, 'Cargo.lock');
  const held = existsSync(at)
    ? [...readLock(at, normalizedLock(readFileSync(at, 'utf8'))).entries.values()]
        .filter((entry) => entry.name === 'tauri' || entry.name.startsWith('tauri-'))
        .map((entry) => [entry.name, entry.version])
    : [];
  rmSync(at, { force: true });
  const settled = spawnSync(wrapperBinary(), [LAND], { cwd: REPO_ROOT, encoding: 'utf8', env: wrapperEnvironment() });
  if (settled.error || settled.status !== 0) {
    fail(`${at} could not be resolved off the cards this step wrote: ${(settled.stderr ?? settled.error?.message ?? '').trim().split('\n').slice(-4).join(' ')}`);
  }
  let generated;
  try {
    generated = spawnSync('cargo', ['generate-lockfile', '--offline'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: wrapperEnvironment() });
    if (!generated.error && generated.status === 0 && held.length > 0 && existsSync(at)) {
      for (let pass = 0; pass < held.length; pass += 1) {
        const fresh = readLock(at, normalizedLock(readFileSync(at, 'utf8'))).entries;
        let moved = false;
        for (const [name, version] of held) {
          const now = [...fresh.values()].filter((entry) => entry.name === name).map((entry) => entry.version);
          if (now.length === 0 || (now.length === 1 && now[0] === version)) continue;
          const pinned = spawnSync('cargo', ['update', '-p', name, '--precise', version, '--offline'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: wrapperEnvironment() });
          if (pinned.error || pinned.status !== 0) {
            if (pass === held.length - 1) {
              console.log(`[sync-upstream] merge: ${name} ${version} the lock held is not admitted by the cards this step wrote, so the resolution stands as cargo read it`);
            }
            continue;
          }
          moved = true;
        }
        if (!moved) break;
      }
    }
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
  console.log(
    `[sync-upstream] merge: ${resolved.entries.size} package(s) resolved off the cards, over ${projects.map((project) => project.id).join(' and ')}`,
  );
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

/// Every tree is taken, filtered and written before the first card is read out of any of them, and the snapshot each
/// take wrote stays: the merge reads those snapshots, so the staged trees leave here and the snapshots stand.
function take(projects) {
  for (const project of projects) {
    landTree(project);
    stripTaken(project);
    writeTree(project);
  }
  rmSync(join(targetDir(), 'take'), { recursive: true, force: true });
  return { projects };
}

/// The merge reads every tree's own manifest out of the snapshot the take wrote, and the snapshot stays: it is the one
/// reading of the cards the strip removes, so a run of this step reads the same face a take before it left.
function merge(projects) {
  const members = syncAbsorbedMembers({ check: false, settleRoot, frontend: syncAbsorbedFrontend });
  process.stdout.write(
    `[sync-upstream] merge: ${projects.map((project) => project.id).join(', ')} speak from the repository root alone, and the shell ` +
      `face stands at ${shellFace().where}\n`,
  );
  if (members.pending !== undefined) return { pending: members.pending };
  mergeSettledLocks(projects);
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
  ['settle', (projects) => {
    for (const project of projects) settleTaken(project);
    landRootCards(projects);
  }],
  ['mirror', (projects) => mirrorTrees(projects, projectRoot)],
  ['strip', (projects) => strip(projects)],
  ['deshell', (projects) => deshell(projects)],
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
