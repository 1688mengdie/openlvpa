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
 * The table as one entry per line, read straight off the file the chain writes: the same rows, the same type, and the
 * same function that takes a row off it. The table is written, never parsed back, so a key that reads as a number in
 * source and a key that reads as a string stay the one module.
 */
export function tableText(rows) {
  const held = [...rows].sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0));
  const stated = held.map(([key, word]) => `  ${JSON.stringify(key)}: ${JSON.stringify(word)},`).join('\n');
  return [
    'export const WORDS = {',
    stated,
    '}',
    '',
    'export function wordFor(key: string, values: Record<string, string | number> = {}): string {',
    '  return (WORDS as Record<string, string>)[key].replace(/\\{([^}]+)\\}/gu, (whole: string, slot: string) => (slot in values ? String(values[slot]) : whole))',
    '}',
    '',
  ].join('\n');
}
