import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { nativeCard } from './absorbed-sources.mjs';
import { targetPath } from './target-dir.mjs';

export const NSH_VERSION = 'v0.8.0';

export const NSH_ASSETS = {
  'darwin-arm64': { asset: 'nsh-macos-arm64.tar.gz', sha256: 'b1e2c66a6bc33ccfc46d32fddf1ff7c28afa4cb77634524b5e614a0cbb6d2dd9' },
  'darwin-x64': { asset: 'nsh-macos-x86_64.tar.gz', sha256: '3389b7a3ac5da147394370837928f2ce24ce5e2359230693af1368c719231587' },
  'linux-x64': { asset: 'nsh-linux-x86_64.tar.gz', sha256: 'fe6790b05448eae72c31638d998022c11053e5eeca8d01f3a846088e8d266f8c' },
  'linux-arm64': { asset: 'nsh-linux-arm64.tar.gz', sha256: '29f26339e41945a3b968b934db8cdfec41eb263d0f4a0d19e406423fcbe59160' },
  'win32-x64': { asset: 'nsh-windows-x86_64.zip', sha256: 'fb6fcd2b3822572dfbfe55170c3b1013b41209948bc19a164e53e102bd5d5761' },
};

export const NATIVE_CARD = '.lvpa/mirror/openbitfun/src/apps/desktop-nsh/native/Cargo.toml';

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

export function runnerNshVersion(card = nativeCard()) {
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
    const response = await fetch(url, { redirect: 'follow' });
    if (!response.ok) throw new Error(`[nsh-tool] ${url} answers ${response.status}`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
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
  const runner = runnerNshVersion();
  if (runner !== NSH_VERSION) {
    throw new Error(`[nsh-tool] the runner card states ${runner} and this tool pins ${NSH_VERSION}, and one release of the CLI builds the runner it starts`);
  }
  if (readNshVersion(nshBinary()) !== runner) await fetchRelease();
  const held = readNshVersion(nshBinary());
  if (held !== runner) throw new Error(`[nsh-tool] ${nshBinary()} answers ${held ?? 'no version'} and the runner card states ${runner}`);
  return nshBinary();
}

export function nshEnvironment(binary) {
  const current = process.env.PATH ?? process.env.Path ?? '';
  const path = [dirname(binary), current].filter((one) => one !== '').join(process.platform === 'win32' ? ';' : ':');
  return { ...process.env, PATH: path, ...(process.env.Path === undefined ? {} : { Path: path }) };
}
