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
  crateDirectoryPath,
  deshellFace,
  mirrorRoot,
  shellFace,
  shellFrame,
  snapshotSections,
  stripRules,
  takeRoot,
} from './absorbed-sources.mjs';
import { patchTableRows, syncAbsorbedMembers } from './sync-absorbed-members.mjs';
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

function mirrorTake(project) {
  const from = takeRoot(project);
  const to = mirrorRoot(project);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(dirname(to), { recursive: true });
  copyTree(from, to);
  mirrorPatchSources(project, to);
  console.log(`[sync-upstream] ${project.id}: ${from} stands mirrored at ${to}`);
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
      fail(`${project.id}: ${root} stands nowhere, and the strip acts on the copy the take stands mirrored at rather than on the tree`);
    }
    const removed = stripFace(project, root);
    if (removed.length > 0) {
      console.log(`[sync-upstream] ${project.id}: removed ${removed.length} entr(ies) that speak on their own`);
    }
    if (!existsSync(root)) fail(`${project.id}: the strip left no directory at ${root}, and a tree is stripped rather than deleted`);
  }
}

function crateName(project) {
  const directory = crateDirectoryPath(project);
  return directory === '' ? null : directory.split('/')[0];
}

function stripFace(project, root) {
  const face = stripRules(project);
  const crate = crateName(project);
  const frame = shellFrame(project).split('/').filter((part) => part !== '');
  const removed = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const named = `${where}${entry.name}`;
      const depth = where.split('/').filter((part) => part !== '').length;
      if (!(entry.name === crate) && !(depth === 0 && frame.includes(entry.name)) && face.within(entry, where, root)) {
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

/// Every edge a tree states in `[patch.crates-io]` reaches a card, and that card is one the mirror carries once the tree is
/// laid there: a declaration under `patches/` that rewrites the card settles the edge, and an edge whose card stands nowhere
/// is written into a tree nothing here ever settled.
function carriedPatchEdges(project) {
  return new Set(snapshotSections(project).keys());
}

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

/// The blocks the strip face cuts out of a build input, and nothing of the names: a name the face states stands where that
/// directory stands on the copy, so the strip reads it by the place it stands at, while a block names text inside a file the
/// copy keeps and that file is read here. A block whose text the file no longer carries, and whose own boundary line stands
/// in it, is a block the take already states without.
function cutBlocks(project, root) {
  if (!existsSync(root)) return;
  const face = deshellFace(project);
  cutBlockFace(project, root, face.blocks);
  cutLineFace(project, root, face.lines ?? []);
}

function cutBlockFace(project, root, blocksStated) {
  if (blocksStated.length === 0) return;
  const byFile = new Map();
  for (const block of blocksStated) {
    if (!byFile.has(block.file)) byFile.set(block.file, []);
    byFile.get(block.file).push(block);
  }
  for (const [file, blocks] of byFile) {
    const at = join(root, ...file.split('/'));
    if (!existsSync(at)) continue;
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
    if (left !== text) writeFileSync(at, left, 'utf8');
  }
}

/// An entry a build input states as one line, written as the lines it stands in: the file a copy carries a block the strip
/// writes back may state one entry across lines, and the entry a tree states is the line that opens it, so the lines that
/// open it are the lines that carry it and the body below them is no longer the entry's own.
function cutLineFace(project, root, linesStated) {
  if (linesStated.length === 0) return;
  const byFile = new Map();
  for (const entry of linesStated) {
    if (!byFile.has(entry.file)) byFile.set(entry.file, []);
    byFile.get(entry.file).push(entry);
  }
  for (const [file, entries] of byFile) {
    const at = join(root, ...file.split('/'));
    if (!existsSync(at)) continue;
    const text = readFileSync(at, 'utf8').replace(/\r\n/g, '\n');
    let left = text;
    for (const entry of entries) {
      if (!left.includes(entry.expands)) {
        fail(
          `${project.id}: ${file} carries no \`${entry.expands.split('\n')[0].trim()}\` written as the face names it, and that ` +
            'entry is one the copy states as one line',
        );
      }
      left = left.split(entry.expands).join(entry.head);
    }
    if (left !== text) writeFileSync(at, left, 'utf8');
  }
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
    for (const [earlier, other] of replacements.slice(0, index).entries()) {
      if (other?.find === replacement.find) {
        fail(`patches/${name} anchors replacement ${earlier + 1} and replacement ${index + 1} on the same find text in ${face.file}, `
          + 'and one statement is rewritten in one place');
      }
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
  const head = stated.split('/')[0];
  if (head !== project.id && head !== project.root) {
    fail(`patches/${name} anchors on ${stated}, whose head ${head} is neither the tree ${project.id} nor its root ${project.root}`);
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
  const stated = carriedPatchEdges(project);
  return patchTableRows(readFileSync(at, 'utf8'))
    .map((line) => /^\s*([A-Za-z0-9_-]+)\s*=\s*\{\s*path\s*=\s*"([^"]+)"/.exec(line))
    .filter((edge) => edge !== null)
    .map((edge) => ({ crate: edge[1], card: [...edge[2].split('/').filter((part) => part !== '' && part !== '.'), TREE_MANIFEST].join('/') }))
    .filter((edge) => !stated.has(edge.card))
    .map((edge) => edge.crate);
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
  const root = mirrorRoot(project);
  if (!existsSync(root)) return [];
  const locks = locksUnder(root);
  for (const where of locks) rmSync(join(root, ...where.split('/')), { force: true });
  if (locks.length > 0) {
    console.log(
      `[sync-upstream] ${project.id}: ${locks.length} lock(s) stand in the mirror, and the root resolves the one lock: ${locks.join(', ')}`,
    );
  }
  return locks;
}

function take(projects) {
  for (const project of projects) landTree(project);
  return { projects };
}

function landAbsorbedMembers() {
  process.stdout.write(
    `[sync-upstream] merge: ${absorbedProjects().map((project) => project.id).join(', ')} speak from the repository root alone, and the shell ` +
      `face stands at ${shellFace().where}\n`,
  );
  return syncAbsorbedMembers({ check: false, frontend: syncAbsorbedFrontend });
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
    const taken = { url: project.url, branch: project.branch, root: project.root };
    for (const [key, label] of NOTICE_FIELDS) {
      const named = statedField(section, label);
      if (named !== taken[key]) {
        fail(
          `${project.id}: the ${key} this tree is declared with is ${taken[key]}, and NOTICE names ${label}: ${named ?? 'nowhere'}, ` +
            `where ${DECLARATION_PATH.split(/[\\/]/).pop()} states it`,
        );
      }
    }
  }
}

/// The face the tree states for itself is written on the take before the take is laid at the mirror, and the mirror is then
/// the one copy the strip and the blocks act on. A copy laid beside the mirror is a second tree the later steps would have to
/// be pointed at, and nothing this step leaves stands past it: the take is dissolved once the mirror carries the tree.
function absorb(projects) {
  compareWithNotice(projects);
  for (const project of projects) {
    const at = takeRoot(project);
    if (!existsSync(at)) {
      fail(`${project.id}: ${at} stands nowhere, and the tree is taken whole before anything is read off it`);
    }
    writeDerivedFace(project, at);
    mirrorTake(project);
    strip([project]);
    cutBlocks(project, mirrorRoot(project));
    takeLocks(project);
  }
}

function merge(projects) {
  landAbsorbedMembers();
}

const STEPS = new Map([
  ['take', (projects) => take(projects)],
  ['absorb', (projects) => absorb(projects)],
  ['merge', (projects) => merge(projects)],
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
  if (names.includes('merge')) dissolve();
}

function dissolve() {
  rmSync(join(targetDir(), 'take'), { recursive: true, force: true });
}

const requested = process.argv.slice(2);
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  if (requested.length === 0) runSteps([...STEPS.keys()]);
  else runSteps(requested);
}
