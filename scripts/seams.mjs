import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { mirrorRoot, productRoot, readJsonIn, rootCardPath, segmentsOf, seedRoot, seriesHome } from './absorbed-sources.mjs';
import { CARRIED_CRATES, PROVIDER_CRATES } from './own-crates.mjs';

/** The one card this repository states of the crates it adds to the tree whose workspace it composes. */
const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

/** The one card this repository states of the apps it adds to the tree's own built-in manifest. */
const BUILTIN_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'builtin-apps.json');

/** The one card this repository states of the sites the product takes over, and of the bodies written in their place. */
const SEAM_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams.json');

const CARD = 'Cargo.toml';

const MEMBERS = /^\s*members\s*=\s*\[/u;

/** The table a built-in manifest states its apps in, and the field names one row of it carries. */
const BUILTIN_TABLE = /^\s*pub\s+static\s+BUILTIN_APPS\b/u;

const BUILTIN_FIELDS = Object.freeze(['meta_json', 'html', 'css', 'ui_js', 'worker_js', 'esm_dependencies_json']);

const SUFFIXES = Object.freeze({ meta_json: 'meta.json', html: 'index.html', css: 'style.css', ui_js: 'ui.js', worker_js: 'worker.js', esm_dependencies_json: 'esm_dependencies.json' });

/** The row a manifest states one app at: the asset directory the card below us names, and its source files beside it. */
function builtinRow(at) {
  const fields = BUILTIN_FIELDS.map((field) => `        ${field}: include_str!(${JSON.stringify(`${at}/source/${SUFFIXES[field]}`)}),`);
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
  const rows = [...adapterCrates().map((crate) => crate.at), ...Object.values(CARRIED_CRATES), ...PROVIDER_CRATES].map((at) => `    ${JSON.stringify(at)},`);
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

/**
 * The sites the product takes over, read off the take of the tree it composes: every crate the card names is looked for in
 * that tree, and every site the crate states is looked for by the function the host states its transport face in. A site the
 * tree no longer holds is a build stop rather than a seam that quietly stands absent.
 */
export function seamSites() {
  if (!existsSync(SEAM_CARD)) throw new Error(`[seams] ${SEAM_CARD} stands nowhere, and it is the one statement of the sites this product takes over`);
  const held = readJsonIn(SEAM_CARD);
  const tree = seedRoot(seriesHome());
  const crates = held?.crates;
  if (!Array.isArray(crates) || crates.length === 0) throw new Error(`[seams] ${SEAM_CARD} names no crate, and a site is taken over inside one`);
  return crates.map((crate) => {
    const card = join(tree, ...segmentsOf(crate.crate), CARD);
    if (!existsSync(card)) throw new Error(`[seams] ${SEAM_CARD} names ${JSON.stringify(crate.crate)}, and ${card} states no package`);
    if (!Array.isArray(crate.sites) || crate.sites.length === 0) throw new Error(`[seams] ${SEAM_CARD} names no site of ${crate.crate}`);
    const sites = crate.sites.map((site) => {
      const at = segmentsOf(site.at).join('/');
      const source = join(tree, ...segmentsOf(crate.crate), ...segmentsOf(at));
      if (!existsSync(source)) throw new Error(`[seams] ${SEAM_CARD} names ${JSON.stringify(site.at)} of ${crate.crate}, and ${source} stands nowhere in the take`);
      if (!readFileSync(source, 'utf8').includes(site.item)) throw new Error(`[seams] ${SEAM_CARD} takes over ${site.item} of ${crate.crate}, and ${at} names no such function`);
      const file = join(REPOSITORY_ROOT, ...segmentsOf(crate.bodies), `${site.item}.rs`);
      if (!existsSync(file)) throw new Error(`[seams] ${SEAM_CARD} takes over ${site.item} of ${crate.crate}, and ${file} states no body for it`);
      const body = readFileSync(file, 'utf8');
      if (!body.includes(site.item)) throw new Error(`[seams] ${file} states no ${site.item}, and the name a site answers by is the body's own`);
      return { at, item: site.item, body };
    });
    return { crate: crate.crate, sites };
  });
}

/**
 * The four sites of the product's one transport face, as the wrapper carries them: the crate they land in, the file, the
 * function taken over, and the body written in its place. Every body is one file of this repository, laid whole where the
 * host states the transport for that build.
 */
export function transportSites() {
  const crates = seamSites();
  const face = crates.find((crate) => crate.sites.length > 0 && crate.sites.every((site) => TAKEN.includes(site.item)));
  if (face === undefined) throw new Error(`[seams] ${SEAM_CARD} states no crate carrying the four sites of the transport face`);
  const arms = crates.filter((crate) => crate.crate !== face.crate).map((crate) => ({ crate: crate.crate, sites: face.sites }));
  return [face, ...arms];
}

const TAKEN = Object.freeze(['create_model_http_client', 'create_http_client', 'execute_sse_request', 'execute_sse_request_with_http_fallback']);

/**
 * The card the wrapper reads its sites off, written at the product root so a build of the product carries them there and
 * never here: one row per crate, and the bodies inlined as the strings the wrapper writes.
 */
export function seamCard() {
  const crates = transportSites();
  const stated = crates.map((crate) => ({
    crate: crate.crate,
    sites: crate.sites.map((site) => ({ at: site.at, item: site.item, body: site.body })),
  }));
  const card = join(productRoot(), ...segmentsOf(SEAM_CARD_PATH));
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `${JSON.stringify({ crates: stated }, null, 2)}\n`, 'utf8');
  return card;
}

const SEAM_CARD_PATH = 'crates/wiring/seams.json';
