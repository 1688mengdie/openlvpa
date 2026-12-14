import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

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

/** The one stylesheet the build wrote, carried whole: the one the page states, at the file the page reaches it by. */
export function stylesheetOf(product) {
  const page = readFileSync(join(product, PAGE), 'utf8');
  const found = /<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*\bhref\s*=\s*["']([^"']+)["']/iu.exec(page);
  if (found === null) throw new Error(`${join(product, PAGE)} states no stylesheet, and the page of this app is built with one`);
  return readFileSync(join(product, ...found[1].split('/').filter((part) => part !== '')), 'utf8');
}

/**
 * The script the page runs: the files it runs before the script of the build, then that script as one module. The entry holds
 * every other file of the build as the browser loads it, one dynamic import per module the page opens late, so one pass over it
 * inlines them all and the page reaches none of its own files through an address of its own.
 */
export async function scriptOf(product, harness) {
  const at = join(product, PAGE);
  const found = /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*\bsrc\s*=\s*["']([^"']+)["']/iu.exec(readFileSync(at, 'utf8'));
  if (found === null) throw new Error(`${at} states no module script, and the app this seed carries runs the one it built`);
  const entry = join(product, ...found[1].split('/').filter((part) => part !== ''));
  const built = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    write: false,
    logLevel: 'silent',
    loader: { '.woff': 'dataurl', '.woff2': 'dataurl', '.ttf': 'dataurl', '.otf': 'dataurl', '.eot': 'dataurl' },
  });
  if (built.outputFiles.length !== 1) {
    throw new Error(`${entry} bundles to ${built.outputFiles.length} files, and the page this host serves is one document`);
  }
  return [...harness, built.outputFiles[0].text].join('\n');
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
