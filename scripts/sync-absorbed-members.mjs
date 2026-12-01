#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentOf, lineTerminator, readStringArray, splitLines, tableEntries, tableLines } from './toml-lines.mjs';
import { OWN_CRATES, OWN_DEPENDENCIES } from './own-crates.mjs';
import {
  EXCLUDED,
  MEMBER,
  TREE_MANIFEST,
  UNLISTED,
  absorbedProjects,
  assertMechanismPairing,
  frontendRoots,
  mechanism,
  mirrorRoot,
  mirrorMember,
  packageDirectory,
  snapshotMemberText,
  snapshotSections,
  stripRules,
  strippedAbsence,
} from './absorbed-sources.mjs';
import { resolveGraph, wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { cardWithoutTestTables, treeCards } from './sync-absorbed-frontend.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOST_ROOT = resolve(__dirname, '..');
const HOST_MANIFEST = join(HOST_ROOT, 'Cargo.toml');
const HOST_ATTRIBUTES = join(HOST_ROOT, '.gitattributes');
const CONVERGENCE = join(__dirname, 'single-instance.toml');
const LANDED_EDGES = join(__dirname, 'extended-dependencies.json');
const LANDING_IDENTITY = join(__dirname, 'landing-identity.toml');

const SENTINEL_PREFIX = '# [upstream-sync]';
const TARGET_ROOT = 'openalgo-desktop';

function convergenceDeclaration() {
  if (!existsSync(CONVERGENCE)) {
    throw new Error(`[sync-absorbed-members] the single-instance declaration is missing: ${CONVERGENCE}`);
  }
  const text = readFileSync(CONVERGENCE, 'utf8');
  const declared = { pathHeld: new Set() };
  const read = (name) => {
    const header = `[[${name}]]`;
    const entries = [];
    let inside = false;
    let current = null;
    for (const line of splitLines(text).map(contentOf)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('[[')) {
        inside = trimmed === header;
        if (inside) {
          current = {};
          entries.push(current);
        }
        continue;
      }
      if (!inside || trimmed === '' || trimmed.startsWith('#')) continue;
      const key = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"\s*$/);
      if (key === null) {
        throw new Error(`[sync-absorbed-members] ${CONVERGENCE}: no place for this line under ${header}: ${line}`);
      }
      current[key[1]] = key[2];
    }
    if (entries.length === 0) {
      throw new Error(`[sync-absorbed-members] ${CONVERGENCE}: ${header} stands nowhere in the declaration`);
    }
    return entries;
  };
  for (const entry of read('path_held')) {
    for (const key of ['crate', 'why']) {
      if (typeof entry[key] !== 'string' || entry[key] === '') {
        throw new Error(`[sync-absorbed-members] ${CONVERGENCE}: a [[path_held]] entry carries no \`${key}\``);
      }
    }
    if (declared.pathHeld.has(entry.crate)) {
      throw new Error(`[sync-absorbed-members] ${CONVERGENCE}: \`${entry.crate}\` is named twice in [[path_held]], and an edge is one key`);
    }
    declared.pathHeld.add(entry.crate);
  }
  if (declared.pathHeld.size === 0) {
    throw new Error(`[sync-absorbed-members] ${CONVERGENCE}: the declaration names no path-held crate, and a table that names none says nothing`);
  }
  return declared;
}

function contentLine(line) {
  const text = contentOf(line).trim();
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const character = text[i];
    if (quote !== null) {
      if (character === '\\' && quote === '"') {
        i += 1;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === '#') return text.slice(0, i).trim();
  }
  return text;
}

function bracketAt(text, from) {
  let quote = null;
  let depth = 0;
  for (let i = from; i < text.length; i += 1) {
    const character = text[i];
    if (quote !== null) {
      if (character === '\\' && quote === '"') {
        i += 1;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (depth === 0 && character !== '{' && character !== '[') return i;
    if (depth === 0 && character !== '{' && character !== '[') return i;
    if (character === '{' || character === '[') depth += 1;
    if (character === '}' || character === ']') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitValues(text) {
  return splitAt(text, ',');
}

function splitAt(text, separator) {
  const parts = [];
  let quoted = null;
  let depth = 0;
  let head = 0;
  for (let i = 0; i < text.length; i += 1) {
    const character = text[i];
    if (quoted !== null) {
      if (character === '\\' && quoted === '"') {
        i += 1;
        continue;
      }
      if (character === quoted) quoted = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quoted = character;
      continue;
    }
    if (character === '{' || character === '[') depth += 1;
    if (character === '}' || character === ']') depth -= 1;
    if (character === separator && depth === 0) {
      parts.push(text.slice(head, i).trim());
      head = i + 1;
    }
  }
  parts.push(text.slice(head).trim());
  return parts.filter((part) => part !== '');
}

function scalarValue(plain, where) {
  if (/^"{3}[\s\S]*"{3}$/.test(plain) || /^'{3}[\s\S]*'{3}$/.test(plain)) return;
  if (/^"(?:[^"\\]|\\.)*"$/.test(plain) || /^'[^']*'$/.test(plain)) return;
  if (/^[-+]?(?:\d+(?:\.\d+)?(?:[eE][-+]?\d+)?|inf|nan)$/.test(plain)) return;
  if (/^(?:true|false)$/.test(plain)) return;
  if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[-+]\d{2}:\d{2})?)?$/.test(plain)) return;
  if (/^\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(plain)) return;
  throw new Error(`parseToml: ${where} carries a value this reader cannot place: ${plain}`);
}

function assertValue(text, where) {
  const plain = text.trim();
  if (!/^[\[{]/.test(plain)) {
    scalarValue(plain, where);
    return;
  }
  const close = bracketAt(plain, 0);
  if (close !== plain.length - 1) {
    throw new Error(`parseToml: ${where} carries a ${JSON.stringify(plain)} this reader cannot tell where it ends`);
  }
  for (const piece of splitValues(plain.slice(1, close))) {
    const pair = piece.match(/^(?:"(?:[^"\\]|\\.)*"|'[^']*'|[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)\s*=\s*([\s\S]*)$/);
    const value = plain[0] === '[' || pair === null ? piece : pair[1];
    assertValue(value, where);
  }
}

export function parseToml(text) {
  const tables = new Set();
  const pending = [];
  const flush = () => {
    const stated = pending.find((entry) => entry.key !== null);
    if (stated === undefined) {
      pending.length = 0;
      return;
    }
    const where = pending.map((entry) => entry.raw.trim()).join('\n');
    const rest = pending
      .slice(pending.indexOf(stated))
      .map((entry, index) => (index === 0 ? entry.text.slice(entry.keyLength) : entry.text))
      .join('\n')
      .trim();
    assertValue(rest, where);
    pending.length = 0;
  };
  for (const line of splitLines(text)) {
    const bare = contentOf(line).trim();
    if (bare.startsWith('[[') || bare.startsWith('[')) {
      const header = bare.match(/^(?:(?:\[\[([^\]]+)\]\])|(?:\[([^\]]+)\]))$/);
      if (header === null) {
        throw new Error(`parseToml: this reader cannot place the table header: ${bare}`);
      }
      flush();
      tables.add((header[1] ?? header[2]).trim());
      continue;
    }
    const content = contentLine(line);
    if (content === '') continue;
    const assigned = content.match(/^([A-Za-z0-9_.-]+)\s*=\s*/);
    if (assigned !== null) {
      flush();
      pending.push({ text: content, raw: line, key: assigned[1], keyLength: assigned[0].length });
    } else {
      pending.push({ text: content, raw: line, key: null, keyLength: 0 });
    }
    const first = pending.find((entry) => entry.key !== null);
    if (first === undefined) continue;
    const rest = pending
      .slice(pending.indexOf(first))
      .map((entry, index) => (index === 0 ? entry.text.slice(entry.keyLength) : entry.text))
      .join('\n');
    if (bracketAt(rest, 0) === -1) continue;
    flush();
  }
  flush();
  return tables;
}

function patchKey(line) {
  const match = contentOf(line).match(/^\s*([A-Za-z0-9_-]+)\s*=/);
  return match === null ? null : match[1];
}

/// A `[patch.crates-io]` table's own header stands in the same file and reads as no key, and every
/// line up to it ends the table before it: the table a tree states second is as much its word about a
/// card as the first, so both reach the mirror.
function patchTableRows(absorbedText) {
  const rows = [];
  let under = false;
  for (const line of splitLines(absorbedText).map(contentOf)) {
    if (line.trim().startsWith('[') && sentinelStem(line) === null) {
      under = line.trim() === '[patch.crates-io]';
      continue;
    }
    if (under) rows.push(line);
  }
  return rows;
}

function closesSegment(line) {
  return line.endsWith(' end') && sentinelStem(line)?.kind === 'end';
}

function carriedByRow(lines) {
  const carried = [];
  let under = false;
  for (const line of lines) {
    if (!under) {
      if (line.startsWith(SENTINEL_PREFIX) && !closesSegment(line)) {
        under = true;
        carried.push(line);
      }
      continue;
    }
    if (closesSegment(line)) break;
    carried.push(line);
  }
  return carried;
}

function patchGroupsOf(lines, snapshotName) {
  const entries = [];
  const held = [];
  const closes = [];
  for (const line of lines) {
    const key = patchKey(line);
    if (key !== null) {
      entries.push({ key, lines: [...held, line], closed: closes.length !== 0 || held.some((one) => closesSegment(one)) });
      held.length = 0;
      closes.length = 0;
      continue;
    }
    if (closesSegment(line)) closes.push(line);
    held.push(line);
  }
  if (entries.length === 0) return entries;
  const groups = [];
  for (const entry of entries) {
    if (entry.closed) continue;
    const own = carriedByRow(entry.lines);
    groups.push({ key: entry.key, lines: own.length === 0 ? entry.lines : own });
  }
  const seen = new Set();
  const twice = [];
  for (const group of groups) {
    if (seen.has(group.key)) twice.push(group.key);
    seen.add(group.key);
  }
  if (twice.length !== 0) {
    throw new Error(
      `host manifest: ${snapshotName} states \`${twice[0]}\` twice under \`[patch.crates-io]\`, and one key stands once in the ` +
        'mirror: two statements of one key are two instances of one crate, and nothing here lifts a card to one',
    );
  }
  return groups;
}

