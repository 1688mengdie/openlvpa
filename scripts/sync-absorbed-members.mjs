#!/usr/bin/env node

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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
} from './absorbed-sources.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { landAdapters } from './seams.mjs';

const PRODUCT_ROOT_FILES = Object.freeze(['LICENSE', 'LICENSE-MIT', 'NOTICE', 'README.md', 'rust-toolchain.toml']);

const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

const MEMBERS = /^\s*members\s*=\s*\[/u;

const EXCLUDES = /^\s*exclude\s*=\s*\[/u;

const CLOSING = /^\s*\]/u;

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

/** The rows of the one tree this product holds back from its own workspaces: the shell the product builds, stated once by the tree it is read off. */
function excludeRows() {
  return [`"${shellCardOf(seriesHome())}",`];
}

function arrayEnd(lines, open) {
  if (lines[open].trim().endsWith(']')) return open;
  const close = lines.findIndex((line, at) => at > open && CLOSING.test(line));
  if (close === -1) {
    throw new Error(`[sync-absorbed-members] ${join(REPOSITORY_ROOT, TREE_MANIFEST)}: the array the line ${open + 1} states never closes, and every row it carries is the product root's`);
  }
  return close;
}

/** The one card of this product's workspaces: the seed card this repository states, read whole, with the rows of the trees written in. */
function rootCard() {
  const lines = readFileSync(join(REPOSITORY_ROOT, TREE_MANIFEST), 'utf8').split('\n');
  const kept = [];
  for (let at = 0; at < lines.length; at += 1) {
    const trimmed = lines[at].trim();
    if (MEMBERS.test(trimmed)) {
      kept.push('members = [', ...membersRows(), ']');
      at = arrayEnd(lines, at);
      continue;
    }
    if (EXCLUDES.test(trimmed)) {
      kept.push('exclude = [', ...excludeRows(), ']');
      at = arrayEnd(lines, at);
      continue;
    }
    kept.push(lines[at]);
  }
  return `${kept.join('\n').trimEnd()}\n`;
}

function landProductRootFiles() {
  mkdirSync(productRoot(), { recursive: true });
  for (const name of PRODUCT_ROOT_FILES) {
    const from = join(REPOSITORY_ROOT, name);
    readFileSync(from);
    cpSync(from, join(productRoot(), name));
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
