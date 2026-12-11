import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bench, standRun } from './target-dir.mjs';
import { nshRelease } from './absorbed-sources.mjs';

const RELEASE_ROOT = 'https://github.com/longbridge/nsh/releases/download';

const SHIM_SHAPE = /^nsh\s+v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/iu;

const STAMP = 'nsh.version';

const INSTALL = 'install';

const WebRuntimeFiles = ['nsh.js', 'nsh-browser.wasm', 'nsh-dev.wasm'];

const WEB = 'web';

const NshRuntimes = [(root) => join(root, 'runtime'), (root) => join(root, INSTALL, 'runtime')];

export function nshBinaryName(platform = process.platform) {
  return platform === 'win32' ? 'nsh.exe' : 'nsh';
}

export function nshRoot() {
  return nshRelease().root;
}

export function nshBinary(release = nshRelease()) {
  return join(release.root, 'bin', nshBinaryName());
}

export function nshAsset(release = nshRelease(), platform = process.platform, arch = process.arch) {
  const held = release.assets[`${platform}-${arch}`];
  if (held === undefined) throw new Error(`[nsh-tool] no pinned NSH ${release.version} build stands for ${platform}-${arch}`);
  return { ...held, url: releaseUrl(release, held.asset) };
}

function releaseUrl(release, asset) {
  return `${RELEASE_ROOT}/${release.version}/${asset}`;
}

function parseVersion(text) {
  const stated = SHIM_SHAPE.exec(String(text ?? ''));
  return stated === null ? null : `v${stated[1]}`;
}

function stamped(binary) {
  const at = `${binary}.version`;
  return existsSync(at) ? parseVersion(readFileSync(at, 'utf8')) : null;
}

function binaryAnswers(binary) {
  try {
    const held = standRun(binary, ['--version'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    return { raw: held.read.trim(), version: parseVersion(held.read) };
  } catch {
    return null;
  }
}

function installedVersion(release) {
  const at = join(release.root, STAMP);
  return existsSync(at) ? parseVersion(readFileSync(at, 'utf8')) : null;
}

function laidComponent(release, runtimeOf) {
  const { directory } = release.components[WEB];
  return WebRuntimeFiles.every((name) => existsSync(join(runtimeOf(release.root), directory, name)));
}

function download(asset, work, environment, release) {
  const archive = join(work, asset);
  standRun('curl', ['--fail', '--location', '--ssl-revoke-best-effort', '--output', archive, releaseUrl(release, asset)], { environment, stdio: 'inherit', windowsHide: true });
  return archive;
}

function carried(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const at = join(to, entry.name);
    if (entry.isDirectory()) {
      carried(join(from, entry.name), at);
      continue;
    }
    if (existsSync(at)) continue;
    try {
      cpSync(join(from, entry.name), at);
    } catch (error) {
      if (error.code !== 'EPERM' && error.code !== 'EBUSY') throw error;
    }
  }
}

function laidComponents(release) {
  return NshRuntimes.every((runtimeOf) => laidComponent(release, runtimeOf));
}

function carryComponent(work, environment, release) {
  const { asset, packed, directory, sha256 } = release.components[WEB];
  const archive = download(asset, work, environment, release);
  settle(archive, sha256);
  const unpacked = join(work, `component-${release.version}`);
  mkdirSync(unpacked, { recursive: true });
  standRun('tar', ['-xf', archive, '-C', unpacked], { environment, stdio: 'inherit', windowsHide: true });
  for (const runtimeOf of NshRuntimes) carried(join(unpacked, packed), join(runtimeOf(release.root), directory));
}

function laidWhere(work) {
  const inside = (at) => existsSync(join(at, 'bin', nshBinaryName()));
  if (inside(work)) return work;
  const direct = join(work, 'nsh');
  if (inside(direct)) return direct;
  for (const entry of readdirSync(work, { withFileTypes: true })) {
    const below = join(work, entry.name, 'nsh');
    if (entry.isDirectory() && inside(below)) return below;
  }
  return direct;
}

function settle(archive, sha256) {
  if (sha256 === undefined) return;
  const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
  if (digest !== sha256) throw new Error(`[nsh-tool] ${archive.split(/[\\/]/).pop()} reads ${digest} and the pinned release reads ${sha256}`);
}

async function fetchRelease(environment, release) {
  const { asset, sha256 } = nshAsset(release);
  const work = bench('nsh');
  try {
    const archive = download(asset, work, environment, release);
    settle(archive, sha256);
    standRun('tar', ['-xf', archive, '-C', work], { environment, stdio: 'inherit', windowsHide: true });
    const unpacked = laidWhere(work);
    if (!existsSync(join(unpacked, 'bin', nshBinaryName()))) throw new Error(`[nsh-tool] ${asset} holds no nsh/bin/${nshBinaryName()}`);
    const root = release.root;
    carried(unpacked, join(root, INSTALL));
    carried(unpacked, root);
    if (process.platform !== 'win32') chmodSync(nshBinary(release), 0o755);
    const answered = binaryAnswers(nshBinary(release));
    if (answered === null || answered.version === null) throw new Error(`[nsh-tool] ${nshBinary(release)} names no version once it stands laid`);
    carryComponent(work, environment, release);
    writeFileSync(join(root, STAMP), `${answered.raw}\n`, 'utf8');
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function fetchNsh(environment) {
  const release = nshRelease();
  const binary = nshBinary(release);
  const answered = binaryAnswers(binary);
  const current =
    answered !== null &&
    (answered.version ?? stamped(binary)) === release.version &&
    installedVersion(release) === release.version &&
    laidComponents(release);
  return current ? Promise.resolve() : fetchRelease(environment, release);
}

export function nshEnvironment(environment) {
  const at = nshRoot();
  const current = environment.PATH ?? environment.Path ?? '';
  const path = [join(at, INSTALL, 'bin'), join(at, 'bin'), current].filter((one) => one !== '').join(process.platform === 'win32' ? ';' : ':');
  return Object.freeze({
    ...environment,
    PATH: path,
    ...(environment.Path !== undefined ? { Path: path } : {}),
    NSH_HOME: at,
  });
}
