import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPOSITORY_ROOT, miniappBundlePlace, productRoot, workPath } from './absorbed-sources.mjs';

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

const WASM_CC = 'CC_wasm32_unknown_unknown';

const WASM_AR = 'AR_wasm32_unknown_unknown';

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

function settleWasm32(held, environment) {
  const settled = { [WASM_CC]: held.cc, [WASM_AR]: held.ar };
  Object.assign(environment, settled);
  return environment;
}

export async function layWasm32Toolchain(environment) {
  const { findWasm32Toolchain } = await absorbedNsh();
  standRun(MADE_BY_RUSTUP, ['target', 'add', 'wasm32-unknown-unknown'], { environment });
  standRun(MADE_BY_RUSTUP, ['component', 'add', 'llvm-tools'], { environment });
  let held;
  try {
    held = findWasm32Toolchain(environment, process.platform);
  } catch {
    return environment;
  }
  return settleWasm32(held, environment);
}

const TRUST_PEM = 'ca-trust.pem';

const TRUST_STORES = process.platform === 'win32'
  ? [
    'Cert:\\LocalMachine\\Root',
    'Cert:\\CurrentUser\\Root',
    'Cert:\\LocalMachine\\CA',
    'Cert:\\CurrentUser\\CA',
  ]
  : process.platform === 'darwin'
    ? ['/etc/ssl/cert.pem']
    : ['/etc/ssl/certs/ca-certificates.crt'];

const TRUST_READ = [
  '$ErrorActionPreference = "SilentlyContinue"',
  '$seen = [ordered]@{}',
  `foreach ($place in @(${TRUST_STORES.map((one) => JSON.stringify(one)).join(', ')})) {`,
  '  if (-not (Test-Path $place)) { continue }',
  '  foreach ($card in @(Get-ChildItem $place)) {',
  '    if ($card -is [System.Security.Cryptography.X509Certificates.X509Certificate2] -and $null -ne $card.RawData -and $card.RawData.Length -gt 0) {',
  '      $seen[$card.Thumbprint] = $card.RawData',
  '    }',
  '  }',
  '}',
  'foreach ($bytes in $seen.Values) {',
  '  "-----BEGIN CERTIFICATE-----"',
  '  [Convert]::ToBase64String($bytes) -replace "(.{64})", "$1`n"',
  '  "-----END CERTIFICATE-----"',
  '}',
].join('\n');

function absorbedRoot() {
  return dirname(productRoot());
}

function certifiRoots() {
  const bundle = miniappBundlePlace('openalgo');
  return [
    join(bundle, 'python', 'current', 'Lib', 'site-packages', 'certifi', 'cacert.pem'),
    join(bundle, 'python', 'current', 'lib', 'site-packages', 'certifi', 'cacert.pem'),
  ];
}

function vendoredRoots() {
  const held = [
    join(absorbedRoot(), 'openalgo', '.venv'),
    join(absorbedRoot(), 'openalgo', 'venv'),
    join(absorbedRoot(), 'openbitfun'),
  ];
  return held.flatMap((at) => [
    join(at, 'Lib', 'site-packages', 'certifi', 'cacert.pem'),
    join(at, 'lib', 'python3', 'site-packages', 'certifi', 'cacert.pem'),
    join(at, 'certifi', 'cacert.pem'),
  ]);
}

function publicTrustText() {
  const places = [
    ...certifiRoots(),
    ...vendoredRoots(),
    ...(process.platform === 'win32'
      ? ['C:/Program Files/Git/usr/ssl/certs/ca-bundle.crt', 'C:/Program Files/Git/usr/ssl/cert.pem']
      : ['/etc/ssl/cert.pem', '/etc/ssl/certs/ca-certificates.crt']),
  ];
  const found = places.filter((one) => existsSync(one));
  return found.map((one) => readFileSync(one, 'utf8')).join('\n');
}

function certificateBlocks(text) {
  return [...text.matchAll(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/gu)].map((one) => one[0]);
}

function trustScriptPlace() {
  return join(trustRootPlace(), `host-trust.${process.pid}.ps1`);
}

