import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/// The Chinese word table this repository states: the words a page renders, each under a key of its own, read off the
/// data files the words stand in. A key is stated once, and the value it stands under is Chinese: a translation is not
/// a quantity any source shape yields, so the words are data carried here rather than anything read off the tree.
export function seedOf(root) {
  const held = new Map();
  for (const name of readdirSync(root).sort()) {
    if (!name.endsWith('.json')) continue;
    for (const [key, word] of Object.entries(JSON.parse(readFileSync(join(root, name), 'utf8')))) {
      if (typeof word !== 'string') continue;
      if (held.has(key) && held.get(key) !== word) throw new Error(`键 ${key} 在两处给出不同的中文：${held.get(key)} / ${word}`);
      held.set(key, word);
    }
  }
  return held;
}
