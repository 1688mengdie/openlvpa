#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DECLARATION_PATH,
  REPO_ROOT,
  TREE_MANIFEST,
  absorbedProjects,
  buildConfigFiles,
  carriedNames,
  deshellFace,
  mirrorRoot,
  projectRoot,
  settleCargoCards,
  settleKeys,
  settleRoot,
  settleTaken,
  shellFace,
  shellFrame,
  shellFrameCard,
  snapshotStrippedAbsence,
  stripRules,
  takeRoot,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { syncAbsorbedFrontend } from './sync-absorbed-frontend.mjs';
import { targetDir } from './target-dir.mjs';

const NOTICE = join(REPO_ROOT, 'NOTICE');

const NOTICE_FIELDS = [['url', 'Remote'], ['branch', 'Branch'], ['root', 'Root']];

const BENCH = 'lvpa-build-bench';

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

function landTree(project) {
  const at = takeRoot(project);
  if (existsSync(at)) {
    console.log(`[sync-upstream] ${project.id}: ${at} stands from an earlier run and is taken again whole, so nothing it carries reaches the merge`);
  }
  rmSync(at, { recursive: true, force: true });
  mkdirSync(dirname(at), { recursive: true });
  const cloned = run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPO_ROOT);
  if (cloned.status !== 0) {
    fail(`${project.id}: ${project.url} on ${project.branch} did not clone: ${(cloned.stderr ?? '').trim().split('\n').slice(-3).join(' ')}`);
  }
  return at;
}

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

function resourceRoot(project, tree) {
  const [root] = String(Object.keys(shellFace().card.bundle.resources)[0] ?? '').split('/');
  const declared = absorbedProjects().find((entry) => entry.root === root);
  if (declared === undefined) {
    fail(`${root} is named as a bundle resource, and it is no absorbed tree this repository takes`);
  }
  return join(targetDir(), BENCH, declared.id);
}

function mirrorTrees(projects) {
  for (const project of projects) {
    const from = takeRoot(project);
    const to = mirrorRoot(project);
    rmSync(to, { recursive: true, force: true });
    mkdirSync(dirname(to), { recursive: true });
    copyTree(from, to);
    mirrorPatchSources(project, to);
    mirrorPathCards(project, to);
    console.log(`[sync-upstream] ${project.id}: ${from} stands mirrored at ${to}`);
  }
}

function mirrorPathCards(project, to) {
  for (const where of settleCargoCards(project)) {
    const card = join(to, ...where.split('/'));
    if (existsSync(card)) continue;
    const held = join(settleRoot(project), ...where.split('/'));
    if (!existsSync(held)) continue;
    mkdirSync(dirname(card), { recursive: true });
    writeFileSync(card, readFileSync(held));
    console.log(`[sync-upstream] ${project.id}: ${where} stands carried from the settle face at ${card}`);
  }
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

function strip(projects) {
  for (const project of projects) {
    const root = mirrorRoot(project);
    if (!existsSync(root)) {
      fail(`${project.id}: ${root} stands nowhere, and the strip acts on the copy the merge takes off the take rather than on the tree`);
    }
    for (const where of stripSnapshots(project, root)) {
      const at = join(root, ...where.split('/'));
      if (!existsSync(at)) continue;
      rmSync(at, { recursive: true, force: true });
      console.log(`[sync-upstream] ${project.id}: ${where} speaks on its own in a subtree the copy carries, and the copy states it no longer`);
    }
    const removed = stripFace(project, root);
    if (removed.length > 0) {
      console.log(`[sync-upstream] ${project.id}: removed ${removed.length} entr(ies) that speak on their own`);
    }
    if (!existsSync(root)) fail(`${project.id}: the strip left no directory at ${root}, and a tree is stripped rather than deleted`);
  }
}

const SNAPSHOT_TABLE = 'patch.crates-io';

/// A path edge the card in `[patch.crates-io]` names reaches a card of its own, and the copy the strip acts on keeps
/// every card the take carries: the settle face keeps one card of the tree's own and the edges of the tree root, so
/// this reads the take rather than a settle face that no longer carries the cards a path edge reaches.
function stripSnapshots(project, root) {
  const taken = join(takeRoot(project), TREE_MANIFEST);
  if (!existsSync(taken)) return [];
  const rows = readFileSync(taken, 'utf8').split('\n');
  const open = rows.findIndex((row) => row.trim() === `[${SNAPSHOT_TABLE}]`);
  if (open === -1) return [];
  const close = rows.findIndex((row, at) => at > open && /^\s*\[/.test(row));
  const held = [];
  for (const row of rows.slice(open + 1, close === -1 ? rows.length : close)) {
    const path = /^\s*([A-Za-z0-9_-]+)\s*=\s*\{\s*path\s*=\s*"([^"]+)"/.exec(row);
    if (path === null) continue;
    for (const where of pathTree(root, path[2])) held.push(where);
  }
  return [...new Set(held)];
}

function pathTree(root, target) {
  const at = join(root, ...target.split('/').filter((part) => part !== '' && part !== '.'));
  if (!existsSync(at)) return [];
  const inside = [];
  const walk = (dir, where) => {
    if (existsSync(join(dir, TREE_MANIFEST))) inside.push(`${where}/${TREE_MANIFEST}`);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      walk(join(dir, entry.name), `${where}/${entry.name}`);
    }
  };
  walk(at, target);
  return inside;
}

