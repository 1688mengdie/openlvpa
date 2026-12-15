#!/usr/bin/env node
import { dirname } from 'node:path';
import { speakRun } from './target-dir.mjs';
import { hostEnvironment } from './build-environment.mjs';
import { absorbedProjects, entranceOf, productRoot } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

export async function runChain(entranceName, extra = [], host = process.env) {
  const { name } = entranceOf(entranceName);
  const inherited = hostEnvironment(host);
  const cargoHome = inherited.CARGO_HOME;
  const environment =
    cargoHome === undefined ? inherited : { ...inherited, USERPROFILE: dirname(cargoHome), HOME: dirname(cargoHome) };
  const cwd = productRoot();
  const spoken = { cwd, environment, stdio: 'inherit', windowsHide: true };
  await compose(absorbedProjects(), environment);
  await speakRun('pnpm', ['install'], spoken);
  await speakRun('pnpm', ['run', 'nsh:install'], spoken);
  await speakRun('pnpm', ['run', name, ...extra], spoken);
}
