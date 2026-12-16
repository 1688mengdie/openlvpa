import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOSITORY_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : dirname(dirname(fileURLToPath(import.meta.url)));

const LAID = process.platform === 'win32'
  ? Object.freeze({
    pnpm: Object.freeze(['.cmd']),
    other: Object.freeze(['.exe', '.cmd', '.bat', '']),
  })
  : Object.freeze({ pnpm: Object.freeze(['']), other: Object.freeze(['']) });

function laidOnPath(command, environment, extensions) {
  if (process.platform !== 'win32' || command.includes('/') || command.includes('\\')) return command;
  for (const directory of (environment.PATH ?? environment.Path ?? '').split(';')) {
    if (directory === '') continue;
    for (const extension of extensions) {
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

let packageManagerLay = new Map();

function packageManagerAt(cwd) {
  const at = join(cwd, 'package.json');
  if (!existsSync(at)) return null;
  const named = JSON.parse(readFileSync(at, 'utf8')).packageManager;
  const held = /^([a-z]+)@([^+\s]+)/u.exec(named ?? '');
  return held === null ? null : { name: held[1], version: held[2] };
}

function withLaidPath(where, environment) {
  const separator = process.platform === 'win32' ? ';' : ':';
  const held = environment.PATH ?? environment.Path ?? '';
  const lifted = held === '' ? where : `${where}${separator}${held}`;
  if (environment.PATH === undefined && environment.Path !== undefined) {
    return { ...environment, Path: lifted };
  }
  return { ...environment, PATH: lifted };
}

function layPackageManager(held, environment) {
  const key = `${held.name}@${held.version}`;
  const laid = packageManagerLay.get(key);
  if (laid !== undefined) return withLaidPath(laid, environment);
  standRun('npm', ['install', '--global', `${held.name}@${held.version}`], { environment });
  const root = standRun('npm', ['root', '--global'], { environment }).read.trim();
  const where = dirname(dirname(join(root, held.name)));
  packageManagerLay.set(key, where);
  return withLaidPath(where, environment);
}

function laidByPackageManager(command, cwd, environment) {
  if (command !== MADE_BY_PNPM) return null;
  const held = packageManagerAt(cwd ?? REPOSITORY_ROOT);
  if (held === null || held.name !== MADE_BY_PNPM) return null;
  return layPackageManager(held, environment);
}

const MADE_BY_CARGO = 'cargo';

const SEPARATOR = process.platform === 'win32' ? ';' : ':';

const READ_ON_PATH = process.platform === 'win32' ? 'cargo.exe' : 'cargo';

function laidByToolchain(command, environment) {
  if (command !== MADE_BY_CARGO) return null;
  const home = environment.CARGO_HOME;
  if (home === undefined || home === '') return null;
  const where = join(home, 'bin');
  if (!existsSync(join(where, READ_ON_PATH))) return null;
  const held = environment.PATH ?? environment.Path ?? '';
  const entries = held.split(SEPARATOR).filter((entry) => entry !== '');
  if (entries.includes(where)) return null;
  return withLaidPath(where, environment);
}

function program(command, args, environment, cwd) {
  const settings = environment ?? process.env;
  const withPackageManager = laidByPackageManager(command, cwd, settings) ?? settings;
  const raised = laidByToolchain(command, withPackageManager) ?? withPackageManager;
  const file = laidOnPath(command, raised, LAID[command] ?? LAID.other);
  if (!runFile(file)) return { file, argv: args, opts: {}, environment: raised };
  return {
    file: raised.ComSpec ?? 'cmd.exe',
    argv: ['/d', '/s', '/c', line(file, args)],
    opts: { windowsVerbatimArguments: true },
    environment: raised,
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
  const raised = held.environment;
  const settled = spawnSync(file, argv, { ...held.opts, ...options, cwd, maxBuffer: 1024 * 1024 * 1024, env: raised });
  if (settled.error !== undefined) {
    throw new Error(noProgram(command, args, cwd, raised, settled.error));
  }
  const said = `${settled.stderr ?? ''}\n${settled.stdout ?? ''}`.trim();
  if (settled.status !== 0) {
    throw new Error(failed(command, args, cwd, raised, settled.status ?? settled.signal, said));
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
  const raised = held.environment;
  return new Promise((resolve, reject) => {
    const child = spawn(file, argv, { ...held.opts, ...options, cwd, env: raised });
    child.on('error', (error) => reject(new Error(noProgram(command, args, cwd, raised, error))));
    child.on('close', (code, signal) => {
      if (code === 0) {
        resolve({ command, args, cwd, status: 0 });
        return;
      }
      reject(new Error(failed(command, args, cwd, raised, code ?? signal)));
    });
  });
}
