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
} from './absorbed-sources.mjs';
import { planLanded, run, stampLanded, treeFingerprint } from './target-dir.mjs';

const APP_ENTRY = 'app.py';

const RUNTIME_DIR = ['python', 'current'];

const RUNTIME_MARK = 'pyvenv.cfg';

const SYNC_ARGS = ['sync'];

const SEED_ASSET_DIR = ['crates', 'seams', 'edge', 'assets', 'openalgo'];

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
  const bundle = held.bundle;
  const files = [
    [join(bundle, 'meta.json'), join(at, 'meta.json')],
    [join(bundle, 'compiled.html'), join(at, 'compiled.html')],
    [join(bundle, 'backend'), join(at, 'backend')],
    [join(bundle, 'python'), join(at, 'python')],
  ];
  const parts = [['seed', treeFingerprint(held.seedAssets)]];
  const plan = planLanded({
    at,
    parts,
    outputExists: () => files.every(([, to]) => existsSync(to)),
  });
  if (!plan.shouldBuild) return at;
  mkdirSync(at, { recursive: true });
  for (const [from, to] of files) {
    cpSync(from, to, { recursive: true, force: true });
  }
  stampLanded(at, parts);
  return at;
}
