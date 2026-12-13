#!/usr/bin/env node

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TREE_MANIFEST,
  compiledProjects,
  landTreeCards,
  memberRows,
  mirrorRoot,
  productRoot,
  readJsonIn,
  rootCardPath,
  segmentsOf,
  seriesHome,
} from './absorbed-sources.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { landAdapters } from './seams.mjs';
import { tableHead } from './toml-lines.mjs';

const PRODUCT_ROOT_FILES = Object.freeze(['LICENSE', 'LICENSE-MIT', 'NOTICE', 'README.md', 'rust-toolchain.toml']);

const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

const MEMBERS = /^\s*members\s*=\s*\[/u;

const CLOSING = /^\s*\]/u;

function adapterRows() {
  const crates = readJsonIn(ADAPTER_CARD)?.crates;
  if (!Array.isArray(crates) || crates.length === 0) {
    throw new Error(`[sync-absorbed-members] ${ADAPTER_CARD} names no crate, and every crate it names stands as one member of the product root`);
  }
  return crates.map((crate) => {
    const at = segmentsOf(crate?.at).join('/');
    if (at === '') {
      throw new Error(`[sync-absorbed-members] ${ADAPTER_CARD} states ${JSON.stringify(crate)}, and a crate it names stands at a directory`);
    }
    return `${JSON.stringify(at)},`;
  });
}

function membersRows() {
  return [...new Set([...memberRows(), ...adapterRows()])];
}

function arrayEnd(lines, open, source) {
  if (lines[open].trim().endsWith(']')) return open;
  const close = lines.findIndex((line, at) => at > open && CLOSING.test(line));
  if (close === -1) {
    throw new Error(`[sync-absorbed-members] ${source}: the [workspace] members array never closes`);
  }
  return close;
}

function rootCard() {
  const source = join(mirrorRoot(seriesHome()), TREE_MANIFEST);
  const lines = readFileSync(source, 'utf8').split('\n');
  const kept = [];
  let inside = false;
  let replaced = false;
  for (let at = 0; at < lines.length; at += 1) {
    const trimmed = lines[at].trim();
    const head = tableHead(trimmed);
    if (head !== null) inside = head === 'workspace';
    if (inside && MEMBERS.test(trimmed)) {
      kept.push('members = [', ...membersRows(), ']');
      at = arrayEnd(lines, at, source);
      replaced = true;
      continue;
    }
    kept.push(lines[at]);
  }
  if (!replaced) {
    throw new Error(`[sync-absorbed-members] ${source}: no [workspace] members array`);
  }
  return kept.join('\n');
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
