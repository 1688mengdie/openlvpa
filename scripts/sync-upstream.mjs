#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPOSITORY_ROOT, run, speakRun, standRun } from './target-dir.mjs';
import {
  absorbedProjects,
  landTreeCards,
  payloadProject,
  productRoot,
  takeRoot,
  workPath,
} from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildOpenAlgoRuntime, installBuiltinAsset, installOpenAlgoDependencies } from './openalgo-payload.mjs';
import { applySeams } from './seams.mjs';

const PAYLOAD_ID = 'openalgo';

const PROVENANCE_FILE = 'NOTICE';

const STAMP_PREFIX = 'sync: ';

function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
}

function remoteHead(project, environment) {
  const said = standRun('git', ['ls-remote', project.url, `refs/heads/${project.branch}`], { environment }).read.trim();
  const head = said.split(/\s+/u)[0];
  if (head === undefined || head === '') throw new Error(`branch \`${project.branch}\` of ${project.url} states no head`);
  return head;
}

function seedState(environment) {
  const head = standRun('git', ['rev-parse', 'HEAD'], { environment }).read.trim();
  const dirty = standRun('git', ['status', '--porcelain'], { environment }).read.trim();
  return dirty ? `${head}.dirty` : head;
}

function stampLine(projects, environment) {
  const rows = [['seed', seedState(environment)]];
  for (const project of projects) rows.push([project.id, remoteHead(project, environment)]);
  return `${STAMP_PREFIX}${rows.map(([key, value]) => `${key}=${value}`).join(' ')}`;
}

function standingLine() {
  const at = join(productRoot(), PROVENANCE_FILE);
  if (!existsSync(at)) return null;
  return readFileSync(at, 'utf8').split(/\r?\n/u).find((held) => held.startsWith(STAMP_PREFIX)) ?? null;
}

function seatStamp(line) {
  const at = join(productRoot(), PROVENANCE_FILE);
  const kept = readFileSync(at, 'utf8')
    .split(/\r?\n/u)
    .filter((held) => !held.startsWith(STAMP_PREFIX))
    .join('\n')
    .trimEnd();
  writeFileSync(at, `${kept}\n${line}\n`, 'utf8');
}

function expand(projects, environment, payload) {
  rmSync(productRoot(), { recursive: true, force: true });
  rmSync(workPath(), { recursive: true, force: true });
  take(projects, environment);
  installOpenAlgoDependencies(payload, environment);
  buildOpenAlgoRuntime(payload);
  landTreeCards();
  syncAbsorbedMembers();
  installBuiltinAsset(payload);
  applySeams(environment);
}

async function installProductDependencies(environment) {
  const cwd = productRoot();
  if (!existsSync(join(cwd, 'node_modules'))) {
    await speakRun('pnpm', ['install', '--frozen-lockfile'], {
      cwd,
      environment: { ...environment, OPENBITFUN_SKIP_NSH_INSTALL: '1' },
      stdio: 'inherit',
      windowsHide: true,
    });
  }
  await speakRun('node', ['scripts/ci/install-nsh.mjs', '--ensure', '--with-web'], {
    cwd,
    environment,
    stdio: 'inherit',
    windowsHide: true,
  });
  await speakRun('pnpm', ['run', 'desktop-nsh:web'], { cwd, environment, stdio: 'inherit', windowsHide: true });
}

export async function compose(projects, environment) {
  const payload = payloadProject(projects, PAYLOAD_ID);
  const line = stampLine(projects, environment);
  try {
    if (standingLine() !== line) {
      expand(projects, environment, payload);
      seatStamp(line);
    }
    await installProductDependencies(environment);
    return payload.id;
  } finally {
    rmSync(workPath(), { recursive: true, force: true });
  }
}
