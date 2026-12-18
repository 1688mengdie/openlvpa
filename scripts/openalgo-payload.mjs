#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  REPOSITORY_ROOT,
  backend,
  landPayload,
  miniappBundlePlace,
  payloadLanding,
  segmentsOf,
  takeRoot,
  workPath,
} from './absorbed-sources.mjs';
import { run } from './target-dir.mjs';

const APP_ENTRY = 'app.py';

const RUNTIME_DIR = ['python', 'current'];

const RUNTIME_MARK = 'pyvenv.cfg';

const SYNC_ARGS = ['sync'];

function seated(project) {
  const source = takeRoot(project);
  const stated = backend(project);
  return {
    source,
    served: join(source, ...segmentsOf(stated.served)),
    runtime: join(miniappBundlePlace(project.id), ...RUNTIME_DIR),
  };
}

export function installOpenAlgoDependencies(project, environment) {
  const held = seated(project);
  if (existsSync(join(held.runtime, RUNTIME_MARK))) return;
  mkdirSync(dirname(held.runtime), { recursive: true });
  run('uv', SYNC_ARGS, held.source, {
    ...environment,
    UV_PROJECT_ENVIRONMENT: held.runtime,
    UV_CACHE_DIR: workPath(),
  });
}

export function buildOpenAlgoRuntime(project) {
  const held = seated(project);
  const bundle = miniappBundlePlace(project.id);
  mkdirSync(join(bundle, 'source'), { recursive: true });
  cpSync(join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-meta.json'), join(bundle, 'meta.json'));
  cpSync(join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-assets'), join(bundle, 'source'), { recursive: true });
  const landed = payloadLanding(project);
  if (existsSync(join(landed, APP_ENTRY))) return landed;
  return landPayload(held.served, project);
}
