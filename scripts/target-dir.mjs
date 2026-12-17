import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, isAbsolute, join } from 'node:path';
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

const WASM_CC = 'CC_wasm32_unknown_unknown';

const WASM_AR = 'AR_wasm32_unknown_unknown';

const WASM_TARGET_FLAG = '--target=wasm32-unknown-unknown';

const CLANG_NAME = process.platform === 'win32' ? 'clang.exe' : 'clang';

const LLVM_AR_NAME = process.platform === 'win32' ? 'llvm-ar.exe' : 'llvm-ar';

const WINDOWS_LLVM_CLANG = 'C:\\Program Files\\LLVM\\bin\\clang.exe';

const WINDOWS_LLVM_AR = 'C:\\Program Files\\LLVM\\bin\\llvm-ar.exe';

const HOMEBREW_LLVM_BINS = Object.freeze(['/opt/homebrew/opt/llvm/bin', '/usr/local/opt/llvm/bin']);

const LINUX_LLVM_ARS = Object.freeze(['llvm-ar-20', 'llvm-ar-19', 'llvm-ar-18', 'llvm-ar-17', 'llvm-ar-16']);

const UV_INSTALL_LINE = 'curl -LsSf https://astral.sh/uv/install.sh | sh';

const RUSTUP_INSTALL_LINE = "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y";

const RUSTUP_INIT_URL = 'https://win.rustup.rs/x86_64';

const RUSTUP_INIT_FILE = 'rustup-init.exe';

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