function assertConvergenceCarried(declaration, expected) {
  const kept = new Set();
  for (const { project, segments } of expected) {
    for (const key of segments.patchKeys ?? []) {
      kept.add(`${project.snapshotFile}\u0000${key}`);
    }
  }
  const carried = [];
  for (const { project } of expected) {
    const snapshotName = project.snapshotFile;
    const text = snapshotMemberText(project);
    if (!/^[ \t]*\[patch\.crates-io\]/m.test(text)) continue;
    for (const line of patchTableRows(text)) {
      const key = patchKey(line);
      if (key === null || !declaration.pathHeld.has(key)) continue;
      if (!/[\s{"']path\s*=/.test(line)) continue;
      carried.push(`${snapshotName}: ${key}`);
    }
  }
  if (carried.length !== declaration.pathHeld.size) {
    throw new Error(
      `[sync-absorbed-members] ${CONVERGENCE} names ${declaration.pathHeld.size} path-held crate(s), and the trees ` +
        `declare ${carried.length} of them:\n${carried.join('\n')}\n` +
        'A crate the trees no longer hold by a path edge would leave this step reporting an edge that is not there.',
    );
  }
  for (const one of carried) {
    const [snapshotName, key] = one.split(': ');
    const generated = kept.has(`${snapshotName}\u0000${key}`);
    if (!generated) {
      throw new Error(
        `[sync-absorbed-members] ${CONVERGENCE} names \`${key}\` path-held, and ${snapshotName}'s generated segment drops ` +
          'that edge: the path is what holds that one instance, so the edge stating it is the edge the mirror carries',
      );
    }
  }
}

function snapshotDeclaresWorkspaceText(text) {
  return /^[ \t]*\[workspace\]/m.test(text);
}

function seamMemberLines() {
  return [
    '# This repository\'s own seam crates. They take in no absorbed tree, so they are',
    '# written once here and named after no tree.',
    ...OWN_CRATES.map((entry) => `"${entry}",`),
  ];
}

function seamExcludeLines() {
  return [
    '# The bench every absorbed tree is laid on: a member there holds no card of its own, and cargo',
    '# reads it only as a member of the path edge a patch states.',
    '".lvpa/mirror/*",',
  ];
}

/// The host's own side of `[workspace.dependencies]`: one entry per key an own crate resolves
/// through `workspace = true`, written from `OWN_DEPENDENCIES` rather than from a crate's card.
/// Every line stands inside the segment's own markers: a note left outside them would read back
/// as the host's own word about this table.
function ownDependencyLines() {
  const rows = [];
  for (const [crate, entries] of OWN_DEPENDENCIES) {
    rows.push(`# ${crate}`);
    for (const [key, value] of entries) rows.push(`${key} = ${value}`);
  }
  return [
    ...rows,
    '# The entries this repository\'s own crates read through `workspace = true`.',
    '# They stand outside every absorbed segment: a key written here is a key no take rewrites.',
  ];
}

const REGIONS = [
  { key: 'absorbed members', file: 'manifest', holder: 'tree', table: 'workspace', array: 'members', padding: 0 },
  { key: 'seam members', file: 'manifest', holder: 'none', table: 'workspace', array: 'members', padding: 0 },
  { key: 'seam excludes', file: 'manifest', holder: 'none', table: 'workspace', array: 'exclude', padding: 0 },
  { key: 'absorbed excludes', file: 'manifest', holder: 'all', table: 'workspace', array: 'exclude', padding: 0 },
  { key: 'own workspace data', file: 'manifest', holder: 'none', table: 'workspace.dependencies', array: null, padding: 0 },
  { key: 'absorbed workspace data', file: 'manifest', holder: 'all', table: 'workspace.dependencies', array: null, padding: 0 },
  { key: 'absorbed patches', file: 'manifest', holder: 'tree', table: 'patch.crates-io', array: null, padding: 0 },
  { key: 'absorbed profiles', file: 'manifest', holder: 'all', table: null, array: null, padding: 0 },
  { key: 'absorbed byte fidelity', file: 'attributes', holder: 'tree', table: null, array: null, padding: 0 },
];

const MARKER_OPEN = ' (generated; do not edit by hand)';

function regionStem(key, holder) {
  return `${key}${holder === '' ? '' : `: ${holder}`}`;
}

function holdersOf(region, stem, declared, treeIds) {
  const holders = [];
  for (const holder of declared) {
    if (stem === regionStem(region.key, holder)) holders.push(holder);
  }
  if (stem === region.key && declared.has('')) holders.push('');
  if (region.holder === 'tree') {
    for (const treeId of treeIds) {
      if (stem === `${region.key} ${treeId}` || stem === `${region.key}: ${treeId}`) holders.push(treeId);
    }
    return holders;
  }
  if (region.holder === 'all' && stem === region.key) holders.push('');
  for (const treeId of treeIds) {
    if (stem === `${region.key} ${treeId}` || stem === `${region.key}: ${treeId}`) holders.push('');
  }
  return holders;
}

/// One span answers one region of the two that write the same table: the first region the table
/// is declared for takes the lines standing before any span the second region claims, so a host
/// segment and a generated one are told apart by their markers rather than by where they stand.
function holderOf(region, stem, declared, treeIds, seen) {
  const taken = seen === undefined ? [] : [...seen.values()];
  return holdersOf(region, stem, declared, treeIds).find((holder) => !taken.includes(holder));
}

function markerName(key, holder) {
  return `${SENTINEL_PREFIX} ${regionStem(key, holder)}`;
}

function markers(holder, key) {
  const name = markerName(key, holder);
  return {
    absent: `${name} absent`,
    begin: `${name}${MARKER_OPEN}`,
    end: `${name} end`,
  };
}

function sentinelStem(line) {
  const read = line.match(/^# \[upstream-sync\] (.+)$/);
  if (read === null) return null;
  if (read[1].endsWith(' (generated; do not edit by hand)')) {
    return { stem: read[1].slice(0, -' (generated; do not edit by hand)'.length), kind: 'open' };
  }
  if (read[1].endsWith(' end')) {
    return { stem: read[1].slice(0, -' end'.length), kind: 'end' };
  }
  if (read[1].endsWith(' absent')) {
    return { stem: read[1].slice(0, -' absent'.length), kind: 'absent' };
  }
  return { stem: read[1], kind: 'note' };}

function spansFor(content) {
  const spans = [];
  let cursor = 0;
  while (cursor < content.length) {
    const at = content.findIndex((line, index) => index >= cursor && ['open', 'absent'].includes(sentinelStem(line)?.kind));
    if (at === -1) break;
    const { stem, kind } = sentinelStem(content[at]);
    if (kind === 'absent') {
      spans.push({ from: at, to: at, stem });
      cursor = at + 1;
      continue;
    }
    const close = content.findIndex((line, index) => index > at && line === `# [upstream-sync] ${stem} end`);
    if (close === -1) throw new Error(`host manifest: end sentinel not found for ${content[at]}`);
    const inner = content
      .slice(at + 1, close)
      .some((line) => sentinelStem(line)?.kind === 'open');
    if (inner) {
      cursor = at + 1;
      continue;
    }
    spans.push({ from: at, to: close, stem });
    cursor = close + 1;
  }
  return spans;
}

export function writeRegions(manifestText, attributesText, sections, treeIds) {
  const files = new Map([
    ['manifest', { terminator: lineTerminator(manifestText), lines: splitLines(manifestText) }],
    ['attributes', { terminator: lineTerminator(attributesText), lines: splitLines(attributesText) }],
  ]);
  const namesOf = new Map();
  for (const region of REGIONS) {
    if (!files.has(region.file)) {
      throw new Error(`host manifest: ${region.key} names the file ${JSON.stringify(region.file)}, which this step does not write`);
    }
    namesOf.set(region.key, new Set(sections
      .filter((section) => section.key === region.key)
      .map(({ holder }) => holder)));
  }
  for (const region of REGIONS) {
    const file = files.get(region.file);
    const content = file.lines.map(contentOf);
    if (region.table !== null && !content.some((line) => line.trim() === `[${region.table}]`)) {
      throw new Error(`host manifest: ${region.key} stands nowhere and its table [${region.table}] is not in the file`);
    }
    if (region.array !== null && arrayAnchor(content, region.array, region.table === null ? 0 : content.findIndex((line) => line.trim() === `[${region.table}]`) + 1) === -1) {
      throw new Error(`host manifest: ${region.key} stands nowhere and its array ${region.array} = [ is not in the file`);
    }
  }
  const claimed = new Set();
  const found = new Map();
  const spans = new Map([...files].map(([name, file]) => [name, spansFor(file.lines.map(contentOf))]));
  const seen = new Map();
  for (const region of REGIONS) {
    for (const span of spans.get(region.file)) {
      if (claimed.has(`${region.file}\u0000${span.stem}`)) continue;
      const holder = holderOf(region, span.stem, namesOf.get(region.key), treeIds, seen.get(`${region.file}\u0000${span.stem}`));
      if (holder === undefined) continue;
      const at = `${region.file}\u0000${regionStem(region.key, holder)}`;
      if (region.holder === 'all' && found.has(at)) {
        claimed.add(`${region.file}\u0000${span.stem}`);
        continue;
      }
      if (found.has(at)) {
        throw new Error(`host manifest: ${regionStem(region.key, holder)} stands more than once in ${region.file}, and one region stands once`);
      }
      claimed.add(`${region.file}\u0000${span.stem}`);
      const taken = seen.get(`${region.file}\u0000${span.stem}`) ?? [];
      seen.set(`${region.file}\u0000${span.stem}`, [...taken, holder]);
      found.set(at, { region, span, holder });
    }
  }
  const rank = (file, region, holder) => {
    const span = found.get(`${file}\u0000${regionStem(region.key, holder)}`);
    return span === undefined ? Number.MAX_SAFE_INTEGER : span.span.from;
  };
  const located = { manifest: new Map(), attributes: new Map() };
  for (const [name, entry] of found) {
    const [file] = name.split('\u0000');
    const at = entry.region.key;
    if (!located[file].has(at)) located[file].set(at, []);
    located[file].get(at).push(entry);
  }
  const all = [...found.values()];
  const plans = [];
  for (const [name, file] of files) {
    let cursor = 0;
    for (const region of REGIONS.filter((entry) => entry.file === name)) {
      const held = [...(located[name].get(region.key) ?? [])].sort((left, right) => left.span.from - right.span.from);
      const owned = sections
        .filter((entry) => entry.key === region.key)
        .sort((left, right) => rank(name, region, left.holder) - rank(name, region, right.holder));
      const live = owned.filter((section) => section.body !== null).length;
      const blocks = owned.map((section) => ({
        holder: section.holder,
        rows: sectionBlock(section).map((line) => line + file.terminator),
      }));
      if (held.length === 0) {
        const at = insertionPoint(file.lines, region, cursor);
        plans.push({ file: name, region, blocks, at: at.at, span: null, live, swallowed: [], claimedRows: [] });
        if (live > 0) cursor = at.at;
        continue;
      }
      const from = held[0].span.from;
      const to = held[held.length - 1].span.to;
      const header = region.table === null ? -1 : file.lines.findIndex((line) => contentOf(line).trim() === `[${region.table}]`);
      const inner = header !== -1 && header > from && header < to
        ? closingBracket(file.lines.map(contentOf), header, to + 1)
        : -1;
      const end = inner === -1 || !region.endsAtTable ? to : inner;
      const claimedRows = region.endsAtTable && end !== to
        ? [...Array(end - from + 1).keys()].map((offset) => from + offset)
        : [];
      const swallowed = all.filter(
        (entry) =>
          entry.region.file === name &&
          entry.region.key !== region.key &&
          held.some((own) => entry.span.from > own.span.from && entry.span.to <= own.span.to),
      );
      plans.push({
        file: name,
        region,
        blocks,
        at: from,
        span: { from: end, to },
        live,
        swallowed,
        claimedRows,
        slots: held.map((entry) => ({ from: entry.span.from, to: entry.span.to, holder: entry.holder })),
      });
    }
  }
  for (const plan of plans) {
    if (plan.swallowed.length === 0) continue;
    throw new Error(
      `host manifest: ${plan.region.key} would take in ${plan.swallowed.map((entry) => entry.region.key).join(', ')}, ` +
        'which stand under other keys, and one region replaces only its own lines',
    );
  }
  const claim = new Map();
  for (const plan of plans) {
    if (plan.live === 0) continue;
    for (const at of plan.claimedRows.length === 0 ? [plan.at] : plan.claimedRows) {
      const held = claim.get(`${plan.file}\u0000${at}`);
      if (held !== undefined && (plan.span === null || held.region.key !== plan.region.key)) {
        throw new Error(
          `host manifest: ${held.region.key} and ${plan.region.key} both write line ${at} in the ${plan.file} file, ` +
            'and one line answers one region',
        );
      }
      claim.set(`${plan.file}\u0000${at}`, plan);
    }
  }
  const edits = [];
  for (const plan of plans) {
    if (plan.span === null) {
      const rows = plan.blocks.flatMap((block) => block.rows);
      if (rows.length > 0) {
        edits.push({ file: plan.file, from: plan.at + 1, to: plan.at, rows });
      }
      continue;
    }
    for (const slot of plan.slots) {
      const rows = plan.blocks.filter((block) => block.holder === slot.holder).flatMap((block) => block.rows);
      edits.push({ file: plan.file, from: slot.from, to: slot.from === plan.span.from ? plan.span.to : slot.to, rows });
    }
  }
  for (const edit of edits.sort((left, right) => right.from - left.from)) {
    files.get(edit.file).lines.splice(edit.from, edit.to - edit.from + 1, ...edit.rows);
  }
  return { manifest: files.get('manifest').lines.join('\n'), attributes: files.get('attributes').lines.join('\n') };
}

function insertionPoint(lines, region, cursor) {
  const content = lines.map(contentOf);
  const header =
    region.table === null
      ? content.length
      : content.findIndex((line) => line.trim() === `[${region.table}]`) + 1;
  if (header <= 0) {
    throw new Error(`host manifest: ${region.key} stands nowhere and its table [${region.table}] is not in the file`);
  }
  const close = nextHeader(content, header);
  if (region.array === null) return { kind: 'at', at: Math.max(cursor, close - 1) };
  const opened = arrayAnchor(content, region.array, header);
  if (opened === -1) {
    throw new Error(`host manifest: ${region.key} stands nowhere and its array ${region.array} = [ is not in the table`);
  }
  const shut = closingBracket(content, opened, close);
  if (shut === -1) {
    throw new Error(`host manifest: ${region.array} = [ is never closed in the table`);
  }
  const at = Math.max(cursor, shut - 1);
  return { kind: 'at', at };
}

function closingBracket(content, from, limit) {
  let depth = 0;
  for (let i = from; i < limit; i += 1) {
    const line = content[i];
    for (const character of line) {
      if (character === '[') depth += 1;
      if (character === ']') {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

function nextHeader(content, from) {
  for (let i = from; i < content.length; i += 1) {
    if (content[i].trim().startsWith('[')) return i;
  }
  return content.length;
}

function generatedNote(snapshotName) {
  return [
    `# Generated by upstream-sync from ${snapshotName}.`,
    '# The host workspace root adopts these entries verbatim. Do not edit by hand:',
    '# the next take regenerates the segment and any edit here is lost.',
  ];
}

function dataNote(snapshotNames) {
  return [
    '# Dependency entries the absorbed crates resolve through `workspace = true`.',
    '# Only keys the host root does not already define are listed, and one key stands once:',
    '# where two trees both name it, the entry below stands only when one range admits both,',
    '# and a note above the entry says which trees it came from.',
    `# Generated by upstream-sync from ${snapshotNames.join(' and ')}.`,
  ];
}

function arrayAnchor(content, name, from) {
  const open = new RegExp(`^\\s*${name}\\s*=\\s*\\[`);
  const limit = nextHeader(content, from);
  for (let i = from; i < limit; i += 1) {
    if (open.test(content[i])) return i;
  }
  return -1;
}

function sectionBlock(section) {
  const { marker, body } = section;
  return body === null
    ? [marker.absent]
    : [
      marker.begin,
      ...body,
      ...Array(section.padding).fill(''),
      marker.end,
    ];
}

/// The members and excludes a snapshot states that the tree at `treeRoot` does not carry as a directory: a member
/// is a directory the tree has, and an entry naming none is the tree's later word about a crate it dropped. The root
/// is the mirror, which is the tree as the merge wrote it and the strip left it: the entries the strip takes down are
/// artifacts rather than members, so the mirror is the one reading of what that tree carries, and a tree with no mirror
/// has none to read.
function staleSnapshotEntries(snapshotText, sourceName, treeRoot) {
  const stale = [];
  if (!snapshotDeclaresWorkspaceText(snapshotText)) return stale;
  for (const array of ['members', 'exclude']) {
    for (const entry of readStringArray(snapshotText, array, sourceName)) {
      const target = join(treeRoot, ...entry.split('/'));
      let present = false;
      try {
        present = statSync(target).isDirectory();
      } catch {
        present = false;
      }
      if (!present) stale.push({ array, entry });
    }
  }
  return stale;
}

/// The snapshot as this pass reads it: every entry whose directory the tree does not carry left out, because a member
/// is a directory the tree has and the mirror the member list is read off is the tree the take landed. A snapshot a
/// tree has moved a long way past names a members array that is stale whole, and the pruned text is the reading every
/// segment below is built from rather than a correction applied beside the one that throws.
function prunedSnapshot(snapshotText, stale, sourceName) {
  const gone = new Set(stale.map(({ array, entry }) => `${array}\u0000${entry}`));
  const lines = splitLines(snapshotText);
  const out = [];
  let array = null;
  for (const line of lines) {
    const opened = contentOf(line).match(/^\s*(members|exclude)\s*=\s*\[/);
    if (opened) {
      array = opened[1];
      out.push(line);
      continue;
    }
    if (array !== null && /^\s*\]/.test(contentOf(line))) {
      array = null;
      out.push(line);
      continue;
    }
    if (array !== null) {
      const quoted = contentOf(line).trim().match(/^"([^"]+)"\s*,?$/);
      if (quoted && gone.has(`${array}\u0000${quoted[1]}`)) continue;
    }
    out.push(line);
  }
  const text = out.join('\n');
  if (!snapshotDeclaresWorkspaceText(text)) return text;
  if (readStringArray(snapshotText, 'members', sourceName).length !== 0 && readStringArray(text, 'members', sourceName).length === 0) {
    throw new Error(
      `${sourceName}: pruning every stale entry would leave the members array empty. That describes a tree with no crates at all`,
    );
  }
  return text;
}

function buildByteFidelityLines(project) {
  return [`${mirrorMember(project, '')}/** -text`];
}

function tableLinesWithoutComments(text, table) {
  return tableLines(text, table).filter((line) => !/^\s*#/.test(line) && line.trim() !== '');
}

function rewritePathValues(line, replacer) {
  const valuePath = new RegExp(`("|')([^"']+)("|')`, 'g');
  return line.replace(valuePath, (match, open, target, close) => replacer(open, target, close, line));
}

function reRootPathValue(open, target, close, line, base) {
  const normalized = target.replace(/\\/g, '/');
  const local = isFilePath(line) && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized) && !normalized.startsWith('$');
  if (!local) return `${open}${normalized}${close}`;
  return normalized.startsWith(`${base}/`) || normalized === base
    ? `${open}${normalized}${close}`
    : `${open}${base}/${normalized}${close}`;
}

function isFilePath(line) {
  return /(^|[\s{,])(path|members|exclude|default-members)\s*=/.test(line);
}

function crateBase(project) {
  return [project.root, packageDirectory(project)].filter((segment) => segment !== '').join('/');
}

function entryReachesShell(project) {
  const fronts = frontendRoots(project).map((root) => (root === '.' ? project.root : `${project.root}/${root}`));
  for (const entry of crateTargets(project)) {
    for (const front of fronts) {
      if (entry === front || entry.startsWith(`${front}/`)) return true;
    }
  }
  return false;
}

function crateTargets(project) {
  const root = mirrorRoot(project);
  const entries = [];
  let holdsTargets = false;
  for (const line of splitLines(snapshotMemberText(project)).map(contentOf)) {
    const trimmed = line.trim();
    const header = trimmed.match(/^\[([^\]]+)\]$/);
    if (header !== null) {
      holdsTargets = /(?:^|\.)(?:package|lib|bin|example|test|bench)$/.test(header[1].trim());
      continue;
    }
    if (!holdsTargets || trimmed === '' || trimmed.startsWith('#')) continue;
    const assigned = trimmed.match(/^([A-Za-z0-9_-]+)\s*=/);
    if (assigned === null || assigned[1] !== 'path') continue;
    const quoted = trimmed.slice(assigned[0].length).trim().match(/^"([^"]*)"$/);
    if (quoted === null) continue;
    const target = quoted[1].replace(/\\/g, '/');
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target) || target.startsWith('$')) continue;
    const resolved = target.startsWith('/') ? target : `${root}/${target}`;
    const inside = [];
    for (const part of resolved.split('/')) {
      if (part === '' || part === '.') continue;
      if (part === '..') inside.pop();
      else inside.push(part);
    }
    const at = inside.join('/');
    if (!at.startsWith(`${root}/`)) continue;
    entries.push(at.slice(root.length + 1));
  }
  return entries;
}

/// The edges a tree's patch table states that this repository does not carry: the tree's own fork of a crate the window
/// resolves, which stands at the series the tree took it at and not at the series the graph this repository builds
/// resolves. A patch edge answers the series, so an edge left here answers a series the mirror's own cards refuse, and
/// the patch table is where this repository's edges stand rather than where a tree's difference is papered over.
const PATCH_UNCARRIED = ['tao', 'wry'];

/// A tree's `[patch.crates-io]` reaches the mirror only when the mirror carries that tree's crate as a
/// member: a patch table is the tree's own answer about its own card, and a crate whose card the mirror
/// does not carry answers nothing here. A tree carried as a frontend payload has no such crate, so its
/// table is read and stated rather than carried.
function buildPatchLines(absorbedText, sourceName, project) {
  const stated = mechanism(project) === 'cargo-workspace' || project.sync?.backendPackage !== undefined;
  if (!stated && !/^[ \t]*\[patch\.crates-io\]/m.test(absorbedText)) return null;
  if (!stated) {
    throw new Error(
      `${sourceName}: [patch.crates-io] states edges and ${project.id} reaches the mirror as a frontend payload alone, so no member ` +
        "of the mirror is that table's crate: an edge written here would answer for a card the workspace does not carry",
    );
  }
  const rows = patchTableRows(absorbedText);
  const base = mirrorMember(project, crateBase(project).slice(project.root.length).replace(/^\//, ''));
  const rerooted = [];
  /// The comments above one edge are that edge's own words, so a comment stands in the card only once the edge below it
  /// does: a block gathered for a key this table does not carry leaves with that key and is never written orphaned.
  const open = [];
  let treeLocal = 0;
  for (const line of rows) {
    if (line.trim() === '') continue;
    if (line.trim().startsWith('#')) {
      open.push(line);
      continue;
    }
    const key = patchKey(line);
    if (key !== null && PATCH_UNCARRIED.includes(key)) {
      open.length = 0;
      continue;
    }
    const next = rewritePathValues(line, (quote, target, close, current) =>
      reRootPathValue(quote, target, close, current, base));
    if (next !== line) treeLocal += 1;
    rerooted.push(...open.splice(0), next);
  }
  if (treeLocal === 0) {
    throw new Error(
      `${sourceName}: [patch.crates-io] carries no tree-local path entry to re-root. ` +
        'A patch edge whose path the mirror does not re-root reaches a directory the mirror does not carry',
    );
  }
  return rerooted;
}

function profileTables(absorbedText) {
  const lines = splitLines(absorbedText).map(contentOf);
  const tables = [];
  let current = null;
  for (const line of lines) {
    const header = line.match(/^\s*(\[\[?)([^\]]+)(\]\]?)\s*$/);
    if (header) {
      current = header[1] === '[' && header[2].trim().startsWith('profile.') ? { header: line, body: [] } : null;
      if (current !== null) tables.push(current);
      continue;
    }
    if (current !== null) current.body.push(line);
  }
  const blocks = [];
  for (const table of tables) {
    const body = [];
    let comment = [];
    for (const line of table.body) {
      if (/^\s*#/.test(line)) {
        comment.push(line);
        continue;
      }
      if (line.trim() === '') {
        comment = [];
        continue;
      }
      body.push(...comment, line);
      comment = [];
    }
    if (body.length > 0) blocks.push([table.header, ...body]);
  }
  return blocks;
}

function bare(value) {
  const text = String(value);
  const quoted = text.match(/^"([^"]*)"$/) ?? text.match(/^'([^']*)'$/);
  return quoted === null ? text : quoted[1];
}

function profileHeader(line) {
  const header = line.trim().match(/^\[(profile\..+)\]$/);
  if (header === null) {
    throw new Error(`profile: ${JSON.stringify(line)} is not a profile table header this step can carry`);
  }
  const segments = [];
  let segment = '';
  let quote = null;
  for (const character of header[1]) {
    if (quote !== null) {
      if (character === quote) {
        quote = null;
        continue;
      }
      segment += character;
      continue;
    }
    if (character === '"' || character === "'") {
      if (segment.trim() !== '') {
        throw new Error(`profile: ${JSON.stringify(line)} opens a quote inside a segment, which this step cannot carry`);
      }
      quote = character;
      continue;
    }
    if (character === '.') {
      segments.push(segment);
      segment = '';
      continue;
    }
    segment += character;
  }
  if (quote !== null) {
    throw new Error(`profile: ${JSON.stringify(line)} leaves a quote unclosed`);
  }
  segments.push(segment);
  const rebuilt = segments.map((entry) => {
    const name = entry.trim();
    if (name === '') {
      throw new Error(`profile: ${JSON.stringify(line)} carries an empty segment, which names no table`);
    }
    return /^[A-Za-z0-9_-]+$/.test(name) ? name : JSON.stringify(name);
  });
  return `[${rebuilt.join('.')}]`;
}

const PROFILE_ORDER = ['opt-level', 'debug', 'strip', 'debug-assertions', 'overflow-checks', 'lto', 'panic', 'incremental', 'codegen-units', 'rpath'];

const PROFILE_STRICTER = {
  'opt-level': (strict) => {
    const rank = (value) => {
      const plain = bare(value);
      const named = { z: -1, s: 0, 0: 1, 1: 2, 2: 3, 3: 4 };
      if (Object.prototype.hasOwnProperty.call(named, plain)) return named[plain];
      return Number.isNaN(Number(plain)) ? undefined : Number(plain) + 1;
    };
    const left = rank(strict.left);
    const right = rank(strict.right);
    if (left === undefined || right === undefined) {
      throw new Error(`profile: \`opt-level\` is ${JSON.stringify(strict.left)} in one tree and ${JSON.stringify(strict.right)} in the other, and this step knows no order between them`);
    }
    return left >= right ? strict.left : strict.right;
  },
  lto(strict) {
    const rank = { false: 0, off: 0, 'thin': 1, thin: 1, 'fat': 2, fat: 2, true: 2, on: 2 };
    const left = rank[bare(strict.left)];
    const right = rank[bare(strict.right)];
    if (left === undefined || right === undefined) {
      throw new Error(`profile: \`lto\` is ${JSON.stringify(strict.left)} in one tree and ${JSON.stringify(strict.right)} in the other, and neither is stricter than the other`);
    }
    return left >= right ? strict.left : strict.right;
  },
  inherits(strict) {
    if (bare(strict.left) !== bare(strict.right)) {
      throw new Error(`profile: the two trees inherit this profile from ${JSON.stringify(strict.left)} and ${JSON.stringify(strict.right)}, and two parents are not one profile`);
    }
    return strict.left;
  },
  'codegen-units': (strict) => {
    const left = Number(bare(strict.left));
    const right = Number(bare(strict.right));
    if (Number.isNaN(left) || Number.isNaN(right)) {
      throw new Error(`profile: \`codegen-units\` is ${JSON.stringify(strict.left)} in one tree and ${JSON.stringify(strict.right)} in the other, and this step knows no order between them`);
    }
    return left <= right ? strict.left : strict.right;
  },
  debug(strict) {
    const rank = { false: 0, off: 0, 0: 0, 'line-tables-only': 1, limited: 2, true: 3, full: 4, 2: 4 };
    const left = rank[bare(strict.left)];
    const right = rank[bare(strict.right)];
    if (left === undefined || right === undefined) {
      throw new Error(`profile: \`debug\` is ${JSON.stringify(strict.left)} in one tree and ${JSON.stringify(strict.right)} in the other, and neither is stricter than the other`);
    }
    return left >= right ? strict.left : strict.right;
  },
};

function parseBoolean(value) {
  const plain = bare(value);
  if (plain === 'true') return true;
  if (plain === 'false') return false;
  return null;
}

function strictlyBetter(key, left, right) {
  if (bare(left) === bare(right)) return left;
  if (key === 'panic') {
    throw new Error(`profile: \`panic\` is ${JSON.stringify(left)} in one tree and ${JSON.stringify(right)} in the other, and no value is stricter than the other`);
  }
  const rule = PROFILE_STRICTER[key];
  if (rule !== undefined) return rule({ left, right });
  const leftIsBoolean = parseBoolean(left) !== null;
  const rightIsBoolean = parseBoolean(right) !== null;
  if (leftIsBoolean && rightIsBoolean) {
    return parseBoolean(left) ? left : right;
  }
  if (key === 'incremental') {
    return parseBoolean(left) === false ? left : right;
  }
  throw new Error(
    `profile: \`${key}\` is ${JSON.stringify(left)} in one tree and ${JSON.stringify(right)} in the other, and this step knows no order between them`,
  );
}

function profileValue(line) {
  const at = line.indexOf('=');
  return { key: line.slice(0, at).trim(), value: line.slice(at + 1).trim() };
}

function mergeProfileTables(collected) {
  const merged = new Map();
  for (const { snapshotName, blocks } of collected) {
    for (const block of blocks) {
      const header = profileHeader(block[0]);
      const entries = block
        .slice(1)
        .map((line) => rewritePathValues(line, (open, target, close, current) => reRootPathValue(open, target, close, current, '')))
        .filter((line) => !/^\s*#/.test(line) && line.trim() !== '');
      if (!merged.has(header)) {
        merged.set(header, { trees: [snapshotName], entries: new Map() });
      }
      const table = merged.get(header);
      if (!table.trees.includes(snapshotName)) table.trees.push(snapshotName);
      for (const line of entries) {
        const { key, value } = profileValue(line);
        if (!table.entries.has(key)) {
          table.entries.set(key, { value, from: snapshotName });
          continue;
        }
        const held = table.entries.get(key);
        const better = strictlyBetter(key, held.value, value);
        if (better === null) {
          throw new Error(
            `profile: ${header} \`${key}\` is ${JSON.stringify(held.value)} in ${held.from} and ${JSON.stringify(value)} in ` +
              `${snapshotName}, and neither is the stricter value, so the two trees cannot be one profile`,
          );
        }
        table.entries.set(key, { value: better, from: held.from });
      }
    }
  }
  const order = (key) => {
    const at = PROFILE_ORDER.indexOf(key);
    return at === -1 ? PROFILE_ORDER.length : at;
  };
  const rows = [];
  for (const [header, table] of merged) {
    const keys = [...table.entries.keys()].sort((a, b) => order(a) - order(b));
    const sources = table.trees.length === 1
      ? `carried by ${table.trees[0]}, the only tree that declares it`
      : `${table.trees.join(' and ')} both declare it: every key both declare holds the stricter of the two values, and a key only one declares stands as it is`;
    rows.push('', header, `# [upstream-sync] ${sources}`);
    for (const key of keys) rows.push(`${key} = ${table.entries.get(key).value}`);
  }
  return rows;
}

function buildProfileLines(collected) {
  const withBlocks = collected.filter(({ blocks }) => blocks.length > 0);
  if (withBlocks.length === 0) return null;
  const rows = mergeProfileTables(withBlocks);
  return [
    '# Profiles the absorbed crates declare: a profile is a workspace-wide setting, so',
    '# a crate root cargo would ignore carries each one here instead, and two trees that',
    '# declare the same profile become one table rather than two answers to one setting.',
    ...rows,
  ];
}

function ownDependencyEntries(absorbedText, hostOwn, snapshotName) {
  const declared = /^[ \t]*\[workspace\.dependencies\]/m.test(absorbedText)
    ? tableEntries(absorbedText, 'workspace.dependencies').filter((entry) => !hostOwn.has(entry.key))
    : [];
  const demanded = new Set(workspaceTrueDemands());
  const reached = declared.filter((entry) => demanded.has(entry.key) || demanded.has(renamedPackage(entry.value)));
  for (const entry of declared) {
    if (reached.includes(entry)) continue;
    console.log(
      `[sync-absorbed-members] ${snapshotName}: [workspace.dependencies] \`${entry.key}\` stands reached by no member of any ` +
        'absorbed tree as `workspace = true`, so the mirror generates no entry for it and the key stays in the manifest that ' +
        'declares it',
    );
  }
  return {
    entries: [
      ...reached.map((entry) => ({ ...entry, origin: 'workspace' })),
      ...directDependencyEntries(snapshotName).map((entry) => ({ ...entry, origin: 'card' })),
    ],
    hostOwn,
  };
}

/// The tables an edge belongs to the whole workspace through. A `[target.'cfg(...)'.dependencies]` table is
/// not one of them: it answers for the targets its condition names alone, so a version stated there is one
/// graph's answer for part of a build rather than a demand every member carries, and folding it into the
/// workspace table would pin the targets the condition leaves out. `[dev-dependencies]` is not one either:
/// it answers test and bench targets, and the strip takes both down, so a card's dev edge is no demand the
/// workspace states -- it is the table `landedCardText` drops whole.
const DEPENDENCY_TABLES = /^\[(dependencies|build-dependencies)\]$/;

/// A card the tree's own `exclude` names is one member no longer. It holds a lock of its own, so no lock the
/// tree's members resolve reaches it: the one edge table lands no series on its card, and a demand read out of
/// its pins stands over the members as a series the workspace never carried. A key the one table does land is
/// the table's word over the card's, so that row stands and the workspace carries the table's series.
///
/// A card neither list names is a crate the tree's workspace resolves as a directory of its own, so its pins
/// are demands the one lock answers as the members' are, and the one table lands its series on that card.
///
/// An edge a card writes for itself states the version it needs where `workspace = true` states only that
/// the workspace answers it: the version is what the mirror compares, so a card's own version is one of
/// the ranges the mirror holds against the rest rather than an edge the `[workspace.dependencies]` entry
/// above it answers alone.
///
/// An `optional` edge answers one card's feature face, and Cargo refuses an optional entry in
/// `[workspace.dependencies]` outright: the crate is not a dependency of every member, so the table that
/// states what every member carries cannot hold it.
function directDependencyEntries(snapshotName) {
  const entries = [];
  for (const project of absorbedProjects()) {
    const cards = memberTexts(project);
    const root = cards.find((card) => card.where === TREE_MANIFEST);
    const listed = root === undefined ? [] : readStringArray(root.text, 'members', snapshotName);
    const excludes = root === undefined ? [] : readStringArray(root.text, 'exclude', snapshotName);
    for (const { where, text } of cards) {
      const directory = where.split('/').slice(0, -1).join('/');
      const standing = directory === ''
        ? MEMBER
        : excludes.some((entry) => directory === entry || directory.startsWith(`${entry}/`))
          ? EXCLUDED
          : listed.some((entry) => directory === entry || directory.startsWith(`${entry}/`))
            ? MEMBER
            : UNLISTED;
      let under = false;
      for (const line of splitLines(text).map(contentOf)) {
        const trimmed = line.trim();
        if (trimmed.startsWith('[')) {
          const header = trimmed.match(/^\[([^\]]+)\]$/);
          under = header !== null && DEPENDENCY_TABLES.test(`[${header[1].trim()}]`);
          continue;
        }
        if (!under) continue;
        const stated = line.match(/^(\s*)([A-Za-z0-9_-]+)\s*=\s*(.*)$/);
        if (stated === null) continue;
        const key = stated[2];
        const value = stated[3].trim();
        if (/^\{[^}]*\bworkspace\s*=\s*true/.test(value)) continue;
        if (/\boptional\s*=\s*true/.test(value)) continue;
        if (dependencyValue({ value }).version === null) continue;
        if (standing === EXCLUDED && landedSeries(key) === null) continue;
        entries.push({
          key,
          indent: stated[1],
          value,
          lines: [line],
          standing,
          from: standing === UNLISTED
            ? `${snapshotName} at the card edge of a crate the tree lists under neither \`members\` nor \`exclude\`, \`${key} = ${value}\``
            : standing === EXCLUDED
              ? `${snapshotName} at the card edge of a crate the tree lists as \`exclude\`, \`${key} = ${value}\``
              : `${snapshotName} at the member card edge \`${key} = ${value}\``,
        });
      }
    }
  }
  return entries;
}

function renamedPackage(value) {
  const named = value.match(/package\s*=\s*"([^"]*)"/);
  return named === null ? '' : named[1];
}

function memberTexts(project) {
  const held = snapshotSections(project);
  const texts = [];
  for (const [where, section] of held) {
    if (where.split('/').pop() !== TREE_MANIFEST) continue;
    texts.push({ where, text: section.text });
  }
  return texts;
}

function workspaceTrueDemands() {
  const demanded = new Set();
  for (const project of absorbedProjects()) {
    for (const { text } of memberTexts(project)) {
      for (const line of splitLines(text).map(contentOf)) {
        const match = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*\{\s*workspace\s*=\s*true/);
        if (match !== null) demanded.add(match[1]);
      }
    }
  }
  return demanded;
}

/// The ranges the host root states for itself, read at the one boundary a taken tree's resolved graph is read
/// through: a card written by hand from the same table it is compared against answers nothing.
export function hostDeclaredRanges() {
  const ranges = new Map();
  const text = readFileSync(HOST_MANIFEST, 'utf8');
  for (const entry of tableEntries(text, 'workspace.dependencies')) {
    const value = dependencyValue(entry);
    if (value.version === null) continue;
    ranges.set(entry.key, value.version);
  }
  return ranges;
}

function dependencyValue(entry) {
  const version = entry.value.match(/version\s*=\s*"([^"]*)"/);
  if (version !== null) {
    const rest = entry.value
      .replace(/^\{/, '')
      .replace(/\}$/, '')
      .replace(/version\s*=\s*"[^"]*"\s*,?/, '')
      .replace(/,\s*$/, '')
      .trim();
    return { kind: 'table', version: version[1], rest };
  }
  const bare = entry.value.match(/^"([^"]*)"$/);
  if (bare !== null) return { kind: 'bare', version: bare[1], rest: '' };
  return { kind: 'opaque', version: null, rest: entry.value };
}

function unpinnedRest(rest) {
  if (!/\bgit\s*=\s*["']/.test(rest)) return rest;
  const pin = String.raw`\b(?:rev|tag)\s*=\s*['"][^'"]*['"]`;
  const released = rest
    .replace(new RegExp(`${pin}\\s*,\\s*`), '')
    .replace(new RegExp(`,\\s*${pin}`), '')
    .replace(new RegExp(`\\{\\s*${pin}\\s*\\}`), '{}')
    .trim();
  if (new RegExp(pin).test(released)) {
    throw new Error(
      `workspace data: ${JSON.stringify(rest)} pins a git dependency in a place this step cannot lift out of one line, ` +
        'and the tree it stands in is read as it is',
    );
  }
  return released.trim();
}

function renderDependency(key, merged) {
  const { kind, version, rest, lines, rewritten } = merged;
  if (!rewritten) return lines;
  if (kind === 'bare') return [`${key} = "${version}"`];
  const parts = [`version = "${version}"`];
  if (rest !== '') parts.push(rest);
  return [`${key} = { ${parts.join(', ')} }`];
}

function renderDependencyRows(merged) {
  if (merged === null) return null;
  for (const [key, entry] of merged) {
    if (unpinnedRest(entry.rest) !== entry.rest) {
      throw new Error(
        `workspace data: \`${key}\` stands in the mirror from a git entry, and the pin on it is not something this step ` +
          'lifts out of one line, so no copy of that edge reaches the host root',
      );
    }
  }
  const rows = [];
  for (const [key, entry] of merged) {
    if (entry.cardStood && entry.cards.length !== 0) {
      console.log(
        `[sync-absorbed-members] \`${key}\` is stated by ${entry.cards.join(' and ')} as a member's own edge and by the ` +
          `[workspace.dependencies] table: the host manifests are written from the tables alone, so the member cards keep ` +
          `the words ${JSON.stringify(entry.version)} that the mirror's graph resolves`,
      );
    }
    if (entry.trees.length > 1) {
      rows.push(
        `# [upstream-sync] ${key} is named by ${entry.trees.join(' and ')}: the entry below states ` +
          `${JSON.stringify(entry.version)}`,
      );
    }
    rows.push(...renderDependency(key, entry));
  }
  return rows;
}

/// The mirror's graph is read through the one pass every reading of a graph in this repository
/// shares: the cards are landed at the series the edge table states, cargo reads the graph off
/// them, and the cards go back the way their trees wrote them whatever that reading answered. A
/// graph read off the trees' own cards is not the graph this repository builds from.
function resolveMirrorGraph() {
  let stdout;
  try {
    stdout = resolveGraph({
      command: 'sync-absorbed-members',
      cwd: HOST_ROOT,
      environment: wrapperEnvironment(),
      offline: true,
      noDeps: false,
      quiet: true,
    });
  } catch (error) {
    throw new Error(
      `[sync-absorbed-members] the mirror graph does not resolve, so this step cannot tell whether the two trees ` +
        `share one answer: ${error.message}`,
    );
  }
  const meta = JSON.parse(stdout);
  const versionOf = new Map();
  const holders = new Map();
  const manifestOf = new Map();
  for (const pkg of meta.packages) {
    const manifest = String(pkg.manifest_path ?? '').replace(/\\/g, '/');
    manifestOf.set(`${pkg.name} ${pkg.version}`, manifest);
    if (pkg.source === null || pkg.source === undefined) continue;
    if (!versionOf.has(pkg.name)) versionOf.set(pkg.name, new Set());
    versionOf.get(pkg.name).add(pkg.version);
  }
  const roots = absorbedProjects().map((project) => ({
    id: project.id,
    path: `${mirrorRoot(project).replace(/\\/g, '/')}/`,
  }));
  const treeOf = (path) => roots.find((root) => path === root.path.replace(/\/$/, '') || path.startsWith(root.path))?.id ?? null;
  for (const pkg of meta.packages) {
    for (const dep of pkg.dependencies ?? []) {
      if (!versionOf.has(dep.name)) continue;
      if (!holders.has(dep.name)) holders.set(dep.name, []);
      holders.get(dep.name).push({
        from: `${pkg.name} ${pkg.version}`,
        req: dep.req ?? '',
        path: resolve(String(pkg.manifest_path ?? '').replace(/\\/g, '/'), '..').replace(/\\/g, '/'),
        tree: treeOf(resolve(String(dep.path ?? pkg.manifest_path ?? '').replace(/\\/g, '/'), '..').replace(/\\/g, '/')),
      });
    }
  }
  const pending = new Map();
  for (const [name, from] of holders) {
    for (const demand of from) {
      if (demand.tree === null) continue;
      const root = roots.find((candidate) => candidate.id === demand.tree);
      pending.set(`${root.path.replace(/\/$/, '')}\u0000${name}`, demand.req);
    }
  }
  return { versionOf, holders, manifestOf, pending };
}

function declaredRanges(collected, key) {
  const ranges = [];
  for (const { snapshotName, entries } of collected) {
    for (const entry of entries ?? []) {
      if (entry.key !== key) continue;
      const value = dependencyValue(entry);
      if (value.version === null) continue;
      ranges.push({ snapshotName, version: value.version });
    }
  }
  return ranges;
}

function isDeclaringTree(collected, treeId) {
  const project = absorbedProjects().find((candidate) => candidate.id === treeId);
  if (project === undefined) return false;
  return collected.some(({ snapshotName }) => snapshotName === project.snapshotFile);
}

function rangesOver(collected, key, versions, holders) {
  const ranges = [];
  for (const demand of holders ?? []) {
    ranges.push({ tree: demand.from, range: demand.req });
  }
  for (const entry of declaredRanges(collected, key)) {
    const parsed = caretRange(String(entry.version).replace(/^\^?/, ''));
    if (parsed === null) continue;
    const landed = [...versions].filter((version) => caretAllows(parsed, version));
    if (landed.length !== 1) continue;
    ranges.push({ tree: entry.snapshotName, range: entry.version });
  }
  return ranges;
}

function assertOneAnswerPerCrate(collected, declaration, graph) {
  const { versionOf, holders } = graph;
  const failures = [];
  for (const key of [...declaration.pathHeld]) {
    const versions = versionOf.get(key);
    if (versions === undefined || versions.size < 2) continue;
    const ranges = rangesOver(collected, key, versions, holders.get(key));
    if (ranges.length === 0) continue;
    const admitted = (range) => {
      const parsed = caretRange(String(range).replace(/^\^?/, ''));
      if (parsed === null) return null;
      const landed = [...versions].filter((version) => caretAllows(parsed, version));
      return landed.length === 1 ? landed[0] : null;
    };
    const sides = ranges.map((entry) => ({ ...entry, landsOn: admitted(entry.range) })).filter((entry) => entry.landsOn !== null);
    if (sides.length === 0) continue;
    const held = new Set(sides.map((entry) => entry.landsOn));
    const beyond = [];
    for (const demand of holders.get(key) ?? []) {
      if (!isDeclaringTree(collected, demand.path)) continue;
      const landed = admitted(demand.req);
      if (landed === null) continue;
      if (held.has(landed)) continue;
      beyond.push({ from: demand.from, req: demand.req, landsOn: landed });
    }
    if (beyond.length === 0) continue;
    failures.push({ key, versions: [...versions].sort(), sides, beyond });
  }
  if (failures.length === 0) return [];
  const lines = failures.map((failure) => {
    const sides = failure.sides
      .map((side) => `${side.tree} declares ${JSON.stringify(side.range)}, landing on ${side.landsOn}`)
      .join('; ');
    const who = [...new Set(failure.beyond.map((entry) => `${entry.from} asks ${JSON.stringify(entry.req)}, landing on ${entry.landsOn}`))].join('; ');
    return `  \`${failure.key}\` resolves to ${failure.versions.join(' and ')} in the mirror graph: ${sides}, while ${who}.`;
  });
  throw new Error(
    '[sync-absorbed-members] the mirror graph carries two answers for one crate name, and the two trees that are ' +
      `supposed to be one workspace do not agree on which is theirs:\n${lines.join('\n')}\n` +
      'Both trees' +
      ' back ends compile into one process and a crate like this one must be a single instance, so the graph is ' +
      'resolved once here rather than half-way through a build. Settle which range the mirror carries, then run this ' +
      'step again.',
  );
}

/// A version a card or a table states, as the lower bound it names and the range operator it carries: `2.6`,
/// `^2.6`, `=2.6.3` and `~2.6` all name `2.6.x` by their lower bound, and they differ in how far above that
/// bound they reach. The operator is kept because a write-back that drops it widens a range one tree pinned.
/// Build metadata after a `+` names no version of its own, so `0.9.34+deprecated` reads as `0.9.34`.
export function caretRange(version) {
  const match = String(version).trim().match(/^(\^|=|~)?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (match === null) return null;
  return {
    op: match[1] ?? '',
    major: Number(match[2]),
    minor: match[3] === undefined ? null : Number(match[3]),
    patch: match[4] === undefined ? null : Number(match[4]),
    pre: match[5] ?? null,
  };
}

/// Whether the version a caret range names falls inside `range`. `=` names one version and reaches no
/// further, so it answers for itself alone; a bare `X.Y` is Cargo's caret range, and `~X.Y` stops at the
/// minor it names.
export function caretAllows(range, version) {
  const other = caretRange(version);
  if (other === null) return false;
  if (range.op === '=') {
    return range.major === other.major && range.minor === other.minor && range.patch === other.patch;
  }
  if (!caretAllowsLow(range, other)) return false;
  if (range.op === '~' && range.patch === null && range.minor !== null) return other.minor === range.minor;
  return true;
}

function caretAllowsLow(range, other) {
  if (range.major !== 0 || other.major !== 0) {
    if (range.major !== other.major) return false;
    if (range.minor !== null && other.minor !== null && range.minor > other.minor) return false;
    if (range.minor !== null && other.minor !== null && range.minor === other.minor && range.patch !== null && other.patch !== null && range.patch > other.patch) return false;
    return true;
  }
  if (range.minor === null) return true;
  if (other.minor !== range.minor) return false;
  if (range.patch === null || other.patch === null) return true;
  return range.patch <= other.patch;
}

/// The series the one edge table lands for a crate the graph resolves once: a native library states
/// `links`, two series of it cannot both stand, and every card that reaches it is written at the one
/// series the table names. That landing is the wrapper's work, done on the card before cargo reads the
/// graph, so the entry this step writes states the same series the wrapper lands rather than a reading
/// of the trees' own cards -- which is the reading that carries two series and stops.
function landedSeries(key) {
  if (!existsSync(LANDED_EDGES)) return null;
  const table = JSON.parse(readFileSync(LANDED_EDGES, 'utf8'));
  for (const [at, edges] of Object.entries(table)) {
    if (at.startsWith('_')) continue;
    for (const edge of edges) {
      if (edge.package === key && typeof edge.version === 'string') return edge.version;
    }
  }
  return null;
}

/// Every edge the one table names, read as the table states it: a row stands for the crate the graph
/// resolves once, and the key it lands on a card is the package it names.
function landedEdges() {
  if (!existsSync(LANDED_EDGES)) return [];
  const table = JSON.parse(readFileSync(LANDED_EDGES, 'utf8'));
  const edges = [];
  for (const [at, rows] of Object.entries(table)) {
    if (at.startsWith('_')) continue;
    for (const row of rows) {
      if (typeof row?.package !== 'string' || typeof row.version !== 'string') continue;
      edges.push(row);
    }
  }
  return edges;
}

/// The row the one table states for a crate the graph resolves once, whose features are the ones that
/// series carries: the table's word about features stands over a card's, since a card asking for a name
/// its own series predates asks for a feature that series does not have.
function landedEdge(packageName) {
  return landedEdges().find((edge) => edge.package === packageName) ?? null;
}

function edgeRest(edge) {
  const rest = [];
  if (Array.isArray(edge.features) && edge.features.length !== 0) {
    rest.push(`features = [${edge.features.map((name) => JSON.stringify(name)).join(', ')}]`);
  }
  return rest.join(', ');
}

function mergeDependencyVersions(key, held, incoming) {
  const landed = landedSeries(key);
  if (landed !== null) return { version: landed, by: `the series ${LANDED_EDGES.split(/[\\/]/).pop()} lands` };
  const left = caretRange(held.version);
  const right = caretRange(incoming.version);
  if (left === null || right === null) {
    if (held.version === incoming.version) {
      return { version: held.version, by: incoming.version === held.version ? 'both' : null };
    }
    throw new Error(
      `workspace data: \`${key}\` is ${JSON.stringify(held.version)} in ${held.from} and ${JSON.stringify(incoming.version)} in ` +
        `${incoming.from}, and neither states a caret range this step can compare, so one shared entry cannot be written`,
    );
  }
  const leftCovers = caretAllows(left, incoming.version);
  const rightCovers = caretAllows(right, held.version);
  if (leftCovers && rightCovers) return { version: held.version, by: 'both' };
  if (leftCovers) return { version: higherOf(held, incoming), by: held.from };
  if (rightCovers) return { version: higherOf(incoming, held), by: incoming.from };
  throw new Error(
    `workspace data: no single range satisfies both trees for \`${key}\`: ${held.from} names ${JSON.stringify(held.version)} ` +
      `and ${incoming.from} names ${JSON.stringify(incoming.version)}, and neither range accepts the other's version. ` +
      `The two trees cannot share one graph through one entry, and ${CONVERGENCE} does not settle it: a version written ` +
      'there would be one tree\'s declaration standing over the other\'s, which is the difference this repository does not ' +
      'paper over. Settle it in the tree that is wrong, or name the crate as one whose instance a path holds.',
  );
}

/// The higher floor of two ranges where one still reaches the other's version, so the range that reaches
/// further is the one the shared entry keeps: `^2.7` accepts `2.8`, and a lock written at `2.7` answers the
/// card that asks `^2.8` with nothing. Writing the higher floor answers both, and it widens neither.
function higherOf(one, other) {
  const left = caretRange(one.version);
  const right = caretRange(other.version);
  if (left === null || right === null) return one.version;
  const rank = (range) => [range.major, range.minor ?? -1, range.patch ?? -1];
  const [a, b] = [rank(left), rank(right)];
  const compare = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  return compare >= 0 ? one.version : other.version;
}

/// The fields two cards state beside one series, taken as the stricter of the two: a card that turns
/// the default features off says so about the crate itself, and a shared entry that drops that word
/// turns a feature set on for a tree that turned it off, so the word stands once either card states
/// it. Features are the union of what both cards ask for, because a feature one card asks for is one
/// its own code compiles against. Every other field stands as the first card wrote it.
function stricterRest(held, incoming) {
  if (held === '' || incoming === '') return held === '' ? incoming : held;
  if (held === incoming) return held;
  const fieldsOf = (rest) => new Map(rest.split(',').map((field) => {
    const [key, ...value] = field.split('=');
    return [key.trim(), value.join('=').trim()];
  }).filter(([key]) => key !== ''));
  const [left, right] = [fieldsOf(held), fieldsOf(incoming)];
  const featuresOf = (fields) => {
    const stated = fields.get('features');
    if (stated === undefined) return [];
    return [...stated.replace(/^\[/, '').replace(/\]$/, '').split(',')].map((name) => name.trim().replace(/^"|"$/g, '')).filter((name) => name !== '');
  };
  const features = [...new Set([...featuresOf(left), ...featuresOf(right)])];
  const rest = [];
  if (left.get('default-features') === 'false' || right.get('default-features') === 'false') rest.push('default-features = false');
  if (features.length !== 0) rest.push(`features = [${features.map((name) => JSON.stringify(name)).join(', ')}]`);
  for (const [key, value] of left) {
    if (key === 'default-features' || key === 'features') continue;
    rest.push(`${key} = ${value}`);
  }
  for (const [key, value] of right) {
    if (left.has(key) || key === 'default-features' || key === 'features') continue;
    rest.push(`${key} = ${value}`);
  }
  return rest.join(', ');
}

function buildDependencyLines(collected) {
  const merged = new Map();
  const landed = new Map();
  for (const edge of landedEdges()) {
    merged.set(edge.package, {
      kind: 'table',
      version: edge.version,
      rest: edgeRest(edge),
      from: 'scripts/extended-dependencies.json',
      trees: [],
      lines: [],
      rewritten: true,
      seeded: true,
    });
  }
  for (const { snapshotName, entries } of collected) {
    for (const entry of entries) {
      const incoming = { ...dependencyValue(entry), from: entry.from ?? snapshotName, lines: entry.lines };
      if (entry.origin === 'card') {
        const series = landedSeries(entry.key);
        if (entry.standing === UNLISTED && series === null && landedEdge(entry.key) !== null) {
          throw new Error(
            `[sync-absorbed-members] ${entry.from} stands on the card of a crate the tree's own \`[workspace]\` lists ` +
              `under neither \`members\` nor \`exclude\`, and ${LANDED_EDGES.split(/[\\/]/).pop()} names no series for ` +
              `\`${entry.key}\` where the card names one: the crate stands on the one table's list, so the series that ` +
              'card resolves is one the one table lands and no reading of the tree answers it',
          );
        }
        if (series === null) {
          console.log(
            `[sync-absorbed-members] ${entry.from} stands on its own member card and the mirror writes no shared entry for it: ` +
              'a card edge is that one card\'s word, and two cards that state two series of one crate keep both where their ' +
              'own cards write them',
          );
          continue;
        }
        const at = landed.get(entry.key);
        if (at === undefined) {
          landed.set(entry.key, {
            kind: 'table',
            version: series,
            rest: incoming.rest,
            lines: entry.lines,
            rewritten: true,
            trees: [snapshotName],
          });
          continue;
        }
        at.trees = [...new Set([...at.trees, snapshotName])];
        at.rest = stricterRest(at.rest, incoming.rest);
        continue;
      }
      const held = merged.get(entry.key);
      if (held === undefined) {
        const one = landedSeries(entry.key);
        merged.set(entry.key, {
          ...incoming,
          ...(one === null ? {} : { version: one, rewritten: one !== incoming.version }),
          trees: [snapshotName],
          cardStood: entry.origin === 'card',
          cards: entry.origin === 'card' ? [entry.from] : [],
        });
        continue;
      }
      const trees = [...new Set([...held.trees, snapshotName])];
      if (held.seeded === true) {
        const one = landedSeries(entry.key);
        merged.set(entry.key, {
          ...incoming,
          ...(one === null ? { version: held.version } : { version: one }),
          rewritten: true,
          trees: [snapshotName],
          cardStood: entry.origin === 'card',
          cards: entry.origin === 'card' ? [entry.from] : [],
        });
        continue;
      }
      if (held.kind !== incoming.kind) {
        const pick = mergeDependencyVersions(entry.key, held, incoming);
        const table = held.kind === 'table' ? held : incoming.kind === 'table' ? incoming : null;
        if (table === null) {
          throw new Error(
            `workspace data: \`${entry.key}\` is a ${held.kind} entry in ${held.from} and a ${incoming.kind} entry in ` +
              `${incoming.from}, and no table entry stands on either side to hold the one shape both trees can read`,
          );
        }
        merged.set(entry.key, {
          kind: 'table',
          version: pick.version,
          rest: table.rest,
          from: pick.by === incoming.from ? incoming.from : held.from,
          trees,
          lines: table.lines,
          rewritten: pick.version !== table.version,
          cardStood: held.cardStood || incoming.cardStood,
          cards: [...(held.cards ?? []), ...(incoming.cards ?? [])],
        });
        continue;
      }
      const pick = mergeDependencyVersions(entry.key, held, incoming);
      const rest = stricterRest(held.rest, incoming.rest);
      merged.set(entry.key, {
        kind: held.kind,
        version: pick.version,
        rest,
        from: pick.by === incoming.from ? incoming.from : held.from,
        trees,
        lines: held.lines,
        rewritten: pick.version !== held.version || rest !== held.rest,
        cardStood: held.cardStood || incoming.cardStood,
        cards: [...(held.cards ?? []), ...(incoming.cards ?? [])],
      });
    }
  }
  if (merged.size === 0 && landed.size === 0) return null;
  return merged;
}

/// The keys the host root answers for itself: every key `OWN_DEPENDENCIES` states, and every key
/// `[workspace.dependencies]` carries outside each segment this step writes. A key inside a generated
/// segment is that segment's word, so reading it as the host's would leave a second entry behind once
/// the segment stops stating it.
function hostOwnedKeys(text) {
  const keys = new Set(OWN_DEPENDENCIES.values().flatMap((entries) => entries.map(([key]) => key)));
  const content = splitLines(text).map(contentOf);
  const opened = content.findIndex((line) => line.trim() === '[workspace.dependencies]');
  if (opened === -1) {
    throw new Error(
      '[sync-absorbed-members] Cargo.toml carries no [workspace.dependencies], and the keys the host root answers for ' +
        'itself stand in that table',
    );
  }
  const close = nextHeader(content, opened + 1);
  for (let at = opened + 1; at < close; at += 1) {
    const stem = sentinelStem(content[at]);
    if (stem?.kind === 'open') {
      const shut = content.findIndex((line, index) => index > at && contentOf(line) === `# [upstream-sync] ${stem.stem} end`);
      if (shut === -1) throw new Error(`host manifest: end sentinel not found for ${content[at]}`);
      at = shut;
      continue;
    }
    const key = content[at].match(/^\s*([A-Za-z0-9_-]+)\s*=/);
    if (key !== null) keys.add(key[1]);
  }
  return keys;
}

function nameOf(text) {
  const lines = splitLines(text).map(contentOf);
  const start = lines.findIndex((line) => line.trim() === '[package]');
  for (let i = start + 1; start !== -1 && i < lines.length; i += 1) {
    if (/^\s*\[/.test(lines[i])) break;
    const quoted = lines[i].match(/^\s*name\s*=\s*"([^"]+)"\s*$/);
    if (quoted !== null) return quoted[1];
  }
  return null;
}

function withoutStripMatches(treeRoot, entry, face) {
  const segments = entry.split('/').filter((part) => part !== '' && part !== '.');
  let at = treeRoot;
  let held = null;
  for (const segment of segments) {
    let entryAt;
    try {
      entryAt = readdirSync(at, { withFileTypes: true }).find((candidate) => candidate.name === segment);
    } catch {
      return null;
    }
    if (entryAt === undefined) return null;
    if (face.within(segment) && !face.spares(entryAt, treeRoot)) return null;
    held = entryAt;
    at = join(at, segment);
  }
  return held;
}

/// An entry that names a directory the strip leaves no copy of still names a member: the card the tree was
/// read out of stands at the mirror, and a member the strip took nothing from is a member whose card and
/// source are both there. So an entry stands when the path it names carries a card in the mirror, whether
/// or not the strip walked over the directory itself.
function droppedCardIn(project, entry) {
  const root = mirrorRoot(project);
  const underneath = entry === '.' ? '' : `${entry}/`;
  const at = join(root, ...underneath.split('/').filter((part) => part !== ''));
  if (!existsSync(at)) return false;
  return [...walkCards(at)].length !== 0 || underneath === '';
}

function* walkCards(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) yield* walkCards(full);
    else if (entry.name === TREE_MANIFEST) yield full;
  }
}

function assertEveryEntryNamesADirectory(project, members, excludes) {
  const face = stripRules(project);
  const root = mirrorRoot(project);
  const stands = (entry) => {
    const held = withoutStripMatches(root, entry, face);
    if (held === null) return droppedCardIn(project, entry);
    return held.isDirectory() || held.isSymbolicLink();
  };
  const excluded = new Set(excludes);
  for (const [array, entries] of [['members', members], ['exclude', excludes]]) {
    for (const entry of entries) {
      if (!stands(entry) || (array === 'members' && excluded.has(entry))) {
        throw new Error(
          `[sync-absorbed-members] ${project.id}: the ${array} entry "${entry}" stands nowhere in the tree, or stands in ` +
            'exclude as well: a member list read after the strip points at no missing directory',
        );
      }
    }
  }
}

function assertNoEntryReachesShell(project, members) {
  const fronts = frontendRoots(project).map((root) => (root === '.' ? project.root : `${project.root}/${root}`));
  for (const entry of members) {
    const at = `${project.root}/${entry === '.' ? '' : entry}`.replace(/\/+$/, '');
    const shell = `${at}/src-tauri`;
    for (const front of fronts) {
      if (front !== shell && !front.startsWith(`${shell}/`)) continue;
      throw new Error(
        `[sync-absorbed-members] ${project.id}: the members entry "${entry}" makes the closure reach ${shell}, and the ` +
          `tree's frontend root ${JSON.stringify(front)} stands under it: 前端壳面误入闭包`,
      );
    }
  }
}

/// The mirror carries a tree's members and byte rules here, and its `[patch.crates-io]` reaches it only
/// when the mirror carries that tree's crate as a member: a patch table is the tree's own answer about
/// its own card, and a crate whose card the mirror does not carry answers nothing here. That table is
/// every line after its header until the next table header, so a segment holding it ends at that next
/// header rather than at the table's own end.
function buildExpectedSegments(project, snapshotMemberTextValue) {
  const snapshotName = project.snapshotFile;
  const memberText = snapshotMemberTextValue;
  const commands = mechanism(project) === 'cargo-workspace';
  const hostText = readFileSync(HOST_MANIFEST, 'utf8');
  const depended = ownDependencyEntries(
    memberText,
    hostOwnedKeys(hostText),
    snapshotName,
  ).entries;
  const patched = () => {
    const lines = buildPatchLines(memberText, snapshotName, project);
    return lines === null ? null : patchGroupsOf(lines, snapshotName);
  };
  const patchRows = (groups) => (groups ?? []).flatMap((group) => group.lines);
  const patchKeys = (groups) => (groups ?? []).map((group) => group.key);

  if (commands) {
    if (!snapshotDeclaresWorkspaceText(memberText)) {
      throw new Error(
        `${snapshotName}: ${project.id} is read as a cargo-workspace tree, and its snapshot declares no [workspace], ` +
          'so the members the mirror carries stand written nowhere',
      );
    }
    const members = readStringArray(memberText, 'members', snapshotName);
    const upstreamExcludes = readStringArray(memberText, 'exclude', snapshotName);
    if (members.length === 0) {
      throw new Error(`${snapshotName}: members array is empty`);
    }
    assertEveryEntryNamesADirectory(project, members, upstreamExcludes);
    assertNoEntryReachesShell(project, members);
    const note = generatedNote(snapshotName);
    return {
      members: [...note, ...members.map((entry) => `"${mirrorMember(project, entry)}",`)],
      excludes: [...note, ...upstreamExcludes.map((entry) => `"${mirrorMember(project, entry)}",`)],      data: null,
      dependencies: depended,
      patchKeys: patchKeys(patched()),
      patches: patchRows(patched()),
      profiles: profileTables(memberText),
      attributes: buildByteFidelityLines(project),
      upstreamCount: members.length,
    };
  }

  assertMechanismPairing(project);
  const crateDirectory = packageDirectory(project);
  const crateRoot = crateBase(project);
  const crateRole = 'This entry is the backend crate the extension mechanism hands in, never the shell the deshell step takes off: ';
  const crateName = project.sync?.backendPackage;
  const stripped = strippedAbsence(project);
  if (crateName === undefined) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} names no \`sync.backendPackage\`, so the one member the mirror carries for it ` +
        `stands at ${JSON.stringify(crateRoot)}, and that path is this step's own reading rather than anything the tree states. ` +
        crateRole +
        'a member the mirror cannot name is the shell as readily as it is the crate',
    );
  }
  if (stripped === null && entryReachesShell(project)) {
    throw new Error(
      `[sync-absorbed-members] the crate ${project.id} declares \`sync.backendPackage\` as ${JSON.stringify(crateName)} stands at ` +
        `${JSON.stringify(crateDirectory)}, and one of its own crate targets reads the frontend the host chain starts that tree ` +
        `from at ${JSON.stringify(project.root)}, so the member the mirror carries would carry the tree's shell as well. ` +
        crateRole +
        'that tree is the shell the deshell step takes off, and its frontend enters by the MiniApp landing',
    );
  }
  if (stripped !== null && entryReachesShell(project)) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} names \`sync.strippedPackageDirectory\`, so the shell is not in the tree this step ` +
        `reads, and the card at ${JSON.stringify(stripped.segment('Cargo.toml'))} still reaches the frontend at ` +
        `${JSON.stringify(project.root)}. ` +
        crateRole +
        'a card that reads the frontend once the shell has left is a card the deshell face does not cover',
    );
  }
  if (stripped !== null && nameOf(memberText) !== crateName) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} declares \`sync.backendPackage\` as ${JSON.stringify(crateName)}, and the card ` +
        `this step reads it from is the one at ${stripped.segment('Cargo.toml')}, which names itself ${JSON.stringify(nameOf(memberText))}: ` +
        'the deshell face and this member are two different crates',
    );
  }
  if (stripped === null && nameOf(memberText) !== crateName) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} declares \`sync.backendPackage\` as ${JSON.stringify(crateName)} and the crate at ` +
        `${crateDirectory} names itself ${JSON.stringify(nameOf(memberText))}, so the member the mirror carries is not ` +
        'the crate the extension mechanism hands in',
    );
  }
  const note = generatedNote(snapshotName);
  return {
    members: [...note, `"${mirrorMember(project, crateBase(project).slice(project.root.length).replace(/^\//, ''))}",`],
    excludes: [...note],
    data: null,
    dependencies: depended,
    patchKeys: patchKeys(patched()),
    patches: patchRows(patched()),
    profiles: profileTables(memberText),
    attributes: buildByteFidelityLines(project),
    upstreamCount: 1,
  };
}

