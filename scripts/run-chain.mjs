#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT } from './absorbed-sources.mjs';
import { desktopDev } from './desktop-dev.mjs';
import { wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { targetDir, targetPath } from './target-dir.mjs';
import { STEPS, runStep } from './sync-upstream.mjs';

export { REPO_ROOT };

const SHAPE = new URL('../crates/wiring/shape/chain.json', import.meta.url);

function shape() {
  return JSON.parse(readFileSync(SHAPE, 'utf8'));
}

const STANDSTILL = 'this run stands still';

function noStep(what) {
  return new Error(`[run-chain] ${what}: ${STANDSTILL}`);
}

function readShape() {
  const held = shape();
  const steps = held.steps ?? [];
  const names = new Set();
  for (const { name } of steps) {
    if (names.has(name)) throw noStep(`the card states the step named ${name} twice`);
    names.add(name);
  }
  for (const { name, after } of steps) {
    if (after !== null && !names.has(after)) throw noStep(`the card stands the step named ${name} after ${after}, which it does not state`);
  }
  const written = new Map();
  for (const { name, writes } of steps) {
    for (const product of writes ?? []) {
      if (written.has(product)) throw noStep(`the card states ${product} written by ${written.get(product)} and by ${name}, and a product stands written once`);
      written.set(product, name);
    }
  }
  const below = (terminus) => {
    const seen = [];
    for (let at = steps.find((step) => step.name === terminus)?.after ?? null; at !== null; at = steps.find((step) => step.name === at)?.after ?? null) {
      if (seen.includes(at)) throw noStep(`the card closes the steps below ${terminus} into a cycle at ${at}`);
      seen.unshift(at);
    }
    return seen;
  };
  const unrecipe = [...names].filter((name) => RECIPES.get(name) === undefined);
  if (unrecipe.length !== 0) throw noStep(`no recipe stands under the step named ${unrecipe.join(', ')}`);
  const unfound = [...RECIPES.keys()].filter((name) => !names.has(name));
  if (unfound.length !== 0) throw noStep(`a recipe stands under no step of the card: ${unfound.join(', ')}`);
  const entrances = held.entrances ?? [];
  for (const { name, unfold, terminus } of entrances) {
    if (!names.has(unfold) || !names.has(terminus)) throw noStep(`the card states the entrance ${name} at ${unfold} and ${terminus}, and it states neither step`);
  }
  const stated = entrances.filter(({ name }) => RECIPES.has(name));
  if (stated.length !== entrances.length) throw noStep('a recipe stands under no entrance of the card');
  const unstepped = [...STEPS.keys()].filter((name) => !names.has(name));
  const unstood = [...names].filter((name) => !STEPS.has(name));
  if (unstepped.length !== 0) throw noStep(`a step of sync-upstream stands under no step of the card: ${unstepped.join(', ')}`);
  if (unstood.length !== 0) throw noStep(`a step of the card stands under no step of sync-upstream: ${unstood.join(', ')}`);
  return (asked) => {
    const entrance = entrances.find(({ name }) => name === asked);
    if (entrance === undefined) throw noStep(`the card states no entrance named ${asked}`);
    const path = [...below(entrance.terminus), entrance.terminus];
    if (path[path.length - 1 - below(entrance.unfold).length] !== entrance.unfold) {
      throw noStep(`the entrance ${asked} ends on ${entrance.terminus}, which the card does not stand below ${entrance.unfold}`);
    }
    return path;
  };
}

function say(what) {
  process.stdout.write(`[run-chain] ${what}\n`);
}

function run(command, args, cwd, environment) {
  const settled = spawnSync(quoted(command), args.map(quoted), {
    cwd,
    env: environment,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    shell: true,
  });
  const said = `${settled.stderr ?? ''}\n${settled.stdout ?? ''}`.trim();
  if (said !== '') process.stderr.write(`${said}\n`);
  return settled;
}

const quoted = (word) => (/[\s"]/u.test(word) ? `"${word.replace(/"/gu, '\\"')}"` : word);

function spoken(command, args, cwd, environment) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: environment, stdio: 'inherit', windowsHide: true });
    child.on('error', (error) => {
      process.stderr.write(`[run-chain] ${command} does not come up in ${cwd} (${error.message})\n`);
      resolve();
    });
    child.on('close', () => resolve());
  });
}

