#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  REPOSITORY_ROOT,
  layDeclaredPackageManager,
  run,
  speakRun,
} from './target-dir.mjs';
import {
  landAdapters,
  landTreeCards,
  productRoot,
  takeRoot,
  workPath,
} from './absorbed-sources.mjs';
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

function verifyLnfuSource(projects) {
  const lnfu = projects.find((project) => project.id === 'lnfu');
  const ruleFile = join(takeRoot(lnfu), 'crates/framework/shell/rustc-wrapper/src/rules/agent_unlock_seam.rs');
  const text = readFileSync(ruleFile, 'utf8');
  for (const name of ['SwarmPlanner', 'SwarmWorker', 'SwarmReviewer']) {
    if (!text.includes(name)) throw new Error(`[sync-upstream] lnfu rule ${ruleFile} holds no ${name}`);
  }
}

function landPayload(payload, environment) {
  installOpenAlgoDependencies(payload, environment);
  buildOpenAlgoRuntime(payload, environment);
}

function landSeams(environment) {
  landAdapters();
  applySeams(environment);
}

function expand(projects, environment, payload) {
  ensureTrees(projects, environment);
  rmSync(productRoot(), { recursive: true, force: true });
  landTreeCards();
  landPayload(payload, environment);
  verifyLnfuSource(projects);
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
  await speakRun('pnpm', ['run', 'desktop-nsh:web'], {
    cwd,
    environment,
    stdio: 'inherit',
    windowsHide: true,
  });
}

function sweepWork() {
  rmSync(workPath(), { recursive: true, force: true, maxRetries: 5 });
}

export async function compose(projects, environment) {
  const payload = projects.find((project) => project.id === PAYLOAD_ID);
  try {
    expand(projects, environment, payload);
    await layDeclaredPackageManager(environment);
    await installProductDependencies(environment);
    return payload.id;
  } finally {
    sweepWork();
  }
}
