#!/usr/bin/env node

import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  backend,
  landPayload,
  miniappBundlePlace,
  payloadLanding,
  segmentsOf,
  takeRoot,
} from './absorbed-sources.mjs';
import { run } from './target-dir.mjs';

const RUNTIME_DIR = ['python', 'current'];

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
  mkdirSync(dirname(held.runtime), { recursive: true });
  run('uv', [...SYNC_ARGS, '--project', held.source], held.source, {
    ...environment,
    UV_PROJECT_ENVIRONMENT: held.runtime,
  });
}

export function buildOpenAlgoRuntime(project) {
  const held = seated(project);
  return landPayload(held.served, project);
}
