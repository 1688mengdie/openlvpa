#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { REPOSITORY_ROOT, pnpmEnvironment } from './target-dir.mjs';
import {
  LANDING_TREES,
  absorbedProjects,
  faceFiles,
  frontendProduct,
  frontendRoots,
  landedPlace,
  mirrorRoot,
  payloadFrontendOf,
  payloadFrontendRoot,
  seriesHome,
  treeMember,
} from './absorbed-sources.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';
import { run } from './target-dir.mjs';
import { readJsonText } from './toml-lines.mjs';
import { stagedClosure } from '../crates/wiring/python-runtime.mjs';
import { headText, keysIn, sentencesOf, tableOf } from '../crates/seams/openalgo-words/assemble.mjs';
import { seedOf } from '../crates/seams/openalgo-words/seed.mjs';
import { translated } from '../crates/seams/openalgo-words/generate.mjs';

const DECLARATION = join(REPOSITORY_ROOT, 'scripts', 'miniapp-payload.json');

const PATCH_DIR = join(REPOSITORY_ROOT, 'patches');

const BACKEND_ADAPTER = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-backend');

const OPENALGO_WORDS = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-words');

const LANDED = Object.freeze({
  page: 'index.html',
  script: 'ui.js',
  worker: 'worker.js',
  style: 'style.css',
  importMap: 'esm_dependencies.json',
  card: 'package.json',
  meta: 'meta.json',
  source: 'source',
});

/** The six files one built-in app carries, each read off the place the landing holds it: the names `builtin_source_files` writes. */
const BUNDLE_FILES = Object.freeze({
  [LANDED.meta]: LANDED.meta,
  [LANDED.page]: `${LANDED.source}/${LANDED.page}`,
  [LANDED.style]: `${LANDED.source}/${LANDED.style}`,
  [LANDED.script]: `${LANDED.source}/${LANDED.script}`,
  [LANDED.worker]: `${LANDED.source}/${LANDED.worker}`,
  [LANDED.importMap]: `${LANDED.source}/${LANDED.importMap}`,
});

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

const MODULE_TAG =
  /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>[\s\S]*?<\/script>|<link\b[^>]*\brel\s*=\s*["'](?:module)?preload["'][^>]*>|<link\b[^>]*\brel\s*=\s*["'][^"']*\bstylesheet\b[^"']*["'][^>]*>|<link\b[^>]*\brel\s*=\s*["'][^"']*\bicon\b[^"']*["'][^>]*>/gi;

const MODULE_SCRIPT = /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>/i;

const QUOTED = '(?<quote>["\'`])(?<specifier>[^"\'`]+)\\k<quote>';
const CELL = '__openalgo_modules__';
const STATEMENT_LEAD = '(?:\\bfrom|\\bimport|\\bexport\\s*\\*\\s*from)';
const DYNAMIC_LEAD = '\\bimport\\s*\\(\\s*';
const PROGRAM_IMPORT = new RegExp(`(?<![\\w$.])(?<lead>${STATEMENT_LEAD})\\s*${QUOTED}`, 'g');
const PROGRAM_TAKE = new RegExp(`(?<![\\w$.])(?<lead>\\bfrom)\\s*${QUOTED}`, 'g');
const DYNAMIC_IMPORT = new RegExp(`(?<![\\w$.])${DYNAMIC_LEAD}${QUOTED}\\s*\\)`, 'g');
const CELL_READ = new RegExp(`(?<![\\w$.])${CELL}\\s*\\[`, 'g');
const WORKER_START = /new Worker\(/;
const IMPORT_MAP = /<script\b[^>]*\btype\s*=\s*["']importmap["'][^>]*>([\s\S]*?)<\/script>/i;
const KEYED_IMPORTS = /["']([^"'\s]+)["']\s*:\s*["']([^"']+)["']/g;

const META_URL = /\bimport\s*\.\s*meta\s*\.\s*url\b/g;
const META_RESOLVE = /\bimport\s*\.\s*meta\s*\.\s*resolve\s*(?=[?.\w$])/g;
const SPECIFIER_SHAPE = /^(?:\.{0,2}\/)?[\w@~][^\s"']*\.m?js$/;

const TAKING_SHAPE = /\bexport\s*\*\s*(?:as\s+([\w$]+)\s*)?from\s*(["'`])([^"'`]+)\2/g;
const DECLARING_SHAPE = /\bexport\s+(?=(?:const|let|var|function|class|async\s+function)\b)/g;
const EXPORT_DEFAULT = /\bexport\s+default\s+/g;
const LEADING_SEMICOLONS = /^;+/g;

const SPLIT =
  /(?<![\w$])(?<!\.)import\s*(?<named>\{[^}]*\}|[\w$]+|\*)\s*from\s*(?<take>["'`])(?<takeSpecifier>[^"'`]+)\k<take>|(?<![\w$])(?<!\.)import\s*(?<bare>["'`])(?<bareSpecifier>[^"'`]+)\k<bare>|\bexport\s*\*\s*(?:as\s+(?<namespace>[\w$]+)\s*)?from\s*(?<star>["'`])(?<starSpecifier>[^"'`]+)\k<star>|\bexport\s*\{(?<list>[^}]*)\}\s*(?:from\s*(?<quote>["'`])(?<handed>[^"'`]+)\k<quote>)?/g;

const BINDINGS = /\bexport\s*\{([^}]*)\}|\bexport\s+(?:const|let|var)\s+([\w$]+)/g;
const MAPPED = /const\s+([\w$]+)\s*=\s*\{((?:\s*[\w$]+\s*:\s*[\w$]+,?)*)\s*\}/g;
const REPLY_SHAPE = /\)\)\n(?=[?:,)\]};\s])/g;

