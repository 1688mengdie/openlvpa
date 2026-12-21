#!/usr/bin/env node

import { mkdirSync, rmSync } from 'node:fs';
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

const JUDGMENT_PATHS = [
  '.github',
  'test',
  'frontend/e2e',
  'frontend/src/test',
  'frontend/src/evals',
  'frontend/playwright.config.ts',
  'frontend/playwright.parity.config.ts',
  'frontend/vitest.config.ts',
  'frontend/vitest.evals.config.ts',
  'frontend/tsconfig.test.json',
];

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

function stripJudgment(...places) {
  for (const place of places) {
    for (const one of JUDGMENT_PATHS) {
      rmSync(join(place, ...segmentsOf(one)), { recursive: true, force: true });
    }
  }
}

export function buildOpenAlgoRuntime(project, environment) {
  const held = seated(project);
  stripJudgment(held.served, held.landed);
  landPayload(held.served, project);
  stripJudgment(held.landed);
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
