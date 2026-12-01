#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXCLUDED,
  MEMBER,
  REPO_ROOT,
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  UNLISTED,
  absorbedProjects,
  cutCard,
  frontendDestinations,
  frontendMembership,
  frontendRoots,
  mirrorRoot,
  projectRoot,
  snapshotSections,
  stripRules,
} from './absorbed-sources.mjs';
import { payloadDeclaration, payloadProject, resolveLanding } from './miniapp-entry.mjs';

const HOST_WORKSPACE = join(REPO_ROOT, 'pnpm-workspace.yaml');
const HOST_MANIFEST = join(REPO_ROOT, 'Cargo.toml');
const DECLARATION = join(REPO_ROOT, 'scripts', 'miniapp-payload.json');
const SENTINEL = '# [upstream-sync]';
const REGION_KEY = 'absorbed frontend packages';

function readManifest(text, where) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(
      `[sync-absorbed-frontend] ${where} is not readable as JSON (${error.message}), so the closure cannot tell which ` +
        'packages that tree names',
    );
  }
}

function workspaceDeps(manifest, where) {
  const names = [];
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [name, spec] of Object.entries(manifest[field] ?? {})) {
      if (typeof spec === 'string' && spec.startsWith('workspace:')) names.push(name);
    }
  }
  return names;
}

function snapshotManifests(project) {
  const byName = new Map();
  for (const [where, section] of snapshotSections(project)) {
    if (where.split('/').pop() !== TREE_PACKAGE_MANIFEST) continue;
    const directory = where.includes('/') ? where.slice(0, where.lastIndexOf('/')) : '.';
    const manifest = readManifest(section.text, `${project.id}/${where}`);
    const name = manifest?.name;
    if (typeof name === 'string' && name !== '' && !byName.has(name)) {
      byName.set(name, { directory, manifest, where, text: section.text });
    }
  }
  return byName;
}

function miniappRoot() {
  const payload = payloadDeclaration();
  const landing = resolveLanding(payload);
  if (!landing.endsWith(`${payload.appId}`)) {
    throw new Error(
      `[sync-absorbed-frontend] ${DECLARATION} lands ${payload.appId} at ${landing}, and the landing names a MiniApp other ` +
        'than the one that card names',
    );
  }
  const declared = absorbedProjects()
    .flatMap((project) => frontendRoots(project)
      .filter((root) => frontendMembership(project, root) === 'mini-app-payload')
      .map((root) => ({ project, root })));
  if (declared.length !== 1) {
    throw new Error(
      `[sync-absorbed-frontend] the declaration names ${declared.length} frontend root(s) as \`mini-app-payload\` ` +
        `(${declared.map(({ project, root }) => `${project.id}: ${JSON.stringify(root)}`).join(', ') || 'none'}), and a host ` +
        'carries one MiniApp landing',
    );
  }
  const [{ project, root }] = declared;
  if (project.id !== payload.source || root !== payload.root) {
    throw new Error(
      `[sync-absorbed-frontend] ${DECLARATION} lands ${payload.source}'s ${JSON.stringify(payload.root)}, and the declaration ` +
        `names ${project.id}'s ${JSON.stringify(root)} as the \`mini-app-payload\`: one payload is one landing`,
    );
  }
  return root;
}
function relativeToRepo(path) {
  const cut = path.slice(REPO_ROOT.length + 1).split('\\').join('/');
  return cut === '' ? '.' : cut;
}

/// The strip removes every card a tree states, so each one is written back where the tree stated it, in the
/// mirrored tree the build reads, and the take settled each one into the snapshot, which is where the text
/// comes from. Every `package.json` the snapshot carries is written, whatever the closure holds: a frontend
/// card is that frontend's own declaration face -- the `vite.config.ts` beside it resolves its plugins through
/// it -- and the closure decides what the one host `pnpm-workspace.yaml` names, not which cards stand in a
/// mirror. A crate's card is written only where the host workspace names it as a member or points a patch edge
/// at it, since no other crate's card is read, and the directories it names are read here and nowhere else.
/// The card a tree states for itself: the mirror carries it at the path the snapshot keeps it under, and it
/// is the one copy the take read before any strip touched the tree. So each such card is written here, and
/// the frontend card face writes none of them a second time. A crate's card stands where the directory the
/// tree states it in stands in the mirror: the strip keeps the source and the deshell face takes only window
/// directories, so a card the snapshot keeps over a directory the mirror carries nowhere is a card in a
/// directory no build reads.
export function treeCards(projects) {
  const cards = new Map();
  for (const project of projects) {
    for (const [where, section] of snapshotSections(project)) {
      const name = where.split('/').pop();
      if (name !== TREE_PACKAGE_MANIFEST && name !== TREE_MANIFEST) continue;
      const at = join(mirrorRoot(project), ...where.split('/'));
      if (name === TREE_MANIFEST && !existsSync(dirname(at))) continue;
      cards.set(at, section.text);
    }
  }
  return cards;
}