function specifiersOf(body, pattern) {
  return [...body.matchAll(pattern)]
    .filter((match) => match.groups !== undefined && match.groups.specifier !== undefined)
    .map((match) => [match.groups.specifier, match.groups.lead, match.index]);
}

function topLevelReads(chunk, moduleOf, patterns = null) {
  const reads = [];
  for (const pattern of patterns === null ? [PROGRAM_IMPORT, DYNAMIC_IMPORT] : [patterns]) {
    for (const [specifier, lead, at] of specifiersOf(chunk.body, pattern)) {
      if (!SPECIFIER_SHAPE.test(specifier)) continue;
      if (lead !== undefined && lead !== 'import') continue;
      if (pattern === PROGRAM_TAKE && touched(chunk.body, at, CELL_READ)) continue;
      const hit = moduleOf(chunk.at, specifier);
      if (hit === null || reads.includes(hit)) continue;
      reads.push(hit);
    }
  }
  return reads;
}

function touched(body, at, pattern) {
  return [...body.slice(0, at).matchAll(pattern)].some((cell) => at - (cell.index + cell[0].length) <= 2);
}

function entries(stated) {
  return (stated ?? '')
    .split(',')
    .map((one) => one.trim())
    .filter((one) => one !== '');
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
  const known = [...DECLARED.ignored, ...DECLARED.identity, DECLARED.carried, ...DECLARED.bundle, ...DECLARED.closure, DECLARED.version];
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
  return payload;
}

/** The directory below the product's own `src/` where the host build reads the assets it embeds. */
function payloadBundleRoot(payload) {
  return join(mirrorRoot(seriesHome()), ...String(payload[DECLARED.bundle[1]]).split('/'));
}

