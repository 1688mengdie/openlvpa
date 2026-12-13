import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const NOTICE_AT = new URL('../NOTICE', import.meta.url);

const ITEM = /^\d+\. \S/u;

const FIELD = /^ {3}(Remote|Branch|Root):\s+(.*)$/u;

/**
 * The notice this product ships, off the one card it stands in: an item states the remote of the tree it names, and a
 * `Branch` or a `Root` row states what the declaration and the product state of that tree. A row either matches both or
 * stops the chain here, and the product copies this same card, so the card is the notice as it ships.
 */
export function noticeFor(projects) {
  const lines = readFileSync(NOTICE_AT, 'utf8').split('\n');
  const held = [];
  const named = new Set();
  let tree;
  for (const line of lines) {
    if (ITEM.test(line)) {
      tree = undefined;
      held.push(line);
      continue;
    }
    const field = FIELD.exec(line);
    if (field === null) {
      held.push(line);
      continue;
    }
    const [, key, value] = field;
    if (key === 'Remote') {
      tree = projects.find((project) => project.url === value);
      if (tree === undefined) throw new Error(`[notice] ${NOTICE_AT.pathname} states the remote ${JSON.stringify(value)}, and no tree this product ships stands on it`);
      if (named.has(tree)) throw new Error(`[notice] ${NOTICE_AT.pathname} names the tree ${tree.id} twice, and one tree stands in one item`);
      named.add(tree);
      held.push(line);
      continue;
    }
    if (tree === undefined) throw new Error(`[notice] ${NOTICE_AT.pathname} states ${key} before it states the remote of the tree the item is about`);
    const stated = key === 'Branch' ? tree.branch : relative(REPOSITORY_ROOT, tree.root).split('\\').join('/');
    if (value !== stated) throw new Error(`[notice] ${NOTICE_AT.pathname} states the ${key} of the tree ${tree.id} as ${JSON.stringify(value)}, and the product stands it at ${JSON.stringify(stated)}`);
    held.push(`   ${key}:`.padEnd(14) + stated);
  }
  if (named.size !== projects.length) {
    throw new Error(`[notice] ${NOTICE_AT.pathname} names ${named.size} tree(s), and the declaration carries ${projects.length}`);
  }
  return held.join('\n');
}
