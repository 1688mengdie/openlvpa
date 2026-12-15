#!/usr/bin/env node

import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';
import { frontendProduct, frontendRoot, frontendScript, mechanism, mirrorRoot, takeRoot, workPath } from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { applySeams } from './seams.mjs';
import { payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { buildOpenAlgoPayload } from './openalgo-payload.mjs';

const PAYLOAD_MECHANISM = 'python-payload';

function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    rmSync(at, { recursive: true, force: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
}

/**
 * The page of every tree that carries one, built by the tree's own build inside the product it stands as, with the shape of its
 * page stated on top: the product is the tree the page of it stands in, so the build reads the tree above it at the product this
 * chain laid there, and the page it writes stands where the server of that product answers it.
 */
function frontendBuild(projects, environment) {
  for (const project of projects) {
    if (mechanism(project) !== PAYLOAD_MECHANISM) continue;
    const root = frontendRoot(project, mirrorRoot);
    const { body } = frontendScript(project);
    run('pnpm', ['--ignore-workspace', 'install', '--frozen-lockfile=false'], root.root, environment);
    run('pnpm', ['--ignore-workspace', 'run', ...body.split(/\s+/u), '--base', root.base], root.root, environment);
    frontendProduct(project);
  }
}

function payload(projects, environment) {
  const project = payloadProject(projects, payloadDeclaration());
  const built = buildOpenAlgoPayload(project, environment);
  syncOpenAlgoFrontend(project, environment);
  return built;
}

export async function compose(projects, environment) {
  take(projects, environment);
  syncAbsorbedMembers();
  applySeams(environment);
  frontendBuild(projects, environment);
  const built = payload(projects, environment);
  rmSync(workPath(), { recursive: true, force: true });
  return built;
}
