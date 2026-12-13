#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { frontendProduct, mirrorRoot, productRoot, segmentsOf } from './absorbed-sources.mjs';

const UV_RELEASE = 'https://github.com/astral-sh/uv/releases/download/0.9.9';
const CHROME_RELEASE = 'https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.59';
const FONTS_URL = 'https://github.com/liberationfonts/liberation-fonts/files/7261482/liberation-fonts-ttf-2.1.5.tar.gz';
const PYTHON = /^cpython-3\.(\d+)\.(\d+)-([a-z0-9_]+)-([a-z0-9_]+)-([a-z0-9_]+)$/u;
const TARGETS = {
  'win32-x64': { uv: 'x86_64-pc-windows-msvc.zip', chrome: 'win64/chrome-win64.zip', os: 'windows', arch: 'x86_64', libc: 'none', lib: 'Lib', executable: 'python.exe' },
  'win32-arm64': { uv: 'aarch64-pc-windows-msvc.zip', chrome: 'win64/chrome-win64.zip', os: 'windows', arch: 'aarch64', libc: 'none', lib: 'Lib', executable: 'python.exe' },
  'win32-ia32': { uv: 'i686-pc-windows-msvc.zip', chrome: 'win32/chrome-win32.zip', os: 'windows', arch: 'x86', libc: 'none', lib: 'Lib', executable: 'python.exe' },
  'linux-x64': { uv: 'x86_64-unknown-linux-gnu.tar.gz', chrome: 'linux64/chrome-linux64.zip', os: 'linux', arch: 'x86_64', libc: 'gnu', lib: 'lib', executable: 'bin/python3' },
  'linux-arm64': { uv: 'aarch64-unknown-linux-gnu.tar.gz', chrome: 'linux-arm64/chrome-linux-arm64.zip', os: 'linux', arch: 'aarch64', libc: 'gnu', lib: 'lib', executable: 'bin/python3' },
  'linux-ia32': { uv: 'i686-unknown-linux-gnu.tar.gz', chrome: 'linux64/chrome-linux64.zip', os: 'linux', arch: 'x86', libc: 'gnu', lib: 'lib', executable: 'bin/python3' },
  'linux-arm': { uv: 'armv7-unknown-linux-gnueabihf.tar.gz', chrome: 'linux64/chrome-linux64.zip', os: 'linux', arch: 'armv7', libc: 'gnueabihf', lib: 'lib', executable: 'bin/python3' },
  'darwin-x64': { uv: 'x86_64-apple-darwin.tar.gz', chrome: 'mac-x64/chrome-mac-x64.zip', os: 'macos', arch: 'x86_64', libc: 'none', lib: 'lib', executable: 'bin/python3' },
  'darwin-arm64': { uv: 'aarch64-apple-darwin.tar.gz', chrome: 'mac-arm64/chrome-mac-arm64.zip', os: 'macos', arch: 'aarch64', libc: 'none', lib: 'lib', executable: 'bin/python3' },
};
const UV_SHA256 = {
  'x86_64-pc-windows-msvc.zip': 'b1c5d78c5cb6804e556e07eeafbcdea7378107c2bd5c342dea0cdc05a607d8e5',
  'aarch64-pc-windows-msvc.zip': '517a34f4e609f1ae4920f3a31280427244927d713e0451e21ceb102eb59450d2',
  'i686-pc-windows-msvc.zip': '724c82034a49f7e859de83382d18b38ec830730446996ccc92ddf65d8d1073e7',
  'x86_64-unknown-linux-gnu.tar.gz': '9ec303873e00deed44d1b2b52b85ab7aa55d849588d7242298748390eaea07ef',
  'aarch64-unknown-linux-gnu.tar.gz': '35cbad89f226a06cd8b295f946e7083e15cd6fa058e09c2e02bb388be39a8fe4',
  'i686-unknown-linux-gnu.tar.gz': '892e4fd9ee89a1e04ec3608a341e635f4ff5fc6278d0e0be817d1a8df2b29683',
  'armv7-unknown-linux-gnueabihf.tar.gz': '0390a683afc68c10c3cef45d80678015c6d097260a612ab6bca006ec68f75918',
  'x86_64-apple-darwin.tar.gz': '8a755971dbf0b394cb61607c3d21e81affd62a22cfd306351eb518be7a3f0a89',
  'aarch64-apple-darwin.tar.gz': '737e1c2c4f97577aa7764141846e27de915eebb3b2a0f467451089a64824d2f7',
};
const UV_ENVIRONMENT = ['SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'PATH', 'PATHEXT', 'LANG', 'TZ', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'ALL_PROXY'];

function nativeTarget() {
  const architecture = { x64: 'x64', arm64: 'arm64', ia32: 'ia32', arm: 'arm' }[process.arch];
  if (process.platform === 'linux') {
    if (architecture === undefined) throw new Error(`[openalgo-payload] unsupported host architecture ${process.arch}`);
    const libc = linuxLibc();
    if (libc === 'musl') throw new Error(`[openalgo-payload] the pinned publisher assets do not cover Linux musl/${architecture}`);
    return TARGETS[`linux-${architecture}`];
  }
  const target = TARGETS[`${process.platform}-${architecture}`];
  if (target === undefined) throw new Error(`[openalgo-payload] unsupported native target ${process.platform}/${process.arch}`);
  return target;
}

function linuxLibc() {
  for (const file of ['/bin/sh', '/usr/bin/env', '/bin/dash', '/bin/ls']) {
    if (!existsSync(file)) continue;
    if (existsSync('/lib/ld-musl-x86_64.so.1') || existsSync('/lib/ld-musl-aarch64.so.1')) return 'musl';
    const binary = readFileSync(realpathSync(file));
    const interpreter = binary.subarray(0, binary.indexOf(0)).toString('utf8');
    if (/ld-musl-/u.test(interpreter)) return 'musl';
    if (/ld-linux-/u.test(interpreter)) return 'gnu';
  }
  throw new Error('[openalgo-payload] the host Linux libc cannot be determined');
}

function environmentOf(environment, work) {
  const isolated = {};
  for (const name of UV_ENVIRONMENT) {
    const value = environment[name] ?? environment[name.toUpperCase()] ?? environment[name.toLowerCase()];
    if (value !== undefined) isolated[name] = value;
  }
  return { ...isolated, UV_CACHE_DIR: join(work, 'cache'), UV_PYTHON_INSTALL_DIR: join(work, 'python'), UV_PYTHON_BIN_DIR: join(work, 'bin'), UV_PYTHON_DOWNLOADS: 'manual', UV_PYTHON_INSTALL_BIN: '0', UV_PYTHON_INSTALL_REGISTRY: '0', PYTHONNOUSERSITE: '1' };
}

function command(file, args, work, environment) {
  const result = spawnSync(file, args, { cwd: work, env: environment, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, windowsHide: true });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`[openalgo-payload] ${file} failed: ${result.stderr}`);
  return result.stdout;
}

