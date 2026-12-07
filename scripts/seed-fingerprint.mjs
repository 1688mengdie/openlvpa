#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './absorbed-sources.mjs';

/// The one reading of the seed's file set: every path version control carries in this repository, in path order, each joined
/// to the bytes it carries there and to nothing else — so a file added, a file removed and a file rewritten all answer with one
/// new value, and a file this repository does not carry moves the value in no way.
export function seedFingerprint() {
  const listed = spawnSync('git', ['ls-files', '-z'], { cwd: REPO_ROOT, encoding: 'buffer', maxBuffer: 512 * 1024 * 1024 });
  const paths = String(listed.stdout ?? '')
    .split('\u0000')
    .filter((path) => path !== '')
    .sort();
  const digest = createHash('sha256');
  for (const path of paths) {
    const carried = readFileSync(join(REPO_ROOT, ...path.split('/')));
    digest.update(`${path}\u0000${carried.length}\u0000`);
    digest.update(carried);
  }
  return digest.digest('hex');
}
