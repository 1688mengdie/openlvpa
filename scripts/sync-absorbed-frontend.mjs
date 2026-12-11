#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { targetDir } from './target-dir.mjs';
import {
  TREE_WORKSPACE_CARD,
  absorbedProjects,
  mechanism,
  mirrorRoot,
  payloadFrontendRoot,
  payloadLandingOf,
} from './absorbed-sources.mjs';
import { payloadDeclaration, payloadProject } from './miniapp-entry.mjs';

export function hostWorkspace() {
  return join(targetDir(), TREE_WORKSPACE_CARD);
}

export function writeFrontendText(card, text) {
  const written = !existsSync(card) || readFileSync(card, 'utf8') !== text;
  writeFileSync(card, text, 'utf8');
  return written;
}

const PACKAGES = /^packages:/u;

function membersOf(text) {
  const inside = [];
  let under = false;
  for (const line of text.split('\n')) {
    if (/^[A-Za-z]/u.test(line)) {
      under = PACKAGES.test(line);
      continue;
    }
    if (!under) continue;
    const named = /^\s*-\s*"?([^"\s]+)"?\s*$/u.exec(line);
    if (named !== null) inside.push(named[1]);
  }
  return inside;
}

/**
 * The one frontend closure: every member the trees' own `pnpm-workspace.yaml` cards state, restated under the place
 * each tree stands at, closed by the root the payload tree is built in. A glob stays a glob and pnpm expands it, so the
 * product states no member list of its own.
 */
export function frontendMembers() {
  const projects = absorbedProjects();
  const carrier = payloadProject(projects, payloadDeclaration());
  const collected = [];
  let carried = 0;
  for (const project of projects) {
    if (mechanism(project) === 'python-payload') continue;
    const card = join(mirrorRoot(project), TREE_WORKSPACE_CARD);
    if (!existsSync(card)) continue;
    const inside = membersOf(readFileSync(card, 'utf8'));
    if (inside.length === 0) continue;
    carried += 1;
    collected.push(...inside.map((entry) => `${project.id}/${entry}`));
  }
  const landing = relative(targetDir(), payloadLandingOf(carrier)).split(sep).join('/');
  const unique = [...new Set([...collected, `${landing}/${payloadFrontendRoot(carrier)}`])].sort();
  const outside = unique.filter((path) => collected.includes(path) && path.startsWith(`${landing}/`));
  if (outside.length > 0) {
    throw new Error(
      `[sync-absorbed-frontend] ${outside.join(', ')} stands below the payload of ${carrier.id} and is also a member the closure ` +
        'carries, and one root is resolved by one set of packages',
    );
  }
  return { nextText: `${['packages:', ...unique.map((path) => `  - ${JSON.stringify(path)}`)].join('\n')}\n`, unique, carrier, carried };
}

export function frontendEntries() {
  const { nextText, unique } = frontendMembers();
  if (unique.length === 0) {
    throw new Error(
      `[sync-absorbed-frontend] no member of any workspace card the trees state stands in ${hostWorkspace()}, and a card stating no ` +
        'member is no closure the install resolves',
    );
  }
  return { nextText, packages: unique.length };
}
