#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readStringArray, tableHead, tableLines } from './toml-lines.mjs';
import { SEAM_CRATES, SEAM_HOST } from './own-crates.mjs';
import { frontendEntries, hostWorkspace } from './sync-absorbed-frontend.mjs';
import { REPOSITORY_ROOT, targetDir } from './target-dir.mjs';
import {
  TREE_MANIFEST,
  compiledProjects,
  crateCardOf,
  hiddenFromWalk,
  landTreeCards,
  memberRows,
  mirrorRoot,
  patchSources,
  rootCardPath,
  seriesHome,
  shellCardOf,
  takeRoot,
} from './absorbed-sources.mjs';

const HOST_ROOT_FILES = ['rust-toolchain.toml', '.npmrc'];

const VENDOR_DIRECTORY = 'vendor';

const DEPENDENCIES_TABLE = 'workspace.dependencies';

const PACKAGE_TABLE = 'workspace.package';

const PATCH_TABLE = 'patch.crates-io';

const PROFILE_TABLE = /^\[profile\./u;

const ROW = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.+)$/u;

function takeCard(project) {
  return join(takeRoot(project), ...crateCardOf(project).split('/'));
}

function blocks(text, headPattern) {
  const held = [];
  let current = null;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (/^\s*\[/u.test(trimmed)) {
      current = headPattern.test(trimmed) ? { head: trimmed, rows: [] } : null;
      if (current !== null) held.push(current);
      continue;
    }
    const named = current === null ? null : ROW.exec(line);
    if (named !== null) current.rows.push([named[1], named[2].trim()]);
  }
  return held;
}

/** The rows a root card carries from a table of a tree card: one key, one value, and a disagreement stops the run. */
function statedTable(collected, head) {
  const merged = new Map();
  for (const { from, rows } of collected) {
    for (const [key, value] of rows) {
      const stated = merged.get(key);
      if (stated !== undefined && stated.value !== value) {
        throw new Error(
          `[sync-absorbed-members] ${from} states \`${key}\` as ${value} under \`${head}\` and ${stated.from} states it as ${stated.value}: one key is one value every inheriting crate reads`,
        );
      }
      if (stated === undefined) merged.set(key, { value, from });
    }
  }
  return [...merged].flatMap(([key, { value, from }]) => [
    `# [upstream-sync] carried by ${from}, whose cards read it from the root`,
    `${key} = ${value}`,
  ]);
}

function collectedOf(headPattern) {
  const collected = new Map();
  for (const project of compiledProjects()) {
    for (const block of blocks(readFileSync(takeCard(project), 'utf8'), headPattern)) {
      collected.set(block.head, [...(collected.get(block.head) ?? []), { from: project.id, rows: block.rows }]);
    }
  }
  return [...collected].map(([head, tables]) => ({ at: head.replace(/^\[|\]$/gu, ''), rows: statedTable(tables, head) }));
}

function packageDataLines() {
  const carried = new Map(tableLines(readFileSync(join(REPOSITORY_ROOT, TREE_MANIFEST), 'utf8'), PACKAGE_TABLE, TREE_MANIFEST)
    .map((line) => ROW.exec(line))
    .filter((named) => named !== null)
    .map((named) => [named[1], { value: named[2].trim(), from: 'the seed card' }]));
  for (const project of compiledProjects()) {
    for (const [key, value] of blocks(readFileSync(takeCard(project), 'utf8'), new RegExp(`^\\[${PACKAGE_TABLE}\\]$`, 'u')).flatMap((block) => block.rows)) {
      if (key === 'name' || key === 'license-file' || carried.has(key)) continue;
      carried.set(key, { value, from: project.id });
    }
  }
  return [...carried].flatMap(([key, { value, from }]) => (from === 'the seed card' ? [`${key} = ${value}`] : [`# [upstream-sync] carried by ${from}, whose cards read it from the root`, `${key} = ${value}`]));
}

function dependencyLines() {
  const held = new Map();
  for (const project of compiledProjects()) {
    for (const line of tableLines(readFileSync(takeCard(project), 'utf8'), DEPENDENCIES_TABLE, crateCardOf(project))) {
      const named = ROW.exec(line);
      if (named !== null && !held.has(named[1])) held.set(named[1], `${named[1]} = ${named[2].trim()}`);
    }
  }
  return [...held.values()];
}

