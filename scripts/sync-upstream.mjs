#!/usr/bin/env node

import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';
import { absorbedProjects, landTreeCards, payloadProject, takeRoot, workPath } from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { applySeams } from './seams.mjs';
import { payloadDeclaration, landPayload } from './miniapp-entry.mjs';
import { buildOpenAlgoPayload } from './openalgo-payload.mjs';

const PAYLOAD_ID = 'openalgo';

function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    rmSync(at, { recursive: true, force: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
}

export async function compose(projects, environment) {
  take(projects, environment);
  landTreeCards();
  syncAbsorbedMembers();
  const payload = payloadDeclaration();
  const built = buildOpenAlgoPayload(payloadProject(projects, PAYLOAD_ID), environment);
  applySeams(environment);
  landPayload(payload, environment);
  rmSync(workPath(), { recursive: true, force: true });
  return built.payload;
}
