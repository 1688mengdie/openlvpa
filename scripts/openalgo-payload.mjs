#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  REPOSITORY_ROOT,
  backend,
  landPayload,
  miniappBundlePlace,
  payloadLanding,
  segmentsOf,
  takeRoot,
} from './absorbed-sources.mjs';
import { planLanded, run, stampLanded, treeFingerprint } from './target-dir.mjs';

const APP_ENTRY = 'app.py';

const RUNTIME_DIR = ['python', 'current'];

const RUNTIME_MARK = 'pyvenv.cfg';

const SYNC_ARGS = ['sync'];

const MINIAPP_ID = 'openalgo';

const SEED_ASSET_DIR = ['crates', 'seams', 'edge', 'assets', 'openalgo'];

const SEED_SOURCE_FILES = ['index.html', 'style.css', 'ui.js', 'worker.js'];

const EMPTY_ESM_DEPENDENCIES_JSON = '[]';

const EMPTY_STORAGE_JSON = '{}';

const PLACEHOLDER_COMPILED_HTML = '<!DOCTYPE html><html><body>Loading...</body></html>';

function seated(project) {
  const source = takeRoot(project);
  const stated = backend(project);
  return {
    source,
    served: join(source, ...segmentsOf(stated.served)),
    landed: payloadLanding(project),
    runtime: join(miniappBundlePlace(project.id), ...RUNTIME_DIR),
    bundle: miniappBundlePlace(project.id),
    seedAssets: join(REPOSITORY_ROOT, ...SEED_ASSET_DIR),
  };
}

function landingParts(held) {
  return [['requirements', treeFingerprint(join(held.source, 'requirements.txt'))]];
}

function runtimeParts(held) {
  return [
    ['landed', treeFingerprint(held.landed)],
    ['runtime', treeFingerprint(join(held.source, 'requirements.txt'))],
  ];
}

function readSeedMeta(at) {
  try {
    const held = JSON.parse(readFileSync(at, 'utf8'));
    return typeof held?.created_at === 'number' ? held.created_at : undefined;
  } catch {
    return undefined;
  }
}

function seedMeta(seedAssets, at) {
  const meta = JSON.parse(readFileSync(join(seedAssets, 'meta.json'), 'utf8'));
  const now = Date.now();
  const kept = readSeedMeta(join(at, 'meta.json'));
  return {
    ...meta,
    id: MINIAPP_ID,
    created_at: kept ?? now,
    updated_at: now,
  };
}

function seedLanded(at) {
  return existsSync(join(at, 'meta.json'))
    && existsSync(join(at, 'source', 'index.html'))
    && existsSync(join(at, 'source', 'style.css'))
    && existsSync(join(at, 'source', 'ui.js'))
    && existsSync(join(at, 'source', 'worker.js'))
    && existsSync(join(at, 'compiled.html'))
    && existsSync(join(at, 'backend'))
    && existsSync(join(at, 'python', 'current', RUNTIME_MARK));
}

function writeSeed(seedAssets, at, bundle) {
  const meta = seedMeta(seedAssets, at);
  mkdirSync(join(at, 'source'), { recursive: true });
  writeFileSync(join(at, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  for (const name of SEED_SOURCE_FILES) {
    writeFileSync(join(at, 'source', name), readFileSync(join(seedAssets, name), 'utf8'), 'utf8');
  }
  writeFileSync(
    join(at, 'source', 'esm_dependencies.json'),
    EMPTY_ESM_DEPENDENCIES_JSON,
    'utf8',
  );
  writeFileSync(
    join(at, 'package.json'),
    `${JSON.stringify({ name: `miniapp-${MINIAPP_ID}`, private: true, dependencies: {} }, null, 2)}\n`,
    'utf8',
  );
  if (!existsSync(join(at, 'storage.json'))) {
    writeFileSync(join(at, 'storage.json'), EMPTY_STORAGE_JSON, 'utf8');
  }
  writeFileSync(join(at, 'compiled.html'), PLACEHOLDER_COMPILED_HTML, 'utf8');
  cpSync(join(bundle, 'backend'), join(at, 'backend'), { recursive: true, force: true });
  cpSync(join(bundle, 'python'), join(at, 'python'), { recursive: true, force: true });
}

export function installOpenAlgoDependencies(project, environment) {
  const held = seated(project);
  const parts = runtimeParts(held);
  const plan = planLanded({
    at: held.runtime,
    parts,
    outputExists: () => existsSync(join(held.runtime, RUNTIME_MARK)),
  });
  if (!plan.shouldBuild) return;
  mkdirSync(dirname(held.runtime), { recursive: true });
  run('uv', [...SYNC_ARGS, '--project', held.source], held.landed, {
    ...environment,
    UV_PROJECT_ENVIRONMENT: held.runtime,
  });
  stampLanded(held.runtime, parts);
}

export function buildOpenAlgoRuntime(project) {
  const held = seated(project);
  const parts = landingParts(held);
  const plan = planLanded({
    at: held.landed,
    parts,
    outputExists: () => existsSync(join(held.landed, APP_ENTRY)),
  });
  if (!plan.shouldBuild) return held.landed;
  const landed = landPayload(held.served, project);
  stampLanded(held.landed, parts);
  return landed;
}

export function miniappUserPlace(id, environment = process.env) {
  const base = process.platform === 'win32'
    ? (environment.APPDATA ?? '')
    : (environment.XDG_CONFIG_HOME ?? join(environment.HOME ?? '', '.config'));
  if (base === '') throw new Error(`[openalgo] no user config root in environment for ${id}`);
  return join(base, 'openbitfun', 'data', 'miniapps', id);
}

export function landOpenAlgoMiniApp(project, environment = process.env) {
  const held = seated(project);
  const at = miniappUserPlace(project.id, environment);
  const parts = [['seed', treeFingerprint(held.seedAssets)]];
  const plan = planLanded({
    at,
    parts,
    outputExists: () => seedLanded(at),
  });
  if (!plan.shouldBuild) return at;
  mkdirSync(at, { recursive: true });
  writeSeed(held.seedAssets, at, held.bundle);
  stampLanded(at, parts);
  return at;
}
