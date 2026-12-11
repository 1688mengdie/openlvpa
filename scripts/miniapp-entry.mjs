#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { frontendProduct, mirrorRoot, readJsonIn, segmentsOf, seriesHome } from './absorbed-sources.mjs';
import { harnessOf, modulesOf, pageOf, stylesheetOf } from '../crates/seams/openalgo-host/index.mjs';

const DECLARATION = join(REPOSITORY_ROOT, 'scripts', 'miniapp-payload.json');

const HARNESS = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-host');

const SOURCE = 'source';

const APP_CARD = 'meta.json';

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

/** The built frontend the take laid: nothing is built here, and the page the host runs is the one the tree built. */
function landingProduct(project) {
  const { artifact } = frontendProduct(project);
  if (!existsSync(join(artifact, 'index.html'))) {
    throw new Error(`[sync-openalgo-frontend] ${join(artifact, 'index.html')} stands nowhere, and the page the host runs is the one the tree built`);
  }
  return artifact;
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
 * The card the host opens the app by: the one card this repository states of it, with the version the declaration names
 * and the words it speaks in the locale the host runs. A card states its name, its description and its tags once.
 */
function metaOf(payload) {
  const said = readJsonIn(at(payload.cards[0]));
  return `${JSON.stringify(
    {
      ...said,
      id: payload.appId,
      version: payload.version,
      created_at: 0,
      updated_at: 0,
      i18n: { locales: { [payload.locale]: { name: said.name, description: said.description, tags: said.tags } } },
    },
    null,
    2,
  )}\n`;
}

function landAndReleasePayload(project, address) {
  const payload = declaration();
  const product = landingProduct(project);
  const page = pageOf(product);
  const words = wordsOf(readFileSync(at(payload.words), 'utf8'));
  landPayload(
    payload,
    new Map([
      ['index.html', page],
      ['style.css', stylesheetOf(product, page)],
      ['ui.js', ''],
      ['worker.js', ''],
      ['esm_dependencies.json', '[]'],
      ...harnessOf(HARNESS).map(({ name, body }) => [name, body]),
      ...modulesOf(product),
      ['words-of-the-app.js', `export default Object.freeze(${JSON.stringify(words, null, 2)});\n`],
      ['backend-address.js', `export const address = ${JSON.stringify(address)};\n`],
    ]),
  );
  return [{ id: project.id, at: payloadBundleOf(payload) }];
}

/** The directory the bundle of this app stands at in the tree that builds the host: the row its builtin manifest reads. */
function payloadBundleOf(payload) {
  return join(mirrorRoot(seriesHome()), ...segmentsOf(payload.bundleRoot));
}

/**
 * The app the host seeds into `miniapps_dir` on first launch: every source file below the asset directory of its bundle,
 * at the name `builtin_source_files` reads it by, and the card the host opens it by. The card of the bundle is the one
 * statement of it, so the directory the app's own build wrote carries no file of it any more.
 */
function landPayload(payload, held) {
  const bundle = payloadBundleOf(payload);
  const card = join(bundle, APP_CARD);
  rmSync(bundle, { recursive: true, force: true });
  mkdirSync(join(bundle, SOURCE), { recursive: true });
  writeFileSync(card, metaOf(payload), 'utf8');
  for (const [name, body] of held) {
    const target = join(bundle, SOURCE, ...segmentsOf(name));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body, 'utf8');
  }
}

export function syncOpenAlgoFrontend(project, address) {
  return landAndReleasePayload(project, address);
}
