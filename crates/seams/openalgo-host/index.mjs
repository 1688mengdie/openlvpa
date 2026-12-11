import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const MODULE_SCRIPT = /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>/iu;

const MARKUP_TAG =
  /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>[\s\S]*?<\/script>|<link\b[^>]*\brel\s*=\s*["'][^"']*\bstylesheet\b[^"']*["'][^>]*>/giu;

const MARKUP_REFERENCE = /(\s(?:src|href)\s*=\s*)("[^"]*"|'[^']*')/giu;

const CHUNK_READ = /(?<!\w)(?:import\s*\(\s*|export\s+[^'"]*?from\s+|from\s+)(['"])([^'"]+)\1/gu;

const SPEAKS_MARKUP = /\.(?:m?js|html|css)$/u;

const HEAD = /<\/head>/iu;

export const MOUNT = '/openalgo';

export const ORDER = Object.freeze({ nav: './navigation.js', words: './word-source.js' });

const HARNESS = ['host.js', 'route.js', 'navigation.js', 'word-source.js'];

function inside(root) {
  return (at) => {
    const held = relative(root, at).split(sep).join('/');
    return held !== '' && !held.startsWith('..');
  };
}

function flat(at) {
  return at.split(sep).join('/');
}

/** The file one reference the page states names, held inside the tree the build wrote. */
export function builtFile(product, reference) {
  const clean = reference.split('#')[0].split('?')[0];
  if (!clean.startsWith('/') || clean.startsWith('//')) return null;
  const at = join(product, ...clean.slice(1).split('/'));
  return inside(product)(at) ? { at, clean } : null;
}

export function builtFiles(product) {
  const held = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const at = join(dir, entry.name);
      if (entry.isDirectory()) walk(at);
      else held.push(at);
    }
  };
  walk(product);
  return held;
}

function attributeOf(tag) {
  const named = /\s(?:src|href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/iu.exec(tag);
  if (named === null) return null;
  const quoted = named[1];
  return quoted.startsWith('"') || quoted.startsWith("'") ? quoted.slice(1, -1) : quoted;
}

/**
 * The tree as the MiniApp carries it: every file of the build at its own name, every reference a page or a chunk states
 * from the root of that build held under the mount the app stands at.
 */
export function carriedTree(product) {
  return builtFiles(product).map((file) => {
    const name = flat(relative(product, file));
    if (!SPEAKS_MARKUP.test(name)) return { name, body: readFileSync(file) };
    let body = readFileSync(file, 'utf8');
    for (const tag of body.matchAll(MARKUP_TAG)) {
      const reference = attributeOf(tag[0]);
      const held = reference === null ? null : builtFile(product, reference);
      if (held !== null) body = body.split(reference).join(`${MOUNT}/${held.clean}`);
    }
    return { name, body };
  });
}

/** The page: the one the build wrote, its own module left to the host that compiles it in, and the harness that carries it. */
export function pageOf(product) {
  const at = join(product, 'index.html');
  const tree = readFileSync(at, 'utf8');
  if (!MODULE_SCRIPT.test(tree)) {
    throw new Error(`${at} states no module, and the MiniApp this seed carries runs a built frontend`);
  }
  if (!HEAD.test(tree)) {
    throw new Error(`${at} states no head, and the harness of this seed stands at the head of the page it carries`);
  }
  let page = '';
  let last = 0;
  for (const tag of tree.matchAll(MARKUP_TAG)) {
    page += tree.slice(last, tag.index);
    page += MODULE_SCRIPT.test(tag[0]) ? '' : tag[0];
    last = tag.index + tag[0].length;
  }
  page += tree.slice(last);
  page = page.replace(MARKUP_REFERENCE, (whole, prefix, quoted) => {
    const held = builtFile(product, quoted.slice(1, -1));
    return held === null ? whole : `${prefix}"${MOUNT}/${held.clean}"`;
  });
  return page.replace(HEAD, (whole) => `${stated()}${whole}`);
}

function stated() {
  return [
    `<script>globalThis.__OPENALGO_ORDER=${JSON.stringify(ORDER)};globalThis.__OPENALGO_MOUNT=${JSON.stringify(MOUNT)};</script>`,
    `<script type="module" src="${MOUNT}/host.js"></script>`,
    '',
  ].join('\n');
}

/** Every file the page runs beside the build, at the name the app carries it under. */
export function harnessOf(here) {
  return HARNESS.map((name) => ({ name, body: readFileSync(join(here, name), 'utf8') }));
}

/** Every chunk the page reads, at the name the app carries it under, each held once. */
export function modulesOf(product) {
  const held = new Map();
  for (const file of builtFiles(product)) {
    if (!/\.m?js$/u.test(file)) continue;
    const name = file.split(sep).pop();
    if (!held.has(name)) held.set(name, readFileSync(file, 'utf8'));
  }
  if (held.size === 0) {
    throw new Error(`${product} states no chunk, and the MiniApp this seed carries runs the frontend built there`);
  }
  return held;
}

/** The one stylesheet the page states, held at the name a MiniApp carries under `style.css`. */
export function stylesheetOf(product, page) {
  for (const tag of page.matchAll(MARKUP_TAG)) {
    if (!/\bstylesheet\b/iu.test(tag[0])) continue;
    const reference = attributeOf(tag[0]);
    const held = reference === null ? null : builtFile(product, reference);
    if (held !== null) return readFileSync(held.at, 'utf8');
  }
  throw new Error(`${join(product, 'index.html')} states no stylesheet, and a MiniApp carries one`);
}

