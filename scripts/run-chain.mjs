#!/usr/bin/env node
import { cpSync, rmSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { speakRun } from './target-dir.mjs';
import { hostEnvironment } from './build-environment.mjs';
import { absorbedProjects, entranceOf, productRoot } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

const INTERPRETER = process.platform === 'win32' ? 'python.exe' : 'bin/python3';

/** The directory the interpreter of a carried tree stands in: the one the tree that carries it answers its own server with. */
function interpreterIn(tree) {
  return dirname(join(tree, ...INTERPRETER.split('/')));
}

export async function runChain(entranceName, host = process.env) {
  const { at, script } = entranceOf(entranceName);
  const environment = hostEnvironment(host);
  const cwd = join(productRoot(), at);
  const spoken = { cwd, environment, stdio: 'inherit', windowsHide: true };
  const built = compose(absorbedProjects(), environment);
  const server = `${join(built.payload, 'app')}-served`;
  cpSync(join(built.payload, 'app'), server, { recursive: true });
  const reach = { PATH: [interpreterIn(join(built.payload, 'python', 'current')), environment.PATH].join(delimiter) };
  try {
    await speakRun('pnpm', ['install'], spoken);
    await speakRun('pnpm', ['run', script], { ...spoken, environment: { ...environment, ...reach } });
  } finally {
    rmSync(server, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const entrance = process.argv[2];
  runChain(entrance).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