/** `[patch.crates-io]` as the trees state it, with every path laid under the tree's own place in the product. */
function patchLines() {
  const held = new Map();
  for (const project of compiledProjects()) {
    for (const line of tableLines(readFileSync(takeCard(project), 'utf8'), PATCH_TABLE, crateCardOf(project))) {
      const named = ROW.exec(line);
      if (named === null || held.has(named[1])) continue;
      const stated = /\bpath\s*=\s*"([^"]*)"/u.exec(line);
      held.set(named[1], (stated === null ? line : line.replace(stated[0], `path = ${JSON.stringify(`${project.id}/${segmentsOfPath(stated[1])}`)}`)).trim());
    }
  }
  return [...held.values()];
}

function segmentsOfPath(place) {
  return place.replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.');
}

function excludeRows() {
  const collected = [];
  for (const project of compiledProjects()) {
    const text = readFileSync(takeCard(project), 'utf8');
    if (!EXCLUDES.test(text)) continue;
    for (const entry of readStringArray(text, 'exclude', crateCardOf(project))) {
      collected.push(`"${project.id}/${segmentsOfPath(entry).join('/')}",`);
    }
  }
  const held = [...new Set([...collected, `"${shellExcluded()}",`])];
  return held.length === 0 ? [] : ['exclude = [', ...held, ']'];
}

const MEMBERS = /^\s*members\s*=\s*\[/u;

const EXCLUDES = /^\s*exclude\s*=\s*\[/u;

/**
 * The native shell the series home states carries a workspace of its own, so the root card excludes it and the shell's
 * card keeps saying who its members are. One shell, one workspace, stated by the shell.
 */
function shellExcluded() {
  const home = seriesHome();
  return `${home.id}/${shellCardOf(home)}/`;
}

/**
 * The one root workspace card: the members and excludes the trees state, laid under the place each tree stands at,
 * and every other table as the seed's own card states it. A row the root card states is a row one of those two states.
 */
export function rootCard() {
  const lines = readFileSync(join(mirrorRoot(seriesHome()), TREE_MANIFEST), 'utf8').split('\n');
  const members = memberRows();
  const excludes = excludeRows();
  const kept = [];
  let skipping = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (skipping !== null) {
      if (/^\s*\]/u.test(trimmed)) skipping = null;
      continue;
    }
    if (MEMBERS.test(line)) {
      kept.push('members = [', ...members, ']');
      if (!trimmed.endsWith(']')) skipping = 'members';
      continue;
    }
    if (EXCLUDES.test(line)) {
      kept.push(...excludes);
      if (!trimmed.endsWith(']')) skipping = 'exclude';
      continue;
    }
    kept.push(line);
  }
  return `${kept.join('\n')}\n`;
}

/** The tables the seed's own root card states and no tree does: the package data every crate inherits, and the profiles. */
export function rootTables() {
  return [...packageDataLines(), ...dependencyLines(), ...patchLines()];
}

export function rootTableOf(table) {
  if (table === PACKAGE_TABLE) return packageDataLines();
  if (table === DEPENDENCIES_TABLE) return dependencyLines();
  if (table === PATCH_TABLE) return patchLines();
  if (table === 'profile') return collectedOf(PROFILE_TABLE).flatMap(({ at, rows }) => [`[${at}]`, ...rows]);
  throw new Error(`[sync-absorbed-members] \`${table}\` is no table the root card carries from a tree`);
}

function buildRoot() {
  mkdirSync(targetDir(), { recursive: true });
  for (const name of HOST_ROOT_FILES) {
    if (!existsSync(join(REPOSITORY_ROOT, name))) continue;
    cpSync(join(REPOSITORY_ROOT, name), join(targetDir(), name));
  }
}

function landSeamSources() {
  for (const crate of SEAM_CRATES) {
    cpSync(join(REPOSITORY_ROOT, ...crate.split('/')), join(targetDir(), ...crate.split('/')), {
      recursive: true,
      filter: (at) => !hiddenFromWalk(relative(join(REPOSITORY_ROOT, ...crate.split('/')), at).split(sep).join('/')),
    });
  }
}

/**
 * The seam crates this repository owns stand as members of the crate the tree carries them in, and that crate's card
 * states the edge onto each. The crate is read off the tree by `SEAM_HOST`, and the card above it that states a
 * workspace is the one card that carries the members.
 */
