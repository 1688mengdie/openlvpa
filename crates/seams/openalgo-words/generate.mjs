#!/usr/bin/env node

/// The words a source states in a place React renders, read off the source itself. Upstream states every visible word
/// as a JSX text node or as the value of an attribute that carries one, and carries no dictionary, locale pack, or
/// context provider any of them passes through: there is no one site at which a word would be translated for all pages.
/// What stands at one site is the word's text and the key the table states it under, so the table is stated once and a
/// page added upstream is read by this rule rather than by a body written for it.

const OPENING = new Map([['(', ')'], ['[', ']'], ['{', '}']]);

const CLOSING = new Map([...OPENING].map(([opens, closes]) => [closes, opens]));

const ELEMENT = /^<(\/?)([A-Za-z][A-Za-z0-9.$:-]*)/u;

const ATTRIBUTE = /\s([A-Za-z_:][A-Za-z0-9_:.-]*)\s*=\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/gu;

const CARRIED_ATTRIBUTE = /^(?:alt|title|placeholder|aria-label)$/u;

const SCRIPTED = /\s(?:src|href|style|dangerouslySetInnerHTML|on[A-Z][A-Za-z]*)\s*=/u;

const SENTENCE = /[A-Za-z]{2,}(?:[\s,.;:!?'’()-]+[A-Za-z0-9][A-Za-z0-9'’.,;:!?()/%-]*)*/u;

