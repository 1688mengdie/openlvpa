import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { productRoot, readJsonIn, rootCardPath, segmentsOf } from './absorbed-sources.mjs';
import { CARRIED_CRATES } from './own-crates.mjs';

/** The one card this repository states of the crates it adds to the tree whose workspace it composes. */
const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

const CARD = 'Cargo.toml';

const MEMBERS = /^\s*members\s*=\s*\[/u;

function adapterCrates() {
  if (!existsSync(ADAPTER_CARD)) {
    throw new Error(`[seams] ${ADAPTER_CARD} stands nowhere, and it is the one statement of the crates this product adds`);
  }
  const held = readJsonIn(ADAPTER_CARD);
  const crates = held?.crates;
  if (!Array.isArray(crates) || crates.length === 0) {
    throw new Error(`[seams] ${ADAPTER_CARD} names no crate, and every crate it names stands below the tree it is added to`);
  }
  return crates.map((crate) => {
    const at = segmentsOf(crate?.at).join('/');
    const card = join(REPOSITORY_ROOT, ...segmentsOf(at), CARD);
    if (at === '' || !existsSync(card)) throw new Error(`[seams] ${ADAPTER_CARD} names ${JSON.stringify(crate?.at)}, and ${card} states no package`);
    const named = /^\s*name\s*=\s*"([^"]+)"/mu.exec(readFileSync(card, 'utf8'));
    if (named === null) throw new Error(`[seams] ${card} states no package name, and the member row of a crate is read off it`);
    return { at, name: named[1] };
  });
}

function memberRowsOf(text) {
  const lines = text.split('\n');
  const open = lines.findIndex((line) => MEMBERS.test(line));
  if (open === -1) return { lines, open };
  const close = lines[open].trim().endsWith(']') ? open + 1 : lines.findIndex((line, at) => at > open && /^\s*\]/u.test(line));
  return { lines, open, close };
}

/** The tree's own card, with every crate this repository adds stated as a member of the workspace that builds the tree. */
export function composedCard() {
  const text = readFileSync(rootCardPath(), 'utf8');
  const { lines, open, close } = memberRowsOf(text);
  if (open === -1 || close === -1) throw new Error(`[seams] ${rootCardPath()} states no members, and a crate this repository adds is a member of it`);
  const held = new Set([...lines.slice(open, close).join('\n').matchAll(/"([^"]*)"/gu)].map((found) => found[1]));
  const rows = [...adapterCrates().map((crate) => crate.at), ...Object.values(CARRIED_CRATES)]
    .filter((at) => !held.has(at))
    .map((at) => `    ${JSON.stringify(at)},`);
  lines.splice(close, 0, ...rows);
  return lines.join('\n');
}

/** Every crate this repository adds, copied whole into the tree at the directory it stands at in this repository. */
export function landAdapters() {
  const held = [];
  for (const crate of adapterCrates()) {
    const from = join(REPOSITORY_ROOT, ...segmentsOf(crate.at));
    const to = join(productRoot(), ...segmentsOf(crate.at));
    cpSync(from, to, {
      recursive: true,
      filter: (at) => !relative(from, at).split(sep).includes('target'),
    });
    held.push(`${crate.at}:${crate.name}`);
  }
  mkdirSync(dirname(rootCardPath()), { recursive: true });
  writeFileSync(rootCardPath(), composedCard(), 'utf8');
  return held;
}
