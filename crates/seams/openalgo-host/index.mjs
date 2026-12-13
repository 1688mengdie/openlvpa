import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The one script and the one stylesheet the page of this app is built as, at the one directory it reaches them at. */
const SINGLE = 'index.js';

const SHEET = 'index.css';

const PAGE = 'index.html';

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
  const script = statement('script', new RegExp(`<script\\b[^>]*\\bsrc\\s*=\\s*["'][^"']*${SINGLE.replace('.', '\\.')}["'][^>]*>\\s*</script>`, 'iu'));
  const sheet = statement('stylesheet', new RegExp(`<link\\b[^>]*\\bstylesheet\\b[^>]*\\bhref\\s*=\\s*["'][^"']*${SHEET.replace('.', '\\.')}["'][^>]*>`, 'iu'));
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

/** The one stylesheet the build wrote. */
export function stylesheetOf(product) {
  return readFileSync(join(product, 'assets', SHEET), 'utf8');
}

/** The script the page runs: the files it runs before the script of the build, then that script whole. */
export function scriptOf(product, harness) {
  return [...harness, readFileSync(join(product, 'assets', SINGLE), 'utf8')].join('\n');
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