/** The directory below the app root where the closure `requirements.txt` states stands staged. */
export function closureDirectory(project, payload) {
  return join(mirrorRoot(project), ...String(payload[DECLARED.closure[0]]).split('/'));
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

function statedBindings(body) {
  const found = new Map();
  for (const match of String(body ?? '').matchAll(MAPPED)) {
    for (const pair of match[2].split(',').map((one) => one.trim()).filter((one) => one !== '')) {
      const [local, stated] = pair.split(':').map((one) => one.trim());
      found.set(stated, local);
    }
  }
  if (found.size === 0) return null;
  for (const match of String(body ?? '').matchAll(BINDINGS)) {
    const names = match[1] === undefined ? [match[2]] : entries(match[1]).map((one) => one.split(/\s+as\s+/).pop().trim());
    for (const name of names) found.set(name, name);
  }
  return found;
}

function handedOver(body, stated) {
  const bindings = statedBindings(body);
  if (bindings === null) return null;
  return bindings.has(stated) ? bindings.get(stated) : null;
}

function withoutExports(body, read, chunkOf = () => null, bodyOf = () => null, nameOf = () => null) {
  const names = [];
  const defaults = [];
  const sourceOf = (specifier) => chunkOf(specifier) ?? null;
  const taking = (named, specifier) => {
    const same = sourceOf(specifier);
    if (same !== null) {
      const body = bodyOf(same);
      const lines = [];
      for (const entry of entries(/\{([^}]*)\}/.exec(named)?.[1])) {
        const [local, stated] = entry.split(/\s+as\s+/).map((one) => one.trim());
        const over = handedOver(body, local);
        if (over === null) continue;
        lines.push(`const ${stated ?? local} = ${over};`);
      }
      const namespace = /\*\s*as\s+([\w$]+)/.exec(named);
      if (namespace !== null) lines.push(`const ${namespace[1]} = ${CELL}[${JSON.stringify(nameOf(same))}];`);
      const own = /^([\w$]+)$/.exec(named);
      if (own !== null) lines.push(`const ${own[1]} = ${CELL}[${JSON.stringify(nameOf(same))}].default;`);
      return lines.length === 0 ? '' : `{\n${lines.join('\n')}\n}`;
    }
    const lines = [];
    for (const entry of entries(/\{([^}]*)\}/.exec(named)?.[1])) {
      const [local, stated] = entry.split(/\s+as\s+/).map((one) => one.trim());
      lines.push(`const ${stated ?? local} = cell[${JSON.stringify(local)}];`);
    }
    const namespace = /\*\s*as\s+([\w$]+)/.exec(named);
    if (namespace !== null) lines.push(`const ${namespace[1]} = cell;`);
    const own = /^([\w$]+)$/.exec(named);
    if (own !== null) lines.push(`const ${own[1]} = cell.default;`);
    return lines.length === 0 ? '' : `{\nconst cell = await ${CELL}[${JSON.stringify(specifier)}];\n${lines.join('\n')}\n}`;
  };
  const handing = (stated, specifier) => {
    const same = sourceOf(specifier);
    if (same !== null) return '';
    return entries(stated)
      .map((entry) => {
        const [local, as] = entry.split(/\s+as\s+/).map((one) => one.trim());
        return `__openalgo_exports__[${JSON.stringify(as ?? local)}] = ${CELL}[${JSON.stringify(specifier)}][${JSON.stringify(local)}];`;
      })
      .join('\n');
  };
  let text = body;
  text = text.replace(EXPORT_DEFAULT, () => {
    defaults.push(`__openalgo_default__${defaults.length}`);
    return `const __openalgo_default__${defaults.length - 1} = `;
  });
  for (const [index, local] of defaults.entries()) names.push([index === 0 ? 'default' : `default${index}`, local]);
  const returns = [];
  text = text.replace(DECLARING_SHAPE, (whole, declaring, declared) => {
    for (const one of declared.split(',')) {
      const hit = /^([\w$]+)/.exec(one.trim());
      if (hit !== null) names.push([hit[1], hit[1]]);
    }
    return '';
  });
  text = text.replace(TAKING_SHAPE, (whole, namespace, quote, specifier) => (sourceOf(specifier) === null ? `__openalgo_exports__[${JSON.stringify(namespace ?? 'default')}] = await ${CELL}[${JSON.stringify(specifier)}];` : ''));
  text = text.replace(SPLIT, (whole, ...splits) => {
    const { named, takeSpecifier, bareSpecifier, starSpecifier, list, handed } = splits.at(-1).groups ?? {};
    if (named !== undefined) return taking(named, takeSpecifier);
    if (bareSpecifier !== undefined) return `await ${CELL}[${JSON.stringify(bareSpecifier)}];`;
    if (starSpecifier !== undefined) return '';
    if (handed !== undefined) {
      returns.push(handing(list, handed));
      return '';
    }
    for (const entry of entries(list)) {
      const [local, stated] = entry.split(/\s+as\s+/).map((one) => one.trim());
      names.push([stated ?? local, local]);
    }
    return '';
  });
  text = text.replace(LEADING_SEMICOLONS, () => '');
  const rest = [
    ...names.map(([stated, local]) => `__openalgo_exports__[${JSON.stringify(stated)}] = ${local};`),
    ...returns,
  ].filter((one) => one !== '').join('\n');
  return rest === '' ? text : `${text}\n${rest}`;
}