/// Every card a tree states is put back where that tree stated it: the strip takes every card out of a tree, and
/// the deshell face takes a crate directory with the card standing in it, so the cards the host workspace names its
/// members at stand written here and nowhere else. A graph is read from the cards that stand when cargo reads them,
/// and a member whose card stands nowhere is a workspace cargo refuses rather than a graph it resolves. Each tree's
/// copy the install laid is where a launcher starts from, and tauri watches the crate's card in that copy, so every
/// card is put back there too at the place it stands at in the mirror.
export function restoreTreeCards(projects, laid = new Map()) {
  let written = 0;
  for (const [at, text] of treeCards(projects)) {
    const project = projects.find((entry) => at.startsWith(mirrorRoot(entry)));
    const copies = [at];
    const copy = project === undefined ? undefined : laid.get(project.id);
    if (copy !== undefined && copy !== null) copies.push(join(copy, at.slice(mirrorRoot(project).length)));
    for (const place of copies) {
      if (existsSync(place)) continue;
      mkdirSync(dirname(place), { recursive: true });
      writeFileSync(place, cutCard(place, cardWithoutTestTables(text, excludedCard(project, place))), 'utf8');
      written += 1;
    }
  }
  return written;
}

/// A card the tree's own `[workspace]` lists under `exclude` is one the one lock resolves as a directory of its own
/// rather than a member: cargo reads its targets, so a target table naming a file the strip removed is a card cargo
/// refuses at the crate's own root. A card the tree lists under `members` or names nowhere keeps every table it wrote.
export function excludedCard(project, place) {
  if (project === undefined) return MEMBER;
  const sections = snapshotSections(project);
  const root = sections.get(TREE_MANIFEST);
  if (root === undefined) return MEMBER;
  const directory = relative(mirrorRoot(project), place).split(sep).slice(0, -1).join('/');
  const text = root.text;
  const listed = (name) => (text.match(new RegExp(`^${name}\\s*=\\s*\\[([\\s\\S]*?)\\]`, 'm'))?.[1] ?? '')
    .split(/\r?\n/)
    .map((line) => /"([^"]+)"/.exec(line)?.[1])
    .filter((entry) => entry !== undefined)
    .map((entry) => entry.split('\\').join('/'));
  const holds = (entry) => directory === entry || directory.startsWith(`${entry}/`);
  if (listed('exclude').some(holds)) return EXCLUDED;
  return listed('members').some(holds) ? MEMBER : UNLISTED;
}

/// The tables a card states for targets the strip takes down: a `[[test]]` names a file under `tests/<t>` the strip
/// removes and a `[dev-dependencies]` answers those targets and no other, and cargo refuses a card naming a test its
/// tree no longer carries. A `[[bench]]` is the same table over `benches/<t>`. `[[example]]` is not one of these: the
/// strip names no `examples` directory, so an example stands where the card points at it.
const TEST_TARGET_TABLES = ['test', 'bench'];

/// The one reading a tree's card takes at every place a tree's card is written: a `[[test]]` names a file under
/// `tests/<t>` and a `[dev-dependencies]` answers those targets and no other, and the strip takes both down, so a
/// card that keeps them names a target its tree no longer carries. A card the tree's own `[workspace]` lists under
/// neither array is landed where it stands and keeps every table it wrote.
export function cardWithoutTestTables(text, standing) {
  if (standing === UNLISTED) return text;
  const raw = text.split(/(?<=\n)/);
  const out = [];
  let leaving = false;
  for (const line of raw) {
    const header = line.trim().match(/^\[\[?([^\]]+)\]\]?$/);
    if (header !== null) {
      const named = header[1].trim();
      leaving = TEST_TARGET_TABLES.includes(named) || named === 'dev-dependencies';
    }
    if (!leaving) out.push(line);
  }
  return out.join('');
}