export function lockSections(text) {
  const sections = [];
  const head = [];
  for (const line of splitLines(text)) {
    if (/^\s*\[\[[^\]]+\]\]\s*$/.test(line)) {
      sections.push({ header: line.trim(), lines: [line] });
      continue;
    }
    if (sections.length === 0) head.push(line);
    else sections[sections.length - 1].lines.push(line);
  }
  return { head, sections };
}

export function lockFields(section) {
  const fields = {};
  for (const line of section.lines.slice(1)) {
    const match = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"\s*$/);
    if (match !== null) fields[match[1]] = match[2];
  }
  return fields;
}

export function releaseLockVersions(text, settledAt) {
  const { head, sections } = lockSections(text);
  const kept = [];
  const dropped = [];
  for (const section of sections) {
    const fields = lockFields(section);
    const settled = fields.name === undefined ? undefined : settledAt(fields.name);
    if (settled !== undefined && fields.version !== settled) {
      dropped.push(`${fields.name} ${fields.version}`);
      continue;
    }
    kept.push(section);
  }
  return { text: [...head, ...kept.flatMap((section) => [...section.lines, ''])].join('\n'), dropped };
}

function assertMirrorGraph(declaration, graph) {
  assertOneAnswerPerCrate([], declaration, graph);
  return graph;
}

