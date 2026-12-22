#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOSITORY_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : dirname(dirname(fileURLToPath(import.meta.url)));

const DECLARATION_PATH = join(REPOSITORY_ROOT, 'scripts', 'absorbed-sources.json');

const SERIES_MECHANISM = 'cargo-workspace';

const PAYLOAD_MECHANISM = 'python-payload';

const PAYLOAD_SERVED = '.';

const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

const SEAMS_PLACE = join(REPOSITORY_ROOT, 'crates', 'seams');

const BUILTIN_ASSETS_PLACE = [
  'src',
  'crates',
  'contracts',
  'product-domains',
  'src',
  'miniapp',
  'builtin',
  'assets',
];

const SEED_BUILTIN_ASSETS = ['crates', 'seams', 'edge', 'assets', 'openalgo'];

const PRODUCT_PLACE = '成品仓';

const WORK_PLACE = '中间区';

export const DOWNLOADS_ID = 'downloads';

export const CARRIED_DIRECTORIES = ['.git', '.github', 'node_modules', '__pycache__', '.venv'];

const JUDGED_DIRECTORIES = Object.freeze([
  'tests',
  'test',
  '__tests__',
  'spec',
  'specs',
  'evals',
  'e2e',
  'playwright',
]);

const JUDGED_NAMES = /(^|[-_.])([a-z0-9]+[-_.])*(test|spec)s?[-_.][a-z0-9]+\.(js|mjs|cjs|ts|tsx|jsx)$|(\.(test|spec)\.[cm]?[jt]sx?$)|(^test_.*\.py$)|(_test\.py$)|(\.test\.py$)|(^tests?\.rs$)|(_tests?\.rs$)|(^(vitest|playwright|jest|karma)[^/]*\.[cm]?[jt]s$)/i;

const JUDGED_SCRIPTS = /(^|:)test($|:)|(^|:)e2e($|:)/i;

const JUDGED_ARCHIVE = /\.(test\.[^.]+|md)$/iu;

const JUDGED_INSTALLS = /(^__editable__\.)|(^__editable___.*_finder\.py$)|(^openalgoui-.*\.dist-info$)|(^openalgoUI\.egg-info$)/i;

function judgedName(name) {
  return JUDGED_DIRECTORIES.includes(name) || JUDGED_NAMES.test(name) || JUDGED_INSTALLS.test(name);
}

export function judgedPath(place) {
  return segmentsOf(place).some((part) => CARRIED_DIRECTORIES.includes(part) || judgedName(part));
}

export function pruneJudged(root, prefix = []) {
  if (!existsSync(root)) return;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const parts = [...prefix, entry.name];
    const at = join(root, entry.name);
    if (entry.isDirectory()) {
      if (judgedPath(parts.join('/'))) {
        rmSync(at, { recursive: true, force: true });
        continue;
      }
      pruneJudged(at, parts);
      continue;
    }
    if (judgedName(entry.name)) rmSync(at, { force: true });
  }
}

export function readJsonIn(at) {
  const text = readFileSync(at, 'utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${at} is not readable as JSON (${error.message})`);
  }
}

function declaration() {
  return readJsonIn(DECLARATION_PATH);
}

export function absorbedProjects() {
  return declaration()?.projects;
}

export function mechanism(project) {
  return project?.product === '.' ? SERIES_MECHANISM : PAYLOAD_MECHANISM;
}

export function compiledProjects() {
  return absorbedProjects().filter((project) => mechanism(project) === SERIES_MECHANISM);
}

export function backend(project) {
  if (mechanism(project) !== PAYLOAD_MECHANISM) {
    throw new Error(`\`${project?.id}\` stands as no payload tree`);
  }
  return { served: PAYLOAD_SERVED };
}

export function payloadProject(projects, id) {
  const project = projects.find((held) => held.id === id);
  if (project === undefined) throw new Error(`no payload project \`${id}\` stands in the declaration`);
  return project;
}

export function seriesHome() {
  return absorbedProjects().find((project) => project.product === '.');
}

