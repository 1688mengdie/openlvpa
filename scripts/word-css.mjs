import { readFileSync } from 'node:fs';

const TABLE = /export\s+const\s+WORDS\s*:\s*Record<string,\s*string>\s*=\s*\{/u;

const ROW = /^\s*'((?:[^'\\]|\\.)+)'\s*:\s*'((?:[^'\\]|\\.)+)'\s*,?\s*$/u;

const STRING = /^[A-Za-z][A-Za-z0-9]*$/u;

const COMBINING = /[\u0300-\u036f]/gu;

const WORDS_ATTRIBUTE = 'data-lvpa-word';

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
 * The script the page of this app is said in: every word of the one table stands in it, the speaker of the table reads
 * it, and what the page puts in a form control is put back in the word the server reads it by.
 */
export function wordsScript(path, speaker) {
  const rows = attributesOf(readFileSync(path, 'utf8'));
  const table = Object.fromEntries(rows);
  return [
    '(() => {',
    `const words = Object.freeze(${JSON.stringify(table)});`,
    `const told = new WeakMap();`,
    `const note = (el) => {`,
    `  if (el.nodeType !== Node.ELEMENT_NODE) return;`,
    `  for (const child of el.querySelectorAll('input,textarea,select')) {`,
    `    if (told.has(child)) continue;`,
    `    const saying = child.getAttribute('placeholder') ?? child.getAttribute('aria-label') ?? child.getAttribute('name') ?? '';`,
    `    if (child.tagName === 'SELECT' || child.getAttribute('type') === 'password' || child.getAttribute('type') === 'hidden') continue;`,
    `    if (!Object.hasOwn(words, saying.trim())) continue;`,
    `    told.set(child, saying.trim());`,
    `    child.setAttribute(${JSON.stringify(WORDS_ATTRIBUTE)}, saying.trim());`,
    `    if (child.value === '') child.placeholder = words[saying.trim()];`,
    `  }`,
    `};`,
    `const original = globalThis.fetch;`,
    `globalThis.fetch = async (...args) => {`,
    `  const [where, init] = args;`,
    `  const body = init?.body;`,
    `  if (typeof body === 'string') {`,
    `    let said = body;`,
    `    for (const [source, target] of Object.entries(words)) said = said.split(JSON.stringify(target)).join(JSON.stringify(source));`,
    `    args[1] = { ...init, body: said };`,
    `  }`,
    `  const response = await original(...args);`,
    `  note(document.body);`,
    `  return response;`,
    `};`,
    `new MutationObserver((records) => {`,
    `  for (const record of records) for (const node of record.addedNodes) note(node);`,
    `}).observe(document.documentElement, { childList: true, subtree: true });`,
    `})();`,
    `globalThis.__openalgoWords = Object.freeze(${JSON.stringify(table, null, 2)});`,
    `import './openalgo-i18n.mjs';`,
  ].join('\n');
}
