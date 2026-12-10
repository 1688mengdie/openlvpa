#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, SERIES_HOME, installStepFileOf, mirrorRoot, seriesHome } from './absorbed-sources.mjs';
import { desktopDev } from './desktop-dev.mjs';
import { speakRun } from './target-dir.mjs';
import { ownEnvironment } from './build-environment.mjs';
import { nshReleaseEnvironment } from './nsh-tool.mjs';
import { readJsonText } from './toml-lines.mjs';
import { STEP_COUNT, STEPS, hostEnvironment, runStep } from './sync-upstream.mjs';

export { REPO_ROOT };

const SHAPE = new URL('../crates/wiring/shape/chain.json', import.meta.url);

function shape() {
  return readJsonText(readFileSync(SHAPE, 'utf8'), fileURLToPath(SHAPE));
}

const STANDSTILL = 'this run stands still';

function noStep(what) {
  return new Error(`[run-chain] ${what}: ${STANDSTILL}`);
}

function readShape() {
  const held = shape();
  const RECIPES = recipesFromCard(held);
  const steps = held.steps ?? [];
  const entrances = held.entrances ?? [];
  const stepNames = new Set();
  for (const { name } of steps) {
    if (stepNames.has(name)) throw noStep(`the card states the step named ${name} twice`);
    stepNames.add(name);
  }
  for (const { name, after } of steps) {
    if (after !== null && !stepNames.has(after)) throw noStep(`the card stands the step named ${name} after ${after}, which it does not state`);
  }
  const written = new Map();
  for (const { name, writes } of steps) {
    for (const product of writes ?? []) {
      if (written.has(product)) throw noStep(`the card states ${product} written by ${written.get(product)} and by ${name}, and a product stands written once`);
      written.set(product, name);
    }
  }
  const below = (name) => {
    const seen = [];
    for (let at = steps.find((step) => step.name === name)?.after ?? null; at !== null; at = steps.find((step) => step.name === at)?.after ?? null) {
      if (seen.includes(at)) throw noStep(`the card closes the steps below ${name} into a cycle at ${at}`);
      seen.unshift(at);
    }
    return seen;
  };
  const names = new Set([...stepNames, ...entrances.flatMap(({ unfold, terminus }) => [unfold, terminus])]);
  for (const { name, unfold } of entrances) {
    if (!stepNames.has(unfold)) throw noStep(`the card states the entrance ${name} unfolding at ${unfold}, which it does not state as a step`);
  }
  for (const { name, terminus } of entrances) {
    if (!TERMINUS.has(terminus)) throw noStep(`the card states the entrance ${name} ending at ${terminus}, and no behaviour of run-chain stands under that terminus`);
  }
  if (steps.length !== STEP_COUNT) {
    throw noStep(`the card states ${steps.length} steps and sync-upstream stands ${STEP_COUNT} step(s) long, and one card states one step for each`);
  }
  const unrecipe = [...names].filter((name) => RECIPES.get(name) === undefined);
  if (unrecipe.length !== 0) throw noStep(`no recipe stands under the node named ${unrecipe.join(', ')}`);
  const unfound = [...RECIPES.keys()].filter((name) => !names.has(name));
  if (unfound.length !== 0) throw noStep(`a recipe stands under no node of the card: ${unfound.join(', ')}`);
  const unstepped = [...STEPS.keys()].filter((name) => !stepNames.has(name));
  if (unstepped.length !== 0) throw noStep(`a step of sync-upstream stands under no step of the card: ${unstepped.join(', ')}`);
  return (asked) => {
    const entrance = entrances.find(({ name }) => name === asked);
    if (entrance === undefined) throw noStep(`the card states no entrance named ${asked}`);
    return [...below(entrance.unfold), entrance.unfold, entrance.terminus];
  };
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
  if (!existsSync(at)) throw noStep(`${at} stands nowhere once the packaging step stands done, so no installation lands here`);
  say(`build: ${at} is the installation the packaging step lays here`);
  return at;
}

function fromMirror(environment) {
  return desktopDev(environment);
}

const TERMINUS = new Map([['build', pack], ['dev', fromMirror]]);

function recipesFromCard(card) {
  const steps = new Map((card.steps ?? []).map(({ name }) => [name, (environment) => runStep(name, environment)]));
  const termini = new Map((card.entrances ?? []).map(({ name }) => [name, TERMINUS.get(name)]).filter(([, behaviour]) => behaviour !== undefined));
  return new Map([...steps, ...termini]);
}

async function dissolved(environment) {
  const { steps, entrances } = shape();
  const terminated = new Set((entrances ?? []).map(({ terminus }) => terminus));
  for (const { name, writes } of [...steps].reverse()) {
    if (terminated.has(name) || (writes ?? []).length !== 0) continue;
    await runStep(name, environment);
  }
}

async function undone(environment, error) {
  await dissolved(environment);
  throw error;
}

export async function runChain(entranceName) {
  const steps = readShape()(entranceName);
  const environment = await nshReleaseEnvironment(ownEnvironment(hostEnvironment()));
  const recipes = recipesFromCard(shape());
  for (let at = 0; at < steps.length; at += 1) {
    try {
      await recipes.get(steps[at])(environment);
    } catch (error) {
      await undone(environment, error);
    }
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const requested = process.argv.slice(2);
  if (requested[0] === 'order') process.stdout.write(`${readShape()(requested[1] ?? 'dev').join('\n')}\n`);
  else runChain(requested[requested[0] === 'step' ? 1 : 0]).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
