import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export const TARGET_DIR = join(REPOSITORY_ROOT, '.lvpa');

export const PNPM_STORE_DIR = 'lvpa-pnpm-store';

export const STORE_VIRTUAL_DIR = 'virtual';

export const MODULES_DIR = 'lvpa-node-modules';

export const PNPM_HOME_DIR = 'lvpa-pnpm-home';

function held(value) {
  const settled = resolve(value);
  const under = relative(TARGET_DIR, settled);
  if (under === '' || under.startsWith('..') || isAbsolute(under)) {
    throw new Error(`CARGO_TARGET_DIR is ${value}, and the one working root is ${TARGET_DIR}: this chain gives that variable, it never takes its value from outside`);
  }
  return settled;
}

export function targetDir() {
  const stated = process.env.CARGO_TARGET_DIR;
  return stated === undefined || stated === '' ? TARGET_DIR : held(stated);
}

export function targetPath(...segments) {
  return join(targetDir(), ...segments);
}
