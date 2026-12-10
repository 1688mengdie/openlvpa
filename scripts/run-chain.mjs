#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, SERIES_HOME, installStepFileOf, mirrorRoot, seriesHome, writtenPlaceOf } from './absorbed-sources.mjs';
import { desktopDev } from './desktop-dev.mjs';
import { speakRun } from './target-dir.mjs';
import { ownEnvironment } from './build-environment.mjs';
import { readJsonText } from './toml-lines.mjs';
import { STEPS, fetchNshStep, hostEnvironment, runStep } from './sync-upstream.mjs';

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
  const placed = new Map();
  for (const { name, writes } of steps) {
    for (const { name: product, at } of writes ?? []) {
      if (written.has(product)) throw noStep(`the card states ${product} written by ${written.get(product)} and by ${name}, and a product stands written once`);
      written.set(product, name);
      if (placed.has(at)) throw noStep(`the card states ${at} stood at by ${placed.get(at)} and by ${product}, and one place stands at one name`);
      placed.set(at, product);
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
  const raisedBy = (chain) =>
    new Set(chain.flatMap((name) => (steps.find((step) => step.name === name)?.writes ?? []).map(({ name: product }) => product)));
  const cleared = steps.filter(({ writes }) => (writes ?? []).length === 0);
  if (cleared.length > 1) {
    throw noStep(`the card states ${cleared.map(({ name }) => name).join(', ')} writing no product, and a card clears the working root in one step`);
  }
  const unfolded = new Set(entrances.map(({ unfold }) => unfold));
  const clearing = new Set([...stepNames, ...unfolded].filter((name) => (steps.find((step) => step.name === name)?.writes ?? []).length === 0));
  const behindCleared = [...clearing].flatMap((name) => steps.filter((step) => step.after === name).map((step) => step.name));
  for (const name of clearing) {
    if (!unfolded.has(name) || behindCleared.length !== 0) {
      throw noStep(
        `the card writes no product at ${[...clearing].join(', ')}, standing ${behindCleared.join(', ') || 'no step'} after them, and a card clears ` +
          'the working root in one step that every entrance unfolds at and no step stands after',
      );
    }
  }
  const writtenNames = new Set(written.keys());
  const consumed = new Set(steps.flatMap((step) => step.consumes ?? []));
  const neverWritten = [...consumed].filter((product) => !writtenNames.has(product));
  const neverRead = [...writtenNames].filter((product) => !consumed.has(product));
  if (neverWritten.length !== 0 || neverRead.length !== 0) {
    throw noStep(
      `the card reads ${neverWritten.join(', ') || 'no product'} no step of it writes and writes ${neverRead.join(', ') || 'no product'} no step of ` +
        'it reads, and every product one card declares stands the one its steps lay read by its steps',
    );
  }
  for (const product of consumed) writtenPlaceOf(product);
  for (const { name, unfold } of entrances) {
    const chain = [...below(unfold), unfold];
    const raised = raisedBy(chain);
    const raisedAt = new Map(chain.map((stepped) => [stepped, raisedBy(below(stepped).concat(stepped))]));
    if ((steps.find((step) => step.name === unfold)?.consumes ?? []).length === 0) throw noStep(`the entrance ${name} unfolds at ${unfold}, and the step a card unfolds at consumes a product`);
    const unmet = chain.filter((stepped) => (steps.find((step) => step.name === stepped)?.consumes ?? []).length === 0
      && steps.find((step) => step.name === stepped)?.after !== null);
    if (unmet.length !== 0) {
      throw noStep(`the entrance ${name} reaches ${unmet.join(', ')} consuming no product, and a step a card stands after another reads what that step lays`);
    }
    for (const { name: stepped, consumes } of steps.filter((step) => chain.includes(step.name))) {
      for (const product of consumes ?? []) {
        if (!raised.has(product)) throw noStep(`the entrance ${name} reaches the step named ${stepped}, which consumes ${product}, and no step of that chain writes it`);
        if (!raisedAt.get(stepped).has(product)) {
          throw noStep(`the entrance ${name} reaches the step named ${stepped}, which consumes ${product}, and no step of that chain writes it before that step stands run`);
        }
      }
    }
  }
  const names = new Set([...stepNames, ...entrances.flatMap(({ unfold, terminus }) => [unfold, terminus])]);
  for (const { name, unfold } of entrances) {
    if (!stepNames.has(unfold)) throw noStep(`the card states the entrance ${name} unfolding at ${unfold}, which it does not state as a step`);
  }
  const unrecipe = [...names].filter((name) => RECIPES.get(name) === undefined);
  if (unrecipe.length !== 0) throw noStep(`no recipe stands under the node named ${unrecipe.join(', ')}`);
  const unfound = [...RECIPES.keys()].filter((name) => !names.has(name));
  if (unfound.length !== 0) throw noStep(`a recipe stands under no node of the card: ${unfound.join(', ')}`);
  const unstepped = [...STEPS.keys()].filter((name) => !stepNames.has(name));
  const unstood = [...stepNames].filter((name) => !STEPS.has(name));
  if (unstepped.length !== 0) throw noStep(`a step of sync-upstream stands under no step of the card: ${unstepped.join(', ')}`);
  if (unstood.length !== 0) throw noStep(`a step of the card stands under no step of sync-upstream: ${unstood.join(', ')}`);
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

const RECIPES = new Map([
  ['取料', (environment) => runStep('取料', environment)],
  ['取物', (environment) => fetchNshStep(environment)],
  ['合成', (environment) => runStep('合成', environment)],
  ['消融', (environment) => runStep('消融', environment)],
  ['打包', pack],
  ['起', fromMirror],
]);

function consumedProducts(name) {
  return shape().steps.find((step) => step.name === name)?.consumes ?? [];
}

function missingProducts(chain, at) {
  const raised = new Set(chain.slice(0, at).flatMap((earlier) => (shape().steps.find((step) => step.name === earlier)?.writes ?? []).map(({ name }) => name)));
  return consumedProducts(chain[at]).filter((product) => !raised.has(product) || !existsSync(writtenPlaceOf(product)));
}

export async function runChain(entranceName, host = process.env) {
  const steps = readShape()(entranceName);
  let environment = ownEnvironment(hostEnvironment(host));
  for (let at = 0; at < steps.length; at += 1) {
    const missing = missingProducts(steps, at);
    if (missing.length !== 0) throw noStep(`the run reaches ${steps[at]} with ${missing.join(', ')} standing nowhere`);
    const settled = await RECIPES.get(steps[at])(environment);
    if (settled !== undefined) environment = settled;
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
