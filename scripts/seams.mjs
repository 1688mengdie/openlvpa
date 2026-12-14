import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT, standRun } from './target-dir.mjs';
import { mirrorRoot, productRoot, readJsonIn, segmentsOf, seriesHome, workPath } from './absorbed-sources.mjs';

/** The one card this repository states of the crates it adds to the tree whose workspace it composes. */
const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

/** The one card this repository states of the apps it adds to the tree's own built-in manifest. */
const BUILTIN_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'builtin-apps.json');

/** The one card this repository states of the statements the product takes over, and of the text written in their place. */
const SEAM_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams.json');

/** The one crate that writes the statements the card states into the product, and the module it hands the product to read them through. */
const REWRITE_CRATE = 'crates/seams/rewrite';

const EDGE_CRATE = 'lvpa_edge';

const CARD = 'Cargo.toml';

const BINARY = process.platform === 'win32' ? 'lvpa-rewrite.exe' : 'lvpa-rewrite';

const MEMBER = /^\s*name\s*=\s*"([^"]+)"/mu;

const SOURCE = /^src\//u;

/** The table a built-in manifest states its apps in, and the field names one row of it carries. */
const BUILTIN_TABLE = /^\s*pub\s+static\s+BUILTIN_APPS\b/u;

const BUILTIN_FIELDS = Object.freeze(['meta_json', 'html', 'css', 'ui_js', 'worker_js', 'esm_dependencies_json', 'web']);

const SUFFIXES = Object.freeze({
  meta_json: 'meta.json',
  html: 'source/index.html',
  css: 'source/style.css',
  ui_js: 'source/ui.js',
  worker_js: 'source/worker.js',
  esm_dependencies_json: 'source/esm_dependencies.json',
});

/** The row a manifest states one app at: the asset directory the card below us names, and its source files beside it. */
function builtinRow(at) {
  const fields = BUILTIN_FIELDS.map((field) =>
    field === 'web'
      ? `        web: include_dir!(${JSON.stringify(`${at}/source/web`)}),`
      : `        ${field}: include_str!(${JSON.stringify(`${at}/${SUFFIXES[field]}`)}),`,
  );
  const card = readJsonIn(join(REPOSITORY_ROOT, ...segmentsOf(at), 'meta.json'));
  return [`    BuiltinMiniAppBundle {`, `        id: ${JSON.stringify(card.id)},`, `        version: ${card.version},`, ...fields, `    },`].join('\n');
}

/** The card of the apps this repository adds: the manifest it states them in, and the directory of each one. */
function builtinApps() {
  if (!existsSync(BUILTIN_CARD)) return null;
  const held = readJsonIn(BUILTIN_CARD);
  const manifest = segmentsOf(held?.manifest).join('/');
  const apps = (held?.apps ?? []).map((at) => segmentsOf(at).join('/'));
  if (manifest === '' || apps.length === 0) {
    throw new Error(`[seams] ${BUILTIN_CARD} states no manifest and no app, so it names no built-in app of this product`);
  }
  return { manifest, apps };
}

/**
 * The tree's own built-in manifest with every app this repository adds stated as one row of it: the row stands in the
 * table the manifest states its apps in, at the asset directory this repository puts that app's bundle at. One card, one
 * row: a directory the manifest already names stands stated once however often the chain runs.
 */
export function builtinManifest(text) {
  const apps = builtinApps();
  if (apps === null) return text;
  const lines = text.split('\n');
  const open = lines.findIndex((line) => BUILTIN_TABLE.test(line));
  if (open === -1) throw new Error(`[seams] ${apps.manifest} states no table of built-in apps, and every app this repository adds is a row of it`);
  const close = lines.findIndex((line, at) => at > open && /^\s*\];/u.test(line)) + 1;
  const rows = apps.apps.flatMap((at) => builtinRow(at).split('\n')).filter((line) => line.trim() !== '');
  return [...lines.slice(0, close), ...rows, ...lines.slice(close)].join('\n');
}

/** Every app this repository adds, written into the one manifest the host reads its built-in apps off: the card stands written as stated, never appended to. */
export function landBuiltinApps() {
  const apps = builtinApps();
  if (apps === null) return [];
  const manifest = join(mirrorRoot(seriesHome()), ...segmentsOf(apps.manifest));
  writeFileSync(manifest, builtinManifest(readFileSync(manifest, 'utf8')), 'utf8');
  return apps.apps;
}

/**
 * The crates this repository adds to the product: the name each one is named by, and the directory it stands at below the
 * product root. One card states them once, and a name it states is the name the crate's own card states.
 */
function adapterCrates() {
  if (!existsSync(ADAPTER_CARD)) {
    throw new Error(`[seams] ${ADAPTER_CARD} stands nowhere, and it is the one statement of the crates this product adds`);
  }
  const crates = readJsonIn(ADAPTER_CARD)?.crates;
  if (!Array.isArray(crates) || crates.length === 0) {
    throw new Error(`[seams] ${ADAPTER_CARD} names no crate, and every crate it names stands below the tree it is added to`);
  }
  const named = new Set();
  return crates.map((crate) => {
    const name = crate?.name;
    const at = segmentsOf(crate?.at).join('/');
    if (typeof name !== 'string' || name === '' || at === '') {
      throw new Error(`[seams] ${ADAPTER_CARD} states ${JSON.stringify(crate)}, and a crate it adds stands stated by a name and a directory`);
    }
    if (named.has(name)) throw new Error(`[seams] ${ADAPTER_CARD} names two crates ${name}, so the one that answers to it is no one`);
    named.add(name);
    const card = join(REPOSITORY_ROOT, ...segmentsOf(at), CARD);
    const stated = existsSync(card) ? MEMBER.exec(readFileSync(card, 'utf8'))?.[1] : undefined;
    if (stated !== name) {
      throw new Error(`[seams] ${ADAPTER_CARD} names ${name} at ${at}, and ${card} states the package ${JSON.stringify(stated)} there`);
    }
    return { name, at };
  });
}

/** Every crate this repository adds, copied whole into the product at the directory the one card states it at. */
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
  return held;
}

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
  const lines = readFileSync(card, 'utf8').split('\n');
  const open = lines.findIndex((line) => /^\s*\[dependencies\]\s*$/u.test(line));
  if (open === -1) throw new Error(`[seams] ${card} states no [dependencies] table, and ${crate} reads ${EDGE_CRATE} through one`);
  const close = lines.findIndex((line, at) => at > open && /^\s*\[/u.test(line));
  const end = close === -1 ? lines.length : close;
  const key = new RegExp(`^\\s*${EDGE_CRATE}\\s*=`, 'u');
  if (lines.slice(open + 1, end).some((line) => key.test(line))) {
    throw new Error(`[seams] ${card} states ${EDGE_CRATE} already, and the one row it states of it stands written once`);
  }
  const path = relative(dirname(card), join(productRoot(), ...segmentsOf(edge.at))).split(sep).join('/');
  const row = `${EDGE_CRATE} = { path = ${JSON.stringify(path)} }`;
  const written = [...lines.slice(0, end), row, ...lines.slice(end)];
  writeFileSync(card, written.join('\n'), 'utf8');
  return `${crate}: ${row}`;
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
  const tool = carryRewrite();
  const rewrite = buildRewrite(tool, environment);
  standRun(rewrite, [seamRoot(), SEAM_CARD], { cwd: tool, environment });
  return { crates: crates.map((crate) => crate.crate), edges };
}
