#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { REPO_ROOT, TREE_PACKAGE_MANIFEST, absorbedProjects, buildConfigFiles, crateDirectoryPath, frontendMembership, frontendRoots, mirrorRoot, strippedAbsence } from './absorbed-sources.mjs';
import { MODULES_DIR, PNPM_HOME_DIR, PNPM_STORE_DIR, targetDir, targetPath } from './target-dir.mjs';

const DECLARATION = join(REPO_ROOT, 'scripts', 'miniapp-payload.json');
const PATCH_DIR = join(REPO_ROOT, 'patches');
export const PATCH_SUFFIX = '.patch.json';
export const LANDINGS = Object.freeze(['frontend', 'member', 'create']);
const TREE_RUNTIME = 'obf/src/apps/miniapp-shell';

const FRONTEND_WORKSPACE = 'lvpa-frontend';

/// The host hands a MiniApp one document. It reads `source/{index.html, style.css, ui.js, worker.js}` and compiles the
/// page, the style and the module into one `srcdoc` blob, so a page that references a file beside it references a path
/// in the blob and resolves nothing. What this chain lands is therefore the whole frontend: every script, every style
/// and every chunk the build wrote is written into the page itself, and the three files beside it state what the host
/// joins around that page.
const SOURCE_INDEX = 'index.html';
const SOURCE_STYLE = 'style.css';
const SOURCE_UI = 'ui.js';
const SOURCE_WORKER = 'worker.js';
const SOURCE_DEPENDENCIES = 'esm_dependencies.json';

function frontendProductPath(project) {
  return join(targetPath(FRONTEND_WORKSPACE, project.id), 'dist');
}

const SOURCE_PACKAGE = TREE_PACKAGE_MANIFEST;

/// The host writes the page, the style and the module into one document, and reads the rest of what a MiniApp owns from
/// the landing: a worker this chain lands runs no code, and the module the host runs is the page's own.
const PLACEHOLDER_UI = 'export {};\n';
const PLACEHOLDER_WORKER = 'export {};\n';
const EMPTY_DEPENDENCIES = '[]\n';

/// What the landing states when the host has still to compile its first document.
const PLACEHOLDER_DOCUMENT = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>Loading...</body></html>';

