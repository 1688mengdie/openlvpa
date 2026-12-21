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
} from './absorbed-sources.mjs';
import { planLanded, run, stampLanded, treeFingerprint } from './target-dir.mjs';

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
    bundle: miniappBundlePlace(project.id),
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