function pageEntry(page) {
  const scripts = (page.match(MODULE_TAG) ?? []).filter((tag) => /^<script\b/i.test(tag));
  const reached = scripts.map((tag) => moduleSpecifier(tag)).filter((reference) => reference !== null);
  return reached[0] ?? null;
}

function blanked(text) {
  return text.replace(/[^\n]/g, ' ');
}

function metaText(name, text) {
  return text
    .replace(META_RESOLVE, () => `__openalgo_resolve__.bind(null, ${JSON.stringify(name)}, `)
    .replace(META_URL, () => `__openalgo_base__[${JSON.stringify(name)}]`)
    .replace(REPLY_SHAPE, '))');
}

const RESOLVE_DEFINITION =
  'const __openalgo_resolve__ = (from, specifier) => new URL(specifier, new URL(__openalgo_base__[from]).origin + "/");';

function selfContainedModule(project, page, written) {
  const product = landingProduct(project);
  const productRoot = resolve(product);
  const moduleName = (at) => relative(productRoot, resolve(at)).split(sep).join('/');
  const held = [];
  const indexAt = new Map();
  const moduleOf = (from, specifier) => {
    if (REFERENCE_SCHEMES.test(specifier) || specifier.startsWith('//') || specifier.startsWith('#')) return null;
    const at = builtPath(productRoot, from, specifier);
    if (at === null) return null;
    const known = indexAt.get(at);
    if (known !== undefined) return known;
    if (!existsSync(at) || !statSync(at).isFile()) {
      throw new Error(
        `[sync-openalgo-frontend] ${at} stands nowhere, and ${from} names it as the module the frontend it was built into reads`,
      );
    }
    const index = held.length;
    indexAt.set(at, index);
    held.push({ at, name: moduleName(at), body: readFileSync(at, 'utf8'), reaches: [], later: [] });
    return index;
  };
  const named = (from, specifier) => {
    if (!SPECIFIER_SHAPE.test(specifier)) return null;
    const hit = moduleOf(from, specifier);
    return hit === null ? null : held[hit].name;
  };
  const stated = page.stated;
  const pageModule = pageEntry(stated);
  if (pageModule === null) {
    throw new Error(
      `[sync-openalgo-frontend] ${LANDED.page} states no module the frontend it was built into reads, so the page this chain ` +
        'would land runs nothing',
    );
  }
  const entry = moduleOf(join(productRoot, LANDED.page), pageModule);
  for (let index = 0; index < held.length; index += 1) {
    for (const pattern of [PROGRAM_IMPORT, DYNAMIC_IMPORT]) {
      for (const [specifier] of specifiersOf(held[index].body, pattern)) {
        if (SPECIFIER_SHAPE.test(specifier)) moduleOf(held[index].at, specifier);
      }
    }
  }
  for (const chunk of held) {
    chunk.reaches = topLevelReads(chunk, moduleOf, PROGRAM_TAKE);
    chunk.later = topLevelReads(chunk, moduleOf, DYNAMIC_IMPORT);
  }
  const ordered = [];
  const placed = new Set();
  const placing = new Set();
  const place = (index) => {
    if (placed.has(index) || placing.has(index)) return;
    placing.add(index);
    for (const reached of held[index].reaches) place(reached);
    placing.delete(index);
    placed.add(index);
    ordered.push(held[index]);
  };
  for (let index = 0; index < held.length; index += 1) place(index);
  const later = new Set();
  for (const chunk of held) {
    for (const reached of chunk.later) {
      if (reached !== entry) later.add(reached);
    }
  }
  const handedOut = (index) =>
    withoutExports(
      held[index].body,
      (specifier) => named(held[index].at, specifier),
      (specifier) => moduleOf(held[index].at, specifier),
      (same) => held[same].body,
      (same) => held[same].name,
    );
  const texts = new Map(held.map((chunk, index) => [index, handedOut(index)]));
  const words = sentencesOf(texts.values());
  const table = tableOf(seedWords());
  const reading = Object.fromEntries(table.rows);
  const missing = [];
  for (const [index, body] of texts) {
    const read = translated(body, reading);
    texts.set(index, read.text);
    missing.push(...read.missing.map((site) => ({ ...site, where: moduleName(held[index].at) })));
  }
  if (missing.length > 0) {
    throw new Error(
      `[sync-openalgo-frontend] ${missing.length} word(s) the built frontend renders stand under no Chinese row of the table, the first ` +
        `at ${missing[0].where} as ${JSON.stringify(missing[0].value)}: a view that reads its English back through a table is no Chinese ` +
        `view, and this chain lands none of it`,
    );
  }
  const keys = new Set(words.keys());
  const readIn = (chunk) => keysIn(chunk.body, reading).sort();
  for (const chunk of held) for (const [, key] of readIn(chunk)) keys.add(key);
  const entryName = held[entry].name;
  let hand = 0;
  let pageText = '';
  for (const [from, to] of page.indices) {
    pageText += `${written.slice(hand, hand + (to - from))}${stated.slice(from, to)}`;
    hand += to - from;
  }
  pageText += written.slice(hand);
  const cellOf = (chunk) => {
    const index = held.indexOf(chunk);
    const head = headText(readIn(chunk).map(([, key]) => key));
    return `${CELL}[${JSON.stringify(moduleName(chunk.at))}] = (() => {\n${head === '' ? '' : `${head}\n`}${metaText(chunk.name, texts.get(index))}\nreturn __openalgo_exports__;\n})();`;
  };
  return {
    chunks: held,
    table,
    text: [
      headText([...keys].sort()),
      'const __openalgo_exports__ = {};',
      'const __openalgo_modules__ = {};',
      `const __openalgo_base__ = { ${JSON.stringify(entryName)}: ${JSON.stringify(`data:text/javascript;base64,${Buffer.from(pageText, 'utf8').toString('base64')}`)} };`,
      RESOLVE_DEFINITION,
      ...ordered.filter((chunk) => !later.has(held.indexOf(chunk))).map(cellOf),
      ...ordered.filter((chunk) => later.has(held.indexOf(chunk))).map(cellOf),
      `const __openalgo_entry__ = await ${CELL}[${JSON.stringify(entryName)}];`,
    ].join('\n'),
  };
}

