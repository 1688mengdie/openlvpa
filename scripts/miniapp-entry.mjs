#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { readJsonIn, segmentsOf } from './absorbed-sources.mjs';
import { wordsScript } from './word-css.mjs';

const DECLARATION = join(REPOSITORY_ROOT, 'scripts', 'miniapp-payload.json');

const SOURCE = 'source';

const APP_CARD = 'meta.json';

const PAGE = 'index.html';

const SCRIPT = 'ui.js';

const SPEAKER = 'words.js';

const PACKAGE_CARD = 'package.json';

const STORAGE_CARD = 'storage.json';

const SUFFIXES = Object.freeze(['index.html', 'style.css', 'ui.js', 'worker.js', 'esm_dependencies.json']);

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

const SCRIPT = 'ui.js';

const SPEAKER = 'words.js';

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
export function payloadBundleOf(payload, environment = process.env) {
  return join(userConfigRoot(environment), 'data', 'miniapps', payload.appId);
}

/**
 * The app the host seeds into `miniapps_dir` on first launch: every source file below `source` at the name
 * `builtin_source_files` reads it by, beside it the card the host opens it by: those five files the page is drawn from.
 * The words this repository states and the reader of them stand beside the script of that page, in the one module the
 * compiler puts in a module script, under the global the reader reads them at. The files the host itself writes into an
 * app directory stand beside them as its seed bundle leaves them, and a `storage.json` the host already wrote stays as
 * it is.
 */
function landPayload(payload, environment) {
  const bundle = payloadBundleOf(payload, environment);
  rmSync(join(bundle, SOURCE), { recursive: true, force: true });
  mkdirSync(join(bundle, SOURCE), { recursive: true });
  writeFileSync(join(bundle, APP_CARD), metaOf(payload), 'utf8');
  for (const name of SUFFIXES) {
    writeFileSync(join(bundle, SOURCE, name), readFileSync(join(at(payload.shell), name), 'utf8'), 'utf8');
  }
  const script = join(bundle, SOURCE, SCRIPT);
  writeFileSync(
    script,
    [wordsScript(at(payload.words)), readFileSync(join(at(payload.speaker), SPEAKER), 'utf8'), 'speak();', readFileSync(script, 'utf8')].join('\n'),
    'utf8',
  );
  writeFileSync(join(bundle, PACKAGE_CARD), `${JSON.stringify({ name: `miniapp-${payload.appId}`, private: true, dependencies: {} }, null, 2)}\n`, 'utf8');
  if (!existsSync(join(bundle, STORAGE_CARD))) writeFileSync(join(bundle, STORAGE_CARD), '{}\n', 'utf8');
}

/**
 * The app this product carries, landed at the one place the host seeds it from: the page and the server that answers
 * it are the ones the payload holds, and this bundle states how the host opens them.
 */
export function syncOpenAlgoFrontend(project, environment = process.env) {
  const payload = declaration();
  landPayload(payload, environment);
  return [{ id: project.id, at: payloadBundleOf(payload, environment) }];
}
