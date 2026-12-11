#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { declaredProject, frontendProduct, mirrorRoot, payloadLandingOf, readJsonIn, segmentsOf, seriesHome } from './absorbed-sources.mjs';
import { harnessOf, modulesOf, pageOf, stylesheetOf } from '../crates/seams/openalgo-host/index.mjs';

const DECLARATION = join(REPOSITORY_ROOT, 'scripts', 'miniapp-payload.json');

const HARNESS = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-host');

const SOURCE = 'source';

const META = 'meta.json';

const STATED = Object.freeze(['_comment', 'appId', 'source', 'version', 'locale', 'bundleRoot', 'words']);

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
 * The page a MiniApp runs: the one the tree built, and the language it stands written in. The build assembles its own
 * modules and every one of them stands held, so the page the host compiles in is the page it built.
 */
function appOf(page, words, payload) {
  const spoken = Object.freeze(words);
  return page
    .replace(/<html\b([^>]*)>/iu, (whole, held) => `<html${held.replace(/\slang\s*=\s*(?:"[^"]*"|'[^']*')/iu, '')} lang="${payload.locale}">`)
    .replace(/<title>[^<]*<\/title>/iu, `<title>${spoken['brand.name'] ?? ''}</title>`);
}

/** The card the host opens the app by: the one app this product carries, and what it may reach on the device. */
function metaOf(payload) {
  return `${JSON.stringify(
    {
      id: payload.appId,
      name: 'OpenAlgo',
      description: '自托管的算法交易平台：下单、持仓、期权链、策略与回测。',
      icon: 'ChartCandlestick',
      category: 'finance',
      tags: ['交易', '期权', '策略'],
      version: payload.version,
      created_at: 0,
      updated_at: 0,
      permissions: { fs: { read: ['{appdata}'], write: ['{appdata}'] }, net: { allow: ['*'] }, node: { enabled: false } },
      runtime_profile: 'compatibility',
      i18n: {
        locales: {
          [payload.locale]: {
            name: 'OpenAlgo',
            description: '自托管的算法交易平台：下单、持仓、期权链、策略与回测。',
            tags: ['交易', '期权', '策略'],
          },
        },
      },
    },
    null,
    2,
  )}\n`;
}

function landAndReleasePayload(project) {
  const payload = declaration();
  const product = landingProduct(project);
  const page = pageOf(product);
  const words = wordsOf(readFileSync(at(payload.words), 'utf8'));
  const held = new Map([
    ['index.html', appOf(page, words, payload)],
    ['style.css', stylesheetOf(product, page)],
    ['ui.js', `export default Object.freeze(${JSON.stringify(words, null, 2)});\n`],
    ['worker.js', ''],
    ['esm_dependencies.json', '[]'],
    ...harnessOf(HARNESS).map(({ name, body }) => [name, body]),
    ...modulesOf(product),
  ]);
  landPayload(payload, held);
  return [{ id: project.id, at: payloadLandingOf(declaredProject(project.id, 'the app this product carries')) }];
}

/**
 * The app the host seeds into `miniapps_dir` on first launch: every file below `source` at the name `builtin_source_files`
 * reads it by, and beside it the card the host opens it by.
 */
function landPayload(payload, held) {
  const bundle = join(mirrorRoot(seriesHome()), ...segmentsOf(payload.bundleRoot), payload.appId);
  rmSync(bundle, { recursive: true, force: true });
  mkdirSync(join(bundle, SOURCE), { recursive: true });
  for (const [name, body] of held) {
    const target = join(bundle, SOURCE, ...segmentsOf(name));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body, 'utf8');
  }
  const released = payloadLandingOf(declaredProject(payload.appId, 'the app this product releases'));
  rmSync(released, { recursive: true, force: true });
  mkdirSync(released, { recursive: true });
  writeFileSync(join(bundle, META), metaOf(payload), 'utf8');
  writeFileSync(join(released, META), metaOf(payload), 'utf8');
}

export function syncOpenAlgoFrontend(project) {
  return landAndReleasePayload(project);
}
