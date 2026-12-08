#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT,
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  TREE_WORKSPACE_CARD,
  absorbedProjects,
  frontendCards,
  frontendDestinations,
  frontendMember,
  frontendMembership,
  frontendRoots,
  mechanism,
  memberLanding,
  mirrorRoot,
  mirrorWorkspaceRoot,
  payloadFrontendRoot,
  rootCardSettings,
  seedCardKeys,
  seedRootCard,
  snapshotSections,
  workspaceMembers,
} from './absorbed-sources.mjs';
import { payloadDeclaration, payloadProject, resolveLanding } from './miniapp-entry.mjs';
import { readJsonText } from './toml-lines.mjs';

const DECLARATION = join(REPO_ROOT, 'scripts', 'miniapp-payload.json');
const SENTINEL = '# [upstream-sync]';
const REGION_KEY = 'absorbed frontend packages';
const SETTINGS_KEY = 'absorbed frontend settings';
const TREE_WORKSPACE_ONLY = new Set(['shamefullyHoist']);

const LIFECYCLE_SCRIPTS = new Set(['preinstall', 'install', 'postinstall', 'prepare']);

function hostWorkspace() {
  return join(mirrorWorkspaceRoot(), TREE_WORKSPACE_CARD);
}

function withoutLifecycle(text, where, keys) {
  const card = readManifest(text, where);
  const stated = card?.scripts;
  const lifecycle = typeof stated === 'object' && stated !== null
    ? Object.keys(stated).filter((name) => LIFECYCLE_SCRIPTS.has(name))
    : [];
  if (lifecycle.length !== 0) {
    for (const name of lifecycle) delete stated[name];
    if (Object.keys(stated).length === 0) delete card.scripts;
  }
  return seedRootCard(JSON.stringify(card, null, 2), keys);
}

function closureForProject(project) {
  const root = mirrorRoot(project);
  const members = workspaceMembers(root);
  if (members === null) {
    throw new Error(
      `[sync-absorbed-frontend] ${root} states no ${TREE_WORKSPACE_CARD}, so the closure of ${project.id} is one no step reads and ` +
        'none of its members is installed',
    );
  }
  return members;
}

