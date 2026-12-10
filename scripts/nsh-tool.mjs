import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SERIES_HOME, declaredProject, writtenPlaceOf } from './absorbed-sources.mjs';
import { bench, chainEnvironment, standRun } from './target-dir.mjs';

export const NSH_ASSETS = {
  'darwin-arm64': { asset: 'nsh-macos-arm64.tar.gz', sha256: '9ecbf28fb7ecca8793c07adda622df5aaed51bf16bdd148c98738750f2f12c55' },
  'darwin-x64': { asset: 'nsh-macos-x86_64.tar.gz', sha256: 'a33ea6be3e9bfbdc15506d17cd7502d9b95a8c6df77be1808e84311c09f59b6d' },
  'linux-x64': { asset: 'nsh-linux-x86_64.tar.gz', sha256: '3c75ac3c33a3e1b589a920e7c13899b412e403387e4882f9ebca5d73a144b076' },
  'linux-arm64': { asset: 'nsh-linux-arm64.tar.gz', sha256: 'abce29ca4316c14785978327860d378a9e44701bb3c91d1468073841166ba63e' },
  'win32-x64': { asset: 'nsh-windows-x86_64.zip', sha256: '8f9f818b5fa36c576adc910689842fe241c919b59fe4fff51d45caacda79d274' },
};

const RELEASE_ROOT = 'https://github.com/longbridge/nsh/releases/download';

function binaryName(platform = process.platform) {
  return platform === 'win32' ? 'nsh.exe' : 'nsh';
}

export function nshRoot() {
  return join(writtenPlaceOf('nsh 落点'), nshVersion());
}

export function nshBinary() {
  return join(nshRoot(), 'bin', binaryName());
}

export function nshAsset(platform = process.platform, arch = process.arch) {
  const held = NSH_ASSETS[`${platform}-${arch}`];
  if (!held) throw new Error(`[nsh-tool] no pinned NSH ${nshVersion()} build stands for ${platform}-${arch}`);
  return { ...held, url: releaseUrl(held.asset) };
}

function releaseUrl(asset) {
  return `${RELEASE_ROOT}/${nshVersion()}/${asset}`;
}

export function nshVersion() {
  const stated = declaredProject(SERIES_HOME, 'nshVersion')?.sync?.nshVersion;
  if (typeof stated !== 'string' || stated === '') {
    throw new Error(
      `[nsh-tool] the project \`${SERIES_HOME}\` states \`sync.nshVersion\` as ${JSON.stringify(stated)}, and the release of the CLI this ` +
        'chain lays is stated in the seed and read here',
    );
  }
  return stated;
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

export async function nsh(environment) {
  await fetchNsh(environment);
  return nshBinary();
}

export function fetchNsh(environment) {
  return fetchRelease(environment);
}

export function nshReleaseEnvironment(environment) {
  const at = nshRoot();
  const binary = join(at, 'bin');
  const current = environment.PATH ?? environment.Path ?? '';
  const path = [binary, current].filter((one) => one !== '').join(process.platform === 'win32' ? ';' : ':');
  return {
    ...chainEnvironment({ PATH: path, ...(environment.Path === undefined ? {} : { Path: path }) }, environment),
    NSH_HOME: at,
    OPENBITFUN_NSH_DIR: at,
  };
}