function download(url, file, sha256) {
  const result = spawnSync('curl', ['--fail', '--silent', '--show-error', '--location', '--retry', '3', '--output', file, url], { encoding: 'utf8', windowsHide: true });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`[openalgo-payload] ${url} failed: ${result.stderr}`);
  if (sha256 !== undefined && createHash('sha256').update(readFileSync(file)).digest('hex') !== sha256) throw new Error(`[openalgo-payload] publisher SHA-256 mismatch for ${url}`);
}

function gunzip(bytes) {
  const output = [];
  let remaining = bytes;
  while (remaining.length > 0) {
    if (remaining.length < 18 || remaining[0] !== 0x1f || remaining[1] !== 0x8b) throw new Error('[openalgo-payload] invalid gzip archive');
    const flags = remaining[3];
    let at = 10;
    if ((flags & 4) !== 0) at += 2 + remaining.readUInt16LE(at);
    for (const flag of [8, 16]) {
      if ((flags & flag) !== 0) {
        while (remaining[at++] !== 0) {
          if (at >= remaining.length) throw new Error('[openalgo-payload] truncated gzip header');
        }
      }
    }
    const body = inflateRawSync(remaining.subarray(at));
    const trailer = remaining.length - 8;
    if (remaining.readUInt32LE(trailer) !== (body.length >>> 0)) throw new Error('[openalgo-payload] gzip size mismatch');
    output.push(body);
    remaining = remaining.subarray(trailer + 8);
  }
  return Buffer.concat(output);
}

