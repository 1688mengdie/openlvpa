import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { mirrorRoot, nativeCard, seriesHome } from './absorbed-sources.mjs';
import { bench, chainEnvironment, standRun, targetPath } from './target-dir.mjs';

export const NSH_ASSETS = {
  'darwin-arm64': { asset: 'nsh-macos-arm64.tar.gz', sha256: '9ecbf28fb7ecca8793c07adda622df5aaed51bf16bdd148c98738750f2f12c55' },
  'darwin-x64': { asset: 'nsh-macos-x86_64.tar.gz', sha256: 'a33ea6be3e9bfbdc15506d17cd7502d9b95a8c6df77be1808e84311c09f59b6d' },
  'linux-x64': { asset: 'nsh-linux-x86_64.tar.gz', sha256: '3c75ac3c33a3e1b589a920e7c13899b412e403387e4882f9ebca5d73a144b076' },
  'linux-arm64': { asset: 'nsh-linux-arm64.tar.gz', sha256: 'abce29ca4316c14785978327860d378a9e44701bb3c91d1468073841166ba63e' },
  'win32-x64': { asset: 'nsh-windows-x86_64.zip', sha256: '8f9f818b5fa36c576adc910689842fe241c919b59fe4fff51d45caacda79d274' },
};

const RELEASE_DIGEST = '.sha256';

const RELEASE_ROOT = 'https://github.com/longbridge/nsh/releases/download';

export const NATIVE_CARD = 'src/apps/desktop-nsh/native/Cargo.toml';

const COMPONENT = 'web';

const RUNNER_VERSION = /^\s*nsh-[A-Za-z0-9-]+\s*=\s*\{[^}]*\bversion\s*=\s*"=([^"]+)"/;

function binaryName(platform = process.platform) {
  return platform === 'win32' ? 'nsh.exe' : 'nsh';
}

export function nshRoot() {
  return targetPath('nsh', nshVersion());
}

export function nshHome() {
  return nshRoot();
}

export function nshBinary() {
  return join(nshRoot(), 'bin', binaryName());
}

export function nshAsset(platform = process.platform, arch = process.arch) {
  const held = NSH_ASSETS[`${platform}-${arch}`];
  if (!held) throw new Error(`[nsh-tool] no pinned NSH ${nshVersion()} build stands for ${platform}-${arch}`);
  return { ...held, url: releaseUrl(held.asset) };
}

export function nshRuntime(component) {
  return join(nshHome(), 'runtime', component);
}

function releaseUrl(asset) {
  return `${RELEASE_ROOT}/${nshVersion()}/${asset}`;
}

export function readNshVersion(binary, environment) {
  if (!existsSync(binary)) return null;
  const stated = standRun(binary, ['--version'], { environment, encoding: 'utf8', windowsHide: true }).read;
  const held = stated.match(/\bnsh v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/i)?.[1];
  return held === undefined ? null : `v${held}`;
}

export function nshVersion() {
  const stated = readFileSync(nativeCard(), 'utf8')
    .split('\n')
    .map((line) => RUNNER_VERSION.exec(line)?.[1])
    .filter((version) => version !== undefined);
  const distinct = [...new Set(stated)];
  if (distinct.length !== 1) {
    throw new Error(
      `[nsh-tool] ${nativeCard()} states nsh-* over ${distinct.length === 0 ? 'no version' : distinct.map((one) => `=${one}`).join(' and ')}, and ` +
        'the one release of the CLI this chain lays is the release the runner is built against',
    );
  }
  return `v${distinct[0]}`;
}

function download(asset, work, environment) {
  const archive = join(work, asset);
  standRun('curl', ['--fail', '--location', '--ssl-revoke-best-effort', '--output', archive, releaseUrl(asset)], { environment, stdio: 'inherit', windowsHide: true });
  return archive;
}

async function fetchRelease(environment) {
  const { asset, sha256 } = nshAsset();
  const work = bench('nsh');
  try {
    const archive = download(asset, work, environment);
    const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
    if (digest !== sha256) throw new Error(`[nsh-tool] ${asset} reads ${digest} and the pinned release reads ${sha256}`);
    standRun('tar', ['-xf', archive, '-C', work], { environment, stdio: 'inherit', windowsHide: true });
    const unpacked = join(work, 'nsh');
    if (!existsSync(join(unpacked, 'bin', binaryName()))) throw new Error(`[nsh-tool] ${asset} holds no nsh/bin/${binaryName()}`);
    const root = nshRoot();
    rmSync(root, { recursive: true, force: true });
    mkdirSync(dirname(root), { recursive: true });
    cpSync(unpacked, root, { recursive: true });
    if (process.platform !== 'win32') chmodSync(nshBinary(), 0o755);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function fetchComponent(environment) {
  const asset = `nsh-${COMPONENT}.tar.gz`;
  const work = bench('nsh-component');
  try {
    const stated = readFileSync(download(`${asset}${RELEASE_DIGEST}`, work, environment), 'utf8').trim().match(/^([a-f0-9]{64})/u)?.[1];
    if (stated === undefined) throw new Error(`[nsh-tool] ${asset}${RELEASE_DIGEST} names no digest of ${asset}`);
    const archive = download(asset, work, environment);
    const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
    if (digest !== stated) throw new Error(`[nsh-tool] ${asset} reads ${digest} and the release reads ${stated}`);
    standRun('tar', ['-xf', archive, '-C', work], { environment, stdio: 'inherit', windowsHide: true });
    const unpacked = join(work, 'nsh');
    if (!existsSync(unpacked)) throw new Error(`[nsh-tool] ${asset} holds no nsh runtime directory`);
    const at = nshRuntime(COMPONENT);
    rmSync(at, { recursive: true, force: true });
    mkdirSync(dirname(at), { recursive: true });
    cpSync(unpacked, at, { recursive: true });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export async function nsh(environment) {
  if (readNshVersion(nshBinary(), environment) !== nshVersion()) await fetchRelease(environment);
  for (const component of patchedComponents()) {
    if (!existsSync(nshRuntime(component))) await fetchComponent(environment);
  }
  return nshBinary();
}

function patchedComponents() {
  const card = join(mirrorRoot(seriesHome()), 'scripts', 'nsh-motion-runtime.mjs');
  const held = readFileSync(card, 'utf8').match(/path\.join\(patches,\s*([A-Za-z0-9]+)\s*\+\s*'\.patch'\)/u)?.[1];
  if (held === undefined) throw new Error(`[nsh-tool] ${card} names no runtime patch, and the runtimes this chain lays are the ones its patches are applied to`);
  return [held];
}

export async function nshReleaseEnvironment(environment) {
  await nsh(environment);
  const at = nshHome();
  const binary = join(at, 'bin');
  const current = environment.PATH ?? environment.Path ?? '';
  const path = [binary, current].filter((one) => one !== '').join(process.platform === 'win32' ? ';' : ':');
  return {
    ...chainEnvironment({ PATH: path, ...(environment.Path === undefined ? {} : { Path: path }) }, environment),
    NSH_HOME: at,
    OPENBITFUN_NSH_DIR: at,
    NSH_RUNTIME: join(nshRuntime('web'), 'runtime'),
  };
}