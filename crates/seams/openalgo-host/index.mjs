import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The files the page runs beside the build, in the order it runs them: the address first, then what reads it. */
const HARNESS = Object.freeze(['route.js', 'backend.js', 'host.js']);

/** The directory the build wrote its chunks into, which is the one place every script of the page stands at. */
const CHUNKS = 'assets';

/** Every chunk the build wrote, at the name the app carries it under, each held once. */
export function modulesOf(product) {
  const held = new Map();
  const collect = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const at = join(dir, entry.name);
      if (entry.isDirectory()) {
        collect(at);
        continue;
      }
      if (!entry.name.endsWith('.js') || held.has(entry.name)) continue;
      held.set(entry.name, readFileSync(at, 'utf8'));
    }
  };
  collect(product);
  if (held.size === 0) {
    throw new Error(`${product} states no chunk, and the MiniApp this seed carries runs the frontend built there`);
  }
  return held;
}

/** Every file the page runs beside the build, at the name the app carries it under. */
export function harnessOf(here) {
  return HARNESS.map((name) => ({ name, body: readFileSync(join(here, name), 'utf8') }));
}

/**
 * The page the build wrote, with the scripts that carry this app through the origin that serves it: the page addresses
 * its chunks at the one directory the bundle of them stands in, and the chunks name each other the same way.
 */
export function pageOf(product) {
  const at = join(product, 'index.html');
  const page = readFileSync(at, 'utf8');
  const entry = /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/iu.exec(page)?.[1];
  if (entry === undefined) {
    throw new Error(`${at} states no script of its chunks, and the app this seed carries stands built there`);
  }
  if (!/<\/head>/iu.test(page)) {
    throw new Error(`${at} states no head, and the scripts this seed carries stand at the head of the page`);
  }
  return page
    .replace(/(\s(?:src|href)\s*=\s*)(["'])\/(?:assets\/)?/giu, (whole, prefix, quote) => `${prefix}${quote}`)
    .replace(/<\/head>/iu, (whole) => `${stated(entry)}${whole}`);
}

function stated(entry) {
  return [...HARNESS, entry].map((name) => `<script type="module" src="${CHUNKS}/${name.split('/').pop()}"></script>`).join('\n');
}

/** The one stylesheet the page states, held at the name a MiniApp carries under `style.css`. */
export function stylesheetOf(product, page) {
  for (const tag of page.matchAll(/<link\b[^>]*>/giu)) {
    if (!/\bstylesheet\b/iu.test(tag[0])) continue;
    const named = /\shref\s*=\s*["']([^"']+)["']/iu.exec(tag[0]);
    const clean = named?.[1].split('#')[0].split('?')[0];
    if (clean === undefined) continue;
    return readFileSync(join(product, ...segments(clean)), 'utf8');
  }
  throw new Error(`${join(product, 'index.html')} states no stylesheet, and a MiniApp carries one`);
}

/** The place a page addresses a chunk at, read off the page itself: the directory its own chunks stand under. */
function segments(href) {
  const path = href.startsWith('/') ? href.slice(1) : href;
  return path.split('/').filter((one) => one !== '');
}
