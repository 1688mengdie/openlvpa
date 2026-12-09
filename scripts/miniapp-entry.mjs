#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { REPO_ROOT, TREE_PACKAGE_MANIFEST, absorbedProjects, frontend, frontendMembership, frontendRoots, hiddenFromWalk, mirrorRoot, patchSource, patchSourceFiles, payloadFrontendRoot } from './absorbed-sources.mjs';
import { readJsonText } from './toml-lines.mjs';

const DECLARATION = join(REPO_ROOT, 'scripts', 'miniapp-payload.json');
const PATCH_DIR = join(REPO_ROOT, 'patches');
export const PATCH_SUFFIX = '.patch.json';
export const LANDINGS = Object.freeze(['frontend', 'member', 'create']);

const INSTALLED_MINIAPPS = 'miniapps';

const SOURCE_INDEX = 'index.html';

function frontendProductPath(project) {
  const built = frontend(project)?.build;
  if (typeof built !== 'string' || built === '') {
    throw new Error(
      `[sync-openalgo-frontend] ${project.id} states no \`sync.frontend.build\`, so the page the host runs is written by nothing ` +
        'that tree ships',
    );
  }
  return join(mirrorRoot(project), ...payloadFrontendRoot(project).split('/'), ...built.split('/').filter((part) => part !== ''));
}

const SOURCE_PACKAGE = TREE_PACKAGE_MANIFEST;

const BACKEND_ROOT = 'source';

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

const QUOTED = '(?<quote>["\'`])(?<specifier>[^"\'`]+)\\k<quote>';
const CELL = '__openalgo_modules__';
const STATEMENT_LEAD = '(?:\\bfrom|\\bimport|\\bexport\\s*\\*\\s*from)';
const DYNAMIC_LEAD = '\\bimport\\s*\\(\\s*';
const PROGRAM_IMPORT = new RegExp(`(?<![\\w$.])(?<lead>${STATEMENT_LEAD})\\s*${QUOTED}`, 'g');
const PROGRAM_TAKE = new RegExp(`(?<![\\w$.])(?<lead>\\bfrom)\\s*${QUOTED}`, 'g');
const DYNAMIC_IMPORT = new RegExp(`(?<![\\w$.])${DYNAMIC_LEAD}${QUOTED}\\s*\\)`, 'g');
const CELL_READ = new RegExp(`(?<![\\w$.])${CELL}\\s*\\[`, 'g');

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

const SPLIT =
  /(?<![\w$])(?<!\.)import\s*(?<named>\{[^}]*\}|[\w$]+|\*)\s*from\s*(?<take>["'`])(?<takeSpecifier>[^"'`]+)\k<take>|(?<![\w$])(?<!\.)import\s*(?<bare>["'`])(?<bareSpecifier>[^"'`]+)\k<bare>|\bexport\s*\*\s*(?:as\s+(?<namespace>[\w$]+)\s*)?from\s*(?<star>["'`])(?<starSpecifier>[^"'`]+)\k<star>|\bexport\s*\{(?<list>[^}]*)\}\s*(?:from\s*(?<quote>["'`])(?<handed>[^"'`]+)\k<quote>)?/g;

function entries(stated) {
  return (stated ?? '')
    .split(',')
    .map((one) => one.trim())
    .filter((one) => one !== '');
}

