import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export const TARGET_DIR = join(REPOSITORY_ROOT, '.lvpa');

export function targetDir() {
  return process.env.CARGO_TARGET_DIR || TARGET_DIR;
}

export function targetPath(...segments) {
  return join(targetDir(), ...segments);
}
