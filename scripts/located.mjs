import { existsSync, readFileSync } from 'node:fs';

export const LOCATED_KINDS = Object.freeze([
  'rs-fn', 'rs-type', 'rs-field', 'rs-variant', 'rs-call', 'rs-use',
  'toml-key', 'ts-fn', 'ts-type', 'ts-import', 'ts-const', 'const-item', 'json-key', 'jsx-element', 'unit-member',
  'path', 'filename',
]);

/// The kinds whose unit stands inside another named unit rather than as a whole unit of its own: the name is the
/// identifier the member carries, `host` the unit it stands in, and `through` how far the member reaches from the line
/// it stands on — the identifier it runs through, the unit it runs to the head of, or END.
export const MEMBER_KINDS = Object.freeze(['unit-member']);

/// The `through` a member states when it runs to the end of the unit it stands in.
export const END = '#end';

/// The kinds whose unit is a whole statement a module writes at its top level: the name is the binding the statement
/// introduces and the range is the statement.
const BINDING_KINDS = ['ts-import', 'rs-use', 'const-item'];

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
    if (character === "'" && /^'[A-Za-z_]/u.test(text.slice(at, at + 2))) {
      at += 1;
      while (at < text.length && /[A-Za-z0-9_]/u.test(text[at])) at += 1;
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
  const brace = bodyBrace(text, at);
  if (brace !== -1) {
    const block = blockAt(text, brace);
    return block === null ? at + head.length : block.closes + 1;
  }
  const stop = [head.search(/;/u), head.search(/\n/u)].filter((one) => one !== -1).sort((one, two) => one - two)[0];
  return at + (stop === undefined ? head.length : stop + 1);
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
    if (character === ';' || character === '"') return -1;
    scan += 1;
  }
  return -1;
}

function tsUnits(text, name, kind) {
  const found = [];
  for (const lead of text.matchAll(TS_LEAD)) {
    if (kind === 'ts-const' && !/^[ \t]*(?:export[ \t]+)?const[ \t]+/u.test(lead[0])) continue;
    const at = lead.index + lead[0].length;
    const named = text.slice(at).match(/^[A-Za-z_$][A-Za-z0-9_$]*/u);
    if (named === null || named[0] !== name) continue;
    found.push({ start: at, end: unitSpan(text, at) });
  }
  return found;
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
    const at = lead.index + lead[0].length;
    const named = text.slice(at).match(/^[A-Za-z_][A-Za-z0-9_]*/u);
    if (named === null || named[0] !== held) continue;
    found.push({ start: at, end: unitSpan(text, at) });
  }
  return found;
}

/// The words a Rust item opens with, by the kind a declaration names: a type stands as a struct, an enum, a trait or
/// a type alias, a function as a fn, and neither reads the other's head.
const RS_HEADS = Object.freeze({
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
    case 'rs-field':
      return rsFields(source, name, host);
    case 'ts-fn':
    case 'ts-type':
    case 'ts-const':
      return tsUnits(source, name, kind);
    case 'toml-key':
      return tomlRows(source, name);
    case 'json-key':
      return [...source.matchAll(new RegExp(`"${name}"\\s*:`, 'gu'))].map((row) => ({ start: row.index, end: row.index + row[0].length }));
    case 'jsx-element':
      return [...source.matchAll(new RegExp(`<(/?)${name}(?=[\\s/>])`, 'gu'))].map((row) => ({ start: row.index, end: row.index + row[0].length }));
    case 'unit-member':
      return membersIn(source, host, name, file, through);
    case 'ts-import':
    case 'rs-use':
      return bindingStatements(source, name, kind);
    case 'const-item':
      return constItems(source, name);
    case 'path':
    case 'filename':
      return [];
    default:
      throw new Error(`\`${kind}\` states a unit this repository lands at no text`);
  }
}

