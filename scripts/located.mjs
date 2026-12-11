import { readFileSync } from 'node:fs';

/// What a declaration names in a source it lands a unit of: the kind of unit it states, and the name that unit carries. A
/// name is an identifier a source carries as a name, never a spelling of the text around it.
export const LOCATED_KINDS = Object.freeze(['rs-item', 'ts-item', 'toml-key']);

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/u;

const TOML_KEY = /^(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)$/u;

const TOML_KEY = /^(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)$/u;export class MissingUnit extends Error {
  constructor(message) {
    super(message);
    this.name = 'MissingUnit';
  }
}

/// The bracket a source opens, the one that closes it, and what a pair closing over nothing but brackets of its own is: a
/// list and a body state a unit of their own, a parameter list states none.
const OPEN = new Map([
  ['(', { close: ')', whole: false }],
  ['[', { close: ']', whole: true }],
  ['{', { close: '}', whole: true }],
]);

const CLOSING = new Map([...OPEN].map(([opens, held]) => [held.close, opens]));

export function assertKind(name, kind) {
  if (!LOCATED_KINDS.includes(kind)) {
    throw new Error(`\`${kind}\` states no kind of a unit a text is read at, and the kinds are ${LOCATED_KINDS.join(', ')}`);
  }
  if (typeof name !== 'string' || name === '') {
    throw new Error(`${JSON.stringify(name)} states no name, and a unit this repository lands is named and not spelled`);
  }
  if (kind === 'toml-key') {
    if (!TOML_KEY.test(name)) {
      throw new Error(`${JSON.stringify(name)} states no TOML key, and a key here stands as the key a card states`);
    }
    return;
  }
  if (!NAME.test(name)) {
    throw new Error(`${JSON.stringify(name)} states no name, and a unit this repository lands is named and not spelled`);
  }
}

/// The spans the units of a source state, read in one walk of the text: a quoted text, a comment, and a delimited `'a`
/// label are not brackets it counts, and the head of a unit is read against the brackets opened since its last stop.
function unitsOf(text) {
  const found = [];
  const stack = [];
  let head = 0;
  let quote = null;
  let at = 0;
  while (at < text.length) {
    const character = text[at];
    if (quote !== null) {
      if (character === '\\') {
        at += 2;
        continue;
      }
      if (character === quote) quote = null;
      at += 1;
      continue;
    }
    if (character === '/' && text[at + 1] === '/') {
      const stop = text.indexOf('\n', at);
      at = stop === -1 ? text.length : stop;
      continue;
    }
    if (character === '/' && text[at + 1] === '*') {
      const stop = text.indexOf('*/', at + 2);
      at = stop === -1 ? text.length : stop + 2;
      continue;
    }
    if (character === "'" && /^'[A-Za-z_]/u.test(text.slice(at, at + 2)) && text[at - 1] !== "'") {
      const stop = text.indexOf("'", at + 1);
      if (stop !== -1 && !/[\r\n]/u.test(text.slice(at, stop))) {
        at = stop + 1;
        continue;
      }
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      at += 1;
      continue;
    }
    if (OPEN.has(character)) {
      if (stack.length === 0) head = at;
      stack.push({ opens: character, at });
      at += 1;
      continue;
    }
    if (!CLOSING.has(character)) {
      at += 1;
      continue;
    }
    const opened = stack.pop();
    if (opened === undefined || opened.opens !== CLOSING.get(character)) {
      throw new Error(
        `a source closing the \`${character}\` of offset ${at} states no unit this repository lands, and no unit stands in a source whose brackets close in another order`,
      );
    }
    found.push({ start: spanStartOf(text, head, opened, at), end: at + 1 });
    head = character === ';' ? at + 1 : head;
    at += 1;
  }
  if (stack.length !== 0) {
    const open = stack[stack.length - 1];
    throw new Error(
      `a source opening the \`${open.opens}\` of offset ${open.at} closes none, and no unit stands in a source whose brackets stay open`,
    );
  }
  return found;
}

/// Where the unit a closing bracket states begins: the bracket that closed outermost, unless it closed over nothing but
/// brackets of its own — then the unit is a bare list or a bare body, and it begins where its head began.
function spanStartOf(text, head, opened, close) {
  const inner = text.slice(opened.at + 1, close).trim();
  const overNothing = inner === '' || OPEN.has(inner[0]);
  return overNothing && OPEN.get(opened.opens).whole ? head : opened.at;
}

