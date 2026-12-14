#!/usr/bin/env node

import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  adapterCrates,
  compiledProjects,
  landAdapters,
  landTreeCards,
  memberRows,
  productRoot,
} from './absorbed-sources.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const PRODUCT_ROOT_FILES = Object.freeze(['LICENSE', 'LICENSE-MIT', 'NOTICE', 'README.md', 'rust-toolchain.toml']);

export function membersRows() {
  return [...new Set([...memberRows(), ...adapterCrates().map((crate) => crate.at)])];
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
