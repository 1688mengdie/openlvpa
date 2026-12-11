#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import {
  LANDING_TREES,
  absorbedProjects,
  faceFiles,
  frontendProduct,
  frontendRoots,
  landedPlace,
  mirrorRoot,
  payloadFrontendRoot,
  payloadLandingOf,
  seriesHome,
  treeMember,
} from './absorbed-sources.mjs';
import { readJsonText } from './toml-lines.mjs';
import { stagedClosure } from '../crates/wiring/python-runtime.mjs';

const DECLARATION = join(REPOSITORY_ROOT, 'scripts', 'miniapp-payload.json');

const PATCH_DIR = join(REPOSITORY_ROOT, 'patches');

const BACKEND_ADAPTER = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-backend');

/** The assets one built-in app carries, each read off the place the landing holds it: the five names `builtin_source_files` writes. */
const LANDED = Object.freeze({
  page: 'index.html',
  style: 'style.css',
  script: 'ui.js',
  worker: 'worker.js',
  importMap: 'esm_dependencies.json',
  card: 'meta.json',
  source: 'source',
});

const BUNDLE_FILES = Object.freeze([LANDED.page, LANDED.style, LANDED.script, LANDED.worker, LANDED.importMap]);

const RESOURCE_TYPES = new Map([
  ['ico', 'image/x-icon'],
  ['css', 'text/css'],
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['gif', 'image/gif'],
  ['svg', 'image/svg+xml'],
  ['webp', 'image/webp'],
  ['avif', 'image/avif'],
  ['bmp', 'image/bmp'],
  ['woff', 'font/woff'],
  ['woff2', 'font/woff2'],
  ['ttf', 'font/ttf'],
  ['otf', 'font/otf'],
  ['eot', 'application/vnd.ms-fontobject'],
  ['webmanifest', 'application/manifest+json'],
  ['json', 'application/json'],
  ['txt', 'text/plain'],
  ['mp3', 'audio/mpeg'],
  ['wav', 'audio/wav'],
  ['mp4', 'video/mp4'],
  ['webm', 'video/webm'],
]);

const REFERENCE_ATTRIBUTES = ['src', 'href', 'poster', 'data'];
const REFERENCE_SCHEMES = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const MARKUP_REFERENCE = new RegExp(`\\s(${REFERENCE_ATTRIBUTES.join('|')})\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]+)`, 'g');
const STYLE_REFERENCE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g;

const MODULE_SCRIPT = /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>/i;

