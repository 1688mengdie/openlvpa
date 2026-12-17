import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPOSITORY_ROOT, productRoot, workPath } from './absorbed-sources.mjs';

export { REPOSITORY_ROOT };

const LAID = process.platform === 'win32'
  ? Object.freeze({
    pnpm: Object.freeze(['.cmd']),
    other: Object.freeze(['.exe', '.cmd', '.bat', '']),
  })
  : Object.freeze({ pnpm: Object.freeze(['']), other: Object.freeze(['']) });

const SEPARATOR = process.platform === 'win32' ? ';' : ':';

function laidOnPath(command, environment, extensions) {
  if (process.platform !== 'win32' || command.includes('/') || command.includes('\\')) return command;
  for (const directory of (environment.PATH ?? environment.Path ?? '').split(SEPARATOR)) {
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

const MADE_BY_CARGO = 'cargo';

const MADE_BY_RUSTUP = 'rustup';

const TOOLCHAIN_CHANNEL = 'stable';

const READ_ON_PATH = process.platform === 'win32' ? 'cargo.exe' : 'cargo';

const READ_ON_RUSTUP = process.platform === 'win32' ? 'rustup.exe' : 'rustup';

const MADE_BY_UV = 'uv';

const MADE_BY_PYTHON = process.platform === 'win32' ? 'python' : 'python3';

const UV_BIN = join(homedir(), '.local', 'bin');

const UV_INSTALL_URL = 'https://astral.sh/uv/install.sh';

const UV_INSTALL_FILE = 'uv-install.sh';

const WASM_CC = 'CC_wasm32_unknown_unknown';

const WASM_AR = 'AR_wasm32_unknown_unknown';

const RUSTUP_INIT_URL = 'https://win.rustup.rs/x86_64';

const RUSTUP_INIT_FILE = 'rustup-init.exe';

const RUSTUP_SCRIPT_URL = 'https://sh.rustup.rs';

const RUSTUP_SCRIPT_FILE = 'rustup-init.sh';

const VISUAL_STUDIO_INSTALLER_DIR = 'Microsoft Visual Studio';

const VISUAL_STUDIO_WHERE = 'vswhere.exe';

const VISUAL_STUDIO_INSTALLER = 'vs_installer.exe';

const VISUAL_STUDIO_CLANG_COMPONENT = 'Microsoft.VisualStudio.Component.VC.Llvm.Clang';

const VISUAL_STUDIO_CLANG_RELATIVE = join('VC', 'Tools', 'Llvm', 'x64', 'bin', 'clang.exe');

const ELEVATION_CHECK = 'fltmc';

let uvLay = null;

let packageManagerLay = new Map();

function packageManagerAt(cwd) {
  const at = join(cwd, 'package.json');
  if (!existsSync(at)) return null;
  const named = JSON.parse(readFileSync(at, 'utf8')).packageManager;
  const held = /^([a-z]+)@([^+\s]+)/u.exec(named ?? '');
  return held === null ? null : { name: held[1], version: held[2] };
}

function withLaidPath(where, environment) {
  const held = environment.PATH ?? environment.Path ?? '';
  const lifted = held === '' ? where : `${where}${SEPARATOR}${held}`;
  if (environment.PATH === undefined && environment.Path !== undefined) {
    return { ...environment, Path: lifted };
  }
  return { ...environment, PATH: lifted };
}

function laidVersion(modules, held) {
  const at = join(modules, held.name, 'package.json');
  if (!existsSync(at)) return null;
  return JSON.parse(readFileSync(at, 'utf8')).version ?? null;
}

function globalBinOf(modules) {
  return process.platform === 'win32' ? dirname(modules) : join(dirname(dirname(modules)), 'bin');
}

function layPackageManager(held, cwd, environment) {
  const key = `${held.name}@${held.version}`;
  const laid = packageManagerLay.get(key);
  if (laid !== undefined) return laid;
  const modules = standRun('npm', ['root', '--global'], { cwd, environment }).read.trim();
  if (laidVersion(modules, held) !== held.version) {
    standRun('npm', ['install', '--global', `${held.name}@${held.version}`], { cwd, environment });
  }
  const where = globalBinOf(modules);
  packageManagerLay.set(key, where);
  return where;
}

function laidByPackageManager(command, environment) {
  if (command !== MADE_BY_PNPM) return null;
  const at = productRoot();
  const held = packageManagerAt(at);
  if (held === null || held.name !== MADE_BY_PNPM) return null;
  return raisedPath(layPackageManager(held, at, environment), environment);
}

function rustupHome(environment) {
  const home = environment.RUSTUP_HOME;
  return home === undefined || home === '' ? join(homedir(), '.rustup') : home;
}

function toolchainRoot(environment) {
  return join(rustupHome(environment), 'toolchains');
}

function toolchainNames(environment) {
  const root = toolchainRoot(environment);
  return existsSync(root) ? readdirSync(root) : [];
}

function isDeclaredToolchain(name) {
  return name === TOOLCHAIN_CHANNEL || name.startsWith(`${TOOLCHAIN_CHANNEL}-`);
}

function toolchainBins(environment, names) {
  const root = toolchainRoot(environment);
  return names
    .map((name) => join(root, name, 'bin'))
    .filter((where) => existsSync(join(where, READ_ON_PATH)));
}

function declaredToolchainBins(environment) {
  return toolchainBins(environment, toolchainNames(environment).filter(isDeclaredToolchain).sort());
}

function allToolchainBins(environment) {
  const names = toolchainNames(environment);
  const declared = names.filter(isDeclaredToolchain).sort();
  const rest = names.filter((name) => !isDeclaredToolchain(name)).sort();
  return toolchainBins(environment, [...declared, ...rest]);
}

function cargoHomeBin(environment) {
  const home = environment.CARGO_HOME;
  return home === undefined || home === '' ? join(homedir(), '.cargo', 'bin') : join(home, 'bin');
}

function raisedPath(where, environment) {
  if (where === null) return null;
  const held = environment.PATH ?? environment.Path ?? '';
  if (held.split(SEPARATOR).includes(where)) return null;
  return withLaidPath(where, environment);
}

function laidByToolchain(command, environment) {
  const named = command === MADE_BY_CARGO
    ? READ_ON_PATH
    : command === MADE_BY_RUSTUP ? READ_ON_RUSTUP : null;
  if (named === null) return null;
  const home = cargoHomeBin(environment);
  const places = [...allToolchainBins(environment), home];
  const carried = places.find((where) => existsSync(join(where, named))) ?? null;
  return raisedPath(carried, environment);
}

function answers(command, args, environment) {
  const file = laidOnPath(command, environment, LAID[command] ?? LAID.other);
  const probed = spawnSync(file, args, { env: environment, encoding: 'utf8', windowsHide: true, maxBuffer: 1024 * 1024 });
  return probed.error === undefined && probed.status === 0;
}

function uvHost(environment) {
  return process.platform === 'win32' ? environment : withLaidPath(UV_BIN, environment);
}

function rustupStands(environment) {
  return answers(MADE_BY_RUSTUP, ['--version'], environment);
}

function cargoStands(environment) {
  return answers(MADE_BY_CARGO, ['--version'], environment);
}

function uvStands(environment) {
  return answers(MADE_BY_UV, ['--version'], environment);
}

function uvThroughPython(environment) {
  return answers(MADE_BY_PYTHON, ['-m', MADE_BY_UV, '--version'], environment);
}

async function fetchTo(url, at) {
  const answered = await fetch(url);
  if (!answered.ok) {
    throw new Error(`[target-dir] ${url} answers ${answered.status}`);
  }
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, Buffer.from(await answered.arrayBuffer()));
  return at;
}

async function absorbedNsh() {
  return import(pathToFileURL(join(productRoot(), 'scripts', 'ci', 'install-nsh.mjs')).href);
}

function visualStudioWhere(environment) {
  const roots = environment['ProgramFiles(x86)'] ?? process.env['ProgramFiles(x86)'];
  return join(roots, VISUAL_STUDIO_INSTALLER_DIR, 'Installer', VISUAL_STUDIO_WHERE);
}

function layVisualStudioClang(environment) {
  const where = visualStudioWhere(environment);
  if (!existsSync(where) || !answers(ELEVATION_CHECK, [], environment)) return false;
  const instance = standRun(where, ['-latest', '-products', '*', '-property', 'installationPath'], { environment })
    .read.trim();
  standRun(
    join(dirname(where), VISUAL_STUDIO_INSTALLER),
    [
      'modify',
      '--installPath', instance,
      '--add', VISUAL_STUDIO_CLANG_COMPONENT,
      '--quiet',
      '--norestart',
      '--wait',
    ],
    { environment },
  );
  environment[WASM_CC] = standRun(where, ['-latest', '-products', '*', '-find', VISUAL_STUDIO_CLANG_RELATIVE], { environment })
    .read.trim();
  return true;
}

function layPlatformWasm32Toolchain(environment) {
  try {
    if (process.platform === 'win32') return layVisualStudioClang(environment);
    if (process.platform === 'darwin') {
      standRun('brew', ['install', 'llvm'], { environment });
      const prefix = standRun('brew', ['--prefix', 'llvm'], { environment }).read.trim();
      environment[WASM_CC] = join(prefix, 'bin', 'clang');
      environment[WASM_AR] = join(prefix, 'bin', 'llvm-ar');
      return true;
    }
    const held = ['apt-get', 'install', '-y', '--no-install-recommends', 'clang', 'llvm'];
    if (process.getuid?.() === 0) standRun(held[0], held.slice(1), { environment });
    else standRun('sudo', ['-n', ...held], { environment });
    return true;
  } catch {
    return false;
  }
}

export async function layWasm32Toolchain(environment) {
  const { findWasm32Toolchain } = await absorbedNsh();
  let held;
  try {
    held = findWasm32Toolchain(environment, process.platform);
  } catch (missing) {
    if (!layPlatformWasm32Toolchain(environment)) throw missing;
    held = findWasm32Toolchain(environment, process.platform);
  }
  environment[WASM_CC] = held.cc;
  environment[WASM_AR] = held.ar;
  return environment;
}

export async function layToolchain(environment = process.env) {
  const host = await layRustup(environment);
  if (declaredToolchainBins(host).length === 0) {
    standRun(MADE_BY_RUSTUP, ['toolchain', 'install', TOOLCHAIN_CHANNEL], { environment: host });
  }
  const lifted = laidByToolchain(MADE_BY_CARGO, host) ?? host;
  if (!cargoStands(lifted)) {
    throw new Error(`[target-dir] ${MADE_BY_CARGO} stands laid and comes up as no program`);
  }
  laidByPackageManager(MADE_BY_PNPM, lifted);
  await layUv(lifted);
  return lifted;
}

async function layRustup(environment) {
  const host = raisedPath(cargoHomeBin(environment), environment) ?? environment;
  if (rustupStands(host)) return host;
  const stage = join(workPath(), process.platform === 'win32' ? RUSTUP_INIT_FILE : RUSTUP_SCRIPT_FILE);
  try {
    await fetchTo(process.platform === 'win32' ? RUSTUP_INIT_URL : RUSTUP_SCRIPT_URL, stage);
    if (process.platform === 'win32') {
      standRun(stage, ['-y', '--no-modify-path'], { environment: host });
    } else {
      standRun('sh', [stage, '-y'], { environment: host });
    }
  } finally {
    rmSync(stage, { force: true });
  }
  if (!rustupStands(host)) {
    throw new Error(`[target-dir] ${MADE_BY_RUSTUP} stands laid and comes up as no program`);
  }
  return host;
}

export async function layUv(environment = process.env) {
  if (uvLay) return;
  const host = uvHost(environment);
  if (uvStands(host) || uvThroughPython(host)) {
    uvLay = true;
    return;
  }
  if (process.platform === 'win32') {
    standRun(MADE_BY_PYTHON, ['-m', 'pip', 'install', MADE_BY_UV], { environment });
  } else {
    const stage = join(workPath(), UV_INSTALL_FILE);
    try {
      await fetchTo(UV_INSTALL_URL, stage);
      standRun('sh', [stage], { environment: host });
    } finally {
      rmSync(stage, { force: true });
    }
  }
  if (!uvStands(host) && !uvThroughPython(host)) {
    throw new Error(`[target-dir] ${MADE_BY_UV} stands laid and comes up as no program`);
  }
  uvLay = true;
}

function uvCall(command, args, environment) {
  if (command !== MADE_BY_UV) return { command, args, environment };
  const host = uvHost(environment);
  if (uvStands(host)) return { command, args, environment: host };
  if (uvThroughPython(host)) {
    return { command: MADE_BY_PYTHON, args: ['-m', MADE_BY_UV, ...args], environment: host };
  }
  throw new Error(`[target-dir] ${MADE_BY_UV} stands laid and comes up as no program`);
}

function program(command, args, environment, cwd) {
  const settings = environment ?? process.env;
  const withPackageManager = laidByPackageManager(command, settings) ?? settings;
  const lifted = laidByToolchain(command, withPackageManager) ?? withPackageManager;
  const called = uvCall(command, args, lifted);
  const raised = called.environment;
  const file = laidOnPath(called.command, raised, LAID[called.command] ?? LAID.other);
  if (!runFile(file)) return { file, argv: called.args, opts: {}, environment: raised };
  return {
    file: raised.ComSpec ?? 'cmd.exe',
    argv: ['/d', '/s', '/c', line(file, called.args)],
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
