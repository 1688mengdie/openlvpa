#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { REPOSITORY_ROOT, pnpmEnvironment, run } from './target-dir.mjs';
import { absorbedProjects, mechanism, mirrorRoot, seedAt, takeRoot, userRoot } from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { layHarness } from './seams.mjs';
import { buildWrapper, cratesLock } from './install-rustc-wrapper.mjs';
import { wrapperBinary, wrapperCard } from './build-environment.mjs';
import { payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { noticeText } from './notice.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';

/**
 * The notice every copy of this product carries: each tree it names stands where the declaration states it, so a notice
 * that names a place of its own is no notice of this product, and this one stops before it takes anything.
 */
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
  console.log(`[sync-upstream] take: ${projects.map((project) => project.id).join(', ')} stand taken`);
}

/**
 * The one directory the host reads its user data below, which is the place this chain states: `get_user_config_root()` is the
 * root the host states, and the payload is released where the host reads it.
 */
function hostEnvironment() {
  return { OPENBITFUN_USER_ROOT: userRoot() };
}

function payload(projects, environment) {
  const declared = payloadDeclaration();
  const project = payloadProject(projects, declared);
  const laid = (view, site) => {
    const at = join(mirrorRoot({ id: view.id }), ...site.file.split('/'));
    if (!existsSync(at)) {
      throw new Error(`[sync-upstream] ${view.id}/${site.file} states the words a page speaks, and no file the take laid stands there`);
    }
    return seedAt(site.writes);
  };
  for (const { id, at } of syncOpenAlgoFrontend(project, environment, laid)) {
    console.log(`[sync-upstream] payload: ${id} stands landed, and the bundle the host embeds stands at ${relative(REPOSITORY_ROOT, at)}`);
  }
}

function fronts(projects, environment) {
  for (const project of projects) {
    if (mechanism(project) === 'python-payload') continue;
    const held = pnpmEnvironment(environment);
    run(process.execPath, [pnpmEntry(held), 'install', '--ignore-scripts', `--dir=${mirrorRoot(project)}`], mirrorRoot(project), held);
  }
}

export async function compose(projects, environment) {
  notice();
  take(projects, environment);
  syncAbsorbedMembers();
  const held = layHarness(projects);
  console.log(`[sync-upstream] seams: ${held.declarations} declaration(s) stand laid, and ${held.units.length} unit(s) of the trees stand held`);
  buildWrapper(environment);
  wrapperCard();
  cratesLock(environment);
  console.log(`[sync-upstream] wrapper: ${wrapperBinary()} is the one RUSTC_WRAPPER the environment carries, and ${relative(REPOSITORY_ROOT, wrapperCard())} is the same value for the builds that read a card`);
  fronts(projects, environment);
  payload(projects, hostEnvironment());
}
