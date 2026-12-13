import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGE = 'index.html';

const SHEET = 'assets';

/**
 * The page the build wrote, at the one root it stands under: it addresses nothing of its own, because the script and the
 * stylesheet it states stand where the host reads them; it opens in the locale and by the name its card states.
 */
export function pageOf(product, card) {
  const at = join(product, PAGE);
  const held = readFileSync(at, 'utf8');
  const statement = (name, shape) => {
    const found = shape.exec(held);
    if (found === null) throw new Error(`${at} states no ${name}, and the app this seed carries carries one`);
    return found[0];
  };
  const script = statement('script', /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*\bsrc\s*=\s*["'][^"']+["'][^>]*>\s*<\/script>/iu);
  const sheet = statement('stylesheet', /<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*>/iu);
  const title = statement('title', /<title\b[^>]*>[\s\S]*?<\/title>/iu);
  const description = statement('description', /<meta\b[^>]*\bname\s*=\s*["']description["'][^>]*>/iu);
  return held
    .replace(script, '')
    .replace(/<link\b[^>]*\brel\s*=\s*["']modulepreload["'][^>]*>/giu, '')
    .replace(/<link\b[^>]*\brel\s*=\s*["'](?:icon|apple-touch-icon)["'][^>]*>/giu, '')
    .replace(sheet, '')
    .replace(/\blang\s*=\s*["']en["']/iu, `lang="${card.locale}"`)
    .replace(title, `<title>${card.name}</title>`)
    .replace(description, `<meta name="description" content="${card.description}">`);
}

/** The one stylesheet the build wrote, carried whole. */
export function stylesheetOf(product) {
  const held = readdirSync(join(product, SHEET)).filter((name) => name.endsWith('.css'));
  if (held.length !== 1) throw new Error(`${join(product, SHEET)} states ${held.length} stylesheets, and the page of this app is built with one`);
  return readFileSync(join(product, SHEET, held[0]), 'utf8');
}

/**
 * The script the page runs: the files it runs before the script of the build, then that script whole. The build bundles the one
 * entry of this app, so nothing here reaches a file of its own.
 */
export function scriptOf(bundle, harness) {
  return [...harness, readFileSync(bundle, 'utf8')].join('\n');
}

/**
 * The files the page runs before the script of the build, in the order it runs them: the words the app is said in, the address of
 * the server it calls, then what reads either of them.
 */
export function harnessOf(here, words, address) {
  return [
    `globalThis.__openalgoWords = Object.freeze(${JSON.stringify(words, null, 2)});`,
    `globalThis.__openalgoAddress = ${JSON.stringify({ address })};`,
    ...['backend.js', 'route.js', 'words.js', 'host.js'].map((name) => readFileSync(join(here, name), 'utf8')),
  ];
}
