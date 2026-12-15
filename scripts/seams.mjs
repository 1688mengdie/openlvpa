import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT, standRun } from './target-dir.mjs';
import { adapterCrates, mirrorRoot, productRoot, readJsonIn, segmentsOf, seriesHome, workPath } from './absorbed-sources.mjs';
import { membersRows } from './sync-absorbed-members.mjs';

/** The one card this repository states of the crates it adds to the tree whose workspace it composes. */
const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

/** The one card this repository states of the statements the product takes over, and of the text written in their place. */
const SEAM_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams.json');

/** The one crate that writes the statements the card states into the product, and the module it hands the product to read them through. */
const REWRITE_CRATE = 'crates/seams/rewrite';

const EDGE_CRATE = 'lvpa_edge';

const CARD = 'Cargo.toml';

const BINARY = process.platform === 'win32' ? 'lvpa-rewrite.exe' : 'lvpa-rewrite';

const SOURCE = /^src\//u;

/**
 * The tree the product carries that the card's crates stand written in: the one base every `crate` and `file` the card states is
 * relative to, read off the product the trees stand laid in.
 */
function seamRoot() {
  return mirrorRoot(seriesHome());
}

/**
 * The statements the product takes over, read off the product the trees stand laid in: every row is a file of a crate of it, the
 * function it stands in, and the words the statement it addresses opens on. A crate, a file, a function or a statement the product
 * no longer holds is a synthesis stop rather than a seam that quietly stands absent.
 */
export function seamSites() {
  if (!existsSync(SEAM_CARD)) throw new Error(`[seams] ${SEAM_CARD} stands nowhere, and it is the one statement of the statements this product takes over`);
  const tree = seamRoot();
  const crates = readJsonIn(SEAM_CARD)?.crates;
  if (!Array.isArray(crates) || crates.length === 0) throw new Error(`[seams] ${SEAM_CARD} names no crate, and a statement is taken over inside one`);
  return crates.map((crate) => {
    const at = segmentsOf(crate?.crate).join('/');
    const card = join(tree, ...segmentsOf(at), CARD);
    if (at === '' || !existsSync(card)) throw new Error(`[seams] ${SEAM_CARD} names ${JSON.stringify(crate?.crate)}, and ${card} states no package`);
    const statements = crate.statements ?? [];
    if (statements.length === 0) throw new Error(`[seams] ${SEAM_CARD} takes over no statement of ${at}`);
    return {
      crate: at,
      statements: statements.map((row) => {
        const file = segmentsOf(row?.file).join('/');
        if (!SOURCE.test(file)) {
          throw new Error(`[seams] ${at} states ${JSON.stringify(row?.file)}, and a statement of it stands in a file below the crate's own src`);
        }
        if (typeof row.function !== 'string' || row.function === '' || typeof row.head !== 'string' || row.head === '' || typeof row.replacement !== 'string' || row.replacement === '') {
          throw new Error(`[seams] ${at} states ${JSON.stringify(row)}, and a statement is a function, the words it opens on and the text written in its place`);
        }
        if (!existsSync(join(tree, ...segmentsOf(at), ...segmentsOf(file)))) {
          throw new Error(`[seams] ${at} states ${file}, and the product holds no such file`);
        }
        return { file, function: row.function, head: row.head, replacement: row.replacement };
      }),
    };
  });
}

/** The one row a crate of the seams states of this product's module: one path, relative to that crate's own card. */
function landEdgeDependency(crate, edge) {
  const card = join(seamRoot(), ...segmentsOf(crate), CARD);
  const path = relative(dirname(card), join(productRoot(), ...segmentsOf(edge.at))).split(sep).join('/');
  return {
    file: relative(seamRoot(), card).split(sep).join('/'),
    table: ['dependencies'],
    key: EDGE_CRATE,
    value: { set: `{ path = ${JSON.stringify(path)} }` },
  };
}

/** The members the product root states, one row each, as the tool that reads a TOML card writes them into the root card. */
function landMembersCard() {
  return membersRows().map((member) => ({
    file: CARD,
    table: ['workspace'],
    key: 'members',
    value: { append: JSON.stringify(member) },
  }));
}

const TABLE = /^\s*\[([^\]]+)\]\s*$/u;

const INLINE = /\{[^}]*\}/u;

const INHERITED = /\bworkspace\s*=\s*true\b/u;

const VERSION = /\bversion\s*=\s*"([^"]*)"/u;

const NAMED = /^"?([A-Za-z0-9_-]+)"?\s*=\s*(.+)$/u;

const DEPENDENCY_TABLE = /(^|\.)dependencies$/u;

/**
 * The root card's dependency table and the keys it states: every key a member reads as inherited is answered there, so a
 * member asking for one the table carries nothing of stops the product at the first build it reaches.
 */