/// The words this repository states under a key of its own: the data files the words stand in, one table over which the
/// helpers are stated. A word a page renders and this table states no Chinese for is reported rather than filled in.
function seedWords() {
  return seedOf(join(OPENALGO_WORDS, 'zh'));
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

function workerModule(product) {
  const workers = builtModules(product).filter((at) => WORKER_START.test(readFileSync(at, 'utf8')));
  if (workers.length === 0) return '';
  if (workers.length > 1) {
    throw new Error(
      `[sync-openalgo-frontend] ${workers.join(', ')} each start a worker, and the one worker a MiniApp carries is the one the ` +
        'frontend it was built into starts',
    );
  }
  const source = readFileSync(workers[0], 'utf8');
  return [
    `const __openalgo_worker_url__ = URL.createObjectURL(new Blob([${JSON.stringify(source)}], { type: 'text/javascript' }));`,
    `const __openalgo_worker__ = new Worker(__openalgo_worker_url__, { type: 'module' });`,
  ].join('\n');
}

function importMapOf(product) {
  const maps = builtModules(product)
    .map((at) => IMPORT_MAP.exec(readFileSync(at, 'utf8')))
    .filter((held) => held !== null)
    .map((held) => [...held[1].matchAll(KEYED_IMPORTS)].map((one) => [one[1], one[2]]));
  if (maps.length === 0) return '[]';
  if (maps.length > 1) {
    throw new Error(
      `[sync-openalgo-frontend] ${product} states ${maps.length} import maps, and a MiniApp carries the one the page it was built ` +
        'into states',
    );
  }
  return JSON.stringify(maps[0].map(([name, url]) => ({ name, url })));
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
  const spans = [...stated.matchAll(MODULE_TAG)].map((tag) => ({ from: tag.index, to: tag.index + tag[0].length, tag: tag[0] }));
  if (!spans.some((span) => MODULE_SCRIPT.test(span.tag))) {
    throw new Error(
      `[sync-openalgo-frontend] ${LANDED.page} states no module for the frontend it was built into, so the page this chain ` +
        'would land runs nothing',
    );
  }
  return { stated, indices: spans.map((span) => [span.from, span.to]) };
}

function pageFor(product, page) {
  let document = '';
  let last = 0;
  for (const [from, to] of page.indices) {
    document += inlineMarkupReferences(product, product, page.stated.slice(last, from));
    document += blanked(page.stated.slice(from, to));
    last = to;
  }
  document += inlineMarkupReferences(product, product, page.stated.slice(last));
  return inlineStyleReferences(product, product, document);
}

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

export function buildMiniApp(project, payload, environment) {
  const tree = payloadFrontendOf(project);
  const { command, root } = frontendProduct(project);
  const held = pnpmEnvironment(environment);
  const entry = pnpmEntry(held);
  run(process.execPath, [entry, 'install', '--config.node-linker=hoisted', '--ignore-scripts'], tree, held);
  rmSync(root, { recursive: true, force: true });
  run(process.execPath, [entry, 'run', command], tree, held);
  if (!existsSync(join(root, LANDED.page)) || readdirSync(root).length === 0) {
    throw new Error(
      `[sync-openalgo-frontend] ${root} carries no page or no file once \`${command}\` ran in it, and the product the host reads is ` +
        'one that step lays',
    );
  }
  return root;
}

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
  return Object.freeze({ ...held, root: '' });
}

