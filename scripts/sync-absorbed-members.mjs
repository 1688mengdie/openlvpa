#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readStringArray, tableHead } from './toml-lines.mjs';
import {
  TREE_MANIFEST,
  compiledProjects,
  landTreeCards,
  memberRows,
  productRoot,
  readJsonIn,
  rootCardPath,
  segmentsOf,
  seriesHome,
  shellCardOf,
  sourceTree,
} from './absorbed-sources.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { landAdapters } from './seams.mjs';

const PRODUCT_ROOT_FILES = Object.freeze(['LICENSE', 'LICENSE-MIT', 'NOTICE', 'README.md', 'rust-toolchain.toml', '.npmrc', 'Cargo.lock']);

const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

const SEED_CARD = join(REPOSITORY_ROOT, TREE_MANIFEST);

const ROW = /^\s*"?([A-Za-z0-9_-]+)"?\s*=\s*(.+)$/u;

const MEMBERS = /^\s*members\s*=\s*\[/u;

const EXCLUDES = /^\s*exclude\s*=\s*\[/u;

const CLOSING = /^\s*\]/u;

const PROFILE_TABLE = /^profile\./u;

const MARKER = /^# \[upstream-sync\] (.+?)(?: end)?$/u;

function treeCards() {
  return compiledProjects().map((project) => {
    const card = join(sourceTree('mirror', project.id), TREE_MANIFEST);
    if (!existsSync(card)) {
      throw new Error(`[sync-absorbed-members] ${card} stands nowhere, and the tables the product root card carries are the ones that tree states`);
    }
    return { project, text: readFileSync(card, 'utf8') };
  });
}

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

function seedRows(head) {
  return rowsUnder(readFileSync(SEED_CARD, 'utf8'), (one) => one === head);
}

function relocate({ project, text }, row) {
  const stated = /\bpath\s*=\s*"([^"]*)"/u.exec(row);
  return stated === null ? row : row.replace(stated[0], `path = ${JSON.stringify(`${project.id}/${segmentsOf(stated[1]).join('/')}`)}`);
}

function firstByKey(rows) {
  const held = new Map();
  for (const row of rows) {
    const key = ROW.exec(row)?.[1];
    if (!held.has(key)) held.set(key, row);
  }
  return [...held.values()];
}

function treeRows(cards, head) {
  return cards.flatMap((card) => rowsUnder(card.text, (one) => one === head).map((row) => relocate(card, row)));
}

function adapterPlaces() {
  const crates = readJsonIn(ADAPTER_CARD)?.crates;
  if (!Array.isArray(crates) || crates.length === 0) {
    throw new Error(`[sync-absorbed-members] ${ADAPTER_CARD} names no crate, and every crate it names stands as one member of the product root`);
  }
  return crates.map((crate) => {
    const at = segmentsOf(crate?.at).join('/');
    if (at === '') {
      throw new Error(`[sync-absorbed-members] ${ADAPTER_CARD} states ${JSON.stringify(crate)}, and a crate it names stands at a directory`);
    }
    return at;
  });
}

function membersRows() {
  return [...new Set([...memberRows(), ...adapterPlaces().map((at) => `"${at}",`)])];
}

function profileRows(cards) {
  const held = new Map();
  for (const { text } of [{ text: readFileSync(SEED_CARD, 'utf8') }, ...cards]) {
    for (const line of text.split('\n')) {
      const head = tableHead(line.trim());
      if (head !== null && PROFILE_TABLE.test(head) && !held.has(head)) held.set(head, rowsUnder(text, (one) => one === head));
    }
  }
  return [...held].flatMap(([head, rows]) => [`[${head}]`, ...rows]);
}

function markerRows(marker, cards) {
  const head = marker.replace(/^absorbed /u, '').trim();
  if (head === 'profiles') return profileRows(cards);
  return firstByKey([...seedRows(head), ...treeRows(cards, head)]);
}

function excludePaths(cards) {
  const held = new Set();
  for (const { project, text } of cards) {
    if (!EXCLUDES.test(text)) continue;
    for (const entry of readStringArray(text, 'exclude', `${project.id}/${TREE_MANIFEST}`)) {
      held.add(`${project.id}/${segmentsOf(entry).join('/')}`);
    }
  }
  const home = seriesHome();
  held.add(`${home.id}/${shellCardOf(home)}`);
  return [...held];
}

function arrayEnd(lines, open) {
  if (lines[open].trim().endsWith(']')) return open;
  const close = lines.findIndex((line, at) => at > open && CLOSING.test(line));
  if (close === -1) {
    throw new Error(`[sync-absorbed-members] ${SEED_CARD}: the array the line ${open + 1} states never closes, and every row it carries is the product root's`);
  }
  return close;
}

function rootCard() {
  const cards = treeCards();
  const lines = readFileSync(SEED_CARD, 'utf8').split('\n');
  const kept = [];
  for (let at = 0; at < lines.length; at += 1) {
    const trimmed = lines[at].trim();
    if (MEMBERS.test(trimmed)) {
      kept.push('members = [', ...membersRows(), ']');
      at = arrayEnd(lines, at);
      continue;
    }
    if (EXCLUDES.test(trimmed)) {
      kept.push('exclude = [', ...excludePaths(cards).map((path) => `"${path}",`), ']');
      at = arrayEnd(lines, at);
      continue;
    }
    const marker = MARKER.exec(trimmed);
    if (marker === null) {
      kept.push(lines[at]);
      continue;
    }
    kept.push(...markerRows(marker[1], cards));
  }
  return `${kept.join('\n').replace(/\n{3,}/gu, '\n\n').trimEnd()}\n`;
}

function landProductRootFiles() {
  mkdirSync(productRoot(), { recursive: true });
  for (const name of PRODUCT_ROOT_FILES) {
    const from = join(REPOSITORY_ROOT, name);
    if (existsSync(from)) cpSync(from, join(productRoot(), name));
  }
}

export function syncAbsorbedMembers() {
  landTreeCards();
  landProductRootFiles();
  writeFileSync(rootCardPath(), rootCard(), 'utf8');
  return { cards: compiledProjects().length, adapters: landAdapters() };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncAbsorbedMembers();
}
