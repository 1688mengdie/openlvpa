#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { frontendProduct, mirrorRoot, readJsonIn, segmentsOf, seriesHome } from './absorbed-sources.mjs';
import { bridgeOf, pageOf } from '../crates/seams/openalgo-host/index.mjs';

const DECLARATION = join(REPOSITORY_ROOT, 'scripts', 'miniapp-payload.json');

const HARNESS = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-host');

const SOURCE = 'source';

const PAGE = 'index.html';

const UI = 'ui.js';

const SOURCE_MANIFEST = 'source_manifest.json';

const ENTRY = 'uiEntry';

const MODE = 'buildMode';

const BUNDLED = 'bundledEsm';

const WEB_ROOT = 'web';

const PAGE_SCRIPT = /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/iu;

const STATED = Object.freeze(['_comment', 'appId', 'source', 'version', 'locale', 'bundleRoot', 'cards', 'words']);

export const payloadDeclaration = declaration;

function at(name) {
  const held = join(REPOSITORY_ROOT, ...segmentsOf(name));
  if (!existsSync(held)) throw new Error(`[sync-openalgo-frontend] ${held} stands nowhere, and the app this product carries is stated there`);
  return held;
}

function declaration() {
  if (!existsSync(DECLARATION)) throw new Error(`[sync-openalgo-frontend] ${DECLARATION} stands nowhere, and the app this product carries is stated there`);
  const payload = readJsonIn(DECLARATION);
  const extra = Object.keys(payload).filter((key) => !STATED.includes(key));
  if (extra.length > 0) throw new Error(`[sync-openalgo-frontend] ${DECLARATION} carries ${extra.join(', ')}, and this card states the app this product carries`);
  for (const key of ['appId', 'source', 'locale', 'bundleRoot', 'words']) {
    if (typeof payload[key] !== 'string' || payload[key] === '' || payload[key].startsWith('/') || payload[key].includes('..')) {
      throw new Error(`[sync-openalgo-frontend] ${DECLARATION} names \`${key}\` as ${JSON.stringify(payload[key])}, and it states a place inside this repository`);
    }
  }
  if (!Array.isArray(payload.cards) || payload.cards.length === 0) {
    throw new Error(`[sync-openalgo-frontend] ${DECLARATION} names no card, and the card the host opens the app by stands there`);
  }
  if (!Number.isInteger(payload.version) || payload.version < 1) {
    throw new Error(`[sync-openalgo-frontend] ${DECLARATION} names \`version\` as ${JSON.stringify(payload.version)}, and the version a built-in app states is the one a reseed reads it against`);
  }
  return payload;
}

export function payloadProject(projects, payload) {
  const project = projects.find((entry) => entry.id === payload.source);
  if (project === undefined) {
    throw new Error(`[sync-openalgo-frontend] ${DECLARATION} names \`source\` as ${JSON.stringify(payload.source)}, and no absorbed tree is declared under that id`);
  }
  return project;
}

/**
 * The words a page speaks, read off the one table this repository states: a key, and the word the page says for it. The
 * module the landed page carries is that table whole, so every word a page says stands stated once, in this repository.
 */
