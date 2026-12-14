#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { frontendScript, mirrorRoot, readJsonIn, segmentsOf, seriesHome } from './absorbed-sources.mjs';
import { wordsScript } from './word-css.mjs';

const DECLARATION = join(REPOSITORY_ROOT, 'scripts', 'miniapp-payload.json');

const SOURCE = 'source';

const APP_CARD = 'meta.json';

const PACKAGE_CARD = 'package.json';

const STORAGE_CARD = 'storage.json';

const SUFFIXES = Object.freeze(['index.html', 'style.css', 'ui.js', 'worker.js', 'esm_dependencies.json']);

const ARTIFACTS = 'assets';

const PAGE = 'index.html';

const WORDS_CARD = 'openalgo-words.js';

const SPEAK_CARD = 'openalgo-i18n.mjs';

const STATED = Object.freeze(['_comment', 'appId', 'source', 'version', 'locale', 'cards', 'words', 'speaker', 'shell']);

const NAMESPACE = 'openbitfun';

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
  for (const key of ['appId', 'source', 'locale', 'words', 'speaker', 'shell']) {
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

/** The directory the build of this app's page wrote that page at, in the payload the server of that app answers it from. */
function frontendOf(built) {
  const served = join(built.payload, 'app');
  const root = relative(served, built.frontend);
  if (root === '' || root.split(sep).includes('..')) throw new Error(`[sync-openalgo-frontend] ${built.frontend} stands outside ${served}, and the server of this app answers the page of its build below that one place`);
  return root.split(sep).join('/');
}

/**
 * The page the server of this app answers, in the one file it is said in at the address that server answers a file of the build
 * at. That file stands stated once, after every file of the build and before the body it is drawn in closes, and it reaches the
 * words and their reader through one static import, so a word reaches the screen before the page runs and every word the page says
 * afterwards is said in the same language.
 */
function saidOnPage(held) {
  const tags = `<script type="module" src="/${ARTIFACTS}/${WORDS_CARD}"></script>`;
  const closes = held.lastIndexOf('</body>');
  if (closes < 0) throw new Error(`[sync-openalgo-frontend] ${PAGE} closes no body, and the words the page is said in stand before one`);
  if (held.slice(0, closes).lastIndexOf('<body') < 0) throw new Error(`[sync-openalgo-frontend] ${PAGE} opens no body, and the words the page is said in stand inside one`);
  return `${held.slice(0, closes)}${tags}\n${held.slice(closes)}`;
}

/**
 * The page of the app this product carries: the one the build of its server's frontend wrote, said in the words this repository
 * states, at the two files it is said in beside every file that build wrote. The files of that page address the root the build was
 * run at, so they stand where that build put them, at the root that build named, and none of them is carried anywhere else.
 */
function landFrontend(payload, built) {
  const page = join(built.frontend, PAGE);
  writeFileSync(page, saidOnPage(readFileSync(page, 'utf8')), 'utf8');
  writeFileSync(join(built.frontend, ARTIFACTS, WORDS_CARD), wordsScript(at(payload.words)), 'utf8');
  const speak = readFileSync(at(payload.speaker), 'utf8');
  writeFileSync(join(built.frontend, ARTIFACTS, SPEAK_CARD), `${speak}\nspeak();\n`, 'utf8');
}

/** The root `PathManager::get_user_config_root` reads off the environment this chain runs in: the namespace its own identity states. */
function userConfigRoot(environment) {
  const stated = environment.OPENBITFUN_USER_ROOT ?? environment.OPENBITFUN_E2E_USER_ROOT;
  if (typeof stated === 'string' && stated !== '') return stated;
  if (process.platform === 'win32') {
    const roaming = environment.APPDATA ?? environment.Appdata;
    if (typeof roaming !== 'string' || roaming === '') throw new Error(`[sync-openalgo-frontend] the host states no APPDATA, and the user config root this product seeds its apps below is read off it`);
    return join(roaming, NAMESPACE);
  }
  const home = homedir();
  if (process.platform === 'darwin') return join(home, 'Library', 'Application Support', NAMESPACE);
  return join(environment.XDG_CONFIG_HOME ?? join(home, '.config'), NAMESPACE);
}

/**
 * The directory the app this product carries stands at: the one `PathManager::miniapps_dir` seeds the host's own built-in apps into,
 * and the one `PathManager::miniapp_dir` reads an app of that id from.
 */
function payloadBundleOf(payload, environment) {
  return join(userConfigRoot(environment), 'data', 'miniapps', payload.appId);
}

/**
 * The app the host seeds into `miniapps_dir` on first launch: every source file below `source` at the name
 * `builtin_source_files` reads it by, beside it the card the host opens it by: those five files the page is drawn from.
 * The files the host itself writes into an app directory stand beside them as its seed bundle leaves them, and a
 * `storage.json` the host already wrote stays as it is.
 */
function landPayload(payload, environment) {
  const bundle = payloadBundleOf(payload, environment);
  rmSync(join(bundle, SOURCE), { recursive: true, force: true });
  mkdirSync(join(bundle, SOURCE), { recursive: true });
  writeFileSync(join(bundle, APP_CARD), metaOf(payload), 'utf8');
  for (const name of SUFFIXES) {
    writeFileSync(join(bundle, SOURCE, name), readFileSync(join(at(payload.shell), name), 'utf8'), 'utf8');
  }
  writeFileSync(join(bundle, PACKAGE_CARD), `${JSON.stringify({ name: `miniapp-${payload.appId}`, private: true, dependencies: {} }, null, 2)}\n`, 'utf8');
  if (!existsSync(join(bundle, STORAGE_CARD))) writeFileSync(join(bundle, STORAGE_CARD), '{}\n', 'utf8');
}

/**
 * The app this product carries, landed at the one place the host seeds it from and said in the words of this repository: the page
 * and the server that answers it are the ones the payload holds, and this bundle states how the host opens them.
 */
export function syncOpenAlgoFrontend(project, built, environment = process.env) {
  const payload = declaration();
  landFrontend(payload, built);
  landPayload(payload, environment);
  return [{ id: project.id, at: payloadBundleOf(payload, environment) }];
}
