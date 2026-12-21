#!/usr/bin/env node

import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  backend,
  layFresh,
  landPayload,
  miniappBundlePlace,
  payloadLanding,
  segmentsOf,
  takeRoot,
} from './absorbed-sources.mjs';
import { run } from './target-dir.mjs';

const RUNTIME_DIR = ['python', 'current'];

const SYNC_ARGS = ['sync'];

const FRONTEND_DIR = 'frontend';

const FRONTEND_DIST = 'dist';

const FRONTEND_INSTALL = ['ci'];

const FRONTEND_BUILD = ['run', 'build'];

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

export function buildOpenAlgoRuntime(project, environment) {
  const held = seated(project);
  landPayload(held.served, project);
  return buildOpenAlgoFrontend(held, environment);
}

function buildOpenAlgoFrontend(held, environment) {
  const frontend = join(held.source, FRONTEND_DIR);
  run('npm', FRONTEND_INSTALL, frontend, environment);
  run('npm', FRONTEND_BUILD, frontend, environment);
  const at = join(held.landed, FRONTEND_DIR, FRONTEND_DIST);
  layFresh(join(frontend, FRONTEND_DIST), at);
  return at;
}
