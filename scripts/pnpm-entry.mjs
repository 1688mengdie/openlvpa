import { existsSync, readFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';

const LAID = process.platform === 'win32' ? ['', '.cmd', '.exe'] : [''];

function launcher(directory, command) {
  for (const extension of LAID) {
    const at = join(directory, `${command}${extension}`);
    if (existsSync(at)) return at;
  }
  return null;
}

function installation(command, environment) {
  for (const directory of (environment.PATH ?? environment.Path ?? '').split(delimiter)) {
    const at = directory === '' ? null : launcher(directory, command);
    if (at === null) continue;
    const below = join(dirname(at), 'node_modules');
    if (existsSync(join(below, command, 'package.json'))) return join(below, command);
  }
  throw new Error(`[pnpm-entry] PATH states no ${command} beside the node_modules it stands installed in, so this run names none it can start by node`);
}

export function pnpmEntry(environment, command = 'pnpm') {
  if (environment === undefined) throw new Error("[pnpm-entry] pnpmEntry reads the environment the chain gives it, and this call gave none: the chain states it once and no step of it reads the host");
  const root = installation(command, environment);
  const card = readFileSync(join(root, 'package.json'), 'utf8');
  const main = /"main"\s*:\s*"([^"]+)"/u.exec(card)?.[1];
  if (main === undefined) throw new Error(`[pnpm-entry] ${join(root, 'package.json')} states no main, so this run names no file node starts for ${command}`);
  const at = join(root, ...main.split('/'));
  if (!existsSync(at)) throw new Error(`[pnpm-entry] ${at} stands named by ${join(root, 'package.json')} and is not there, so this run stands still`);
  return at;
}
