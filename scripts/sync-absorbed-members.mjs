#!/usr/bin/env node

import { cpSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { landAdapters, productRoot } from './absorbed-sources.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const PRODUCT_ROOT_FILES = Object.freeze(['LICENSE', 'LICENSE-MIT', 'NOTICE', 'README.md']);

export function syncAbsorbedMembers() {
  mkdirSync(productRoot(), { recursive: true });
  for (const name of PRODUCT_ROOT_FILES) {
    cpSync(join(REPOSITORY_ROOT, name), join(productRoot(), name));
  }
  return landAdapters();
}
