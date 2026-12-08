#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, SERIES_HOME, asciiPath, installStepFileOf, mirrorRoot, seriesHome } from './absorbed-sources.mjs';
import { desktopDev } from './desktop-dev.mjs';
import { standRun, speakRun } from './target-dir.mjs';
import { ownEnvironment } from './build-environment.mjs';
import { nshReleaseEnvironment } from './nsh-tool.mjs';
import { readJsonText } from './toml-lines.mjs';
import { STEPS, hostEnvironment, runStep } from './sync-upstream.mjs';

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

function run(command, args, cwd, environment) {
  const settled = standRun(command, args, {
    cwd,
    environment,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
  });
  if (settled.said !== '') process.stderr.write(`${settled.said}\n`);
  return settled;
}

function spoken(command, args, cwd, environment) {
  return speakRun(command, args, { cwd, environment, stdio: 'inherit', windowsHide: true });
}

const PACKAGED = 'desktop-nsh-package';

const PROFILE = 'release';

const OUTPUTS = 'outputs';

const INSTALLER_CARD = 'app.json';

const INSTALLER_NAME = 'installerName';

const TEMPLATE_SLOT = /\$\{([A-Za-z0-9_.]+)\}/gu;

function outputOf() {
  return asciiPath([PACKAGED, OUTPUTS]);
}

function packaging() {
  return installStepFileOf(SERIES_HOME, `scripts/${PACKAGED}.mjs`);
}

function packageName() {
  return JSON.parse(readFileSync(installStepFileOf(SERIES_HOME, 'package.json'), 'utf8')).name;
}

function installerTemplate() {
  const card = join(mirrorRoot(seriesHome()), PACKAGED, INSTALLER_CARD);
  if (!existsSync(card)) {
    throw noStep(`${card} stands nowhere, and it is the card that states the name of the installation this step reads, so no installation lands here`);
  }
  const named = JSON.parse(readFileSync(card, 'utf8'))[INSTALLER_NAME];
  if (typeof named !== 'string' || named === '') {
    throw noStep(`${card} states no \`${INSTALLER_NAME}\`, and that field is the name of the installation this step reads, so no installation lands here`);
  }
  return named;
}

async function pack(environment) {
  await spoken(process.execPath, [packaging(), '--profile', PROFILE], dirname(dirname(packaging())), await nshReleaseEnvironment(environment));
  const version = readFileSync(installStepFileOf(SERIES_HOME, 'package.json'), 'utf8').match(/"version"\s*:\s*"([^"]+)"/u)?.[1];
  const written = join(outputOf(), installerTemplate().replace(TEMPLATE_SLOT, (_, slot) => ({
    appName: packageName(),
    version,
    arch: /aarch64|arm64/u.test(process.arch) ? 'arm64' : 'x64',
  })[slot.split('.').pop()]));
  if (!existsSync(written)) throw noStep(`${written} stands nowhere once the packaging step stands done, so no installation lands here`);
  say(`build: ${written} is the installation the packaging step roots here`);
  return written;
}

function fromMirror(environment) {
  return desktopDev(environment);
}

const RECIPES = new Map([
  ['取料', (environment) => runStep('取料', environment)],
  ['合成', (environment) => runStep('合成', environment)],
  ['消融', (environment) => runStep('消融', environment)],
  ['打包', pack],
  ['起', fromMirror],
]);

const UNDOING = new Map([['取料', (environment) => dissolved(environment)]]);

async function dissolved(environment) {
  await RECIPES.get('消融')(environment);
  await RECIPES.get('取料')(environment);
}

async function undone(steps, at, environment, error) {
  for (const undo of steps.slice(0, at + 1).reverse()) if (UNDOING.has(undo)) await UNDOING.get(undo)(environment);
  throw error;
}

export async function runChain(entranceName) {
  const steps = readShape()(entranceName);
  let environment = ownEnvironment(hostEnvironment());
  for (let at = 0; at < steps.length; at += 1) {
    try {
      if (steps[at] === PACKAGED) environment = await nshReleaseEnvironment(environment);
      await RECIPES.get(steps[at])(environment);
    } catch (error) {
      await undone(steps, at, environment, error);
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