function compilesWasm32(compiler, environment) {
  const root = workPath();
  mkdirSync(root, { recursive: true });
  const work = mkdtempSync(join(root, 'wasm-probe-'));
  try {
    const source = join(work, 'probe.c');
    const object = join(work, 'probe.o');
    writeFileSync(source, 'int openlvpa_wasm_probe(void) { return 0; }\n');
    const probed = spawnSync(compiler, [WASM_TARGET_FLAG, '-c', source, '-o', object], {
      env: environment,
      windowsHide: true,
      stdio: 'ignore',
    });
    return probed.error === undefined && probed.status === 0 && existsSync(object);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function listed(pathTo) {
  try {
    return readdirSync(pathTo);
  } catch {
    return [];
  }
}

function androidNdkClangs(environment) {
  const roots = ['ANDROID_NDK_HOME', 'ANDROID_NDK_ROOT', 'NDK_HOME']
    .map((name) => environment[name])
    .filter((root) => root !== undefined && root !== '');
  const sdks = [
    environment.ANDROID_HOME,
    environment.ANDROID_SDK_ROOT,
    process.platform === 'darwin' ? join(homedir(), 'Library', 'Android', 'sdk') : null,
    process.platform === 'linux' ? join(homedir(), 'Android', 'Sdk') : null,
    process.platform === 'win32' && environment.LOCALAPPDATA !== undefined
      ? join(environment.LOCALAPPDATA, 'Android', 'Sdk')
      : null,
  ].filter((sdk) => sdk !== undefined && sdk !== null && sdk !== '');
  for (const sdk of sdks) {
    const ndk = join(sdk, 'ndk');
    if (!existsSync(ndk)) continue;
    for (const version of listed(ndk).sort().reverse()) roots.push(join(ndk, version));
  }
  const found = [];
  for (const root of roots) {
    const prebuilt = join(root, 'toolchains', 'llvm', 'prebuilt');
    if (!existsSync(prebuilt)) continue;
    for (const host of listed(prebuilt)) {
      const candidate = join(prebuilt, host, 'bin', CLANG_NAME);
      if (existsSync(candidate)) found.push(candidate);
    }
  }
  return found;
}

function wasmCompilerCandidates(environment) {
  const candidates = [];
  if (environment[WASM_CC]) candidates.push(environment[WASM_CC]);
  if (environment.CC) candidates.push(environment.CC);
  candidates.push(CLANG_NAME);
  if (process.platform === 'darwin') {
    candidates.push(...HOMEBREW_LLVM_BINS.map((where) => join(where, CLANG_NAME)));
  } else if (process.platform === 'win32') {
    candidates.push(WINDOWS_LLVM_CLANG);
  }
  candidates.push(...androidNdkClangs(environment));
  return [...new Set(candidates)];
}

function wasmCompiler(environment) {
  return wasmCompilerCandidates(environment).find((candidate) => compilesWasm32(candidate, environment)) ?? null;
}

function rustupLlvmAr(environment) {
  try {
    const sysroot = standRun('rustc', ['--print', 'sysroot'], { environment }).read.trim();
    const host = /^host:\s*(\S+)$/mu.exec(standRun('rustc', ['-vV'], { environment }).read)?.[1];
    if (host === undefined) return null;
    const at = join(sysroot, 'lib', 'rustlib', host, 'bin', LLVM_AR_NAME);
    return existsSync(at) ? at : null;
  } catch {
    return null;
  }
}

function wasmArchiver(environment, compiler) {
  const candidates = [];
  if (environment[WASM_AR]) candidates.push(environment[WASM_AR]);
  if (environment.AR) candidates.push(environment.AR);
  if (isAbsolute(compiler)) {
    const sibling = join(dirname(compiler), LLVM_AR_NAME);
    if (existsSync(sibling)) candidates.push(sibling);
  }
  candidates.push(LLVM_AR_NAME);
  if (process.platform === 'darwin') {
    candidates.push(...HOMEBREW_LLVM_BINS.map((where) => join(where, LLVM_AR_NAME)));
  } else if (process.platform === 'win32') {
    candidates.push(WINDOWS_LLVM_AR);
  } else {
    candidates.push(...LINUX_LLVM_ARS);
  }
  const fromRustup = rustupLlvmAr(environment);
  if (fromRustup !== null) candidates.push(fromRustup);
  return candidates.find((candidate) => candidate && answers(candidate, ['--version'], environment)) ?? null;
}

function aptOnLinux(args, environment) {
  const root = (process.getuid?.() ?? 1) === 0;
  const runner = root ? 'apt-get' : 'sudo';
  standRun(runner, root ? args : ['apt-get', ...args], { environment });
}

function installWasm32C(environment) {
  if (process.platform === 'win32') {
    standRun('choco', ['install', 'llvm', '-y', '--no-progress'], { environment });
    return;
  }
  if (process.platform === 'darwin') {
    standRun('brew', ['install', 'llvm'], { environment: { ...environment, HOMEBREW_NO_AUTO_UPDATE: '1' } });
    return;
  }
  aptOnLinux(['update'], environment);
  aptOnLinux(['install', '-y', '--no-install-recommends', 'clang', 'llvm'], environment);
}

function layWasm32C(environment) {
  let compiler = wasmCompiler(environment);
  if (compiler === null) {
    installWasm32C(environment);
    compiler = wasmCompiler(environment);
  }
  if (compiler === null) {
    throw new Error(`[target-dir] no ${CLANG_NAME} compiles ${WASM_TARGET_FLAG} even after installation`);
  }
  let archiver = wasmArchiver(environment, compiler);
  if (archiver === null) {
    standRun(MADE_BY_RUSTUP, ['component', 'add', 'llvm-tools'], { environment });
    archiver = wasmArchiver(environment, compiler);
  }
  if (archiver === null) {
    throw new Error(`[target-dir] ${LLVM_AR_NAME} stands missing for wasm32-unknown-unknown even after llvm-tools`);
  }
  return { ...environment, [WASM_CC]: compiler, [WASM_AR]: archiver };
}

export function layToolchain(environment = process.env) {
  const host = layRustup(environment);
  if (declaredToolchainBins(host).length === 0) {
    standRun(MADE_BY_RUSTUP, ['toolchain', 'install', TOOLCHAIN_CHANNEL], { environment: host });
  }
  const lifted = laidByToolchain(MADE_BY_CARGO, host) ?? host;
  if (!cargoStands(lifted)) {
    throw new Error(`[target-dir] ${MADE_BY_CARGO} stands laid and comes up as no program`);
  }
  laidByPackageManager(MADE_BY_PNPM, lifted);
  layUv(lifted);
  return layWasm32C(lifted);
}

function layRustup(environment) {
  const host = raisedPath(cargoHomeBin(environment), environment) ?? environment;
  if (rustupStands(host)) return host;
  if (process.platform === 'win32') {
    const stage = join(workPath(), RUSTUP_INIT_FILE);
    mkdirSync(dirname(stage), { recursive: true });
    try {
      standRun('curl', [
        '--proto', '=https',
        '--proto-redir', '=https',
        '--fail',
        '--silent',
        '--show-error',
        '--location',
        RUSTUP_INIT_URL,
        '--output', stage,
      ], { environment: host });
      standRun(stage, ['-y', '--no-modify-path'], { environment: host });
    } finally {
      rmSync(stage, { force: true });
    }
  } else {
    standRun('sh', ['-c', RUSTUP_INSTALL_LINE], { environment: host });
  }
  if (!rustupStands(host)) {
    throw new Error(`[target-dir] ${MADE_BY_RUSTUP} stands laid and comes up as no program`);
  }
  return host;
}

export function layUv(environment = process.env) {
  if (uvLay) return;
  const host = uvHost(environment);
  if (uvStands(host) || uvThroughPython(host)) {
    uvLay = true;
    return;
  }
  if (process.platform === 'win32') {
    standRun(MADE_BY_PYTHON, ['-m', 'pip', 'install', MADE_BY_UV], { environment });
  } else {
    standRun('sh', ['-c', UV_INSTALL_LINE], { environment });
  }
  if (!uvStands(host) && !uvThroughPython(host)) {
    throw new Error(`[target-dir] ${MADE_BY_UV} stands laid and comes up as no program`);
  }
  uvLay = true;
}

function uvCall(command, args, environment) {
  if (command !== MADE_BY_UV) return { command, args, environment };
  const host = uvHost(environment);
  layUv(host);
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
