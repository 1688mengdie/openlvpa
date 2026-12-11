#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { readJsonIn, readStringArray } from './toml-lines.mjs';
import { declaredSeams, mirrorRoot, segmentsOf } from './absorbed-sources.mjs';

const SEAM_CARDS = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams');

const MANIFEST = 'Cargo.toml';

const FORMS = Object.freeze({ call: 'call', const: 'const' });

/**
 * The names a source states under one form, each with the span it covers: a call read off the bracket it opens on, and a
 * constant read off the word it opens with.
 */
function unitsOf(text, form) {
  const plain = blanked(text);
  if (form === FORMS.call) {
    const held = [];
    for (let at = 0; at < plain.length; at += 1) {
      if (plain[at] !== '(') continue;
      let head = at;
      while (head > 0 && /[A-Za-z0-9_:!]/u.test(plain[head - 1])) head -= 1;
      const name = bareName(plain.slice(head, at));
      const end = closing(plain, at);
      if (name !== '' && end !== undefined) held.push({ name, start: head, end });
    }
    return held;
  }
  const held = [];
  for (const named of plain.matchAll(/(?:^|[^A-Za-z0-9_])(?:pub(?:\([^)]*\))?\s+)?const\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/gu)) {
    const start = named.index + named[0].indexOf('const');
    const open = plain.indexOf('[', start);
    const end = open === -1 ? undefined : closing(plain, open);
    if (end !== undefined) held.push({ name: named[1], start, end });
  }
  return held;
}

function bareName(held) {
  const last = held.replace(/!/gu, '').split('::').pop() ?? '';
  return /^[A-Za-z_][A-Za-z0-9_]*$/u.test(last) ? last : '';
}

/** A source with its comments and its string bodies read as blank, so a bracket inside either of them pairs nothing. */
function blanked(text) {
  const held = [...text];
  let at = 0;
  while (at < held.length) {
    if (held[at] === '/' && held[at + 1] === '/') {
      while (at < held.length && held[at] !== '\n') {
        held[at] = ' ';
        at += 1;
      }
      continue;
    }
    if (held[at] === '"') {
      at += 1;
      while (at < held.length && held[at] !== '"') {
        held[at] = ' ';
        at += 1;
      }
    }
    at += 1;
  }
  return held.join('');
}

function closing(plain, open) {
  const pairs = { '(': ')', '[': ']', '{': '}' };
  const start = plain[open];
  const end = pairs[start];
  let depth = 0;
  for (let at = open; at < plain.length; at += 1) {
    if (plain[at] === start) depth += 1;
    else if (plain[at] === end) {
      depth -= 1;
      if (depth === 0) return at + 1;
    }
  }
  return undefined;
}

/** The one unit a site names, as the file the take laid states it: a name standing nowhere or twice stops the run. */
function unitOf(text, site) {
  const held = unitsOf(text, site.form).filter((one) => one.name === site.name);
  if (held.length === 1) return held[0];
  throw new Error(
    held.length === 0
      ? `${site.file} states no \`${site.form}\` named \`${site.name}\`, and a unit this repository holds stands there once`
      : `${site.file} states \`${site.form}\` \`${site.name}\` ${held.length} times, and a unit this repository holds stands there once`,
  );
}

function seedBody(writes) {
  const at = join(REPOSITORY_ROOT, ...segmentsOf(writes));
  if (!existsSync(at)) throw new Error(`a site names ${JSON.stringify(writes)}, and ${at} stands nowhere`);
  return readFileSync(at, 'utf8').replace(/\r\n/gu, '\n').trimEnd();
}

/**
 * The body a site lands, standing where the tree stated the unit it holds: a call keeps that unit's own body and takes the
 * name the site states, and a constant is the body whole. Every other unit of the file stays as the tree wrote it.
 */
function land(text, one, site) {
  const body = seedBody(site.writes);
  if (site.form === FORMS.const) return `${text.slice(0, one.start)}${body}${text.slice(one.end)}`;
  const held = /^[A-Za-z_][A-Za-z0-9_]*$/u.test(site.name) ? body.split(site.name).join('__') : body;
  return `${text.slice(0, one.start)}${held}\n${text.slice(one.start, one.end)}${text.slice(one.end)}`;
}

/**
 * The whole pass, written into every tree the run's declaration states: what a site states stands in place of the unit the
 * take laid, and the crate this repository carries stands beside it as a member of that workspace, read with what the tree
 * states. A name a tree no longer states stops the run before anything is composed.
 */
export function layHarness(projects) {
  const declarations = declared(projects);
  const units = [];
  for (const each of declarations) {
    const written = new Map();
    for (const site of each.holds) {
      const at = join(mirrorRoot({ id: each.tree }), ...site.file.split('/'));
      if (!existsSync(at)) {
        throw new Error(`[sync-upstream] ${each.tree}/${site.file} states a unit this repository holds, and no file the take laid stands there`);
      }
      const text = written.get(at) ?? readFileSync(at, 'utf8').replace(/\r\n/gu, '\n');
      written.set(at, land(text, unitOf(text, site), site));
      units.push(`${each.tree}/${site.file}:${site.form}:${site.name}`);
    }
    for (const [at, text] of written) writeFileSync(at, text, 'utf8');
    for (const crate of each.crates) stand(projects, each, crate, siteOf(each, crate));
  }
  return { units, declarations: declarations.length };
}

