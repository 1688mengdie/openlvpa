import { existsSync } from 'node:fs';

export function pnpmEntry(environment, command = 'pnpm') {
  if (environment === undefined) throw new Error("[pnpm-entry] pnpmEntry reads the environment the chain gives it, and this call gave none: the chain states it once and no step of it reads the host");
  const executed = environment.npm_execpath;
  if (typeof executed === 'string' && existsSync(executed)) return executed;
  throw new Error(`[pnpm-entry] the run that started this one carries no ${command} in npm_execpath, so this run names none it can start by node`);
}