/// The type a resource is inlined under, as a data URI. A resource in a type this table does not state is the
/// one a single document cannot carry: the page would reach for a file the host never read.
const RESOURCE_TYPES = new Map([
  ['ico', 'image/x-icon'],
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

/// The attributes a page and a style reach a file of their own by, and the one that marks a reference as an assembled
/// address the host's CSP already governs: only a reference the build wrote without a scheme is read here.
const REFERENCE_ATTRIBUTES = ['src', 'href', 'poster', 'data'];
const REFERENCE_SCHEMES = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const MARKUP_REFERENCE = new RegExp(`\\s(${REFERENCE_ATTRIBUTES.join('|')})\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]+)`, 'g');
const STYLE_REFERENCE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g;

/// The tags a page reaches a file of the build by: the one module it runs, the chunks it preloads beside it, the
/// stylesheets it carries, and the icons it states.
const MODULE_TAG =
  /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>[\s\S]*?<\/script>|<link\b[^>]*\brel\s*=\s*["'](?:module)?preload["'][^>]*>|<link\b[^>]*\brel\s*=\s*["'][^"']*\bstylesheet\b[^"']*["'][^>]*>|<link\b[^>]*\brel\s*=\s*["'][^"']*\bicon\b[^"']*["'][^>]*>/gi;

/// The statements a module declares another module by: the one a value is imported through, and the one a file is read
/// through when the reader asks for it later.
const QUOTED = '(?<quote>["\'`])(?<specifier>[^"\'`]+)\\k<quote>';
const STATEMENT_LEAD = '(?:\\bfrom|\\bimport|\\bexport\\s*\\*\\s*from)';
const DYNAMIC_LEAD = '\\bimport\\s*\\(\\s*';
const PROGRAM_IMPORT = new RegExp(`(?<![\\w$])${STATEMENT_LEAD}\\s*${QUOTED}`, 'g');
const DYNAMIC_IMPORT = new RegExp(`(?<![\\w$])${DYNAMIC_LEAD}${QUOTED}\\s*\\)`, 'g');

/// A specifier this chain can name a chunk by: a module of the build addressed as a file, which is what a chunk of the
/// page reaches for. An address the document states itself is not one of them, and it is left as the build wrote it.
const SPECIFIER_SHAPE = /^(?:\.{0,2}\/)?[\w@~][^\s"']*\.m?js$/;

/// The workspace card a frontend of its own states at its own root: with it the directory a frontend is
/// built in is a workspace root of its own, and pnpm's own upward walk finds there the root that install
/// reads, writes its lock and lays its `node_modules` at. Without it that walk reaches the repository root,
/// and a frontend that is no member of the one closure would be resolved as one. The frontend's own card
/// stands at that root, so the one member the card lists is the root itself.
const OWN_WORKSPACE = 'pnpm-workspace.yaml';

const OWN_WORKSPACE_BODY = 'packages:\n  - "."';

const WORKSPACE_ESCAPES = ['--ignore-workspace', '--lockfile=false', '--no-lockfile'];
/// The one resolution a frontend of its own is resolved through, in the arguments every bench of this
/// repository is resolved with and the four directories the dependency store, the virtual store and the
/// home stand in: a frontend resolved through a second set of those is a second closure beside the one
/// the repository states.
const RESOLUTION = ['--config.node-linker=hoisted'];

export function resolutionEnvironment() {
  return {
    ...process.env,
    npm_config_store_dir: join(targetDir(), PNPM_STORE_DIR),
    npm_config_virtual_store_dir: join(targetDir(), MODULES_DIR),
    npm_config_global_dir: join(targetDir(), PNPM_HOME_DIR),
    PNPM_HOME: join(targetDir(), PNPM_HOME_DIR),
  };
}

export function fail(message) {
  process.stderr.write(`[sync-openalgo-frontend] ${message}\n`);
  process.exit(1);
}

function pnpm() {
  return process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
}

function pnpmIn(dir, args, why) {
  const escaped = args.find((arg) => WORKSPACE_ESCAPES.includes(arg));
  if (escaped !== undefined) {
    fail(`${why} would pass ${escaped} in ${dir}, and there is one member list, one dependency set and one lock at the repository root`);
  }
  const ran = spawnSync(pnpm(), args, {
    cwd: dir,
    stdio: 'inherit',
    shell: pnpm().endsWith('.cmd'),
    env: { ...resolutionEnvironment(), NODE_ENV: 'production' },
  });
  if (ran.status !== 0) {
    fail(`${why} exited ${ran.status} under ${dir}`);
  }
}

export function payloadDeclaration() {
  if (!existsSync(DECLARATION)) {
    fail(`the payload declaration is missing: ${DECLARATION}`);
  }
  const payload = JSON.parse(readFileSync(DECLARATION, 'utf8'));
  for (const key of ['appId', 'source', 'root', 'language']) {
    if (typeof payload[key] !== 'string' || payload[key] === '') {
      fail(`${DECLARATION} names no \`${key}\`, so the landed MiniApp would carry an incomplete identity card`);
    }
  }
  if (payload.language !== 'zh') {
    fail(`${DECLARATION} names \`language\` as ${JSON.stringify(payload.language)}, and a word table replayed over the landed copy states one language`);
  }
  const extra = Object.keys(payload).filter((key) => !['_comment', 'appId', 'source', 'root', 'language'].includes(key));
  if (extra.length > 0) {
    fail(`${DECLARATION} carries ${extra.join(', ')}, and a patch states itself in patches/ rather than a second time here`);
  }
  return payload;
}

export function payloadProject(payload) {
  const project = absorbedProjects().find((entry) => entry.id === payload.source);
  if (project === undefined) {
    fail(`${DECLARATION} names \`source\` as ${JSON.stringify(payload.source)}, and no absorbed tree is declared under that id`);
  }
  if (!frontendRoots(project).includes(payload.root)) {
    fail(
      `${project.id} names no frontend root ${JSON.stringify(payload.root)} among ${frontendRoots(project).join(', ')}, ` +
        'so the payload would be landed from a place that tree does not carry',
    );
  }
  if (frontendMembership(project, payload.root) !== 'mini-app-payload') {
    fail(
      `${project.id} declares ${JSON.stringify(payload.root)} as ${frontendMembership(project, payload.root)}, and ${DECLARATION} ` +
        'lands that root as the MiniApp: one root has one destination',
    );
  }
  return project;
}

export function patchFiles() {
  if (!existsSync(PATCH_DIR)) return [];
  const names = readdirSync(PATCH_DIR).sort();
  const stray = names.filter((name) => name.endsWith('.json') && !name.endsWith(PATCH_SUFFIX));
  if (stray.length > 0) {
    fail(
      `patches/ carries ${stray.join(', ')} as .json and not as ${PATCH_SUFFIX}: a patch is written one way in one ` +
        'directory, so a name this chain does not read is a patch that stands where nothing applies it',
    );
  }
  return names.filter((name) => name.endsWith(PATCH_SUFFIX)).map((name) => join(PATCH_DIR, name));
}

function landingHead(path, patch) {
  if (typeof patch.landed !== 'string' || patch.landed === '') {
    fail(`${path} carries no \`landed\`, so nothing says which landing applies it`);
  }
  const head = patch.landed.split(':')[0].trim();
  if (!LANDINGS.includes(head)) {
    fail(
      `${path} says it lands as ${JSON.stringify(patch.landed)}, and a patch lands as ${LANDINGS.join(' or ')}: ` +
        'one patch has one place it is applied at',
    );
  }
  return head;
}

function readPatch(path) {
  let patch;
  try {
    patch = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    fail(`${path} does not read as JSON (${error.message}), so nothing says which copy it changes`);
  }
  if (typeof patch.file !== 'string' || patch.file === '') {
    fail(`${path} names no \`file\`, so nothing says which copy it changes`);
  }
  return { path, patch, landing: landingHead(path, patch) };
}

/// A patch states the copy it changes as `<tree>/<place>`: the leading segments are the `root` an absorbed tree is
/// declared with, and the rest is the place the patch names inside that tree. A name whose leading segments are no
/// declared root names no copy this chain holds, and it is reported rather than skipped: a patch that stands where
/// nothing anchors it is a rewrite this repository states and never lands.
function patchName(path, file) {
  const segments = file.split('/');
  const tree = absorbedProjects()
    .filter((entry) => {
      const root = entry.root.split('/');
      return segments.length > root.length && root.every((segment, at) => segments[at] === segment);
    })
    .sort((one, other) => other.root.split('/').length - one.root.split('/').length)[0];
  if (tree === undefined) {
    fail(`${path} anchors on ${file}, whose leading segments are no absorbed tree this repository takes`);
  }
  const inside = segments.slice(tree.root.split('/').length);
  if (inside.includes('..')) {
    fail(`${path} anchors on ${file}, which names no place inside ${tree.root}`);
  }
  return { tree, inside };
}

export function patchedTreeFile(path, patch) {
  const named = patchName(path, patch.file);
  const root = mirrorRoot(named.tree);
  const file = resolve(join(root, ...named.inside));
  const kept = relative(resolve(root), file).split('\\').join('/');
  if (kept === '' || kept === '..' || kept.startsWith('../') || isAbsolute(kept)) {
    fail(`${path} anchors on ${patch.file}, which does not stand under ${root}`);
  }
  return { project: named.tree, inside: named.inside, file };
}

export function declaredPatches(project) {
  const patches = [];
  for (const path of patchFiles()) {
    const held = readPatch(path);
    const { inside } = patchedTreeFile(path, held.patch);
    if (held.landing !== 'frontend') continue;
    const placed = [project.root, ...inside].join('/');
    patches.push({ name: path.split(/[\\/]/).pop(), path, patch: { ...held.patch, file: placed } });
  }
  return patches;
}

export function readPatchDeclarations() {
  return patchFiles().map((path) => readPatch(path));
}

export function memberPatches() {
  return readPatchDeclarations().filter((held) => held.landing === 'member');
}

export function resolveLanding(payload) {
  if (process.env.OPENBITFUN_MINIAPP_ROOT) {
    return join(process.env.OPENBITFUN_MINIAPP_ROOT, payload.appId);
  }
  const userRoot = (() => {
    if (process.env.OPENBITFUN_USER_ROOT) return process.env.OPENBITFUN_USER_ROOT;
    if (process.platform === 'win32') {
      if (!process.env.APPDATA) fail('APPDATA is not set, so the host names no user data root to land the payload in');
      return join(process.env.APPDATA, 'openbitfun');
    }
    const home = process.env.HOME ?? process.env.USERPROFILE ?? '';
    if (home === '') fail('HOME is not set, so the host names no user data root to land the payload in');
    return process.platform === 'darwin'
      ? join(home, 'Library', 'Application Support', 'openbitfun')
      : join(home, '.config', 'openbitfun');
  })();
  return join(userRoot, 'data', 'miniapps', payload.appId);
}

/// The root the frontend's sources stand at in the mirror. A single-crate tree keeps its crate, and the shell
/// it gave up, in one directory below its root, so that directory is the crate's own root in the mirror; a
/// tree that keeps its crate at its root has the mirror for the crate's root.
export function crateRootPath(project) {
  const root = mirrorRoot(project);
  const at = strippedAbsence(project);
  if (at === null) return root;
  return join(root, ...at.directories[0].split('/').filter((part) => part !== ''));
}

/// The root a frontend is built at: the tree's own root, beside the crate the shell was, and a root the declaration names
/// stands below that one.
export function frontendRootPath(project, payload) {
  const root = mirrorRoot(project);
  return payload.root === '.' ? root : join(root, ...payload.root.split('/'));
}

/// Where a frontend's sources stand: the one directory below the root it is built at that is named for them, since a
/// tree keeps its frontend beside the crate the shell was and builds it from there. The shell's own sources are named src
/// too and carry the crate rather than the frontend, so the walk holds at the directory the tree states for that crate.
function frontendSourcePath(project, root) {
  const crate = join(mirrorRoot(project), ...crateDirectoryPath(project).split('/').filter((part) => part !== ''));
  const found = [];
  const walk = (dir, depth) => {
    if (depth === 3) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || INPUT_SKIP.has(entry.name)) continue;
      const below = join(dir, entry.name);
      if (below === crate) continue;
      if (entry.name === 'src') {
        found.push(below);
        continue;
      }
      walk(below, depth + 1);
    }
  };
  walk(root, 0);
  if (found.length !== 1) {
    fail(
      `${root} carries ${found.length === 0 ? 'no' : `${found.length}`} directory named src below it, and a frontend is ` +
        'built from the one directory its own card names as its sources',
    );
  }
  return found[0];
}

/// The directory a frontend's own page stands in: the root it is built at when that root holds its sources, and the
/// directory it keeps them in when it does not.
function frontendSourcesPath(project, root) {
  return existsSync(join(root, 'src')) ? root : join(frontendSourcePath(project, root), '..');
}

export function landingFacts(payload, project) {
  const root = frontendRootPath(project, payload);
  const sources = frontendSourcesPath(project, root);
  const files = {};
  for (const name of ['index.html', 'openscript-runner.html']) {
    const at = join(sources, name);
    if (!existsSync(at)) {
      fail(
        `${project.id}: ${at} stands nowhere, and the strip spares that page in the mirror the copy is read from, so the landed ` +
          `copy would carry no ${name} for the host to open`,
      );
    }
    files[name] = at;
  }
  return { root: sources, files };
}

/// The file a reference the build wrote names. A reference the build wrote from the site root answers from the
/// build's root, and one written beside the referencing file answers beside it; both are normalised, so one file
/// named two ways is read once. A reference that leaves that root names no file this build wrote.
function builtPath(root, from, reference) {
  const clean = reference.split('#')[0].split('?')[0];
  if (clean === '') return null;
  const at = clean.startsWith('/')
    ? resolve(root, ...clean.slice(1).split('/'))
    : resolve(from, ...clean.split('/'));
  const inside = relative(resolve(root), at).split('\\').join('/');
  if (inside === '' || inside === '..' || inside.startsWith('../') || isAbsolute(inside)) {
    fail(`${reference} is read at ${at} and does not stand under ${root}, so the page this chain lands would reach for a file the build never wrote`);
  }
  return at;
}

function resourceType(at, reference) {
  const name = at.split(/[\\/]/).pop();
  const dot = name.lastIndexOf('.');
  const type = dot === -1 ? undefined : RESOURCE_TYPES.get(name.slice(dot + 1).toLowerCase());
  if (type === undefined) {
    fail(
      `${reference} is read at ${at} and is of a type a single document cannot carry, so the landed page would reach ` +
        'for a file the host never read',
    );
  }
  return type;
}

function isResourceReference(reference) {
  return reference !== '' && !REFERENCE_SCHEMES.test(reference) && !reference.startsWith('#') && !reference.startsWith('//');
}

function readResource(root, from, reference) {
  const at = builtPath(root, from, reference);
  if (at === null) fail(`${reference} names no file, and a single document carries the file itself`);
  if (!existsSync(at) || !statSync(at).isFile()) {
    fail(`${reference} is read at ${at} and stands nowhere, so the landed page would reference a file the build split off or left out`);
  }
  return { type: resourceType(at, reference), body: readFileSync(at) };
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

/// Every reference a value makes to a file of its own, rewritten to the resource itself. A reference that carries a
/// fragment keeps the fragment: the resource is inlined, and the fragment is still the resource's own.
function inlineStyleReferences(root, from, text) {
  return text.replace(STYLE_REFERENCE, (whole, double, single, bare) => {
    const reference = (double ?? single ?? bare ?? '').trim();
    if (!isResourceReference(reference)) return whole;
    const [target, ...rest] = reference.split('#');
    const fragment = rest.length === 0 ? '' : `#${rest.join('#')}`;
    return `url("${dataUri(root, from, target)}${fragment}")`;
  });
}

/// Every reference a tag makes to a file of its own, rewritten to the resource itself. A missing file is not reported
/// here: a tag that pointed at one is either stated by the page's module or carries a stylesheet, and both are read
/// under their own name; what is left is a meta card stating an address a single document simply does not fetch.
function inlineMarkupReferences(root, from, text) {
  return text.replace(MARKUP_REFERENCE, (whole, attribute, quoted) => {
    const reference = referenceOf(quoted);
    if (!isResourceReference(reference)) return whole;
    const at = builtPath(root, from, reference);
    if (at === null || !existsSync(at) || !statSync(at).isFile()) {
      fail(`${reference} is read at ${at} and stands nowhere, so the page this chain lands would reference a file the build split off or left out`);
    }
    return ` ${attribute}=${quoteOf(quoted)}${dataUri(root, from, reference)}${quoteOf(quoted)}`;
  });
}

function moduleSpecifier(tag) {
  const held = /\s(?:src|href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i.exec(tag);
  return held === null ? null : referenceOf(held[1]);
}

/// The stylesheet a tag carries, if it carries one: a stylesheet is stated by its relation and not by the position of
/// that relation in the tag.
function isStylesheet(tag) {
  const rel = /\brel\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i.exec(tag);
  return rel !== null && /\bstylesheet\b/i.test(referenceOf(rel[1]));
}

/// The modules the page runs, in the order a browser would evaluate them: every chunk the build wrote beside the page,
/// ordered so that a chunk is stated after every chunk it imports.
///
/// The document this chain lands declares no module from outside itself, so a statement that names a chunk of the build
/// is replaced by the value that chunk exports: one repository stands in the document, keyed by the chunk's own file
/// name, and every statement reads through it. A chunk the build never wrote is a module the page would reach for and
/// find nothing, and a cycle among the chunks is a page whose evaluation would never settle: both are reported where
/// they stand, because a single document is assembled once and cannot recover from either.
/// The bindings a chunk states for whoever reads it, written onto the object it enters the registry as: an inlined
/// module is a function body rather than a module of its own, so a statement that hands a value out is replaced by the
/// assignment the registry reads instead. A declaration that stands as its own statement keeps its name and gains one
/// assignment, and a list of them is read name by name.
function withoutExports(body) {
  const names = [];
  const assign = (local, stated) =>
    stated === undefined || stated === local ? local : `${stated}: ${local}`;
  const defaults = [];
  let text = body.replace(/\bexport\s+default\s+/g, () => {
    defaults.push(`__openalgo_default__${defaults.length}`);
    return `const __openalgo_default__${defaults.length - 1} = `;
  });
  for (const [index, local] of defaults.entries()) names.push([index === 0 ? 'default' : `default${index}`, local]);
  text = text.replace(/\bexport\s*\{([^}]*)\}(\s*from\s*(["'`])([^"'`]+)\3)?/g, (whole, list, from) => {
    if (from !== undefined) {
      fail(`a chunk re-exports another chunk through ${JSON.stringify(from.trim().slice(5).trim())}, and a page this chain lands states every binding itself`);
    }
    for (const entry of list.split(',').map((one) => one.trim()).filter((one) => one !== '')) {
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
  const tail = names
    .map(([stated, local]) => `__openalgo_exports__[${JSON.stringify(stated)}] = ${local};`)
    .join('\n');
  return tail === '' ? text : `${text}\n${tail}`;
}

/// The one module the page runs. The build states that module where the page it wrote runs it, which is the page's own
/// head: the entry the sources stated as a source file is replaced by the chunk the build wrote, and every chunk that
/// chunk reads at its top level is stated beside it as a preload. So the entry is the module among the script tags,
/// and it is that one whether the build left it where the sources stated it or moved it.
function pageEntry(page) {
  const scripts = (page.match(MODULE_TAG) ?? []).filter((tag) => /^<script\b/i.test(tag));
  const reached = scripts.map((tag) => moduleSpecifier(tag)).filter((reference) => reference !== null);
  if (reached.length === 0) {
    fail(`${SOURCE_INDEX} states no module for the frontend it was built into, so the page this chain lands would run nothing`);
  }
  if (reached.length > 1) {
    fail(
      `${SOURCE_INDEX} runs ${reached.join(' and ')}, and the host runs one module: a single document carries one entry, ` +
        'and a second entry would run beside it with no relation the page states',
    );
  }
  return reached[0];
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
    if (!existsSync(at) || !statSync(at).isFile()) return null;
    const index = held.length;
    indexAt.set(at, index);
    held.push({ at, name: at.split(/[\\/]/).pop(), body: readFileSync(at, 'utf8'), reaches: [], depth: 0 });
    return index;
  };
  const read = (from, reference, why) => {
    const hit = moduleOf(from, reference);
    if (hit === null) {
      fail(`${reference} is read at ${builtPath(resolve(root), dirname(from), reference)} and stands nowhere: the ${why} this chain lands would reach for a chunk the build never wrote`);
    }
    return hit;
  };
  const entry = read(join(resolve(root), page), pageEntry(text), 'page');
  for (let cursor = 0; cursor < held.length; cursor += 1) {
    const chunk = held[cursor];
    const of = (pattern) =>
      [...chunk.body.matchAll(pattern)]
        .map((match) => (match.groups === undefined ? null : match.groups.specifier))
        .filter((reference) => reference !== null && SPECIFIER_SHAPE.test(reference))
        .map((reference) => read(chunk.at, reference, 'module'));
    /// A module this one reads at its own top level is a module that must stand before it; a module it reaches by
    /// asking for it later stands after it, and a page states it after. Only the first kind orders the document, and
    /// only the first kind can close a cycle.
    chunk.reaches = of(PROGRAM_IMPORT);
    chunk.later = of(DYNAMIC_IMPORT);
  }
  const ordered = [];
  const placed = new Set();
  const placing = new Set();
  const place = (index) => {
    if (placed.has(index)) return;
    if (placing.has(index)) {
      fail(`${held[index].name} reads itself through its own top-level imports, and a page that states it before itself would never settle`);
    }
    placing.add(index);
    for (const reached_ of held[index].reaches) place(reached_);
    placing.delete(index);
    placed.add(index);
    ordered.push(held[index]);
  };
  for (let index = 0; index < held.length; index += 1) place(index);
  /// A module the chunks reach by asking for it later is a module the page would have fetched when that statement runs, so
  /// it is declared beside the document's module rather than inside it: before every module that reaches it, in the order
  /// the page states them. A module that both stands before a chunk and is asked for later is one the page would load once
  /// and read twice, and a single declaration cannot answer both, so it is reported where it stands instead.
  const later = new Set();
  for (const chunk of held) {
    for (const reached of chunk.later) {
      if (reached !== entry) later.add(reached);
    }
  }
  const rank = new Map(ordered.map((chunk, position) => [chunk.name, position]));
  const awaiting = [...later].sort((one, other) => rank.get(held[one].name) - rank.get(held[other].name));
  const bodies = new Map(held.map((chunk, index) => [index, chunk.body]));
  const hoisted = (index) => `(async () => {\nconst __openalgo_exports__ = {};\n${withoutExports(bodies.get(index))}\nreturn __openalgo_exports__;\n})()`;
  for (const index of awaiting) bodies.set(index, hoisted(index));
  for (const index of held.map((chunk, at) => at)) {
    const chunk = held[index];
    for (const hit of chunk.reaches) {
      if (later.has(hit) && chunk.later.includes(hit)) {
        fail(
          `${chunk.name} reads ${held[hit].name} in a statement and at its own top level, and the page states that module once: ` +
            'a document cannot carry one module as both a declaration before it and a body of its own',
        );
      }
    }
    bodies.set(
      index,
      bodies
        .get(index)
        .replace(DYNAMIC_IMPORT, (whole, ...held_) => {
          const specifier = held_.at(-1).specifier;
          if (!SPECIFIER_SHAPE.test(specifier)) return whole;
          const hit = moduleOf(chunk.at, specifier);
          if (hit === null || !later.has(hit)) return whole;
          return `__openalgo_modules__[${JSON.stringify(held[hit].name)}]`;
        })
        .replace(PROGRAM_IMPORT, (whole, ...held_) => {
          const specifier = held_.at(-1).specifier;
          if (!SPECIFIER_SHAPE.test(specifier)) return whole;
          const hit = moduleOf(chunk.at, specifier);
          if (hit === null) return whole;
          if (later.has(hit)) {
            fail(
              `${chunk.name} reads ${held[hit].name} at its own top level and the page reaches that module in a statement, and a ` +
                'module the page states once is stated before every module that reads it',
            );
          }
          const lead = whole.slice(0, whole.length - held_.at(-1)[0].length);
          return `${lead}__openalgo_modules__[${JSON.stringify(held[hit].name)}]`;
        }),
    );
  }
  const positionOf = new Map(ordered.map((chunk, position) => [chunk.name, position]));
  return [
    'const __openalgo_modules__ = {};',
    ...awaiting.map((index) => `__openalgo_modules__[${JSON.stringify(held[index].name)}] = ${bodies.get(index)};`),
    ...ordered.map(
      (chunk, index) =>
        `__openalgo_modules__[${JSON.stringify(chunk.name)}] = (() => {\nconst __openalgo_exports__ = {};\n${withoutExports(bodies.get(index))}\nreturn __openalgo_exports__;\n})();`,
    ),
    `export default __openalgo_modules__[${JSON.stringify(ordered[positionOf.get(held[entry].name)].name)}];`,
  ].join('\n');
}

const MODULE_BODY_MARKS = [/^\s*(?:import|export)\b/m, /^\s*await\b/m, /\bimport\s*\.\s*meta\b/];

/// The module the host runs states the whole frontend: every chunk the build wrote enters it, in the order the page
/// would have evaluated them, and a document that carries it runs that frontend as itself. A chunk read besides the
/// entry that keeps a mark of a module of its own — an import the registry does not route, an export of its own body —
/// leaves a statement that reads nothing once it enters a page, so it is reported where it stands instead.
function selfContainedModuleBody(root, page) {
  const body = selfContainedModule(root, page);
  const marks = MODULE_BODY_MARKS.filter((mark) => mark.test(body));
  if (marks.length > 0) {
    fail(
      `${SOURCE_INDEX} runs a chunk of the build that keeps ${JSON.stringify(marks.map((mark) => mark.source).join(', '))}, and the ` +
        'document this chain lands carries one module before the page: those statements would read a module the host never loaded',
    );
  }
  return body;
}

function blanked(text) {
  return text.replace(/[^\n]/g, ' ');
}

/// The document a frontend of its own was built into, carried whole: the page states its own head, its own elements and
/// the script it runs, so that script takes the place of the module and the elements the build split the frontend across
/// leave the page, which would otherwise reach beside itself for a file the host never read. A stylesheet the build split
/// into a file enters as the page's own style, and every reference the page still makes to a file of the build is the
/// resource itself. The module this chain lands is therefore the one the page runs, and no second entry stands beside it.
function selfContainedFrontend(root, page, body) {
  const text = readFileSync(join(root, page), 'utf8').replace(/\r\n/g, '\n');
  const sheets = [];
  const tags = [...text.matchAll(MODULE_TAG)];
  for (const tag of tags) {
    const reference = moduleSpecifier(tag[0]);
    if (!isStylesheet(tag[0]) || reference === null || !isResourceReference(reference)) continue;
    const stylesheet = readResource(root, root, reference);
    if (stylesheet.type !== 'text/css') {
      fail(`${reference} stands where ${page} states a stylesheet and is ${stylesheet.type}, so a document that carries it carries its text`);
    }
    sheets.push(stylesheet.body.toString('utf8'));
  }
  const entry = pageEntry(text);
  let document = '';
  let last = 0;
  for (const tag of tags) {
    document += text.slice(last, tag.index);
    document = moduleSpecifier(tag[0]) === entry ? `${document}<script type="module">${body}</script>` : `${document}${blanked(tag[0])}`;
    last = tag.index + tag[0].length;
  }
  document += text.slice(last);
  document = inlineMarkupReferences(root, root, document);
  return { page: inlineStyleReferences(root, root, `${document}\n<style>\n${sheets.join('\n')}\n</style>`), styles: sheets };
}

function identityCard(payload) {
  return JSON.stringify(
    {
      id: payload.appId,
      name: payload.appId,
      description: `${payload.appId}, landed from the absorbed tree as a MiniApp: no Tauri shell, no window.`,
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
    },
    null,
    2,
  );
}

const FRONTEND_INPUTS = [
  TREE_PACKAGE_MANIFEST,
  'vite.config.ts',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.node.json',
  'index.html',
  'openscript-runner.html',
  'biome.json',
  'components.json',
  'src',
  'public',
];

const INPUT_SKIP = new Set(['node_modules', 'dist', 'build', 'target', '.turbo', 'coverage', '.git', '.vite']);

function copyFrontendInputs(from, into, skipped, sources) {
  const at = (base, name) => join(base, ...name.split('/'));
  for (const name of FRONTEND_INPUTS) {
    const source = name === 'src' ? sources : at(from, name);
    if (!existsSync(source)) continue;
    const target = name === 'src' ? join(into, 'src') : at(into, name);
    if (statSync(source).isDirectory()) {
      const walk = (held, to) => {
        mkdirSync(to, { recursive: true });
        for (const entry of readdirSync(held).sort()) {
          if (INPUT_SKIP.has(entry) || (skipped !== null && skipped.includes(entry))) continue;
          const full = join(held, entry);
          const next = join(to, entry);
          if (statSync(full).isDirectory()) {
            walk(full, next);
            continue;
          }
          writeFileSync(next, readFileSync(full));
        }
      };
      walk(source, target);
      continue;
    }
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, readFileSync(source));
  }
}

export function buildFrontend(project, payload) {
  const root = frontendRootPath(project, payload);
  if (frontendMembership(project, payload.root) !== 'mini-app-payload') {
    fail(
      `${project.id} declares its frontend root ${JSON.stringify(payload.root)} as ${frontendMembership(project, payload.root)}, ` +
        'and a root this chain builds for the MiniApp is the one that is a payload',
    );
  }
  const own = join(root, TREE_PACKAGE_MANIFEST);
  /// The card is read where the merge wrote it in the mirror: a tree holds no card of its own after the strip, and the
  /// mirror carries the one the merge wrote, which is what this frontend is resolved and built by.
  if (!existsSync(own)) {
    fail(`${project.id}: ${own} stands nowhere, so nothing declares how its frontend is built`);
  }
  const kept = own;
  const taken = readFileSync(kept, 'utf8');
  let declared;
  try {
    declared = JSON.parse(taken);
  } catch (error) {
    fail(`${project.id}: ${kept} is not readable as JSON (${error.message}), so nothing says how its frontend is built`);
  }
  const missing = ['dependencies', 'devDependencies'].filter((name) => declared[name] === undefined);
  if (missing.length !== 0) {
    fail(`${project.id}: ${kept} states no \`${missing.join('` and `')}\`, and the frontend is resolved by the edges that card states`);
  }
  const sources = frontendSourcePath(project, root);
  if (!existsSync(join(sources, 'main.ts')) && !existsSync(join(sources, 'main.tsx'))) {
    fail(`${project.id}: ${sources} carries no entry module, so the frontend this chain builds has none to run`);
  }
  const workspace = targetPath(FRONTEND_WORKSPACE, project.id);
  const keyPath = join(workspace, '.lvpa-frontend-source.json');
  const recorded = () => {
    if (!existsSync(keyPath)) return null;
    let held;
    try {
      held = JSON.parse(readFileSync(keyPath, 'utf8')).source;
    } catch {
      fail(`${project.id}: ${keyPath} stands but does not read as JSON, so this step cannot say which sources the workspace holds`);
    }
    if (typeof held !== 'string') {
      fail(`${project.id}: ${keyPath} carries no \`source\` string, so this step cannot say which sources the workspace holds`);
    }
    return held;
  };
  const settled = recorded();
  const out = frontendProductPath(project);
  const sourceKey = () => createHash('sha256')
    .update(taken)
    .update(sourceDigest(sources))
    .digest('hex');
  /// The key a bench is read by is the mirror's own: a bench's copy says which mirror sources it was copied from and
  /// nothing about whether the mirror still holds those, so a bench that answers for itself would keep a build of a
  /// tree an earlier take landed.
  if (settled === sourceKey() && existsSync(join(workspace, 'src')) && existsSync(join(workspace, OWN_WORKSPACE)) && existsSync(join(out, 'index.html'))) {
    process.stdout.write(
      `[sync-openalgo-frontend] ${project.id}: ${workspace} holds ${FRONTEND_INPUTS.join(', ')} built from the sources now on disk, ` +
        'so this step neither copies nor resolves nor rebuilds\n',
    );
    return out;
  }
  /// The key a bench is recorded by is read off the mirror, and it is written here rather than recomputed: the install
  /// and the build run in the bench, so a key recomputed over it afterwards would state the bench's own sources.
  const builtFrom = sourceKey();
  rmSync(workspace, { recursive: true, force: true });
  mkdirSync(workspace, { recursive: true });
  copyFrontendInputs(root, workspace, buildConfigFiles(project), sources);
  writeFileSync(join(workspace, OWN_WORKSPACE), `${OWN_WORKSPACE_BODY}\n${ownBuilds()}`);
  pnpmIn(workspace, ['install', '--lockfile-dir', REPO_ROOT, ...RESOLUTION], `${project.id}'s install`);
  pnpmIn(workspace, ['exec', 'vite', 'build'], `${project.id}'s build`);
  if (!existsSync(join(out, 'index.html'))) {
    fail(`${project.id}: its Vite build finished and ${join(out, 'index.html')} stands nowhere, so the build wrote outside the place this chain reads`);
  }
  writeFileSync(keyPath, `${JSON.stringify({ source: builtFrom }, null, 2)}\n`);
  return out;
}

/// The build decisions this repository's own workspace card states, carried onto the frontend's card: one
/// repository answers a build once, and a frontend resolved under a card that answers nothing would stop on a
/// script the repository it was merged into already decided. The frontend is laid on a bench of its own, so
/// the card it reads is the one written beside it rather than the repository's, which pnpm's walk never reaches.
function ownBuilds() {
  const lines = readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === 'allowBuilds:');
  if (start === -1) return '';
  const held = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line) && line.trim() !== '') break;
    if (line.trim() === '' || !/^\s+\S/.test(line)) continue;
    held.push(line.trimEnd());
  }
  return held.length === 0 ? '' : `allowBuilds:\n${held.join('\n')}\n`;
}

function sourceDigest(dir) {
  const hash = createHash('sha256');
  hash.update(dir);
  const walk = (at) => {
    for (const entry of readdirSync(at).sort()) {
      const full = join(at, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) {
        walk(full);
        continue;
      }
      hash.update(full).update(readFileSync(full));
    }
  };
  walk(dir);
  return hash.digest('hex');
}

/// The files this chain lands, by name: the identity card and the card a host reads dependencies from at the landing,
/// and under `source/` the page and the three files the host joins around it.
const LANDING_FILES = [
  'meta.json',
  SOURCE_PACKAGE,
  `source/${SOURCE_INDEX}`,
  `source/${SOURCE_STYLE}`,
  `source/${SOURCE_UI}`,
  `source/${SOURCE_WORKER}`,
  `source/${SOURCE_DEPENDENCIES}`,
];

/// The one record of what this chain wrote, kept beside the landing rather than inside it: a re-landing removes what
/// this list names and nothing else, so the pages under `versions/`, the drafts and the customization a user owns are
/// left whole, and a version directory this chain never wrote is never read as its own.
const LANDING_RECORD = '.lvpa-landing.json';

/// The entries a re-landing never descends into: each is a state the host keeps for the user, and none is a file this
/// chain writes.
const LANDING_KEEP = ['versions', '.drafts', '.customization.json', 'storage.json'];

function landingRecord(target) {
  const at = join(target, LANDING_RECORD);
  if (!existsSync(at)) return { files: [], rebuilt: false };
  let held;
  try {
    held = JSON.parse(readFileSync(at, 'utf8'));
  } catch {
    fail(`${at} stands and does not read as JSON, so this step cannot say which files of the landing it wrote`);
  }
  if (!Array.isArray(held?.files) || !held.files.every((name) => typeof name === 'string')) {
    fail(`${at} carries no file list, so this step cannot say which files of the landing it wrote`);
  }
  return { files: held.files, rebuilt: held.rebuilt === true };
}

function withdrawLanding(target) {
  for (const name of landingRecord(target).files) {
    rmSync(join(target, ...name.split('/')), { recursive: true, force: true });
  }
  const source = join(target, 'source');
  if (!existsSync(source)) return;
  for (const entry of readdirSync(source)) {
    if (LANDING_KEEP.includes(entry)) continue;
    rmSync(join(source, entry), { recursive: true, force: true });
  }
}

export function landBundle(payload, project, target, built) {
  const facts = landingFacts(payload, project);
  const record = landingRecord(target);
  withdrawLanding(target);
  mkdirSync(join(target, 'source'), { recursive: true });

  const frontend = selfContainedFrontend(built, SOURCE_INDEX, selfContainedModuleBody(built, SOURCE_INDEX));
  const bundle = join(target, 'source');
  writeFileSync(join(bundle, SOURCE_INDEX), frontend.page);
  writeFileSync(join(bundle, SOURCE_STYLE), frontend.styles.join('\n'));
  writeFileSync(join(bundle, SOURCE_UI), PLACEHOLDER_UI);
  writeFileSync(join(bundle, SOURCE_WORKER), PLACEHOLDER_WORKER);
  writeFileSync(join(bundle, SOURCE_DEPENDENCIES), EMPTY_DEPENDENCIES);

  const card = `${JSON.stringify({ name: `miniapp-${payload.appId}`, private: true, dependencies: {} }, null, 2)}\n`;
  writeFileSync(join(bundle, SOURCE_PACKAGE), card);
  writeFileSync(join(target, 'meta.json'), identityCard(payload));
  writeFileSync(join(target, SOURCE_PACKAGE), card);

  const rebuilt = record.rebuilt || !existsSync(join(target, 'compiled.html'));
  if (rebuilt) writeFileSync(join(target, 'compiled.html'), PLACEHOLDER_DOCUMENT);
  writeFileSync(
    join(target, LANDING_RECORD),
    `${JSON.stringify({ files: [...LANDING_FILES, LANDING_RECORD], rebuilt }, null, 2)}\n`,
  );
  return { files: LANDING_FILES.length, rebuilt, facts };
}

export function replayPatches(project, landing, patches) {
  const target = resolve(landing);
  const written = [];
  for (const { path, patch } of patches) {
    if (typeof patch.file !== 'string' || !patch.file.startsWith(`${project.root}/`)) {
      fail(`${path} targets ${JSON.stringify(patch.file)}, which does not stand in ${project.root}`);
    }    const inside = patch.file.slice(project.root.length + 1);
    const file = resolve(join(target, ...inside.split('/')));
    const landed = relative(target, file).split('\\').join('/');
    if (landed === '' || landed === '..' || landed.startsWith('../') || isAbsolute(landed)) {
      fail(`${path} targets ${inside}, which does not stand under the landed copy at ${target}, so no file it changes is one the host carries`);
    }
    const replacements = patch.replacements ?? [];
    const carried = patch.creates;
    if (replacements.length === 0 && carried === undefined) {
      fail(`${path} carries neither a replacement nor a file, so it changes nothing on the landed copy`);
    }
    if (replacements.length > 0) {
      if (!existsSync(file)) {
        fail(`${path} targets ${inside}, which the landed copy does not carry, so an anchor there names nothing`);
      }
      let text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
      const source = text;
      const anchors = [];
      for (const [index, replacement] of replacements.entries()) {
        if (typeof replacement.find !== 'string' || replacement.find === '') {
          fail(`${path} carries an empty find at replacement ${index + 1}, and a file the host lands carries its own body rather than one a patch spells whole`);
        }
        if (replacement.find === replacement.replace) {
          fail(`${path} has the same find and replace at replacement ${index + 1}, so it changes no byte`);
        }
        const hits = source.split(replacement.find).length - 1;
        if (hits === 0) {
          fail(
            `${path} finds no occurrence of its find text at replacement ${index + 1} in ${inside} of the landed copy, so the ` +
              'premise it stands on does not hold in this copy and this chain lands nothing on a premise it cannot read',
          );
        }
        if (hits > 1) {
          fail(`${path} finds ${hits} occurrences of its find text at replacement ${index + 1} in ${inside}, and one anchor names one place`);
        }
        const at = source.indexOf(replacement.find);
        anchors.push({ index, at, end: at + replacement.find.length, find: replacement.find, replace: replacement.replace });
      }
      for (const [position, one] of anchors.entries()) {
        for (const other of anchors.slice(position + 1)) {
          if (one.at < other.end && other.at < one.end) {
            fail(
              `${path} anchors replacement ${one.index + 1} and replacement ${other.index + 1} on overlapping text of ${inside}, ` +
                'and two anchors over one span state no order the file can be assembled in',
            );
          }
        }
      }
      for (const anchor of [...anchors].sort((one, other) => other.at - one.at)) {
        text = `${text.slice(0, anchor.at)}${anchor.replace}${text.slice(anchor.end)}`;
      }
      writeFileSync(file, text);
      written.push(landed);
    }
    for (const created of carried === undefined ? [] : [carried]) {
      if (typeof created.path !== 'string' || created.path === '') {
        fail(`${path} carries a file and names no path for it, so nothing says where its body is written`);
      }
      if (typeof created.body !== 'string' || created.body === '') {
        fail(`${path} carries ${created.path} and states no body for it, so the file it declares would be written empty`);
      }
      if (!created.path.startsWith(`${project.root}/`)) {
        fail(`${path} carries ${JSON.stringify(created.path)}, which does not stand in ${project.root}`);
      }
      const at = created.path.slice(project.root.length + 1);
      const destination = resolve(join(target, ...at.split('/')));
      const relativeTo = relative(resolve(target), destination).split('\\').join('/');
      if (relativeTo === '' || relativeTo === '..' || relativeTo.startsWith('../') || isAbsolute(relativeTo)) {
        fail(`${path} carries ${created.path}, which does not stand under the landed copy, so nothing in it imports that file`);
      }
      if (existsSync(destination)) {
        fail(`${path} carries ${created.path}, and the landed copy already stands there at ${destination}`);
      }
      mkdirSync(join(destination, '..'), { recursive: true });
      writeFileSync(destination, created.body);
      written.push(at);
    }
  }
  return written;
}

export function replayMemberPatches() {
  const written = [];
  for (const { path, patch } of memberPatches()) {
    const { project, inside, file } = patchedTreeFile(path, patch);
    const root = mirrorRoot(project);
    if (!existsSync(root)) {
      fail(`${path} lands as member and ${root} stands nowhere, so the statements it anchors rewrite no source`);
    }
    const replacements = patch.replacements ?? [];
    if (replacements.length === 0) continue;
    if (!existsSync(file)) {
      fail(`${path} anchors on ${patch.file}, and the mirror carries no such source`);
    }
    const place = inside.join('/');
    const source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    const anchors = [];
    for (const [index, replacement] of replacements.entries()) {
      if (typeof replacement.find !== 'string' || replacement.find === '') {
        fail(`${path} carries an empty find at replacement ${index + 1}, and an anchor states the statement it stands on`);
      }
      if (replacement.find === replacement.replace) {
        fail(`${path} has the same find and replace at replacement ${index + 1}, so it changes no byte`);
      }
      const hits = source.split(replacement.find).length - 1;
      if (hits === 0) {
        fail(
          `${path} finds no occurrence of its find text at replacement ${index + 1} in ${place}, so the statement it ` +
            'anchors does not stand in the mirror and this pass lands nothing on an anchor it cannot read',
        );
      }
      if (hits > 1) {
        fail(`${path} finds ${hits} occurrences of its find text at replacement ${index + 1} in ${place}, and one anchor names one place`);
      }
      const at = source.indexOf(replacement.find);
      anchors.push({ at, end: at + replacement.find.length, replace: replacement.replace });
    }
    let text = source;
    for (const anchor of [...anchors].sort((one, other) => other.at - one.at)) {
      text = `${text.slice(0, anchor.at)}${anchor.replace}${text.slice(anchor.end)}`;
    }
    if (text === source) continue;
    writeFileSync(file, text);
    written.push(place);
  }
  return written;
}

export function syncOpenAlgoFrontend() {
  const payload = payloadDeclaration();
  const project = payloadProject(payload);
  const target = resolveLanding(payload);
  const runtime = join(mirrorRoot(absorbedProjects()[0]), ...TREE_RUNTIME.split('/').slice(1));
  if (!existsSync(runtime)) {
    fail(`${runtime} stands nowhere, so the payload has no window to run in`);
  }
  const member = replayMemberPatches();
  const patches = declaredPatches(project);
  const landed = landBundle(payload, project, target, buildFrontend(project, payload));
  const patched = replayPatches(project, join(target, 'source'), patches);
  return [{ id: project.id, target, files: landed.files, rebuilt: landed.rebuilt, patched, member, root: landed.facts.root }];
}
