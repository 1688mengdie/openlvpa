import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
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

const RUSTUP_INIT_URL = 'https://win.rustup.rs/x86_64';

const RUSTUP_INIT_FILE = 'rustup-init.exe';

const RUSTUP_SCRIPT_URL = 'https://sh.rustup.rs';

const RUSTUP_SCRIPT_FILE = 'rustup-init.sh';

let uvLay = null;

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

function pnpmStands(held, environment) {
  try {
    return standRun(MADE_BY_PNPM, ['--version'], { environment }).read.trim() === held.version;
  } catch {
    return false;
  }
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

const NODE_VERSION = '22.24.0';

export const NODE_HOME = join(homedir(), '.openlvpa', 'node');

function nodeStands(environment) {
  try {
    const file = join(NODE_HOME, process.platform === 'win32' ? 'node.exe' : 'bin/node');
    if (!existsSync(file)) return false;
    return standRun(file, ['--version'], { environment }).read.trim() === `v${NODE_VERSION}`;
  } catch {
    return false;
  }
}

async function layNode(environment) {
  const lifted = withLaidPath(NODE_HOME, environment);
  if (nodeStands(lifted)) return lifted;
  const name = process.platform === 'win32'
    ? `node-v${NODE_VERSION}-win-${process.arch === 'arm64' ? 'arm64' : 'x64'}.zip`
    : `node-v${NODE_VERSION}-${process.platform === 'darwin' ? 'darwin' : 'linux'}-${process.arch === 'arm64' ? 'arm64' : 'x64'}.tar.gz`;
  const stage = mkdtempSync(join(tmpdir(), 'openlvpa-node-'));
  try {
    const archive = join(stage, name);
    await fetchTo(`https://nodejs.org/dist/v${NODE_VERSION}/${name}`, archive);
    const unpacked = join(stage, 'unpacked');
    unpackArchive(archive, unpacked, lifted);
    rmSync(NODE_HOME, { recursive: true, force: true });
    plantInto(envelopedContent(unpacked), NODE_HOME);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  if (!nodeStands(lifted)) {
    throw new Error(`[target-dir] node v${NODE_VERSION} stands laid at ${NODE_HOME} and comes up as no program`);
  }
  return lifted;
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
  return layNode(lifted);
}

export async function layDeclaredPackageManager(environment) {
  const held = packageManagerAt(productRoot());
  if (held === null || held.name !== MADE_BY_PNPM || pnpmStands(held, environment)) return;
  await speakRun('npm', ['install', '-g', '--prefix', NODE_HOME, `${held.name}@${held.version}`], {
    environment,
    stdio: 'inherit',
    windowsHide: true,
  });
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

export const DOWNLOAD_CACHE = join(homedir(), '.openbitfun', 'downloads');

export async function layDownloadedReleases(environment) {
  mkdirSync(DOWNLOAD_CACHE, { recursive: true });
  const root = productRoot();
  const nsh = await import(pathToFileURL(join(root, 'scripts', 'ci', 'install-nsh.mjs')).href);
  const desktop = await import(pathToFileURL(join(root, 'scripts', 'ci', 'install-remote-desktop.mjs')).href);
  const lock = readFileSync(join(root, 'src', 'apps', 'desktop-nsh', 'native', 'Cargo.lock'), 'utf8');
  const targets = table => Object.keys(table).map(key => {
    const at = key.lastIndexOf('-');
    return [key.slice(0, at), key.slice(at + 1)];
  });
  const items = [
    nsh.NSH_WEB_ASSET,
    ...targets(nsh.NSH_ASSETS).map(([platform, arch]) => nsh.nshAsset(platform, arch)),
    ...targets(desktop.RUSTDESK_ASSETS).map(([platform, arch]) => desktop.rustdeskAsset(platform, arch)),
  ].map(item => ({ ...item, url: `https://gh-proxy.com/${item.url}` }));
  for (const platform of ['macos', 'windows', 'linux']) {
    const crate = `nsh-platform-${platform}`;
    const held = new RegExp(`\\[\\[package\\]\\]\\r?\\nname = "${crate}"\\r?\\nversion = "([^"]+)"\\r?\\nsource = "[^"]+"\\r?\\nchecksum = "([0-9a-f]{64})"`).exec(lock);
    items.push({
      asset: `${crate}-${held[1]}.crate`,
      sha256: held[2],
      url: `https://rsproxy.cn/api/v1/crates/${crate}/${held[1]}/download`,
    });
  }
  const curl = laidOnPath('curl', environment, ['.exe']);
  for (const item of items) {
    const target = join(DOWNLOAD_CACHE, item.asset);
    if (!existsSync(target) || createHash('sha256').update(readFileSync(target)).digest('hex') !== item.sha256) {
      const partial = `${target}.partial`;
      rmSync(partial, { force: true });
      standRun(curl, [
        '--fail', '--silent', '--show-error', '--location', '--connect-timeout', '15', '--max-time', '300',
        '--output', partial, item.url,
      ], { environment });
      if (createHash('sha256').update(readFileSync(partial)).digest('hex') !== item.sha256) {
        rmSync(partial, { force: true });
        throw new Error(`[target-dir] ${item.asset} checksum mismatch`);
      }
      rmSync(target, { force: true });
      renameSync(partial, target);
    }
  }
  environment.OPENBITFUN_DOWNLOAD_DIR = DOWNLOAD_CACHE;
  return environment;
}

function uvCall(command, args, environment) {
  if (command !== MADE_BY_UV) return { command, args, environment };
  const host = withLaidPath(UV_BIN, environment);
  if (!uvStands(host)) {
    throw new Error(`[target-dir] ${MADE_BY_UV} stands laid and comes up as no program`);
  }
  const raised = {
    ...host,
    UV_NATIVE_TLS: '1',
    UV_PYTHON_INSTALL_MIRROR: environment.UV_PYTHON_INSTALL_MIRROR ?? 'https://mirror.nju.edu.cn/github-release/astral-sh/python-build-standalone',
    UV_INDEX_URL: environment.UV_INDEX_URL ?? 'https://mirrors.aliyun.com/pypi/simple',
    UV_LINK_MODE: 'copy',
  };
  delete raised.SSL_CERT_FILE;
  return { command, args, environment: raised };
}

function program(command, args, environment, cwd) {
  const settings = environment ?? process.env;
  const lifted = laidByToolchain(command, settings) ?? settings;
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