/// The directories the mirror names are the ones its root states as members and the ones its patch table
/// points a path at: cargo must find a package under both, since a member is compiled and a patch target
/// answers a crate name. The root's entries are stated from the repository root and the mirror carries a
/// tree at a root of its own, so an entry under a tree is read as the directory it names inside that tree's
/// mirror, and every other entry stands where the root states it. Both readings are taken here and nowhere
/// else: every card this pass writes stands at one of these directories.
function directedDirectories() {
  const hostText = readFileSync(HOST_MANIFEST, 'utf8');
  const directories = new Set();
  const at = (named) => {
    for (const project of absorbedProjects()) {
      if (named !== project.root && !named.startsWith(`${project.root}/`)) continue;
      return join(mirrorRoot(project), ...named.slice(project.root.length).split('/').filter((part) => part !== ''));
    }
    return join(HOST_ROOT, ...named.split('/'));
  };
  for (const entry of readStringArray(hostText, 'members', HOST_MANIFEST)) directories.add(at(entry));
  for (const row of patchTableRows(hostText)) {
    const patched = patchKey(row) === null ? null : row.match(/(?:^|[\s{])path\s*=\s*"([^"]*)"/);
    if (patched !== null) directories.add(at(patched[1].replace(/\\/g, '/')));
  }
  return directories;
}