function crateCard(dir) {
  const at = join(SEAMS_PLACE, dir, 'Cargo.toml');
  const lines = readFileSync(at, 'utf8').split(/\r?\n/u);
  let section = '';
  let name;
  for (const line of lines) {
    const header = /^\[([^\]]+)\]/u.exec(line.trim());
    if (header !== null) {
      section = header[1].trim();
      if (section === 'workspace') return null;
      continue;
    }
    const declared = /^name\s*=\s*"([^"]+)"/u.exec(line.trim());
    if (section === 'package' && declared !== null) name = declared[1];
  }
  return name === undefined ? null : { name, at: `crates/seams/${dir}` };
}

export function adapterCrates() {
  return readdirSync(SEAMS_PLACE, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => crateCard(entry.name))
    .filter((crate) => crate !== null);
}

export function landAdapters() {
  const held = [];
  for (const crate of adapterCrates()) {
    const from = join(REPOSITORY_ROOT, ...segmentsOf(crate.at));
    const to = join(productRoot(), ...segmentsOf(crate.at));
    layFresh(from, to, { verbatimSymlinks: true });
    dropTestModulesUnder(to);
    dropJudgedScripts(to);
    held.push(`${crate.at}:${crate.name}`);
  }
  const assets = join(productRoot(), ...BUILTIN_ASSETS_PLACE, 'openalgo');
  layFresh(join(REPOSITORY_ROOT, ...SEED_BUILTIN_ASSETS), assets);
  dropTestModulesUnder(assets);
  dropJudgedScripts(assets);
  held.push(`${BUILTIN_ASSETS_PLACE.join('/')}/openalgo`);
  return held;
}

function shape() {
  const card = readJsonIn(SHAPE_PATH);
  return [...(card?.products ?? []), ...(card?.work ?? [])];
}

function placeAt(name) {
  const place = shape().find((held) => held.name === name);
  if (place === undefined) throw new Error(`no place \`${name}\` stands in the chain card`);
  return place.at;
}

export function statedPlace(name) {
  return join(REPOSITORY_ROOT, ...segmentsOf(placeAt(name)));
}

export function productRoot() {
  return statedPlace(PRODUCT_PLACE);
}

export function workPath(...segments) {
  return join(statedPlace(WORK_PLACE), ...segments);
}

export function takeRoot(project) {
  return workPath(project.id);
}

export function mirrorRoot(project) {
  return join(productRoot(), ...segmentsOf(project.product));
}

export function segmentsOf(place) {
  return String(place ?? '').replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.');
}

export function seamRoot() {
  return mirrorRoot(seriesHome());
}

function hiddenFromWalk(where) {
  return judgedPath(where);
}

function carryScripts(from, to, prefix) {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const parts = [...prefix, entry.name];
    if (judgedPath(parts.join('/')) || JUDGED_ARCHIVE.test(entry.name)) continue;
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) {
      carryScripts(source, target, parts);
      continue;
    }
    cpSync(source, target, { verbatimSymlinks: true });
  }
}

export function layFresh(from, to, options) {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, {
    recursive: true,
    filter: (at) => at === from || !hiddenFromWalk(relative(from, at)),
    ...options,
  });
}

function rawStringAt(text, at) {
  if (text[at] !== 'r' || /[A-Za-z0-9_]/.test(text[at - 1] ?? '')) return -1;
  let i = at + 1;
  while (text[i] === '#') i += 1;
  return text[i] === '"' ? i - at - 1 : -1;
}

function rawStringEnd(text, open, hashes) {
  for (let i = open + hashes + 2; i < text.length; i += 1) {
    if (text[i] !== '"') continue;
    if (text.slice(i + 1, i + 1 + hashes) === '#'.repeat(hashes)) return i + hashes + 1;
  }
  return text.length;
}

