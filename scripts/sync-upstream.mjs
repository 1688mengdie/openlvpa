#!/usr/bin/env node

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';
import { frontendProduct, frontendRoot, frontendScript, mechanism, mirrorRoot, segmentsOf, takeRoot, workPath } from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { applySeams, landBuiltinApps } from './seams.mjs';
import { payloadDeclaration, payloadProject, syncOpenAlgoFrontend } from './miniapp-entry.mjs';
import { buildOpenAlgoPayload } from './openalgo-payload.mjs';
import { wordsBeside } from './word-css.mjs';

const PAYLOAD_MECHANISM = 'python-payload';

const ENTRY = /^\s*import\s+["'](\.\/[^"']+\.css)["']/u;

const ENTERED = 'src/main.tsx';

/** The style the page of this app opens on, read off the one module the build of that page starts at. */
function pageStyle(root) {
  const found = ENTRY.exec(readFileSync(join(root.root, ...segmentsOf(root.path), ENTERED), 'utf8'));
  if (found === null) throw new Error(`[sync-upstream] ${root.path} builds its page from a module that opens no style of its own, and the words this repository states stand in that style`);
  return join(root.root, ...segmentsOf(root.path), 'src', found[1].replace(/^\.\//u, ''));
}

function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    rmSync(at, { recursive: true, force: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
}

/** The words the page of this app is said in, laid where the build of it reads them, and taken back off the tree once that build has answered them. */
function wordsAround(project, root, build) {
  const said = wordsBeside(join(REPOSITORY_ROOT, ...segmentsOf(payloadDeclaration().words)), pageStyle(root), root.base);
  writeFileSync(said.style, said.text, 'utf8');
  writeFileSync(said.opened, said.openedText, 'utf8');
  try {
    return build();
  } finally {
    writeFileSync(said.opened, readFileSync(said.opened, 'utf8').slice(said.openedLines), 'utf8');
    rmSync(said.style, { force: true });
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
    run('pnpm', ['install', '--frozen-lockfile=false'], root.root, environment);
    wordsAround(project, root, () => run('pnpm', ['run', ...body.split(/\s+/u), '--base', root.base], root.root, environment));
    frontendProduct(project);
  }
}

function payload(projects, environment) {
  const project = payloadProject(projects, payloadDeclaration());
  const built = buildOpenAlgoPayload(project, environment);
  syncOpenAlgoFrontend(project, built);
  return built;
}

export async function compose(projects, environment) {
  take(projects, environment);
  syncAbsorbedMembers();
  applySeams(environment);
  frontendBuild(projects, environment);
  const built = payload(projects, environment);
  landBuiltinApps();
  rmSync(workPath(), { recursive: true, force: true });
  return built;
}
