#!/usr/bin/env node

import { mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';
import { frontendHost, frontendProduct, frontendRoot, frontendScript, mechanism, mirrorRoot, takeRoot, workPath } from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { applySeams, landBuiltinApps } from './seams.mjs';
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
 * The page of every tree that carries one, built in the middle place by the tree's own build with the shape of its page stated on
 * top: the middle place is the only place the source of the product stands, it reads the tree above it at the product that tree
 * stands as, and the product carries its page from there.
 */
function frontendBuild(projects, environment) {
  for (const project of projects) {
    if (mechanism(project) !== PAYLOAD_MECHANISM) continue;
    const cwd = frontendRoot(project, takeRoot);
    const { body, base } = frontendScript(project);
    const host = frontendHost(project, takeRoot);
    frontendProduct(project, takeRoot);
    rmSync(host.link, { recursive: true, force: true });
    for (const name of host.names) {
      mkdirSync(dirname(join(host.link, 'node_modules', name)), { recursive: true });
      symlinkSync(join(mirrorRoot(project), 'node_modules', name), join(host.link, 'node_modules', name), 'junction');
    }
    try {
      run('pnpm', ['install', '--frozen-lockfile=false'], cwd, environment);
      run('pnpm', ['run', ...body.split(/\s+/u), '--base', base], cwd, environment);
    } finally {
      rmSync(host.link, { recursive: true, force: true });
    }
  }
}

function payload(projects, environment) {
  const project = payloadProject(projects, payloadDeclaration());
  const built = buildOpenAlgoPayload(project, environment);
  syncOpenAlgoFrontend(project, built);
  return built;
}

export function compose(projects, environment) {
  take(projects, environment);
  syncAbsorbedMembers();
  applySeams(environment);
  frontendBuild(projects, environment);
  const built = payload(projects, environment);
  landBuiltinApps();
  rmSync(workPath(), { recursive: true, force: true });
  return built;
}