function archive(file) {
  const bytes = readFileSync(file);
  if (file.endsWith('.zip')) return zip(bytes);
  return tar(gunzip(bytes));
}

function tar(bytes) {
  const files = [];
  for (let at = 0; at + 512 <= bytes.length;) {
    const header = bytes.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) break;
    const text = (start, length) => header.subarray(start, start + length).toString('utf8').replace(/\0.*$/su, '');
    const size = parseInt(text(124, 12).trim() || '0', 8);
    if (!Number.isSafeInteger(size) || size < 0) throw new Error('[openalgo-payload] invalid tar size');
    const type = String.fromCharCode(header[156]);
    at += 512;
    const data = bytes.subarray(at, at + size);
    at += Math.ceil(size / 512) * 512;
    const prefix = text(345, 155);
    const name = prefix === '' ? text(0, 100) : `${prefix}/${text(0, 100)}`;
    if (type === '5') files.push({ name });
    else if (type === '0' || type === '\0') files.push({ name, data, mode: parseInt(text(100, 8).trim() || '0', 8) });
    else if (type !== '3' && type !== '4' && type !== '6' && type !== '7') throw new Error(`[openalgo-payload] unsupported tar member ${type}`);
  }
  return files;
}

function zip(bytes) {
  let end = bytes.length - 22;
  while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('[openalgo-payload] invalid zip archive');
  let at = bytes.readUInt32LE(end + 16);
  const files = [];
  for (let index = 0; index < bytes.readUInt16LE(end + 10); index += 1) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) throw new Error('[openalgo-payload] invalid zip directory');
    const method = bytes.readUInt16LE(at + 10);
    if (method !== 0 && method !== 8) throw new Error('[openalgo-payload] unsupported zip compression');
    const compressed = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28);
    const extraLength = bytes.readUInt16LE(at + 30);
    const commentLength = bytes.readUInt16LE(at + 32);
    const name = bytes.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    const local = bytes.readUInt32LE(at + 42);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = method === 0 ? bytes.subarray(start, start + compressed) : inflateRawSync(bytes.subarray(start, start + compressed));
    if (data.length !== bytes.readUInt32LE(at + 24)) throw new Error('[openalgo-payload] zip size mismatch');
    files.push({ name, data, mode: 0o755 });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

function destination(root, name) {
  const parts = segmentsOf(name);
  if (parts.length === 0 || parts.includes('..')) throw new Error(`[openalgo-payload] invalid archive member ${name}`);
  const file = resolve(root, ...parts);
  const from = relative(root, file);
  if (from === '..' || from.startsWith(`..${sep}`)) throw new Error(`[openalgo-payload] archive member ${name} leaves its root`);
  return file;
}

function extract(file, root) {
  for (const member of archive(file)) {
    const at = destination(root, member.name);
    if (member.data === undefined) mkdirSync(at, { recursive: true });
    else {
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, member.data);
      chmodSync(at, member.mode);
    }
  }
}

function copyTree(source, target) {
  cpSync(source, target, { recursive: true, dereference: true });
  const pending = [source];
  for (let index = 0; index < pending.length; index += 1) {
    for (const member of readdirSync(pending[index], { withFileTypes: true })) {
      const from = join(pending[index], member.name);
      const to = join(target, relative(source, from));
      if (member.isDirectory()) pending.push(from);
      else chmodSync(to, statSync(from).mode);
    }
  }
}

