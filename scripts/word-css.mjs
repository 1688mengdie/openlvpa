import { readFileSync } from 'node:fs';

const TABLE = /export\s+const\s+WORDS\s*:\s*Record<string,\s*string>\s*=\s*\{/u;

const ROW = /^\s*'((?:[^'\\]|\\.)+)'\s*:\s*'((?:[^'\\]|\\.)+)'\s*,?\s*$/u;

const STRING = /^[A-Za-z][A-Za-z0-9]*$/u;

const COMBINING = /[\u0300-\u036f]/gu;

const unescaped = (held) => held.replace(/\\(.)/gu, '$1');

const attribute = (value) => JSON.stringify(value).replace(/^"|"$/gu, '');

export function attributesOf(words) {
  const open = TABLE.exec(words);
  if (open === null) throw new Error('[openalgo-words] the words this repository states open no table');
  const rows = [];
  for (const line of words.slice(open.index + open[0].length).split('\n')) {
    if (line.trim() === '}') break;
    const found = ROW.exec(line);
    if (found !== null) rows.push([unescaped(found[1]), unescaped(found[2])]);
  }
  if (rows.length === 0) throw new Error('[openalgo-words] the words this repository states name no word');
  return rows;
}

export function wordsCss(path) {
  const rules = [];
  for (const [source, target] of attributesOf(readFileSync(path, 'utf8'))) {
    if (!STRING.test(source)) continue;
    const name = `x-${source.normalize('NFD').replace(COMBINING, '').toLowerCase().replace(/\s+/gu, '-')}`;
    rules.push(`${name}{content:"${attribute(target)}"}`);
  }
  return `${rules.join('\n')}\n`;
}

/**
 * The script the page of this app is said in: every word of the one table stands in it, the reader of the table reads
 * it, and no word the page is said in is ever put in a form control.
 */
export function wordsScript(path) {
  const table = Object.fromEntries(attributesOf(readFileSync(path, 'utf8')));
  return [
    '(() => {',
    `const words = Object.freeze(${JSON.stringify(table)});`,
    `const kept = [];`,
    `const note = (el) => {`,
    `  if (el.nodeType !== Node.ELEMENT_NODE) return;`,
    `  for (const child of el.querySelectorAll('input,textarea')) {`,
    `    if (kept.some((held) => held.el === child)) continue;`,
    `    if (['password', 'hidden', 'checkbox', 'radio', 'file', 'submit', 'button'].includes(child.getAttribute('type') ?? '')) continue;`,
    `    if (child.labels === undefined) continue;`,
    `    const saying = child.getAttribute('placeholder') ?? '';`,
    `    if (!Object.hasOwn(words, saying)) continue;`,
    `    kept.push({ el: child, saying });`,
    `  }`,
    `};`,
    `const restore = () => {`,
    `  for (const held of kept) {`,
    `    if (held.el.value !== words[held.saying]) continue;`,
    `    held.el.value = held.saying;`,
    `    held.el.dispatchEvent(new Event('input', { bubbles: true }));`,
    `  }`,
    `};`,
    `new MutationObserver((records) => {`,
    `  for (const record of records) for (const node of record.addedNodes) note(node);`,
    `}).observe(document.documentElement, { childList: true, subtree: true });`,
    `document.addEventListener('submit', restore, true);`,
    `globalThis.__openalgoWords = Object.freeze(${JSON.stringify(table, null, 2)});`,
    `import './openalgo-i18n.mjs';`,
  ].join('\n');
}