/** The seed a crate's body is read from: the site the crate states, or the one site the declaration carries. */
function siteOf(each, crate) {
  const held = each.holds.find((site) => crate.writes === undefined || crate.writes === site.writes);
  if (held === undefined) {
    throw new Error(`crates/wiring/seams/${each.name} states a crate read from ${JSON.stringify(crate.writes)}, and no hold of it states that seed`);
  }
  return held;
}

/** The row a name stands as in a card: the one statement of a package a crate is read with. */
function rowOf(text, name) {
  return new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*=`, 'mu').test(text);
}

/**
 * Where a tree states it reads a package: a row of its own workspace card, or a row of the card of one of its members. A
 * path row stands from that member's card, and a row the tree does not state stops the run.
 */
function readingOf(projects, tree, name) {
  const project = projects.find((entry) => entry.id === tree);
  if (project === undefined) throw new Error(`[sync-upstream] no tree \`${tree}\` is declared, and a crate this repository carries reads it`);
  const root = mirrorRoot(project);
  const card = join(root, MANIFEST);
  if (!existsSync(card)) throw new Error(`[sync-upstream] ${card} stands nowhere, and the card a crate of ${tree} is read by stands there`);
  if (rowOf(readFileSync(card, 'utf8'), name)) return { name, workspace: true };
  for (const at of membersOf(card)) {
    const inner = join(root, ...at.split('/'), MANIFEST);
    if (existsSync(inner) && rowOf(readFileSync(inner, 'utf8'), name)) return { name, version: versionOf(readFileSync(card, 'utf8'), name) };
  }
  throw new Error(`[sync-upstream] ${tree} states no \`${name}\`, and a crate this repository carries is read with what the tree states`);
}

function membersOf(card) {
  const text = readFileSync(card, 'utf8');
  return /^\s*members\s*=\s*\[/mu.test(text) ? readStringArray(text, 'members', card).map((entry) => segmentsOf(entry).join('/')) : [];
}

/** The version a tree states for a package: the row of its own workspace data, which its members read through the root card. */
function versionOf(card, name) {
  const stated = new RegExp(`^\\s*"?${name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}"?\\s*=\\s*"([^"]+)"`, 'mu').exec(card);
  if (stated === null) throw new Error(`${card} states \`${name}\` for a member that reads it, and the row carries no version`);
  return stated[1];
}

/** One crate of this repository, standing in the tree the declaration names it in. */
function stand(projects, each, crate, site) {
  if (typeof crate?.path !== 'string' || typeof site?.writes !== 'string') {
    throw new Error(`crates/wiring/seams states ${JSON.stringify(crate)} as a crate, and a crate states a place and the seed its body is read from`);
  }
  const held = segmentsOf(crate.path);
  const at = join(REPOSITORY_ROOT, ...held, MANIFEST);
  if (!existsSync(at)) throw new Error(`crates/wiring/seams names ${JSON.stringify(crate.path)}, and ${at} states no card`);
  const seed = readFileSync(at, 'utf8');
  const named = /^\s*name\s*=\s*"([^"]+)"/mu.exec(seed);
  const version = /^\s*version\s*=\s*"([^"]+)"/mu.exec(seed);
  if (named === null || version === null) throw new Error(`${at} states no package name and version, and a crate read by path states both`);
  const root = join(mirrorRoot({ id: each.tree }), ...held.slice(0, -1), 'crates', 'wiring', held[held.length - 1]);
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'src', 'lib.rs'), `${seedBody(site.writes)}\n`, 'utf8');
  const readings = Array.isArray(crate.reads) ? crate.reads.map((name) => readingOf(projects, each.tree, name)) : [];
  writeFileSync(
    join(root, MANIFEST),
    `${[
      '[package]',
      `name = ${JSON.stringify(named[1])}`,
      `version = ${JSON.stringify(version[1])}`,
      'edition = "2021"',
      'publish = false',
      '',
      '[dependencies]',
      ...readings.map((one) => (one.workspace ? `${one.name} = { workspace = true }` : `${one.name} = ${JSON.stringify(one.version)}`)),
      '',
    ].join('\n')}`,
    'utf8',
  );
}

function declared(projects) {
  return declaredSeams(projects).map(({ name, face, seat }) => {
    const holds = Array.isArray(face?.holds) ? face.holds : [];
    if (holds.length === 0) throw new Error(`crates/wiring/seams/${name} states no hold, and a declaration states the units it carries`);
    for (const site of holds) {
      if (typeof site?.file !== 'string' || typeof site?.name !== 'string' || !Object.values(FORMS).includes(site?.form) || typeof site?.writes !== 'string') {
        throw new Error(`crates/wiring/seams/${name} states a hold as ${JSON.stringify(site)}, and a hold states a file, a form, a name and a seed`);
      }
    }
    return { name, seat, holds, crates: Array.isArray(face.crates) ? face.crates : [] };
  });
}

/** Every card this repository states of what it carries into a tree, read off the one directory they stand in. */
export function seamCards() {
  if (!existsSync(SEAM_CARDS)) return [];
  return readdirSync(SEAM_CARDS)
    .filter((entry) => entry.endsWith('.json'))
    .sort()
    .map((entry) => ({ name: entry, card: readJsonIn(join(SEAM_CARDS, entry)) }));
}