function seamHostCard() {
  const host = join(mirrorRoot(seriesHome()), ...SEAM_HOST.split('/'));
  const card = workspaceCardAbove(host);
  if (card === null) {
    throw new Error(
      `[sync-absorbed-members] no card above ${host} states a workspace, and the ${SEAM_CRATES.length} crate(s) this repository owns stand as members of the crate the tree carries them in`,
    );
  }
  let text = readFileSync(card, 'utf8');
  const rows = seamRows(card);
  const held = memberEntries(text);
  const absent = rows.map(({ path }) => path).filter((path) => !held.has(path));
  if (absent.length > 0) text = insertMembers(text, absent);
  const missing = rows.filter(({ name }) => !new RegExp(`^\\s*${name}\\s*=`, 'mu').test(text));
  if (missing.length > 0) text = insertDependencies(text, missing.map(({ row }) => row));
  writeFileSync(card, text, 'utf8');
}

function workspaceCardAbove(host) {
  for (let at = host; ; at = dirname(at)) {
    const card = join(at, TREE_MANIFEST);
    if (existsSync(card) && /^[ \t]*\[workspace\][ \t]*$/mu.test(readFileSync(card, 'utf8'))) return card;
    if (dirname(at) === at) return null;
  }
}

function memberEntries(text) {
  const held = new Set();
  const lines = text.split('\n');
  const open = lines.findIndex((line) => MEMBERS.test(line));
  if (open === -1) return held;
  const close = lines[open].trim().endsWith(']') ? open + 1 : lines.findIndex((line, at) => at > open && /^\s*\]/u.test(line));
  for (const found of lines.slice(open, close === -1 ? lines.length : close).join('\n').matchAll(/"([^"]*)"/gu)) held.add(found[1]);
  return held;
}

function seamRows(card) {
  return SEAM_CRATES.map((crate) => {
    const name = `lvpa-${crate.split('/').pop()}`;
    const path = relative(dirname(card), join(targetDir(), ...crate.split('/'))).split(sep).join('/');
    return { name, path, row: `${name} = { path = ${JSON.stringify(path)} }` };
  });
}

function insertMembers(text, paths) {
  const run = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split('\n');
  const open = lines.findIndex((line) => MEMBERS.test(line));
  if (lines[open].trim().endsWith(']')) {
    const at = lines[open].lastIndexOf(']');
    const held = lines[open].slice(0, at).trimEnd();
    lines[open] = `${held}${held.endsWith('[') ? '' : ', '}${paths.map((path) => JSON.stringify(path)).join(', ')}]`;
    return lines.join(run);
  }
  const close = lines.findIndex((line, at) => at > open && /^\s*\]/u.test(line));
  if (close === -1) {
    throw new Error('[sync-absorbed-members] the workspace card opens `members` and never closes it, so no member stands below the last one');
  }
  lines.splice(close, 0, ...paths.map((path) => `    ${JSON.stringify(path)},`));
  return lines.join(run);
}

function insertDependencies(text, rows) {
  const run = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split('\n');
  const open = lines.findIndex((line) => line.trim() === '[dependencies]');
  if (open === -1) return `${text.replace(/\n?$/u, '')}${run}${run}[dependencies]${run}${rows.join(run)}${run}`;
  let last = open;
  for (let at = open + 1; at < lines.length && !/^\s*\[/u.test(lines[at]); at += 1) if (lines[at].trim() !== '') last = at;
  lines.splice(last + 1, 0, ...rows);
  return lines.join(run);
}

function pruneVendor() {
  for (const project of compiledProjects()) {
    const directory = join(mirrorRoot(project), VENDOR_DIRECTORY);
    if (!existsSync(directory)) continue;
    const kept = patchSources(project);
    for (const name of readdirSync(directory)) {
      if (kept.has(`${VENDOR_DIRECTORY}/${name}`)) continue;
      rmSync(join(directory, name), { recursive: true, force: true });
    }
  }
}

export function syncAbsorbedMembers({ quiet = false } = {}) {
  landTreeCards(compiledProjects());
  buildRoot();
  landSeamSources();
  mkdirSync(dirname(rootCardPath()), { recursive: true });
  writeFileSync(rootCardPath(), rootCard(), 'utf8');
  writeFileSync(hostWorkspace(), frontendEntries().nextText, 'utf8');
  seamHostCard();
  pruneVendor();
  if (!quiet) console.log('[sync-absorbed-members] wrote the root card, the closure card, and the cards the trees state');
  return { cards: compiledProjects().length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncAbsorbedMembers();
}
