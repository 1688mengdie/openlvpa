import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const PNPM_ENTRY = join('node_modules', 'pnpm', 'bin', 'pnpm.mjs');

const TOOLS = join('.tools', 'pnpm');

export function pnpmEntry(environment, command = 'pnpm') {
  if (environment === undefined) throw new Error("[pnpm-entry] pnpmEntry reads the environment the chain gives it, and this call gave none: the chain states it once and no step of it reads the host");
  const laid = pnpmEntries(environment).find((at) => existsSync(at));
  if (laid !== undefined) return laid;
  throw new Error(`[pnpm-entry] no installation of ${command} lays an entry this run can start by node, so this run names none it can start by node`);
}

function pnpmEntries(environment) {
  const homes = [environment.PNPM_HOME ?? environment.pnpm_home, environment.APPDATA ?? environment.AppData].filter(
    (home) => typeof home === 'string' && home !== '',
  );
  const tools = (environment.PNPM_HOME ?? environment.pnpm_home) === undefined ? [] : versionsUnder(join(environment.PNPM_HOME ?? environment.pnpm_home, TOOLS));
  const stated = [environment.PATH ?? environment.Path ?? ''].join(';').split(';').filter((directory) => directory !== '');
  return [...tools, ...homes.map((home) => join(home, PNPM_ENTRY)), ...stated.map((directory) => join(dirname(directory), PNPM_ENTRY))];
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
