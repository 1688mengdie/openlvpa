import { existsSync, readFileSync } from 'node:fs';

export const LOCATED_KINDS = Object.freeze([
  'rs-fn', 'rs-type', 'rs-field', 'rs-variant', 'rs-call', 'rs-use',
  'toml-key', 'ts-fn', 'ts-type', 'ts-const', 'ts-use', 'json-key', 'jsx-element', 'unit-member',
  'path', 'filename',
]);

/// The kinds whose unit stands inside another named unit rather than as a whole unit of its own: the name is the
/// identifier the member carries, `host` the unit it stands in, and `through` how far the member reaches from the line
/// it stands on 鈥?the identifier it runs through, the unit it runs to the head of, or END.
export const MEMBER_KINDS = Object.freeze(['unit-member']);

/// The `through` a member states when it runs to the end of the unit it stands in.
export const END = '#end';

/// The name a unit stands under: a bare identifier, which is what every kind but a member carries.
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

export function assertKind(name, kind) {
  if (!LOCATED_KINDS.includes(kind)) {
    throw new Error(`\`${kind}\` states no kind of a named unit a text is read at, and the kinds are ${LOCATED_KINDS.join(', ')}`);
  }
  if (typeof name !== 'string' || name === '') {
    throw new Error(`${JSON.stringify(name)} states no name, and a unit this repository lands is named and not spelled`);
  }
  if (kind === 'jsx-element' && !NAME.test(name)) {
    throw new Error(`${JSON.stringify(name)} states no element name, and an element this repository lands is named`);
  }
  if (MEMBER_KINDS.includes(kind)) return;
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
    if (character === '/' && text[at + 1] === '/' && marked[at - 1] !== 2) {
      const stop = text.indexOf('\n', at);
      const end = stop === -1 ? text.length : stop;
      for (let scan = at; scan < end; scan += 1) marked[scan] = 1;
      at = end - 1;
      continue;
    }
    if (character === '/' && text[at + 1] === '*') {
      while (at < text.length && !(text[at] === '*' && text[at + 1] === '/')) marked[at++] = 1;
      marked[at] = 1;
      marked[at + 1] = 1;
      at += 1;
      continue;
    }
    if (character === "'" && /^'[A-Za-z_]/u.test(text.slice(at, at + 2)) && marked[at - 1] !== 2 && text[at - 1] !== "'") {
      const stop = text.indexOf("'", at + 1);
      if (stop !== -1 && !/[\r\n]/u.test(text.slice(at, stop))) {
        for (let scan = at; scan <= stop; scan += 1) marked[scan] = 1;
        at = stop;
        continue;
      }
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      continue;
    }
    if (CLOSING.has(character) || OPENING.has(character)) marked[at] = 2;
  }
  return marked;
}

/// The block whose opens is `from`, its braces counted from the text itself: the one opened at `from`, so the search
/// starts on the character the caller states as the opening.
export function blockAt(text, from) {
  if (!OPENING.has(text[from])) return null;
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
    if (holds.length === 0) return { opens: from, closes: at };
  }
  return null;
}

function unitSpan(text, at, bound) {
  const bare = bodyBrace(text, at);
  const opened = bare !== -1 && bound ? deeperBrace(text, at) : bare;
  const brace = opened === -1 ? bare : opened;
  if (brace !== -1) {
    const block = blockAt(text, brace);
    return block === null ? text.length : block.closes + 1;
  }
  const stop = [text.indexOf(';', at), text.indexOf('\n', at)].filter((one) => one !== -1).sort((one, two) => one - two)[0];
  return stop === undefined ? text.length : stop + 1;
}

/// The brace that opens the body of the unit whose head starts at `at`: the one standing outside every parameter list,
/// so a type a parameter states in braces is no body of the unit.
function bodyBrace(text, at) {
  let scan = at;
  while (scan < text.length) {
    const character = text[scan];
    if (character === '(' || character === '[') {
      const block = blockAt(text, scan);
      if (block === null) return -1;
      scan = block.closes + 1;
      continue;
    }
    if (character === '{') return scan;
    if (character === ';') return -1;
    scan += 1;
  }
  return -1;
}

