#!/usr/bin/env node

import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  REPOSITORY_ROOT,
  layDeclaredPackageManager,
  run,
  speakRun,
} from './target-dir.mjs';
import {
  DOWNLOADS_ID,
  compiledProjects,
  landTreeCards,
  productRoot,
  takeRoot,
  workPath,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildOpenAlgoRuntime, installOpenAlgoDependencies } from './openalgo-payload.mjs';
import { applySeams } from './seams.mjs';

const PAYLOAD_ID = 'openalgo';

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

function ensureTrees(projects, environment) {
  const absent = projects.filter((project) => !existsSync(takeRoot(project)));
  if (absent.length > 0) take(absent, environment);
}

function landMirror(environment) {
  ensureTrees(compiledProjects(), environment);
  landTreeCards();
}

function landPayload(payload, environment) {
  ensureTrees([payload], environment);
  installOpenAlgoDependencies(payload, environment);
  buildOpenAlgoRuntime(payload, environment);
}

function landSeams(environment) {
  ensureTrees(compiledProjects(), environment);
  syncAbsorbedMembers();
  applySeams(environment);
}

function expand(environment, payload) {
  rmSync(productRoot(), { recursive: true, force: true });
  landMirror(environment);
  landPayload(payload, environment);
  landSeams(environment);
}

async function installProductDependencies(environment) {
  const cwd = productRoot();
  await speakRun('pnpm', ['install', '--frozen-lockfile'], {
    cwd,
    environment,
    stdio: 'inherit',
    windowsHide: true,
  });
}

function sweepWork() {
  const downloads = workPath(DOWNLOADS_ID);
  for (const entry of readdirSync(workPath(), { withFileTypes: true })) {
    const at = join(workPath(), entry.name);
    if (at === downloads) continue;
    try {
      rmSync(at, { recursive: true, force: true, maxRetries: 5 });
    } catch {}
  }
}

export async function compose(projects, environment) {
  const payload = projects.find((project) => project.id === PAYLOAD_ID);
  mkdirSync(workPath(DOWNLOADS_ID), { recursive: true });
  try {
    expand(environment, payload);
    await layDeclaredPackageManager(environment);
    await installProductDependencies(environment);
    await speakRun('pnpm', ['run', 'desktop-nsh:web'], {
      cwd: productRoot(),
      environment,
      stdio: 'inherit',
      windowsHide: true,
    });
    return payload.id;
  } finally {
    sweepWork();
  }
}