function cargoEnvironment() {
  return { ...wrapperEnvironment(), CARGO_TARGET_DIR: targetDir() };
}

const VENDOR_SCRIPT = 'scripts/sync-nsh-vendor-assets.mjs';

const PACKAGED = 'desktop-nsh-package';

const PROFILE = 'release';

const PLATFORM_SCRIPT = /^\s*(?:const|let|var)\s+\w+\s*=\s*\{([\s\S]*?)\n\};/gmu;

const PLATFORM_ENTRY = /^\s*([A-Za-z0-9_]+)\s*:\s*['"]([^'"\n]+)['"]\s*,?\s*$/gmu;

const OUTPUT_DIRECTORY = /^\s*(?:const|let|var)\s+\w+\s*=\s*join\(([^;]*)\);/gmu;

const INSTALLER_NAME = /export\s+function\s+windowsInstallerFilename\s*\([^)]*\)\s*\{[\s\S]*?`([^`]*)`/mu;

const INSTALLER_VERSION = /^\s*(?:const|let|var)\s+\w+\s*=\s*JSON\.parse\s*\([\s\S]*?package\.json[\s\S]*?\);/mu;

const VERSION_FIELD = /\bversion\s*:\s*["']([^"']+)["']/u;

const TEMPLATE_SLOT = /\$\{([A-Za-z0-9_.]+)\}/gu;

function platformScript(entry) {
  const text = readFileSync(entry, 'utf8');
  const held = [...text.matchAll(PLATFORM_SCRIPT)]
    .map((found) => new Map([...found[1].matchAll(PLATFORM_ENTRY)].map((one) => [one[1], one[2]])))
    .find((one) => one.has(process.platform));
  return held === undefined ? null : join(dirname(entry), held.get(process.platform));
}

function outputOf(script) {
  const [joined] = [...readFileSync(script, 'utf8').matchAll(OUTPUT_DIRECTORY)].map((found) => found[1].split(',').slice(1));
  return join(targetPath(PACKAGED), ...(joined ?? []).map((segment) => segment.trim().replace(/^['"]|['"]$/gu, '')));
}

function packaging() {
  return installStepFileOf('openbitfun', `scripts/${PACKAGED}.mjs`);
}

function packageName() {
  return JSON.parse(readFileSync(installStepFileOf('openbitfun', 'package.json'), 'utf8')).name;
}

async function pack() {
  const script = platformScript(packaging());
  await spoken(process.execPath, [packaging(), '--profile', PROFILE], dirname(dirname(packaging())), cargoEnvironment());
  const name = INSTALLER_NAME.exec(readFileSync(script, 'utf8'))?.[1] ?? '';
  const version = VERSION_FIELD.exec(INSTALLER_VERSION.exec(readFileSync(script, 'utf8'))?.[0] ?? '')?.[1];
  const written = join(outputOf(script), name
    .replace(TEMPLATE_SLOT, (_, slot) => ({ appName: packageName(), version, arch: /aarch64|arm64/u.test(process.arch) ? 'arm64' : 'x64' })[slot.split('.').pop()]));
  say(`build: ${written} is the installation the packaging script roots here`);
  return written;
}

function fromMirror() {
  return desktopDev();
}

const RECIPES = new Map([
  ['取料', () => runStep('取料')],
  ['合成', () => runStep('合成')],
  ['消融', () => runStep('消融')],
  ['打包', pack],
  ['起', fromMirror],
]);

export async function runChain(entranceName) {
  for (const name of readShape()(entranceName)) await RECIPES.get(name)();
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
