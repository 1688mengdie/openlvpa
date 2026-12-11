import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';

/** The card the wrapper states its own seam host on, which is the one statement of that place in this repository. */
const SEAM_SPEC = join(REPOSITORY_ROOT, 'crates', 'seams', 'rustc-wrapper', 'src', 'rules', 'ai_adapters.rs');

export const SEAM_CRATES = Object.freeze([
  'crates/seams/codebuddy-adapter',
  'crates/seams/qoder-adapter',
  'crates/seams/rustc-wrapper',
]);

export const SEAM_HOST = (() => {
  const stated = /^const CRATE_ROOT: &str = "([^"]*)";$/mu.exec(readFileSync(SEAM_SPEC, 'utf8'));
  if (stated === null) {
    throw new Error(`[own-crates] ${SEAM_SPEC} states no CRATE_ROOT, and that is the one statement of the crate a seam is hosted by`);
  }
  return stated[1];
})();
