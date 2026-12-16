#!/usr/bin/env node
import { speakRun } from './target-dir.mjs';
import { absorbedProjects, entranceOf, productRoot } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

export async function runChain(entranceName, extra = [], host = process.env) {
  const { name } = entranceOf(entranceName);
  const environment = Object.freeze({ ...host });
  const spoken = { cwd: productRoot(), environment, stdio: 'inherit', windowsHide: true };
  await compose(absorbedProjects(), environment);
  await speakRun('pnpm', ['install'], spoken);
  await speakRun('pnpm', ['run', 'nsh:install', '--', '--with-web'], spoken);
  await speakRun('pnpm', ['run', name, ...extra], spoken);
}

await runChain(process.argv[2], process.argv.slice(3));