const WORKER_START = /new Worker\(/;
const WORKER_ENTRY = /new Worker\(\s*new URL\(\s*(["'`])([^"'`]+)\1/;

/**
 * The specifier of a module read: a relative one a static import, an export, or a dynamic import states. The same shape
 * stands in the runtime the landed module carries, spelled over the source as it is.
 */
const MODULE_READ_SOURCE = String.raw`(?<!\w)(?:import\s*\(\s*|export\s+[^'"]*?from\s+|from\s+)(['"])(\.{1,2}\/[^'"]*)\1`;
const MODULE_READ = new RegExp(MODULE_READ_SOURCE, 'g');

const IMPORT_MAP = /<script\b[^>]*type\s*=\s*["']importmap["'][^>]*>([\s\S]*?)<\/script>/i;
const KEYED_IMPORTS = /"([^"]+)"\s*:\s*"([^"]+)"/g;

const MODULE_TAG =
  /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>[\s\S]*?<\/script>|<link\b[^>]*\brel\s*=\s*["'](?:module)?preload["'][^>]*>|<link\b[^>]*\brel\s*=\s*["'][^"']*\bstylesheet\b[^"']*["'][^>]*>|<link\b[^>]*\brel\s*=\s*["'][^"']*\bicon\b[^"']*["'][^>]*>/gi;

/** The module the page's own script tags name: the one the host runs, and the one it carries no source for. */
function pageEntry(page) {
  const scripts = (page.match(MODULE_TAG) ?? []).filter((tag) => /^<script\b/i.test(tag));
  const reached = scripts.map((tag) => moduleSpecifier(tag)).filter((reference) => reference !== null);
  return reached[0] ?? null;
}

function readJson(at) {
  try {
    return readJsonText(readFileSync(at, 'utf8'), at);
  } catch (error) {
    throw new Error(`[sync-openalgo-frontend] ${at} does not read as JSON (${error.message})`);
  }
}

const DECLARED = Object.freeze({
  identity: ['appId', 'source', 'runtime', 'locale'],
  carried: 'lands',
  ignored: ['_comment'],
  backend: ['entry', 'requirements', 'served'],
  bundle: ['bundles', 'bundleRoot'],
  cards: 'cards',
  start: 'startCard',
  closure: ['closure', 'interpreter'],
  version: 'version',
});

export const payloadDeclaration = readPayloadDeclaration;

export const syncOpenAlgoFrontend = landAndReleasePayload;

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
  const known = [...DECLARED.ignored, ...DECLARED.identity, DECLARED.carried, ...DECLARED.bundle, DECLARED.cards, DECLARED.start, ...DECLARED.closure, DECLARED.version];
  const extra = Object.keys(payload).filter((key) => !known.includes(key));
  if (extra.length > 0) {
    throw new Error(
      `[sync-openalgo-frontend] ${DECLARATION} carries ${extra.join(', ')}, and this card states the payload itself rather than a ` +
        'second copy of what a declaration of patches/ already states',
    );
  }
  if (!Array.isArray(payload[DECLARED.carried]) || payload[DECLARED.carried].some((name) => typeof name !== 'string' || name === '')) {
    throw new Error(
      `[sync-openalgo-frontend] ${DECLARATION} names \`${DECLARED.carried}\` as ${JSON.stringify(payload[DECLARED.carried])}, and the patches the MiniApp carries ` +
        'are the list of those names',
    );
  }
  if (!Number.isInteger(payload[DECLARED.version]) || payload[DECLARED.version] < 1) {
    throw new Error(
      `[sync-openalgo-frontend] ${DECLARATION} names \`${DECLARED.version}\` as ${JSON.stringify(payload[DECLARED.version])}, and the version a built-in ` +
        'app states is the one a reseed reads it against',
    );
  }
  for (const key of DECLARED.bundle) {
    if (typeof payload[key] !== 'string' || payload[key] === '' || payload[key].startsWith('/') || payload[key].includes('..')) {
      throw new Error(`[sync-openalgo-frontend] ${DECLARATION} names \`${key}\` as ${JSON.stringify(payload[key])}, and a place of the host build stands inside it`);
    }
  }
  for (const key of DECLARED.closure) {
    if (typeof payload[key] !== 'string' || payload[key] === '' || payload[key].startsWith('/') || payload[key].includes('..')) {
      throw new Error(`[sync-openalgo-frontend] ${DECLARATION} names \`${key}\` as ${JSON.stringify(payload[key])}, and the closure a payload carries stands inside it`);
    }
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

/** The directory below the product's own `src/` where the host build reads the assets it embeds. */
function payloadBundleRoot(payload) {
  return join(mirrorRoot(seriesHome()), ...String(payload[DECLARED.bundle[1]]).split('/'));
}

/** The directory below the app root where the closure `requirements.txt` states stands staged: the one the carried backend puts first on its path. */
export function closureDirectory(project, payload) {
  return join(payloadLandingOf(project), ...String(payload[DECLARED.closure[0]]).split('/'));
}

function carriedDeclarations(payload) {
  return payload[DECLARED.carried].map((name) => {
    const at = join(PATCH_DIR, name);
    if (!existsSync(at)) {
      throw new Error(
        `[sync-openalgo-frontend] ${DECLARATION} names ${JSON.stringify(name)} as a patch of the MiniApp, and ${at} stands nowhere: ` +
          'a declaration the payload lands is one that lands with it',
      );
    }
    const face = readJson(at);
    const place = landedPlace(name, face?.landed, absorbedProjects());
    if (place.tree !== payload.source) {
      throw new Error(
        `[sync-openalgo-frontend] patches/${name} lands as ${JSON.stringify(place.landed)}, and ${DECLARATION} lands the MiniApp of ` +
          `${JSON.stringify(payload.source)}: a patch the payload carries lands in the tree the payload is taken from`,
      );
    }
    const prefix = `${LANDING_TREES.member}${place.tree}/`;
    for (const file of faceFiles(face, place).map((entry) => entry.file)) {
      if (file.startsWith('/') || file === '' || file.split('/').includes('..')) {
        throw new Error(
          `[sync-openalgo-frontend] patches/${name} names ${JSON.stringify(file)}, and a file of it is one it names below ` +
            `${JSON.stringify(prefix)}: a declaration lands where it states it lands`,
        );
      }
    }
    return { name, face, place };
  });
}

export function payloadProject(projects, payload) {
  const project = projects.find((entry) => entry.id === payload.source);
  if (project === undefined) {
    throw new Error(
      `[sync-openalgo-frontend] ${DECLARATION} names \`source\` as ${JSON.stringify(payload.source)}, and no absorbed tree is ` +
        'declared under that id',
    );
  }
  const root = payloadFrontendRoot(project);
  if (root === null) {
    throw new Error(
      `[sync-openalgo-frontend] ${project.id} declares no \`sync.frontend\` root, and ${DECLARATION} lands one of its roots as the ` +
        'MiniApp: the payload is landed from a place that tree does not carry',
    );
  }
  return project;
}
function builtPath(root, from, reference) {
  const clean = reference.split('#')[0].split('?')[0];
  if (clean === '') return null;
  const at = clean.startsWith('/')
    ? resolve(root, ...clean.slice(1).split('/'))
    : resolve(dirname(from), ...clean.split('/'));
  const inside = relative(resolve(root), at).split('\\').join('/');
  if (inside === '' || inside === '..' || inside.startsWith('../') || isAbsolute(inside)) return null;
  return at;
}

function resourceType(at) {
  const name = at.split(/[\\/]/).pop();
  const dot = name.lastIndexOf('.');
  return dot === -1 ? undefined : RESOURCE_TYPES.get(name.slice(dot + 1).toLowerCase());
}

function isResourceReference(reference) {
  return reference !== '' && !REFERENCE_SCHEMES.test(reference) && !reference.startsWith('#') && !reference.startsWith('//');
}

function readResource(root, from, reference) {
  const at = builtPath(root, from, reference);
  if (at === null) {
    throw new Error(
      `[sync-openalgo-frontend] ${JSON.stringify(reference)} named in ${from} stands outside ${root}, and no resource a page names ` +
        'is read there',
    );
  }
  if (!existsSync(at) || !statSync(at).isFile()) {
    throw new Error(`[sync-openalgo-frontend] ${at} stands nowhere, and ${from} names it as the resource of the page it lands`);
  }
  const type = resourceType(at);
  if (type === undefined) {
    throw new Error(`[sync-openalgo-frontend] ${at} carries no resource type the page stands with, and ${from} names it`);
  }
  return { type, body: readFileSync(at) };
}

function dataUri(root, from, reference) {
  const resource = readResource(root, from, reference);
  return `data:${resource.type};base64,${resource.body.toString('base64')}`;
}

function pointsAtFile(root, from, reference) {
  const at = builtPath(root, from, reference);
  return at !== null && existsSync(at) && statSync(at).isFile();
}

function referenceOf(quoted) {
  return quoted.startsWith('"') || quoted.startsWith("'") ? quoted.slice(1, -1) : quoted;
}

function quoteOf(quoted) {
  return quoted.startsWith('"') || quoted.startsWith("'") ? quoted[0] : '"';
}

function closingOf(quoted) {
  return quoted.startsWith('"') || quoted.startsWith("'") ? quoted[0] : '';
}

function inlineStyleReferences(root, from, text) {
  return text.replace(STYLE_REFERENCE, (whole, double, single, bare) => {
    const reference = (double ?? single ?? bare ?? '').trim();
    if (!isResourceReference(reference) || !pointsAtFile(root, from, reference)) return whole;
    const [target, ...rest] = reference.split('#');
    const fragment = rest.length === 0 ? '' : `#${rest.join('#')}`;
    const uri = dataUri(root, from, target);
    return `url("${uri}${fragment}")`;
  });
}

function inlineMarkupReferences(root, from, text) {
  return text.replace(MARKUP_REFERENCE, (...stated) => {
    const attribute = stated[1];
    const quoted = stated[2];
    const reference = referenceOf(quoted);
    if (!isResourceReference(reference) || !pointsAtFile(root, from, reference)) return stated[0];
    return ` ${attribute}=${quoteOf(quoted)}${dataUri(root, from, reference)}${closingOf(quoted)}`;
  });
}

function moduleSpecifier(tag) {
  const held = /\s(?:src|href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i.exec(tag);
  return held === null ? null : referenceOf(held[1]);
}

function isStylesheet(tag) {
  const rel = /\brel\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i.exec(tag);
  return rel !== null && /\bstylesheet\b/i.test(referenceOf(rel[1]));
}

function builtModules(product) {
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

/**
 * The worker the built tree starts, as the two files a MiniApp carries: the module the page starts it from, and the
 * module that module reads. A worker entry the build split out reaches no origin of the app, so it stands inside the
 * worker as the data URL it is started from. A frontend that starts no worker carries none.
 */
function workerModule(product) {
  const grounded = groundedWorker(product);
  if (grounded === null) return [];
  const [at, specifier] = grounded;
  const body = readFileSync(at, 'utf8');
  const spelled = JSON.stringify(specifier);
  const rewritten = body.split(spelled).join(JSON.stringify(dataModuleOf(product, at, specifier)));
  if (rewritten === body) {
    throw new Error(`[sync-openalgo-frontend] ${at} states no ${spelled}, and the module it reads stands beside it`);
  }
  return [[LANDED.worker, `${rewritten}\nexport {};\n`]];
}

/** The module a worker reads, carried as the data URL it is started from: the worker reaches it without leaving its own origin. */
function dataModuleOf(product, at, specifier) {
  const read = builtPath(product, at, specifier);
  if (read === null || !existsSync(read)) {
    throw new Error(`[sync-openalgo-frontend] ${specifier} named in ${at} stands nowhere, and the worker a MiniApp carries reads it`);
  }
  return `data:text/javascript;base64,${readFileSync(read).toString('base64')}`;
}

/**
 * The one module the built frontend starts a worker from, and the module it reads: the worker entry the build wrote below
 * the product root. A MiniApp carries a worker the built tree states, and a frontend that states none carries none.
 */
function groundedWorker(product) {
  const workers = builtModules(product).filter((at) => WORKER_START.test(readFileSync(at, 'utf8')));
  if (workers.length === 0) return null;
  if (workers.length > 1) {
    throw new Error(
      `[sync-openalgo-frontend] ${workers.join(', ')} each start a worker, and the one worker a MiniApp carries is the one the ` +
        'frontend it was built into starts',
    );
  }
  const started = WORKER_ENTRY.exec(readFileSync(workers[0], 'utf8'));
  if (started === null) {
    throw new Error(`[sync-openalgo-frontend] ${workers[0]} starts a worker off no module, and a worker of the built tree is one the build split out`);
  }
  return [workers[0], started[2]];
}

function importMapOf(product) {
  const maps = builtModules(product)
    .map((at) => IMPORT_MAP.exec(readFileSync(at, 'utf8')))
    .filter((held) => held !== null)
    .map((held) => [...held[1].matchAll(KEYED_IMPORTS)].map((one) => [one[1], one[2]]));
  if (maps.length === 0) return [];
  if (maps.length > 1) {
    throw new Error(
      `[sync-openalgo-frontend] ${product} states ${maps.length} import maps, and a MiniApp carries the one the page it was built ` +
        'into states',
    );
  }
  return maps[0].map(([name, url]) => ({ name, url }));
}

function stylesheetsOf(root, text) {
  const sheets = [];
  for (const tag of text.matchAll(MODULE_TAG)) {
    const reference = moduleSpecifier(tag[0]);
    if (!isStylesheet(tag[0]) || reference === null || !isResourceReference(reference)) continue;
    sheets.push(readResource(root, root, reference).body.toString('utf8'));
  }
  return inlineStyleReferences(root, root, sheets.join('\n'));
}

function splitPage(stated) {
  const spans = [...stated.matchAll(MODULE_TAG)].map((tag) => ({ at: tag.index, tag: tag[0] }));
  if (!spans.some((span) => MODULE_SCRIPT.test(span.tag))) {
    throw new Error(
      `[sync-openalgo-frontend] ${LANDED.page} states no module for the frontend it was built into, so the page this chain ` +
        'would land runs nothing',
    );
  }
  return { stated, tags: spans };
}

/** The page without the tags the host cannot resolve: every resource it names stands inside it, and the document tag it carries holds no source. */
function pageFor(product, page) {
  let document = '';
  let last = 0;
  for (const { at, tag } of page.tags) {
    document += inlineMarkupReferences(product, product, page.stated.slice(last, at));
    document += MODULE_SCRIPT.test(tag) ? '<script type="module"></script>' : '';
    last = at + tag.length;
  }
  document += inlineMarkupReferences(product, product, page.stated.slice(last));
  return inlineStyleReferences(product, product, document);
}

/**
 * The module tree the page runs, carried as one file: the module the page's script tag names, the entry chunk the build
 * wrote beside it, and every local chunk those read through a relative import. The host runs one module tag, so the tree
 * stands in the module itself.
 */
function selfContainedModule(project, page) {
  const product = resolve(landingProduct(project));
  const pageModule = pageEntry(page.stated);
  if (pageModule === null) {
    throw new Error(
      `[sync-openalgo-frontend] ${LANDED.page} states no module the frontend it was built into reads, so the page this chain ` +
        'would land runs nothing',
    );
  }
  const held = new Map();
  const collect = (at) => {
    if (held.has(at)) return;
    if (!existsSync(at) || !statSync(at).isFile()) {
      throw new Error(`[sync-openalgo-frontend] ${at} stands nowhere, and the page the frontend was built into reads it`);
    }
    const body = readFileSync(at, 'utf8');
    held.set(at, body);
    for (const found of body.matchAll(MODULE_READ)) collect(builtPath(product, at, found[2]));
  };
  collect(builtPath(product, join(product, LANDED.page), pageModule));
  const entry = [...held.keys()][0];
  const name = (at) => relative(product, at).split(sep).join('/');
  const carried = new Map(
    [...held].filter(([at]) => at !== entry).map(([at, body]) => [name(at), { body, reads: readsOf(product, at, body, name) }]),
  );
  return { entry: name(entry), carried };
}

function readsOf(product, at, body, name) {
  const read = [...body.matchAll(MODULE_READ)]
    .map((found) => builtPath(product, at, found[2]))
    .filter((one) => one !== null)
    .map(name);
  return [...new Set(read)];
}

/**
 * The one file the host runs as the app's module: the carried chunks below the runtime that reads them in turn, and the
 * entry the page's own script tag names.
 */
function chunkModule(chunks) {
  const rows = [...chunks.carried].map(
    ([at, chunk]) => `${JSON.stringify(at)}: { body: ${JSON.stringify(chunk.body)}, reads: ${JSON.stringify(chunk.reads)} }`,
  );
  return [
    [
      LANDED.script,
      [
        `const __openalgo_chunks__ = {\n${rows.join(',\n')}\n};`,
        'const __openalgo_urls__ = {};',
        'const __openalgo_url__ = (at) => {',
        '  const held = __openalgo_chunks__[at];',
        '  if (held === undefined) throw new Error(`openalgo reads ${at}, and the page it was built into carries no such chunk`);',
        '  if (__openalgo_urls__[at] !== undefined) return __openalgo_urls__[at];',
        `  const body = held.body.replace(/${MODULE_READ_SOURCE}/g, (whole, quote, specifier) => {`,
        '    const read = new URL(specifier, `openalgo:///${at}`).pathname.slice(1);',
        '    return __openalgo_chunks__[read] === undefined ? whole : `from ${quote}${__openalgo_url__(read)}${quote}`;',
        '  });',
        '  __openalgo_urls__[at] = URL.createObjectURL(new Blob([body], { type: "text/javascript" }));',
        '  return __openalgo_urls__[at];',
        '};',
        `await import(__openalgo_url__(${JSON.stringify(chunks.entry)}));`,
      ].join('\n'),
    ],
  ];
}

/** The tree the frontend was built from, and the page it stands built into: nothing is built here, and a product the host reads is one the take laid. */
function landingProduct(project) {
  const { root } = frontendProduct(project);
  if (!existsSync(join(root, LANDED.page))) {
    throw new Error(
      `[sync-openalgo-frontend] ${project.id}: ${join(root, LANDED.page)} stands nowhere, and the page the host runs is the one ` +
        'the tree built rather than one this chain builds beside it',
    );
  }
  return root;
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
  if (held.entry === undefined || held.requirements === undefined) {
    throw new Error(`[sync-openalgo-frontend] ${project.id} states the backend it carries on no entry or no requirements file`);
  }
  return Object.freeze(held);
}

function readEntry(project, stated) {
  const at = join(landingRoot(project), ...stated.split('/'));
  if (!existsSync(at) || !statSync(at).isFile()) {
    throw new Error(
      `[sync-openalgo-frontend] ${project.id}: ${at} stands nowhere, and the card names it as a place of the program the host ` +
        'starts',
    );
  }
  return readFileSync(at, 'utf8');
}

/**
 * Every place of the landing, by its path below the app directory `PathManager::miniapps_dir` seeds the app into: the
 * program the card names, the requirements its closure is read off, the tree kept beside it under `served`, and the five
 * assets `builtin_source_files` reads below `source`.
 */
function landingPlaces(project, backend, built) {
  const places = new Map();
  places.set(backend.entry, readEntry(project, backend.entry));
  places.set(backend.requirements, readEntry(project, backend.requirements));
  const served = String(backend.served ?? '').trim();
  if (served !== '') {
    const frontends = new Set(frontendRoots(project));
    const kept = [];
    const walk = (dir, here) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const named = here === '' ? entry.name : `${here}/${entry.name}`;
        if (frontends.has(named)) continue;
        if (entry.isDirectory()) walk(join(dir, entry.name), named);
        else kept.push(named);
      }
    };
    walk(join(landingRoot(project), ...served.split('/')), '');
    for (const name of kept) {
      places.set(`${served}/${name}`, readFileSync(join(landingRoot(project), ...served.split('/'), ...name.split('/'))));
    }
  }
  for (const name of BUNDLE_FILES) places.set(`${LANDED.source}/${name}`, built.get(name));
  return places;
}

/** One card the landing carries: the seed's own text, with the card's `backend` segment stating the one place the start card names. */
function cardOf(payload, name, backend) {
  const text = readFileSync(join(payloadBundleRoot(payload), name), 'utf8');
  if (!payload[DECLARED.start].includes(name)) return text;
  const card = readJsonText(text, name);
  if (typeof card !== 'object' || card === null || Array.isArray(card)) {
    throw new Error(`[sync-openalgo-frontend] ${name} reads as ${JSON.stringify(card)}, and a card the host opens is an object`);
  }
  const chrome = card.chrome ?? {};
  return `${JSON.stringify({ ...card, chrome: { ...chrome, backend: { ...chrome.backend, root: backend.served ?? '', command: [payload[DECLARED.closure[1]]] } } }, null, 2)}\n`;
}

function landAndReleasePayload(project) {
  const payload = payloadDeclaration();
  const product = landingProduct(project);
  const page = splitPage(readFileSync(join(product, LANDED.page), 'utf8').replace(/\r\n/g, '\n'));
  const built = new Map([
    [LANDED.page, pageFor(product, page)],
    [LANDED.style, stylesheetsOf(product, page.stated)],
    [LANDED.importMap, JSON.stringify(importMapOf(product))],
  ]);
  for (const [name, body] of workerModule(product)) built.set(name, body);
  for (const [name, body] of chunkModule(selfContainedModule(project, page))) built.set(name, body);
  const backend = resolvedBackend(project);
  const places = landingPlaces(project, backend, built);
  for (const name of payload[DECLARED.cards]) {
    places.set(name, cardOf(payload, name, backend));
  }
  for (const name of ['backend.py', '__main__.py']) {
    places.set(name, readFileSync(join(BACKEND_ADAPTER, name), 'utf8'));
  }
  return [{ id: project.id, at: payloadBundles(project, { places, requirements: places.get(backend.requirements) }) }];
}

/**
 * The assets the host embeds into its own build: one directory per app id below the bundle root the card names, holding
 * the five files `builtin_source_files` reads, so the card states each of them and the host seeds the app into
 * `PathManager::miniapps_dir` on first launch. The closure the app runs on is staged beside it once, read off the
 * requirements file the same landing carries.
 */
export function payloadBundles(project, { places, requirements }) {
  const payload = payloadDeclaration();
  const bundle = join(payloadBundleRoot(payload), payload.appId);
  rmSync(bundle, { recursive: true, force: true });
  for (const name of BUNDLE_FILES) {
    const place = `${LANDED.source}/${name}`;
    const body = places.get(place);
    if (typeof body !== 'string') {
      throw new Error(`[sync-openalgo-frontend] the landing holds no ${JSON.stringify(place)}, and ${name} of a built-in app is read off it`);
    }
    const at = join(bundle, name);
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, body, 'utf8');
  }
  stagedClosure({
    interpreter: payload[DECLARED.closure[1]],
    requirements,
    packages: closureDirectory(project, payload),
    environment: process.env,
  });
  return bundle;
}