function workspaceCard(text) {
  const lines = text.split('\n');
  const open = lines.findIndex((line) => TABLE.exec(line)?.[1].trim() === 'workspace.dependencies');
  if (open === -1) throw new Error('[seams] the product root card states no [workspace.dependencies] table, and every member reads its inherited keys there');
  const keys = new Set();
  for (let at = open + 1; at < lines.length; at += 1) {
    const trimmed = lines[at].trim();
    if (/^\[/u.test(trimmed)) break;
    const named = NAMED.exec(trimmed);
    if (named !== null) keys.add(named[1]);
  }
  return { lines, keys, open };
}

/** Every dependency row the card states, under the table it states it under. */
function dependencyRows(text) {
  const rows = [];
  let table = '';
  for (const line of text.split('\n')) {
    const head = TABLE.exec(line);
    if (head !== null) {
      table = head[1].trim();
      continue;
    }
    if (!DEPENDENCY_TABLE.test(table)) continue;
    const named = NAMED.exec(line.trim());
    if (named !== null) rows.push({ table, key: named[1], stated: named[2].trim() });
  }
  return rows;
}

/** A member crate's dependency row rewritten to read the workspace key, keeping every qualifier it states beside the version. */
function inheritedRow(stated) {
  return stated.replace(INLINE, (held) => {
    const qualifiers = INLINE.exec(held)[0]
      .slice(1, -1)
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part !== '' && part !== 'workspace = true' && !/^version\s*=/u.test(part));
    return `{ ${[...qualifiers, 'workspace = true'].join(', ')} }`;
  });
}

/** The version a member states for a key the root card carries none of, in the table the card states its own keys in. */
function versionOf(cards, key) {
  for (const card of cards) {
    for (const row of dependencyRows(card)) {
      if (row.key !== key) continue;
      const stated = INLINE.exec(row.stated);
      const found = stated === null ? null : VERSION.exec(stated[0]);
      if (found !== null) return found[1];
    }
  }
  return null;
}

/**
 * The rows that close the root card over every key its members read as inherited: a key the table states nothing of enters
 * it with the version its members state and the member row that stated the version reads the workspace key instead, so one
 * key answers the same way for every member. Keys the table already states stand as they are.
 */
function landWorkspaceKeys() {
  const card = join(productRoot(), CARD);
  const { lines, keys, open } = workspaceCard(readFileSync(card, 'utf8'));
  const members = membersRows().map((member) => {
    const at = join(productRoot(), ...segmentsOf(member), CARD);
    if (!existsSync(at)) throw new Error(`[seams] ${at} stands nowhere, and the member ${member} reads its inherited keys off it`);
    return { at, text: readFileSync(at, 'utf8') };
  });
  const rows = [];
  const added = new Map();
  for (const { at, text } of members) {
    for (const row of dependencyRows(text)) {
      if (!INHERITED.test(row.stated) || keys.has(row.key)) continue;
      if (!added.has(row.key)) {
        const version = versionOf(members.map((held) => held.text), row.key);
        if (version === null) {
          throw new Error(`[seams] ${row.key} is read as a workspace key and stated with no version in any member card, so the product root card cannot state it`);
        }
        added.set(row.key, `{ version = ${JSON.stringify(version)} }`);
      }
      if (!VERSION.test(INLINE.exec(row.stated)?.[0] ?? '')) continue;
      rows.push({
        file: relative(productRoot(), at).split(sep).join('/'),
        table: [row.table],
        key: row.key,
        value: { set: inheritedRow(row.stated) },
      });
    }
  }
  if (added.size > 0) {
    const written = [...lines.slice(0, open + 1), ...[...added].map(([key, value]) => `${key} = ${value}`), ...lines.slice(open + 1)].join('\n');
    writeFileSync(card, written, 'utf8');
  }
  return [
    ...[...added].map(([key, value]) => ({ file: CARD, table: ['workspace', 'dependencies'], key, value: { set: value } })),
    ...rows,
  ];
}

/** The members the product root states, closed over every key they read as inherited, and the rows that state each of them. */
function landWorkspace() {
  return [...landMembersCard(), ...landWorkspaceKeys()];
}

/** The rewrite tool this repository states, copied into the middle place so its build lands there and dissolves with it. */
function carryRewrite() {
  const from = join(REPOSITORY_ROOT, ...segmentsOf(REWRITE_CRATE));
  const to = workPath('tools', 'rewrite');
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, {
    recursive: true,
    filter: (at) => !relative(from, at).split(sep).includes('target'),
  });
  return to;
}

/** The tool built once in the middle place, out of its own card, and the binary it stands built as. */
function buildRewrite(tool, environment) {
  const target = join(tool, 'target');
  standRun('cargo', ['build', '--manifest-path', join(tool, CARD)], {
    cwd: tool,
    environment: { ...environment, CARGO_TARGET_DIR: target },
  });
  const held = join(target, 'debug', BINARY);
  if (!existsSync(held)) throw new Error(`[seams] ${held} stands nowhere after the rewrite tool stands built, and the statements of this product are written by it`);
  return held;
}

/**
 * The statements the card states, written into the product they address: every crate of the card stands stated to read this
 * product's module, then the tool this repository carries is built once in the middle place and run over the tree the card's crates
 * stand stated relative to, and the card itself. The product carries no wrapper and no tool of it; a statement whose address no
 * longer resolves stops the synthesis here.
 */
export function applySeams(environment = process.env) {
  const crates = seamSites();
  const edge = adapterCrates().find((held) => held.name === EDGE_CRATE);
  if (edge === undefined) throw new Error(`[seams] ${ADAPTER_CARD} names no ${EDGE_CRATE}, and every crate of ${SEAM_CARD} stands stated to read it`);
  const edges = crates.map((crate) => landEdgeDependency(crate.crate, edge));
  const changes = workPath('changes.json');
  const rows = [...edges, ...landWorkspace()];
  writeFileSync(changes, `${JSON.stringify({ changes: rows })}\n`, 'utf8');
  const tool = carryRewrite();
  const rewrite = buildRewrite(tool, environment);
  standRun(rewrite, [seamRoot(), SEAM_CARD, changes], { cwd: tool, environment });
  return { crates: crates.map((crate) => crate.crate), edges };
}