const SPECIFIER_SHAPE = /^(?:\.{0,2}\/)?[\w@~][^\s"']*\.m?js$/;

const META_URL = /\bimport\s*\.\s*meta\s*\.\s*url\b/g;
const META_RESOLVE = /\bimport\s*\.\s*meta\s*\.\s*resolve\s*(?=\?|(?=[^\w$]))/g;

function readJson(at) {
  try {
    return readJsonText(readFileSync(at, 'utf8'), at);
  } catch (error) {
    throw new Error(`[sync-openalgo-frontend] ${at} does not read as JSON (${error.message})`);
  }
}

export function payloadDeclaration() {
  if (!existsSync(DECLARATION)) {
    throw new Error(`[payload] the payload declaration is missing: ${DECLARATION}`);
  }
  const payload = readJson(DECLARATION);
  for (const key of ['appId', 'source', 'entry', 'runtime']) {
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
  const extra = Object.keys(payload).filter((key) => !['_comment', 'appId', 'source', 'entry', 'runtime', 'frontend'].includes(key));
  if (extra.length > 0) {
    throw new Error(
      `[sync-openalgo-frontend] ${DECLARATION} carries ${extra.join(', ')}, and a patch states itself in patches/ rather than a ` +
        'second time here',
    );
  }
  return payload;
}

export function payloadProject(payload) {
  const project = absorbedProjects().find((entry) => entry.id === payload.source);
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

export function patchFiles() {
  if (!existsSync(PATCH_DIR)) return [];
  const names = readdirSync(PATCH_DIR).sort();
  return names.filter((name) => name.endsWith(PATCH_SUFFIX)).map((name) => join(PATCH_DIR, name));
}

function landingHead(patch) {
  if (typeof patch.landed !== 'string' || patch.landed === '') return null;
  const head = patch.landed.split(':')[0].trim();
  return LANDINGS.includes(head) ? head : null;
}

function readPatch(path) {
  const patch = readJson(path);
  const name = path.split(/[\\/]/).pop();
  const landing = landingHead(patch);
  if (landing !== 'frontend') return null;
  const files = patchSourceFiles(name, patch);
  if (files.length === 0) {
    throw new Error(
      `[sync-openalgo-frontend] patches/${name} lands on frontend and states no file, so no step of this chain carries it anywhere`,
    );
  }
  return { path, name, patch, files, landing };
}

function patchName(file) {
  const segments = file.split('/');
  const tree = absorbedProjects().find((entry) => segments[0] === entry.id);
  if (tree === undefined) return null;
  const inside = segments.slice(1);
  return inside.includes('..') ? null : { tree, inside };
}

export function patchedTreeFile(namedFile) {
  const named = patchName(namedFile);
  if (named === null) return null;
  const root = mirrorRoot(named.tree);
  const file = resolve(join(root, ...named.inside));
  const kept = relative(resolve(root), file).split('\\').join('/');
  if (kept === '' || kept === '..' || kept.startsWith('../') || isAbsolute(kept)) return null;
  return { project: named.tree, inside: named.inside, file };
}

export function declaredPatches(project) {
  const patches = [];
  for (const held of readPatchDeclarations()) {
    if (held.landing !== 'frontend') continue;
    for (const file of held.files) {
      if (!file.file.startsWith(`${project.id}/`)) continue;
      const placed = patchedTreeFile(file.file);
      if (placed === null) {
        throw new Error(
          `[sync-openalgo-frontend] patches/${held.name} names ${JSON.stringify(file.file)}, and the body it states lands outside ` +
            'the tree it names',
        );
      }
      const named = [placed.project.id, ...placed.inside].join('/');
      patches.push({ name: held.name, path: held.path, patch: held.patch, files: [{ file: named, replacements: file.replacements }] });
    }
  }
  return patches;
}

export function readPatchDeclarations() {
  return patchFiles().map((path) => readPatch(path)).filter((held) => held !== null);
}

export function resolveLanding(payload) {
  if (process.env.OPENBITFUN_MINIAPP_ROOT) {
    return join(process.env.OPENBITFUN_MINIAPP_ROOT, payload.appId);
  }
  const userRoot = (() => {
    if (process.env.OPENBITFUN_USER_ROOT) return process.env.OPENBITFUN_USER_ROOT;
    if (process.platform === 'win32') {
      if (!process.env.APPDATA) {
        throw new Error('[sync-openalgo-frontend] APPDATA is not set, so the host names no user root to carry the payload in');
      }
      return join(process.env.APPDATA, 'openbitfun');
    }
    const home = process.env.HOME ?? process.env.USERPROFILE ?? '';
    if (home === '') {
      throw new Error('[sync-openalgo-frontend] HOME is not set, so the host names no user root to carry the payload in');
    }
    return process.platform === 'darwin'
      ? join(home, 'Library', 'Application Support', 'openbitfun')
      : join(home, '.config', 'openbitfun');
  })();
  return join(userRoot, INSTALLED_MINIAPPS, payload.appId);
}

export function frontendRootPath(project, payload) {
  const root = mirrorRoot(project);
  const held = payloadFrontendRoot(project);
  return held === '.' ? root : join(root, ...held.split('/'));
}

export function landingFacts(payload, project) {
  const product = frontendProductPath(project);
  const at = join(product, SOURCE_INDEX);
  if (!existsSync(at)) {
    throw new Error(
      `[sync-openalgo-frontend] ${project.id}: ${at} stands nowhere, and the landed copy would carry no ${SOURCE_INDEX} for the host to open`,
    );
  }
  return { root: product };
}

function builtPath(root, from, reference) {
  const clean = reference.split('#')[0].split('?')[0];
  if (clean === '') return null;
  const at = clean.startsWith('/')
    ? resolve(root, ...clean.slice(1).split('/'))
    : resolve(from, ...clean.split('/'));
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

function referenceOf(quoted) {
  return quoted.startsWith('"') || quoted.startsWith("'") ? quoted.slice(1, -1) : quoted;
}

function quoteOf(quoted) {
  return quoted.startsWith('"') || quoted.startsWith("'") ? quoted[0] : '"';
}

const UTILITY_SELECTOR = /\.(?:\\[0-9a-f]{1,6} ?|\\.|[A-Za-z0-9_-])*\\\([^)]*\\\)(?:\\[0-9a-f]{1,6} ?|\\.|[A-Za-z0-9_/-])*\{[^{}]*$/u;

function statedInSelector(text, at) {
  const open = text.lastIndexOf('{', at);
  if (open === -1) return false;
  const before = text.lastIndexOf('}', open);
  return UTILITY_SELECTOR.test(text.slice(before + 1, open + 1));
}

function inlineStyleReferences(root, from, text) {
  return text.replace(STYLE_REFERENCE, (whole, double, single, bare, at) => {
    const reference = (double ?? single ?? bare ?? '').trim();
    if (!isResourceReference(reference)) return whole;
    if (statedInSelector(text, at)) return whole;
    const [target, ...rest] = reference.split('#');
    const fragment = rest.length === 0 ? '' : `#${rest.join('#')}`;
    const uri = dataUri(root, from, target);
    return `url("${uri}${fragment}")`;
  });
}

function inlineMarkupReferences(root, from, text) {
  return text.replace(MARKUP_REFERENCE, (whole, attribute, quoted) => {
    const reference = referenceOf(quoted);
    if (!isResourceReference(reference)) return whole;
    const uri = dataUri(root, from, reference);
    return ` ${attribute}=${quoteOf(quoted)}${uri}${quoteOf(quoted)}`;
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

const BINDINGS = /\bexport\s*\{([^}]*)\}|\bexport\s+(?:const|let|var)\s+([\w$]+)/g;

const MAPPED = /const\s+([\w$]+)\s*=\s*\{((?:\s*[\w$]+\s*:\s*[\w$]+,?)*)\s*\}/g;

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

const EXPORT_NAME = /\bexport\s*\{([^}]*)\}|\bexport\s*\*\s*as\s+([\w$]+)\s+from\b|\bexport\s+default\b/g;

function statedIn(chunk, name) {
  const stated = [...String(chunk.body ?? '').matchAll(EXPORT_NAME)].flatMap((match) =>
    match[1] === undefined ? [match[2] ?? 'default'] : entries(match[1]).map((entry) => entry.split(/\s+as\s+/).pop().trim()),
  );
  return stated.includes(name) ? name : null;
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
  text = text.replace(/\bexport\s+default\s+/g, () => {
    defaults.push(`__openalgo_default__${defaults.length}`);
    return `const __openalgo_default__${defaults.length - 1} = `;
  });
  for (const [index, local] of defaults.entries()) names.push([index === 0 ? 'default' : `default${index}`, local]);
  const returns = [];
  text = text.replace(/\bexport\s*\*\s*(?:as\s+([\w$]+)\s*)?from\s*(["'`])([^"'`]+)\2/g, (whole, namespace, quote, specifier) => (sourceOf(specifier) === null ? `__openalgo_exports__[${JSON.stringify(namespace ?? 'default')}] = await ${CELL}[${JSON.stringify(specifier)}];` : ''));
  text = text.replace(SPLIT, (whole, ...splits) => {
    const { named, takeSpecifier, bareSpecifier, list, handed } = splits.at(-1).groups ?? {};
    if (named !== undefined) return taking(named, takeSpecifier);
    if (bareSpecifier !== undefined) return `await ${CELL}[${JSON.stringify(bareSpecifier)}];`;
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
  text = text.replace(/\bexport\s+(?=(?:const|let|var|function|class|async\s+function)\b)([\s\S]*?)$/g, (whole, rest) => {
    const declared = rest.match(/^(?:const|let|var)\s+([\s\S]*?)(?=;|$)|^(?:async\s+)?(?:function|class)\s+([\w$]+)/);
    if (declared === null) return whole.slice(7);
    const found = [];
    if (declared[1] !== undefined) {
      for (const one of declared[1].split(',')) {
        const hit = /^\s*([\w$]+)/.exec(one);
        if (hit !== null) found.push(hit[1]);
      }
    }
    if (declared[2] !== undefined) found.push(declared[2]);
    for (const name of found) names.push([name, name]);
    return whole.slice(7);
  });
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

function selfContainedModule(root, page) {
  const text = readFileSync(join(root, page), 'utf8').replace(/\r\n/g, '\n');
  const held = [];
  const indexAt = new Map();
  const moduleOf = (from, specifier) => {
    if (REFERENCE_SCHEMES.test(specifier) || specifier.startsWith('//') || specifier.startsWith('#')) return null;
    const at = builtPath(resolve(root), dirname(from), specifier);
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
    held.push({ at, name: at.split(/[\\/]/).pop(), body: readFileSync(at, 'utf8'), reaches: [], depth: 0 });
    return index;
  };
  const pageModule = pageEntry(text);
  if (pageModule === null) {
    throw new Error(
      `[sync-openalgo-frontend] ${SOURCE_INDEX} states no module for the frontend it was built into, so the page this chain ` +
        'would land runs nothing',
    );
  }
  const entry = moduleOf(join(resolve(root), page), pageModule);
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
  const named = (from, specifier) => {
    if (!SPECIFIER_SHAPE.test(specifier)) return null;
    const hit = moduleOf(from, specifier);
    return hit === null ? null : held[hit].name;
  };
  const handedOut = (index) =>
    withoutExports(
      held[index].body,
      (specifier) => named(held[index].at, specifier),
      (specifier) => moduleOf(held[index].at, specifier),
      (same) => held[same].body,
      (same) => held[same].name,
    );
  const later = new Set();
  for (const chunk of held) {
    for (const reached of chunk.later) {
      if (reached !== entry) later.add(reached);
    }
  }
  const rank = new Map(ordered.map((chunk, position) => [chunk.name, position]));
  const awaiting = [...later].sort((one, other) => rank.get(held[one].name) - rank.get(held[other].name));
  const bodies = new Map(held.map((chunk, index) => [index, handedOut(index)]));
  for (const index of awaiting) bodies.set(index, handedOut(index));
  const positionOf = new Map(ordered.map((chunk, position) => [chunk.name, position]));
  const addresses = ordered.map((chunk) => [
    chunk.name,
    `data:text/javascript;base64,${Buffer.from(chunk.body, 'utf8').toString('base64')}`,
  ]);
  const meta = (name, text) =>
    text
      .replace(META_RESOLVE, () => `((reference) => new URL(reference, __openalgo_meta__[${JSON.stringify(name)}]).href)(`)
      .replace(META_URL, () => `__openalgo_meta__[${JSON.stringify(name)}]`)
      .replace(/\)\)\n(?=[?:,)\]};\s])/g, '))');
  const laterChunks = ordered.filter((chunk) => later.has(held.indexOf(chunk)));
  const cells = ordered.filter((chunk) => !later.has(held.indexOf(chunk)));
  const cellOf = (chunk) => {
    const index = held.indexOf(chunk);
    return `${CELL}[${JSON.stringify(chunk.name)}] = (() => {\nconst __openalgo_exports__ = {};\n${meta(chunk.name, bodies.get(index))}\nreturn __openalgo_exports__;\n})();`;
  };
  return [
    'const __openalgo_modules__ = {};',
    'const __openalgo_meta__ = {};',
    ...addresses.map(([file, address]) => `__openalgo_meta__[${JSON.stringify(file)}] = ${JSON.stringify(address)};`),
    ...cells.map(cellOf),
    ...laterChunks.map(cellOf),
    ...(held[entry] === undefined
      ? []
      : [`const __openalgo_entry__ = await ${CELL}[${JSON.stringify(ordered[positionOf.get(held[entry].name)].name)}];`]),
  ].join('\n');
}

function blanked(text) {
  return text.replace(/[^\n]/g, ' ');
}

const MODULE_NAME = /(?:^|\/)([\w$@~.-]+)\.m?js$/;

function stylesheetsOf(root, text) {
  const sheets = [];
  for (const tag of text.matchAll(MODULE_TAG)) {
    const reference = moduleSpecifier(tag[0]);
    if (!isStylesheet(tag[0]) || reference === null || !isResourceReference(reference)) continue;
    sheets.push(readResource(root, root, reference).body.toString('utf8'));
  }
  return sheets;
}

function moduleSpecifiersOf(body) {
  return [
    ...new Set(
      [...body.matchAll(/\b(?:from|import)\s*(["'])([^"']+)\1/g)]
        .map((match) => match[2])
        .filter((specifier) => !SPECIFIER_SHAPE.test(specifier)),
    ),
  ].sort();
}

const BUILT_ENTRY = /\s(?:src|href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i;

function pageFor(root, text) {
  const entry = pageEntry(text);
  let document = '';
  let last = 0;
  for (const tag of text.matchAll(MODULE_TAG)) {
    document += inlineMarkupReferences(root, root, text.slice(last, tag.index));
    const reference = moduleSpecifier(tag[0]);
    if (reference === entry && !isStylesheet(tag[0])) {
      const held = BUILT_ENTRY.exec(tag[0]);
      const quote = held === null ? '"' : quoteOf(held[1]);
      document += `<script type="module" src=${quote}${SCRIPT_MODULE}${quote}></script>`;
    } else {
      document += blanked(tag[0]);
    }
    last = tag.index + tag[0].length;
  }
  document += inlineMarkupReferences(root, root, text.slice(last));
  return inlineStyleReferences(root, root, document);
}

function selfContainedFrontend(root, page) {
  const text = readFileSync(join(root, page), 'utf8').replace(/\r\n/g, '\n');
  const body = selfContainedModule(root, page);
  return {
    page: pageFor(root, text),
    sheet: inlineStyleReferences(root, root, stylesheetsOf(root, text).join('\n')),
    body,
    modules: moduleSpecifiersOf(body),
  };
}

function addressOf(specifier) {
  const name = MODULE_NAME.exec(specifier);
  if (name === null) {
    throw new Error(
      `[sync-openalgo-frontend] the page the MiniApp lands reads ${JSON.stringify(specifier)} as a module, and no name it carries ` +
        'addresses the one the Import Map the host builds resolves it to',
    );
  }
  return name[1];
}

const SCRIPT_MODULE = 'ui.js';
const WORKER_MODULE = 'worker.js';
const STYLE_CSS = 'style.css';

function cardBackend(payload, project) {
  const declared = declaredBackend(project);
  return {
    entry: placeInLanding(declared.entry, BACKEND_ROOT),
    root: BACKEND_ROOT,
    requirements: placeInLanding(declared.requirements, BACKEND_ROOT),
  };
}

const BACKEND_PLACES = ['entry', 'requirements', 'served'];

function declaredBackend(project) {
  const backend = project?.sync?.backend;
  if (typeof backend !== 'object' || backend === null || Array.isArray(backend)) {
    throw new Error(`[sync-openalgo-frontend] ${project?.id} states no \`sync.backend\`, so the landing carries no program`);
  }
  const declared = {};
  for (const place of BACKEND_PLACES) {
    const stated = backend[place];
    if (typeof stated === 'string' && stated !== '') declared[place] = stated;
  }
  if (declared.entry === undefined || declared.requirements === undefined) {
    throw new Error(`[sync-openalgo-frontend] ${project.id} states the backend it carries on no entry or no requirements file`);
  }
  return declared;
}

function carriedPlace(project, place) {
  const root = mirrorRoot(project);
  const at = resolve(join(root, ...String(place).split(/[\\/]/).filter((part) => part !== '' && part !== '.')));
  const listed = relative(resolve(root), at).split('\\').join('/');
  if (listed === '..' || listed.startsWith('../') || isAbsolute(listed)) {
    throw new Error(`[sync-openalgo-frontend] ${project.id} states ${JSON.stringify(place)} beside its backend, which stands outside the tree`);
  }
  const frontends = new Set(frontendRoots(project));
  if (!carriedHere(root, at)) return [];
  const kept = [];
  const walk = (dir, here) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = here === '' ? entry.name : `${here}/${entry.name}`;
      if (frontends.has(named) || hiddenFromWalk(project, entry.name)) continue;
      if (entry.isDirectory()) walk(join(dir, entry.name), named);
      else kept.push(named);
    }
  };
  walk(at, '');
  return kept;
}

function carriedHere(root, at) {
  const inside = relative(root, at);
  if (inside === '' || inside.startsWith('..')) return true;
  const [head] = inside.split(sep);
  const name = readdirSync(root).find((one) => one.normalize('NFC') === head.normalize('NFC'));
  return name !== undefined;
}

function identityCard(payload, project) {
  return JSON.stringify(
    {
      id: payload.appId,
      name: payload.appId,
      description: `${payload.appId}, a MiniApp landed from the tree it names.`,
      icon: 'ChartCandlestick',
      category: 'finance',
      tags: [payload.appId],
      version: 1,
      created_at: 0,
      updated_at: 0,
      permissions: {
        fs: { read: ['{appdata}'], write: ['{appdata}'] },
        shell: { allow: [] },
        net: { allow: [] },
        node: { enabled: false, max_memory_mb: 128, timeout_ms: 5000 },
      },
      ai_context: null,
      backend: cardBackend(payload, project),
    },
    null,
    2,
  );
}

export function buildFrontend(project, payload) {
  const held = payloadFrontendRoot(project);
  const product = frontendProductPath(project);
  if (frontendMembership(project, held) !== 'mini-app-payload') {
    throw new Error(
      `[sync-openalgo-frontend] ${project.id} declares its frontend root ${JSON.stringify(held)} as ` +
        `${frontendMembership(project, held)}, and a root this chain lands as the MiniApp is the one that is a payload`,
    );
  }
  if (!existsSync(join(product, SOURCE_INDEX))) {
    throw new Error(
      `[sync-openalgo-frontend] ${project.id}: ${join(product, SOURCE_INDEX)} stands nowhere, and the page the host runs is the ` +
        'one the tree built rather than one this chain builds beside it',
    );
  }
  return product;
}

const SOURCE_CARD = `${JSON.stringify({ name: 'miniapp', private: true }, null, 2)}\n`;

const META = 'meta.json';

function readEntry(project, stated) {
  const at = join(mirrorRoot(project), ...stated.split('/'));
  if (!existsSync(at) || !statSync(at).isFile()) {
    throw new Error(
      `[sync-openalgo-frontend] ${project.id}: ${at} stands nowhere, and the identity card names it as a place of the backend ` +
        'the host starts',
    );
  }
  return readFileSync(at, 'utf8');
}

function backendPlaces(project) {
  const declared = declaredBackend(project);
  const entry = placeInLanding(declared.entry, BACKEND_ROOT);
  const requirements = placeInLanding(declared.requirements, BACKEND_ROOT);
  const over = new Set([entry, requirements]);
  const places = new Map();
  for (const name of carriedPlace(project, declared.served ?? '.')) {
    const place = placeInLanding(name, BACKEND_ROOT);
    if (over.has(place) || places.has(place)) continue;
    const at = join(mirrorRoot(project), ...name.split('/'));
    places.set(place, readFileSync(at, 'utf8'));
  }
  const entryBody = readEntry(project, declared.entry);
  const requirementsBody = readEntry(project, declared.requirements);
  places.set(entry, entryBody);
  places.set(requirements, requirementsBody);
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

const OWNED_NAMES = Object.freeze([BACKEND_ROOT]);

const ESM_DEPS_JSON = 'esm_dependencies.json';

function declaredVersions(root) {
  const manifest = join(root, SOURCE_PACKAGE);
  if (!existsSync(manifest)) return new Map();
  const declared = readJson(manifest).dependencies;
  return declared === undefined || declared === null ? new Map() : new Map(Object.entries(declared));
}

function esmDependencies(root, modules) {
  const versions = declaredVersions(root);
  return JSON.stringify(
    modules.map((specifier) => {
      const name = addressOf(specifier);
      return versions.has(name) ? { name, version: versions.get(name) } : { name };
    }),
    null,
    2,
  );
}

export function landBundle(payload, project, target, built, patches) {
  const facts = landingFacts(payload, project);
  const frontend = selfContainedFrontend(built, SOURCE_INDEX);
  const places = backendPlaces(project);
  places.set(SOURCE_PACKAGE, SOURCE_CARD);
  places.set(`${BACKEND_ROOT}/${SOURCE_INDEX}`, frontend.page);
  places.set(`${BACKEND_ROOT}/${SCRIPT_MODULE}`, frontend.body);
  places.set(`${BACKEND_ROOT}/${WORKER_MODULE}`, '');
  places.set(`${BACKEND_ROOT}/${STYLE_CSS}`, frontend.sheet);
  places.set(`${BACKEND_ROOT}/${ESM_DEPS_JSON}`, esmDependencies(built, frontend.modules));
  replayPatches(project, places, patches);
  places.set(META, identityCard(payload, project));
  for (const owned of OWNED_NAMES) {
    rmSync(join(target, owned), { recursive: true, force: true });
  }
  for (const [place, body] of places) {
    const at = join(target, ...place.split('/'));
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, body);
  }
  return { facts };
}

function replayPatches(project, places, patches) {
  for (const { patch, files } of patches) {
    for (const entry of files) {
      if (!entry.file.startsWith(`${project.id}/`)) continue;
      const place = placeInLanding(entry.file.slice(project.id.length + 1), BACKEND_ROOT);
      if (!places.has(place)) continue;
      const source = places.get(place).replace(/\r\n/g, '\n');
      const landed = patchSource(source, { replacements: entry.replacements });
      if (landed.text !== source) places.set(place, landed.text);
    }
    const carried = patch.creates;
    if (carried === undefined) continue;
    if (typeof carried.path !== 'string' || carried.path === '' || typeof carried.body !== 'string' || carried.body === '') continue;
    if (!carried.path.startsWith(`${project.id}/`)) continue;
    const place = placeInLanding(carried.path.slice(project.id.length + 1), BACKEND_ROOT);
    if (!places.has(place)) places.set(place, carried.body);
  }
}

export function syncOpenAlgoFrontend() {
  const payload = payloadDeclaration();
  const project = payloadProject(payload);
  const target = resolveLanding(payload);
  const patches = declaredPatches(project);
  const landed = landBundle(payload, project, target, buildFrontend(project, payload), patches);
  return [{ id: project.id, target, root: landed.facts.root }];
}
