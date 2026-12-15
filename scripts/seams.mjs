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

const VERSION = /^version\s*=\s*"([^"]*)"$/u;

const PATH = /^path\s*=\s*"([^"]*)"$/u;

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

/**
 * The qualifiers a member states beside the version of a key, and the entry the root card answers every member with: the
 * version the member states, or the path of the crate the key names when it stands in the product the tree lays.
 */
function statedParts(stated, key, file) {
  const held = INLINE.exec(stated);
  if (held === null) return { answered: JSON.stringify(stated.replace(/^"|"$/gu, '')), qualifiers: [] };
  let version = null;
  let path = null;
  const qualifiers = [];
  for (const part of held[0].slice(1, -1).split(',').map((one) => one.trim()).filter((one) => one !== '')) {
    const found = VERSION.exec(part);
    const located = PATH.exec(part);
    if (found !== null) version = found[1];
    else if (located !== null) path = located[1];
    else qualifiers.push(part);
  }
  if (path !== null) {
    const at = join(dirname(join(productRoot(), ...segmentsOf(file))), ...segmentsOf(path), CARD);
    if (!existsSync(at)) return { answered: null, qualifiers };
    const taken = /^\s*name\s*=\s*"([^"]+)"/mu.exec(readFileSync(at, 'utf8'))?.[1];
    if (taken !== key) return { answered: null, qualifiers };
    return {
      answered: `{ path = ${JSON.stringify(relative(productRoot(), dirname(at)).split(sep).join('/'))} }`,
      qualifiers,
    };
  }
  if (version === null) return { answered: null, qualifiers };
  return { answered: `{ version = ${JSON.stringify(version)} }`, qualifiers };
}

/**
 * The keys that close the root card over every key its members read as inherited: a key the table states nothing of enters
 * it with the value its members state — the version of the key, or the path of the crate of that name the product holds —
 * and every member row that states that key reads the workspace key instead, so one key answers the same way for every
 * member. Keys the table already states stand as they are.
 */
function landWorkspaceKeys() {
  const card = join(productRoot(), CARD);
  const { lines, keys, open } = workspaceCard(readFileSync(card, 'utf8'));
  const members = membersRows().map((member) => {
    const at = join(productRoot(), ...segmentsOf(member), CARD);
    if (!existsSync(at)) throw new Error(`[seams] ${at} stands nowhere, and the member ${member} reads its inherited keys off it`);
    return { at, file: relative(productRoot(), at).split(sep).join('/'), rows: dependencyRows(readFileSync(at, 'utf8')) };
  });
  const closed = new Map();
  const stated = new Map();
  for (const { file, rows } of members) {
    for (const row of rows) {
      if (keys.has(row.key)) continue;
      const { answered, qualifiers } = statedParts(row.stated, row.key, file);
      if (answered !== null) {
        if (!closed.has(row.key)) closed.set(row.key, answered);
        if (closed.get(row.key) !== answered) {
          throw new Error(`[seams] ${row.key} stands as ${closed.get(row.key)} in the product root card and as ${answered} in ${file}, and one key answers every member one way`);
        }
      }
      if (!stated.has(row.key)) stated.set(row.key, qualifiers);
    }
  }
  const added = [...closed];
  const rows = [];
  for (const { file, rows: held } of members) {
    for (const row of held) {
      if (keys.has(row.key) || !closed.has(row.key)) continue;
      rows.push({
        file,
        table: [row.table],
        key: row.key,
        value: { set: `{ ${[...(stated.get(row.key) ?? []), 'workspace = true'].join(', ')} }` },
      });
    }
  }
  for (const { at, rows: held } of members) {
    for (const row of held) {
      if (keys.has(row.key) || closed.has(row.key)) continue;
      throw new Error(`[seams] ${row.key} is read as a workspace key by ${at}, and no member card states a version of it or the path of a crate of that name for the product root card to answer with`);
    }
  }
  if (added.length > 0) {
    const written = [...lines.slice(0, open + 1), ...added.map(([key, value]) => `${key} = ${value}`), ...lines.slice(open + 1)].join('\n');
    writeFileSync(card, written, 'utf8');
  }
  return [
    ...added.map(([key, value]) => ({ file: CARD, table: ['workspace', 'dependencies'], key, value: { set: value } })),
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
