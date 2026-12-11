#!/usr/bin/env node

import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readStringArray, tableHead } from './toml-lines.mjs';
import {
  PRODUCT_PLACE,
  TREE_MANIFEST,
  compiledProjects,
  crateCardOf,
  landTreeCards,
  memberRows,
  mirrorRoot,
  rootCardPath,
  seatOf,
  seriesHome,
  shellCardOf,
  statedPlace,
  takeRoot,
  targetDir,
} from './absorbed-sources.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { seamCards } from './seams.mjs';

/** The files this repository states at its own root and the product carries at its root, none of them a tree's. */
const SEED_ROOT_FILES = ['rust-toolchain.toml', '.npmrc'];

/** The files this repository states for a product whose tree states none: a lockfile it holds, read by that tree's cards. */
const PRODUCT_LOCK = 'Cargo.lock';

const VENDOR_DIRECTORY = 'vendor';

const ROW = /^\s*"?([A-Za-z0-9_-]+)"?\s*=\s*(.+)$/u;

const MEMBERS = /^\s*members\s*=\s*\[/u;

const EXCLUDES = /^\s*exclude\s*=\s*\[/u;

const PROFILE_TABLE = /^profile\./u;

const SEED_CARD = join(REPOSITORY_ROOT, TREE_MANIFEST);

function takeCard(project) {
  return join(takeRoot(project), ...crateCardOf(project).split('/'));
}

/** The rows of every table a card states under the heads a pattern names, each row as the card writes it. */
function rowsUnder(text, headPattern) {
  const held = [];
  let current = false;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (/^\s*\[/u.test(trimmed)) {
      current = headPattern.test(tableHead(trimmed) ?? '');
      continue;
    }
    if (current && ROW.test(line) && !trimmed.startsWith('#')) held.push(trimmed);
  }
  return held;
}

/** One key, one row: the first tree to state a key states it, and a later tree stating it again stands aside. */
function firstByKey(rows) {
  const held = new Map();
  for (const row of rows) {
    const key = ROW.exec(row)?.[1];
    if (!held.has(key)) held.set(key, row);
  }
  return [...held.values()];
}

function segments(place) {
  return String(place).replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.');
}

/** `[patch.crates-io]` as the trees state it, with every path laid under the tree's own place in the product. */
function patchRows() {
  const held = new Map();
  for (const project of compiledProjects()) {
    for (const row of rowsUnder(readFileSync(takeCard(project), 'utf8'), (head) => head === 'patch.crates-io')) {
      const key = ROW.exec(row)?.[1];
      if (key === undefined || held.has(key)) continue;
      const stated = /\bpath\s*=\s*"([^"]*)"/u.exec(row);
      held.set(key, stated === null ? row : row.replace(stated[0], `path = ${JSON.stringify(`${project.id}/${segments(stated[1]).join('/')}`)}`));
    }
  }
  return [...held.values()];
}

/** Every profile table the trees state, each head whole, the first tree that states a head stating it. */
function profileRows() {
  const held = new Map();
  for (const project of compiledProjects()) {
    const text = readFileSync(takeCard(project), 'utf8');
    for (const line of text.split('\n')) {
      const head = tableHead(line.trim());
      if (head !== null && PROFILE_TABLE.test(head) && !held.has(head)) held.set(head, rowsUnder(text, (one) => one === head));
    }
  }
  return [...held].flatMap(([head, rows]) => [`[${head}]`, ...rows]);
}

/**
 * The rows a marker of the seed card stands for: `patches` and `profiles` name a family of heads the trees state one after
 * another, and any other marker names one head of one table, whose rows stand there as the trees write them.
 */
function markerRows(marker) {
  const head = marker.replace(/^absorbed /u, '').trim();
  if (head === 'patches') return patchRows();
  if (head === 'profiles') return profileRows();
  return firstByKey(compiledProjects().flatMap((project) => rowsUnder(readFileSync(takeCard(project), 'utf8'), (one) => one === head)));
}

/** The native shell carries a workspace of its own, so the root card excludes it and the shell's card says its members. */
function shellExclude() {
  return `"${seriesHome().id}/${shellCardOf(seriesHome())}/",`;
}

function excludeRows() {
  const collected = [];
  for (const project of compiledProjects()) {
    const text = readFileSync(takeCard(project), 'utf8');
    if (!EXCLUDES.test(text)) continue;
    for (const entry of readStringArray(text, 'exclude', crateCardOf(project))) collected.push(`"${project.id}/${segments(entry).join('/')}",`);
  }
  return [...new Set([...collected, shellExclude()])];
}

/**
 * The one root workspace card of the product: the seed card whole, with `members` and `exclude` as the trees state them under
 * the place each tree stands at, and every marker replaced in place by the rows of the tables it names.
 */
