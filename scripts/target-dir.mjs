import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPOSITORY_ROOT, productRoot, workPath } from './absorbed-sources.mjs';

export { REPOSITORY_ROOT };

const LAID = process.platform === 'win32'
  ? Object.freeze({
    pnpm: Object.freeze(['.exe', '.cmd']),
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

const UV_BIN = join(homedir(), '.local', 'bin');

const UV_RELEASE_URL = 'https://api.github.com/repos/astral-sh/uv/releases/latest';

const LLVM_BIN_ROOT = join(homedir(), '.local', 'llvm');

const LLVM_RELEASE_LIST_URL = 'https://api.github.com/repos/llvm/llvm-project/releases?per_page=100';

const WASM_CC = 'CC_wasm32_unknown_unknown';

const WASM_AR = 'AR_wasm32_unknown_unknown';

const PNPM_RELEASE_URL_PREFIX = 'https://api.github.com/repos/pnpm/pnpm/releases/tags/v';

const RUSTUP_INIT_URL = 'https://win.rustup.rs/x86_64';

const RUSTUP_INIT_FILE = 'rustup-init.exe';

const RUSTUP_SCRIPT_URL = 'https://sh.rustup.rs';

const RUSTUP_SCRIPT_FILE = 'rustup-init.sh';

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

function pnpmHome(environment = process.env) {
  if (process.platform === 'win32') {
    const local = environment.LOCALAPPDATA ?? process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local');
    return join(local, 'pnpm');
  }
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'pnpm');
  return join(homedir(), '.local', 'share', 'pnpm');
}

function packageManagerKey(held) {
  return `${held.name}@${held.version}`;
}

function pnpmStands(held, environment) {
  try {
    return standRun(MADE_BY_PNPM, ['--version'], { environment }).read.trim() === held.version;
  } catch {
    return false;
  }
}

async function layPackageManager(held, environment) {
  const key = packageManagerKey(held);
  const laid = packageManagerLay.get(key);
  if (laid !== undefined) return laid;
  const home = pnpmHome(environment);
  if (!pnpmStands(held, withLaidPath(home, environment))) await layPnpm(held, environment);
  packageManagerLay.set(key, home);
  return home;
}

function laidByPackageManager(command, environment) {
  if (command !== MADE_BY_PNPM) return null;
  const held = packageManagerAt(productRoot());
  if (held === null || held.name !== MADE_BY_PNPM) return null;
  const laid = packageManagerLay.get(packageManagerKey(held));
  return laid === undefined ? null : raisedPath(laid, environment);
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

function rustupStands(environment) {
  return answers(MADE_BY_RUSTUP, ['--version'], environment);
}

function cargoStands(environment) {
  return answers(MADE_BY_CARGO, ['--version'], environment);
}

function uvStands(environment) {
  return answers(MADE_BY_UV, ['--version'], environment);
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

function wordOf(words, key, what) {
  const held = words[key];
  if (held === undefined) throw new Error(`[target-dir] ${what} states no word for ${key}`);
  return held;
}

async function releaseAssets(url) {
  const at = join(workPath(), 'release.json');
  try {
    await fetchTo(url, at);
    return JSON.parse(readFileSync(at, 'utf8')).assets ?? [];
  } finally {
    rmSync(at, { force: true });
  }
}

async function releaseList(url) {
  const at = join(workPath(), 'releases.json');
  try {
    await fetchTo(url, at);
    const held = JSON.parse(readFileSync(at, 'utf8'));
    if (!Array.isArray(held)) throw new Error(`[target-dir] ${url} states no release list`);
    return held;
  } finally {
    rmSync(at, { force: true });
  }
}

function onlyAsset(assets, holds, what) {
  const kept = assets.filter((asset) => holds(String(asset.name ?? '')));
  if (kept.length !== 1) {
    throw new Error(`[target-dir] ${what} release serves ${kept.length} matching assets`);
  }
  return kept[0];
}

const UV_ARCH_WORDS = Object.freeze({ x64: 'x86_64', arm64: 'aarch64' });

const UV_SYSTEM_WORDS = Object.freeze({
  win32: 'pc-windows-msvc',
  darwin: 'apple-darwin',
  linux: 'unknown-linux-gnu',
});

const LLVM_ARCH_WORDS = Object.freeze({
  win32: Object.freeze({ x64: 'x86_64', arm64: 'aarch64' }),
  darwin: Object.freeze({ x64: 'x64', arm64: 'arm64' }),
  linux: Object.freeze({ x64: 'x64', arm64: 'arm64' }),
});

const LLVM_SYSTEM_WORDS = Object.freeze({ win32: 'windows', darwin: 'macos', linux: 'linux' });

function llvmArchive(assets, arch, platform) {
  const archWord = wordOf(wordOf(LLVM_ARCH_WORDS, platform, 'llvm'), arch, 'llvm');
  const systemWord = wordOf(LLVM_SYSTEM_WORDS, platform, 'llvm');
  return assets.find((asset) => {
    const name = String(asset.name ?? '');
    if (!name.endsWith('.tar.xz')) return false;
    const words = name.slice(0, -'.tar.xz'.length).toLowerCase().split('-');
    return (words[0] === 'clang+llvm' || words[0] === 'llvm')
      && words.includes(archWord)
      && words.includes(systemWord);
  }) ?? null;
}

function uvArchive(assets, arch, platform) {
  const archWord = wordOf(UV_ARCH_WORDS, arch, MADE_BY_UV);
  const systemWord = wordOf(UV_SYSTEM_WORDS, platform, MADE_BY_UV);
  const tail = platform === 'win32' ? '.zip' : '.tar.gz';
  return onlyAsset(
    assets,
    (name) => name.startsWith('uv-') && name.endsWith(tail)
      && name.includes(`-${archWord}-`) && name.includes(`-${systemWord}${tail}`),
    MADE_BY_UV,
  );
}

function pnpmArchive(assets, arch, platform) {
  const tail = platform === 'win32' ? '.zip' : '.tar.gz';
  const wanted = `pnpm-${platform}-${arch}${tail}`;
  return onlyAsset(assets, (name) => name === wanted, MADE_BY_PNPM);
}

async function layPnpm(held, environment) {
  const assets = await releaseAssets(PNPM_RELEASE_URL_PREFIX + held.version);
  const archive = pnpmArchive(assets, process.arch, process.platform);
  const at = join(workPath(), archive.name);
  const staging = join(workPath(), 'pnpm');
  const home = pnpmHome(environment);
  try {
    await fetchTo(archive.browser_download_url, at);
    unpackArchive(at, staging, environment);
    plantInto(envelopedContent(staging), home);
  } finally {
    rmSync(at, { force: true });
    rmSync(staging, { recursive: true, force: true });
  }
}

function unpackArchive(archive, staging, environment) {
  mkdirSync(staging, { recursive: true });
  if (archive.endsWith('.zip')) {
    standRun('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Expand-Archive -LiteralPath "${archive}" -DestinationPath "${staging}"`,
    ], { environment });
    return;
  }
  standRun('tar', ['-xf', archive], { environment, cwd: staging });
}

function envelopedContent(staging) {
  const held = readdirSync(staging);
  if (held.length === 1) {
    const only = join(staging, held[0]);
    if (statSync(only).isDirectory()) return only;
  }
  return staging;
}

function plantInto(content, home) {
  mkdirSync(home, { recursive: true });
  for (const name of readdirSync(content)) {
    cpSync(join(content, name), join(home, name), { recursive: true });
  }
}

function settleWasm32(held, environment) {
  environment[WASM_CC] = held.cc;
  environment[WASM_AR] = held.ar;
  return environment;
}

async function layLlvm(environment) {
  const releases = await releaseList(LLVM_RELEASE_LIST_URL);
  const archive = releases
    .map((release) => llvmArchive(release.assets ?? [], process.arch, process.platform))
    .find((held) => held !== null);
  if (archive === undefined) {
    throw new Error(`[target-dir] llvm releases serve no archive for ${process.arch} on ${process.platform}`);
  }
  const at = join(workPath(), archive.name);
  const staging = join(workPath(), 'llvm');
  try {
    await fetchTo(archive.browser_download_url, at);
    unpackArchive(at, staging, environment);
    plantInto(envelopedContent(staging), LLVM_BIN_ROOT);
  } finally {
    rmSync(at, { force: true });
    rmSync(staging, { recursive: true, force: true });
  }
}

export async function layWasm32Toolchain(environment) {
  const { findWasm32Toolchain } = await absorbedNsh();
  const read = () => findWasm32Toolchain(environment, process.platform);
  try {
    return settleWasm32(read(), environment);
  } catch {
    await layLlvm(environment);
    const suffix = process.platform === 'win32' ? '.exe' : '';
    settleWasm32({
      cc: join(LLVM_BIN_ROOT, 'bin', `clang${suffix}`),
      ar: join(LLVM_BIN_ROOT, 'bin', `llvm-ar${suffix}`),
    }, environment);
    return settleWasm32(read(), environment);
  }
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
  await layUv(lifted);
  return lifted;
}

const SKIPPED_DIRECTORIES = ['.git', 'node_modules', '__pycache__', '.venv', 'target'];

const LANDED_STAMP = '.lvpa-stamp.json';

function digestedTree(at, prefix = '') {
  if (!existsSync(at)) return [];
  const held = statSync(at);
  if (held.isFile()) {
    return [{ relative: prefix, content: readFileSync(at) }];
  }
  if (!held.isDirectory()) return [];
  const entries = readdirSync(at, { withFileTypes: true })
    .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  return entries.flatMap((entry) => {
    if (SKIPPED_DIRECTORIES.includes(entry.name)) return [];
    return digestedTree(join(at, entry.name), prefix === '' ? entry.name : `${prefix}/${entry.name}`);
  });
}

function fingerprintOf(files) {
  const hash = createHash('sha512');
  hash.update(`files:${files.length}\n`);
  for (const file of files) {
    hash.update(`${file.relative}\0${file.content.length}\0`);
    hash.update(file.content);
    hash.update('\0');
  }
  return hash.digest('hex');
}

export function treeFingerprint(at) {
  return fingerprintOf(digestedTree(at));
}

const LANDED_SCHEMA = 1;

function landedFingerprint(parts) {
  const hash = createHash('sha256');
  hash.update(`schema:${LANDED_SCHEMA}\n`);
  for (const [name, value] of parts) hash.update(`${name}:${value}\n`);
  return hash.digest('hex');
}

function landedStamp(at) {
  return join(at, LANDED_STAMP);
}

export function planLanded({ at, parts, outputExists }) {
  const stampPath = landedStamp(at);
  if (!existsSync(stampPath)) return { shouldBuild: true, reason: 'missing build stamp' };
  let stamp;
  try {
    stamp = JSON.parse(readFileSync(stampPath, 'utf8'));
  } catch {
    return { shouldBuild: true, reason: 'unreadable build stamp' };
  }
  if (stamp?.schema !== LANDED_SCHEMA || stamp?.fingerprint !== landedFingerprint(parts)) {
    return { shouldBuild: true, reason: 'landed sources changed' };
  }
  if (!outputExists()) return { shouldBuild: true, reason: 'landed output incomplete' };
  return { shouldBuild: false, reason: 'up to date' };
}

export function stampLanded(at, parts) {
  mkdirSync(at, { recursive: true });
  writeFileSync(landedStamp(at), `${JSON.stringify({ schema: LANDED_SCHEMA, fingerprint: landedFingerprint(parts) })}\n`);
}

export async function layDeclaredPackageManager(environment) {
  const held = packageManagerAt(productRoot());
  if (held !== null && held.name === MADE_BY_PNPM) await layPackageManager(held, environment);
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
  const host = withLaidPath(UV_BIN, environment);
  if (uvStands(host)) {
    uvLay = true;
    return;
  }
  const assets = await releaseAssets(UV_RELEASE_URL);
  const archive = uvArchive(assets, process.arch, process.platform);
  const at = join(workPath(), archive.name);
  const staging = join(workPath(), 'uv');
  try {
    await fetchTo(archive.browser_download_url, at);
    unpackArchive(at, staging, host);
    plantInto(envelopedContent(staging), UV_BIN);
  } finally {
    rmSync(at, { force: true });
    rmSync(staging, { recursive: true, force: true });
  }
  if (!uvStands(host)) {
    throw new Error(`[target-dir] ${MADE_BY_UV} stands laid and comes up as no program`);
  }
  uvLay = true;
}

function uvCall(command, args, environment) {
  if (command !== MADE_BY_UV) return { command, args, environment };
  const host = withLaidPath(UV_BIN, environment);
  if (uvStands(host)) return { command, args, environment: host };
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
