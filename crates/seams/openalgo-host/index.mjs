import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGE = 'index.html';

/** The module script and the stylesheet the page states, and the file each of them names. */
const SCRIPT = { element: /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*>/iu, file: /\bsrc\s*=\s*["']([^"']+)["']/iu, name: 'module script' };

const SHEET = { element: /<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*>/iu, file: /\bhref\s*=\s*["']([^"']+)["']/iu, name: 'stylesheet' };

const ASSET = /^\/assets\//u;

const MIME = Object.freeze({ svg: 'image/svg+xml', png: 'image/png', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', eot: 'application/vnd.ms-fontobject' });

/** The file the page names for `shown`, and the element that names it. */
function stated(held, shown) {
  const element = shown.element.exec(held);
  const file = element === null ? null : shown.file.exec(element[0]);
  if (file === null) throw new Error(`the page states no ${shown.name}, and the app this seed carries is built with one`);
  return { whole: element[0], file: file[1] };
}

/** The file a reference of the page names, at the one root the page stands under. */
function fileOf(product, reference) {
  return join(product, ...reference.split('/').filter((part) => part !== ''));
}

/**
 * The page the build wrote: it states no script of its own and no stylesheet, because both stand where the host reads them,
 * and it opens in the locale and by the name its card states.
 */
export function pageOf(product, card) {
  const held = readFileSync(join(product, PAGE), 'utf8');
  const script = stated(held, SCRIPT);
  const sheet = stated(held, SHEET);
  return held
    .replace(script.whole, '')
    .replace(/<link\b[^>]*\brel\s*=\s*["']modulepreload["'][^>]*>/giu, '')
    .replace(/<link\b[^>]*\brel\s*=\s*["'](?:icon|apple-touch-icon)["'][^>]*>/giu, '')
    .replace(sheet.whole, '')
    .replace(/\blang\s*=\s*["']en["']/iu, `lang="${card.locale}"`)
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/iu, `<title>${card.name}</title>`)
    .replace(/<meta\b[^>]*\bname\s*=\s*["']description["'][^>]*>/iu, `<meta name="description" content="${card.description}">`);
}

/**
 * The one stylesheet the build wrote, carried whole: the file the page states, with every file it names carried in the sheet
 * itself, because the host serves one document and that document reaches none of the files the build left.
 */
export function stylesheetOf(product) {
  const sheet = stated(readFileSync(join(product, PAGE), 'utf8'), SHEET);
  return readFileSync(fileOf(product, sheet.file), 'utf8').replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/giu, (whole, quote, named) => {
    if (!ASSET.test(named)) return whole;
    const file = fileOf(product, named.split(/[?#]/u)[0]);
    return `url("data:${MIME[file.slice(file.lastIndexOf('.') + 1)]};base64,${readFileSync(file).toString('base64')}")`;
  });
}

/**
 * The one script the page runs: the files it runs before the script of the build, then the build's own module, held whole in
 * that one module because a script element of the host's document reaches no second file of its own. What the build split off
 * is read by the one variable it stands at, and every one of them stands before what reads it.
 */
export async function scriptOf(product, harness) {
  const script = stated(readFileSync(join(product, PAGE), 'utf8'), SCRIPT);
  const entry = fileOf(product, script.file);
  const { build } = await import('esbuild');
  const built = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    write: false,
    splitting: true,
    outdir: product,
    metafile: true,
    chunkNames: 'assets/[name]-[hash]',
    assetNames: 'assets/[name]-[hash]',
    loader: { '.woff': 'dataurl', '.woff2': 'dataurl', '.ttf': 'dataurl', '.otf': 'dataurl', '.eot': 'dataurl' },
  });
  const pathOf = (one) => join(product, ...one.split('/').filter((part) => part !== ''));
  const written = new Map(built.outputFiles.map((file) => [file.path, [file.text]]));
  const order = [];
  const reach = (one) => {
    if (order.includes(one)) return;
    for (const held of built.metafile.outputs[one].imports) if (held.kind === 'import-statement') reach(held.path);
    order.push(one);
  };
  reach(Object.keys(built.metafile.outputs).find((one) => pathOf(one) === entry));
  const flat = order.flatMap((one) => {
    const named = `./${one.slice(one.lastIndexOf('/') + 1)}`;
    const held = written.get(pathOf(one));
    const name = /^var\s+([A-Za-z_$][\w$]*)\s*=\s*\(\(\)\s*=>\s*\{/mu.exec(held[0])?.[1];
    const body = held[0].replace(/(["'])(\.\/[^"'\n]+)\1/gu, (whole, quote, at) => (written.has(pathOf(at)) ? `${quote}${written.get(pathOf(at))[1]}${quote}` : whole));
    if (name === undefined) return [body];
    const at = `__openalgoChunk${order.indexOf(one)}`;
    held[1] = at;
    return [`var ${at} = ${name};`, body.replace(/^\s*var\s+[A-Za-z_$][\w$]*\s*=\s*/u, `${at} = `).replace(/;\s*export\s*\{[^}]*\};?\s*$/u, ';')];
  });
  return [...harness, flat.join('\n')].join('\n');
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
