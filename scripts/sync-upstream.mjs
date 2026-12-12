#!/usr/bin/env node

import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';
import { absorbedProjects, statedPlace, takeRoot } from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { applySeams, landBuiltinApps } from './seams.mjs';
import { payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { noticeText } from './notice.mjs';

const WORK_PLACE = '中间区';

function notice() {
  const stated = readFileSync(join(REPOSITORY_ROOT, 'NOTICE'), 'utf8');
  const carried = noticeText();
  if (stated !== carried) {
    throw new Error(`[sync-upstream] NOTICE names the trees this product stands on, and it states none of the ${absorbedProjects().length} tree(s) the declaration carries`);
  }
}

function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    rmSync(at, { recursive: true, force: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
}

function payload(projects) {
  const project = payloadProject(projects, payloadDeclaration());
  syncOpenAlgoFrontend(project);
}

export async function compose(projects, environment) {
  notice();
  take(projects, environment);
  syncAbsorbedMembers();
  applySeams(environment);
  payload(projects);
  landBuiltinApps();
  rmSync(statedPlace(WORK_PLACE), { recursive: true, force: true });
}