function uvBinary(work, target) {
  const file = join(work, target.uv);
  download(`${UV_RELEASE}/${target.uv}`, file, UV_SHA256[target.uv]);
  const root = join(work, 'uv');
  extract(file, root);
  const binary = process.platform === 'win32' ? join(root, 'uv.exe') : join(root, 'uv');
  if (!existsSync(binary)) throw new Error('[openalgo-payload] pinned uv archive carries no executable');
  chmodSync(binary, 0o755);
  return binary;
}

function selectPython(uv, work, target, environment) {
  const listed = JSON.parse(command(uv, ['--no-config', 'python', 'list', '--all-versions', '--only-downloads', '--output-format', 'json', 'cpython>=3.12'], work, environment));
  const candidates = [];
  for (const entry of listed) {
    const match = PYTHON.exec(entry.key);
    if (match === null || match[3] !== target.os || match[4] !== target.arch || match[5] !== target.libc) continue;
    candidates.push({ key: entry.key, version: [3, Number(match[1]), Number(match[2])] });
  }
  candidates.sort((left, right) => right.version[1] - left.version[1] || right.version[2] - left.version[2]);
  if (candidates.length === 0) throw new Error(`[openalgo-payload] no stable host CPython matches ${target.os}/${target.arch}/${target.libc}`);
  return candidates[0].key;
}

function installPython(uv, work, payload, target, environment) {
  const key = selectPython(uv, work, target, environment);
  const staging = join(work, 'python');
  command(uv, ['--no-config', 'python', 'install', '--install-dir', staging, '--no-bin', '--no-registry', '--reinstall', key], work, environment);
  const installed = join(staging, key);
  const root = existsSync(join(installed, 'install')) ? join(installed, 'install') : installed;
  const prefix = join(payload, 'prefix');
  copyTree(root, prefix);
  return join(prefix, target.executable);
}

function browser(work, payload, target) {
  const file = join(work, 'chrome.zip');
  download(`${CHROME_RELEASE}/${target.chrome}`, file);
  const root = join(payload, 'browser');
  const members = archive(file);
  for (const member of members) {
    if (member.data === undefined) {
      mkdirSync(destination(root, member.name), { recursive: true });
      continue;
    }
    const at = destination(root, member.name);
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, member.data);
    chmodSync(at, member.mode);
  }
}

export async function buildOpenAlgoPayload(project, environment) {
  const payload = resolve(productRoot(), 'openalgo-payload');
  rmSync(payload, { recursive: true, force: true });
  mkdirSync(payload, { recursive: true });
  const source = mirrorRoot(project);
  const backend = project.sync.backend;
  for (const key of ['entry', 'requirements', 'served']) {
    if (typeof backend?.[key] !== 'string' || backend[key].length === 0) throw new Error(`[openalgo-payload] project.sync.backend.${key} is required`);
  }
  const served = join(source, ...segmentsOf(backend.served));
  const requirements = join(source, ...segmentsOf(backend.requirements));
  const entry = join(payload, 'app', ...segmentsOf(backend.entry));
  if (!existsSync(entry)) throw new Error(`[openalgo-payload] ${entry} is absent from the served root`);
  copyTree(served, join(payload, 'app'));
  copyTree(frontendProduct(project).artifact, join(payload, 'app', 'frontend', 'dist'));
  const work = mkdtempSync(join(tmpdir(), 'openalgo-payload-'));
  try {
    const target = nativeTarget();
    const uv = uvBinary(work, target);
    const uvEnvironment = environmentOf(environment, work);
    const interpreter = installPython(uv, work, payload, target, uvEnvironment);
    rmSync(join(payload, 'prefix', target.lib, 'EXTERNALLY-MANAGED'), { force: true });
    command(uv, ['--no-config', '--no-python-downloads', 'pip', 'install', '--system', '--python', interpreter, '--link-mode', 'copy', '-r', requirements], work, uvEnvironment);
    browser(work, payload, target);
    copyFileSync(requirements, join(payload, 'requirements.txt'));
    const fonts = join(work, 'fonts.tar.gz');
    download(FONTS_URL, fonts);
    extract(fonts, join(payload, 'browser'));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return payload;
}
