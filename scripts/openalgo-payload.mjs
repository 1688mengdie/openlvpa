#!/usr/bin/env node

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import {
  CARRIED_DIRECTORIES,
  backend,
  builtinAssetPlace,
  landPayload,
  payloadPlace,
  segmentsOf,
  takeRoot,
} from './absorbed-sources.mjs';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';

const APP_DIR = 'backend';

const RUNTIME_DIR = ['python', 'current'];

const REQUIREMENTS_FILE = 'requirements.txt';

const META_FILE = 'meta.json';

const META_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-meta.json');

const ASSET_FILES = Object.freeze({
  'index.html':
    '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>\n' +
    'try { if (window.app && window.app.sourceUrl) location.replace(window.app.sourceUrl); } catch (e) {}\n' +
    '</script></body></html>\n',
  'style.css': '/* openalgo */\n',
  'ui.js': '/* openalgo */\n',
  'worker.js': 'module.exports = {};\n',
});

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
  for (const [name, content] of Object.entries(ASSET_FILES)) {
    writeFileSync(join(place, name), content, 'utf8');
  }
  cpSync(META_CARD, join(place, META_FILE));
}

export function installOpenAlgoDependencies(project, environment) {
  const held = seated(project);
  rmSync(held.payload, { recursive: true, force: true });
  mkdirSync(held.payload, { recursive: true });
  cpSync(held.served, join(held.payload, APP_DIR), { recursive: true, dereference: true, filter: carried });
  cpSync(held.requirements, join(held.payload, REQUIREMENTS_FILE));
  cpSync(META_CARD, join(held.payload, META_FILE));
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
  rmSync(held.payload, { recursive: true, force: true });
}
