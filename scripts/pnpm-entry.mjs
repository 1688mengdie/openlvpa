import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PNPM_ENTRY = join('node_modules', 'pnpm', 'bin', 'pnpm.mjs');

const TOOLS = join('.tools', 'pnpm');

export function pnpmEntry(environment, command = 'pnpm') {
  if (environment === undefined) throw new Error("[pnpm-entry] pnpmEntry reads the environment the chain gives it, and this call gave none: the chain states it once and no step of it reads the host");
  const laid = pnpmEntries(environment).find((at) => existsSync(at));
  if (laid !== undefined) return laid;
  throw new Error(`[pnpm-entry] no installation of ${command} lays an entry this run can start by node, so this run names none it can start by node`);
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