function carriedPlace(project, place) {
  const root = landingRoot(project);
  const at = resolve(join(root, ...String(place).split(/[\\/]/).filter((part) => part !== '' && part !== '.')));
  const listed = relative(resolve(root), at).split('\\').join('/');
  if (listed === '..' || listed.startsWith('../') || isAbsolute(listed)) {
    throw new Error(`[sync-openalgo-frontend] ${project.id} states ${JSON.stringify(place)} beside its backend, which stands outside the tree`);
  }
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
  walk(at, '');
  return kept;
}

function identityCard(payload, backend) {
  return JSON.stringify(
    {
      id: payload.appId,
      name: payload.appId,
      description: `${payload.appId}, a MiniApp landed from the tree it names.`,
      icon: 'ChartCandlestick',
      category: 'finance',
      tags: [payload.appId],
      version: payload[DECLARED.version],
      created_at: 0,
      updated_at: 0,
      backend: {
        entry: backend.entry,
        root: backend.root,
        requirements: backend.requirements,
      },
      permissions: {
        fs: { read: ['{appdata}'], write: ['{appdata}'] },
        shell: { allow: [] },
        net: { allow: [] },
        node: { enabled: false, max_memory_mb: 128, timeout_ms: 5000 },
      },
      ai_context: null,
      runtime: {
        source_revision: `src:1:0`,
        content_hash: '',
        deps_revision: '',
        deps_dirty: false,
        worker_restart_required: false,
        ui_recompile_required: false,
      },
      runtime_profile: 'compatibility',
      i18n: { locales: { [payload.locale]: { name: payload.appId, description: `${payload.appId}, a MiniApp landed from the tree it names.` } } },
    },
    null,
    2,
  );
}