export function rootCard() {
  const kept = [];
  for (const line of readFileSync(SEED_CARD, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (MEMBERS.test(trimmed)) {
      kept.push('members = [', ...memberRows(), ']');
      continue;
    }
    if (EXCLUDES.test(trimmed)) {
      kept.push('exclude = [', ...excludeRows(), ']');
      continue;
    }
    const marker = /^# \[upstream-sync\] (.+?)(?: end)?$/u.exec(trimmed);
    if (marker === null) {
      kept.push(line);
      continue;
    }
    kept.push(...markerRows(marker[1]));
  }
  return `${kept.join('\n').replace(/\n{3,}/gu, '\n\n').trimEnd()}\n`;
}

function memberEntries(text) {
  const lines = text.split('\n');
  const open = lines.findIndex((line) => MEMBERS.test(line));
  if (open === -1) return new Set();
  const close = lines[open].trim().endsWith(']') ? open + 1 : lines.findIndex((line, at) => at > open && /^\s*\]/u.test(line));
  return new Set([...lines.slice(open, close === -1 ? lines.length : close).join('\n').matchAll(/"([^"]*)"/gu)].map((found) => found[1]));
}

function insertMembers(text, paths) {
  const run = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split('\n');
  const open = lines.findIndex((line) => MEMBERS.test(line));
  if (open === -1) throw new Error('[sync-absorbed-members] a tree states no `members`, and a crate this repository carries is a member of it');
  if (lines[open].trim().endsWith(']')) {
    const at = lines[open].lastIndexOf(']');
    const head = lines[open].slice(0, at).trimEnd();
    lines[open] = `${head}${head.endsWith('[') ? '' : head.endsWith(',') ? ' ' : ', '}${paths.map((path) => JSON.stringify(path)).join(', ')}]`;
    return lines.join(run);
  }
  const close = lines.findIndex((line, at) => at > open && /^\s*\]/u.test(line));
  if (close === -1) throw new Error('[sync-absorbed-members] the workspace card opens `members` and never closes it');
  lines.splice(close, 0, ...paths.map((path) => `    ${JSON.stringify(path)},`));
  return lines.join(run);
}

/**
 * The place one crate this repository states stands in the product: the crate keeps the key its own card states, and it
 * stands at the crates directory the tree it lands in keeps, below the place the declaration names.
 */
function crateBelow(name, card, crate) {
  const held = segments(String(crate?.path ?? ''));
  const at = join(REPOSITORY_ROOT, ...held, TREE_MANIFEST);
  if (held.length === 0 || !existsSync(at)) throw new Error(`crates/wiring/seams/${name} names ${JSON.stringify(crate?.path)}, and ${at} states no card`);
  const key = held[held.length - 1];
  const seat = seatOf(name, card?.landed);
  return { key, seat, at, place: join(mirrorRoot({ id: seat.tree }), ...segments(seat.path), 'crates', 'wiring', key) };
}

function landSeamSources() {
  for (const { name, card } of seamCards()) {
    for (const crate of Array.isArray(card?.crates) ? card.crates : []) {
      const { key, seat, at } = crateBelow(name, card, crate);
      cpSync(join(at, '..'), join(mirrorRoot({ id: seat.tree }), ...segments(seat.path), 'crates', 'wiring', key), {
        recursive: true,
        filter: (one) => !one.split(sep).includes('node_modules') && !one.split(sep).includes('target'),
      });
    }
  }
}

/** Every crate this repository carries into a tree, at the place the tree keeps the crates it builds. */
function carried() {
  const trees = memberTrees();
  for (const { name, card } of seamCards()) {
    for (const crate of Array.isArray(card?.crates) ? card.crates : []) {
      const { key, seat } = crateBelow(name, card, crate);
      const entry = `${seat.path.replace(/\/+$/u, '')}/crates/wiring/${key}`;
      const text = trees.get(seat.tree);
      if (text === undefined) throw new Error(`[sync-absorbed-members] ${seat.tree} stands nowhere, and a crate this repository carries is a member of it`);
      if (memberEntries(text).has(entry)) continue;
      trees.set(seat.tree, insertMembers(text, [entry]));
    }
  }
  for (const [tree, text] of trees) writeFileSync(join(mirrorRoot({ id: tree }), TREE_MANIFEST), text, 'utf8');
}

/** The workspace card of every tree this run laid, read once, and the one card of the product root is no tree's. */
function memberTrees() {
  const held = new Map();
  for (const project of compiledProjects()) {
    const at = join(mirrorRoot(project), TREE_MANIFEST);
    if (existsSync(at)) held.set(project.id, readFileSync(at, 'utf8'));
  }
  return held;
}

function buildRoot() {
  mkdirSync(targetDir(), { recursive: true });
  for (const name of SEED_ROOT_FILES) {
    const at = join(REPOSITORY_ROOT, name);
    if (existsSync(at)) cpSync(at, join(targetDir(), name));
  }
  const lock = join(statedPlace(PRODUCT_PLACE), PRODUCT_LOCK);
  const seedLock = join(REPOSITORY_ROOT, PRODUCT_LOCK);
  if (!existsSync(lock) && existsSync(seedLock)) copyFileSync(seedLock, lock);
}

function pruneVendor() {
  for (const project of compiledProjects()) {
    const directory = join(mirrorRoot(project), VENDOR_DIRECTORY);
    if (!existsSync(directory)) continue;
    for (const name of readdirSync(directory)) rmSync(join(directory, name), { recursive: true, force: true });
  }
}

export function syncAbsorbedMembers({ quiet = false } = {}) {
  landTreeCards(compiledProjects());
  buildRoot();
  landSeamSources();
  mkdirSync(dirname(rootCardPath()), { recursive: true });
  writeFileSync(rootCardPath(), rootCard(), 'utf8');
  carried();
  pruneVendor();
  if (!quiet) console.log('[sync-absorbed-members] wrote the root card, the closure card, and the cards the trees state');
  return { cards: compiledProjects().length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncAbsorbedMembers();
}