/// The fields of one dependency's inline value, read at the commas no brace, bracket or string holds.
function dependencyFields(text) {
  const fields = [];
  const parts = [];
  let held = '';
  let quote = null;
  let depth = 0;
  for (const character of text) {
    if (quote !== null) {
      held += character;
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      held += character;
      continue;
    }
    if (character === '{' || character === '[') depth += 1;
    if (character === '}' || character === ']') depth -= 1;
    if (character === ',' && depth === 0) {
      parts.push(held);
      held = '';
      continue;
    }
    held += character;
  }
  parts.push(held);
  for (const part of parts) {
    const stated = part.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*([\s\S]*)$/);
    if (stated !== null) fields.push([stated[1], stated[2].trim()]);
  }
  return fields;
}

/// The line an edge the one table lands stands on in the mirror: `[workspace.dependencies]` is the only
/// place its series is stated there, because cargo resolves the lock before any wrapper reads a card, and
/// a direct edge left on the card pins a second series of a crate the graph holds once. The card keeps
/// every word it wrote beside the series -- its features, its default features, whether the edge is
/// optional -- since a `dep:` in its own `[features]` names an optional edge and names nothing else.
///
/// `pinned` is the card standing outside the workspace its tree's own `[workspace]` names: that card holds
/// a lock of its own, so an edge the one table names no series for stays at the series the tree wrote there
/// rather than moving into a workspace table no lock of that card reads.
function landedEdgeLine(line, pinned) {
  const stated = line.match(/^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/);
  if (stated === null) return null;
  const [, indent, key, assign, value] = stated;
  const bare = value.replace(/\s+#[^\n"]*$/, '').trim();
  if (!bare.startsWith('{') && !/^"[^"]*"$/.test(bare)) return null;
  if (/workspace\s*=\s*true/.test(value)) return null;
  const fields = bare.startsWith('{')
    ? dependencyFields(bare.slice(1).replace(/\}\s*(?:#.*)?$/, ''))
    : [];
  const named = fields.find(([field]) => field === 'package');
  const packageName = named === undefined
    ? key
    : (named[1].match(/^"([^"]*)"$/)?.[1] ?? null);
  const landed = packageName === null ? null : landedEdge(packageName);
  if (landed === null) {
    if (pinned !== true) return null;
    const own = fields.find(([field]) => field === 'version');
    return own === undefined ? null : `${indent}${key}${assign}{ ${[['version', own[1]], ...fields.filter(([field]) => field !== 'version')].map(([field, held]) => `${field} = ${held}`).join(', ')} }`;
  }
  const overlay = Array.isArray(landed.features) && landed.features.length !== 0
    ? `features = [${landed.features.map((name) => JSON.stringify(name)).join(', ')}]`
    : null;
  const kept = fields.filter(([field]) => field !== 'version' && field !== 'package' && field !== 'workspace');
  const beside = overlay === null
    ? kept
    : [...kept.filter(([field]) => field !== 'features'), ['features', overlay.slice('features = '.length)]];
  return pinned === true
    ? `${indent}${key}${assign}{ ${[['version', JSON.stringify(landed.version)], ...beside].map(([field, held]) => `${field} = ${held}`).join(', ')} }`
    : `${indent}${key}${assign}{ workspace = true${beside.length === 0 ? '' : `, ${beside.map(([field, stated]) => `${field} = ${stated}`).join(', ')}` } }`;
}

/// The tables a card states its edges in when it is one the tree's own `[workspace]` lists under neither
/// `members` nor `exclude`: that card holds a lock of its own, and the three tables above its own
/// `[workspace.dependencies]` are the ones its lock answers.
const CARD_DEPENDENCY_TABLES = /^(dependencies|build-dependencies|dev-dependencies)$/;

/// A card as the mirror states it: every edge the one table lands stands at that table, and every line
/// outside a dependency table, or naming no crate the table lands, stays as the tree wrote it. A root card
/// states the table its members reach through `workspace = true`, so the edge landed there is the series
/// itself and not a member's reading of it. A card outside the workspace the tree's `members` and `exclude`
/// name states its edges for its own lock, so it is landed one line at a time and its table is not a root's.
/// A card inside one of those two lists is landed only under `[workspace.dependencies]`: a member card's own
/// edge states what that one member needs, and a series written beside the workspace's is the one crate the
/// graph resolves twice.
function landedCardText(text, standing) {
  const raw = splitLines(text);
  const content = raw.map(contentOf);
  let under = false;
  let root = false;
  const written = content.map((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      const header = trimmed.match(/^\[([^\]]+)\]$/);
      const named = header === null ? '' : header[1].trim();
      root = named === 'workspace.dependencies';
      under = standing === UNLISTED ? CARD_DEPENDENCY_TABLES.test(named) : root;
      return line;
    }
    if (!under || trimmed === '' || trimmed.startsWith('#')) return line;
    return (root && standing !== UNLISTED ? rootSeriesLine(line) : landedEdgeLine(line, standing === UNLISTED)) ?? line;
  });
  return cardWithoutTestTables(raw.map((line, at) => written[at] + line.slice(content[at].length)).join('\n'), standing);
}

/// One line of a root card's own table landed at the series the one table states, with every other field of the
/// line standing as the tree wrote it: the series is the one a member reaches through `workspace = true`, and a
/// second series written beside the members' own is the one crate the graph resolves twice.
function rootSeriesLine(line) {
  const stated = line.match(/^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/);
  if (stated === null) return null;
  const [, indent, key, assign, value] = stated;
  const bare = value.replace(/\s+#[^\n"]*$/, '').trim();
  if (!bare.startsWith('{') && !/^"[^"]*"$/.test(bare)) return null;
  const fields = bare.startsWith('{')
    ? dependencyFields(bare.slice(1).replace(/\}\s*(?:#.*)?$/, ''))
    : [];
  const named = fields.find(([field]) => field === 'package');
  const packageName = named === undefined
    ? key
    : (named[1].match(/^"([^"]*)"$/)?.[1] ?? null);
  const landed = packageName === null ? null : landedEdge(packageName);
  if (landed === null) return null;
  const kept = fields.filter(([field]) => field !== 'version');
  return `${indent}${key}${assign}{ ${[['version', `"${landed.version}"`], ...kept].map(([field, held]) => `${field} = ${held}`).join(', ')} }`;
}

/// Where the crate a mirror card belongs to stands in its tree's own `[workspace]`, read off the same two
/// Where the crate a mirror card belongs to stands in its tree's own `[workspace]`, read off the same two
/// arrays `directDependencyEntries` reads: the tree's root card names it a member, excludes it, or names it
/// nowhere. A path under no tree's mirror root is no crate of a tree and stands as a member's. The reading is
/// the one every write of a tree's card takes, so a card is dropped its target tables here and there alike.
function cardStanding(at) {
  const project = absorbedProjects().find((entry) => at.startsWith(mirrorRoot(entry)));
  if (project === undefined) return MEMBER;
  const root = memberTexts(project).find((card) => card.where === TREE_MANIFEST);
  if (root === undefined) return MEMBER;
  const directory = at.slice(mirrorRoot(project).length).split(/[\\/]/).slice(0, -1).join('/');
  const holds = (list) => list.some((entry) => directory === entry || directory.startsWith(`${entry}/`));
  if (holds(readStringArray(root.text, 'exclude', project.snapshotFile))) return EXCLUDED;
  return holds(readStringArray(root.text, 'members', project.snapshotFile)) ? MEMBER : UNLISTED;
}

/// The members array is read before any tree stands at its mirror root, so the cards this pass rewrites are
/// the ones the mirror already carries where that array points, and no card carries a member the root does
/// not list: the two readings are one. The frontend cards standing beside them are the same reading, taken
/// once, and the cards the trees state for themselves are the other face's: `treeCards` writes those, and a
/// crate's card is only named here where the host workspace names that crate. A root that lists a directory
/// it carries no card for names a member nothing answers for, and that is refused here rather than written past.
function writeSnapshotCards({ check }, frontend) {
  const stated = treeCards(absorbedProjects());
  const missing = new Map();
  for (const [at] of stated) {
    const root = absorbedProjects().map((project) => mirrorRoot(project)).find((held) => at.startsWith(held));
    if (root !== undefined && !existsSync(root)) missing.set(root, at);
  }
  if (missing.size !== 0 && !check) {
    console.log(
      `[sync-absorbed-members] ${missing.size} tree(s) stand unmirrored (${[...missing.keys()].join(', ')}); the mirror is the ` +
        'tree the take landed and the step that writes it runs before this pass reads its cards',
    );
  }
  const differing = [];
  let written = 0;
  for (const [at, text] of stated) {
    const landed = landedCardText(text, cardStanding(at));
    const there = existsSync(at) ? readFileSync(at, 'utf8') : null;
    if (there === landed) continue;
    differing.push(at);
    if (check) continue;
    writeFileSync(at, landed, 'utf8');
    written += 1;
  }
  if (check && differing.length !== 0) {
    throw new Error(
      `[sync-absorbed-members] OUT OF DATE: ${differing.length} member card(s) the mirror lists do not stand written ` +
        `as their trees state them: ${differing.join(', ')}. Run \`node scripts/sync-absorbed-members.mjs\` to write them.`,
    );
  }
  return { cards: stated.size, written, differing, frontend: frontend({ check }) };
}

export function syncAbsorbedMembers({ check = false, quiet = false, frontend } = {}) {
  if (typeof frontend !== 'function') {
    throw new Error(
      '[sync-absorbed-members] no frontend card face is stated, and the cards this pass writes and the frontend cards that stand ' +
        'beside them are one reading: the face is handed in rather than written a second time here',
    );
  }
  const declared = absorbedProjects();
  const declaration = convergenceDeclaration();

  const stale = [];
  const expected = [];
  let upstreamCount = 0;
  for (const project of declared) {
    const sourceName = project.snapshotFile;
    const mirrored = mirrorRoot(project);
    const written = snapshotMemberText(project);
    const projectStale = existsSync(mirrored)
      ? staleSnapshotEntries(written, sourceName, mirrored)
      : [];
    const memberText = prunedSnapshot(written, projectStale, sourceName);
    stale.push(...projectStale);
    if (projectStale.length > 0 && check) {
      const named = projectStale.map(({ array, entry }) => `  ${array}: "${entry}"`).join('\n');
      throw new Error(
        `[sync-absorbed-members] STALE SNAPSHOT: ${projectStale.length} entr${projectStale.length === 1 ? 'y names' : 'ies name'} ` +
          `a directory the absorbed tree ${project.id} does not have:\n${named}\n` +
          'The host manifest is regenerated from this snapshot, so it would carry the same dead entry. ' +
          'The snapshot keeps the taken manifests as they were, so only a new take rewrites them.',
      );
    }
    if (projectStale.length > 0 && !quiet) {
      console.log(
        `[sync-absorbed-members] held back ${projectStale.length} stale snapshot entr` +
          `${projectStale.length === 1 ? 'y' : 'ies'} of ${project.id} from the host manifest: ${projectStale.map(({ entry }) => entry).join(', ')}`,
      );
    }
    const segments = buildExpectedSegments(project, memberText);
    expected.push({ project, segments });
    upstreamCount += segments.upstreamCount;
  }

  const noted = (lines) => (lines ?? []).filter((line) => typeof line === 'string' && !line.startsWith('#')).length;
  assertConvergenceCarried(declaration, expected);

  const profiles = buildProfileLines(expected.map(({ project, segments }) => ({
    snapshotName: project.snapshotFile,
    blocks: segments.profiles ?? [],
  })));

  const data = buildDependencyLines(expected.map(({ project, segments }) => ({
    snapshotName: project.snapshotFile,
    entries: segments.dependencies ?? [],
  })));
  const dataRows = data === null
    ? null
    : [...dataNote(expected.map(({ project }) => project.snapshotFile)), ...renderDependencyRows(data)];

  const hostText = readFileSync(HOST_MANIFEST, 'utf8');
  const declaredPatches = new Map();
  for (const name of readdirSync(join(HOST_ROOT, 'patches')).filter((file) => file.endsWith('.patch.json'))) {
    const face = JSON.parse(readFileSync(join(HOST_ROOT, 'patches', name), 'utf8'));
    if (typeof face?.landed !== 'string' || !face.landed.includes(':')) {
      throw new Error(`patches/${name} carries no \`landed\` head, so nothing says which tree it lands in`);
    }
    const tree = face.landed.slice(0, face.landed.indexOf(':'));
    declaredPatches.set(tree, (declaredPatches.get(tree) ?? 0) + 1);
  }
  const answered = expected.flatMap(({ segments }) => segments.patches);
  const unresolved = answered
    .map((line) => contentOf(line).match(/^\s*([A-Za-z0-9_-]+)\s*=\s*\{\s*path\s*=\s*"([^"]+)"/))
    .filter((held) => held !== null)
    .filter((held) => !existsSync(join(HOST_ROOT, ...held[2].split('/'))))
    .map((held) => `${held[1]} at ${held[2]}`);
  if (unresolved.length !== 0) {
    throw new Error(
      `host manifest: [patch.crates-io] states ${unresolved.join(', ')} as a path edge, and no directory holds it: ` +
        'the mirror would carry that edge as answered and cargo reads it as answered wrongly',
    );
  }

  const once = {
    'seam members': seamMemberLines(),
    'seam excludes': seamExcludeLines(),
    'absorbed excludes': expected[0].segments.excludes,
    'own workspace data': ownDependencyLines(),
    'absorbed workspace data': dataRows,
    'absorbed profiles': profiles,
  };
  const sections = REGIONS.flatMap((region) => (region.holder === 'tree'
    ? expected.map(({ project, segments }) => ({
      region,
      holder: project.root,
      body: {
        'absorbed members': segments.members,
        'absorbed patches': segments.patches,
        'absorbed byte fidelity': segments.attributes,
      }[region.key],
      endsAtTable: region.key === 'absorbed patches',
    }))
    : [{ region, holder: '', body: once[region.key], endsAtTable: false }]));
  const written = new Map();
  for (const { region, holder, body, endsAtTable } of sections) {
    const at = `${region.key}\u0000${holder}`;
    if (written.has(at)) {
      throw new Error(`host manifest: ${region.key} under ${JSON.stringify(holder)} is written twice, and one region writes once`);
    }
    written.set(at, {
      key: region.key,
      file: region.file,
      table: region.table,
      array: region.array,
      padding: region.padding,
      holder,
      marker: markers(holder, region.key),
      body: Array.isArray(body) ? body : null,
      endsAtTable: endsAtTable === true,
    });
  }
  const ordered = sections.map(({ region, holder }) => written.get(`${region.key}\u0000${holder}`));
  for (const { project, segments } of expected) {
    const declaredHere = declaredPatches.get(project.id) ?? 0;
    if ((segments.patches.length === 0) !== (declaredHere === 0)) continue;
    throw new Error(
      `host manifest: ${project.id} carries ${segments.patches.length} line(s) of [patch.crates-io] and ${declaredHere} ` +
        'declaration(s) under patches/ land in it: a patch edge reaches the mirror through the table and through nothing else',
    );
  }  const hostAttributesText = readFileSync(HOST_ATTRIBUTES, 'utf8');
  const previous = declared.map((project) => project.root);
  const rewritten = writeRegions(hostText, hostAttributesText, ordered, previous);
  const updatedText = rewritten.manifest;
  const updatedAttributesText = rewritten.attributes;
  const attributesChanged = updatedAttributesText !== hostAttributesText;

  const changed = updatedText !== hostText || attributesChanged;
  const counts = {
    members: expected.reduce((sum, { segments }) => sum + noted(segments.members), 0),
    excludes: expected.reduce((sum, { segments }) => sum + noted(segments.excludes), 0),
    data: noted(dataRows),
    patches: expected.reduce((sum, { segments }) => sum + noted(segments.patches), 0),
    profiles: noted(profiles),
    byteRules: expected.reduce((sum, { segments }) => sum + noted(segments.attributes), 0),
  };
  const summary = `${counts.members} members, ${counts.excludes} excludes, `
    + `${counts.data} workspace-data lines, ${counts.patches} patch lines, `
    + `${counts.profiles} profile lines, ${counts.byteRules} byte-fidelity rules `
    + `(from ${upstreamCount} upstream entries of ${expected.length} cargo tree(s))`;

  const graphInput = expected.map(({ project, segments }) => ({
    snapshotName: project.snapshotFile,
    entries: segments.dependencies ?? [],
  }));

  const cards = writeSnapshotCards({ check }, frontend);
  if (!changed) {
    if (!quiet) console.log(`[sync-absorbed-members] up to date: ${summary}`);
    return { ...counts, upstreamCount, changed: stale.length > 0, stale, cards };
  }

  if (check) {
    throw new Error(
      `[sync-absorbed-members] OUT OF DATE: host manifest does not match the absorbed manifests (${summary}). ` +
        'Run `node scripts/sync-absorbed-members.mjs` to rewrite it.',
    );
  }

  if (updatedText !== hostText) writeFileSync(HOST_MANIFEST, updatedText, 'utf8');
  if (attributesChanged) writeFileSync(HOST_ATTRIBUTES, updatedAttributesText, 'utf8');
  if (!quiet) {
    console.log(
      `[sync-absorbed-members] rewrote host manifest: ${summary}; ${cards.cards} member card(s) stand as their trees state them`,
    );
  }
  return { ...counts, upstreamCount, changed: true, stale, cards };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--help')) {
    const header = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    const block = header.indexOf('/**');
    console.log(block === -1 ? 'sync-absorbed-members: no header block' : header.slice(block, header.indexOf('*/', block) + 2));
    process.exit(0);
  }
  try {
    const report = syncAbsorbedMembers({ check: process.argv.includes('--check') });
    process.exit(report.changed ? 0 : 3);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
