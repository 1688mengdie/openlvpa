import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The Chinese word table this repository states: one row per key, read off the data files the words stand in. A key is
 * stated once over the whole set, and the value it stands under is the Chinese a page renders.
 */
export function tableOf(root) {
  const rows = new Map();
  for (const name of readdirSync(root).sort()) {
    if (!name.endsWith('.json')) continue;
    for (const [key, word] of Object.entries(JSON.parse(readFileSync(join(root, name), 'utf8')))) {
      if (typeof word !== 'string') continue;
      if (rows.has(key) && rows.get(key) !== word) {
        throw new Error(`[openalgo-words] ${key} 在两处给出不同的中文：${rows.get(key)} / ${word}`);
      }
      rows.set(key, word);
    }
  }
  if (rows.size === 0) {
    throw new Error(`[openalgo-words] ${root} states no word, and the table a view reads is the one it states`);
  }
  return rows;
}

/** The table as the module a view imports: every row this repository states, under the key it is read by. */
export function tableText(rows) {
  const held = [...rows].sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0));
  return `export const WORDS = {\n${held
    .map(([key, word]) => `  '${key}': '${word.replace(/\\/gu, '\\\\').replace(/'/gu, "\\'").replace(/\r?\n/gu, '\\n')}',`)
    .join('\n')}\n} as const\n`;
}

/** The reader the views name a key through: the table beside it, and the one function that reads a row off it. */
export function readingText(seed) {
  return `import { WORDS } from './words'\n${seed.slice(seed.indexOf('\n'))}`;
}