function readEntry(project, stated) {
  const at = join(landingRoot(project), ...stated.split('/'));
  if (!existsSync(at) || !statSync(at).isFile()) {
    throw new Error(
      `[sync-openalgo-frontend] ${project.id}: ${at} stands nowhere, and the identity card names it as a place of the backend ` +
        'the host starts',
    );
  }
  return readFileSync(at, 'utf8');
}

/**
 * The places a landing holds: the program the card names, the requirements the closure reads, the rest of the tree
 * kept beside them, and the page the host renders. `meta.json` names each by its path below the app directory, which
 * is the directory `PathManager::miniapp_dir` opens and the one `worker_host.js` starts in.
 */
function backendPlaces(project, backend) {
  const places = new Map();
  for (const stated of [backend.entry, backend.requirements]) {
    places.set(placeInLanding(stated, backend.root), readEntry(project, stated));
  }
  for (const name of carriedPlace(project, backend.served ?? '.')) {
    const place = placeInLanding(name, backend.root);
    if (places.has(place)) continue;
    const at = join(landingRoot(project), ...name.split('/'));
    places.set(place, readFileSync(at, 'utf8'));
  }
  return places;
}

function placeInLanding(name, root) {
  const held = String(name).split(/[\\/]/).filter((part) => part !== '' && part !== '.');
  if (held.includes('..')) {
    throw new Error(`[sync-openalgo-frontend] ${JSON.stringify(name)} climbs out of the landing, and the backend stands inside it`);
  }
  const stated = held.join('/');
  if (stated === root || stated.startsWith(`${root}/`)) return stated;
  return `${root}/${stated}`;
}

/** The directory the landing stands in: the app root, read off the tree the take laid rather than off a place of its own. */
function landingRoot(project) {
  return mirrorRoot(project);
}

function landAndReleasePayload(project) {
  const payload = payloadDeclaration();
  const product = landingProduct(project);
  const page = splitPage(readFileSync(join(product, LANDED.page), 'utf8').replace(/\r\n/g, '\n'));
  const written = pageFor(product, page);
  const built = selfContainedModule(project, page, written);
  const backend = resolvedBackend(project);
  const places = backendPlaces(project, backend);
  places.set(LANDED.card, `${JSON.stringify({ name: `miniapp-${payload.appId}`, private: true, dependencies: {} }, null, 2)}\n`);
  for (const name of ['backend.py', 'closure.py', '__main__.py']) {
    places.set(name, readFileSync(join(BACKEND_ADAPTER, name), 'utf8'));
  }
  places.set(LANDED.meta, identityCard(payload, backend));
  for (const [name, body] of [
    [LANDED.page, written],
    [LANDED.style, stylesheetsOf(product, page.stated)],
    [LANDED.script, built.text],
    [LANDED.worker, workerModule(product)],
    [LANDED.importMap, importMapOf(product)],
  ]) {
    places.set(`${LANDED.source}/${name}`, body);
  }
  return [{ id: project.id, at: payloadBundles(project, { places, requirements: places.get(backend.requirements) }) }];
}

/**
 * The assets the host embeds into its own build: one directory per app id below the bundle root the card names, holding
 * the six files `BuiltinMiniAppBundle` carries, so `BUILTIN_APPS` reads each of them off an `include_str!` and the host
 * seeds the app into `PathManager::miniapps_dir` on first launch. The closure the app runs on is staged beside it once,
 * read off the requirements file the same landing carries.
 */
export function payloadBundles(project, { places, requirements }) {
  const payload = payloadDeclaration();
  const bundle = join(payloadBundleRoot(payload), payload.appId);
  rmSync(bundle, { recursive: true, force: true });
  for (const [name, place] of Object.entries(BUNDLE_FILES)) {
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