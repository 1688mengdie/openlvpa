#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { keyOf, translated } from './generate.mjs';

/// The file the table of words stands in, and the file the helpers over it stand in.
const TABLE = 'words.ts';

const READING = 'i18n.ts';

/// The sentences a source states as a word React renders, each with the place it stands at.
function wordsOfSite(text) {
  return translated(text, {}).sites;
}

/// Every source of a tree that states a word React renders: each `.tsx` below the root the payload lands from.
export function sourcesOf(root) {
  const found = [];
  const walk = (at) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const here = join(at, entry.name);
      if (entry.isDirectory()) walk(here);
      else if (entry.name.endsWith('.tsx')) found.push(here);
    }
  };
  if (existsSync(root) && statSync(root).isDirectory()) walk(root);
  return found.sort();
}

/// The sentences a tree states as words React renders, each with the key it is stated under. One sentence states one
/// Chinese word, so a sentence two pages state stands once in the table and both pages read that one entry.
export function sentencesOf(texts) {
  const held = new Map();
  for (const text of texts) {
    for (const site of wordsOfSite(text)) held.set(site.key, site.value);
  }
  return held;
}

/// A value a table states, read off the one file the words stand in: the Chinese word a key stands under. A value that
/// states no Chinese is no word this table carries, so the row it stands in is read as no row at all.
function isChinese(word) {
  return typeof word === 'string' && /[\u3400-\u9fff]/u.test(word);
}

/// The table the words stand under: every Chinese word this repository states under a key of its own. A sentence the
/// tree states and the table states no Chinese for is a word left untranslated, and is reported rather than filled with
/// the English it was read from: a view that reads its own English back through a table is no Chinese view.
export function tableOf(seed) {
  const table = new Map();
  for (const [key, word] of seed) {
    if (isChinese(word)) table.set(key, word);
  }
  return { rows: [...table.entries()].sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0)), stated: table.size, seedRows: seed.size };
}

/// The keys a body names as the words it renders, each with the key it stands under, so a view reads one key per word.
export function keysIn(body, table) {
  const found = new Map();
  for (const site of translated(body, table).sites) found.set(site.value, site.key);
  return [...found.entries()];
}

/// The file the table stands in: every row this repository states, under the key it is read by.
export function tableText(rows) {
  return `export const WORDS = {\n${rows.map(([key, word]) => `  '${key}': '${word.replace(/\\/gu, '\\\\').replace(/'/gu, "\\'").replace(/\r?\n/gu, '\\n')}',`).join('\n')}\n} as const\n`;
}

/// The file the helpers stand in: the table beside it, and the one reader every view names a key through.
export function readingText(seed) {
  const opening = seed.indexOf('\n');
  const body = opening === -1 ? '' : seed.slice(opening);
  const held = /export\s+type\s+Word\s*=/u.test(body) ? body : `${body}\nexport type Word = keyof typeof WORDS\n`;
  return `import { WORDS } from './${TABLE.replace(/\.ts$/u, '')}'\n${held}`;
}

/// The line a site opens with: the reader, and the keys that site names.
export function headText(keys) {
  return `import { ${keys.join(', ')} } from './${READING.replace(/\.ts$/u, '')}'`;
}

export { keyOf };