/// The directories the host workspace names a crate at, read off its `members` array and its
/// `[patch.crates-io]` table: the entries are written from the repository root, and the mirror carries a tree
/// at a root of its own, so an entry under a tree is read as the directory it names inside that tree's mirror.
function directedDirectories() {
  const hostText = readFileSync(HOST_MANIFEST, 'utf8');
  const directories = new Set();
  const at = (named) => {
    for (const project of absorbedProjects()) {
      if (named !== project.root && !named.startsWith(`${project.root}/`)) continue;
      return join(mirrorRoot(project), ...named.slice(project.root.length).split('/').filter((part) => part !== ''));
    }
    return join(REPO_ROOT, ...named.split('/'));
  };
  for (const entry of membersOf(hostText)) directories.add(at(entry));
  for (const [, target] of hostText.matchAll(/^\s*[A-Za-z0-9_-]+\s*=\s*\{[^}]*\bpath\s*=\s*"([^"]+)"/gmu)) {
    directories.add(at(target.replace(/\\/g, '/')));
  }
  return directories;
}

function membersOf(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => /^members\s*=\s*\[/.test(line));
  if (start === -1) {
    throw new Error(
      `[sync-absorbed-frontend] ${HOST_MANIFEST} states no \`members\` array, so no directory is named as a member and no crate card ` +
        'is read where the mirror stands',
    );
  }
  const entries = [];
  for (let at = start; at < lines.length; at += 1) {
    const quoted = lines[at].match(/^\s*"([^"]+)"\s*,?\s*$/);
    if (quoted !== null) entries.push(quoted[1]);
    if (at > start && /^\s*\]/.test(lines[at])) break;
  }
  return entries;
}

function closureForProject(project, landing) {
  const roots = frontendRoots(project);
  if (roots.length === 0) return [];
  const treeRoot = projectRoot(project);
  const byName = snapshotManifests(project);
  const byDirectory = new Map([...byName.values()].map((entry) => [entry.directory, entry]));
  const wanted = new Set();
  const visited = new Set();
  const queue = [];
  for (const root of roots) {
    if (root === landing.root && project.id === landing.id) continue;
    if (frontendMembership(project, root) !== 'pnpm-closure') continue;
    if (!byDirectory.has(root)) {
      throw new Error(
        `[sync-absorbed-frontend] ${project.id}: declared frontend root ${JSON.stringify(root)} carries no package.json in ` +
          'the snapshot the take wrote, so the closure has nothing to start from there',
      );
    }
    queue.push(root);
  }
  while (queue.length > 0) {
    const asked = queue.shift();
    const entry = byByNameOrDirectory(byName, byDirectory, asked);
    if (entry === undefined) {
      throw new Error(
        `[sync-absorbed-frontend] ${project.id}: the snapshot carries no package.json for ${JSON.stringify(asked)}, and the ` +
          'closure reads every package it carries out of the snapshot',
      );
    }
    if (visited.has(entry.directory)) continue;
    visited.add(entry.directory);
    wanted.add(entry.directory);
    for (const name of workspaceDeps(entry.manifest, `${project.id}/${entry.where}`)) {
      if (!byName.has(name)) {
        throw new Error(
          `[sync-absorbed-frontend] ${project.id}: ${entry.where} resolves \`${name}\` through a \`workspace:\` spec, and no ` +
            'package.json in that tree declares that name',
        );
      }
      queue.push(name);
    }
  }
  return [...wanted]
    .map((directory) => relativeToRepo(join(treeRoot, ...directory.split('/').filter((part) => part !== '.'))))
    .sort();
}

function byByNameOrDirectory(byName, byDirectory, asked) {
  return byName.get(asked) ?? byDirectory.get(asked);
}

function segment(key = REGION_KEY) {
  return {
    begin: `${SENTINEL} ${key} (generated; do not edit by hand)`,
    end: `${SENTINEL} ${key} end`,
  };
}

function renderRegion(lines, key, rows) {
  const { begin, end } = segment(key);
  const body = [begin, ...rows, end];
  const start = lines.indexOf(begin);
  const stop = lines.indexOf(end);
  if (start !== -1 && stop > start) return lines.slice(0, start).concat(body, lines.slice(stop + 1));
  const anchor = lines.findIndex((line) => /^packages:/.test(line));
  if (anchor === -1) return lines.concat(['packages:'], body);
  const head = lines.slice(0, anchor + 1);
  if (/^packages:\s*\[\s*\]\s*$/.test(head[anchor])) head[anchor] = 'packages:';
  return head.concat(body, lines.slice(anchor + 1));
}

function render(hostText, paths) {
  const lines = renderRegion(hostText.split('\n'), REGION_KEY, paths.map((path) => `  - ${JSON.stringify(path)}`));
  return lines.join('\n');
}

