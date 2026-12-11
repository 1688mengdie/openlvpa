import { readFileSync } from 'node:fs';

/// What a declaration names in a source this repository lands a unit of: the kind of unit it states, and the name that
/// unit carries. A name is an identifier a source carries as a name, never a spelling of the text around it.
export const LOCATED_KINDS = Object.freeze(['rs-item', 'rs-member', 'ts-item', 'toml-key']);

/// The kinds whose unit stands inside another named unit rather than as a whole item of its own: `host` is the item it
/// stands in, and the range a declaration lands is the one line that names it.
export const MEMBER_KINDS = Object.freeze(['rs-member']);

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/u;

const TOML_KEY = /^(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)$/u;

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

/// The offsets a source states as code: a quoted text, a comment, and a delimited `'a` label read as no delimiter the
/// bracket count sees.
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

/// The block whose opening is `from`, its brackets counted from the text itself: the delimiter opened at `from` and the
/// one that closes it. `null` when the text closes none of them.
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

/// One statement of a source, as the source states it: where it opens and where it stops. A statement stops at the `;`
/// the source closes it with outside every bracket, or at the end of its body — the last place of the statement whose
/// outer brackets are closed — and never at a bracket an attribute or a parameter list states before that body.
function statementsOf(text) {
  const marked = codeOffsets(text);
  const lines = [];
  for (let at = 0; at < text.length; at += 1) {
    if (at > 0 && text[at - 1] !== '\n') continue;
    let start = at;
    while (start < text.length && (text[start] === ' ' || text[start] === '\t')) start += 1;
    if (start >= text.length || text[start] === '\n') continue;
    lines.push(start);
  }
  const found = [];
  for (let index = 0; index < lines.length; index += 1) {
    const start = lines[index];
    const reach = index + 1 < lines.length ? lines[index + 1] : text.length;
    const stack = [];
    let closes = -1;
    let stops = false;
    for (let at = start; at < reach; at += 1) {
      const character = text[at];
      if (marked[at] === 2) {
        if (OPENING.has(character)) stack.push({ opens: character, at });
        else if (stack.length > 0 && OPENING.get(stack[stack.length - 1].opens) === character) {
          stack.pop();
          if (stack.length === 0) closes = at;
        }
        continue;
      }
      const opens = text.indexOf('{', at);
      const half = text.indexOf(';', at);
      const stop = opens === -1 ? half : half === -1 ? opens : Math.min(opens, half);
      if (stop === -1 || stop >= reach) break;
      if (stop === opens) {
        const block = blockAt(text, opens);
        if (block === null || block.closes >= reach) break;
        closes = block.closes;
        stops = text.indexOf(';', block.closes) === block.closes + 1;
        break;
      }
      stops = true;
      break;
    }
    if (stops) {
      const semi = text.indexOf(';', closes === -1 ? start : closes);
      const end = semi === -1 ? reach : semi + 1;
      found.push({ start, end: Math.min(end, reach) });
      continue;
    }
    found.push({ start, end: trimEnd(text, closes === -1 ? reach : closes + 1) });
  }
  return found;
}

function trimEnd(text, at) {
  let end = at;
  while (end > 0 && /[ \t\r\n]/u.test(text[end - 1])) end -= 1;
  return end;
}

function lineOf(text, at) {
  let line = 0;
  for (let scan = 0; scan < at && scan < text.length; scan += 1) if (text[scan] === '\n') line += 1;
  return line;
}

/// The name a Rust item states, read off the words its statement opens with: a head states the name after its word, and
/// an `impl` and a `use` state a path first and no name of their own.
function rsItemName(head) {
  const named = /^(?:pub(?:\([^)]*\))?[ \t]+)?(?:default[ \t]+)?(?:const[ \t]+)?(?:async[ \t]+)?(?:unsafe[ \t]+)?(?:extern[ \t]+"[^"]*"[ \t]+)?(?:static|const|fn|mod|struct|enum|union|trait|type)[ \t]+([A-Za-z_][A-Za-z0-9_]*)/u.exec(head);
  return named === null ? null : named[1];
}

function rsItems(text) {
  const found = [];
  for (const states of statementsOf(text)) {
    const head = text.slice(states.start, states.start + 320).split('\n')[0];
    const name = rsItemName(head);
    if (name === null) continue;
    found.push({ ...states, name });
  }
  return found;
}

