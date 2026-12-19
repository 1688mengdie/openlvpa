#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  REPOSITORY_ROOT,
  layDeclaredPackageManager,
  layWasm32Toolchain,
  planLanded,
  run,
  speakRun,
  stampLanded,
  treeFingerprint,
} from './target-dir.mjs';
import {
  compiledProjects,
  landTreeCards,
  mirrorRoot,
  payloadLanding,
  payloadProject,
  productRoot,
  seriesHome,
  takeRoot,
  workPath,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildOpenAlgoRuntime, installOpenAlgoDependencies } from './openalgo-payload.mjs';
import { applySeams } from './seams.mjs';

const PAYLOAD_ID = 'openalgo';

const PAYLOAD_ENTRY = 'app.py';

function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
}

function landMirror(environment) {
  const missing = compiledProjects().filter((project) => !existsSync(join(mirrorRoot(project), 'Cargo.toml')));
  if (missing.length === 0) return false;
  rmSync(workPath(), { recursive: true, force: true });
  take(missing, environment);
  landTreeCards();
  return true;
}

function landPayload(payload, environment) {
  if (existsSync(join(payloadLanding(payload), PAYLOAD_ENTRY))) return;
  if (!existsSync(join(takeRoot(payload), 'requirements.txt'))) {
    rmSync(workPath(), { recursive: true, force: true });
    take([payload], environment);
  }
  buildOpenAlgoRuntime(payload);
}

function expand(environment, payload) {
  if (landMirror(environment)) syncAbsorbedMembers();
  landPayload(payload, environment);
  installOpenAlgoDependencies(payload, environment);
  applySeams(environment);
}

function productParts(cwd) {
  return [
    ['version', String(JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')).version ?? '0.0.0')],
    ['lockfile', treeFingerprint(join(cwd, 'pnpm-lock.yaml'))],
  ];
}

async function installProductDependencies(environment) {
  const cwd = productRoot();
  const parts = productParts(cwd);
  const plan = planLanded({
    at: cwd,
    parts,
    outputExists: () => existsSync(join(cwd, 'node_modules')),
  });
  if (!plan.shouldBuild) return;
  await speakRun('pnpm', ['install', '--frozen-lockfile'], {
    cwd,
    environment,
    stdio: 'inherit',
    windowsHide: true,
  });
  stampLanded(cwd, parts);
}

export async function compose(projects, environment) {
  const payload = payloadProject(projects, PAYLOAD_ID);
  try {
    expand(environment, payload);
    await layDeclaredPackageManager(environment);
    await installProductDependencies(environment);
    await layWasm32Toolchain(environment);
    return payload.id;
  } finally {
    rmSync(workPath(), { recursive: true, force: true });
  }
}
