#!/usr/bin/env node
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { speakRun, standRun } from './target-dir.mjs';
import { absorbedProjects, entranceOf, productRoot } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

const WEB_TARGET = 'wasm32-unknown-unknown';

const LLVM_TOOLS = 'llvm-tools';

const PACKER = 'desktop:build';

function installed(command, args, options) {
  try {
    return standRun(command, args, { ...options, encoding: 'utf8' });
  } catch {
    return null;
  }
}

function prepared(command, args, options, met) {
  const held = installed(command, args, options);
  return held !== null ? met(held) : false;
}

function warmWebToolchain(spoken) {
  const listed = installed('rustup', ['target', 'list', '--installed'], spoken);
  if (listed !== null && !listed.read.split(/\r?\n/u).includes(WEB_TARGET)) {
    standRun('rustup', ['target', 'add', WEB_TARGET], spoken);
  }
  const components = installed('rustup', ['component', 'list', '--installed'], spoken);
  if (components !== null && !components.read.split(/\r?\n/u).some((line) => line.startsWith(`${LLVM_TOOLS}`))) {
    standRun('rustup', ['component', 'add', LLVM_TOOLS], spoken);
  }
}

async function packerTool(spoken) {
  const module = await import(pathToFileURL(join(spoken.cwd, 'scripts', 'windows-installer.mjs')).href);
  if (module.findIscc({ env: spoken.environment, probePath: false }) !== null) return;
  if (prepared('where.exe', ['ISCC.exe'], spoken, (held) => held.read.trim() !== '')) return;
  throw new Error('[target-dir] desktop:build finds no Inno Setup 6 ISCC.exe');
}

function win32() {
  return process.platform === 'win32';
}

export async function runChain(entranceName, extra = [], host = process.env) {
  const { name } = entranceOf(entranceName);
  const environment = Object.freeze({ ...host });
  const cwd = productRoot();
  const spoken = { cwd, environment, stdio: 'inherit', windowsHide: true };
  await compose(absorbedProjects(), environment);
  warmWebToolchain(spoken);
  await speakRun('pnpm', ['install'], spoken);
  await speakRun('pnpm', ['run', 'nsh:install', '--', '--with-web'], spoken);
  if (name === PACKER && win32()) await packerTool(spoken);
  await speakRun('pnpm', ['run', name, ...extra], spoken);
}

await runChain(process.argv[2], process.argv.slice(3));