function statedPaths(hostText) {
  const lines = hostText.split('\n');
  const start = lines.indexOf(segment().begin);
  const stop = lines.indexOf(segment().end);
  if (start === -1 || stop <= start) return [];
  const held = [];
  for (const line of lines.slice(start + 1, stop)) {
    const quoted = line.trim().match(/^-\s*"([^"]+)"$/);
    if (quoted !== null) held.push(quoted[1]);
  }
  return held;
}

export function syncAbsorbedFrontend({ check = false, quiet = false, directed = null } = {}) {
  if (!existsSync(HOST_WORKSPACE)) {
    throw new Error(`[sync-absorbed-frontend] ${HOST_WORKSPACE} stands nowhere, so no closure is in place to compare against`);
  }
  const read = readFileSync(HOST_WORKSPACE, 'utf8');
  const projects = absorbedProjects();
  const carrier = payloadProject(payloadDeclaration());
  const landing = { id: carrier.id, root: miniappRoot() };
  const adopted = [...new Set([landing.root, ...frontendRoots(carrier)])]
    .map((entry) => join(carrier.root, ...entry.split('/')).split('\\').join('/'));
  const collected = [];
  const elsewhere = [];
  let carried = 0;
  for (const project of projects) {
    for (const destination of frontendDestinations(project)) {
      if (destination.membership !== 'pnpm-closure') elsewhere.push(destination);
    }
    const paths = closureForProject(project, landing);
    if (paths.length === 0) continue;
    carried += 1;
    collected.push(...paths);
  }
  const unique = [...new Set(collected)].sort();
  const written = statedPaths(read);
  const outside = adopted.filter((path) => unique.includes(path));
  if (outside.length > 0) {
    throw new Error(
      `[sync-absorbed-frontend] ${outside.join(', ')} is reached from a frontend root of ${landing.id} and is also a root the ` +
        'one frontend closure carries, and one root is resolved by one set of packages',
    );
  }
  const misplaced = elsewhere.filter((entry) => written.includes(entry.path));
  if (misplaced.length > 0) {
    throw new Error(
      `[sync-absorbed-frontend] ${misplaced
        .map((entry) => `FRONTEND: ${entry.path} is ${entry.membership} and stands under ${segment().begin} of pnpm-workspace.yaml`)
        .join('; ')}`,
    );
  }
  for (const [at, text] of treeCards(projects)) {
    if (!existsSync(dirname(at))) continue;
    const project = projects.find((entry) => at.startsWith(mirrorRoot(entry)));
    writeFileSync(at, cardWithoutTestTables(text, excludedCard(project, at)), 'utf8');
  }
  const nextText = render(read, unique);
  const summary = `${unique.length} package(s) from ${carried} absorbed tree(s)`;
  if (nextText === read) {
    if (!quiet) console.log(`[sync-absorbed-frontend] up to date: ${summary}`);
    return { packages: unique.length, projects: carried, changed: false };
  }
  if (check) {
    throw new Error(
      `[sync-absorbed-frontend] OUT OF DATE: host pnpm workspace does not match the absorbed manifests (${summary}). ` +
        'Run `node scripts/sync-absorbed-frontend.mjs` to rewrite it.',
    );
  }
  writeFileSync(HOST_WORKSPACE, nextText, 'utf8');
  if (!quiet) console.log(`[sync-absorbed-frontend] rewrote host pnpm workspace: ${summary}`);
  return { packages: unique.length, projects: carried, changed: true };
}

export function refusedProjectArtifacts(project) {
  const face = stripRules(project);
  const root = projectRoot(project);
  const standing = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (face.spares(entry, root)) {
        walk(full);
        continue;
      }
      if (face.within(entry.name)) {
        standing.push(relativeToRepo(full));
        continue;
      }
      if (entry.isDirectory()) walk(full);
    }
  };
  if (existsSync(root)) walk(root);
  return standing;
}

export function refuseProjectArtifacts(projects) {
  const left = projects.flatMap((project) => refusedProjectArtifacts(project));
  if (left.length === 0) return;
  throw new Error(
    `[sync-absorbed-frontend] ${left.join(', ')} stands in an absorbed tree, and no run removes an artifact from a tree: a ` +
      'tree is taken whole and never written into, so a copy that stands is the copy, and a strip rule face removes only what ' +
      'the take wrote on its way in',
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    syncAbsorbedFrontend({ check: process.argv.includes('--check') });
    process.exit(0);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
