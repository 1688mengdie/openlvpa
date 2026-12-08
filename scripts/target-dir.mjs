import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export const TARGET_DIR = join(REPOSITORY_ROOT, '.lvpa');

export const PNPM_STORE_DIR = 'lvpa-pnpm-store';

export const PNPM_HOME_DIR = 'lvpa-pnpm-home';

export const PNPM_CACHE_DIR = 'lvpa-pnpm-cache';

export const PNPM_STATE_DIR = 'lvpa-pnpm-state';

export const PNPM_CONFIGURATION = new Map([
  ['store-dir', PNPM_STORE_DIR],
  ['cache-dir', PNPM_CACHE_DIR],
  ['state-dir', PNPM_STATE_DIR],
]);

export function chainEnvironment(added = {}, environment = process.env) {
  return { ...environment, ...added };
}

export function cargoEnvironment() {
  return chainEnvironment({ CARGO_TARGET_DIR: targetDir() });
}

export function pnpmEnvironment() {
  const added = { PNPM_HOME: targetPath(PNPM_HOME_DIR) };
  for (const [key, directory] of PNPM_CONFIGURATION) {
    const name = key.replace(/-/gu, '_');
    added[`pnpm_config_${name}`] = targetPath(directory);
    added[`PNPM_CONFIG_${name.toUpperCase()}`] = targetPath(directory);
  }
  return chainEnvironment(added);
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

const LAID = process.platform === 'win32' ? ['.cmd', '.exe', '.bat', ''] : [''];

function laidAt(directory, command) {
  for (const extension of LAID) {
    const at = join(directory, `${command}${extension}`);
    if (existsSync(at)) return at;
  }
  return null;
}

function laidOnPath(command, environment) {
  if (command.includes('/') || command.includes('\\')) return command;
  const stated = environment.PATH ?? environment.Path ?? '';
  for (const directory of stated.split(process.platform === 'win32' ? ';' : ':')) {
    const at = directory === '' ? null : laidAt(directory, command);
    if (at !== null) return at;
  }
  return command;
}

function runFile(command, environment) {
  return process.platform === 'win32' && ['.cmd', '.bat'].includes(extname(command).toLowerCase());
}

const UNQUOTED = /^[A-Za-z0-9_@+=:,./\\-]+$/u;

function shimArguments(file, args) {
  return ['/d', '/s', '/c', `""${[file, ...args].map((word) => (UNQUOTED.test(word) ? word : `"${word}"`)).join(' ')}""`];
}

function program(command, args, environment) {
  const file = laidOnPath(command, environment);
  return runFile(file) ? [environment.ComSpec ?? 'cmd.exe', shimArguments(file, args)] : [file, args];
}

export function spawnCommand(command, args, { environment = process.env, ...options } = {}) {
  const [file, argv] = program(command, args, environment);
  return spawn(file, argv, { ...options, env: environment, windowsVerbatimArguments: true });
}

export function spawnSyncCommand(command, args, { environment = process.env, ...options } = {}) {
  const [file, argv] = program(command, args, environment);
  return spawnSync(file, argv, { ...options, env: environment, windowsVerbatimArguments: true });
}
