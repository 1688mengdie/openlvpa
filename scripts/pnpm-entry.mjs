import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const PNPM_ENTRY = join('node_modules', 'pnpm', 'bin', 'pnpm.mjs');

const TOOLS = join('.tools', 'pnpm');

const PACKAGE = 'package.json';

const PACKAGE_MANAGER = 'packageManager';

const CORE_PACK = join('node_modules', 'corepack', 'dist', 'corepack.js');

const COREPACK_LAID = ['corepack', 'v1', 'pnpm'];

const COREPACK_ENTRY = ['node_modules', 'pnpm', 'bin', 'pnpm.cjs'];

export async function pnpmEntry(environment, command = 'pnpm') {
  if (environment === undefined) throw new Error("[pnpm-entry] pnpmEntry reads the environment the chain gives it, and this call gave none: the chain states it once and no step of it reads the host");
  const laid = [...pnpmEntries(environment), corepackEntry()].find((at) => existsSync(at));
  if (laid !== undefined) return laid;
  const declared = declaredPnpm();
  const held = await corepackFetch(declared, command);
  if (held !== null) return held;
  throw new Error(`[pnpm-entry] no installation of ${command} names an entry this run starts by node, and the one this repository states stands at ${declared}`);
}

async function corepackFetch(declared, command) {
  const corepack = await corepackModule();
  const home = process.env.COREPACK_HOME ?? join(dirname(process.execPath), 'corepack');
  const entry = await corepack.prepareCorepack(declared, home, { activate: false });
  if (!entry.startsWith('fs:')) return null;
  const at = join(dirname(fileURLToPath(entry)), ...COREPACK_LAID, ...COREPACK_ENTRY);
  if (!existsSync(at)) {
    throw new Error(`[pnpm-entry] corepack lays ${command}@${declared} and ${at} stands nowhere, so this run names no entry it can start by node`);
  }
  return at;
}

function declaredPnpm() {
  const card = join(REPOSITORY_ROOT, PACKAGE);
  const stated = JSON.parse(readFileSync(card, 'utf8'))?.[PACKAGE_MANAGER];
  const name = /^pnpm@(\d+\.\d+\.\d+)$/u.exec(typeof stated === 'string' ? stated : '')?.[1];
  if (name === undefined) {
    throw new Error(`[pnpm-entry] ${card} states ${PACKAGE_MANAGER} as ${JSON.stringify(stated)}, and the pnpm this repository runs at is the one it states`);
  }
  return name;
}

function corepackModule() {
  const entry = corepackEntry();
  if (entry !== null) return import(pathToFileURL(entry).href);
  return import(['corepack'].join('')).catch(() => null);
}

function corepackEntry() {
  const at = join(dirname(process.execPath), CORE_PACK);
  return existsSync(at) ? at : null;
}

function pnpmEntries(environment) {
  const home = environment.PNPM_HOME ?? environment.pnpm_home;
  const tools = home === undefined ? [] : versionsUnder(join(home, TOOLS));
  const roaming = [environment.APPDATA ?? environment.AppData]
    .filter((directory) => typeof directory === 'string' && directory !== '')
    .map((directory) => join(directory, 'npm', PNPM_ENTRY));
  const stated = [environment.PATH ?? environment.Path ?? '']
    .join(';')
    .split(';')
    .filter((directory) => directory !== '')
    .map((directory) => join(directory, PNPM_ENTRY));
  return [...tools, ...roaming, ...stated];
}

function versionsUnder(tools) {
  try {
    return readdirSync(tools)
      .sort()
      .map((version) => join(tools, version, PNPM_ENTRY));
  } catch {
    return [];
  }
}
