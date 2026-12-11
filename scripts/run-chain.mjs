#!/usr/bin/env node
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { speakRun } from './target-dir.mjs';
import { hostEnvironment, chainOf } from './build-environment.mjs';
import { absorbedProjects, mirrorRoot, packageScript, seriesHome } from './absorbed-sources.mjs';
import { compose, dissolve, take } from './sync-upstream.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';

async function spoken(command, args, cwd, environment) {
  return speakRun(command, args, { cwd, environment, stdio: 'inherit', windowsHide: true });
}

function hostRoot() {
  return mirrorRoot(seriesHome());
}

async function pack(environment) {
  const { entry, profile } = packageScript();
  await spoken(process.execPath, [entry, '--profile', profile], dirname(entry), environment);
  return 0;
}

async function dev(environment) {
  await spoken(process.execPath, [pnpmEntry(environment), 'run', 'desktop:dev'], hostRoot(), environment);
  return 0;
}

const TERMINI = new Map([
  ['build', pack],
  ['dev', dev],
]);

async function unfold(environment) {
  const projects = absorbedProjects();
  take(projects, environment);
  await compose(projects, environment);
  dissolve();
  return environment;
}

export async function runChain(entranceName, host = process.env) {
  const terminus = TERMINI.get(entranceName);
  if (terminus === undefined) throw new Error(`[run-chain] the card states no entrance named ${entranceName}, and this run stands still`);
  process.exitCode = await terminus(await unfold(chainOf(hostEnvironment(host))));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runChain(process.argv[2] ?? 'dev').catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
