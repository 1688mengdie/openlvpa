#!/usr/bin/env node
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { absorbedProjects, packageScript } from './absorbed-sources.mjs';
import { desktopDev } from './desktop-dev.mjs';
import { speakRun } from './target-dir.mjs';
import { hostEnvironment, ownEnvironment } from './build-environment.mjs';
import { compose, dissolve, fetchNshStep, take } from './sync-upstream.mjs';

const STANDSTILL = 'this run stands still';

function noStep(what) {
  return new Error(`[run-chain] ${what}: ${STANDSTILL}`);
}

function say(what) {
  process.stdout.write(`[run-chain] ${what}\n`);
}

function spoken(command, args, cwd, environment) {
  return speakRun(command, args, { cwd, environment, stdio: 'inherit', windowsHide: true });
}

async function pack(environment) {
  const { entry, profile } = packageScript();
  await spoken(process.execPath, [entry, '--profile', profile], dirname(dirname(entry)), environment);
  return 0;
}

function fromMirror(environment) {
  return desktopDev(environment);
}

const TERMINI = new Map([
  ['build', pack],
  ['dev', fromMirror],
]);

function terminusOf(name) {
  const held = TERMINI.get(name);
  if (held === undefined) throw noStep(`the card states no entrance named ${name}`);
  return held;
}

async function unfold(environment) {
  const projects = absorbedProjects();
  take(projects, environment);
  const laid = fetchNshStep(environment);
  await compose(projects, laid);
  dissolve();
  return laid;
}

export async function runChain(entranceName, host = process.env) {
  process.exitCode = await terminusOf(entranceName)(await unfold(ownEnvironment(hostEnvironment(host))));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runChain(process.argv[2] ?? 'dev').catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
