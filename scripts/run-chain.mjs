#!/usr/bin/env node
import { dirname, parse } from 'node:path';
import { speakRun } from './target-dir.mjs';
import { hostEnvironment } from './build-environment.mjs';
import { absorbedProjects, entranceOf, productRoot } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

function laidHome(cargoHome) {
  if (cargoHome === undefined) return null;
  const root = parse(cargoHome);
  const profile = dirname(cargoHome);
  return { USERPROFILE: profile, HOME: profile, HOMEDRIVE: root.root, HOMEPATH: root.dir.slice(root.root.length) };
}

export async function runChain(entranceName, extra = [], host = process.env) {
  const { name } = entranceOf(entranceName);
  const inherited = hostEnvironment(host);
  const home = laidHome(inherited.CARGO_HOME);
  const environment = home === null ? inherited : { ...inherited, ...home };
  const cwd = productRoot();
  const spoken = { cwd, environment, stdio: 'inherit', windowsHide: true };
  await compose(absorbedProjects(), environment);
  await speakRun('pnpm', ['install'], spoken);
  await speakRun('pnpm', ['run', 'nsh:install'], spoken);
  await speakRun('pnpm', ['run', name, ...extra], spoken);
}