function tsItems(text) {
  const found = [];
  for (const states of statementsOf(text)) {
    const head = text.slice(states.start, states.start + 320).split('\n')[0];
    const held = /^(?:export[ \t]+)?(?:default[ \t]+)?(?:declare[ \t]+)?(?:async[ \t]+)?(?:function[ \t]*\*?|const|let|var|type|interface|enum|class|abstract[ \t]+class)[ \t]+([A-Za-z_$][A-Za-z0-9_$]*)/u.exec(head);
    if (held === null) continue;
    found.push({ ...states, name: held[1] });
  }
  return found;
}

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/// Where a named unit of a source stands: every range the source carries that name as a unit of that kind, each with
/// the unit's whole statement, so the ranges a declaration lands never overlap and never cut a statement in half.
export function stateAt(source, name, kind, host) {
  assertKind(name, kind);
  if (typeof source !== 'string') {
    throw new Error('a unit this repository lands is read off the text of a source, and no text stands here');
  }
  ensureBalanced(source, name, kind);
  switch (kind) {
    case 'rs-item':
      return rsItems(source).filter((one) => one.name === name).map(spanOf);
    case 'ts-item':
      return tsItems(source).filter((one) => one.name === name).map(spanOf);
    case 'rs-member':
      return membersIn(source, name, host);
    case 'toml-key':
      return tomlRows(source, name);
    default:
      throw new Error(`\`${kind}\` states a unit this repository lands at no text`);
  }
}

function spanOf(one) {
  return { start: one.start, end: one.end };
}

/// The brackets a source opens and closes, counted over its code alone: a source that opens one and closes none, or
/// closes one it never opened, states no unit any declaration lands, so the run stops before it writes.
function ensureBalanced(source, name, kind) {
  const marked = codeOffsets(source);
  const holds = [];
  for (let at = 0; at < source.length; at += 1) {
    if (marked[at] !== 2) continue;
    const character = source[at];
    if (OPENING.has(character)) {
      holds.push({ opens: character, at });
      continue;
    }
    if (holds.length === 0) {
      throw new Error(`\`${name}\` states no ${kind} at a source closing the \`${character}\` line ${lineOf(source, at) + 1} opens, and no unit stands in a source whose brackets close in another order`);
    }
    if (OPENING.get(holds[holds.length - 1].opens) !== character) {
      throw new Error(`\`${name}\` states no ${kind} at a source closing the \`${character}\` line ${lineOf(source, at) + 1} against a \`${holds[holds.length - 1].opens}\` of line ${lineOf(source, holds[holds.length - 1].at) + 1}, and no unit stands in a source whose brackets close in another order`);
    }
    holds.pop();
  }
  if (holds.length !== 0) {
    throw new Error(`\`${name}\` states no ${kind} at a source opening the \`${holds[holds.length - 1].opens}\` line ${lineOf(source, holds[holds.length - 1].at) + 1} and closing none, and no unit stands in a source whose brackets stay open`);
  }
}

/// A member stands once inside the item a declaration names as its host: the range is the one statement that names it
/// at the start of its line, so the text a declaration lands takes that line's place and not the item's.
function membersIn(text, name, host) {
  if (typeof host !== 'string' || host === '') {
    throw new Error(`\`${name}\` stands inside another unit, and a declaration naming it states that unit`);
  }
  const owners = rsItems(text).filter((one) => one.name === host);
  if (owners.length !== 1) {
    throw new MissingUnit(`${host} stands ${owners.length} time(s) in a source a member stands in, and a member stands in one unit`);
  }
  const owner = owners[0];
  const inner = text.slice(owner.start, owner.end);
  const found = [];
  for (const states of statementsOf(inner)) {
    const head = inner.slice(states.start, states.start + 200);
    const named = new RegExp(`^${escape(name)}(?:$|[^A-Za-z0-9_$])`, 'u').test(head);
    if (!named) continue;
    found.push({ start: owner.start + states.start, end: owner.start + states.end });
  }
  return found;
}

/// A row of a TOML card, whole: the key and the value it states, so a key of a card lands once.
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

export function onlyOne(source, name, kind, where, host) {
  const held = stateAt(source, name, kind, host);
  if (held.length === 1) return held[0];
  if (held.length === 0) {
    throw new MissingUnit(`${where} stands and carries no \`${kind}\` named \`${name}\`, and a unit this repository lands stands there once`);
  }
  throw new MissingUnit(
    `${where} carries \`${kind}\` \`${name}\` ${held.length} times (first at line ${lineOf(source, held[0].start) + 1}), and a unit this repository lands stands there once`,
  );
}

export function seedText(seed) {
  return readFileSync(seed, 'utf8').split('\r\n').join('\n');
}

/// The body of one unit a seed file carries under its own name: a member stands inside the item it belongs to and every
/// other unit stands whole, so a seed file states the unit it lands and never the source around it.
export function seedUnitText(text, name, kind, file, host) {
  const site = onlyOne(text, name, kind, file, MEMBER_KINDS.includes(kind) ? host : undefined);
  return text.slice(site.start, site.end);
}

/// The text a declaration lays: every site reads one named unit, the whole statement the source states it in. `writes`
/// states that unit as a seed file, a seed unit, or `rows`. A unit standing nowhere, standing twice, or standing as
/// another kind stops the landing rather than passing over it, and so does a site that closes over another.
export function applyAnchors(entry, source, where, find) {
  const sites = [];
  for (const anchor of entry.anchors ?? []) {
    sites.push(find(anchor.writes, source, anchor.name, anchor.kind, `${where} (${entry.file})`, anchor.host, entry.file));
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