function stripFace(project, root) {
  const face = stripRules(project);
  const shell = new Set(carriedNames(project, root));
  const frame = shellFrameCard(project)?.split('/').filter((part) => part !== '') ?? [];
  const removed = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const named = `${where}${entry.name}`;
      const depth = where.split('/').filter((part) => part !== '').length;
      if (shell.has(entry.name)) continue;
      if (!(depth === 0 && frame.includes(entry.name)) && face.within(entry, where, root)) {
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

const SHELL_ONLY = ['tauri-plugin-clipboard-manager', 'tauri-plugin-dialog', 'tauri-plugin-updater'];

const PATCH_HELD = [];

function landedRootEdges() {
  const face = existsSync(LANDED_EDGES) ? JSON.parse(readFileSync(LANDED_EDGES, 'utf8')).features : undefined;
  if (face !== undefined && (face === null || typeof face !== 'object' || Array.isArray(face))) {
    throw new Error(
      `[sync-upstream] ${LANDED_EDGES.split(/[\\/]/).pop()} carries \`features\` as ${JSON.stringify(face)}, and the features ` +
        'face of that table is an object keyed by the group each row settles',
    );
  }
  const features = new Map();
  for (const [at, rows] of Object.entries(face ?? {})) {
    if (at.startsWith('_')) continue;
    if (!Array.isArray(rows)) {
      throw new Error(
        `[sync-upstream] ${LANDED_EDGES.split(/[\\/]/).pop()} carries \`features.${at}\` as ${JSON.stringify(rows)}, and a group ` +
          'of that table is a list of the rows it settles',
      );
    }
    for (const row of rows) {
      if (typeof row?.package !== 'string' || !Array.isArray(row.features) || row.features.length === 0) continue;
      const held = features.get(row.package) ?? [];
      features.set(row.package, [...new Set([...held, ...row.features])]);
    }
  }
  return features;
}

function landRootCards(projects) {
  const features = landedRootEdges();
  if (features.size === 0) return;
  for (const project of projects) {
    for (const key of settleKeys(project)) {
      if (key !== TREE_MANIFEST) continue;
      const card = join(settleRoot(project), ...key.split('/'));
      if (!existsSync(card)) continue;
      const text = landRootTable(readFileSync(card, 'utf8'), features);
      if (text === null) continue;
      writeFileSync(card, text, 'utf8');
    }
  }
}

function landRootTable(text, edges) {
  const rows = text.split('\n');
  const open = rows.findIndex((row) => row.trim() === '[workspace.dependencies]');
  if (open === -1) return null;
  const close = rows.findIndex((row, at) => at > open && /^\s*\[/.test(row));
  const end = close === -1 ? rows.length : close;
  const written = [...rows];
  let changed = false;
  for (let at = end - 1; at > open; at -= 1) {
    const key = /^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/.exec(rows[at]);
    if (key === null) continue;
    const held = edges.get(key[2]);
    if (held === undefined) continue;
    const line = landEdgeLine(held, rows[at]);
    if (line === null || line === rows[at]) continue;
    written[at] = line;
    changed = true;
  }
  return changed ? written.join('\n') : null;
}

function landEdgeLine(features, held) {
  const stated = held.match(/^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/);
  if (stated === null) return null;
  const [, indent, named, assign, value] = stated;
  const bare = value.replace(/\s+#[^\n"]*$/, '').trim();
  if (!bare.startsWith('{')) return null;
  const landed = `features = [${features.map((name) => JSON.stringify(name)).join(', ')}]`;
  const rest = bare
    .slice(1)
    .replace(/\}\s*(?:#.*)?$/, '')
    .split(',')
    .map((field) => field.trim())
    .filter((field) => field !== '' && !/^version\s*=/.test(field) && !/^features\s*=/.test(field))
    .join(', ');
  return `${indent}${named}${assign}{ ${landed}${rest === '' ? '' : `, ${rest}`} }`;
}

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

function shellClosureCards(project) {
  return [
    ...new Set([
      ...deshellFace(project).inputs.filter((file) => file.endsWith('Cargo.toml')),
      'Cargo.toml',
    ]),
  ];
}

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

function windowDirectory(project, root) {
  const absence = snapshotStrippedAbsence(project);
  return absence === null
    ? dirname(join(root, ...shellFrame(project).split('/')))
    : join(root, ...absence.directories[0].split('/').filter((part) => part !== ''));
}

/// The entries that face names leave one root of a tree whole, and nothing of the block face: a directory
/// the face names is a window the crate was built around, so a root that carries it as the mirror does is a
/// root still holding the shell. A root that stands nowhere carries no window, and a name it stands without
/// is one that root never took. A directory the tree's own frontend or build reads stands whole in the mirror,
/// so the carve answers the face the strip answers, and none of the frontend's inputs leaves twice.
function dropWindowDirectory(project, root) {
  if (!existsSync(root)) return;
  const within = windowDirectory(project, root);
  const face = deshellFace(project);
  const shell = new Set(carriedNames(project, root));
  for (const name of face.names.filter((one) => !shell.has(one))) {
    const at = join(within, ...name.split('/'));
    if (existsSync(at)) rmSync(at, { recursive: true, force: true });
  }
}

function deshell(projects) {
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

function patches(projects) {
  const files = readdirSync(join(REPO_ROOT, 'patches')).filter((name) => name.endsWith('.patch.json'));
  const claimed = new Set();
  const landed = [];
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
    landed.push(applyPatch(name, face, project));
  }
  console.log(
    `[sync-upstream] patches: ${files.length} declaration(s) stand under patches/, `
      + `landing in ${[...claimed].join(', ') || 'no tree'}`,
  );
  for (const where of landed) console.log(`[sync-upstream] patches: ${where}`);
  for (const project of projects) {
    if (claimed.has(project.id)) continue;
    const outside = unstatedPatchEdges(project);
    if (outside.length !== 0) {
      fail(`${project.id} states ${outside.join(', ')} in [patch.crates-io] and no declaration under patches/ lands in that tree, `
        + 'so the merge writes an edge there this repository never settled');
    }
  }
}

/// A patch whose landing is the mirror is applied here: the mirror is the copy every later step reads, so a
/// statement a patch carries stands in the source the compiler is handed and nowhere else. A patch that lands on
/// the copy the frontend chain builds is not read here, and neither is a patch that states no body.
function applyPatch(name, face, project) {
  const where = face.landed.split(':')[0].trim();
  if (where !== 'member') return `${name} lands as ${where} and is not read here`;
  const replacements = face.replacements ?? [];
  if (replacements.length === 0) return `${name} states no body and changes no source`;
  const file = mirrorFile(project, face.file, name);
  const source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const found = [];
  for (const [index, replacement] of replacements.entries()) {
    if (typeof replacement?.find !== 'string' || replacement.find === '') {
      fail(`patches/${name} carries an empty find at replacement ${index + 1}, and an anchor states the statement it stands on`);
    }
    if (typeof replacement.replace !== 'string') {
      fail(`patches/${name} names no replacement at replacement ${index + 1}, so nothing says what that statement becomes`);
    }
    if (replacement.find === replacement.replace) {
      fail(`patches/${name} has the same find and replace at replacement ${index + 1}, so it changes no byte`);
    }
    const hits = source.split(replacement.find).length - 1;
    if (hits === 0) {
      fail(`patches/${name} finds no occurrence of its find text at replacement ${index + 1} in ${face.file}, `
        + 'so the statement it anchors does not stand in the mirror and this pass lands nothing on an anchor it cannot read');
    }
    if (hits > 1) {
      fail(`patches/${name} finds ${hits} occurrences of its find text at replacement ${index + 1} in ${face.file}, `
        + 'and one anchor names one place');
    }
    const at = source.indexOf(replacement.find);
    found.push({ index, at, end: at + replacement.find.length, replace: replacement.replace });
  }
  for (const [position, one] of found.entries()) {
    for (const other of found.slice(position + 1)) {
      if (one.at < other.end && other.at < one.end) {
        fail(`patches/${name} anchors replacement ${one.index + 1} and replacement ${other.index + 1} on overlapping text of `
          + `${face.file}, and two anchors over one span state no order the file can be assembled in`);
      }
    }
  }
  let text = source;
  for (const anchor of [...found].sort((one, other) => other.at - one.at)) {
    text = `${text.slice(0, anchor.at)}${anchor.replace}${text.slice(anchor.end)}`;
  }
  writeFileSync(file, text, 'utf8');
  return `${name} lands ${found.length} statement(s) in ${face.file}`;
}

function mirrorFile(project, stated, name) {
  const root = mirrorRoot(project);
  if (!existsSync(root)) {
    fail(`patches/${name} anchors on ${stated} and ${root} stands nowhere, so the statements it carries rewrite no source`);
  }
  const file = resolve(join(root, ...stated.split('/').slice(1)));
  const inside = relative(root, file).split('/').join('/');
  if (inside === '' || inside === '..' || inside.startsWith('../') || isAbsolute(inside)) {
    fail(`patches/${name} anchors on ${stated}, which does not stand under ${root}`);
  }
  if (!existsSync(file)) {
    fail(`patches/${name} anchors on ${stated}, and the mirror carries no such source`);
  }
  return file;
}

function unstatedPatchEdges(project) {
  const at = join(mirrorRoot(project), TREE_MANIFEST);
  if (!existsSync(at)) return [];
  const held = new Set(PATCH_HELD.map(([crate]) => crate));
  return patchTableRows(readFileSync(at, 'utf8'))
    .map((line) => /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line)?.[1])
    .filter((key) => key !== undefined && !held.has(key));
}

const LOCK_NAMES = new Set(['Cargo.lock', 'pnpm-lock.yaml', 'pnpm-lock.yml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb', 'npm-shrinkwrap.json']);

function locksUnder(root) {
  const found = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const nested = `${where}${entry.name}`;
      if (entry.isDirectory()) walk(join(dir, entry.name), `${nested}/`);
      else if (LOCK_NAMES.has(entry.name)) found.push(nested);
    }
  };
  walk(root, '');
  return found;
}

function takeLocks(project) {
  const root = settleRoot(project);
  if (!existsSync(root)) return [];
  const locks = locksUnder(root);
  for (const where of locks) rmSync(join(root, ...where.split('/')), { force: true });
  if (locks.length > 0) {
    console.log(
      `[sync-upstream] ${project.id}: ${locks.length} lock(s) stand out of the settle face, and the root resolves the one lock: ${locks.join(', ')}`,
    );
  }
  return locks;
}

function layTaken(project) {
  const source = takeRoot(project);
  if (!existsSync(source)) {
    fail(`${project.id}: ${source} stands nowhere, and the tree is taken whole before anything is read off it`);
  }
  writeDerivedFace(project, source);
}

function settle(projects) {
  for (const project of projects) {
    if (!existsSync(takeRoot(project))) {
      fail(`${project.id}: ${takeRoot(project)} stands nowhere, and the snapshot is copied off the take rather than off the tree`);
    }
    const settled = settleTaken(project);
    takeLocks(project);
    console.log(`[sync-upstream] ${project.id}: ${settled.length} entr(ies) stand settled at ${settleRoot(project)}`);
  }
}

function writeTree(project) {
  const source = takeRoot(project);
  const destination = projectRoot(project);
  if (resolve(source) === resolve(destination)) return;
  if (existsSync(destination)) {
    console.log(`[sync-upstream] ${project.id}: ${destination} stands from an earlier run and is replaced whole, and nothing is read off it`);
  }
  rmSync(destination, { recursive: true, force: true });
  mkdirSync(dirname(destination), { recursive: true });
  copyTree(source, destination);
  const stripped = sweepFace(project, destination);
  if (stripped.length > 0) {
    console.log(`[sync-upstream] ${project.id}: ${stripped.length} entr(ies) the strip removed stand no longer at ${destination}`);
  }
  if (!existsSync(destination)) {
    fail(`${project.id}: the strip left no directory at ${destination}, and a tree is stripped rather than deleted`);
  }
}

function sweepFace(project, root) {
  const face = stripRules(project);
  const frame = shellFrameCard(project)?.split('/').filter((part) => part !== '') ?? [];
  const removed = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const named = `${where}${entry.name}`;
      const depth = where.split('/').filter((part) => part !== '').length;
      if (!(depth === 0 && frame.includes(entry.name)) && face.within(entry, where, root)) {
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

function take(projects) {
  for (const project of projects) landTree(project);
  return { projects };
}

function settleStep(projects) {
  settle(projects);
  mirrorTrees(projects);
}

function landAbsorbedMembers(projects) {
  landRootCards(projects);
  process.stdout.write(
    `[sync-upstream] merge: ${projects.map((project) => project.id).join(', ')} speak from the repository root alone, and the shell ` +
      `face stands at ${shellFace().where}\n`,
  );
  return syncAbsorbedMembers({ check: false, settleRoot, frontend: syncAbsorbedFrontend });
}

function statedSection(notice, project) {
  const section = notice
    .split(/\n(?=\d+\.\s)/u)
    .find((part) => new RegExp(`^\\s*Remote:\\s+${project.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'mu').test(part));
  if (section === undefined) {
    fail(`${project.id}: NOTICE names no section for ${project.url}, and a tree is taken from what NOTICE names`);
  }
  return section;
}

function statedField(section, label) {
  const stated = section.match(new RegExp(`^\\s*${label}:\\s*(\\S+)\\s*$`, 'mu'))?.[1];
  return stated === undefined ? null : stated.split('\\').join('/');
}

function compareWithNotice(projects) {
  const notice = readFileSync(NOTICE, 'utf8');
  for (const project of projects) {
    const section = statedSection(notice, project);
    const taken = {
      url: project.url,
      branch: project.branch,
      root: relative(REPO_ROOT, takeRoot(project)).split('\\').join('/'),
    };
    for (const [key, label] of NOTICE_FIELDS) {
      const named = statedField(section, label);
      if (named !== taken[key]) {
        fail(
          `${project.id}: the ${key} this tree is taken by is ${taken[key]}, and NOTICE names ${label}: ${named ?? 'nowhere'}, ` +
            `where ${DECLARATION_PATH.split(/[\\/]/).pop()} and the take state it`,
        );
      }
    }
  }
}

function absorb(projects) {
  compareWithNotice(projects);
  for (const project of projects) layTaken(project);
  for (const project of projects) writeTree(project);
}

const STEPS = new Map([
  ['take', (projects) => take(projects)],
  ['settle', (projects) => settleStep(projects)],
  ['merge', (projects) => merge(projects)],
  ['absorb', (projects) => absorb(projects)],
  ['strip', (projects) => strip(projects)],
  ['deshell', (projects) => deshell(projects)],
  ['patches', (projects) => patches(projects)],
]);

function runSteps(names) {
  const projects = absorbedProjects();
  for (const name of names) {
    const step = STEPS.get(name);
    if (step === undefined) fail(`${name} is not a step this file carries: ${[...STEPS.keys()].join(', ')}`);
    step(projects);
    process.stdout.write(`[sync-upstream] ${name}: done\n`);
  }
  if (names.includes('settle')) dissolve();
}

function dissolve() {
  rmSync(join(targetDir(), 'take'), { recursive: true, force: true });
  rmSync(join(targetDir(), 'settle'), { recursive: true, force: true });
}

const requested = process.argv.slice(2);
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  if (requested.length === 0) runSteps([...STEPS.keys()]);
  else runSteps(requested);
}
