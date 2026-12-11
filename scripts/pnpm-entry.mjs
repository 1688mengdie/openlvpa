import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPOSITORY_ROOT, onPath, standRun } from './target-dir.mjs';
import { targetPath } from './absorbed-sources.mjs';

const PNPM_ENTRY = join('node_modules', 'pnpm', 'bin', 'pnpm.mjs');

const TOOLS = join('.tools', 'pnpm');

const PACKAGE = 'package.json';

const PACKAGE_MANAGER = 'packageManager';

const REGISTRY = 'https://registry.npmjs.org';

const TARBALL = 'pnpm.tgz';

const DIGEST = 'sha512-';

/** The pnpm this chain runs at, off the one field that states it: the tarball the registry serves for that version, laid under the working root. */
export function pnpmEntry(environment) {
  if (environment === undefined) throw new Error("[pnpm-entry] pnpmEntry reads the environment the chain gives it, and this call gave none: the chain states it once and no step of it reads the host");
  const { version, integrity } = declaredPnpm(environment);
  const root = join(targetPath(TOOLS), version);
  if (!existsSync(join(root, PNPM_ENTRY))) layPnpm(root, version, integrity, environment);
  return join(root, PNPM_ENTRY);
}

function declaredPnpm(environment) {
  const card = join(REPOSITORY_ROOT, PACKAGE);
  const stated = JSON.parse(readFileSync(card, 'utf8'))?.[PACKAGE_MANAGER];
  const version = /^pnpm@(\d+\.\d+\.\d+)$/u.exec(typeof stated === 'string' ? stated : '')?.[1];
  if (version === undefined) {
    throw new Error(`[pnpm-entry] ${card} states ${PACKAGE_MANAGER} as ${JSON.stringify(stated)}, and the pnpm this chain runs at is the one it states`);
  }
  const integrity = JSON.parse(fetch(`${REGISTRY}/pnpm/${version}`, environment).toString('utf8'))?.dist?.integrity;
  if (typeof integrity !== 'string' || integrity === '') {
    throw new Error(`[pnpm-entry] ${REGISTRY}/pnpm/${version} states no \`dist.integrity\`, and the tarball this chain unpacks is the one that checksum states`);
  }
  return { version, integrity };
}

function layPnpm(root, version, integrity, environment) {
  mkdirSync(root, { recursive: true });
  const tarball = join(root, TARBALL);
  try {
    writeFileSync(tarball, fetch(`${REGISTRY}/pnpm/-/pnpm-${version}.tgz`, environment));
    const held = `${DIGEST}${createHash('sha512').update(readFileSync(tarball)).digest('base64')}`;
    if (held !== integrity) {
      throw new Error(`[pnpm-entry] the tarball ${REGISTRY} serves for pnpm@${version} reads ${held} and the registry states ${integrity}, so this chain unpacks none of it`);
    }
    standRun(onPath('tar', environment), ['-xzf', tarball, '-C', root, '--strip-components=1'], { cwd: root, environment });
  } finally {
    rmSync(tarball, { force: true });
  }
  if (!existsSync(join(root, PNPM_ENTRY))) {
    throw new Error(`[pnpm-entry] pnpm@${version} unpacks into ${root} and ${join(root, PNPM_ENTRY)} stands nowhere, so this chain names no entry it starts by node`);
  }
}

function fetch(address, environment) {
  const curl = onPath('curl', environment);
  if (existsSync(curl)) {
    const held = standRun(curl, ['-fsSL', address], { cwd: REPOSITORY_ROOT, environment, encoding: 'buffer' }).read;
    return Buffer.isBuffer(held) ? held : Buffer.from(String(held));
  }
  throw new Error(`[pnpm-entry] ${address} stands unfetched: the host this chain reads lays curl nowhere, so the one pnpm this chain runs at stands nowhere either`);
}
