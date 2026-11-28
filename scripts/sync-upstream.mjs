#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DECLARATION_PATH,
  REPO_ROOT,
  absorbedProjects,
  buildConfigFiles,
  carriedNames,
  deshellFace,
  lockFiles,
  projectRoot,
  settleRoot,
  settleTaken,
  settleTreesRoot,
  shellFace,
  shellFrame,
  snapshotStrippedAbsence,
  stripRules,
  takeRoot,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { syncAbsorbedFrontend } from './sync-absorbed-frontend.mjs';
import { targetDir } from './target-dir.mjs';

const NOTICE = join(REPO_ROOT, 'NOTICE');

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
  const { frame: frames, crate, ...window } = shellFace().card;
  writeFileSync(at, `${JSON.stringify({ ...stated, ...window }, null, 2)}\n`, 'utf8');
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
      for (const kept of [...new Set(blocks.flatMap((block) => block.retains))]) {
        if (!text.includes(kept)) {
          fail(`${project.id}: ${file} carries no \`${kept}\`, and that line is the boundary the crate stays a member on`);
        }
      }
      const cuts = [];
      for (const block of blocks) {
        const opens = text.indexOf(block.opens);
        if (opens === -1) {
          fail(`${project.id}: ${file} carries no block opening \`${block.opens.split('\n')[0].trim()}\`, so the window block this face names stands nowhere`);
        }
        const end = blockEnd(text, opens);
        if (end === -1) fail(`${project.id}: the block in ${file} closes nowhere, so the face cannot be cut by brace depth`);
        cuts.push([opens, end]);
      }
      let left = text;
      for (const [opens, end] of [...cuts].sort((one, other) => other[0] - one[0])) {
        left = `${left.slice(0, opens)}${left.slice(end)}`;
      }
      writeFileSync(at, left, 'utf8');
    }
  }
}

/// The block a face names ends at the `}` that closes the function it opens inside: the depth is counted
/// from the brace that opens that function, which is the farthest one the opening text reaches back to,
/// or the one its own first line opens where the opening text begins at the function itself.
function blockEnd(text, from) {
  let at = from - 1;
  while (at >= 0 && text[at] !== '{') at -= 1;
  if (at < 0) {
    at = text.indexOf('{', from);
    if (at < 0) return -1;
  }
  let depth = 0;
  for (; at < text.length; at += 1) {
    if (text[at] === '{') depth += 1;
    else if (text[at] === '}') {
      depth -= 1;
      if (depth === 0) return at + 1;
    }
  }
  return -1;
}

function patches(projects) {
  const files = readdirSync(join(REPO_ROOT, 'patches')).filter((name) => name.endsWith('.patch.json'));
  const claimed = new Set();
  for (const name of files) {
    const face = JSON.parse(readFileSync(join(REPO_ROOT, 'patches', name), 'utf8'));
    if (typeof face?.landed !== 'string' || !face.landed.includes(':')) {
      fail(`patches/${name} carries no \`landed\` head, so nothing says which tree it lands in`);
    }
    const tree = face.landed.slice(0, face.landed.indexOf(':'));
    if (!projects.some((project) => project.id === tree)) {
      fail(`patches/${name} lands in ${tree}, and that is no absorbed tree this repository takes`);
    }
    claimed.add(tree);
  }
  for (const project of projects) {
    if (claimed.has(project.id)) continue;
    fail(`no declaration under patches/ lands in ${project.id}, and a tree the take strips reaches the mirror through its patches`);
  }
  console.log(`[sync-upstream] patches: ${files.length} declaration(s) stand under patches/`);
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
  deshell([project], takeRoot);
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
  const members = syncAbsorbedMembers({ check: false, settleRoot });
  syncAbsorbedFrontend({ check: false });
  process.stdout.write(
    `[sync-upstream] merge: ${projects.map((project) => project.id).join(', ')} speak from the repository root alone, and the shell ` +
      `face stands at ${shellFace().where}\n`,
  );
  if (members.pending !== undefined) return { pending: members.pending };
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
  ['merge', (projects) => merge(projects)],
  ['strip', (projects) => strip(projects)],
  ['deshell', (projects) => deshell(projects, projectRoot)],
  ['patches', (projects) => patches(projects)],
]);

const ORDER = ['take', 'absorb', 'merge', 'strip', 'deshell', 'patches'];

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
