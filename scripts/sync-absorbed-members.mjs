#!/usr/bin/env node

import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  compiledProjects,
  landTreeCards,
  memberRows,
  productRoot,
  readJsonIn,
  segmentsOf,
} from './absorbed-sources.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { landAdapters } from './seams.mjs';

const PRODUCT_ROOT_FILES = Object.freeze(['LICENSE', 'LICENSE-MIT', 'NOTICE', 'README.md', 'rust-toolchain.toml']);

const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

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
    return at;
  });
}

export function membersRows() {
  return [...new Set([...memberRows(), ...adapterRows()])];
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
  return { cards: compiledProjects().length, adapters: landAdapters() };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncAbsorbedMembers();
}
