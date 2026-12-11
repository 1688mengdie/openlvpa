#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { REPOSITORY_ROOT, pnpmEnvironment, run } from './target-dir.mjs';
import { absorbedProjects, mechanism, mirrorRoot, takeRoot, userRoot } from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { buildEdge, buildWrapper, cratesLock } from './install-rustc-wrapper.mjs';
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

function payload(projects) {
  const declared = payloadDeclaration();
  const project = payloadProject(projects, declared);
  for (const { id, at } of syncOpenAlgoFrontend(project)) {
    console.log(`[sync-upstream] payload: ${id} stands landed at ${relative(REPOSITORY_ROOT, at)}`);
  }
}

function fronts(projects, environment) {
  for (const project of projects) {
    if (mechanism(project) === 'python-payload') continue;
    const held = pnpmEnvironment(environment);
    run(process.execPath, [pnpmEntry(held), 'install', '--ignore-scripts', `--dir=${mirrorRoot(project)}`], mirrorRoot(project), held);
  }
}

/**
 * The chain, in the one order the product reads it: the trees stand taken, the card of every workspace of them stands
 * written, every front end of them stands installed, the lock of the product stands resolved, the module every crate of
 * the product is built with stands built from that lock, and the wrapper that hands the module to the compiler stands
 * built from it too.
 */
export async function compose(projects, environment) {
  notice();
  take(projects, environment);
  const held = syncAbsorbedMembers();
  console.log(`[sync-upstream] members: ${held.adapters.length} crate(s) this repository adds stand as members beside the ${held.cards} tree(s) taken`);
  fronts(projects, environment);
  cratesLock(environment);
  buildWrapper(environment);
  wrapperCard();
  buildEdge(environment);
  console.log(`[sync-upstream] wrapper: ${wrapperBinary()} is the one RUSTC_WRAPPER the environment carries, and ${relative(REPOSITORY_ROOT, wrapperCard())} is the same value for the builds that read a card`);
  payload(projects);
}