/// The brace a `const` states as its first value: the one that opens after the annotation the name carries, which a
/// `const` of a table or an array type states in braces of its own.
function deeperBrace(text, at) {
  let scan = at;
  while (scan < text.length) {
    const character = text[scan];
    if (character === '(' || character === '[') {
      const block = blockAt(text, scan);
      if (block === null) return -1;
      scan = block.closes + 1;
      continue;
    }
    if (character === '=') break;
    if (character === '{') {
      const block = blockAt(text, scan);
      if (block === null) return -1;
      scan = block.closes + 1;
      continue;
    }
    if (character === ';') return -1;
    scan += 1;
  }
  return bodyBrace(text, scan);
}

function tsUnits(text, name, kind) {
  const found = [];
  for (const lead of text.matchAll(TS_LEAD)) {
    const head = lead[0];
    const at = lead.index + head.length;
    if (kind === 'ts-const' && !/^[ \t]*(?:export[ \t]+)?const[ \t]+/u.test(head.replace(/^\n/u, ''))) continue;
    const named = text.slice(at).match(/^[A-Za-z_$][A-Za-z0-9_$]*/u);
    if (named === null || named[0] !== name) continue;
    const end = unitEnd(text, at, /\b(?:const|let|var)[ \t]+$/u.test(head));
    if (end === -1) continue;
    found.push({ start: at, end });
  }
  return found;
}

/// Where the unit whose head starts at `at` stops: the unit's whole statement, so a declaration that writes a unit back
/// takes away the terminator the source stated with it.
function unitEnd(text, at, belowBare = false) {
  const span = unitSpan(text, at, belowBare);
  const rest = text.slice(span, span + 1);
  return rest === ';' ? span + 1 : span;
}

/// A Rust item's head states no terminator, so a head run into the statement above it is no head this text opens. A head
/// whose lead states its own line stands on that line, so nothing above it states a statement it runs into.
function opensAt(text, at, lead) {
  if (/^(?:pub(?:\([^)]*\))?[ \t]+)?(?:async[ \t]+)?(?:unsafe[ \t]+)?(?:struct|enum|trait|type|use|fn|const|static|mod|impl)[ \t]+$/u.test(lead.replace(/^\n[ \t]*/u, ''))) return true;
  const before = text.slice(text.lastIndexOf('\n', at - 1) + 1, at);
  if (/^[ \t]*$/u.test(before)) return true;
  const above = text.slice(0, text.lastIndexOf('\n', at - 1) + 1).split('\n').filter((one) => one.trim() !== '').pop();
  return /[;{}]$/u.test((above ?? '').trimEnd());
}

