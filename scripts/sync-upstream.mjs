#!/usr/bin/env node

import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';
import { frontendProduct, frontendRoot, frontendScript, mechanism, takeRoot, workPath } from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { applySeams, landBuiltinApps } from './seams.mjs';
import { payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { backendOrigin } from './openalgo-backend.mjs';
import { bundleFrontend } from './openalgo-bundle.mjs';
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

/** The page of every tree that carries one, built in the middle place by the tree's own build with the shape of its page stated on top: the product copies the page it built. */
async function frontendBuild(projects, environment) {
  for (const project of projects) {
    if (mechanism(project) !== PAYLOAD_MECHANISM) continue;
    const cwd = frontendRoot(project, takeRoot);
    const { body, base } = frontendScript(project);
    run('pnpm', ['install', '--frozen-lockfile=false'], cwd, environment);
    run('pnpm', ['run', ...body.split(/\s+/u), '--base', base], cwd, environment);
    await bundleFrontend(cwd, frontendProduct(project).artifact);
  }
}

async function payload(projects, environment) {
  const project = payloadProject(projects, payloadDeclaration());
  const built = await buildOpenAlgoPayload(project, environment);
  syncOpenAlgoFrontend(project, await backendOrigin(projects, process.env.PYTHON ?? 'python'));
  return built;
}

export async function compose(projects, environment) {
  take(projects, environment);
  await frontendBuild(projects, environment);
  syncAbsorbedMembers();
  applySeams(environment);
  await payload(projects, environment);
  landBuiltinApps();
  rmSync(workPath(), { recursive: true, force: true });
}