/// The name a Rust item states, read off the word its head opens with: a head states the name after its word, and an
/// `impl` and a `use` state no name of their own.
function rsItemName(head) {
  const named = /^(?:pub(?:\([^)]*\))?[ \t]+)?(?:default[ \t]+)?(?:const[ \t]+)?(?:async[ \t]+)?(?:unsafe[ \t]+)?(?:extern[ \t]+"[^"]*"[ \t]+)?(?:static|const|fn|mod|struct|enum|union|trait|type)[ \t]+([A-Za-z_][A-Za-z0-9_]*)/u.exec(head);
  return named === null ? null : named[1];
}

function tsItemName(head) {
  const held = /^(?:export[ \t]+)?(?:default[ \t]+)?(?:declare[ \t]+)?(?:async[ \t]+)?(?:function[ \t]*\*?|const|let|var|type|interface|enum|class|abstract[ \t]+class)[ \t]+([A-Za-z_$][A-Za-z0-9_$]*)/u.exec(head);
  return held === null ? null : held[1];
}

function named(text, kind) {
  if (kind === 'rs-item') return rsItemName;
  if (kind === 'ts-item') return tsItemName;
  throw new Error(`\`${kind}\` states no unit a source states by a name`);
}

function lineOf(text, at) {
  let line = 0;
  for (let scan = 0; scan < at && scan < text.length; scan += 1) if (text[scan] === '\n') line += 1;
  return line + 1;
}

function headOf(text, start) {
  return text.slice(start, start + 320).split('\n')[0].trim();
}

/// Where a named unit of a source stands: every span the source states that carries the name as a unit of that kind.
export function stateAt(source, name, kind) {
  assertKind(name, kind);
  if (typeof source !== 'string') {
    throw new Error('a unit this repository lands is read off the text of a source, and no text stands here');
  }
  if (kind === 'toml-key') return tomlRows(source, name);
  const states = named(source, kind);
  return unitsOf(source)
    .filter((span) => states(headOf(source, span.start)) === name)
    .map(({ start, end }) => ({ start, end }));
}

/// A row of a TOML card, whole: the key and the value it states over every line it stands on, so a key of a card lands once.
function tomlRows(text, name) {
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
  const depth = (one) =>
    ((one.match(/[[{]/gu) ?? []).length) - ((one.match(/[\]}]/gu) ?? []).length);
  const first = lines[line].endsWith('\r') ? lines[line].slice(0, -1) : lines[line];
  let held = depth(first);
  let last = line;
  while (held > 0 && last + 1 < lines.length) {
    last += 1;
    const here = lines[last].endsWith('\r') ? lines[last].slice(0, -1) : lines[last];
    held += depth(here);
  }
  return { first: line, last };
}

export function onlyOne(source, name, kind, where) {
  const held = stateAt(source, name, kind);
  if (held.length === 1) return held[0];
  if (held.length === 0) {
    throw new MissingUnit(`${where} stands and carries no \`${kind}\` named \`${name}\`, and a unit this repository lands stands there once`);
  }
  throw new MissingUnit(
    `${where} carries \`${kind}\` \`${name}\` ${held.length} times (first at line ${lineOf(source, held[0].start)}), and a unit this repository lands stands there once`,
  );
}

export function seedText(seed) {
  return readFileSync(seed, 'utf8').split('\r\n').join('\n');
}

/// The body of one unit a seed file carries under its own name: a seed file states the unit it lands, and never the source
/// around it.
export function seedUnitText(text, name, kind, file) {
  const site = onlyOne(text, name, kind, file);
  return text.slice(site.start, site.end);
}

/// The text a declaration lays: every site reads one named unit, and each site is written in place of the span the source
/// states it over. A unit standing nowhere, standing twice, or standing as another kind stops the landing rather than
/// passing over it, and so does a site that closes over another.
export function applyAnchors(entry, source, where, find) {
  const sites = [];
  for (const anchor of entry.anchors ?? []) {
    sites.push(find(anchor.writes, source, anchor.name, anchor.kind, `${where} (${entry.file})`, entry.file));
  }
  sites.sort((one, two) => one.start - two.start);
  for (let at = 1; at < sites.length; at += 1) {
    if (sites[at].start < sites[at - 1].end) {
      throw new Error(
        `${where} names two units of ${entry.file} that stand over one another, and a file of it lands on one reading of each unit it names`,
      );
    }
  }
  let out = '';
  let last = 0;
  for (const site of sites) {
    out += source.slice(last, site.start) + site.written;
    last = site.end;
  }
  return out + source.slice(last);
}
