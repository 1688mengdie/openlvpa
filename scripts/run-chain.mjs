#!/usr/bin/env node
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { speakRun } from './target-dir.mjs';
import { absorbedProjects, entranceOf, productRoot } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

const PACKER = 'desktop:build';

export async function runChain(entranceName, extra = [], host = process.env) {
  const { name } = entranceOf(entranceName);
  const environment = Object.freeze({ ...host });
  const spoken = { cwd: productRoot(), environment, stdio: 'inherit', windowsHide: true };
  await compose(absorbedProjects(), environment);
  await speakRun('pnpm', ['install'], spoken);
  await speakRun('pnpm', ['run', 'nsh:install', '--', '--with-web'], spoken);
  if (name === PACKER && process.platform === 'win32') {
    const held = await import(pathToFileURL(join(spoken.cwd, 'scripts', 'windows-installer.mjs')).href);
    if (held.findIscc({ env: environment }) === null) {
      throw new Error('[target-dir] desktop:build finds no Inno Setup 6 ISCC.exe');
    }
  }
  await speakRun('pnpm', ['run', name, ...extra], spoken);
}

await runChain(process.argv[2], process.argv.slice(3));
