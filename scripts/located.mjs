import { existsSync, readFileSync } from 'node:fs';

export const LOCATED_KINDS = Object.freeze([
  'rs-fn', 'rs-type', 'rs-field', 'rs-variant', 'rs-call',
  'toml-key', 'ts-fn', 'ts-type', 'json-key', 'jsx-element', 'scalar',
  'path', 'filename',
]);

/// The kinds whose unit is a piece of text a document states rather than a unit a parser names: a scalar stands once in
/// the file it is written in, so a declaration states the place and the text that takes it.
export const SCALAR_KINDS = Object.freeze(['jsx-element', 'scalar']);

const NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/u;

const TOML_KEY = /^(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)$/u;

const TS_LEAD = /(?:^|\n)[ \t]*(?:export[ \t]+)?(?:default[ \t]+)?(?:async[ \t]+)?(?:function[ \t]*\*?|const|let|var|type|interface|enum|class)[ \t]+/gu;

const OPENING = new Map([['(', ')'], ['[', ']'], ['{', '}']]);

const CLOSING = new Map([...OPENING].map(([opens, closes]) => [closes, opens]));

export class MissingUnit extends Error {
  constructor(message) {
    super(message);
    this.name = 'MissingUnit';
  }
}

function assertKind(name, kind) {
  if (!LOCATED_KINDS.includes(kind)) {
    throw new Error(`\`${kind}\` states no kind of a named unit a text is read at, and the kinds are ${LOCATED_KINDS.join(', ')}`);
  }
  if (typeof name !== 'string' || name === '') {
    throw new Error(`${JSON.stringify(name)} states no name, and a unit this repository lands is named and not spelled`);
  }
  if (SCALAR_KINDS.includes(kind)) {
    if (kind === 'jsx-element' && !NAME.test(name)) {
      throw new Error(`${JSON.stringify(name)} states no element name, and an element this repository lands is named`);
    }
    return;
  }
  for (const part of name.split('::')) {
    if (!NAME.test(part)) {
      throw new Error(`${JSON.stringify(name)} states no name, and a unit this repository lands is named and not spelled`);
    }
  }
}

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function codeOffsets(text) {
  const marked = new Uint8Array(text.length);
  let quote = null;
  for (let at = 0; at < text.length; at += 1) {
    const character = text[at];
    if (quote !== null) {
      marked[at] = 1;
      if (character === '\\') {
        marked[at + 1] = 1;
        at += 1;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === '/' && text[at + 1] === '/') {
      while (at < text.length && text[at] !== '\n') marked[at++] = 1;
      continue;
    }
    if (character === '/' && text[at + 1] === '*') {
      while (at < text.length && !(text[at] === '*' && text[at + 1] === '/')) marked[at++] = 1;
      marked[at] = 1;
      marked[at + 1] = 1;
      at += 1;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      continue;
    }
    if (CLOSING.has(character) || OPENING.has(character)) marked[at] = 2;
  }
  return marked;
}

export function blockAt(text, from) {
  const marked = codeOffsets(text);
  const holds = [];
  for (let at = from; at < text.length; at += 1) {
    if (marked[at] !== 2) continue;
    const character = text[at];
    if (OPENING.has(character)) {
      holds.push(character);
      continue;
    }
    if (holds.length === 0 || OPENING.get(holds[holds.length - 1]) !== character) continue;
    holds.pop();
    if (holds.length === 0) return { opens: at, closes: at };
  }
  return null;
}

function unitSpan(text, at) {
  const head = text.slice(at);
  const opens = head.search(/[({[]/u);
  const semicolon = head.search(/;/u);
  const newline = head.search(/\n/u);
  if (opens === -1 || (semicolon !== -1 && semicolon < opens) || (newline !== -1 && newline < opens && semicolon === -1)) {
    const stop = [semicolon, newline].filter((one) => one !== -1).sort((one, two) => one - two)[0];
    return at + (stop === undefined ? head.length : stop + 1);
  }
  const block = blockAt(text, at + opens);
  return block === null ? at + head.length : block.closes + 1;
}

function tsUnits(text, name) {
  const found = [];
  for (const lead of text.matchAll(TS_LEAD)) {
    const at = lead.index + lead[0].length;
    const named = text.slice(at).match(/^[A-Za-z_$][A-Za-z0-9_$]*/u);
    if (named === null || named[0] !== name) continue;
    found.push({ start: at, end: unitSpan(text, at) });
  }
  return found;
}

function rsUnits(text, name) {
  const found = [];
  const scoped = name.includes('::');
  const [owner, held] = scoped ? name.split('::') : [null, name];
  if (scoped) {
    const impls = /(?:^|\n)[ \t]*impl(?:<[^>]*>)?[ \t]+(?:[A-Za-z_][A-Za-z0-9_:<>, ]*[ \t]+for[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)(?:<[^>]*>)?[ \t]*\{/gu;
    for (const one of text.matchAll(impls)) {
      if (one[1] !== owner) continue;
      const block = blockAt(text, one.index + one[0].length - 1);
      if (block === null) continue;
      for (const inner of rsUnits(text.slice(block.opens, block.closes + 1), held)) {
        found.push({ start: inner.start + block.opens, end: inner.end + block.opens });
      }
    }
    return found;
  }
  const head = /(?:^|\n)[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?(?:async[ \t]+)?(?:unsafe[ \t]+)?(?:fn|struct|enum|trait|impl|mod|const|static|type)[ \t]+/gu;
  for (const lead of text.matchAll(head)) {
    const at = lead.index + lead[0].length;
    const named = text.slice(at).match(/^[A-Za-z_][A-Za-z0-9_]*/u);
    if (named === null || named[0] !== held) continue;
    found.push({ start: at, end: unitSpan(text, at) });
  }
  return found;
}

function rsFields(text, name) {
  const found = [];
  for (const row of text.matchAll(/(?:^|\n)[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*:/gu)) {
    if (row[1] !== name) continue;
    const at = row.index + row[0].length - 1;
    found.push({ start: at, end: at });
  }
  return found;
}

function tomlRows(text, name) {
  if (!TOML_KEY.test(name)) {
    throw new Error(`${JSON.stringify(name)} states no TOML key, and a key here stands as the key a card states`);
  }
  const bare = /^["']/u.test(name) ? name.slice(1, -1) : name;
  const lines = text.split('\n');
  const offsets = [];
  let at = 0;
  for (const line of lines) {
    offsets.push(at);
    at += line.length + 1;
  }
  const found = [];
  for (let line = 0; line < lines.length; line += 1) {
    const body = lines[line].endsWith('\r') ? lines[line].slice(0, -1) : lines[line];
    if (/^\s*\[/u.test(body)) {
      const head = body.trim().match(/^\[+([^[\]]*)\]+\s*$/u);
      if (head !== null && head[1].trim().split('.').pop() === bare) found.push({ start: offsets[line], end: offsets[line] + body.length });
      continue;
    }
    const row = body.match(/^(\s*)((?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+))\s*=/u);
    if (row === null) continue;
    const stated = /^["']/u.test(row[2]) ? row[2].slice(1, -1) : row[2];
    if (stated !== bare) continue;
    const last = tomlBlock(lines, line).last;
    found.push({ start: offsets[line], end: offsets[last] + (lines[last].endsWith('\r') ? lines[last].length - 1 : lines[last].length) });
  }
  return found;
}

function tomlBlock(lines, line) {
  const first = lines[line].endsWith('\r') ? lines[line].slice(0, -1) : lines[line];
  let depth = (first.match(/[[{]/gu) ?? []).length - (first.match(/[\]}]/gu) ?? []).length;
  let last = line;
  while (depth > 0 && last + 1 < lines.length) {
    last += 1;
    const here = lines[last].endsWith('\r') ? lines[last].slice(0, -1) : lines[last];
    depth += (here.match(/[[{]/gu) ?? []).length - (here.match(/[\]}]/gu) ?? []).length;
  }
  return { first: line, last };
}

function lineOf(text, at) {
  let line = 0;
  for (let scan = 0; scan < at; scan += 1) if (text[scan] === '\n') line += 1;
  return line;
}

export function stateAt(source, name, kind) {
  assertKind(name, kind);
  if (typeof source !== 'string') {
    throw new Error('a unit this repository lands is read off the text of a source, and no text stands here');
  }
  switch (kind) {
    case 'rs-fn':
    case 'rs-type':
    case 'rs-call':
    case 'rs-variant':
      return rsUnits(source, name);
    case 'rs-field':
      return rsFields(source, name);
    case 'ts-fn':
    case 'ts-type':
      return tsUnits(source, name);
    case 'toml-key':
      return tomlRows(source, name);
    case 'json-key':
      return [...source.matchAll(new RegExp(`"${name}"\\s*:`, 'gu'))].map((row) => ({ start: row.index, end: row.index + row[0].length }));
    case 'jsx-element':
      return [...source.matchAll(new RegExp(`<(/?)${name}(?=[\\s/>])`, 'gu'))].map((row) => ({ start: row.index, end: row.index + row[0].length }));
    case 'path':
    case 'filename':
      return [];
    case 'scalar':
      return [...source.matchAll(new RegExp(escape(name), 'gu'))].map((row) => ({ start: row.index, end: row.index + name.length }));
    default:
      throw new Error(`\`${kind}\` states a unit this repository lands at no text`);
  }
}

export function onlyOne(source, name, kind, where) {
  const held = stateAt(source, name, kind);
  if (held.length === 1) return held[0];
  if (held.length === 0) {
    throw new MissingUnit(`${where} stands and carries no \`${kind}\` named \`${name}\`, and a unit this repository lands stands there once`);
  }
  const first = held[0].start;
  throw new MissingUnit(
    `${where} carries \`${kind}\` \`${name}\` ${held.length} times (first at line ${lineOf(source, first) + 1}), and a unit this repository lands stands there once`,
  );
}

export function seedText(seed) {
  if (!existsSync(seed)) {
    throw new Error(`${seed} stands nowhere, and a declaration writes the text it lands off one stated copy`);
  }
  return readFileSync(seed, 'utf8').split('\r\n').join('\n');
}

/// The text a declaration lays: every anchor it states takes the place of the unit it names, and the whole of what lands
/// is the one text those anchors read as. A unit standing nowhere, standing twice, or standing as another kind stops the
/// landing rather than passing over it.
export function applyAnchors(entry, source, where, find) {
  const sites = [];
  for (const anchor of entry.anchors ?? []) {
    sites.push(find(anchor.writes, source, anchor.name, anchor.kind, `${where} (${entry.file})`));
  }
  sites.sort((one, two) => one.start - two.start);
  for (let at = 1; at < sites.length; at += 1) {
    if (sites[at].start < sites[at - 1].end) {
      throw new Error(
        `${where} names two units of ${entry.file} that stand over one another, and a file of it lands on one reading of ` +
          'each unit it names',
      );
    }
  }
  let out = '';
  let last = 0;
  for (const site of sites) {
    out += source.slice(last, site.start);
    out += site.written;
    last = site.end;
  }
  return out + source.slice(last);
}
