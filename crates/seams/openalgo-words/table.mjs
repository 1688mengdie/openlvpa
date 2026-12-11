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

/**
 * The table as the module every view reads: its one row set, the key type that names a row, and the one function that
 * takes a row off it. Both the table and the key type stand here, so a view importing either reaches one module.
 */
export function tableText(rows) {
  const held = [...rows].sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0));
  const stated = held
    .map(([key, word]) => `  ${JSON.stringify(key)}: ${JSON.stringify(word)},`)
    .join('\n');
  return `export const WORDS = {\n${stated}\n} as const

export type Word = keyof typeof WORDS

const SLOTS = /\\{([^}]+)\\}/gu

export function wordFor(key: Word, values: Record<string, string | number> = {}): string {
  return WORDS[key].replace(SLOTS, (whole, slot) => (slot in values ? String(values[slot]) : whole))
}
`;
}
