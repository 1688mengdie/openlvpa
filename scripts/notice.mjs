import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { absorbedProjects } from './absorbed-sources.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const NOTICE = 'NOTICE';

const PRODUCT = '{PRODUCT}';

const ITEM = /^\d+\. \S/u;

const FIELD = /^ {3}(?:Remote|Branch|Root):/u;

/** The notice the declared trees state: each item carries its own remote, branch and place below the working root. */
export function noticeFor(projects) {
  const stated = projects.map((project) => ({ id: project.id, remote: project.url, branch: project.branch }));
  const lines = readFileSync(join(REPOSITORY_ROOT, NOTICE), 'utf8').split('\n');
  let at = -1;
  const held = lines.map((line) => {
    if (ITEM.test(line)) at += 1;
    const tree = stated[at];
    if (tree === undefined || !FIELD.test(line)) return line;
    if (line.startsWith('   Remote:')) return `   Remote:    ${tree.remote}`;
    if (line.startsWith('   Branch:')) return `   Branch:    ${tree.branch}`;
    return `   Root:      ${PRODUCT}/${tree.id}`;
  });
  return held.join('\n');
}

export function noticeText() {
  return noticeFor(absorbedProjects());
}
