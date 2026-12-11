#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { declaredSeams, frontendProduct, mirrorRoot, payloadLandingOf, seriesHome, sourceTree, treeMember } from './absorbed-sources.mjs';
import { readJsonText } from './toml-lines.mjs';
import { stagedClosure } from '../crates/wiring/python-runtime.mjs';

const DECLARATION = join(REPOSITORY_ROOT, 'scripts', 'miniapp-payload.json');

const BACKEND_ADAPTER = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-backend');

/** The files one built-in app carries under `source`, in the names `builtin_source_files` reads them by. */
const LANDED = Object.freeze({
  page: 'index.html',
  style: 'style.css',
  script: 'ui.js',
  worker: 'worker.js',
  importMap: 'esm_dependencies.json',
  source: 'source',
  words: '-words.js',
  wordsTable: 'WORDS',
  locale: 'zh-CN',
  brand: 'OpenAlgo',
});

/** Every file the host reads under `source`, in the names `builtin_source_files` reads them by. */
const BUNDLE_ROWS = Object.freeze([
  { name: LANDED.page, read: 'html' },
  { name: LANDED.style, read: 'css' },
  { name: LANDED.script, read: 'ui_js' },
  { name: LANDED.worker, read: 'worker_js' },
  { name: LANDED.importMap, read: 'esm_dependencies_json' },
]);

const BUNDLE_FILES = Object.freeze(BUNDLE_ROWS.map((row) => row.name));

const MARKUP_REFERENCE = /\s(src|href)\s*=\s*("[^"]*"|'[^']*')/gi;

const MODULE_SCRIPT = /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>/i;

