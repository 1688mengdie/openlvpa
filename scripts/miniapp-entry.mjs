#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { frontendProduct, mirrorRoot, readJsonIn, segmentsOf, seriesHome, takeRoot } from './absorbed-sources.mjs';

const DECLARATION = join(REPOSITORY_ROOT, 'scripts', 'miniapp-payload.json');

const HARNESS = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-host');

const SOURCE = 'source';

const APP_CARD = 'meta.json';

const ARTIFACTS = 'assets';

const PAGE = 'index.html';

const WORDS_CARD = 'openalgo-words.mjs';

const SPEAK_CARD = 'openalgo-i18n.mjs';

const STATED = Object.freeze(['_comment', 'appId', 'source', 'version', 'locale', 'bundleRoot', 'cards', 'words']);

/** The five files the host seeds a built-in app by, and the one in this repository each is carried from. */
const BUNDLE = Object.freeze({
  'index.html': 'index.html',
  'style.css': 'style.css',
  'ui.js': 'ui.js',
  'worker.js': 'worker.js',
  'esm_dependencies.json': 'esm_dependencies.json',
});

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

/** The words a page speaks, read off the one table this repository states: a key, and the word the page says for it. */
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
 * declaration names and the words it speaks in the locale the host runs.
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

/** The directory the server of this app answers the page of its build at, below the payload the build stands carried in. */
function frontendOf(project, built) {
  const served = join(built.payload, 'app');
  const root = relative(served, join(frontendProduct(project, takeRoot).root, ...segmentsOf(project.sync.frontend.artifact)));
  if (root === '' || root.split(sep).includes('..')) throw new Error(`[sync-openalgo-frontend] the page of this app stands outside ${served}, and the server of it answers the page of its build below that one place`);
  return root.split(sep).join('/');
}

/**
 * The page the server of this app answers, in the two files it is said in at the addresses the build of that page roots every
 * file at. Both stand stated once, at the end of the document and before every module the build wrote, so a word reaches the
 * screen before the page runs and every word the page says afterwards is said in the same language.
 */
function saidOnPage(held, root) {
  const tags = [`<script type="module" src="${root}${WORDS_CARD}"></script>`, `<script type="module" src="${root}${SPEAK_CARD}"></script>`].join('\n');
  const closes = held.lastIndexOf('</body>');
  if (closes < 0) throw new Error(`[sync-openalgo-frontend] ${PAGE} closes no body, and the words the page is said in stand before one`);
  return `${held.slice(0, closes)}${tags}\n${held.slice(closes)}`;
}

/**
 * The page of the app this product carries: the one the build of its server's frontend wrote, said in the words this repository
 * states, carried into the payload of that server. The files of that page address the root the build was run at, so they stand
 * where that build put them, at the root that build named, and none of them is carried anywhere else.
 */
function landFrontend(payload, built, project) {
  const root = frontendOf(project, built);
  const page = join(built.frontend, PAGE);
  writeFileSync(page, saidOnPage(readFileSync(page, 'utf8'), `${payload.base}${root}/${ARTIFACTS}/`), 'utf8');
  writeFileSync(join(built.frontend, ARTIFACTS, WORDS_CARD), `globalThis.__openalgoWords = Object.freeze(${JSON.stringify(wordsOf(readFileSync(at(payload.words), 'utf8')), null, 2)});\nimport './${SPEAK_CARD}';\n`, 'utf8');
  writeFileSync(join(built.frontend, ARTIFACTS, SPEAK_CARD), readFileSync(join(HARNESS, 'words.js'), 'utf8'), 'utf8');
}

/** The directory the bundle of this app stands at in the tree that builds the host: the row its builtin manifest reads. */
function payloadBundleOf(payload) {
  return join(mirrorRoot(seriesHome()), ...segmentsOf(payload.bundleRoot));
}

/**
 * The app the host seeds into `miniapps_dir` on first launch: every source file below `source` at the name
 * `builtin_source_files` reads it by, and beside it the card the host opens it by.
 */
function landPayload(payload) {
  const bundle = payloadBundleOf(payload);
  rmSync(bundle, { recursive: true, force: true });
  mkdirSync(join(bundle, SOURCE), { recursive: true });
  writeFileSync(join(bundle, APP_CARD), metaOf(payload), 'utf8');
  for (const [name, carried] of Object.entries(BUNDLE)) {
    writeFileSync(join(bundle, SOURCE, name), readFileSync(join(HARNESS, carried), 'utf8'), 'utf8');
  }
}

/**
 * The app this product carries, landed at the one place the host seeds it from and said in the words of this repository: the page
 * and the server that answers it are the ones the payload holds, and this bundle states how the host opens them.
 */
export function syncOpenAlgoFrontend(project, built) {
  const payload = declaration();
  landFrontend(payload, built, project);
  landPayload(payload);
  return [{ id: project.id, at: payloadBundleOf(payload) }];
}
