#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  backend,
  builtinAssetPlace,
  landPayload,
  miniappBundlePlace,
  payloadLanding,
  segmentsOf,
  takeRoot,
} from './absorbed-sources.mjs';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';

const APP_ENTRY = 'app.py';

const RUNTIME_DIR = ['python', 'current'];

const RUNTIME_MARK = 'pyvenv.cfg';

const LOCK_FILES = ['pyproject.toml', 'uv.lock'];

const SYNC_ARGS = ['sync', '--locked', '--no-install-project', '--no-dev'];

const META_FILE = 'meta.json';

const META_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-meta.json');

const ASSET_DIR = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-assets');

const WORDINGS_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-wordings.json');

const UI_FILE = 'ui.js';

function newest(at) {
  const stat = statSync(at);
  if (!stat.isDirectory()) return stat.mtimeMs;
  return readdirSync(at).reduce((held, name) => Math.max(held, newest(join(at, name))), stat.mtimeMs);
}

function seated(project) {
  const source = takeRoot(project);
  const stated = backend(project);
  return {
    source,
    served: join(source, ...segmentsOf(stated.served)),
    runtime: join(miniappBundlePlace(project.id), ...RUNTIME_DIR),
  };
}

function laidAfter(mark, sources) {
  return existsSync(mark) && sources.every((at) => newest(at) <= statSync(mark).mtimeMs);
}

export function installBuiltinAsset(project) {
  const place = builtinAssetPlace(project.id);
  const ui = join(place, UI_FILE);
  if (laidAfter(ui, [ASSET_DIR, META_CARD, WORDINGS_CARD])) return;
  mkdirSync(place, { recursive: true });
  cpSync(ASSET_DIR, place, { recursive: true });
  cpSync(META_CARD, join(place, META_FILE));
  writeFileSync(ui, `const WORDINGS = ${readFileSync(WORDINGS_CARD, 'utf8').trim()};\n${readFileSync(ui, 'utf8')}`, 'utf8');
}

export function installOpenAlgoDependencies(project, environment) {
  const held = seated(project);
  if (laidAfter(join(held.runtime, RUNTIME_MARK), LOCK_FILES.map((name) => join(held.source, name)))) return;
  mkdirSync(dirname(held.runtime), { recursive: true });
  run('uv', SYNC_ARGS, held.source, { ...environment, UV_PROJECT_ENVIRONMENT: held.runtime });
}

export function buildOpenAlgoRuntime(project) {
  const held = seated(project);
  const landed = payloadLanding(project);
  if (existsSync(join(landed, APP_ENTRY))) return landed;
  return landPayload(held.served, project);
}
