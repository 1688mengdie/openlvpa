import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bench, standRun } from './target-dir.mjs';
import { nshRelease } from './absorbed-sources.mjs';

const RELEASE_ROOT = 'https://github.com/longbridge/nsh/releases/download';

const SHIM_SHAPE = /^nsh\s+v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/iu;

const STAMP = 'nsh.version';

const INSTALL = 'install';

export function nshBinaryName(platform = process.platform) {
  return platform === 'win32' ? 'nsh.exe' : 'nsh';
}

export function nshRoot() {
  return nshRelease().root;
}

export function nshBinary() {
  return join(nshRoot(), 'bin', nshBinaryName());
}

export function nshAsset(platform = process.platform, arch = process.arch) {
  const release = nshRelease();
  const held = release.assets[`${platform}-${arch}`];
  if (held === undefined) throw new Error(`[nsh-tool] no pinned NSH ${release.version} build stands for ${platform}-${arch}`);
  return { ...held, url: releaseUrl(held.asset) };
}

function releaseUrl(asset) {
  return `${RELEASE_ROOT}/${nshRelease().version}/${asset}`;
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

function installedVersion() {
  const at = join(nshRoot(), STAMP);
  return existsSync(at) ? parseVersion(readFileSync(at, 'utf8')) : null;
}

function download(asset, work, environment) {
  const archive = join(work, asset);
  standRun('curl', ['--fail', '--location', '--ssl-revoke-best-effort', '--output', archive, releaseUrl(asset)], { environment, stdio: 'inherit', windowsHide: true });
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

async function fetchRelease(environment) {
  const { asset, sha256 } = nshAsset();
  const work = bench('nsh');
  try {
    const archive = download(asset, work, environment);
    settle(archive, sha256);
    standRun('tar', ['-xf', archive, '-C', work], { environment, stdio: 'inherit', windowsHide: true });
    const unpacked = laidWhere(work);
    if (!existsSync(join(unpacked, 'bin', nshBinaryName()))) throw new Error(`[nsh-tool] ${asset} holds no nsh/bin/${nshBinaryName()}`);
    const root = nshRoot();
    carried(unpacked, join(root, INSTALL));
    carried(unpacked, root);
    if (process.platform !== 'win32') chmodSync(nshBinary(), 0o755);
    const answered = binaryAnswers(nshBinary());
    if (answered === null || answered.version === null) throw new Error(`[nsh-tool] ${nshBinary()} names no version once it stands laid`);
    writeFileSync(join(root, STAMP), `${answered.raw}\n`, 'utf8');
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function fetchNsh(environment) {
  const binary = nshBinary();
  const answered = binaryAnswers(binary);
  const current = answered !== null && (answered.version ?? stamped(binary)) === nshRelease().version && installedVersion() === nshRelease().version;
  return current ? Promise.resolve() : fetchRelease(environment);
}

export function nshEnvironment(environment) {
  const at = nshRoot();
  const current = environment.PATH ?? environment.Path ?? '';
  const path = [join(at, 'bin'), current].filter((one) => one !== '').join(process.platform === 'win32' ? ';' : ':');
  const runtime = join(at, INSTALL, 'runtime');
  return Object.freeze({
    ...environment,
    PATH: path,
    ...(environment.Path !== undefined ? { Path: path } : {}),
    NSH_HOME: at,
    ...(existsSync(runtime) ? { NSH_RUNTIME: runtime } : {}),
  });
}
