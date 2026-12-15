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

const NAMED = /^"?([A-Za-z0-9_-]+)"?\s*=\s*(.+)$/u;

const DEPENDENCY_TABLE = /(^|\.)dependencies$/u;

const INLINE = /\{[^}]*\}/u;

const INHERITS = /(^|[^A-Za-z0-9_-])workspace\s*=\s*true([^A-Za-z0-9_-]|$)/u;

const DOTTED_INHERITS = /^"?([A-Za-z0-9_-]+)"?\.\s*workspace\s*=\s*true$/u;

/**
 * The root card's dependency table and the keys it states: the one answer every member reads its inherited keys off.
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
  return keys;
}

/** Every dependency row the card states that reads its key as inherited, under the table it states it under. */
function inheritedRows(text) {
  const rows = [];
  let table = '';
  for (const line of text.split('\n')) {
    const head = TABLE.exec(line);
    if (head !== null) {
      table = head[1].trim();
      continue;
    }
    if (!DEPENDENCY_TABLE.test(table)) continue;
    const trimmed = line.trim();
    const dotted = DOTTED_INHERITS.exec(trimmed);
    if (dotted !== null) {
      rows.push({ key: dotted[1] });
      continue;
    }
    const named = NAMED.exec(trimmed);
    if (named === null) continue;
    const held = INLINE.exec(named[2]);
    if (held !== null && INHERITS.test(held[0])) rows.push({ key: named[1] });
  }
  return rows;
}

/**
 * Every key a member card of the product reads as inherited, answered by the product root card: a key the table states
 * nothing of stops the product here, named together with the member card that reads it. A key the table answers stands as
 * it is, and a member row that states a version or a path of its own stands as it is.
 */
function landWorkspaceKeys() {
  const card = join(productRoot(), CARD);
  const keys = workspaceCard(readFileSync(card, 'utf8'));
  for (const member of membersRows()) {
    const at = join(productRoot(), ...segmentsOf(member), CARD);
    if (!existsSync(at)) throw new Error(`[seams] ${at} stands nowhere, and the member ${member} reads its inherited keys off it`);
    for (const row of inheritedRows(readFileSync(at, 'utf8'))) {
      if (keys.has(row.key)) continue;
      throw new Error(`[seams] ${at} reads ${row.key} as a workspace key, and the product root card states no such key in [workspace.dependencies]`);
    }
  }
}

/** The members the product root states, and the row each of them lands as. */
function landWorkspace() {
  landWorkspaceKeys();
  return landMembersCard();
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