function rsUnits(text, name, kind = 'any') {
  const found = [];
  const scoped = name.includes('::');
  const [owner, held] = scoped ? name.split('::') : [null, name];
  if (scoped) {
    const impls = /(?:^|\n)[ \t]*impl(?:<[^>]*>)?[ \t]+(?:[A-Za-z_][A-Za-z0-9_:<>, ]*[ \t]+for[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)(?:<[^>]*>)?[ \t]*\{/gu;
    for (const one of text.matchAll(impls)) {
      if (one[1] !== owner) continue;
      const block = blockAt(text, one.index + one[0].length - 1);
      if (block === null) continue;
      for (const inner of rsUnits(text.slice(block.opens, block.closes + 1), held, kind)) {
        found.push({ start: inner.start + block.opens, end: inner.end + block.opens });
      }
    }
    return [...new Map(found.map((one) => [`${one.start}:${one.end}`, one])).values()];
  }
  const head = new RegExp(`(?:^|\\n)[ \\t]*(?:pub(?:\\([^)]*\\))?[ \\t]+)?(?:async[ \\t]+)?(?:unsafe[ \\t]+)?(?:${RS_HEADS[kind] ?? RS_HEADS.any})[ \\t]+`, 'gu');
  for (const lead of text.matchAll(head)) {
    const line = lead[0].slice(lead[0].lastIndexOf('\n') + 1);
    const at = lead.index + lead[0].length;
    const named = text.slice(at).match(/^[A-Za-z_][A-Za-z0-9_]*/u);
    if (named === null || named[0] !== held) continue;
    if (!opensAt(text, at, lead[0])) continue;
    found.push({ start: at, end: unitSpan(text, at) });
  }
  return found;
}

/// The words a Rust item opens with, by the kind a declaration names: a type stands as a struct, an enum, a trait or
/// a type alias, a function as a fn, and neither reads the other's head.
export const RS_HEADS = Object.freeze({
  'rs-type': 'struct|enum|trait|type',
  'rs-fn': 'fn|const|static|mod',
  any: 'fn|struct|enum|trait|mod|const|static|type|impl',
});

function rsFields(text, name, host) {
  const found = [];
  const bodies = host === undefined ? [{ start: 0, end: text.length }] : rsUnits(text, host);
  for (const body of bodies) {
    const inner = text.slice(body.start, body.end);
    const lines = inner.split('\n');
    let at = 0;
    for (let row = 0; row < lines.length; row += 1) {
      const named = lines[row].match(/^[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*:/u);
      if (named === null || named[1] !== name) {
        at += lines[row].length + 1;
        continue;
      }
      let first = row;
      while (first > 0 && /^\s*#\[/u.test(lines[first - 1])) first -= 1;
      const start = body.start + lines.slice(0, first).reduce((sum, line) => sum + line.length + 1, 0);
      found.push({ start, end: body.start + at + lines[row].length });
      at += lines[row].length + 1;
    }
  }
  return found;
}

/// The statement a module writes to introduce a name: the binding it states is the name, and the range is the whole
/// statement, so a seam takes its place and every name the statement introduces with it. A Rust source states its
/// bindings as `use`, a TypeScript source as `import` or `export`, and neither reads the other's statement.
function useStatements(text, name, file) {
  const found = [];
  const head = rustFile(file) ? /(?:^|\n)[ \t]*(?:pub[ \t]+)?use[ \t]+/gu : /(?:^|\n)[ \t]*(?:import|export)[ \t]+/gu;
  for (const lead of text.matchAll(head)) {
    const at = lead.index + lead[0].length;
    if (rustFile(file)) {
      const stop = text.indexOf(';', at);
      if (stop === -1) continue;
      const stated = text.slice(at, stop);
      if (!new RegExp(`(?:^|[^A-Za-z0-9_$])${escape(name)}(?:$|[^A-Za-z0-9_$])`, 'u').test(stated)) continue;
      found.push({ start: at, end: stop });
      continue;
    }
    const stated = text.slice(at, lineEndOutsideGroups(text, at));
    if (!new RegExp(`(?:^|[^A-Za-z0-9_$])${escape(name)}(?:$|[^A-Za-z0-9_$])`, 'u').test(stated)) continue;
    const opens = stated.indexOf('{');
    const closes = stated.lastIndexOf('}');
    const start = opens !== -1 && closes > opens ? at + opens : at;
    found.push({ start, end: at + (closes > opens ? closes + 1 : stated.length) });
  }
  return found;
}

/// Where the line `at` stands on stops: the position of the newline that closes it, or the end of the text.
function lineEnd(text, at) {
  const stop = text.indexOf('\n', at);
  return stop === -1 ? text.length : stop;
}

/// Where the line `at` stands on stops counting nothing it holds: an arrow function of a member's line stands on that
/// line and opens a block of its own, so a head the member's line carries is no head the next unit opens.
export function lineEndOutsideGroups(text, at) {
  const stop = lineEnd(text, at);
  const inner = text.slice(at, stop);
  let depth = 0;
  for (let scan = 0; scan < inner.length; scan += 1) {
    const character = inner[scan];
    if (character === '(' || character === '[' || character === '{') depth += 1;
    if (character === ')' || character === ']' || character === '}') depth -= 1;
    if (depth === 0 && (character === '=' || character === ':')) return at + scan;
  }
  return stop;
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

export function stateAt(source, name, kind, host, file, through) {
  assertKind(name, kind);
  if (typeof source !== 'string') {
    throw new Error('a unit this repository lands is read off the text of a source, and no text stands here');
  }
  switch (kind) {
    case 'rs-fn':
    case 'rs-type':
    case 'rs-call':
    case 'rs-variant':
      return rsUnits(source, name, kind);
    case 'rs-use':
      return useStatements(source, name, file);
    case 'ts-use':
      if (rustFile(file)) return [];
      return useStatements(source, name, file);
    case 'rs-field':
      return rsFields(source, name, host);
    case 'ts-fn':
    case 'ts-type':
    case 'ts-const':
      return tsUnits(source, name, kind);
    case 'toml-key':
      return tomlRows(source, name);
    case 'json-key':
      return jsonSpans(source);
    case 'jsx-element':
      return [...source.matchAll(new RegExp(`<(/?)${name}(?=[\\s/>])`, 'gu'))].map((row) => ({ start: row.index, end: row.index + row[0].length }));
    case 'unit-member':
      return membersIn(source, host, name, file, through);
    case 'path':
    case 'filename':
      return [];
    default:
      throw new Error(`\`${kind}\` states a unit this repository lands at no text`);
  }
}

/// The keys of a JSON text, each with the value it states: a member is a key and the value under it, so the range reaches
/// from the key to where its value ends.
function jsonSpans(source) {
  const spans = [];
  for (const row of source.matchAll(/"[^"]*"\s*:/gu)) {
    const start = row.index;
    let at = row.index + row[0].length;
    while (at < source.length && /\s/u.test(source[at])) at += 1;
    spans.push({ start, end: jsonValueEnd(source, at) });
  }
  return spans;
}

function jsonValueEnd(source, at) {
  const opening = source[at];
  if (opening === '{' || opening === '[') {
    const block = blockAt(source, at);
    return block === null ? at : block.closes + 1;
  }
  if (opening === '"') {
    let scan = at + 1;
    while (scan < source.length && source[scan] !== '"') scan += source[scan] === '\\' ? 2 : 1;
    return scan + 1;
  }
  let scan = at;
  while (scan < source.length && !/[,\]}\n]/u.test(source[scan])) scan += 1;
  return scan;
}

/// A member stands once inside the unit it belongs to, so the range is the member alone and the text a seam states takes
/// the member's place and not the unit's.
function membersIn(text, host, name, file, through) {
  if (typeof host !== 'string' || host === '') {
    throw new Error(`\`${name}\` stands inside another unit, and a declaration naming it states that unit`);
  }
  const owners = [...new Map(hostUnits(text, host, file).map((one) => [`${one.start}:${one.end}`, one])).values()];
  const found = [];
  for (const owner of owners.length === 1 ? owners : innermost(owners)) {
    const inner = text.slice(owner.start, owner.end);
    const hits = readings(inner, name);
    for (let index = 0; index < hits.length; index += 1) {
      const at = hits[index];
      const start = inner.lastIndexOf('\n', at.start - 1) + 1;
      const end = lastLineOf(inner, at.end, through);
      if (end === -1) continue;
      const next = hits[index + 1];
      if (next !== undefined && next.start < end) continue;
      found.push({ start: owner.start + start, end: owner.start + end });
    }
  }
  return found;
}

/// The units that stand in no other unit of the same set: a `mod` carries the file's own items and an item of it carries
/// the fields inside it, so a member read off a unit standing inside another reads once, off the one that stands outer.
function innermost(owned) {
  const unique = [...new Map(owned.map((one) => [`${one.start}:${one.end}`, one])).values()];
  return unique.filter((one) => !unique.some((other) => other.start <= one.start && one.end <= other.end && other.start !== one.start));
}

/// Where the lines a member spans stop: `through` names an identifier the member runs through, a unit the member runs
/// to the head of, or END when it runs to the end of the unit it stands in.
function lastLineOf(inner, from, through) {
  if (through === undefined) return inner.indexOf('\n', from) === -1 ? inner.length : inner.indexOf('\n', from);
  if (through === END) return inner.length;
  if (typeof through !== 'string' || through === '') {
    throw new Error(`${JSON.stringify(through)} states no line a member stops at, and a member runs to a name`);
  }
  const stop = stopOf(inner, from, through);
  if (stop === undefined) return -1;
  const lineEnd = inner.indexOf('\n', stop.end);
  return lineEnd === -1 ? inner.length : lineEnd;
}

/// The nearest name `through` states at or below `from`: a unit the text opens under that name, or a field the text
/// declares under it, which is a name ending in a colon on its own line.
function stopOf(inner, from, through) {
  const here = unitHeads(inner, through).concat(fieldHeads(inner, through));
  return here.filter((one) => one.start >= from).sort((one, other) => one.start - other.start)[0];
}

function fieldHeads(text, name) {
  if (!NAME.test(name)) {
    throw new Error(`${JSON.stringify(name)} states no unit a member stops at, and a member runs to a unit or a field name`);
  }
  const found = [];
  const lead = new RegExp(`(?:^|\\n)[ \\t]*(?:pub(?:\\([^)]*\\))?[ \\t]+)?${escape(name)}[ \\t]*[:=]`, 'gu');
  for (const one of text.matchAll(lead)) {
    const at = one.index + one[0].length - 1 - name.length;
    found.push({ start: at, end: at + name.length });
  }
  return found;
}

export function hostUnits(text, host, file) {
  const rust = file === undefined ? (rsUnits(text, host).length > 0 ? true : tsUnits(text, host).length === 0) : rustFile(file);
  return rust ? scopesIn(text, host, rsUnits) : scopesIn(text, host, tsUnits);
}

/// The units a member stands in, by the kind of source the file is: the item the name states, the type of that name, and
/// the `mod` of that name, whose body is the area of the file it stands in — through it the file's own items are the
/// members the host carries.
function scopesIn(text, host, unitsOf) {
  const held = [...unitsOf(text, host), ...unitsOf(text, host, 'rs-type')];
  for (const module of unitsOf(text, host, 'rs-fn')) {
    if (!/^[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?(?:export[ \t]+)?(?:mod|namespace)[ \t]+$/u.test(text.slice(text.lastIndexOf('\n', module.start) + 1, module.start))) continue;
    const brace = bodyBrace(text, module.start);
    const block = brace === -1 ? null : blockAt(text, brace);
    if (block !== null) held.push({ start: block.opens, end: block.closes + 1 });
  }
  return held;
}

function rustFile(file) {
  return typeof file === 'string' && /\.(?:rs|toml)$/u.test(file);
}

function readings(text, name) {
  if (!NAME.test(name) && !/^[\w.$]+::[\w$]+$/u.test(name)) {
    throw new Error(`${JSON.stringify(name)} states no unit a source carries by name, and a member this repository lands is named`);
  }
  if (!NAME.test(name)) {
    const owner = name.slice(0, name.indexOf('::'));
    const held = name.slice(name.indexOf('::') + 2);
    return readings(text, held).filter((one) => {
      const head = text.lastIndexOf('\n', one.start) + 1;
      return new RegExp(`(?:^|[^A-Za-z0-9_$])${escape(owner)}\\s*::\\s*$`, 'u').test(text.slice(head, one.start));
    });
  }
  const found = [];
  const lead = new RegExp(`(?:^|[^A-Za-z0-9_$])${escape(name)}(?:$|[^A-Za-z0-9_$])`, 'gu');
  for (const one of text.matchAll(lead)) {
    const at = one.index + one[0].indexOf(name);
    found.push({ start: at, end: at + name.length });
  }
  return found;
}

/// The head of a unit the text states under `name`: a declaration line, so a member runs to the line the next unit
/// of the same kind opens on rather than to the type the line spells.
function unitHeads(text, name) {
  if (!NAME.test(name)) {
    throw new Error(`${JSON.stringify(name)} states no unit a member stops at, and a member runs to the head of a unit`);
  }
  const found = [];
  for (const kind of Object.keys(RS_HEADS)) {
    for (const one of rsUnits(text, name, kind)) found.push({ start: one.start, end: one.start + name.length });
  }
  for (const one of tsUnits(text, name)) found.push({ start: one.start, end: one.start + name.length });
  return found.sort((one, other) => one.start - other.start);
}

export function onlyOne(source, name, kind, where, host, file, through) {
  const held = stateAt(source, name, kind, host, file, through);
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

/// The body of one unit a seed file carries under its own name: a member stands inside the unit it belongs to and every
/// other unit stands whole, so a seed file states the unit it lands and never the source around it.
export function seedUnitText(text, name, kind, file, through, host) {
  const site = onlyOne(text, name, kind, file, MEMBER_KINDS.includes(kind) ? host : undefined, file, through);
  return text.slice(site.start, site.end);
}

/// The text a declaration lays: every anchor reads one named unit, a member standing inside the unit it belongs to and
/// every other unit a whole. `writes` states that unit as `{ name, kind }` or `{ file }` when the seed file is the
/// whole of it. A unit standing nowhere, standing twice, or standing as another kind stops the landing rather than
/// passing over it.
export function applyAnchors(entry, source, where, find) {
  const sites = [];
  if (Array.isArray(entry.removes)) {
    for (const removal of entry.removes) {
      sites.push({ ...find(removal.writes, source, removal.name, removal.kind, `${where} (${entry.file})`, removal.host, entry.file, undefined), written: '' });
    }
  }
  for (const anchor of entry.anchors ?? []) {
    sites.push({ ...find(anchor.writes, source, anchor.name, anchor.kind, `${where} (${entry.file})`, anchor.host, anchor.file ?? entry.file, anchor.through), written: '' });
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
    const body = site.written ?? source.slice(site.start, site.end);
    out += source.slice(last, site.start) + body;
    last = site.end;
  }
  return insertHeads(out + source.slice(last), headsOf(entry, source));
}

/// The lines a declaration states the file itself opens with: each stands among the file's own imports and takes no
/// unit of it, so a name a landed body reads is bound once where the file binds its other names.
function headsOf(entry, source) {
  if (entry.head !== undefined) return entry.head;
  const bound = new Set(importNames(source));
  return (entry.heads ?? []).filter((one) => one.split(',').map((name) => name.trim()).some((name) => name !== '' && !bound.has(name)));
}

/// Where a file's own imports stop: the line end of the last statement the file opens with, so a line added here stands
/// among them, and a file that opens with none takes it on its first line.
function insertHeads(text, heads) {
  if (!Array.isArray(heads)) return text;
  const added = heads.filter((one) => typeof one === 'string' && one !== '').join('\n');
  if (added === '') return text;
  const run = importsOf(text);
  return run === null ? `${added}\n${text}` : `${text.slice(0, run)}\n${added}${text.slice(run)}`;
}

function importsOf(text) {
  let at = 0;
  let end = null;
  for (const row of text.matchAll(OPENING_IMPORT)) {
    if (!/^[\s;]*$/u.test(text.slice(at, row.index))) break;
    const stop = text.indexOf('\n', row.index + row[0].length);
    end = stop === -1 ? text.length : stop;
    at = end;
  }
  return end;
}

function importNames(text) {
  const whole = text.slice(0, importsOf(text) ?? 0);
  const held = [];
  for (const one of whole.matchAll(/\{[^}]*\}/gu)) {
    for (const name of one[0].slice(1, -1).split(',')) {
      const bare = name.trim().split(/\s+as\s+/u).pop().replace(/^type\s+/u, '').trim();
      if (bare !== '') held.push(bare);
    }
  }
  for (const one of whole.matchAll(/(?:^|\n)[ \t]*import[ \t]+([A-Za-z_$][\w$]*)[ \t]*,/gu)) held.push(one[1]);
  return held;
}

const OPENING_IMPORT = /(?:^|\n)[ \t]*import[ \t]+[^\n]*/gu;