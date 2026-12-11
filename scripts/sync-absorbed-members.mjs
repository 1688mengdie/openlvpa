#!/usr/bin/env node

import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readStringArray, tableHead } from './toml-lines.mjs';
import {
  TREE_MANIFEST,
  compiledProjects,
  crateCardOf,
  landTreeCards,
  memberRows,
  mirrorRoot,
  productRoot,
  rootCardPath,
  seriesHome,
  shellCardOf,
  takeRoot,
  targetDir,
} from './absorbed-sources.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { landAdapters, landBuiltinApps } from './seams.mjs';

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
  mkdirSync(productRoot(), { recursive: true });
  for (const name of SEED_ROOT_FILES) {
    const at = join(REPOSITORY_ROOT, name);
    if (existsSync(at)) cpSync(at, join(productRoot(), name));
  }
  const lock = join(productRoot(), PRODUCT_LOCK);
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

/**
 * The rows and the manifest the host reads its built-in apps off: the seed card whole with the trees' rows under the place
 * each tree stands at, every crate this repository adds stated as a member, and every app it adds stated as one row of the
 * manifest. The apps this repository adds are laid beside it by the payload that states them.
 */
export function syncAbsorbedMembers({ quiet = false } = {}) {
  landTreeCards(compiledProjects());
  buildRoot();
  writeFileSync(rootCardPath(), rootCard(), 'utf8');
  const adapters = landAdapters();
  const apps = landBuiltinApps();
  pruneVendor();
  if (!quiet) {
    console.log(`[sync-absorbed-members] wrote the root card and the cards the trees state; ${adapters.join(', ')} stand as members; ${apps.length} built-in app(s) stand stated`);
  }
  return { cards: compiledProjects().length, adapters, apps };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncAbsorbedMembers();
}