function readManifest(text, where) {
  try {
    return readJsonText(text, where);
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
  for (const [where, section] of frontendCards(project)) {
    const directory = where.includes('/') ? where.slice(0, where.lastIndexOf('/')) : '.';
    const manifest = readManifest(section.text, `${project.id}/${where}`);
    const name = manifest?.name;
    if (typeof name === 'string' && name !== '' && !byName.has(name)) {
      byName.set(name, { directory, manifest, where, text: section.text });
    }
  }
  return byName;
}

function frontendDirectories(project) {
  return new Map([...snapshotManifests(project)].map(([name, entry]) => [name, entry.directory]));
}

function miniappRoot(payload) {
  const landing = resolveLanding(payload);
  if (!landing.endsWith(`${payload.appId}`)) {
    throw new Error(
      `[sync-absorbed-frontend] ${DECLARATION} lands ${payload.appId} at ${landing}, and the landing names a MiniApp other ` +
        'than the one that card names',
    );
  }
  const project = absorbedProjects().find((entry) => entry.id === payload.source);
  if (project === undefined) {
    throw new Error(`[sync-absorbed-frontend] ${DECLARATION} names \`source\` as ${JSON.stringify(payload.source)}, and no baseline tree is declared under that id`);
  }
  return memberLanding(project, payloadFrontendRoot(project));
}

export function treeCards(projects) {
  const cards = new Map();
  for (const project of projects) {
    for (const [where, section] of snapshotSections(project)) {
      const stated = where.split('/').pop() === TREE_MANIFEST ? cardBody(section.text) : section.text;
      if (where.split('/').pop() === TREE_PACKAGE_MANIFEST) cards.set(`${project.id}\u0000${where}`, { project, where, stated });
      if (where.split('/').pop() === TREE_WORKSPACE_CARD) cards.set(`${project.id}\u0000${where}`, { project, where, stated });
      if (where.split('/').pop() === TREE_MANIFEST && facesFrontend(project, where)) cards.set(`${project.id}\u0000${where}`, { project, where, stated });
    }
  }
  return cards;
}

function facesFrontend(project, where) {
  const directory = where.includes('/') ? where.slice(0, where.lastIndexOf('/')) : '';
  return frontendRoots(project).some((root) => {
    const parts = root.split('/').filter((part) => part !== '' && part !== '.');
    const holds = directory.replace(/\/+$/, '');
    return holds === '' || parts.slice(0, holds.split('/').length).join('/') === holds;
  });
}

function cardBody(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n').map((line) => line.replace(/\r$/, ''));
  const opened = lines[0] !== undefined && /^\s*#\s*>>>\s*lvpa-snapshot\b/.test(lines[0]);
  const closed = lines.length > 1 && /^\s*#\s*<<<\s*lvpa-snapshot\b/.test(lines[lines.length - 1]);
  if (!opened) return text;
  return lines.slice(1, closed ? -1 : undefined).join('\n');
}

function segment(key = REGION_KEY) {
  return {
    begin: `${SENTINEL} ${key} (generated; do not edit by hand)`,
    end: `${SENTINEL} ${key} end`,
  };
}

function renderRegion(lines, key, rows, anchorPattern) {
  const { begin, end } = segment(key);
  const body = [begin, ...rows, end];
  const kept = [];
  let inside = false;
  for (const line of lines) {
    const bare = line.replace(/\r$/, '');
    if (bare === begin) {
      inside = true;
      continue;
    }
    if (bare === end) {
      inside = false;
      continue;
    }
    if (!inside) kept.push(bare);
  }
  const anchor = kept.findIndex((line) => anchorPattern.test(line));
  if (anchor === -1) return kept.concat(['packages:'], body);
  const head = kept.slice(0, anchor + 1);
  if (/^packages:\s*\[\s*\]\s*$/.test(head[anchor])) head[anchor] = 'packages:';
  return head.concat(body, kept.slice(anchor + 1));
}

function render(paths) {
  const lines = renderRegion([], REGION_KEY, paths.map((path) => `  - ${JSON.stringify(path)}`), /^packages:/);
  return lines.join('\n');
}

function renderSettings(settings) {
  const { begin, end } = segment(SETTINGS_KEY);
  const stated = new Set(settings.map(([key]) => key));
  const own = rootCardSettings().filter(([key]) => !stated.has(key));
  const rows = [];
  for (const [key, value, body, notes] of settings.concat(own.map(([key, value]) => [key, value, [], []]))) {
    rows.push(...notes, value === '' ? `${key}:` : `${key}: ${value}`, ...body);
  }
  return [begin, ...rows, end].join('\n');
}

function rootHoistPattern(project) {
  if (project === undefined) return ['publicHoistPattern', '[]', [], []];
  const at = join(mirrorRoot(project), TREE_PACKAGE_MANIFEST);
  if (!existsSync(at)) return ['publicHoistPattern', '[]', [], []];
  const card = readManifest(readFileSync(at, 'utf8'), at);
  const names = [...new Set(['dependencies', 'devDependencies'].flatMap((field) => Object.keys(card[field] ?? {})))].sort();
  return ['publicHoistPattern', JSON.stringify(names), [], []];
}

function workspaceSettings(text) {
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''));
  const settings = [];
  for (let at = 0; at < lines.length; at += 1) {
    const named = /^([A-Za-z][A-Za-z0-9]*):(?:\s+(.*))?$/.exec(lines[at]);
    if (named === null || named[1] === 'packages' || TREE_WORKSPACE_ONLY.has(named[1])) continue;
    const notes = [];
    for (let above = at - 1; above >= 0 && /^\s*#/.test(lines[above]); above -= 1) notes.unshift(lines[above]);
    const value = [];
    for (let below = at + 1; below < lines.length && (lines[below].trim() === '' || /^\s/.test(lines[below])); below += 1) {
      value.push(lines[below]);
    }
    at += value.length;
    const body = trimmed(value);
    settings.push([named[1], named[2] ?? '', body, notes]);
  }
  return settings;
}

