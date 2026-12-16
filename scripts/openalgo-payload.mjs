#!/usr/bin/env node

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import {
  CARRIED_DIRECTORIES,
  backend,
  builtinAssetPlace,
  landPayload,
  payloadPlace,
  productRoot,
  segmentsOf,
  takeRoot,
} from './absorbed-sources.mjs';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';

const APP_DIR = 'backend';

const RUNTIME_DIR = ['python', 'current'];

const REQUIREMENTS_FILE = 'requirements.txt';

const META_FILE = 'meta.json';

const META_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-meta.json');

const ASSET_DIR = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-assets');

const WORDINGS_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-wordings.json');

const UI_FILE = 'ui.js';

function carried(where) {
  return !where.split(sep).some((part) => CARRIED_DIRECTORIES.includes(part));
}

function seated(project) {
  const source = takeRoot(project);
  const stated = backend(project);
  return {
    source,
    served: join(source, ...segmentsOf(stated.served)),
    requirements: join(source, ...segmentsOf(stated.requirements)),
    payload: payloadPlace(),
    runtime: join(payloadPlace(), ...RUNTIME_DIR),
  };
}

export function installBuiltinAsset(project) {
  const place = builtinAssetPlace(project.id);
  mkdirSync(place, { recursive: true });
  cpSync(ASSET_DIR, place, { recursive: true });
  cpSync(META_CARD, join(place, META_FILE));
  const ui = join(place, UI_FILE);
  writeFileSync(ui, `const WORDINGS = ${readFileSync(WORDINGS_CARD, 'utf8').trim()};\n${readFileSync(ui, 'utf8')}`, 'utf8');
}

export function installOpenAlgoDependencies(project, environment) {
  const held = seated(project);
  mkdirSync(held.payload, { recursive: true });
  cpSync(held.served, join(held.payload, APP_DIR), { recursive: true, dereference: true, filter: carried });
  cpSync(held.requirements, join(held.payload, REQUIREMENTS_FILE));
  run('python', ['-m', 'venv', '--copies', held.runtime], held.payload, environment);
  const interpreter = join(
    held.runtime,
    process.platform === 'win32' ? 'Scripts' : 'bin',
    process.platform === 'win32' ? 'python.exe' : 'python3',
  );
  run(interpreter, ['-m', 'pip', 'install', '--no-warn-script-location', '-r', join(held.payload, REQUIREMENTS_FILE)], held.payload, environment);
}

export function buildOpenAlgoRuntime(project) {
  const held = seated(project);
  landPayload(held.payload, project);
  return held.payload;
}

export function stageOpenAlgoRuntime(payload) {
  const present = join(productRoot(), 'target', 'desktop-dev');
  for (const part of [APP_DIR, 'python']) {
    cpSync(join(payload, part), join(present, part), { recursive: true, dereference: true });
  }
}
