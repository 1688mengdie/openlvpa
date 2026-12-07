import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export const TARGET_DIR = join(REPOSITORY_ROOT, '.lvpa');

export const PNPM_STORE_DIR = 'lvpa-pnpm-store';

export const PNPM_HOME_DIR = 'lvpa-pnpm-home';

export const PNPM_CACHE_DIR = 'lvpa-pnpm-cache';

export const PNPM_STATE_DIR = 'lvpa-pnpm-state';

/// The directories pnpm 11.9.0 reads out of the environment, stated as the keys `pnpm config` states them by: the reader
/// builds `storeDir`, `cacheDir` and `stateDir` from the `pnpm_config_` names alone, so `store-dir` arrives as
/// `pnpm_config_store_dir` and every one of them is written in both spellings that reader accepts. `--store-dir` is not used
/// in their place: `install` does not declare that flag, and a flag nopt drops is a store no install reads.
export const PNPM_CONFIGURATION = new Map([
  ['store-dir', PNPM_STORE_DIR],
  ['cache-dir', PNPM_CACHE_DIR],
  ['state-dir', PNPM_STATE_DIR],
]);

/// The one statement of where pnpm keeps what it writes: every directory is below the working root, and every one of them is
/// answered to pnpm by the variable it reads that directory from, over whatever the host stated in the same name.
export function pnpmEnvironment(environment = process.env) {
  const held = { ...environment, PNPM_HOME: targetPath(PNPM_HOME_DIR) };
  for (const [key, directory] of PNPM_CONFIGURATION) {
    const name = key.replace(/-/gu, '_');
    held[`pnpm_config_${name}`] = targetPath(directory);
    held[`PNPM_CONFIG_${name.toUpperCase()}`] = targetPath(directory);
  }
  return held;
}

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