function trimmed(rows) {
  const held = [...rows];
  while (held.length > 0 && held[held.length - 1].trim() === '') held.pop();
  return held;
}

export function frontendMembers() {
  const carrier = payloadProject(payloadDeclaration());
  const landing = { id: carrier.id, root: miniappRoot(payloadDeclaration()) };
  const collected = [];
  const settings = [];
  let carried = 0;
  for (const project of absorbedProjects()) {
    if (mechanism(project) !== 'cargo-workspace') continue;
    const card = join(mirrorRoot(project), TREE_WORKSPACE_CARD);
    if (!existsSync(card)) {
      throw new Error(
        `[sync-absorbed-frontend] ${card} stands nowhere, and the packages every frontend closure carries are read off that card ` +
          'alone: the install below resolves a closure no card of that tree states',
      );
    }
    settings.push(...workspaceSettings(readFileSync(card, 'utf8')));
    const paths = closureForProject(project);
    if (paths.length === 0) continue;
    carried += 1;
    collected.push(...paths.map((path) => frontendMember(project, path)));
  }
  settings.push(rootHoistPattern(absorbedProjects().find((project) => mechanism(project) === 'cargo-workspace')));
  const unique = [...new Set(collected)].sort();
  const adopted = [...new Set([landing.root, ...frontendRoots(carrier).map((root) => memberLanding(carrier, root))])];
  const outside = adopted.filter((path) => unique.includes(path));
  if (outside.length > 0) {
    throw new Error(
      `[sync-absorbed-frontend] ${outside.join(', ')} is reached from a frontend root of ${landing.id} and is also a root the ` +
        'one frontend closure carries, and one root is resolved by one set of packages',
    );
  }
  const nextText = [render(unique), renderSettings(settings)].join('\n\n');
  return { nextText, unique, carrier, carried };
}

export function writeFrontendCard() {
  const { nextText, unique } = frontendMembers();
  const card = hostWorkspace();
  const written = !existsSync(card) || readFileSync(card, 'utf8') !== nextText;
  writeFileSync(card, nextText, 'utf8');
  if (unique.length === 0) {
    throw new Error(
      `[sync-absorbed-frontend] no member of any workspace card at the take stands in ${card}, and a card stating no ` +
        'member is no closure the install resolves',
    );
  }
  return { packages: unique.length, written };
}

function belowRoot(path, project) {
  const under = memberLanding(project, '').split('/').filter((part) => part !== '' && part !== '.');
  const parts = path.split('/').filter((part) => part !== '' && part !== '.');
  if (under.some((part, at) => parts[at] !== part)) return null;
  return parts.slice(under.length).join('/');
}

export function syncAbsorbedFrontend({ quiet = false } = {}) {
  const { carried } = frontendMembers();
  const seedKeys = seedCardKeys();
  for (const { project, where } of treeCards(absorbedProjects()).values()) {
    if (where.split('/').pop() !== TREE_PACKAGE_MANIFEST) continue;
    const stated = snapshotSections(project).get(where)?.text;
    if (stated !== undefined) writeFileSync(join(mirrorRoot(project), ...where.split('/')), withoutLifecycle(stated, `${project.id}/${where}`, seedKeys), 'utf8');
  }
  const { packages } = writeFrontendCard();
  if (!quiet) console.log(`[sync-absorbed-frontend] rewrote the cards the mirror reads: ${packages} package(s) from ${carried} absorbed tree(s)`);
  return { packages, projects: carried };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncAbsorbedFrontend();
}