/// A `<` opens a tag where no identifier, literal, or closing bracket stands just before it: a type argument and a
/// comparison each follow one, and an element never does. A closing tag stands where a `>` or a brace does.
const AFTER_EXPRESSION = /(?:^|[=(,:?&|![{;>}"'\u0060/]|\breturn|\bcase|\bdefault)\s*$/u;

/// A run that opens with a bracket or a statement stands in the code around an element rather than in it.
const CODE_RUN = /^[)\]},;(]|^(?:return|const|let|var|case|default|if|else|for|while|switch|await|type|interface|import|export|function)\b/u;

/// The words of a sentence in the shape a key states: a name a source reads, whatever the sentence it was read from.
export function keyOf(text) {
  return text
    .replace(/’/gu, "'")
    .split(/[^A-Za-z0-9]+/u)
    .filter((part) => part !== '')
    .slice(0, 6)
    .join('.')
    .toLowerCase();
}

function quoteEnd(text, at, quote) {
  for (let scan = at + 1; scan < text.length; scan += 1) {
    if (text[scan] === '\\') {
      scan += 1;
      continue;
    }
    if (text[scan] === quote) return scan;
  }
  return -1;
}

/// Where the tag that opens at `at` stops, its braces and quotes counted so a `>` inside an expression is no stop.
function tagEnd(text, at) {
  const opens = [];
  for (let scan = at; scan < text.length; scan += 1) {
    const character = text[scan];
    if (character === '"' || character === "'" || character === '`') {
      const stop = quoteEnd(text, scan, character);
      if (stop === -1) return -1;
      scan = stop;
      continue;
    }
    if (OPENING.has(character)) {
      opens.push(character);
      continue;
    }
    if (CLOSING.has(character)) {
      if (opens.length === 0 || OPENING.get(opens[opens.length - 1]) !== character) return -1;
      opens.pop();
      continue;
    }
    if (character === '>' && opens.length === 0) return scan;
  }
  return -1;
}

/// Every tag the text opens or closes, read off the text outside its comments.
export function tagsOf(text) {
  const found = [];
  let at = 0;
  while (at < text.length) {
    const character = text[at];
    if (character === '/' && text[at + 1] === '/') {
      const stop = text.indexOf('\n', at);
      at = stop === -1 ? text.length : stop + 1;
      continue;
    }
    if (character === '/' && text[at + 1] === '*') {
      const stop = text.indexOf('*/', at + 2);
      at = stop === -1 ? text.length : stop + 2;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      const stop = quoteEnd(text, at, character);
      if (stop === -1) return found;
      at = stop + 1;
      continue;
    }
    if (character !== '<') {
      at += 1;
      continue;
    }
    const named = /^<(\/?)([A-Za-z][A-Za-z0-9.$:-]*)/u.exec(text.slice(at, at + 90));
    const closing = named !== null && named[1] === '/';
    if (!closing && at !== 0 && !AFTER_EXPRESSION.test(text.slice(Math.max(0, at - 3), at))) {
      at += 1;
      continue;
    }
    const stop = named === null ? -1 : tagEnd(text, at);
    if (stop === -1) {
      at += 1;
      continue;
    }
    found.push({ closing, selfClosing: /\/\s*>$/u.test(text.slice(at, stop + 1)), start: at, stop: stop + 1 });
    at = stop + 1;
  }
  return found;
}


/// The runs that stand between the tags of an element, so they are what React renders as its words. A run that opens
/// with a bracket or a statement stands in the code around an element rather than in it.
function textRuns(text, tags) {
  const found = [];
  const emit = (from, to, depth) => {
    const plain = text.slice(from, to).trim();
    if (plain === '') return;
    if (depth === 0 && CODE_RUN.test(plain)) return;
    found.push({ start: from, end: to });
  };
  let depth = 0;
  for (let index = 0; index < tags.length; index += 1) {
    const tag = tags[index];
    if (tag.closing) {
      depth = Math.max(0, depth - 1);
      continue;
    }
    const next = tags[index + 1];
    if (next !== undefined) emit(tag.stop, next.start, depth + (tag.selfClosing ? 0 : 1));
    if (!tag.selfClosing) depth += 1;
  }
  const last = tags[tags.length - 1];
  if (last !== undefined) emit(last.stop, text.length, depth);
  return found;
}

function isWord(text) {
  if (!/[A-Za-z]/u.test(text) || !SENTENCE.test(text) || /[{}<>]/u.test(text) || /^wordFor\(/u.test(text)) return false;
  return !/(?:===|!==|=>|\breturn\b|\bconst\b|\bcase\b)/u.test(text);
}

/// Every word the source states where React renders one: a text node, or the value of an attribute that carries one.
export function sitesOf(text) {
  const tags = tagsOf(text);
  const found = [];
  for (const tag of tags) {
    if (tag.closing) continue;
    const opened = text.slice(tag.start, tag.stop);
    if (SCRIPTED.test(opened)) continue;
    for (const attribute of opened.matchAll(ATTRIBUTE)) {
      if (!CARRIED_ATTRIBUTE.test(attribute[1])) continue;
      const value = attribute[2].slice(1, -1);
      if (!isWord(value)) continue;
      const at = tag.start + attribute.index + attribute[0].indexOf(attribute[2]) + 1;
      found.push({ start: at, end: at + value.length, value, key: keyOf(value), attribute: true });
    }
  }
  for (const run of textRuns(text, tags)) {
    const held = text.slice(run.start, run.end);
    const plain = held.trim();
    if (!isWord(plain)) continue;
    const at = run.start + held.indexOf(plain);
    found.push({ start: at, end: at + plain.length, value: plain, key: keyOf(plain), attribute: false });
  }
  return found.sort((one, other) => one.start - other.start);
}

/// Whether the text holds no word React renders, so a body this repository writes stands translated by what it states.
export function holdsNoWord(text) {
  return sitesOf(text).length === 0;
}

/// The text with every word it renders replaced by the key the table states it under. A word the table states nowhere
/// is left as it stands and reported, so no page lands a translated word over one the table never named.
export function translated(text, table) {
  const sites = sitesOf(text);
  let out = '';
  let last = 0;
  const missing = [];
  for (const site of sites) {
    out += text.slice(last, site.start);
    if (typeof table[site.key] === 'string') out += `{wordFor('${site.key}')}`;
    else {
      missing.push(site);
      out += site.value;
    }
    last = site.end;
  }
  return { text: out + text.slice(last), missing, sites };
}
