import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOSITORY_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : dirname(dirname(fileURLToPath(import.meta.url)));

export const TARGET_DIR = join(REPOSITORY_ROOT, '.lvpa');

export const BENCH_DIR = 'bench';

export const PNPM_STORE_DIR = 'lvpa-pnpm-store';

export const PNPM_HOME_DIR = 'lvpa-pnpm-home';

export const PNPM_CACHE_DIR = 'lvpa-pnpm-cache';

export const PNPM_STATE_DIR = 'lvpa-pnpm-state';

export const PNPM_CONFIGURATION = new Map([
  ['store-dir', PNPM_STORE_DIR],
  ['cache-dir', PNPM_CACHE_DIR],
  ['state-dir', PNPM_STATE_DIR],
]);

export const CONTROLLED = Object.freeze(['CARGO_TARGET_DIR', 'RUSTC_WRAPPER']);

function isKey(one, other) {
  return one.toLowerCase() === other.toLowerCase();
}

export function chainEnvironment(added = {}, environment) {
  const held = {};
  for (const [name, value] of Object.entries(environment ?? process.env)) {
    if (!CONTROLLED.some((one) => isKey(one, name)) && !Object.keys(added).some((one) => isKey(one, name))) held[name] = value;
  }
  return { ...held, ...added };
}

export function pnpmEnvironment(environment) {
  const added = { PNPM_HOME: targetPath(PNPM_HOME_DIR), pnpm_config_pm_on_fail: 'ignore', PNPM_CONFIG_PM_ON_FAIL: 'ignore' };
  for (const [key, directory] of PNPM_CONFIGURATION) {
    const name = key.replace(/-/gu, '_');
    added[`pnpm_config_${name}`] = targetPath(directory);
    added[`PNPM_CONFIG_${name.toUpperCase()}`] = targetPath(directory);
  }
  added.NPM_CONFIG_PACKAGES = '';
  added.npm_config_packages = '';
  return chainEnvironment(added, environment);
}

function inside(root, value) {
  const settled = resolve(value);
  const under = relative(root, settled);
  return under === '' || (!under.startsWith('..') && !isAbsolute(under));
}

function refused(name, value, root) {
  throw new Error(
    `[target-dir] ${name} is ${value}, and the one working root of this chain is ${root}: the chain gives ${name} to the steps it runs, ` +
      'so a chain started under that value works outside the root it stands in, and it stops here rather than adopt it',
  );
}

export function targetDir() {
  const stated = process.env.CARGO_TARGET_DIR;
  if (stated !== undefined && stated !== '' && !inside(TARGET_DIR, stated)) refused('CARGO_TARGET_DIR', stated, TARGET_DIR);
  return TARGET_DIR;
}

export function targetPath(...segments) {
  return join(targetDir(), ...segments);
}

export function bench(name) {
  const root = targetPath(BENCH_DIR);
  mkdirSync(root, { recursive: true });
  return mkdtempSync(join(root, `${name}-`));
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
  const listed = whereOnPath(command, environment);
  return listed === null ? command : listed;
}

const BUILTIN = ['git', 'curl', 'tar'];

function whereOnPath(command, environment) {
  if (process.platform !== 'win32' || !BUILTIN.includes(command)) return null;
  if (command.includes('/') || command.includes('\\')) return null;
  const stated = environment.PATH ?? environment.Path ?? '';
  for (const directory of stated.split(';')) {
    const at = directory === '' ? null : laidAt(directory, command);
    if (at !== null) return at;
  }
  return null;
}

function runFile(command) {
  return process.platform === 'win32' && ['.cmd', '.bat'].includes(extname(command).toLowerCase());
}

const WORD = /^[A-Za-z0-9\\/._:-]+$/u;

function word(text) {
  return WORD.test(text) ? text : `"${text}"`;
}

function line(file, args) {
  const at = word(file);
  if (at === file) return [file, ...args.map(word)].join(' ');
  return `"${[at, ...args.map(word)].join(' ')}"`;
}

function program(command, args, environment) {
  const file = laidOnPath(command, environment);
  if (!runFile(file)) return { file, argv: args, opts: {} };
  return {
    file: environment.ComSpec ?? 'cmd.exe',
    argv: ['/d', '/s', '/c', line(file, args)],
    opts: { windowsVerbatimArguments: true },
  };
}

export function spawnCommand(command, args, { environment, ...options } = {}) {
  const { file, argv, opts } = program(command, args, environment);
  return spawn(file, argv, { ...opts, ...options, env: environment });
}

function statedAt(cwd, environment) {
  const held = ['CARGO_HOME', 'RUSTUP_HOME', 'CARGO_TARGET_DIR', 'RUSTC_WRAPPER']
    .map((name) => `${name}=${environment[name] ?? ''}`)
    .join(' ');
  return `${cwd} under ${held}`;
}

function standsNoProgram(command, args, at, error) {
  return new Error(`[target-dir] ${command} ${args.join(' ')} stands run in ${at} and comes up as no program, so the step it serves stands still (${error.message})`);
}

export function standRun(command, args, { environment, cwd = REPOSITORY_ROOT, ...options } = {}) {
  const held = program(command, args, environment);
  const { file, argv } = held;
  let settled;
  try {
    settled = spawnSync(file, argv, { ...held.opts, ...options, cwd, maxBuffer: 1024 * 1024 * 1024, env: environment });
  } catch (error) {
    throw new Error(`[target-dir] ${command} ${args.join(' ')} stands run in ${statedAt(cwd, environment)} and reads back nothing (${error.message})`);
  }
  if (settled.error !== undefined) throw standsNoProgram(command, args, statedAt(cwd, environment), settled.error);
  const said = `${settled.stderr ?? ''}\n${settled.stdout ?? ''}`.trim();
  if (settled.status !== 0) {
    throw new Error(
      `[target-dir] ${command} ${args.join(' ')} leaves with ${settled.status ?? settled.signal} in ${statedAt(cwd, environment)}, and the step it serves reads ` +
        `the product it was to lay: ${said}`,
    );
  }
  return { said, read: String(settled.stdout ?? '') };
}

export async function speakRun(command, args, { environment, cwd = REPOSITORY_ROOT, ...options } = {}) {
  const held = program(command, args, environment);
  const { file, argv } = held;
  return new Promise((resolve, reject) => {
    const child = spawn(file, argv, { ...held.opts, ...options, cwd, env: environment });
    child.on('error', (error) => reject(standsNoProgram(command, args, statedAt(cwd, environment), error)));
    child.on('close', (code, signal) => {
      if (code === 0) {
        resolve({ command, args, cwd, status: 0 });
        return;
      }
      reject(new Error(`[target-dir] ${command} ${args.join(' ')} leaves with ${code ?? signal} in ${cwd}, and the step it serves reads the product it was to lay`));
    });
  });
}