function itemEnd(text, at) {
  let depth = 0;
  let inString = false;
  let inChar = false;
  let escape = false;
  let lineComment = false;
  let blockComment = 0;
  let semi = -1;
  let close = -1;
  let held = 0;
  let angle = 0;
  let paren = 0;
  let arm = false;
  for (let i = at; i < text.length; i += 1) {
    const c = text[i];
    if (lineComment) {
      if (c === '\n') lineComment = false;
      continue;
    }
    if (blockComment > 0) {
      if (c === '/' && text[i + 1] === '*') {
        blockComment += 1;
        i += 1;
        continue;
      }
      if (c === '*' && text[i + 1] === '/') {
        blockComment -= 1;
        i += 1;
      }
      continue;
    }
    if (escape) {
      escape = false;
      continue;
    }
    if (inString) {
      if (c === '\\') escape = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (inChar) {
      if (c === '\\') escape = true;
      else if (c === "'") inChar = false;
      continue;
    }
    if (c === '/' && text[i + 1] === '/') {
      lineComment = true;
      i += 1;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      blockComment = 1;
      i += 1;
      continue;
    }
    if (c === 'b' && text[i + 1] === 'r') {
      const hashes = rawStringAt(text, i + 1);
      if (hashes >= 0) {
        i = rawStringEnd(text, i + 1, hashes) - 1;
        continue;
      }
    }
    const rawHashes = rawStringAt(text, i);
    if (rawHashes >= 0) {
      i = rawStringEnd(text, i, rawHashes) - 1;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "'") {
      if (text[i + 1] === '\\' || text[i + 2] === "'") {
        inChar = true;
      }
      continue;
    }
    if (c === '=' && text[i + 1] === '>') {
      arm = true;
      i += 1;
      continue;
    }
    if (c === '{') depth += 1;
    if (c === '}') {
      depth -= 1;
      if (depth <= 0 && paren === 0 && held === 0 && angle === 0) {
        if (!arm && /^[ \t\r\n]*(?:=>|if\b)/u.test(text.slice(i + 1))) continue;
        close = i + 1;
        break;
      }
    }
    if (c === ',' && depth === 0 && paren === 0 && held === 0 && angle === 0) {
      close = i + 1;
      break;
    }
    if (c === ';' && depth === 0 && paren === 0 && held === 0 && angle === 0) {
      semi = i + 1;
      break;
    }
    if (c === '[') held += 1;
    if (c === ']') held = held > 0 ? held - 1 : 0;
    if (c === '(') paren += 1;
    if (c === ')') paren = paren > 0 ? paren - 1 : 0;
    const prev = text[i - 1] ?? '';
    if (c === '<' && /[A-Za-z0-9_>)]/u.test(prev)) angle += 1;
    if (c === '>' && angle > 0 && prev !== '-' && prev !== '=') angle -= 1;
  }
  if (close >= 0 && semi < 0) return { close, semi: -1 };
  if (semi >= 0) return { close: -1, semi };
  return { close: -1, semi: text.length };
}

