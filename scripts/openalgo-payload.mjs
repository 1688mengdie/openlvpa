#!/usr/bin/env node

import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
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
    landed: payloadLanding(project),
    runtime: join(miniappBundlePlace(project.id), ...RUNTIME_DIR),
  };
}

export function installOpenAlgoDependencies(project, environment) {
  const held = seated(project);
  if (existsSync(join(held.runtime, RUNTIME_MARK))) return;
  mkdirSync(dirname(held.runtime), { recursive: true });
  run('uv', SYNC_ARGS, held.landed, {
    ...environment,
    UV_PROJECT_ENVIRONMENT: held.runtime,
    UV_CACHE_DIR: workPath(),
  });
}

export function buildOpenAlgoRuntime(project) {
  const held = seated(project);
  if (existsSync(join(held.landed, APP_ENTRY))) return held.landed;
  return landPayload(held.served, project);
}
