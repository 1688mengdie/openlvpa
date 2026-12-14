import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGE = 'index.html';

const open = (held) => {
  let depth = 0;
  for (let at = 0; at < held.length; at += 1) {
    const char = held[at];
    if (char === '"' || char === "'" || char === '`') {
      let step = at + 1;
      while (step < held.length && held[step] !== char) step += held[step] === '\\' ? 2 : 1;
      at = step;
    } else if (char === '(' || char === '[' || char === '{') {
      depth += 1;
    } else if (char === ')' || char === ']' || char === '}') {
      depth -= 1;
      if (depth === 0) return [held.slice(0, at + 1), held.slice(at + 1)];
    }
  }
  throw new Error('an opening bracket in this file closes nowhere, and this file must be balanced to be read');
};

/**
 * `__vite__mapDeps` is one array the renderer reads every path it preloads and every stylesheet it appends a chunk's CSS
 * by, and every lazily loaded chunk carries its own copy of it. A chunk whose page loads it later reads that copy, so a
 * copy that names the files the build wrote is one file written in more than one place: the function is stated once,
 * above the renderer of each engine that spells it. What the array names is what the page preloads of files the script
 * holds already, which is none of them, so the array stands whole and names nothing.
 */
function statedOnce(held) {
  let text = held;
  for (let at = text.indexOf('const __vite__mapDeps='); at !== -1; at = text.indexOf('const __vite__mapDeps=', at)) {
    const tail = text.slice(at + 'const __vite__mapDeps='.length);
    const [array, rest] = open(tail);
    if (tail[array.length] !== ';') {
      at += 'const __vite__mapDeps='.length + array.length;
      continue;
    }
    const statement = 'const __vite__mapDeps=[];';
    text = `${text.slice(0, at)}${rest.slice(1)}`;
    at += rest[1] === '\n' ? 1 : 0;
    if (text.includes(statement)) continue;
    text = `${text.slice(0, at)}${statement}${text.slice(at)}`;
  }
  return text;
}

function reached(held, name, seen) {
  if (seen.has(name)) return [];
  seen.add(name);
  return held(name).flatMap((one) => [one, ...reached(held, one, seen)]);
}

/**
 * Every module of the page stands at one address, where a name is a name: a module names the file it imports beside
 * itself in the directory the build read it below, and that directory is not beside it any more.
 */
function moved(text) {
  return text.replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'`])\.\/[\w.@-]+\/([\w.@-]+\.js)\2/gu, (whole, lead, quote, file) => `${lead}${quote}${file}${quote}`);
}

const landed = (product) => readFileSync(join(product, PAGE), 'utf8');

const scriptTag = /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*\bsrc\s*=\s*["']([^"']+)["']/iu;

const sheetTag = /<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*\bhref\s*=\s*["']([^"']+)["']/iu;

const under = (href) => href.split('/').filter((part) => part !== '');

const read = (product, href) => readFileSync(join(product, ...under(href)), 'utf8');

const asked = (css) => [...css.matchAll(/url\(([^)]+)\)/gu)].map(([, href]) => href.trim().replace(/^["']|["']$/gu, ''));

const nameOf = (at, href) => `openalgo-${at}-${href.split('/').pop()}`;

const namesOf = (sheet) => new Map(asked(sheet).filter((href) => href.startsWith('/')).map((href, at) => [href, nameOf(at, href)]));

const scriptAt = (product) => {
  const found = scriptTag.exec(landed(product));
  if (found === null) throw new Error(`${join(product, PAGE)} states no module script, and the app this seed carries runs the one it built`);
  return found[1];
};

const sheetOfPage = (product) => {
  const found = sheetTag.exec(landed(product));
  if (found === null) throw new Error(`${join(product, PAGE)} states no stylesheet, and the page of this app is built with one`);
  return found[1];
};

/** The stylesheet the page runs, stamped: every file it asks at a path of its own stands behind a name of its own. */
export function stylesheetOf(product) {
  const sheet = read(product, sheetOfPage(product));
  const names = namesOf(sheet);
  return sheet.replace(/url\(([^)]+)\)/gu, (held) => {
    const href = held.slice(4, -1).trim().replace(/^["']|["']$/gu, '');
    return names.has(href) ? `url("${names.get(href)}")` : held;
  });
}

/**
 * The files the page runs: the boot script of the build with every module it imports, at the one address the host serves
 * a module at, each of them written once however many modules import it, which is what a module holds on its own and what
 * the page loads none of. The script the build reads the dependencies of each chunk in is stated above the renderer that
 * spells it, so it is handed over with the boot script.
 */
export function scriptOf(product, harness) {
  const path = under(scriptAt(product));
  const boot = path.at(-1);
  const at = (name) => readFileSync(join(product, ...path.slice(0, -1), name), 'utf8');
  const held = (name) => statedOnce(moved(at(name)));
  const modules = [...new Set(reached(held, boot, new Set()))].filter((name) => name !== boot);
  return [...harness, held(boot), ...modules.map((name) => held(name))].join('\n');
}

/** The name of every file the sheet of the page asks, and the bytes that answer at it. */
export function filesOf(product) {
  return new Map([...namesOf(read(product, sheetOfPage(product)))].map(([href, name]) => [name, read(product, href)]));
}

/**
 * The page the build wrote, at the one root it stands under: it states none of the files the build wrote beside it,
 * because they stand in the script the host serves it with; it opens in the locale and by the name its card states.
 */
export function pageOf(product, card) {
  const at = join(product, PAGE);
  const held = landed(product);
  const statement = (name, shape) => {
    const found = shape.exec(held);
    if (found === null) throw new Error(`${at} states no ${name}, and the app this seed carries carries one`);
    return found[0];
  };
  const title = statement('title', /<title\b[^>]*>[\s\S]*?<\/title>/iu);
  const description = statement('description', /<meta\b[^>]*\bname\s*=\s*["']description["'][^>]*>/iu);
  return held
    .replace(/<script\b[^>]*\bsrc\s*=\s*["'](?:https?:)?\/[^"']+["'][^>]*>\s*<\/script>/giu, '')
    .replace(/<link\b[^>]*\brel\s*=\s*["'](?:modulepreload|stylesheet|icon|apple-touch-icon|manifest|preload)["'][^>]*>/giu, '')
    .replace(/\blang\s*=\s*["'][^"']*["']/iu, `lang="${card.locale}"`)
    .replace(title, `<title>${card.name}</title>`)
    .replace(description, `<meta name="description" content="${card.description}">`);
}

/**
 * The statements a file of the page needs before it runs: the words the app is said in, the address of the server it
 * calls, the bytes the stylesheets stand behind, then what reads any of them. Where a tree states a file, that file is
 * what is carried; where it states none, the name of the file it carried stands alone.
 */
export function harnessOf(here, words, address, files) {
  const carried = [...files].map(([name, bytes]) => `${JSON.stringify(name)}:${JSON.stringify(bytes.toString('base64'))}`);
  return [
    `globalThis.__openalgoWords = Object.freeze(${JSON.stringify(words, null, 2)});`,
    `globalThis.__openalgoAddress = ${JSON.stringify(address)};`,
    `globalThis.__openalgoFiles = {${carried.join(',')}};`,
    ...['address.js', 'face.js', 'host.js']
      .filter((name) => existsSync(join(here, name)))
      .map((name) => readFileSync(join(here, name), 'utf8')),
  ];
}
