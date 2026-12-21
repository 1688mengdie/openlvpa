#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  REPOSITORY_ROOT,
  layDeclaredPackageManager,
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
  payloadProject,
  productRoot,
  seriesHome,
  takeRoot,
  workPath,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildOpenAlgoRuntime, installOpenAlgoDependencies } from './openalgo-payload.mjs';
import { applySeams, seamParts, seamsLaid } from './seams.mjs';

const PAYLOAD_ID = 'openalgo';

const MIRROR_STAMP = '.lvpa-mirror-stamp.json';

const SEAMS_STAMP = '.lvpa-seams-stamp.json';

function take(projects, environment) {
  mkdirSync(workPath(), { recursive: true });
  for (const project of projects) {
    const at = takeRoot(project);
    rmSync(at, { recursive: true, force: true });
    mkdirSync(dirname(at), { recursive: true });
    try {
      run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
    } catch (error) {
      rmSync(at, { recursive: true, force: true });
      throw error;
    }
  }
}

function upstreamHead(project, environment) {
  const said = run('git', ['ls-remote', project.url, `refs/heads/${project.branch}`], REPOSITORY_ROOT, environment);
  return said.read.trim().split(/\s+/u)[0] ?? '';
}

function ensureTrees(projects, environment) {
  const absent = projects.filter((project) => !existsSync(takeRoot(project)));
  if (absent.length > 0) take(absent, environment);
}

function mirrorParts(environment) {
  return compiledProjects().map((project) => [
    project.id,
    `${project.url}\n${project.branch}\n${upstreamHead(project, environment)}`,
  ]);
}

function landMirror(environment) {
  const cwd = mirrorRoot(seriesHome());
  const parts = mirrorParts(environment);
  const plan = planLanded({
    at: cwd,
    parts,
    stamp: MIRROR_STAMP,
    outputExists: () => existsSync(join(cwd, 'Cargo.toml')),
  });
  if (!plan.shouldBuild) return;
  ensureTrees(compiledProjects(), environment);
  landTreeCards();
  stampLanded(cwd, parts, MIRROR_STAMP);
}

function landPayload(payload, environment) {
  ensureTrees([payload], environment);
  installOpenAlgoDependencies(payload, environment);
  buildOpenAlgoRuntime(payload);
}

function landSeams(environment) {
  const cwd = mirrorRoot(seriesHome());
  const parts = seamParts(mirrorParts(environment));
  const plan = planLanded({
    at: cwd,
    parts,
    stamp: SEAMS_STAMP,
    outputExists: () => seamsLaid(parts, SEAMS_STAMP, environment),
  });
  if (!plan.shouldBuild) return;
  ensureTrees(compiledProjects(), environment);
  syncAbsorbedMembers();
  applySeams(environment);
  stampLanded(cwd, parts, SEAMS_STAMP);
}

function expand(environment, payload) {
  landMirror(environment);
  landPayload(payload, environment);
  landSeams(environment);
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
    return payload.id;
  } finally {
    rmSync(workPath(), { recursive: true, force: true });
  }
}