/// A statement a module writes to introduce a name: the binding it states is the name, and the range is the whole
/// statement, so a seam takes its place and every name the statement introduces with it.
function bindingStatements(text, name, kind) {
  const lead = kind === 'ts-import' ? /(?:^|\n)[ \t]*import[ \t]/gu : /(?:^|\n)[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?use[ \t]/gu;
  const found = [];
  for (const one of text.matchAll(lead)) {
    const start = one.index === 0 ? 0 : one.index + 1;
    const end = statementEnd(text, start);
    if (end === -1) continue;
    if (!binds(text.slice(start, end), name)) continue;
    found.push({ start, end });
  }
  return found;
}

/// Where the statement opening at `start` ends: the semicolon that closes it, the line that closes it, or the brace
/// block a `use` states, whichever the module writes first.
function statementEnd(text, start) {
  const body = text.slice(start);
  if (/^\s*import\b/u.test(body)) {
    const sourced = body.match(/\bfrom[ \t]*['"][^'"]*['"]/u);
    if (sourced !== null) return start + sourced.index + sourced[0].length;
  }
  const semi = body.search(/;([ \t]*\n|[ \t]*$)/u);
  if (semi !== -1) return start + semi + 1;
  const newline = body.search(/\n/u);
  const blocked = body.search(/\{/u);
  if (blocked !== -1 && (newline === -1 || blocked < newline)) {
    const closes = blockAt(text, start + blocked);
    return closes === null ? -1 : closes.closes + 1;
  }
  return newline === -1 ? -1 : start + newline;
}

function binds(statement, name) {
  if (!NAME.test(name)) {
    throw new Error(`${JSON.stringify(name)} states no binding, and a statement lands at the name it introduces`);
  }
  const whole = new RegExp(`(?:^|[^A-Za-z0-9_$*])${escape(name)}(?:$|[^A-Za-z0-9_$])`, 'u');
  return whole.test(statement);
}

/// A declaration a module states at its top level under its own name: `const annotations = …` and the like.
function constItems(text, name) {
  if (!NAME.test(name)) {
    throw new Error(`${JSON.stringify(name)} states no name, and a declaration lands at the name it states`);
  }
  const found = [];
  const lead = /(?:^|\n)[ \t]*(?:export[ \t]+)?(?:const|let|var)[ \t]+/gu;
  for (const one of text.matchAll(lead)) {
    const at = one.index + one[0].length;
    const named = text.slice(at).match(/^[A-Za-z_$][A-Za-z0-9_$]*/u);
    if (named === null || named[0] !== name) continue;
    found.push({ start: one.index === 0 ? 0 : one.index + 1, end: unitSpan(text, at) });
  }
  return found;
}

/// A member stands once inside the named unit it belongs to: the unit carries exactly the one reading of its own name,
/// and the range is the member alone, so the text a seam states takes the member's place and not the unit's.
function membersIn(text, host, name, file, through) {
  if (typeof host !== 'string' || host === '') {
    throw new Error(`\`${name}\` stands inside another unit, and a declaration naming it states that unit`);
  }
  const owners = [...new Set(hostUnits(text, host, file))];
  const found = [];
  for (const owner of owners) {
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

/// Where the lines a member spans stop: `through` names an identifier the member runs through, or a unit the member
/// runs to the head of, and states END when it runs to the end of the unit it stands in.
function lastLineOf(inner, from, through) {
  if (through === undefined) return inner.indexOf('\n', from) === -1 ? inner.length : inner.indexOf('\n', from);
  if (through === END) return inner.length;
  if (typeof through !== 'string' || through === '') {
    throw new Error(`${JSON.stringify(through)} states no line a member stops at, and a member runs through a name`);
  }
  const stop = readings(inner, through).find((one) => one.start >= from) ?? unitHeads(inner, through).find((one) => one.start >= from);
  if (stop === undefined) return -1;
  const lineEnd = inner.indexOf('\n', stop.end);
  return lineEnd === -1 ? inner.length : lineEnd;
}

function hostUnits(text, host, file) {
  const held = file === undefined ? [...tsUnits(text, host), ...rsUnits(text, host)] : (rustFile(file) ? rsUnits(text, host) : tsUnits(text, host));
  return held.length > 0 ? held : (rustFile(file) ? tsUnits(text, host) : rsUnits(text, host));
}

function rustFile(file) {
  return typeof file === 'string' && /\.rs$/u.test(file);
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
export function seedUnitText(text, name, kind, file) {
  const host = MEMBER_KINDS.includes(kind) ? hostOf(text, name) : undefined;
  const site = onlyOne(text, name, kind, file, host, file, undefined);
  return text.slice(site.start, site.end);
}

/// The unit a member stands in: the one unit of the seed file carrying exactly one reading of the member's own name.
function hostOf(text, name) {
  const held = [];
  for (const kind of Object.keys(RS_HEADS)) {
    if (rsUnits(text, name, kind).length > 0) held.push(name);
  }
  if (tsUnits(text, name).length > 0) held.push(name);
  return held.find((one) => hostUnits(text, one, undefined).length === 1);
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
    sites.push(find(anchor.writes, source, anchor.name, anchor.kind, `${where} (${entry.file})`, anchor.host, entry.file, anchor.through));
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