function hostTrustText(environment) {
  if (process.platform !== 'win32') {
    return TRUST_STORES.filter((one) => existsSync(one)).map((one) => readFileSync(one, 'utf8')).join('\n');
  }
  const script = trustScriptPlace();
  mkdirSync(trustRootPlace(), { recursive: true });
  writeFileSync(script, TRUST_READ, 'utf8');
  try {
    return standRun('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      script,
    ], { environment }).read;
  } finally {
    rmSync(script, { force: true });
  }
}

function hostTrustPem(at, environment) {
  const certs = [
    ...certificateBlocks(hostTrustText(environment)),
    ...certificateBlocks(publicTrustText()),
  ];
  if (certs.length === 0) return null;
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, `${certs.join('\n')}\n`, 'utf8');
  return at;
}

function trustRootPlace() {
  return join(tmpdir(), 'openlvpa');
}

function trustRootPath() {
  return join(trustRootPlace(), TRUST_PEM);
}

function trustedPem(at, environment) {
  rmSync(at, { force: true });
  return hostTrustPem(at, environment);
}

function nodeTrust(held) {
  return held === undefined || held.trim() === '' ? '--use-system-ca' : `${held} --use-system-ca`;
}

function bridgedTrust(environment) {
  const at = trustRootPath();
  if (trustedPem(at, environment) === null) return environment;
  return {
    ...environment,
    SSL_CERT_FILE: at,
    UV_TLS_CA_STORE: 'system',
    NODE_OPTIONS: nodeTrust(environment.NODE_OPTIONS),
  };
}

function carriedTrust(environment, bridged) {
  if (bridged === environment) return environment;
  return {
    ...environment,
    SSL_CERT_FILE: bridged.SSL_CERT_FILE,
    UV_TLS_CA_STORE: bridged.UV_TLS_CA_STORE,
    NODE_OPTIONS: bridged.NODE_OPTIONS,
  };
}

export function clearBridgedTrust() {
  rmSync(trustRootPath(), { force: true });
}

export async function layToolchain(environment = process.env) {
  const bridged = bridgedTrust(environment);
  const host = await layRustup(bridged);
  if (declaredToolchainBins(host).length === 0) {
    standRun(MADE_BY_RUSTUP, ['toolchain', 'install', TOOLCHAIN_CHANNEL], { environment: host });
  }
  const lifted = laidByToolchain(MADE_BY_CARGO, host) ?? host;
  if (!cargoStands(lifted)) {
    throw new Error(`[target-dir] ${MADE_BY_CARGO} stands laid and comes up as no program`);
  }
  await layUv(lifted);
  return carriedTrust(lifted, bridged);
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

function landedStamp(at, name = LANDED_STAMP) {
  return join(at, name);
}

export function planLanded({ at, parts, outputExists, stamp = LANDED_STAMP }) {
  if (!outputExists()) return { shouldBuild: true, reason: 'landed output incomplete' };
  const stampPath = landedStamp(at, stamp);
  if (!existsSync(stampPath)) return { shouldBuild: true, reason: 'missing build stamp' };
  let held;
  try {
    held = JSON.parse(readFileSync(stampPath, 'utf8'));
  } catch {
    return { shouldBuild: true, reason: 'unreadable build stamp' };
  }
  if (held?.schema !== LANDED_SCHEMA || held?.fingerprint !== landedFingerprint(parts)) {
    return { shouldBuild: true, reason: 'landed sources changed' };
  }
  return { shouldBuild: false, reason: 'up to date' };
}

export function stampLanded(at, parts, stamp = LANDED_STAMP) {
  mkdirSync(at, { recursive: true });
  writeFileSync(landedStamp(at, stamp), `${JSON.stringify({ schema: LANDED_SCHEMA, fingerprint: landedFingerprint(parts) })}\n`);
}

export async function layDeclaredPackageManager(environment) {
  const held = packageManagerAt(productRoot());
  if (held !== null && held.name === MADE_BY_PNPM && !pnpmStands(held, environment)) {
    throw new Error(`[target-dir] ${MADE_BY_PNPM} stands on no path as ${held.version}, the command entry itself taken from upstream`);
  }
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