function itemAfter(text, from) {
  let at = from;
  for (;;) {
    while (at < text.length && (text[at] === ' ' || text[at] === '\t')) at += 1;
    if (text[at] === '\r') at += 1;
    if (text[at] === '\n') at += 1;
    if (!/^[ \t]*(#!?\[)/u.test(text.slice(at))) break;
    while (at < text.length && (text[at] === ' ' || text[at] === '\t')) at += 1;
    const closed = cfgAttrEnd(text, at);
    if (closed < 0) break;
    at = closed;
  }
  return at;
}

const CFG_TEST_MARK = '#[cfg(';

const CFG_ATTR_TEST_MARK = '#[cfg_attr(';

const CFG_TEST_CLAUSE = /^(not|all|any)[ \t]*\(([^]*)\)$/u;

function itemStart(text, at) {
  const lineStart = text.lastIndexOf('\n', at - 1) + 1;
  let held = lineStart;
  const opened = /^[ \t]*(#!?\[)/u.exec(text.slice(lineStart, at + 2));
  if (opened === null) return held;
  for (let cursor = lineStart; cursor > 0;) {
    const prev = text.lastIndexOf('\n', cursor - 2) + 1;
    const line = text.slice(prev, cursor);
    if (!/^[ \t]*(#!?\[|\/\/\/)/u.test(line)) break;
    if (!/^[ \t]*(#!?\[)/u.test(line)) {
      held = prev;
      cursor = prev;
      continue;
    }
    const head = /^[ \t]*/u.exec(line)[0].length + prev;
    const closed = cfgAttrEnd(text, head);
    if (closed < 0 || closed > cursor) break;
    held = prev;
    cursor = prev;
  }
  return held;
}

function cfgAttrEnd(text, from) {
  let depth = 0;
  let quote = '';
  for (let i = from + 1; i < text.length; i += 1) {
    const c = text[i];
    if (quote !== '') {
      if (c === '\\') i += 1;
      else if (c === quote) quote = '';
      continue;
    }
    const rawHashes = rawStringAt(text, i);
    if (rawHashes >= 0) {
      i = rawStringEnd(text, i, rawHashes) - 1;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      continue;
    }
    if (c === '(') depth += 1;
    if (c === ')') depth -= 1;
    if (c === ']' && depth === 0) return i + 1;
  }
  return -1;
}

function splitClause(body) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < body.length; i += 1) {
    const c = body[i];
    if (c === '(') depth += 1;
    if (c === ')') depth -= 1;
    if (c === ',' && depth === 0) {
      parts.push(body.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(body.slice(from));
  return parts;
}

function testMark(clause) {
  return /(^|[^A-Za-z0-9_])test($|[^A-Za-z0-9_])/u.test(clause);
}

function cfgClauseHolds(clause, test, assign) {
  const head = CFG_TEST_CLAUSE.exec(clause.trim());
  if (head === null) return holdsTerm(clause, test, assign);
  const parts = splitClause(head[2]);
  if (head[1] === 'not') return !cfgClauseHolds(head[2], test, assign);
  if (head[1] === 'all') return parts.every((part) => cfgClauseHolds(part, test, assign));
  return parts.some((part) => cfgClauseHolds(part, test, assign));
}

function holdsTerm(clause, test, assign) {
  const one = clause.trim();
  if (testMark(one)) return assign.get(one) ?? test;
  return assign.get(one) ?? true;
}

function cfgClauseOf(text, found, attrEnd) {
  const opened = text.indexOf('(', found);
  let depth = 1;
  let quote = '';
  let at = opened + 1;
  for (; at < attrEnd; at += 1) {
    const c = text[at];
    if (quote !== '') {
      if (c === '\\') at += 1;
      else if (c === quote) quote = '';
      continue;
    }
    const rawHashes = rawStringAt(text, at);
    if (rawHashes >= 0) {
      at = rawStringEnd(text, at, rawHashes) - 1;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      continue;
    }
    if (c === '(') depth += 1;
    if (c === ')') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return text.slice(opened + 1, at);
}

function cfgOnlyTest(clause) {
  const names = namesOf(clause);
  const holds = (test) => holdsAcross(names, clause, test, 0, new Map())
    .some((held) => held === true);
  return holds(true) && !holds(false);
}

function holdsAcross(names, clause, test, index, assign) {
  if (index >= names.length) return [cfgClauseHolds(clause, test, assign)];
  return [true, false].flatMap((value) => {
    const next = new Map(assign);
    next.set(names[index], value);
    return holdsAcross(names, clause, test, index + 1, next);
  });
}

function namesOf(clause) {
  const head = CFG_TEST_CLAUSE.exec(clause.trim());
  if (head === null) return testMark(clause) ? [] : [clause.trim()];
  return splitClause(head[2]).flatMap(namesOf);
}

const TEST_ATTR = '#[test]';

function attrsOpen(text, found) {
  return text[found + 1] === '!' ? found + 1 : found;
}

function attrMarkAt(held, at) {
  const open = attrsOpen(held, at);
  const tail = held.slice(open);
  return tail.startsWith(CFG_TEST_MARK) || tail.startsWith(CFG_ATTR_TEST_MARK) || tail.startsWith(TEST_ATTR);
}

function testAttrOf(held) {
  for (let at = held.indexOf('#'); at >= 0; at = held.indexOf('#', at + 1)) {
    if (attrMarkAt(held, at)) return at;
  }
  return -1;
}

function attrSpanAt(text, at) {
  if (text[at] !== '#') return -1;
  if (text[at + 1] !== '[' && !(text[at + 1] === '!' && text[at + 2] === '[')) return -1;
  return attrEndOf(text, at);
}

function attrEndOf(text, found) {
  if (text.slice(found, found + TEST_ATTR.length) === TEST_ATTR) return found + TEST_ATTR.length;
  return cfgAttrEnd(text, attrsOpen(text, found));
}

function testOnlyAttr(text, found, attrEnd) {
  const open = attrsOpen(text, found);
  const head = text.slice(found, attrEnd).replace(/^#!?\[/u, '#[');
  if (head === TEST_ATTR) return true;
  if (head.startsWith(CFG_TEST_MARK)) {
    return cfgOnlyTest(cfgClauseOf(text, open, attrEnd));
  }
  const inner = head.slice(CFG_ATTR_TEST_MARK.length, -1).trimStart();
  if (!inner.startsWith('cfg(')) return false;
  return cfgOnlyTest(cfgClauseOf(text, found + head.length - 1 - inner.length, attrEnd));
}

function gatedCfgEnd(held) {
  const found = testAttrOf(held);
  if (found < 0) return -1;
  const attrEnd = attrEndOf(held, found);
  return attrEnd > 0 && testOnlyAttr(held, found, attrEnd) ? attrEnd : -1;
}

function blockGated(text, from) {
  let at = from;
  let end = -1;
  let judge = false;
  for (;;) {
    const span = attrSpanAt(text, at);
    if (span < 0) break;
    if (testAttrOf(text.slice(at, span)) >= 0 && testOnlyAttr(text, at, span)) judge = true;
    end = span;
    at = itemHead(text, span);
  }
  return { end, judge };
}

function itemHead(text, from) {
  let at = from;
  while (at < text.length) {
    const c = text[at];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === ',') at += 1;
    else if (c === '/' && text[at + 1] === '/') {
      const next = text.indexOf('\n', at);
      if (next < 0) return text.length;
      at = next + 1;
    } else if (c === '/' && text[at + 1] === '*') {
      const next = text.indexOf('*/', at + 2);
      if (next < 0) return text.length;
      at = next + 2;
    } else if (c === '#' && (text[at + 1] === '[' || (text[at + 1] === '!' && text[at + 2] === '['))) {
      const closed = cfgAttrEnd(text, at);
      if (closed < 0) return text.length;
      at = closed;
    } else break;
  }
  return at;
}

function dropCfgTest(text, file, gone) {
  let out = '';
  let at = 0;
  while (at < text.length) {
    const found = testAttrOf(text.slice(at));
    if (found < 0) {
      out += text.slice(at);
      break;
    }
    const start = at + found;
    const attrEnd = attrEndOf(text, start);
    if (attrEnd < 0) {
      out += text.slice(at, start + 1);
      at = start + 1;
      continue;
    }
    if (!testOnlyAttr(text, start, attrEnd)) {
      out += text.slice(at, attrEnd);
      at = attrEnd;
      continue;
    }
    const lineStart = itemStart(text, start);
    const group = blockGated(text, lineStart);
    const lastAttr = group.end > 0 ? group.end : attrEnd;
    const after = itemHead(text, lastAttr);
    if (after >= text.length) {
      out += text.slice(at, lineStart);
      break;
    }
    const end = itemEnd(text, after);
    let tail = end.close >= 0 ? end.close : end.semi;
    if (text[tail] === ',' || text[tail] === ';') tail += 1;
    if (gone !== undefined && file !== undefined) {
      const declared = /^(?:pub(?:\([^)]*\))?[ \t]+)?mod[ \t]+([A-Za-z0-9_]+)[ \t]*;(?:[ \t]*\/\/[^\n]*)?[ \t]*$/u.exec(text.slice(after, tail).trim());
      if (declared !== null) {
        const target = testModuleTarget(text.slice(lineStart, after).split(/\r?\n/u), declared[1], file);
        gone.push(target, target.slice(0, -'.rs'.length));
      }
    }
    out += text.slice(at, lineStart);
    at = tail;
    if (text[at] === '\r') at += 1;
    if (text[at] === '\n') at += 1;
  }
  return out;
}

function crateAttrHead(text) {
  let at = 0;
  while (at < text.length) {
    const c = text[at];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') at += 1;
    else if (c === '/' && text[at + 1] === '/') {
      const next = text.indexOf('\n', at);
      if (next < 0) return text.length;
      at = next + 1;
    } else if (c === '/' && text[at + 1] === '*') {
      const next = text.indexOf('*/', at + 2);
      if (next < 0) return text.length;
      at = next + 2;
    } else break;
  }
  return at;
}

function crateAttrEnd(text) {
  const head = crateAttrHead(text);
  if (text.slice(head, head + 3) !== '#![') return -1;
  return cfgAttrEnd(text, head);
}

function crateTestAttr(text) {
  const head = crateAttrHead(text);
  const end = crateAttrEnd(text);
  if (end < 0 || !testOnlyAttr(text, head, end)) return -1;
  return end;
}

function crateDocAfter(text, at) {
  while (text[at] === ' ' || text[at] === '\t' || text[at] === '\r' || text[at] === '\n' || text[at] === ',') at += 1;
  return at;
}

function dropCrateGated(text, at) {
  while (at < text.length) {
    at = itemHead(text, at);
    if (at >= text.length) break;
    const end = itemEnd(text, at);
    at = crateDocAfter(text, end.close >= 0 ? end.close : end.semi);
  }
  return '';
}

function dropCfgTestUnder(where) {
  const gone = [];
  for (const entry of readdirSync(where, { withFileTypes: true })) {
    const at = join(where, entry.name);
    if (entry.isDirectory()) {
      dropCfgTestUnder(at);
      continue;
    }
    if (!entry.name.endsWith('.rs')) continue;
    const text = readFileSync(at, 'utf8');
    const crateEnd = crateTestAttr(text);
    if (crateEnd > 0) {
      const rest = dropCrateGated(text, crateEnd);
      if (rest === '') rmSync(at, { force: true });
      else writeFileSync(at, rest, 'utf8');
      continue;
    }
    if (testAttrOf(text) < 0) continue;
    const cut = dropCfgTest(text, at, gone);
    if (cut !== text) writeFileSync(at, cut, 'utf8');
  }
  for (const target of gone) rmSync(target, { recursive: true, force: true });
}

const TEST_MODULE_DECLARATION = /^([ \t]*)(pub(?:\([^)]*\))?[ \t]+)?mod[ \t]+([A-Za-z0-9_]+)[ \t]*[;{]/u;

function testModuleTarget(attrs, name, at) {
  const path = attrs.find((one) => /^[ \t]*#\[[ \t]*path[ \t]*=/u.test(one));
  if (path !== undefined) return join(dirname(at), (/"([^"]+)"/u.exec(path) ?? [, ''])[1]);
  const stem = basename(at, '.rs');
  return stem === 'mod' || stem === 'lib' || stem === 'main'
    ? join(dirname(at), `${name}.rs`)
    : join(dirname(at), stem, `${name}.rs`);
}

function testModuleJudged(attrs, head, target) {
  if (attrs.some((one) => /^[ \t]*#\[[ \t]*path[ \t]*=/u.test(one))) return judgedName(basename(target));
  return /^[ \t]*#\[[ \t]*cfg[ \t]*\(/u.test(attrs[0] ?? '')
    ? judgedName(head[3]) && judgedName(basename(target))
    : judgedName(head[3]);
}

function testModuleGated(attrs) {
  return attrs.some((one) => gatedCfgEnd(one) > 0 || /^[ \t]*#\[test\]/u.test(one));
}

function attributeStart(held, end) {
  let depth = 0;
  let quote = '';
  let open = -1;
  for (let at = end - 1; at >= 0; at -= 1) {
    const c = held[at];
    if (quote !== '') {
      if (c === quote && held[at - 1] !== '\\') quote = '';
      continue;
    }
    const rawHashes = rawStringAt(held, at);
    if (rawHashes >= 0) {
      at -= rawStringEnd(held, at, rawHashes) - at - 1;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      continue;
    }
    if (c === ']') depth += 1;
    if (c === '[') {
      depth -= 1;
      if (depth === 0) {
        open = at;
        break;
      }
    }
  }
  return open;
}

function attrLineStart(held, end) {
  const stop = held.lastIndexOf('\n', end - 1) + 1;
  const line = held.slice(stop, end).replace(/\r$/u, '');
  if (!line.trimStart().startsWith('#[')) return stop;
  const open = attributeStart(held, end);
  return open < 0 ? stop : held.lastIndexOf('\n', open - 1) + 1;
}

function moduleAttrs(kept) {
  const held = kept.join('\n');
  const attrs = [];
  let head = null;
  let end = held.length;
  for (;;) {
    const start = attrLineStart(held, end);
    const line = held.slice(start, end).replace(/\r$/u, '');
    if (!/^[ \t]*(#\[|\/\/\/)/u.test(line)) break;
    attrs.unshift(held.slice(start, end));
    head = start;
    if (start === 0) break;
    end = start - 1;
    if (end > 0 && held[end - 1] === '\r') end -= 1;
  }
  const doc = head === null ? kept.length : held.slice(0, head).split(/\r?\n/u).length - 1;
  return { doc, attrs };
}

function dropTestModules(text, at, gone) {
  const lines = text.split(/\r?\n/u);
  const kept = [];
  let from = 0;
  while (from < lines.length) {
    const head = TEST_MODULE_DECLARATION.exec(lines[from]);
    if (head === null) {
      kept.push(lines[from]);
      from += 1;
      continue;
    }
    const { doc, attrs } = moduleAttrs(kept);
    const target = testModuleTarget(attrs, head[3], at);
    if (!testModuleJudged(attrs, head, target) && !testModuleGated(attrs)) {
      kept.push(lines[from]);
      from += 1;
      continue;
    }
    kept.length = doc;
    gone.push(target);
    from = moduleBlockEnd(lines, head, from);
  }
  return kept.join('\n');
}

function moduleBlockEnd(lines, head, from) {
  const held = head[0];
  if (held.trimEnd().endsWith(';')) return from + 1;
  let depth = 0;
  let opened = false;
  for (let at = from; at < lines.length; at += 1) {
    const one = at === from ? lines[at].slice(held.indexOf('{') >= 0 ? held.indexOf('{') : 0) : lines[at];
    for (let i = 0; i < one.length; i += 1) {
      const c = one[i];
      if (c === '{') {
        depth += 1;
        opened = true;
      } else if (c === '}') {
        depth -= 1;
        if (opened && depth === 0) return at + 1;
      }
    }
  }
  return lines.length;
}

function dropTestModulesUnder(where) {
  const gone = [];
  for (const entry of readdirSync(where, { withFileTypes: true })) {
    const at = join(where, entry.name);
    if (entry.isDirectory()) {
      dropTestModulesUnder(at);
      continue;
    }
    if (!entry.name.endsWith('.rs')) continue;
    const text = readFileSync(at, 'utf8');
    if (!text.includes('mod ')) continue;
    const cut = dropTestModules(text, at, gone);
    if (cut !== text) writeFileSync(at, cut, 'utf8');
  }
  for (const target of gone) rmSync(target, { force: true });
}

function judgedScript(name, value) {
  return JUDGED_SCRIPTS.test(name) || /node\s+--test\b/u.test(value);
}

const TEST_CARD_SECTION = /^[ \t]*\[\[test\]\][ \t]*$/u;

const CARD_ASSIGNMENT = /^[ \t]*(name|path)[ \t]*=[ \t]*"([^"]*)"/u;

function cardTarget(card) {
  const path = card.find((line) => CARD_ASSIGNMENT.exec(line)?.[1] === 'path');
  if (path !== undefined) return basename(CARD_ASSIGNMENT.exec(path)[2], '.rs');
  const named = card.find((line) => CARD_ASSIGNMENT.exec(line)?.[1] === 'name');
  return named === undefined ? undefined : CARD_ASSIGNMENT.exec(named)[2];
}

function testCardTarget(card) {
  const target = cardTarget(card);
  return target === undefined || target === '' ? undefined : target;
}

function dropTestCards(text) {
  const lines = text.split(/\r?\n/u);
  const kept = [];
  let from = 0;
  while (from < lines.length) {
    if (!TEST_CARD_SECTION.test(lines[from])) {
      kept.push(lines[from]);
      from += 1;
      continue;
    }
    let end = from + 1;
    while (end < lines.length && !/^[ \t]*\[/u.test(lines[end])) end += 1;
    const section = lines.slice(from, end);
    if (testCardTarget(section) === undefined) {
      kept.push(...section);
    }
    from = end;
  }
  return kept.join('\n');
}

function dropTestCardsUnder(where) {
  for (const entry of readdirSync(where, { withFileTypes: true })) {
    const at = join(where, entry.name);
    if (entry.isDirectory()) {
      dropTestCardsUnder(at);
      continue;
    }
    if (entry.name !== 'Cargo.toml') continue;
    const text = readFileSync(at, 'utf8');
    if (!/^[ \t]*\[\[test\]\]/mu.test(text)) continue;
    const cut = dropTestCards(text);
    if (cut !== text) writeFileSync(at, cut, 'utf8');
  }
}

function dropJudgedScripts(where) {
  for (const entry of readdirSync(where, { withFileTypes: true })) {
    const at = join(where, entry.name);
    if (entry.isDirectory()) {
      dropJudgedScripts(at);
      continue;
    }
    if (entry.name === 'package.json') dropJudgedScript(at);
  }
}

export function dropJudgedPackages(where) {
  dropJudgedScripts(where);
}

function dropJudgedScript(at) {
  const card = JSON.parse(readFileSync(at, 'utf8'));
  if (card.scripts === undefined) return;
  const held = new Map(Object.entries(card.scripts));
  const called = new Map([...held].map(([name, value]) => [
    name,
    [...value.matchAll(/pnpm\s+run\s+([^\s&|;]+)/gu)].map(([, one]) => one),
  ]));
  const gone = new Set([...held].filter(([name, value]) => judgedScript(name, value)).map(([name]) => name));
  for (let grew = true; grew === true;) {
    grew = false;
    for (const name of held.keys()) {
      if (gone.has(name)) continue;
      if (called.get(name).some((one) => gone.has(one))) {
        gone.add(name);
        grew = true;
      }
    }
  }
  if (gone.size === 0) return;
  card.scripts = Object.fromEntries([...held].filter(([name]) => !gone.has(name)));
  writeFileSync(at, `${JSON.stringify(card, null, 2)}\n`, 'utf8');
}

export function miniappBundlePlace(id) {
  return join(productRoot(), 'resources', 'miniapps', id);
}

export function payloadLanding(project) {
  return join(miniappBundlePlace(project.id), 'backend');
}

export function landPayload(served, project) {
  const bundle = payloadLanding(project);
  layFresh(served, bundle, { dereference: true });
  return bundle;
}

export function landTreeCards() {
  for (const project of compiledProjects()) {
    const from = takeRoot(project);
    const to = mirrorRoot(project);
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from, { withFileTypes: true })) {
      if (hiddenFromWalk(entry.name)) continue;
      if (entry.name === 'scripts') {
        carryScripts(join(from, 'scripts'), join(to, 'scripts'), ['scripts']);
        continue;
      }
      layFresh(join(from, entry.name), join(to, entry.name), { verbatimSymlinks: true });
    }
    dropCfgTestUnder(to);
    dropTestModulesUnder(to);
    dropTestCardsUnder(to);
    dropJudgedScripts(to);
  }
}

