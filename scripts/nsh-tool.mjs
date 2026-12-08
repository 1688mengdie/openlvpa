import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { nativeCard } from './absorbed-sources.mjs';
import { chainEnvironment, targetPath } from './target-dir.mjs';

export const NSH_VERSION = 'v0.8.1';

export const NSH_ASSETS = {
  'darwin-arm64': { asset: 'nsh-macos-arm64.tar.gz', sha256: '9ecbf28fb7ecca8793c07adda622df5aaed51bf16bdd148c98738750f2f12c55' },
  'darwin-x64': { asset: 'nsh-macos-x86_64.tar.gz', sha256: 'a33ea6be3e9bfbdc15506d17cd7502d9b95a8c6df77be1808e84311c09f59b6d' },
  'linux-x64': { asset: 'nsh-linux-x86_64.tar.gz', sha256: '3c75ac3c33a3e1b589a920e7c13899b412e403387e4882f9ebca5d73a144b076' },
  'linux-arm64': { asset: 'nsh-linux-arm64.tar.gz', sha256: 'abce29ca4316c14785978327860d378a9e44701bb3c91d1468073841166ba63e' },
  'win32-x64': { asset: 'nsh-windows-x86_64.zip', sha256: '8f9f818b5fa36c576adc910689842fe241c919b59fe4fff51d45caacda79d274' },
};

export const NATIVE_CARD = 'src/apps/desktop-nsh/native/Cargo.toml';

const RUNNER_VERSION = /^\s*nsh-[A-Za-z0-9-]+\s*=\s*\{[^}]*\bversion\s*=\s*"=([^"]+)"/;

function binaryName(platform = process.platform) {
  return platform === 'win32' ? 'nsh.exe' : 'nsh';
}

export function nshRoot() {
  return targetPath('nsh', NSH_VERSION);
}

export function nshBinary() {
  return join(nshRoot(), 'bin', binaryName());
}

export function nshAsset(platform = process.platform, arch = process.arch) {
  const held = NSH_ASSETS[`${platform}-${arch}`];
  if (!held) throw new Error(`[nsh-tool] no pinned NSH ${NSH_VERSION} build stands for ${platform}-${arch}`);
  return { ...held, url: `https://github.com/longbridge/nsh/releases/download/${NSH_VERSION}/${held.asset}` };
}

export function readNshVersion(binary) {
  if (!existsSync(binary)) return null;
  const ran = spawnSync(binary, ['--version'], { encoding: 'utf8', windowsHide: true });
  const held = String(ran.stdout ?? '').match(/\bnsh v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/i)?.[1];
  return held === undefined ? null : `v${held}`;
}

export function runnerNshVersion(card) {
  const stated = readFileSync(card, 'utf8')
    .split('\n')
    .map((line) => RUNNER_VERSION.exec(line)?.[1])
    .filter((version) => version !== undefined);
  const distinct = [...new Set(stated)];
  if (distinct.length !== 1) {
    throw new Error(
      `[nsh-tool] ${card} states nsh-* over ${distinct.length === 0 ? 'no version' : distinct.map((one) => `=${one}`).join(' and ')}, and ` +
        'the runner that talks to the dev server is built against one release of the CLI that starts it',
    );
  }
  return `v${distinct[0]}`;
}

async function fetchRelease() {
  const { asset, sha256, url } = nshAsset();
  const work = mkdtempSync(join(tmpdir(), 'lvpa-nsh-'));
  try {
    const archive = join(work, asset);
    const curl = spawnSync('curl', ['--fail', '--location', '--ssl-revoke-best-effort', '--output', archive, url], { stdio: 'inherit', windowsHide: true });
    if (curl.status !== 0) throw new Error(`[nsh-tool] ${url} does not come down (status ${curl.status ?? curl.error?.message})`);
    const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
    if (digest !== sha256) throw new Error(`[nsh-tool] ${asset} reads ${digest} and the pinned release reads ${sha256}`);
    const tar = spawnSync('tar', ['-xf', archive, '-C', work], { stdio: 'inherit', windowsHide: true });
    if (tar.status !== 0) throw new Error(`[nsh-tool] ${asset} does not unpack (status ${tar.status ?? tar.signal})`);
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

export async function nsh() {
  const runner = runnerNshVersion(nativeCard());
  if (runner !== NSH_VERSION) {
    throw new Error(`[nsh-tool] the runner card states ${runner} and this tool pins ${NSH_VERSION}, and one release of the CLI builds the runner it starts`);
  }
  if (readNshVersion(nshBinary()) !== runner) await fetchRelease();
  return nshBinary();
}

export function nshEnvironment(binary) {
  const current = process.env.PATH ?? process.env.Path ?? '';
  const path = [dirname(binary), current].filter((one) => one !== '').join(process.platform === 'win32' ? ';' : ':');
  return chainEnvironment({ PATH: path, ...(process.env.Path === undefined ? {} : { Path: path }) });
}