const MODULE_TAG =
  /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>[\s\S]*?<\/script>|<link\b[^>]*\brel\s*=\s*["'](?:module)?preload["'][^>]*>|<link\b[^>]*\brel\s*=\s*["'][^"']*\bstylesheet\b[^"']*["'][^>]*>|<link\b[^>]*\brel\s*=\s*["'][^"']*\bicon\b[^"']*["'][^>]*>/gi;

const MODULE_READ = /(?<!\w)(?:import\s*\(\s*|export\s+[^'"]*?from\s+|from\s+)(['"])(\.{1,2}\/[^'"]*)\1/g;

const IMPORT_MAP = /<script\b[^>]*type\s*=\s*["']importmap["'][^>]*>([\s\S]*?)<\/script>/i;
const KEYED_IMPORTS = /"([^"]+)"\s*:\s*"([^"]+)"/g;

const ASSETS = 'assets';

function readJson(at) {
  try {
    return readJsonText(readFileSync(at, 'utf8'), at);
  } catch (error) {
    throw new Error(`[sync-openalgo-frontend] ${at} does not read as JSON (${error.message})`);
  }
}

const DECLARED = Object.freeze({
  identity: ['appId', 'source', 'runtime', 'locale'],
  ignored: ['_comment'],
  backend: ['entry', 'requirements', 'served'],
  bundle: ['bundles', 'bundleRoot'],
  cards: 'cards',
  start: 'startCard',
  closure: ['closure', 'interpreter'],
  version: 'version',
});

export const payloadDeclaration = readPayloadDeclaration;

export function syncOpenAlgoFrontend(project, environment, laid) {
  return landAndReleasePayload(project, environment, laid);
}

function readPayloadDeclaration() {
  if (!existsSync(DECLARATION)) {
    throw new Error(`[payload] the payload declaration is missing: ${DECLARATION}`);
  }
  const payload = readJson(DECLARATION);
  for (const key of DECLARED.identity) {
    if (typeof payload[key] !== 'string' || payload[key] === '') {
      throw new Error(
        `[sync-openalgo-frontend] ${DECLARATION} names no \`${key}\`, so the landed MiniApp would carry an incomplete identity card`,
      );
    }
  }
  if (payload.runtime !== 'python') {
    throw new Error(
      `[sync-openalgo-frontend] ${DECLARATION} names \`runtime\` as ${JSON.stringify(payload.runtime)}, and the one runtime this ` +
        'payload states is python',
    );
  }
  const known = [...DECLARED.ignored, ...DECLARED.identity, ...DECLARED.bundle, DECLARED.cards, DECLARED.start, ...DECLARED.closure, DECLARED.version];
  const extra = Object.keys(payload).filter((key) => !known.includes(key));
  if (extra.length > 0) {
    throw new Error(`[sync-openalgo-frontend] ${DECLARATION} carries ${extra.join(', ')}, and this card states the payload itself rather than a second copy of what the declaration of its tree states`);
  }
  if (!Number.isInteger(payload[DECLARED.version]) || payload[DECLARED.version] < 1) {
    throw new Error(
      `[sync-openalgo-frontend] ${DECLARATION} names \`${DECLARED.version}\` as ${JSON.stringify(payload[DECLARED.version])}, and the version a built-in ` +
        'app states is the one a reseed reads it against',
    );
  }
  for (const key of DECLARED.bundle) {
    insideOf(payload, key, 'a place of the host build');
  }
  for (const key of DECLARED.closure) {
    insideOf(payload, key, 'the closure a payload carries');
  }
  if (
    !Array.isArray(payload[DECLARED.cards]) ||
    payload[DECLARED.cards].length === 0 ||
    payload[DECLARED.cards].some((name) => typeof name !== 'string' || name === '' || name.startsWith('/') || name.includes('..'))
  ) {
    throw new Error(
      `[sync-openalgo-frontend] ${DECLARATION} names \`${DECLARED.cards}\` as ${JSON.stringify(payload[DECLARED.cards])}, and the cards a ` +
        'built-in app carries stand named, each one a file beside the app id below the bundle root',
    );
  }
  const start = payload[DECLARED.start];
  if (!Array.isArray(start) || start.length === 0 || start.some((name) => !payload[DECLARED.cards].includes(name))) {
    throw new Error(
      `[sync-openalgo-frontend] ${DECLARATION} names \`${DECLARED.start}\` as ${JSON.stringify(start)}, and the cards a backend is started ` +
        `from are cards the landing carries under \`${DECLARED.cards}\``,
    );
  }
  return payload;
}

function insideOf(payload, key, what) {
  const stated = payload[key];
  if (typeof stated !== 'string' || stated === '' || stated.startsWith('/') || stated.includes('..')) {
    throw new Error(`[sync-openalgo-frontend] ${DECLARATION} names \`${key}\` as ${JSON.stringify(stated)}, and ${what} stands inside it`);
  }
}

/** The directory below the product's own `src/` where the host build reads the assets it embeds. */
function payloadBundleRoot(payload) {
  return join(mirrorRoot(seriesHome()), ...String(payload[DECLARED.bundle[1]]).split('/'));
}

/** The directory below the app root where the closure `requirements.txt` states stands staged: the one the carried backend puts first on its path. */
export function closureDirectory(project, payload) {
  return join(payloadLandingOf(project), ...String(payload[DECLARED.closure[0]]).split('/'));
}

export function payloadProject(projects, payload) {
  const project = projects.find((entry) => entry.id === payload.source);
  if (project === undefined) {
    throw new Error(
      `[sync-openalgo-frontend] ${DECLARATION} names \`source\` as ${JSON.stringify(payload.source)}, and no absorbed tree is ` +
        'declared under that id',
    );
  }
  return project;
}

function specifierOf(tag) {
  const named = /\s(?:src|href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i.exec(tag);
  if (named === null) return null;
  const quoted = named[1];
  return quoted.startsWith('"') || quoted.startsWith("'") ? quoted.slice(1, -1) : quoted;
}

function isBuilt(reference) {
  return reference.startsWith('/') || reference.startsWith('./');
}

/** The file a built reference names, read below the tree the frontend was built into. */
function builtFile(product, reference) {
  const clean = reference.split('#')[0].split('?')[0];
  const at = join(product, ...clean.replace(/^\.?\//u, '').split('/'));
  const inside = relative(product, at).split('\\').join('/');
  if (inside === '' || inside.startsWith('..')) {
    throw new Error(`[sync-openalgo-frontend] ${reference} stands outside ${product}, and no file a page names is read there`);
  }
  if (!existsSync(at) || !statSync(at).isFile()) {
    throw new Error(`[sync-openalgo-frontend] ${at} stands nowhere, and the tree the frontend was built into names it`);
  }
  return at;
}

/** The same reference as the app carries it: every chunk the page names stands at the name the app carries it under. */
function carried(reference) {
  return `/${ASSETS}/${reference.split('#')[0].split('?')[0].split('/').pop()}`;
}

function stripped(page) {
  const tags = [...page.matchAll(MODULE_TAG)].map((tag) => ({ at: tag.index, tag: tag[0] }));
  if (!tags.some((tag) => MODULE_SCRIPT.test(tag.tag))) {
    throw new Error(
      `[sync-openalgo-frontend] ${LANDED.page} states no module for the frontend it was built into, so the page this chain ` +
        'would land runs nothing',
    );
  }
  let document = '';
  let last = 0;
  for (const { at, tag } of tags) {
    document += page.slice(last, at);
    document += MODULE_SCRIPT.test(tag) ? '' : tag;
    last = at + tag.length;
  }
  return document + page.slice(last);
}

/**
 * The page the host runs: the one the tree built, every file it names at the name the app carries it under, in the language
 * the app speaks, with the words a page speaks read from the table this repository states.
 */
function pageOf(product, page, id) {
  return stripped(page)
    .replace(MARKUP_REFERENCE, (whole, attribute, quoted) => {
      const reference = quoted.slice(1, -1);
      if (!isBuilt(reference)) return whole;
      builtFile(product, reference);
      return ` ${attribute}="${carried(reference)}"`;
    })
    .replace(/<html\b([^>]*)>/i, (whole, stated) => `<html${stated.replace(/\slang\s*=\s*(?:"[^"]*"|'[^']*')/i, '')} lang="${LANDED.locale}">`)
    .replace(/<title>[^<]*<\/title>/i, `<title>${LANDED.brand}</title>`)
    .replace(/<\/body>/i, `<script src="${id}-words.js"></script></body>`);
}

/**
 * The words a built page speaks, as the script the landed page reads first: one table of the app, stated by the bundle and
 * the page together, so a chunk of the built frontend reads its words from the one place they are stated.
 */
function wordsOf(table) {
  return `globalThis.__openalgoWords = Object.freeze(JSON.parse(${JSON.stringify(JSON.stringify(table))}));\n`;
}

/** The one stylesheet the built page states, held at the name a MiniApp carries under `style.css`. */
function stylesheetOf(product) {
  const at = builtAssets(product).find((one) => one.endsWith('.css'));
  if (at === undefined) {
    throw new Error(`[sync-openalgo-frontend] ${product} states no stylesheet the page it was built into reads, and a MiniApp carries one`);
  }
  return readFileSync(at, 'utf8');
}

function builtAssets(product) {
  const held = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const at = join(dir, entry.name);
      if (entry.isDirectory()) walk(at);
      else held.push(at);
    }
  };
  walk(product);
  return held;
}

function builtJs(product) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const at = join(dir, entry.name);
      if (entry.isDirectory()) walk(at);
      else if (entry.name.endsWith('.js')) found.push(at);
    }
  };
  walk(product);
  return found;
}

function importMapOf(product) {
  const maps = builtJs(product)
    .map((at) => IMPORT_MAP.exec(readFileSync(at, 'utf8')))
    .filter((held) => held !== null)
    .map((held) => [...held[1].matchAll(KEYED_IMPORTS)].map((one) => [one[1], one[2]]));
  if (maps.length === 0) return [];
  if (maps.length > 1) {
    throw new Error(`[sync-openalgo-frontend] ${product} states ${maps.length} import maps, and a MiniApp carries the one the page it was built into states`);
  }
  return maps[0].map(([name, url]) => ({ name, url }));
}

/**
 * Every module the page reads, at the name the app carries it under: the entry the page names, then each chunk a chunk
 * already read names, held once by its name. The host resolves a chunk by the name the chunks beside it spell.
 */
function modulesOf(product, page) {
  const held = new Map();
  const collect = (at) => {
    const name = at.split(/[\\/]/).pop();
    if (held.has(name)) return;
    const body = readFileSync(at, 'utf8');
    held.set(name, body);
    for (const found of body.matchAll(MODULE_READ)) {
      collect(builtFile(product, join(dirname(relative(product, at)), ...found[2].split('/'))));
    }
  };
  for (const tag of page.matchAll(MODULE_TAG)) {
    const reference = specifierOf(tag[0]);
    if (!MODULE_SCRIPT.test(tag[0]) || reference === null || !isBuilt(reference)) continue;
    collect(builtFile(product, reference));
  }
  if (held.size === 0) {
    throw new Error(`[sync-openalgo-frontend] ${LANDED.page} names no module of the tree it was built into, so the page this chain would land runs nothing`);
  }
  return held;
}

/** The tree the frontend was built from, and the page it stands built into: nothing is built here, and a product the host reads is one the take laid. */
function landingProduct(project) {
  const { artifact } = frontendProduct(project);
  if (!existsSync(join(artifact, LANDED.page))) {
    throw new Error(
      `[sync-openalgo-frontend] ${project.id}: ${join(artifact, LANDED.page)} stands nowhere, and the page the host runs is the one ` +
        'the tree built rather than one this chain builds beside it',
    );
  }
  return artifact;
}

/**
 * The program a landing carries: the entry the card names, the requirements its closure is read off, and the directory of
 * the tree kept whole beside them. Every place it states stands below the tree the take laid, and the card names each by
 * its path below that tree.
 */
function resolvedBackend(project) {
  const declared = project?.sync?.backend;
  if (typeof declared !== 'object' || declared === null || Array.isArray(declared)) {
    throw new Error(`[sync-openalgo-frontend] ${project?.id} states no \`sync.backend\`, so the landing carries no program`);
  }
  const held = {};
  for (const place of DECLARED.backend) {
    const stated = declared[place];
    if (typeof stated !== 'string' || stated === '') continue;
    const name = treeMember(stated);
    if (name.split('/').includes('..')) {
      throw new Error(`[sync-openalgo-frontend] ${project.id} states ${JSON.stringify(place)} as ${JSON.stringify(stated)}, and the backend it carries stands inside the tree`);
    }
    held[place] = name;
  }
  if (held.entry === undefined || held.requirements === undefined || held.served === undefined) {
    throw new Error(`[sync-openalgo-frontend] ${project.id} states the backend it carries on no entry, no requirements file, or no directory it serves`);
  }
  return Object.freeze(held);
}

function readEntry(project, stated) {
  const at = join(sourceTree('seed', project.id), ...stated.split('/'));
  if (!existsSync(at) || !statSync(at).isFile()) {
    throw new Error(`[sync-openalgo-frontend] ${project.id}: ${at} stands nowhere, and the card names it as a place of the program the host starts`);
  }
  return readFileSync(at, 'utf8');
}

/** The place a file of the program stands at below the app directory: the root the card names, and the file it names below it. */
function servedOf(backend, name) {
  return [backend.served, name].filter((part) => part !== '').join('/');
}

/** One card the landing carries: the seed's own text, which is the one statement of every place the program stands at. */
function cardOf(payload, name) {
  return readFileSync(join(payloadBundleRoot(payload), name), 'utf8');
}

/**
 * The view of the tree that states the words a page speaks: the declaration landing in the tree the payload is taken from
 * states that file, and a page landed from a tree whose words stand nowhere is no page this chain lands.
 */
function wordsSite(project) {
  const sites = declaredSeams()
    .filter(({ seat }) => seat.tree === project.id)
    .flatMap(({ face }) => (Array.isArray(face?.holds) ? face.holds : []));
  if (sites.length !== 1) {
    throw new Error(
      `[sync-openalgo-frontend] ${sites.length} file(s) of ${project.id} stand declared with the words a page speaks, and the view of one tree states them once`,
    );
  }
  return sites[0];
}

function landAndReleasePayload(project, environment, laid) {
  const payload = payloadDeclaration();
  const product = landingProduct(project);
  const tree = readFileSync(join(product, LANDED.page), 'utf8');
  const words = wordsTable(laid(project, wordsSite(project)));
  const page = pageOf(product, tree, payload.appId);
  const assets = modulesOf(product, tree);
  const backend = resolvedBackend(project);
  const entry = servedOf(backend, backend.entry);
  const requirements = servedOf(backend, backend.requirements);
  const landing = new Map([
    [LANDED.page, page],
    [LANDED.style, stylesheetOf(product)],
    [`${payload.appId}${LANDED.words}`, wordsOf(words)],
    // The host reads its own assets for this one, and an app carries the name it stands at.
    [LANDED.script, ''],
    [LANDED.importMap, JSON.stringify(importMapOf(product))],
    [entry, readEntry(project, backend.entry)],
    [requirements, readEntry(project, backend.requirements)],
    ['backend.py', readFileSync(join(BACKEND_ADAPTER, 'backend.py'), 'utf8')],
    ['__main__.py', readFileSync(join(BACKEND_ADAPTER, '__main__.py'), 'utf8')],
  ]);
  for (const name of payload[DECLARED.cards]) landing.set(name, cardOf(payload, name));
  landPayload(project, payload, landing, assets, requirements, environment);
  return [{ id: project.id, at: payloadLandingOf(project) }];
}

/** The words a page speaks, read off the table the declaration of that frontend states. */
function wordsTable(seed) {
  const stated = new RegExp(`(?:export\\s+)?const\\s+${LANDED.wordsTable}\\s*:\\s*Record<[^>]*>\\s*=\\s*\\{`, 'u').exec(seed);
  if (stated === null) throw new Error(`[sync-openalgo-frontend] ${LANDED.wordsTable} stands nowhere in the words the declaration states`);
  const held = {};
  let depth = 1;
  let line = '';
  for (const one of seed.slice(stated.index + stated[0].length)) {
    if (one === '{') depth += 1;
    if (one === '}') depth -= 1;
    if (depth === 0) break;
    line += one;
    if (one !== '\n') continue;
    const found = /^\s*'([^']+)'\s*:\s*'([^']*)'\s*,?\s*$/u.exec(line);
    if (found !== null) held[found[1]] = found[2];
    line = '';
  }
  return held;
}

/**
 * The app the host seeds into `PathManager::miniapps_dir` on first launch: the bundle its own build embeds, every file
 * below `source` at the name `builtin_source_files` reads it by, and the program beside it with the closure it runs on.
 */
/**
 * The app the host seeds into `PathManager::miniapps_dir` on first launch: the bundle its own build embeds, every file the
 * bundle reads below `source` at the name `builtin_source_files` reads it by, and the program beside it with its closure.
 */
function landPayload(project, payload, landing, assets, requirements, environment) {
  const bundle = join(payloadBundleRoot(payload), payload.appId);
  const source = join(bundle, LANDED.source);
  rmSync(bundle, { recursive: true, force: true });
  mkdirSync(source, { recursive: true });
  const held = new Set();
  for (const [name, body] of landing) {
    if (typeof body !== 'string') {
      throw new Error(`[sync-openalgo-frontend] the landing holds no ${JSON.stringify(name)}, and that file of a built-in app is read off it`);
    }
    const at = BUNDLE_FILES.includes(name) ? join(source, name) : join(bundle, ...name.split('/'));
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, body, 'utf8');
    held.add(name);
  }
  for (const { name } of BUNDLE_ROWS) {
    if (!held.has(name)) throw new Error(`[sync-openalgo-frontend] the bundle reads ${JSON.stringify(name)} under \`source\`, and the landing states it nowhere`);
  }
  for (const [name, body] of assets) {
    mkdirSync(join(source, ASSETS), { recursive: true });
    writeFileSync(join(source, ASSETS, name), body, 'utf8');
  }
  const released = payloadLandingOf(project);
  rmSync(released, { recursive: true, force: true });
  cpSync(bundle, released, { recursive: true });
  const closure = closureDirectory(project, payload);
  stagedClosure({
    interpreter: payload[DECLARED.closure[1]],
    requirements: landing.get(requirements),
    packages: closure,
    environment: { ...environment, PYTHONPATH: closure },
  });
}
