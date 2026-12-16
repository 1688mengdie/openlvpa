#!/usr/bin/env node

import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';
import {
  absorbedProjects,
  landTreeCards,
  payloadProject,
  productRoot,
  takeRoot,
  workPath,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildOpenAlgoRuntime, installBuiltinAsset, installOpenAlgoDependencies, stageOpenAlgoRuntime } from './openalgo-payload.mjs';
import { applySeams } from './seams.mjs';

const PAYLOAD_ID = 'openalgo';

function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
}

export async function compose(projects, environment) {
  rmSync(productRoot(), { recursive: true, force: true });
  rmSync(workPath(), { recursive: true, force: true });
  take(projects, environment);
  const payload = payloadProject(projects, PAYLOAD_ID);
  installOpenAlgoDependencies(payload, environment);
  const runtime = buildOpenAlgoRuntime(payload);
  landTreeCards();
  syncAbsorbedMembers();
  installBuiltinAsset(payload);
  applySeams(environment);
  stageOpenAlgoRuntime(runtime);
  rmSync(workPath(), { recursive: true, force: true });
  return payload.id;
}
