#!/usr/bin/env node
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { speakRun } from './target-dir.mjs';
import { hostEnvironment } from './build-environment.mjs';
import { absorbedProjects, entranceOf, productRoot } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

export async function runChain(entranceName, host = process.env) {
  const { at, script } = entranceOf(entranceName);
  const environment = hostEnvironment(host);
  const cwd = join(productRoot(), at);
  const spoken = { cwd, environment, stdio: 'inherit', windowsHide: true };
  await compose(absorbedProjects(), environment);
  await speakRun('pnpm', ['--ignore-workspace', 'install'], spoken);
  await speakRun('pnpm', ['--ignore-workspace', 'run', script], spoken);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const entrance = process.argv[2];
  runChain(entrance).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
