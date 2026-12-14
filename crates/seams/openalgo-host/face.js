/** Every file the sheets of the build ask at a path of their own stands in the page under a name of its own. */
const CARRIED = globalThis.__openalgoFiles;

const FACE = /@font-face\s*\{[^{}]*\}/gu;

const FAMILY = /font-family\s*:\s*(["']?)([^;"'}]+)\1/iu;

const ASK = /src\s*:[^;}]*url\(\s*(["']?)([^"')]+)\1\s*\)/iu;

const KIND = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf' };

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** The face of every file the page holds, stated at a name the page reads it by, before the sheet that asks it. */
globalThis.__openalgoFaceSheet = (css) =>
  [...css.matchAll(FACE)].reduce((held, [whole]) => {
    const family = FAMILY.exec(whole);
    const asked = ASK.exec(whole);
    if (family === null || asked === null || !Object.hasOwn(CARRIED, asked[2])) return held;
    const kind = KIND[asked[2].split('.').pop()] ?? 'application/octet-stream';
    const name = `openalgo-face-${asked[2]}`;
    const face = whole.replace(/\bsrc\s*:[^;}]*/iu, `src:url("data:${kind};base64,${CARRIED[asked[2]]}")`).replace(FAMILY, `font-family:"${name}"`);
    return `${face}\n${held.replace(new RegExp(`font-family\\s*:\\s*(["']?)${escape(family[2].trim())}\\1`, 'gu'), `font-family:"${name}"`)}`;
  }, css);

/** The stylesheet the page runs: the one the build states, whose files are held at the names this page reads them by. */
const stated = () => {
  const sheet = document.querySelector('link[rel="stylesheet"]').sheet;
  return [...sheet.cssRules].map((rule) => rule.cssText).join('\n');
};

document.styleSheets[0].insertRule(globalThis.__openalgoFaceSheet(stated()), 0);