function wordsOf(words) {
  const stated = /export\s+const\s+WORDS\s*:\s*Record<string,\s*string>\s*=\s*\{/u.exec(words);
  if (stated === null) throw new Error('[sync-openalgo-frontend] the words this repository states open no table, and a page speaks the words of one');
  const rows = [];
  const row = /^\s*'([^']+)'\s*:\s*'((?:[^'\\]|\\.)+)'\s*,?\s*$/u;
  for (const one of words.slice(stated.index + stated[0].length).split('\n')) {
    if (one.trim() === '}') break;
    const found = row.exec(one);
    if (found !== null) rows.push([found[1], found[2].replace(/\\'/gu, "'")]);
  }
  if (rows.length === 0) throw new Error('[sync-openalgo-frontend] the words this repository states name no word, and a page speaks the words of one');
  return Object.fromEntries(rows);
}

/**
 * The card the host opens the app by: the one card this repository states of it, with the identity and the version the
 * declaration names and the words it speaks in the locale the host runs. A card states its name, its description and its
 * tags once.
 */
function metaOf(payload) {
  const said = readJsonIn(at(payload.cards[0]));
  return `${JSON.stringify(
    {
      ...said,
      id: payload.appId,
      version: payload.version,
      i18n: { locales: { [payload.locale]: { name: said.name, description: said.description, tags: said.tags } } },
    },
    null,
    2,
  )}\n`;
}

/** The one script the page runs, built out of the files it reaches by the bundler already installed where this repository stands. */
async function scriptOf(product, page) {
  const stated = PAGE_SCRIPT.exec(page);
  if (stated === null) throw new Error(`${join(product, PAGE)} states no module script, and the app this seed carries runs the one it built`);
  const reached = join(product, ...stated[1].replace(/^[a-z]+:[/][/][^/]*/iu, '').split('/').filter((part) => part !== ''));
  const resolved = fileURLToPath(import.meta.resolve('esbuild', pathToFileURL(join(REPOSITORY_ROOT, 'package.json')).href));
  const { build } = await import(pathToFileURL(resolved).href);
  const built = await build({
    entryPoints: [reached],
    bundle: true,
    write: false,
    splitting: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    loader: {
      '.woff': 'dataurl',
      '.woff2': 'dataurl',
      '.ttf': 'dataurl',
      '.eot': 'dataurl',
      '.png': 'dataurl',
      '.jpg': 'dataurl',
      '.jpeg': 'dataurl',
      '.gif': 'dataurl',
      '.svg': 'dataurl',
      '.webp': 'dataurl',
      '.mp3': 'dataurl',
      '.ico': 'dataurl',
    },
  });
  if (built.outputFiles.length !== 1) {
    throw new Error(`[sync-openalgo-frontend] the page of ${product} stands built as ${built.outputFiles.length} files, and the one document the host opens runs one`);
  }
  return built.outputFiles[0].text;
}

async function landAndReleasePayload(project, address) {
  const payload = declaration();
  const product = frontendProduct(project).artifact;
  const card = readJsonIn(at(payload.cards[0]));
  const words = wordsOf(readFileSync(at(payload.words), 'utf8'));
  const page = pageOf(product, { ...card, locale: payload.locale });
  const served = page.replace(PAGE_SCRIPT, '');
  const bundle = payloadBundleOf(payload);
  landPayload(
    bundle,
    new Map([
      [APP_CARD, metaOf(payload)],
      [join(SOURCE, PAGE), served],
      [join(SOURCE, 'style.css'), ''],
      [join(SOURCE, UI), await scriptOf(product, page)],
      [join(SOURCE, 'worker.js'), ''],
      [join(SOURCE, 'esm_dependencies.json'), '[]'],
      [join(SOURCE, SOURCE_MANIFEST), `${JSON.stringify({ [ENTRY]: [WEB_ROOT, UI].join('/'), [MODE]: BUNDLED }, null, 2)}\n`],
      [join(SOURCE, WEB_ROOT, PAGE), served],
      [join(SOURCE, WEB_ROOT, UI), bridgeOf(HARNESS, address)],
    ]),
  );
  cpSync(join(product, WEB_ROOT), join(bundle, SOURCE, WEB_ROOT), { recursive: true, force: true });
  return [{ id: project.id, at: bundle }];
}

/** The directory the bundle of this app stands at in the tree that builds the host: the row its builtin manifest reads. */
function payloadBundleOf(payload) {
  return join(mirrorRoot(seriesHome()), ...segmentsOf(payload.bundleRoot));
}

/**
 * The app the host seeds into `miniapps_dir` on first launch: the card it opens the app by and every file the seed carries,
 * at the name each reads it by.
 */
function landPayload(bundle, held) {
  rmSync(bundle, { recursive: true, force: true });
  for (const [name, body] of held) {
    const target = join(bundle, ...segmentsOf(name));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body, 'utf8');
  }
}

export function syncOpenAlgoFrontend(project, address) {
  return landAndReleasePayload(project, address);
}
