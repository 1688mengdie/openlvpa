import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOSITORY_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : dirname(dirname(fileURLToPath(import.meta.url)));

const LAID = process.platform === 'win32' ? ['.cmd', '.exe', '.bat', ''] : [''];

function laidOnPath(command, environment) {
  if (process.platform !== 'win32' || command.includes('/') || command.includes('\\')) return command;
  for (const directory of (environment.PATH ?? environment.Path ?? '').split(';')) {
    if (directory === '') continue;
    for (const extension of LAID) {
      const at = join(directory, `${command}${extension}`);
      if (existsSync(at)) return at;
    }
  }
  return command;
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

const MADE_BY_PNPM = 'pnpm';

const LAID_ROOTS = Object.freeze([
  ['LOCALAPPDATA', ['node', 'corepack', 'v1']],
  ['APPDATA', ['npm', 'node_modules']],
]);

let packageManagerLay = false;

function packageManagerAt(cwd) {
  const at = join(cwd, 'package.json');
  if (!existsSync(at)) return null;
  const named = JSON.parse(readFileSync(at, 'utf8')).packageManager;
  const held = /^([a-z]+)@([^+\s]+)/u.exec(named ?? '');
  return held === null ? null : { name: held[1], version: held[2] };
}

function packageManagerVersion(at) {
  const card = join(at, 'package.json');
  return existsSync(card) ? JSON.parse(readFileSync(card, 'utf8')).version : null;
}

function packageManagerBin(at) {
  const bin = join(at, 'bin', `${MADE_BY_PNPM}.mjs`);
  return existsSync(bin) ? bin : null;
}

function laidPackage(environment, held) {
  for (const [root, inside] of LAID_ROOTS) {
    const home = environment[root];
    if (home === undefined || home === '') continue;
    const base = join(home, ...inside, held.name);
    for (const at of [join(base, held.version), base]) {
      if (packageManagerVersion(at) === held.version) return packageManagerBin(at);
    }
  }
  return null;
}

function layPackageManager(held, environment) {
  if (packageManagerLay) return;
  packageManagerLay = true;
  standRun('npm', ['install', '--global', `${held.name}@${held.version}`], { environment });
}

function laidByPackageManager(command, cwd, environment) {
  const held = packageManagerAt(cwd);
  if (command !== MADE_BY_PNPM || held === null || held.name !== MADE_BY_PNPM) return null;
  const laid = laidPackage(environment, held);
  if (laid !== null) return laid;
  layPackageManager(held, environment);
  return laidPackage(environment, held);
}

function program(command, args, environment, cwd) {
  const file = laidByPackageManager(command, cwd, environment) ?? laidOnPath(command, environment);
  if (!runFile(file)) return { file, argv: args, opts: {} };
  return {
    file: environment.ComSpec ?? 'cmd.exe',
    argv: ['/d', '/s', '/c', line(file, args)],
    opts: { windowsVerbatimArguments: true },
  };
}

function statedAt(cwd, environment) {
  const held = ['CARGO_HOME', 'RUSTUP_HOME', 'CARGO_TARGET_DIR']
    .map((name) => `${name}=${environment[name] ?? ''}`)
    .join(' ');
  return `${cwd} under ${held}`;
}

function noProgram(command, args, cwd, environment, error) {
  return `[target-dir] ${command} ${args.join(' ')} stands run in ${statedAt(cwd, environment)} and comes up as no program (${error.message})`;
}

function failed(command, args, cwd, environment, status, said) {
  const tail = said === undefined ? '' : `: ${said}`;
  return `[target-dir] ${command} ${args.join(' ')} leaves with ${status} in ${statedAt(cwd, environment)}${tail}`;
}

export function standRun(command, args, { environment, cwd = REPOSITORY_ROOT, ...options } = {}) {
  const held = program(command, args, environment, cwd);
  const { file, argv } = held;
  const settled = spawnSync(file, argv, { ...held.opts, ...options, cwd, maxBuffer: 1024 * 1024 * 1024, env: environment });
  if (settled.error !== undefined) {
    throw new Error(noProgram(command, args, cwd, environment, settled.error));
  }
  const said = `${settled.stderr ?? ''}\n${settled.stdout ?? ''}`.trim();
  if (settled.status !== 0) {
    throw new Error(failed(command, args, cwd, environment, settled.status ?? settled.signal, said));
  }
  return { said, read: String(settled.stdout ?? '') };
}

export function run(command, args, cwd, environment) {
  const settled = standRun(command, args, { cwd, environment, encoding: 'utf8' });
  if (settled.said !== '') process.stderr.write(`${settled.said}\n`);
  return settled;
}

export async function speakRun(command, args, { environment, cwd = REPOSITORY_ROOT, ...options } = {}) {
  const held = program(command, args, environment, cwd);
  const { file, argv } = held;
  return new Promise((resolve, reject) => {
    const child = spawn(file, argv, { ...held.opts, ...options, cwd, env: environment });
    child.on('error', (error) => reject(new Error(noProgram(command, args, cwd, environment, error))));
    child.on('close', (code, signal) => {
      if (code === 0) {
        resolve({ command, args, cwd, status: 0 });
        return;
      }
      reject(new Error(failed(command, args, cwd, environment, code ?? signal)));
    });
  });
}
