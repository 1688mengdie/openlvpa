import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export const TARGET_DIR = join(REPOSITORY_ROOT, '.lvpa');

export const PNPM_STORE_DIR = 'lvpa-pnpm-store';

export const STORE_VIRTUAL_DIR = 'virtual';

export const MODULES_DIR = 'lvpa-node-modules';

export const PNPM_HOME_DIR = 'lvpa-pnpm-home';

export function targetDir() {
  return process.env.CARGO_TARGET_DIR || TARGET_DIR;
}

export function targetPath(...segments) {
  return join(targetDir(), ...segments);
}
