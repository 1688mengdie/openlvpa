#!/usr/bin/env node
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERIES_HOME, absorbedProjects, installStepFileOf, mirrorRoot, seriesHome } from './absorbed-sources.mjs';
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

const PROFILE = 'release';

const PACKAGING = 'desktop-nsh-package.mjs';

const OUTPUT_DIRECTORY = ['target', 'desktop-nsh'];

const INSTALLER_LINE = /^installer (.+)$/u;

function packaging() {
  return installStepFileOf(SERIES_HOME, `scripts/${PACKAGING}`);
}

async function pack(environment) {
  const settled = await spoken(process.execPath, [packaging(), '--profile', PROFILE], dirname(dirname(packaging())), environment);
  const written = settled.read.split(/\r?\n/u).map((line) => INSTALLER_LINE.exec(line.trim())?.[1]).filter((at) => at !== undefined);
  if (written.length !== 1) {
    throw noStep(`the packaging step states ${written.length} installation(s) and a run reads one, so no installation lands here`);
  }
  const at = join(mirrorRoot(seriesHome()), ...OUTPUT_DIRECTORY, ...written[0].split(/[\\/]/u).filter((part) => part !== ''));
  say(`build: ${at} is the installation the packaging step lays here`);
  return at;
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
  return terminusOf(entranceName)(await unfold(ownEnvironment(hostEnvironment(host))));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runChain(process.argv[2] ?? 'dev').catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
