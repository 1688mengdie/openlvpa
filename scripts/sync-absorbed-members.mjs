#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entriesOfTables, contentOf, lineTerminator, liveTableEntries, readStringArray, splitLines, tableEntries } from './toml-lines.mjs';
import { OWN_CRATES, OWN_DEPENDENCIES } from './own-crates.mjs';
import {
  EXCLUDED,
  MEMBER,
  NATIVE_ONLY_EDGES,
  REPO_ROOT,
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  UNLISTED,
  absorbedProjects,
  assertMechanismPairing,
  carriedCardNames,
  crateCardOf,
  crateDirectoryPath,
  crateMemberEntry,
  compiledProjects,
  frontendRoots,
  mechanism,
  memberCard,
  mirrorMember,
  snapshotPath,
  mirrorRoot,
  nativeOnlyCards,
  patchedCrateEdges,
  productFace,
  projectRoot,
  snapshotMemberOf,
  snapshotMemberText,
  snapshotRunningSections,
  stateCarriedCards,
  snapshotSections,
  stripManifest,
  takeRoot,
  workspaceDirectories,
} from './absorbed-sources.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOST_ROOT = resolve(__dirname, '..');
const HOST_MANIFEST = join(HOST_ROOT, 'Cargo.toml');
const COLD_START_TEMPLATE = join(HOST_ROOT, 'crates', 'wiring', 'shape', 'cold-start', 'Cargo.toml');
const COLD_START_MARK = '{{generated}}';
const HOST_ATTRIBUTES = join(HOST_ROOT, '.gitattributes');
const LANDED_EDGES = join(__dirname, 'extended-dependencies.json');

const SENTINEL_PREFIX = '# [upstream-sync]';

const SNAPSHOT_MARKER = '# >>> lvpa-snapshot';

const SNAPSHOT_CLOSE = '# <<< lvpa-snapshot';

const EXCLUDED_CRATES = 'excludedCrates';

const EXCLUDED_FROM_VENDOR = 'excludedFromVendor';

const VENDOR_DIRECTORY = 'vendor';

export function patchKey(line) {
  const match = contentOf(line).match(/^\s*([A-Za-z0-9_-]+)\s*=/);
  return match === null ? null : match[1];
}

function readJson(at) {
  try {
    return JSON.parse(readFileSync(at, 'utf8'));
  } catch (error) {
    throw new Error(`[sync-absorbed-members] ${at} does not read as JSON (${error.message})`);
  }
}

/// The rows one card states under `[patch.crates-io]`, read off the card's own text: a prompt of the one table a patch
/// edge stands in is the same reading wherever it is taken, so the step that settles edges and the step that reports an
/// edge no declaration lands read it here rather than by a second copy of it. The table ends at the segment marker the take
/// lays a second card inside this one with: that card's own tables are no part of this card's patch table, and the headers
/// below the marker are that card's rather than an end of this one.
export function patchTableRows(absorbedText) {
  const rows = [];
  let under = false;
  for (const line of splitLines(absorbedText).map(contentOf)) {
    if (line.trim().startsWith('[')) {
      under = line.trim() === '[patch.crates-io]';
      continue;
    }
    if (under) {
      if (line.startsWith(SNAPSHOT_MARKER)) break;
      rows.push(line);
    }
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

/// The entries of one table of a card, each with the change id that stands above it: an edge stands under the change id its
/// table writes over it, and the id leaves with the edge that stands below it. A line that opens the table or closes it is no
/// entry, so a table written over several lines states the edges it writes and nothing the reader cannot place.
function patchGroupsOf(lines, snapshotName) {
  const entries = [];
  const open = [];
  for (const line of lines) {
    if (/^\s*\[/.test(line)) continue;
    const key = patchKey(line);
    if (key !== null) {
      entries.push({ key, lines: [...open, line] });
      open.length = 0;
      continue;
    }
    if (line.trim() === '' || line.trim().startsWith('#')) {
      open.push(line);
      continue;
    }
    entries.push({ key: null, lines: [...open, line] });
    open.length = 0;
  }
  const groups = entries.filter((entry) => entry.key !== null);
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

/// Every edge a card states under `[patch.crates-io]`, read off the card's own tables: the step that settles which edge the root
/// writes and the step that reports an edge no declaration lands read a card one way, so the rows are read here once.
export function patchGroupsOfTable(rows, snapshotName) {
  return rows.length === 0 ? [] : patchGroupsOf(rows, snapshotName);
}

/// Every crate edge the tree states under `[patch.crates-io]`, read off the card the root adopts: a patch table states an edge
/// and the change id above it states why the tree applied it, and each edge keeps the change id it stands under here. The table
/// is read beside the lines the sentinel writes over it, so an edge whose change id leaves with no line keeps no id here.
function treePatchGroups(treeText, snapshotName) {
  return patchGroupsOf(patchTableRows(treeText), snapshotName);
}

function snapshotDeclaresWorkspaceText(text) {
  return /^[ \t]*\[workspace\]/m.test(text);
}

/// Every entry a `${TREE_MANIFEST}` carries names a file a crate stands on: the build script, the library source, a bin, an
/// example, a test or a bench. An entry whose file the tree no longer carries names a file that stands nowhere, so it leaves
/// the card with the file the strip took off the tree. What opens an entry stands or leaves with the entry, and a package
/// field that names a file leaves the same way. What the snapshot states is what stands: a line the snapshot does not carry
/// under an entry, a second entry the snapshot does not open, and a package field the snapshot does not state are lines no
/// tree ever read, and they leave the card the same way.
const TARGET_TABLES = /^(?:bin|example|test|bench)(?:\..*)?$/;

const CARD_HEADER = /^\[{1,2}([A-Za-z0-9_.-]+)\]{1,2}\s*$/;

/// A path as the card states it, read from the directory the card stands in when it names none and from the root it names when it
/// names one, and null for a path that names neither: a card states a file below its own directory or from a root, and one of
/// the two is always stated.
function resolvedFile(value, directory = '') {
  const stated = value.replace(/\\/g, '/');
  if (/^[A-Za-z]:\//.test(stated)) return stated.replace(/\/+/g, '/');
  if (stated.startsWith('/')) return stated;
  const resolved = [];
  for (const part of stated.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') resolved.pop();
    else resolved.push(part);
  }
  return resolved.length === 0 ? null : join(directory, ...resolved);
}

/// A card the strip leaves off its tree stands on the snapshot alone, and what the snapshot states is what the card says: a
/// line the snapshot does not carry under an entry, a second entry the snapshot does not open, and a package field the
/// snapshot does not state are lines no tree ever read. Where the tree carries the card, the tree's own file settles the
/// entry beside the file the card names, and the entry leaves with its file and with every line the entry opens.
export function prunedTargets(text, project, at = null) {
  const lines = splitLines(text);
  const held = ownTargets(lines);
  const root = at === null ? projectRoot(project) : dirname(at);
  const gone = new Map();
  for (const [key, at] of held.fields) {
    const file = key === 'build' ? resolvedFile(held.values.get(key)) : null;
    if (file === null || file === '') continue;
    if (!existsSync(join(root, ...file.split('/')))) gone.set(at, key);
  }
  for (const target of held.heads) {
    const file = target.path === null ? null : resolvedFile(target.path);
    if (file === null || file === '') continue;
    const roams = /^(?:bin|example|test|bench)\./.test(target.head) || target.head === 'lib';
    if (roams || existsSync(join(root, ...file.split('/')))) continue;
    gone.set(target.open, 'entry');
    for (const inside of target.inside) gone.set(inside, 'entry');
    for (let before = target.open - 1; before >= 0 && lines[before].trim() === ''; before -= 1) gone.set(before, 'space');
    for (let after = target.open + 1; after < lines.length && lines[after].trim() === ''; after += 1) {
      if (contentOf(lines[after]) === undefined) continue;
      gone.set(after, 'space');
      break;
    }
  }
  if (gone.size === 0) return text;
  return lines.filter((line, at) => !gone.has(at)).join('\n');
}

function ownTargets(lines) {
  const heads = [];
  const fields = new Map();
  const values = new Map();
  let table = null;
  let target = null;
  for (let at = 0; at < lines.length; at += 1) {
    const trimmed = contentOf(lines[at]).trim();
    const header = trimmed.match(CARD_HEADER);
    if (header !== null) {
      table = header[1];
      target = TARGET_TABLES.test(table) ? { open: at, head: table, path: null, inside: [] } : null;
      if (target !== null) heads.push(target);
      continue;
    }
    const stated = trimmed.match(/^([A-Za-z0-9_.-]+)\s*=\s*"([^"]*)"$/);
    if (target !== null) {
      target.inside.push(at);
      if (stated !== null && stated[1] === 'path') target.path = stated[2];
      continue;
    }
    if (table !== 'package' || stated === null) continue;
    fields.set(stated[1], at);
    values.set(stated[1], stated[2]);
  }
  return { heads, fields, values };
}

function seamMemberLines() {
  return [
    '# This repository\'s own seam crates. They take in no absorbed tree, so they are',
    '# written once here and named after no tree.',
    ...OWN_CRATES.map((entry) => `"${entry}",`),
  ];
}

function seamExcludeLines() {
  return null;
}

/// The root card a clone carries is written here from the template beside the order card: every generated region stands there with
/// its markers and no line inside them, so a clone states the seed alone and the regions stand written by this step after the take.
export function writeColdStartCard() {
  const lines = splitLines(readFileSync(COLD_START_TEMPLATE, 'utf8'));
  const at = lines.findIndex((line) => contentOf(line) === COLD_START_MARK);
  if (at === -1) {
    throw new Error(`[sync-absorbed-members] ${COLD_START_TEMPLATE} carries no ${COLD_START_MARK}, so no card stands written from it`);
  }
  lines.splice(at, 1);
  const text = lines.join('\n');
  if (text !== readFileSync(HOST_MANIFEST, 'utf8')) writeFileSync(HOST_MANIFEST, text, 'utf8');
  return HOST_MANIFEST;
}

function ownDependencyLines(taken) {
  const rows = [];
  for (const [crate, entries] of OWN_DEPENDENCIES) {
    const fresh = entries.filter(([key]) => !taken.has(key));
    if (fresh.length === 0) continue;
    rows.push(`# ${crate}`);
    for (const [key, value] of fresh) rows.push(`${key} = ${value}`);
  }
  if (rows.length === 0) return null;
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
  { key: 'absorbed package data', file: 'manifest', holder: 'all', table: 'workspace.package', array: null, padding: 0 },
  { key: 'absorbed patches', file: 'manifest', holder: 'tree', table: 'patch.crates-io', array: null, padding: 0 },
  { key: 'absorbed profiles', file: 'manifest', holder: 'all', table: null, array: null, padding: 0 },
  { key: 'absorbed byte fidelity', file: 'attributes', holder: 'tree', table: null, array: null, padding: 0 },
  { key: 'patched crate edges', file: 'manifest', holder: 'tree', table: 'workspace.dependencies', array: null, padding: 0 },
];

const MARKER_OPEN = ' (generated; do not edit by hand)';

function regionStem(key, holder) {
  return `${key}${holder === '' ? '' : `: ${holder}`}`;
}

/// One region stands once per holder, and the holder is the tree's root: a marker that names the tree another way — by
/// the tree's id, or by the directory its root ended in, which is how the segment was named before a root carried a tree
/// — names the same holder the marker written today names by that root. Both answer for that one holder, so the segment
/// is written once rather than twice under two names, and the older name leaves with the span it marked.
function namesHeld(stem, region, holder) {
  const named = [holder, holder.split('/').filter((part) => part !== '').pop()];
  for (const project of compiledProjects()) {
    if (mirrorMember(project, '') !== holder) continue;
    named.push(project.id, project.root.split('/').filter((part) => part !== '').pop(), ...(project.heldNames ?? []));
  }
  return named.filter((name) => typeof name === 'string' && name !== '').some((name) => stem === `${region.key} ${name}` || stem === `${region.key}: ${name}`);
}

/// Whether a stroke names its holder the way the segment is written today — by the tree's root — rather than by a name
/// the tree was written under before a root carried it: the span written by the root is the one a region keeps, and a
/// span written under an older name is the one that leaves with its own lines.
function namesHolderByRoot(stem, region, holderIds) {
  return holderIds.some((holder) => stem === `${region.key} ${holder}` || stem === `${region.key}: ${holder}`);
}

function holdersOf(region, stem, declared, treeIds) {
  const holders = [];
  for (const holder of declared) {
    if (stem === regionStem(region.key, holder)) holders.push(holder);
  }
  if (stem === region.key && declared.has('')) holders.push('');
  if (region.holder === 'tree') {
    for (const holder of treeIds) {
      if (!namesHeld(stem, region, holder) || holders.includes(holder)) continue;
      holders.push(holder);
    }
    return holders;
  }
  if (region.holder === 'all') {
    for (const holder of treeIds) {
      if (namesHeld(stem, region, holder)) holders.push('');
    }
    return holders;
  }
  for (const treeId of treeIds) {
    if (stem === `${region.key} ${treeId}` || stem === `${region.key}: ${treeId}`) holders.push('');
  }
  return holders;
}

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
  return { stem: read[1], kind: 'note' };
}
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
      .some((line) => sentinelStem(line)?.stem === stem);
    if (inner) {
      cursor = at + 1;
      continue;
    }
    spans.push({ from: at, to: close, stem });
    cursor = close + 1;
  }
  return spans;
}

/// The host card as the rows standing outside one region state it: this step replaces a region whole, so the rows a key is read
/// against are the rows the region leaves, and a row inside it is this step's own statement rather than the root's.
function hostStatedText(hostText, regionKey) {
  const lines = splitLines(hostText);
  const content = lines.map(contentOf);
  const spans = spansFor(content).filter((span) => span.stem === regionKey);
  const dropped = new Set(spans.flatMap((span) => [...Array(span.to - span.from + 1).keys()].map((offset) => span.from + offset)));
  return lines.filter((line, at) => !dropped.has(at)).join('\n');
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
  const held = new Set();
  const found = new Map();
  const orphans = [];
  const spans = new Map([...files].map(([name, file]) => [name, spansFor(file.lines.map(contentOf))]));
  for (const region of REGIONS) {
    const byRoot = (span) => Number(namesHolderByRoot(span.stem, region, treeIds));
    const ordered = [...spans.get(region.file)].sort((left, right) => byRoot(left) - byRoot(right) || left.from - right.from);
    const taken = new Map();
    for (const span of ordered) {
      if (claimed.has(`${region.file}\u0000${span.stem}\u0000${span.from}`)) continue;
      const holders = holdersOf(region, span.stem, namesOf.get(region.key), treeIds);
      const key = `${region.file}\u0000${region.key}`;
      const free = holders.find((one) => !(taken.get(key) ?? []).includes(one));
      if (free === undefined) {
        const owner = holders.find((one) => !byRoot(span) || one === holders[0]);
        const target = owner === undefined ? undefined : found.get(`${region.file}\u0000${regionStem(region.key, owner)}`);
        if (target === undefined) continue;
        claimed.add(`${region.file}\u0000${span.stem}\u0000${span.from}`);
        target.again.push(span);
        continue;
      }
      taken.set(key, [...(taken.get(key) ?? []), free]);
      claimed.add(`${region.file}\u0000${span.stem}\u0000${span.from}`);
      const at = `${region.file}\u0000${regionStem(region.key, free)}`;
      if (held.has(at)) {
        found.get(at).again.push(span);
        continue;
      }
      held.add(at);
      found.set(at, { region, span, holder: free, again: [] });
    }
    if (region.holder !== 'tree') continue;
    const live = namesOf.get(region.key) ?? new Set();
    for (const span of ordered) {
      if (claimed.has(`${region.file}\u0000${span.stem}\u0000${span.from}`)) continue;
      if (!span.stem.startsWith(`${region.key}: `)) continue;
      if (live.has(span.stem.slice(region.key.length + 2))) continue;
      claimed.add(`${region.file}\u0000${span.stem}\u0000${span.from}`);
      orphans.push({ file: region.file, span });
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
      const declaring = new Set(owned.filter((section) => section.body !== null).map((section) => section.holder));
      const kept = held.filter((entry) => declaring.has(entry.holder));
      if (kept.length === 0 || live === 0) {
        const at = insertionPoint(file.lines, region, cursor);
        plans.push({
          file: name,
          region,
          blocks,
          at: at.at,
          span: null,
          live,
          swallowed: [],
          claimedRows: [],
          again: [...held].flatMap((entry) => [entry, ...entry.again]),
        });
        if (live > 0) cursor = at.at;
        continue;
      }
      const standing = kept;
      const from = standing[0].span.from;
      const to = standing[standing.length - 1].span.to;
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
          standing.some((own) => entry.span.from > own.span.from && entry.span.to <= own.span.to),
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
        again: [...held.filter((entry) => !standing.includes(entry)).flatMap((entry) => [entry, ...entry.again]), ...standing.flatMap((entry) => entry.again)],
        slots: standing.map((entry) => ({ from: entry.span.from, to: entry.span.to, holder: entry.holder })),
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
  for (const orphan of orphans) {
    edits.push({ file: orphan.file, from: orphan.span.from, to: orphan.span.to, rows: [] });
  }
  for (const plan of plans) {
    if (plan.span === null) {
      const rows = plan.blocks.flatMap((block) => block.rows);
      const absentRow = plan.blocks.length === 1 && plan.blocks[0].rows.length === 1 && plan.live === 0;
      if (rows.length > 0 && !absentRow) {
        edits.push({ file: plan.file, from: plan.at + 1, to: plan.at, rows });
      }
      if (!absentRow) {
        for (const stale of plan.again ?? []) {
          edits.push({ file: plan.file, from: stale.from, to: stale.to, rows: [] });
        }
      }
      continue;
    }
    for (const slot of plan.slots) {
      const rows = plan.blocks.filter((block) => block.holder === slot.holder).flatMap((block) => block.rows);
      const reach = slot.from === plan.span.from ? plan.span : { from: slot.from, to: slot.to };
      edits.push({ file: plan.file, from: reach.from, to: reach.to, rows });
    }
    if (plan.blocks.length === 0) {
      edits.push({ file: plan.file, from: plan.span.from, to: plan.span.to, rows: [] });
    }
    for (const stale of plan.again ?? []) {
      edits.push({ file: plan.file, from: stale.from, to: stale.to, rows: [] });
    }
  }
  for (const edit of edits.sort((left, right) => right.from - left.from)) {
    files.get(edit.file).lines.splice(edit.from, edit.to - edit.from + 1, ...edit.rows);
  }
  return { manifest: files.get('manifest').lines, attributes: files.get('attributes').lines };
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
  const last = close - 1;
  if (region.array === null) return { kind: 'at', at: Math.min(Math.max(cursor, header), last) };
  const opened = arrayAnchor(content, region.array, header);
  if (opened === -1) {
    throw new Error(`host manifest: ${region.key} stands nowhere and its array ${region.array} = [ is not in the table`);
  }
  const shut = closingBracket(content, opened, close);
  if (shut === -1) {
    throw new Error(`host manifest: ${region.array} = [ is never closed in the table`);
  }
  const at = Math.min(Math.max(cursor, shut - 1), last);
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
  if (body === null) return [marker.absent];
  return [
    marker.begin,
    ...body.flatMap((line) => line.split('\n')),
    ...Array(section.padding).fill(''),
    marker.end,
  ];
}


/// Every crate card a tree carries as it is taken, stated as the place it stands at below the tree root: a tree lists the
/// crates it holds members of, and a member no card answers is a member cargo is handed and finds nothing at.
function crateCardsBelow(project) {
  const fronts = frontendRoots(project).map((root) => (root === '.' ? '' : root));
  return [...snapshotSections(project).keys()].filter((where) => {
    if (where.split('/').pop() !== TREE_MANIFEST) return false;
    const directory = where.split('/').slice(0, -1).join('/');
    return !fronts.some((front) => front === directory || front.startsWith(`${directory}/`));
  });
}

function staleSnapshotEntries(project, snapshotText, sourceName) {
  const stale = [];
  if (!snapshotDeclaresWorkspaceText(snapshotText)) return stale;
  const tree = new Set(crateCardsBelow(project)
    .map((where) => where.split('/').slice(0, -1).join('/') || '.'));
  for (const array of ['members', 'exclude']) {
    for (const entry of readStringArray(snapshotText, array, sourceName)) {
      const holds = [...tree].some((card) => entry === card || (array === 'members' && card.startsWith(`${entry}/`)));
      if (!holds) stale.push({ array, entry });
    }
  }
  return stale;
}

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

function rewritePathValues(line, replacer) {
  const valuePath = new RegExp(`("|')([^"']+)("|')`, 'g');
  return line.replace(valuePath, (match, open, target, close) => replacer(open, target, close, line));
}

function reRootPathValue(open, target, close, line, project = null) {
  const normalized = target.replace(/\\/g, '/');
  if (!isFilePath(line) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized) || normalized.startsWith('$')) {
    return `${open}${normalized}${close}`;
  }
  const rooted = underTrees(normalized);
  const below = treeNamedIn(line);
  if (rooted.length > 1) {
    throw new Error(
      `[sync-absorbed-members] ${JSON.stringify(normalized)} stands under ${rooted.map((project) => project.id).join(' and ')}, and ` +
        'a path the mirror states stands under one tree',
    );
  }
  if (rooted.length === 1) return `${open}${cardPath(normalized, cardBase(mirrorRoot(rooted[0])))}${close}`;
  if (below.length !== 0) return `${open}${cardPath(normalized, cardBase(mirrorRoot(below[0])))}${close}`;
  return `${open}${localPath(normalized, line, project)}${close}`;
}

/// A value written from the card that states it: the `path` of a patch edge is where the crate the tree patches stands below
/// the card that states the edge, and the place a card's edge is read below is the directory that card's crate stands in: an
/// edge of a member card names a source beside that crate, below the crate's own directory, and the root reads it once the value
/// stands stated from the repository root. A `members` or `exclude` entry is the place its directory stands at below the card,
/// and the card the root reads names the entries it names either way.
function localPath(normalized, line, project = null) {
  if (!isPathValue(line)) return normalized;
  if (normalized.startsWith('/')) return normalized;
  return cardPath(normalized, cardBase(project === null ? REPO_ROOT : edgeCardRoot(project)));
}

/// The card a tree's patch edge stands on, as the directory it is read from: a tree that hands in one crate states its edges on
/// that crate's card, and a tree that states members of its own card states them at its root.
function edgeCardRoot(project) {
  return join(mirrorRoot(project), ...dirname(crateCardOf(project)).split('/').filter((part) => part !== '' && part !== '.'));
}

function isFilePath(line) {
  return /^\s*(path|members|exclude|default-members)\s*=/.test(line) || /(?:^|[{,])\s*(path|members|exclude|default-members)\s*=/.test(line);
}

/// Whether the line states a value that names a place rather than a crate field that reads one: a line states such a value on
/// its own or inside the table it opens, and a line states any other value beside it.
function isPathValue(line) {
  const body = line.slice(line.indexOf('=') + 1);
  return /^\s*path\s*=/.test(line) || /path\s*=/.test(body);
}

/// The trees a path stated from the repository root stands under, read off the directory each declared tree is laid at: a
/// place the mirror carries is a place below one tree's root, and a place below the root of this repository stands under none.
function underTrees(stated) {
  const base = stated.split('/').filter((part) => part !== '');
  return absorbedProjects().filter((project) => {
    const root = mirrorMember(project, '').split('/').filter((part) => part !== '');
    return root.every((segment, at) => base[at] === segment);
  });
}

/// The tree a line of a card names, read off the root each declared tree stands at: a line states `.lvpa/mirror/openbitfun`
/// only when it names that tree, and a line naming no tree of this repository stands on no one.
function treeNamedIn(line) {
  const normalized = line.replace(/\\/g, '/');
  const named = absorbedProjects().filter((project) => normalized.includes(project.root));
  if (named.length > 1) {
    throw new Error(
      `[sync-absorbed-members] ${JSON.stringify(line.trim())} names ${named.map((project) => project.id).join(' and ')}, and one ` +
        'line of a card stands on one tree',
    );
  }
  return named;
}

/// The directory a card stands in, stated from the repository root, and the base every local path of that card is read below:
/// a path a card writes `third_party/wry` names the directory below the card it stands on, and the card the mirror carries
/// stands under the mirror's root, so the path the mirror card writes names the same directory only once it is stated from
/// where that card stands from the root. A card standing at the root states its own directory, and its paths stand as written.
export function cardBase(root) {
  const under = relative(REPO_ROOT, root);
  if (under === '') return '';
  if (under === '..' || under.startsWith(`..${sep}`) || isAbsolute(under)) {
    throw new Error(
      `[sync-absorbed-members] ${root} stands outside ${REPO_ROOT}, and a path the mirror states is read from the root of this repository`,
    );
  }
  return under.split(sep).join('/');
}

/// The path a card states, as the mirror card states it: a place below the card's own directory prefixed by where that
/// directory stands from the root, and a place stated from a root of its own left as it is written.
export function cardPath(value, base) {
  const stated = value.replace(/\\/g, '/');
  if (/^[A-Za-z]:\//.test(stated) || stated.startsWith('/') || base === '') return stated;
  const statedSegments = stated.split('/').filter((part) => part !== '');
  const baseSegments = base.split('/').filter((part) => part !== '');
  if (baseSegments.every((segment, at) => statedSegments[at] === segment)) return statedSegments.join('/');
  return `${base}/${statedSegments.join('/')}`;
}

/// Whether the member the mirror carries for a single-crate tree states a crate target that reads the frontend its shell
/// was built from: one entry would then stand as the crate as well as the shell, and that tree is the shell a tree gives up.
function entryReachesShell(project) {
  const root = `${project.root}/${crateMemberEntry(project)}`.replace(/\/+$/, '');
  return statedTargets(project, snapshotMemberText(project))
    .some((entry) => entry === root || entry.startsWith(`${root}/`));
}

function statedTargets(project, cardText) {
  const root = `${project.root}/${crateMemberEntry(project)}`.replace(/\/+$/, '');
  const entries = [];
  let holdsTargets = false;
  for (const line of splitLines(cardText).map(contentOf)) {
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

const PATCH_UNCARRIED = ['tao', 'wry'];

/// The crates one cargo graph resolves once, each under a series it refuses in place of another: two such edges answer the
/// resolver for one graph. The first tree that states an edge on the crate names the series the root table holds; every later
/// tree's edge on that crate answers to that series rather than to a second one, and the edges stand in the root table as one
/// table there holds one key. What stands on the lines of the crate the root table resolves is the `path` of the tree that
/// states the patch source, which is where the source stands.
function oneSeriesEdges(collected, hostText) {
  const root = splitLines(hostText).map(contentOf);
  const opened = root.findIndex((line) => line.trim() === '[patch.crates-io]');
  const closed = opened === -1 ? opened : nextHeader(root, opened + 1);
  const landed = new Map();
  for (let at = opened + 1; opened !== -1 && at < closed; at += 1) {
    const key = patchKey(root[at]);
    if (key !== null) landed.set(key, root[at]);
  }
  const held = new Map();
  for (const { snapshotName, rows } of collected) {
    for (const row of rows ?? []) {
      const key = patchKey(row);
      if (key === null) continue;
      if (!held.has(key)) {
        held.set(key, { key, from: snapshotName, lines: [row] });
        continue;
      }
      const first = held.get(key);
      if (first.from === snapshotName) continue;
      if (!landed.has(key)) {
        throw new Error(
          `host manifest: ${snapshotName} and ${first.from} both state \`${key}\` under \`[patch.crates-io]\`, and the root table ` +
            'states no series of that crate for the second edge to answer to',
        );
      }
      first.series = true;
      first.landed = [landed.get(key)];
    }
  }
  for (const entry of held.values()) {
    if (entry.series) entry.lines = entry.landed;
  }
  return held;
}

/// The lines of a tree's `[patch.crates-io]` as the root table carries them: the place an edge names is where the source it
/// patches stands from the repository root. The place is read below the card that stated the edge, and the card a tree states
/// an edge on is the card whose table the edge is read off, so a place a member card names stands below that member's crate.
/// The root writes its own table, so every edge the tree states stands there and an edge stands under the change id the tree
/// wrote over it: a table the root adopts is a table no member states, whichever card the tree wrote it on.
function buildPatchLines(edgesText, snapshotName, project) {
  const rows = patchTableRows(edgesText);
  const rerooted = [];
  const open = [];
  for (const line of rows) {
    if (line.trim() === '') continue;
    if (line.trim().startsWith('#')) {
      open.push(line);
      continue;
    }
    const key = patchKey(line);
    if (key === null) {
      rerooted.push(...open.splice(0), line);
      continue;
    }
    if (PATCH_UNCARRIED.includes(key)) {
      open.length = 0;
      continue;
    }
    rerooted.push(...open.splice(0), rewritePathValues(line, (quote, target, close, current) =>
      reRootPathValue(quote, target, close, current, project)));
  }
  return rerooted.length === 0 ? null : rerooted;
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
  for (const { project, blocks } of collected) {
    for (const block of blocks) {
      const header = profileHeader(block[0]);
      const entries = block
        .slice(1)
        .map((line) => rewritePathValues(line, (open, target, close, current) => reRootPathValue(open, target, close, current, project)))
        .filter((line) => !/^\s*#/.test(line) && line.trim() !== '');
      if (!merged.has(header)) {
        merged.set(header, { trees: [project.id], entries: new Map() });
      }
      const table = merged.get(header);
      if (!table.trees.includes(project.id)) table.trees.push(project.id);
      for (const line of entries) {
        const { key, value } = profileValue(line);
        if (!table.entries.has(key)) {
          table.entries.set(key, { value, from: project.id });
          continue;
        }
        const held = table.entries.get(key);
        const better = strictlyBetter(key, held.value, value);
        if (better === null) {
          throw new Error(
            `profile: ${header} \`${key}\` is ${JSON.stringify(held.value)} in ${held.from} and ${JSON.stringify(value)} in ` +
              `${project.id}, and neither is the stricter value, so the two trees cannot be one profile`,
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
    rows.push(header, `# [upstream-sync] ${sources}`);
    for (const key of keys) rows.push(`${key} = ${table.entries.get(key).value}`);
    rows.push('');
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

function withContinuation(entry) {
  const trail = entry.value.match(/(\s+#[^\n"]*)$/)?.[1] ?? '';
  if (entry.lines.length <= 1) return { ...entry, trail };
  const [first, ...rest] = entry.lines;
  const stated = first.match(/^(\s*)([A-Za-z0-9_-]+)\s*=\s*([\s\S]*)$/);
  const head = stated === null ? entry.value : stated[3].trim();
  const tail = rest.map((line) => contentOf(line).trim()).join('\n');
  const value = `${head}\n${tail}`;
  return {
    ...entry,
    value,
    trail,
    lines: [`${stated === null ? entry.key : stated[2]} = ${value.replace(/\s*\n\s*/g, ' ')}`],
  };
}

function ownDependencyEntries(absorbedText, hostOwn, snapshotName) {
  const declared = /^[ \t]*\[workspace\.dependencies\]/m.test(absorbedText)
    ? tableEntries(absorbedText, 'workspace.dependencies', snapshotName).map(withContinuation).filter((entry) => !hostOwn.has(entry.key))
    : [];
  const home = absorbedProjects().find((project) => project.snapshotFile === snapshotName);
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
      ...reached.map((entry) => {
        const value = dependencyValue(entry);
        const placed = value.kind === 'path' && home !== undefined && !isAbsolute(value.path)
          ? { ...value, path: cardPath(value.path, cardBase(mirrorRoot(home))) }
          : value;
        return { ...entry, ...placed, rest: bareEnding(value.rest), trail: entry.trail ?? '', origin: 'workspace' };
      }),
      ...directDependencyEntries().map((entry) => ({ ...entry, origin: 'card' })),
    ],
    hostOwn,
  };
}

const DEPENDENCY_TABLES = /^(target\..*\.)?(dependencies|build-dependencies)$/;

function patchedEdgeEntries() {
  const entries = [];
  for (const project of compiledProjects()) {
    for (const { key, version } of patchedCrateEdges(project)) {
      entries.push({
        key,
        version,
        rest: '',
        trail: '',
        lines: [],
        standing: MEMBER,
        origin: 'edge',
        from: project.snapshotFile,
        standingNote: `${project.snapshotFile} at the edge a patch of \`${key}\` requires`,
      });
    }
  }
  return entries;
}

function directDependencyEntries() {
  const entries = [];
  for (const project of compiledProjects()) {
    const snapshotName = project.snapshotFile;
    const gitLanded = landedGitEdges(project);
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
          under = header !== null && DEPENDENCY_TABLES.test(header[1].trim());
          continue;
        }
        if (!under) continue;
        const stated = line.match(/^(\s*)([A-Za-z0-9_-]+)\s*=\s*(.*)$/);
        if (stated === null) continue;
        const key = stated[2];
        const raw = stated[3].trim();
        const trail = raw.match(/(\s+#[^\n"]*)$/)?.[1] ?? '';
        const statedValue = raw.slice(0, raw.length - trail.length);
        if (/^\{[^}]*\bworkspace\s*=\s*true/.test(statedValue)) continue;
        if (/\boptional\s*=\s*true/.test(statedValue)) continue;
        const declared = dependencyValue({ value: statedValue });
        const landed = /\bgit\s*=/.test(declared.rest) ? landedGitEntry(key, declared, gitLanded.get(key), snapshotName) : declared;
        const series = landedSeries(key);
        if (landed.version === null && series === null) continue;
        if (standing === EXCLUDED && series === null) continue;
        entries.push({
          key,
          indent: stated[1],
          value: raw,
          version: series ?? landed.version,
          rest: landed.rest,
          trail,
          lines: [line],
          standing,
          from: snapshotName,
          standingNote: standing === UNLISTED
            ? `${snapshotName} at the card edge of a crate the tree lists under neither \`members\` nor \`exclude\`, \`${key} = ${raw}\``
            : standing === EXCLUDED
              ? `${snapshotName} at the card edge of a crate the tree lists as \`exclude\`, \`${key} = ${raw}\``
              : `${snapshotName} at the member card edge \`${key} = ${raw}\``,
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
  for (const project of compiledProjects()) {
    for (const { text } of memberTexts(project)) {
      for (const entry of entriesOfTables(text, DEPENDENCY_TABLES, project.snapshotFile)) {
        if (!/^\{\s*workspace\s*=\s*true\b/.test(entry.value)) continue;
        demanded.add(entry.key);
      }
    }
  }
  return demanded;
}

function landedGitEdges(project) {
  const stated = project.sync?.gitEdges;
  if (stated === null || typeof stated !== 'object') {
    return new Map();
  }
  const held = new Map();
  for (const [key, edge] of Object.entries(stated)) {
    held.set(key, { version: edge.version, features: Array.isArray(edge.features) ? edge.features : [] });
  }
  return held;
}

export function splitFields(body) {
  const out = [];
  let depth = 0;
  let quote = null;
  let field = '';
  for (const character of body) {
    if (quote !== null) {
      if (character === quote) quote = null;
      field += character;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      field += character;
      continue;
    }
    if (character === '[' || character === '{' || character === '(') {
      depth += 1;
      field += character;
      continue;
    }
    if (character === ']' || character === '}' || character === ')') {
      depth = Math.max(0, depth - 1);
      field += character;
      continue;
    }
    if (character === ',' && depth === 0) {
      out.push(field);
      field = '';
      continue;
    }
    field += character;
  }
  if (field.trim() !== '') out.push(field);
  return out;
}

function fieldsOf(rest) {
  const fields = new Map();
  for (const part of splitFields(rest)) {
    const [key, ...value] = part.split('=');
    const named = key.trim();
    if (named === '') continue;
    fields.set(named, value.join('=').trim());
  }
  return fields;
}

function gitFields(value) {
  return [...fieldsOf(value.rest).keys()].filter((field) => ['git', 'rev', 'tag', 'branch', 'registry'].includes(field));
}

function landedGitEntry(key, value, landed, where) {
  if (gitFields(value).length === 0) return value;
  if (landed === undefined) {
    throw new Error(
      `[sync-absorbed-members] ${where} states \`${key}\` as { ${value.rest.trim()} }, and no \`sync.gitEdges\` entry in ` +
        'scripts/absorbed-sources.json states the series the tree means: an edge re-written off a commit names the series the ' +
        'crate publishes, and a take names no other',
    );
  }
  const features = landed.features.length === 0
    ? value.rest.replace(/\bfeatures\s*=\s*\[[^\]]*\]\s*,?\s*/g, '').replace(/,\s*$/, '').trim()
    : `features = [${landed.features.map((name) => JSON.stringify(name)).join(', ')}]`;
  return { kind: 'table', version: landed.version, rest: features };
}

function dependencyValue(entry) {
  const value = entry.value.replace(/\s*\n\s*/g, ' ');
  const version = value.match(/version\s*=\s*"([^"]*)"/);
  if (version !== null) {
    const rest = value
      .replace(/^\{/, '')
      .replace(/\}$/, '')
      .replace(/version\s*=\s*"[^"]*"\s*,?/, '')
      .replace(/,\s*$/, '')
      .trim();
    return { kind: 'table', version: version[1], rest };
  }
  const bare = value.match(/^"([^"]*)"$/);
  if (bare !== null) return { kind: 'bare', version: bare[1], rest: '' };
  /// An edge that names a place rather than a series is a crate of this repository's own: the place it names is where the
  /// crate stands, and a series beside it would be a second statement of what that place resolves.
  const held = value.match(/\bpath\s*=\s*"([^"]*)"/);
  if (held !== null) {
    return { kind: 'path', path: held[1].replace(/\\/g, '/'), version: null, rest: value.replace(/\bpath\s*=\s*"[^"]*"\s*,?\s*/g, '').replace(/^\{/, '').replace(/\}$/, '').replace(/,\s*$/, '').trim() };
  }
  return { kind: 'opaque', version: null, rest: value };
}

function renderDependency(key, merged) {
  const { kind, version, rest, lines, rewritten, trail } = merged;
  if (!rewritten) return lines;
  const note = trail ?? '';
  const bare = String(rest).replace(/\}\s*(?:#[^\n"]*)?\s*$/, '').trim();
  if (kind === 'bare') return [`${key} = "${version}"${note}`];
  if (kind === 'path') return [`${key} = { ${[`path = "${merged.path}"`, ...(bare === '' ? [] : [bare])].join(', ')} }${note}`];
  return [`${key} = { ${[`version = "${version}"`, ...(bare === '' ? [] : [bare])].join(', ')} }${note}`];
}

/// An entry as its value ends and not as the comment beside it reads: the `}` a table closes on is the last one the value
/// carries, and a `#` after it opens the note that stands on the line rather than a field of the table.
function bareEnding(raw) {
  const note = raw.match(/(\s+#[^\n"]*)$/)?.[1] ?? '';
  return note === '' ? raw : raw.slice(0, raw.length - note.length);
}

function renderDependencyRows(merged, yielded) {
  if (merged === null) return null;
  for (const [key, entry] of merged) {
    if (entry.kind === 'path') continue;
    if (entry.version === null || entry.version === undefined) {
      throw new Error(
        `workspace data: \`${key}\` stands in the mirror with no version, and an entry written off it states no series: ` +
          'the row this step renders is one the mirror graph resolves',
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
    rows.push(...renderDependency(key, { ...entry, rewritten: true, rest: stricterRest(entry.rest, yielded.get(key) ?? '') }));
  }
  return rows;
}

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

const LANDED_FACES = ['series', 'features'];

function landedTable() {
  if (!existsSync(LANDED_EDGES)) return {};
  const table = readJson(LANDED_EDGES);
  for (const name of Object.keys(table)) {
    if (name.startsWith('_')) continue;
    if (!LANDED_FACES.includes(name)) {
      throw new Error(
        `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries \`${name}\`, and that table settles crates on ` +
          `\`${LANDED_FACES.join('` and `')}\` alone: \`series\` states the one series the mirror resolves and \`features\` the ` +
          'features the mirror adds to the series its cards state',
      );
    }
  }
  return table;
}

function landedFace(name) {
  const face = landedTable()[name];
  if (face === undefined) return new Map();
  if (face === null || typeof face !== 'object' || Array.isArray(face)) {
    throw new Error(
      `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries \`${name}\` as ${JSON.stringify(face)}, and the ` +
        `${name} face of that table is an object keyed by the group each row settles`,
    );
  }
  const held = new Map();
  const seen = new Map();
  for (const [at, rows] of Object.entries(face)) {
    if (at.startsWith('_')) continue;
    if (!Array.isArray(rows)) {
      throw new Error(
        `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries \`${name}.${at}\` as ${JSON.stringify(rows)}, and ` +
          'a group of that table is a list of the rows it settles',
      );
    }
    for (const row of rows) {
      if (typeof row?.package !== 'string') {
        throw new Error(
          `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries a row of \`${name}.${at}\` naming no package, ` +
            'and every row of that table settles one',
        );
      }
      const rowAt = landRowKey(name, row, at);
      const twice = seen.get(rowAt);
      if (twice !== undefined) {
        throw new Error(
          `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries ${rowAt} twice on the \`${name}\` face ` +
            `(\`${twice}\` and \`${at}\`), and one reading states that row once`,
        );
      }
      seen.set(rowAt, at);
      const one = landedRowKey(name, row);
      if (!held.has(one)) held.set(one, []);
      held.get(one).push({ ...row, at });
    }
  }
  return held;
}

function landRowKey(name, row, at) {
  const crate = typeof row.crate === 'string' ? row.crate : row.crate === undefined ? null : undefined;
  if (crate === undefined) {
    throw new Error(
      `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries a row of \`${name}.${at}\` for \`${row.package}\` ` +
        `stating crate = ${JSON.stringify(row.crate)}, and a row stands on one crate or stands on the mirror`,
    );
  }
  return crate === null ? `\`${row.package}\`` : `\`${row.package}\` on \`${crate}\``;
}

function landedRowKey(name, row) {
  if (name === 'series') return row.package;
  const scope = typeof row.scope === 'string' ? row.scope : null;
  return `${row.crate ?? ''}\u0000${row.package}\u0000${scope ?? ''}`;
}

function landedSeries(key) {
  const rows = landedFace('series').get(key);
  if (rows === undefined) return null;
  if (rows.length !== 1) {
    throw new Error(
      `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries \`${key}\` on the \`series\` face for ` +
        `${rows.map((row) => `\`${row.crate}\``).join(' and ')}, and the mirror resolves one series of one crate: a series ` +
        'row stands for the whole graph, so it names no crate',
    );
  }
  const [held] = rows;
  if (typeof held.version !== 'string') {
    throw new Error(
      `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries \`series.${held.at}\` for \`${key}\` stating ` +
        `version = ${JSON.stringify(held.version)}, and a series row states the one series the mirror resolves`,
    );
  }
  return held.version;
}

function landedEdges() {
  return [...landedFace('features').values()].flat();
}

function landedFeatureRows(packageName) {
  const rows = new Map();
  for (const row of landedEdges()) {
    if (row.package !== packageName) continue;
    const held = rows.get(row.at) ?? new Set();
    for (const name of Array.isArray(row.features) ? row.features : []) held.add(name);
    rows.set(row.at, held);
  }
  return rows;
}

function landedFeatureNames(packageName) {
  const names = new Set();
  for (const held of landedFeatureRows(packageName).values()) {
    for (const name of held) names.add(name);
  }
  return [...names];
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
  if (landed !== null) return { version: landed, from: held.from };
  const left = caretRange(held.version);
  const right = caretRange(incoming.version);
  if (left === null || right === null) {
    if (held.version !== incoming.version) {
      throw new Error(
        `workspace data: \`${key}\` is ${JSON.stringify(held.version)} in ${held.from} and ${JSON.stringify(incoming.version)} in ` +
          `${incoming.from}, and neither states a caret range this step can compare, so one shared entry cannot be written`,
      );
    }
    return { version: held.version, from: held.from };
  }
  const leftCovers = caretAllows(left, incoming.version);
  const rightCovers = caretAllows(right, held.version);
  if (leftCovers && rightCovers) return { version: held.version, from: held.from };
  if (leftCovers) return { version: higherOf(held, incoming), from: held.from };
  if (rightCovers) return { version: higherOf(incoming, held), from: incoming.from };
  throw new Error(
    `workspace data: no single range satisfies both trees for \`${key}\`: ${held.from} names ${JSON.stringify(held.version)} ` +
      `and ${incoming.from} names ${JSON.stringify(incoming.version)}, and neither range accepts the other's version. ` +
      `The two trees cannot share one graph through one entry, and ${CONVERGENCE.split(/[\\/]/).pop()} does not settle it: a version written ` +
      'there would be one tree\'s declaration standing over the other\'s, which is the difference this repository does not ' +
      'paper over. Settle it in the tree that is wrong, or name the crate as one whose instance a path holds.',
  );
}

function higherOf(one, other) {
  const left = caretRange(one.version);
  const right = caretRange(other.version);
  if (left === null || right === null) return one.version;
  const rank = (range) => [range.major, range.minor ?? -1, range.patch ?? -1];
  const [a, b] = [rank(left), rank(right)];
  const compare = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  return compare >= 0 ? one.version : other.version;
}

function stricterRest(held, incoming) {
  if (held === '' || incoming === '') return held === '' ? incoming : held;
  if (held === incoming) return held;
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
  const yielded = new Map([...new Set(landedEdges().map((edge) => edge.package))]
    .map((packageName) => [packageName, edgeRest({ features: landedFeatureNames(packageName) })]));
  const landed = new Map();
  for (const { snapshotName, entries } of collected) {
    for (const entry of entries) {
      const incoming = {
        kind: entry.kind,
        version: entry.version,
        path: entry.path ?? null,
        rest: bareEnding(entry.rest),
        from: entry.from ?? snapshotName,
        standingNote: entry.standingNote ?? null,
        trail: entry.trail ?? '',
        lines: entry.lines,
      };
      if (entry.origin === 'card' || entry.origin === 'edge') {
        const series = landedSeries(entry.key);
        if (series === null) {
          console.log(
            `[sync-absorbed-members] ${entry.standingNote} stands on its own member card and the mirror writes no shared entry for it: ` +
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
            trail: incoming.trail,
            rewritten: true,
            trees: [snapshotName],
          });
          continue;
        }
        at.trees = [...new Set([...at.trees, snapshotName])];
        at.rest = stricterRest(at.rest, incoming.rest);
        at.trail = at.trail || incoming.trail;
        continue;
      }
      const held = merged.get(entry.key);
      if (held === undefined) {
        const one = landedSeries(entry.key);
          merged.set(entry.key, {
          ...incoming,
          ...(one === null ? {} : { version: one, rewritten: true }),
          trail: entry.trail ?? '',
          trees: [snapshotName],
          cardStood: entry.origin === 'card',
          cards: entry.origin === 'card' ? [entry.standingNote] : [],
        });
        continue;
      }
      const trees = [...new Set([...held.trees, snapshotName])];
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
          trail: table.trail || (table === held ? incoming.trail : held.trail),
          from: pick.from,
          standingNote: null,
          trees,
          lines: table.lines,
          rewritten: true,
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
        trail: held.trail || incoming.trail,
        from: pick.from,
        standingNote: null,
        trees,
        lines: held.lines,
        rewritten: true,
        cardStood: held.cardStood || incoming.cardStood,
        cards: [...(held.cards ?? []), ...(incoming.cards ?? [])],
      });
    }
  }
  if (merged.size === 0) return null;
  return merged;
}

function hostOwnedKeys(text) {
  const keys = new Set();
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

function statedMember(members, excludes) {
  const held = [...members].sort((one, other) => (one === '.' ? 1 : other === '.' ? -1 : 0));
  const excluded = new Set(excludes);
  return held.filter((entry) => !excluded.has(entry));
}

/// The directories the strip manifest states as carried and not taken: each is a directory the mirror does not lay, so the
/// root cargo reads hands them in no member it would find nothing at.
function excludedCratesOf(project) {
  const face = stripManifest(project)[EXCLUDED_CRATES];
  if (face === undefined) return [];
  if (!Array.isArray(face)) {
    throw new Error(`[sync-absorbed-members] ${project.stripManifest} carries ${EXCLUDED_CRATES} as no array`);
  }
  return face;
}

/// A card a tree states stands where the mirror reads it, not over the directories the take leaves: a directory the strip
/// leaves where it stands is one the mirror holds no card under, so the card the mirror carries is the tree's card without
/// the entries the root names for it and without the rows that name those entries. Every other line stays as the tree wrote it.
function leftCratesOff(project, cardText) {
  const left = excludedCratesOf(project).map((entry) => entry.split('/').filter((part) => part !== '').join('/'));
  if (left.length === 0) return cardText;
  const named = (value) => value.split('/').filter((part) => part !== '').join('/');
  const keeps = (value) => !left.includes(named(value));
  const kept = [];
  let inArray = null;
  for (const line of splitLines(cardText).map(contentOf)) {
    const opening = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*\[(.*)$/);
    if (inArray !== null) {
      const entry = line.match(/^\s*"([^"]+)"\s*,?\s*(?:\])?\s*$/);
      if (entry !== null && !keeps(entry[1])) continue;
      if (/\]/.test(line)) inArray = null;
      kept.push(line);
      continue;
    }
    if (opening !== null && !opening[2].includes(']')) {
      inArray = opening[1];
      kept.push(line);
      continue;
    }
    const row = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*"?([^"{]*?)"?\s*$/);
    if (row !== null && row[2] !== undefined && row[2] !== '' && !keeps(row[2])) continue;
    const edge = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*\{\s*path\s*=\s*"([^"]+)"/);
    if (edge !== null && !keeps(edge[2])) continue;
    kept.push(line);
  }
  return kept.join('\n');
}


/// The entries of a workspace card that stand outside the shell a tree gives up: where a tree gives its shell's directory up
/// whole, the entries that directory answers for stand in no member, since that shell is the one this repository does not
/// take. The shell's own directory is the one place that tree states for it, and the frontend a sibling carries stands at the
/// tree root beside it rather than below it.
function outsideShell(project, entries) {
  const shell = productFace(project);
  if (shell.kind !== 'the-directory') return entries;
  return entries.filter((entry) => {
    const at = `${project.root}/${entry === '.' ? '' : entry}`.replace(/\/+$/, '');
    return at !== `${project.root}/${shell.directory}`;
  });
}

/// The tree's own tables, as the one card the root adopts states them: a tree that hands in one crate states its profiles and
/// its patched edges on the crate's card alone, and its root card states members of no workspace, so the tables read here are
/// the crate card's while the member list is read off the root.
function treeTablesText(project, commands, rootText, crateText) {
  if (commands || crateText === null) return rootText;
  const root = splitLines(rootText).filter((line) => !/^[ \t]*\[(?:workspace|patch|profile)[./\]]/.test(contentOf(line)));
  return `${crateText}\n${root.join('\n')}`;
}

/// Every key a crate card inherits from the root package table is a key the root supplies, and the root's own value is the one
/// every crate reads. A key the root states outside this region is the row every member is read against, and a table states one
/// row of a key, so the root's row is left as it stands and the segment states nothing beside it; a key the root states nowhere is
/// carried whole, since a card reading a key no row stands on is a card this root cannot be parsed without.
/// The rows this region holds are the rows this step writes, so they are no statement of what the root supplies: reading them as
/// the root's own rows leaves a key the region already carries out of the region it is written to, and the write that replaces the
/// region then drops the row rather than restating it.
function packageDataLines(expected, hostText) {
  const rows = [];
  const from = new Set(liveTableEntries(hostStatedText(hostText, 'absorbed package data'), 'workspace.package', HOST_MANIFEST)
    .map((entry) => entry.key));
  const carried = new Map();
  for (const { project, segments } of expected) {
    for (const [key, value] of segments.package ?? []) {
      if (from.has(key)) continue;
      const other = carried.get(key);
      if (other !== undefined && other.value !== value) {
        throw new Error(
          `[sync-absorbed-members] ${project.snapshotFile} states \`${key}\` as ${value} under \`[workspace.package]\`, and ` +
            `${other.from} states it as ${other.value}: one key is one value every inheriting crate reads`,
        );
      }
      carried.set(key, { value, from: project.id });
    }
  }
  for (const [key, { value, from: tree }] of carried) {
    rows.push(`# [upstream-sync] carried by ${tree}, whose cards read it from the root`);
    rows.push(`${key} = ${value}`);
  }
  return rows;
}

/// The name a workspace card states for the members it lists: a member that states `version.workspace = true` reads the series the
/// root states, and the root's series is the one that member's own place resolves, so the name the tree states of that series is
/// the one row a member's version stands on.
function nameOfWorkspace(text) {
  const lines = splitLines(text).map(contentOf);
  const start = lines.findIndex((line) => line.trim() === '[workspace.package]');
  for (let at = start + 1; start !== -1 && at < lines.length; at += 1) {
    if (/^\s*\[/.test(lines[at])) break;
    const quoted = lines[at].match(/^\s*name\s*=\s*"([^"]+)"\s*$/);
    if (quoted !== null) return quoted[1];
  }
  return null;
}

function buildExpectedSegments(project, snapshotMemberTextValue) {
  const snapshotName = project.snapshotFile;
  const memberText = leftCratesOff(project, snapshotMemberTextValue);
  const commands = mechanism(project) === 'cargo-workspace';
  const crateCard = commands ? null : liveCardText(project);
  const edgesText = crateCard === null ? memberText : claimPatchTable(project, memberText, crateCard);
  const tablesText = treeTablesText(project, commands, memberText, crateCard);
  const hostText = readFileSync(HOST_MANIFEST, 'utf8');
  const packageName = commands ? nameOfWorkspace(memberText) : null;
  const packageRows = commands
    ? entriesOfTables(memberText, /^workspace\.package$/, snapshotName)
      .filter((entry) => !(entry.key === 'name' && packageName !== null))
      .map((entry) => [entry.key, entry.value.trim()])
    : [];
  const depended = ownDependencyEntries(
    edgesText,
    hostOwnedKeys(hostText),
    snapshotName,
  ).entries;
  const patched = () => {
    const lines = buildPatchLines(edgesText, snapshotName, project);
    takeMemberTable(project);
    return lines === null ? null : patchGroupsOfTable(lines, snapshotName);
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
    const carried = outsideShell(project, statedMember(members, upstreamExcludes));
    const note = generatedNote(snapshotName);
    return {
      members: [...note, ...carried.map((entry) => `"${mirrorMember(project, entry)}",`)],
      excludes: [
        ...note,
        ...upstreamExcludes
          .filter((entry) => !excludedCratesOf(project).includes(entry))
          .map((entry) => `"${mirrorMember(project, entry)}",`),
        ...excludedCratesOf(project).map((entry) => `"${mirrorMember(project, entry)}",`),
      ],
      data: null,
      dependencies: depended,
      patchKeys: patchKeys(patched()),
      patches: patchRows(patched()),
      profiles: profileTables(memberText),
      package: packageRows,
      attributes: buildByteFidelityLines(project),
      upstreamCount: members.length,
    };
  }

  assertMechanismPairing(project);
  const memberDirectory = crateMemberEntry(project);
  const crateCardText = crateCard ?? snapshotMemberText(project);
  const crateRole = 'This entry is the backend crate the extension mechanism hands in, never the shell a tree gives up: ';
  const crateName = nameOf(crateCardText);
  if (crateName === null) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} names no crate in the card the mirror carries at ${JSON.stringify(memberCard(project))}, ` +
        `so the member the mirror carries for it stands at ${JSON.stringify(memberDirectory)} and answers to no name the tree states. ` +
        crateRole +
        'a member the mirror cannot name is the shell as readily as it is the crate',
    );
  }
  const shell = productFace(project);
  if (shell.kind === 'the-directory' && (shell.directory === memberDirectory || memberDirectory.startsWith(`${shell.directory}/`))) {
    throw new Error(
      `[sync-absorbed-members] the crate ${project.id} hands in stands at ${JSON.stringify(memberDirectory)}, and the directory ` +
        `${JSON.stringify(shell.directory)} the tree gives its shell up with stands there too, so the member the mirror carries ` +
        `would carry the tree's shell as well. ` +
        crateRole +
        'that tree is the shell a tree gives up, and its frontend enters by the MiniApp landing',
    );
  }
  if (entryReachesShell(project)) {
    throw new Error(
      `[sync-absorbed-members] the crate ${project.id} hands in as ${JSON.stringify(crateName)} stands at ` +
        `${JSON.stringify(memberDirectory)}, and one of its own crate targets reads the frontend the host chain starts that tree ` +
        `from at ${JSON.stringify(project.root)}, so the member the mirror carries would carry the tree's shell as well. ` +
        crateRole +
        'that tree is the shell a tree gives up, and its frontend enters by the MiniApp landing',
    );
  }
  const note = generatedNote(snapshotName);
  return {
    members: [...note, `"${mirrorMember(project, memberDirectory)}",`],
    excludes: [...note],
    data: null,
    dependencies: depended,
    patchKeys: patchKeys(patched()),
    patches: patchRows(patched()),
    profiles: profileTables(tablesText),
    package: packageRows,
    attributes: buildByteFidelityLines(project),
    upstreamCount: 1,
  };
}

/// The card the mirror carries for a tree that hands in one crate, read as the take landed it: that crate's own card states
/// its dependencies and the edges it patches, and every row a tree writes stands beside the crate card and the frontend card
/// the same take writes, so a row is a statement of one card and the mirror holds one statement of it.
function liveCardText(project) {
  const at = join(mirrorRoot(project), ...crateCardOf(project).split('/'));
  if (!existsSync(at)) {
    throw new Error(
      `[sync-absorbed-members] the mirror of ${project.id} carries no ${crateCardOf(project)}, so the crate the member stands on ` +
        'states neither its dependencies nor the edges it patches',
    );
  }
  return readFileSync(at, 'utf8');
}

/// The crate edges a single-crate tree states outside the card it hands in as a member: the tree hands in one crate, and every
/// table that crate's card writes belongs to the member, so a card of its own would be a second statement of one crate's graph.
/// A root card that states such a table is a root card this step does not read, and the take leaves that card off the mirror.
function treeTableKeptOff(project) {
  if (mechanism(project) === 'cargo-workspace') return false;
  const at = join(mirrorRoot(project), TREE_MANIFEST);
  if (!existsSync(at)) return false;
  return /^[ \t]*\[(?:patch|profile)[./\]]/m.test(readFileSync(at, 'utf8'));
}

/// A table a single-crate tree states on the card its member stands on leaves that card once the rows are read: the root writes
/// `[patch.crates-io]` and `[profile.*]` on its own card, and a table those names stand in on the card of a member is a table
/// cargo reads on no card, which it answers with a warning every run. The rows are read by the callers of this step before it
/// acts, and the card the member list is read off states no table of those names afterwards. A table leaves whole, header and
/// body together: the rows below a header are that table's, and a row left behind without its header is a row cargo reads under
/// the table above it.
function takeMemberTable(project) {
  if (mechanism(project) === 'cargo-workspace') return;
  const at = join(mirrorRoot(project), ...crateCardOf(project).split('/'));
  if (!existsSync(at)) return;
  const lines = readFileSync(at, 'utf8').split('\n');
  const kept = [];
  let leaving = false;
  let inside = false;
  for (const line of lines) {
    if (line.startsWith(SNAPSHOT_MARKER)) inside = true;
    else if (line.startsWith(SNAPSHOT_CLOSE)) inside = false;
    if (inside) {
      kept.push(line);
      continue;
    }
    if (/^\s*\[/.test(line)) leaving = /^\s*\[(?:patch[.\]]|profile[.\]]|workspace\.)/.test(line);
    if (!leaving) kept.push(line);
  }
  const text = kept.join('\n');
  if (text !== lines.join('\n')) writeFileSync(at, text, 'utf8');
}

function claimPatchTable(project, rootText, crateText) {
  if (!/^[ \t]*\[patch\.crates-io\]/m.test(rootText)) return crateText;
  if (!/^[ \t]*\[patch\.crates-io\]/m.test(crateText)) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} writes \`[patch.crates-io]\` on the card at its root and the crate its member stands ` +
        `on at ${JSON.stringify(crateCardOf(project))} writes none, so the edges stand on a card the root does not adopt`,
    );
  }
  return rootText;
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

function dependencyFields(text) {
  const fields = [];
  for (const part of splitFields(text)) {
    const stated = part.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*([\s\S]*)$/);
    if (stated !== null) fields.push([stated[1], stated[2].trim()]);
  }
  return fields;
}

/// A dependency line as the table it stands in states it, read across the lines it is spread over: a value that opens a
/// bracket carries on until that bracket closes, so a table written over several lines is one entry and not a run of
/// lines a reader takes for entries, and what is written back is one line that value stands on whole.
/// A card keeps the terminator its own lines stand on, so the folded entry keeps that one too: a line held whole carries the
/// terminator of the line it was opened on, and the entry written across several lines carries the same one throughout.
function wholeLines(content) {
  const terminator = content.some((line) => line.endsWith('\r')) ? '\r' : '';
  const body = content.map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
  const held = [];
  for (let at = 0; at < body.length; at += 1) {
    const line = body[at];
    const opens = (line.match(/[\{\[]/g) ?? []).length - (line.match(/[\}\]]/g) ?? []).length;
    const stated = line.match(/^\s*[A-Za-z0-9_-]+\s*=/);
    if (stated === null || opens <= 0) {
      held.push(`${line}${terminator}`);
      continue;
    }
    let depth = opens;
    let end = at + 1;
    while (end < body.length && depth > 0) {
      depth += (body[end].match(/[\{\[]/g) ?? []).length - (body[end].match(/[\}\]]/g) ?? []).length;
      end += 1;
    }
    const rest = end > at + 1 ? body.slice(at + 1, end).map((one) => one.trim()).join(' ') : '';
    const folded = rest === '' ? line : `${line.trim()} ${rest}`.replace(/\s+/g, ' ').replace(/\{\s+/, '{ ').replace(/\s+\}/g, ' }').replace(/\[\s+]/, '[]');
    held.push(`${folded}${terminator}`);
    at = end - 1;
  }
  return held;
}

function landedEdgeLine(line, pinned) {
  const stated = line.match(/^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/);
  if (stated === null) return null;
  const [, indent, key, assign, held] = stated;
  const value = held.trim();
  const trail = value.match(/\s+#[^\n"]*$/)?.[0] ?? '';
  const bare = value.replace(/\s+#[^\n"]*$/, '').trim();
  if (!bare.startsWith('{') && !/^"[^"]*"$/.test(bare)) return null;
  if (/workspace\s*=\s*true/.test(value)) return null;
  const fields = bare.startsWith('{')
    ? dependencyFields(bare.slice(1).replace(/\}\s*$/, ''))
    : [];
  const named = fields.find(([field]) => field === 'package');
  const packageName = named === undefined
    ? key
    : (named[1].match(/^"([^"]*)"$/)?.[1] ?? null);
  const features = packageName === null ? [] : landedFeatureNames(packageName);
  const series = packageName === null ? null : landedSeries(packageName);
  const reached = fields.find(([field]) => field === 'path')?.[1].match(/^"([^"]*)"$/)?.[1];
  if (features.length === 0 && series === null && reached === undefined) return null;
  const overlay = features.length === 0
    ? null
    : `features = [${features.map((name) => JSON.stringify(name)).join(', ')}]`;
  const kept = fields.filter(([field]) => field !== 'version' && field !== 'package' && field !== 'workspace');
  const beside = overlay === null
    ? kept
    : [...kept.filter(([field]) => field !== 'features'), ['features', overlay.slice('features = '.length)]];
  if (reached !== undefined) {
    const at = `${mirrorMember(project, '')}${reached.replace(/^\.\//, '')}`.replace(/\/{2,}/g, '/');
    const rest = beside.filter(([field]) => field !== 'path');
    return `${indent}${key}${assign}{ ${[['path', `"${at}"`], ...rest].map(([field, held]) => `${field} = ${held}`).join(', ')} }${trail}`;
  }
  if (pinned === true) {
    const own = series ?? fields.find(([field]) => field === 'version')?.[1];
    return own === undefined ? null : `${indent}${key}${assign}{ ${[['version', own], ...beside].map(([field, held]) => `${field} = ${held}`).join(', ')} }${trail}`;
  }
  return `${indent}${key}${assign}{ workspace = true${beside.length === 0 ? '' : `, ${beside.map(([field, stated]) => `${field} = ${stated}`).join(', ')}` } }${trail}`;
}

const CARD_DEPENDENCY_TABLES = /^(dependencies|build-dependencies|dev-dependencies)$/;

function landedRootEdge(line) {
  const stated = line.match(/^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/);
  if (stated === null) return null;
  const [, indent, key, assign, held] = stated;
  const value = held.trim();
  const trail = value.match(/\s+#[^\n"]*$/)?.[0] ?? '';
  const bare = value.replace(/\s+#[^\n"]*$/, '').trim();
  if (!bare.startsWith('{')) return null;
  if (/workspace\s*=\s*true/.test(value)) return null;
  const fields = dependencyFields(bare.slice(1).replace(/\}\s*$/, ''));
  const named = fields.find(([field]) => field === 'package');
  const packageName = named === undefined
    ? key
    : (named[1].match(/^"([^"]*)"$/)?.[1] ?? null);
  const features = packageName === null ? [] : landedFeatureNames(packageName);
  const series = packageName === null ? null : landedSeries(packageName);
  if (features.length === 0 && series === null) return null;
  const overlay = features.length === 0
    ? null
    : `features = [${features.map((name) => JSON.stringify(name)).join(', ')}]`;
  const kept = fields.filter(([field]) => field !== 'version' && field !== 'package' && field !== 'features');
  const beside = overlay === null ? kept : [...kept, ['features', overlay.slice('features = '.length)]];
  const own = series ?? fields.find(([field]) => field === 'version')?.[1];
  return own === undefined
    ? null
    : `${indent}${key}${assign}{ ${[['version', own], ...beside].map(([field, stated]) => `${field} = ${stated}`).join(', ')} }${trail}`;
}

function landedCardText(text, standing) {
  const raw = splitLines(text);
  const content = wholeLines(raw.map(contentOf));
  let under = false;
  const written = content.map((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      const header = trimmed.match(/^\[([^\]]+)\]$/);
      const named = header === null ? '' : header[1].trim();
      under = standing === UNLISTED ? CARD_DEPENDENCY_TABLES.test(named) : named === 'workspace.dependencies';
      return line;
    }
    if (!under || trimmed === '' || trimmed.startsWith('#')) return line;
    return (standing === UNLISTED ? landedEdgeLine(line, true) : landedRootEdge(line)) ?? line;
  });
  return written.join('\n');
}

function rootSeriesLine(line) {
  const stated = line.match(/^(\s*)([A-Za-z0-9_-]+)(\s*=\s*)([\s\S]*)$/);
  if (stated === null) return null;
  const [, indent, key, assign, value] = stated;
  const trail = value.match(/\s+#[^\n"]*$/)?.[0] ?? '';
  const bare = value.replace(/\s+#[^\n"]*$/, '').trim();
  if (!bare.startsWith('{') && !/^"[^"]*"$/.test(bare)) return null;
  const fields = bare.startsWith('{')
    ? dependencyFields(bare.slice(1).replace(/\}\s*$/, ''))
    : [];
  const named = fields.find(([field]) => field === 'package');
  const packageName = named === undefined
    ? key
    : (named[1].match(/^"([^"]*)"$/)?.[1] ?? null);
  const landed = packageName === null ? null : landedSeries(packageName);
  if (landed === null) return null;
  const kept = fields.filter(([field]) => field !== 'version');
  return `${indent}${key}${assign}{ ${[['version', `"${landed}"`], ...kept].map(([field, held]) => `${field} = ${held}`).join(', ')} }${trail}`;
}

function cardStanding(at, root) {
  const project = absorbedProjects().find((entry) => at.startsWith(root(entry)));
  if (project === undefined) return MEMBER;
  const held = root(project);
  const card = join(held, TREE_MANIFEST);
  if (!existsSync(card)) return MEMBER;
  const text = readFileSync(card, 'utf8');
  const directory = at.slice(held.length).split(/[\\/]/).filter((part) => part !== '').slice(0, -1).join('/');
  const holds = (list) => list.some((entry) => directory === entry || directory.startsWith(`${entry}/`));
  if (holds(readStringArray(text, 'exclude', card))) return EXCLUDED;
  return holds(readStringArray(text, 'members', card)) ? MEMBER : UNLISTED;
}

/// Every card a member is read against, read where it stands: a card stands on a crate the root lists as a member, and a
/// member the root lists is a directory cargo is handed, so the card is the one the mirror carries there.
///
/// A directory a tree reads as a workspace of its own stands on a card of its own the same way: a directory the tree states
/// as a workspace and no card the mirror carries there is a directory read as having written nothing there.
function treeCards(projects) {
  const cards = new Map();
  for (const project of projects) {
    /// 无快照卡的树（不参与编译，或快照卡尚未按新基线重写）在此贡献零张卡：
    /// 它自己带的卡就是承诺面，本仓不向上补写。
    if (snapshotPath(project) === null || !existsSync(snapshotPath(project))) continue;
    const sections = snapshotSections(project);
    for (const [where, section] of sections) {
      const name = where.split('/').pop();
      if (name !== TREE_PACKAGE_MANIFEST && name !== TREE_MANIFEST) continue;      cards.set(`${project.id}\u0000${where}`, { project, where, text: section.text });
    }
  }
  return cards;
}

const CARD_SECTION = /^\s*\[/;

const CARD_TABLE = /^\[{1,2}\s*([^[\]]+?)\s*\]{1,2}$/;

const TREE_TARGET = /^(test|bench|example|bin)(?:\.(.+))?$/;

const TREE_TARGETS = { test: 'tests/', bench: 'benches/', example: 'examples/', bin: 'src/bin/' };

const TREE_EDGE = /^([\w-]+)\s*=\s*(.+)$/;

const TREE_EDGE_TABLE = /^(?:target\..+\.)?(?:dev-)?dependencies$/;


/// The lines a tree states a card on, kept with the line endings they carry, and read on the run the card is written on: a
/// card whose runs of line endings are mostly a carriage return is written on that run, and every line of it is whole there.
function treeLines(text) {
  if ((text.match(/\n/g) ?? []).length < (text.match(/\r/g) ?? []).length) return text.split(/(?<=\r)/);
  return text.split(/(?<=\n)/);
}

const CARD_LINE = (line) => line.replace(/\r?\n$/, '');

/// The card a tree states as its surface: every target table names a file the crate stands on, and a target table whose file
/// the tree carries nowhere stands at no place the compiler reads, so the table leaves the card. Every other target table stays
/// as the tree states it, at the path it states. The dependency table a tree states below its own library stands on the targets
/// that read it: a table whose every crate no line of the card reaches anywhere, above the library as well as below it, is read by
/// nothing, and it leaves the same way, while a table one of whose crates the card reaches anywhere stays.
export function treeCard(text, directory = null, series = null) {
  const lines = treeLines(text);
  const tables = treeTableHeads(lines).map((table) => ({ ...table, target: TREE_TARGET.exec(table.head) }));
  const departed = tables
    .filter((table) => table.target !== null && !(table.target instanceof RegExp))
    .filter((table) => treeStandsNowhere(table.target, table.rows, directory))
    .map((table) => table.at);
  const left = treeWithout(lines, departed);
  const held = treeLines(memberEdgeSeries(series === null ? left.join('') : memberVersionCard(left.join(''), series)));
  const reached = treeReached(held);
  const idle = treeTableHeads(held)
    .filter((table) => TREE_EDGE_TABLE.test(table.head) && treeNothingReached(table, reached))
    .map((table) => table.at);
  return treeWithout(held, idle).join('');
}

/// The rows below a table head at a line: a card is read by table, and a table stands on the lines written below its head up to
/// the next head. A row stands as its card states it, comment and all.
function treeRows(lines, at) {
  const rows = [];
  for (let below = at + 1; below < lines.length && !CARD_SECTION.test(CARD_LINE(lines[below])); below += 1) {
    rows.push(CARD_LINE(lines[below]));
  }
  return rows;
}

/// Whether a target table stands at a place the tree carries no file for: the file a table states is the path it names, or the
/// file its name stands under below the directory cargo reads that kind of target in when it names none, and a path a card
/// states from the root of its drive stands where it states it. A card the mirror carries at no place is a card cargo reads at
/// no directory of its own, and no table of it names a file, so the card stands as the take landed it.
function treeStandsNowhere(target, rows, directory) {
  if (directory === null) return false;
  const stated = rows.map((row) => row.trim().match(/^path\s*=\s*"([^"]*)"/)).find((found) => found !== undefined && found !== null);
  const name = rows.map((row) => row.trim().match(/^name\s*=\s*"([^"]*)"/)).find((found) => found !== undefined && found !== null);
  if (stated === undefined && name === undefined) return true;
  const at = stated !== undefined ? stated[1] : `${TREE_TARGETS[target[1]] ?? ''}${name[1].replace(/\./g, '/')}.rs`;
  const file = resolvedFile(at, directory);
  return file === null || !existsSync(file);
}

/// The lines a card stands on with the tables at these lines taken out, each table being its head and the rows below it.
function treeWithout(lines, opens) {
  const holding = new Set(opens);
  const out = [];
  let leaving = false;
  for (let at = 0; at < lines.length; at += 1) {
    if (holding.has(at)) leaving = true;
    else if (CARD_SECTION.test(CARD_LINE(lines[at]))) leaving = false;
    if (!leaving) out.push(lines[at]);
  }
  return out;
}

/// Every table a card states, with the line it opens on and the rows below it.
function treeTableHeads(lines) {
  const tables = [];
  for (let at = 0; at < lines.length; at += 1) {
    const stated = CARD_LINE(lines[at]).trim();
    if (!CARD_SECTION.test(stated)) continue;
    tables.push({ head: lineHead(stated), at, rows: treeRows(lines, at) });
  }
  return tables;
}

/// The head a table line states: a head stands alone on its line, so the name it carries is every bracket on it, and no line
/// that opens a table stands without one.
function lineHead(stated) {
  const named = CARD_TABLE.exec(stated);
  return (named === null ? stated : named[1]).trim();
}

/// Every crate name a line of the card states as reached: an edge names the crate it states, and a table edge names the crate
/// its `package` field gives it. A crate reached by any line of the card is read by the card, wherever that line stands.
function treeReached(lines) {
  const names = new Set();
  for (const line of lines) {
    const stated = CARD_LINE(line).trim();
    if (stated === '' || stated.startsWith('#')) continue;
    const name = treeEdgeName(stated);
    if (name !== null) names.add(name);
  }
  return names;
}

function treeEdgeName(stated) {
  const edge = stated.match(TREE_EDGE);
  if (edge === null) return null;
  const named = edge[2].match(/\bpackage\s*=\s*"([^"]*)"/);
  return named === null ? edge[1] : named[1];
}

function treeNothingReached(table, reached) {
  const stated = [...new Set(table.rows
    .map((row) => row.trim())
    .filter((row) => row !== '' && !row.startsWith('#'))
    .map(treeEdgeName)
    .filter((name) => name !== null))];
  return stated.length !== 0 && stated.every((name) => !reached.has(name));
}

/// A card the mirror carries states the crates a tree's graph holds once on the one instance the whole graph holds them at: a
/// crate that rides a native library states `links` in its own card, cargo resolves one instance of such a crate per graph,
/// and a second series stated beside the tree's own is a card the resolver cannot honour, so such an edge leaves the card of
/// every crate the table holds it off, and the series it stands at is the one the graph resolves. It leaves where the card
/// states it, so the card the table names is the card read here, whether or not the tree lists it as a member.
function oneSeriesCard(project, where, text) {
  if (where === null) return text;
  const below = where.split('/').filter((part) => part !== '' && part !== '.');
  return cardEdgesOff(where, text, withheldEdges(below.slice(0, -1).join('/')));
}

function withheldEdges(crate) {
  return [...landedFace('series').entries()]
    .flatMap(([name, rows]) => rows.map((row) => ({ edge: name, on: row.at })))
    .filter((row) => row.on === crate)
    .map((row) => [row.edge, null]);
}

/// The card the tree states for the desktop shell, written without the two edges it states on macOS alone.
function nativeOnlyCard(project, where, text) {
  const at = join(mirrorRoot(project), ...where.split('/').filter((part) => part !== '' && part !== '.'));
  if (!at.split(/[\\/]/).join('/').endsWith(nativeOnlyCards()[0])) return text;
  return cardEdgesOff(at, text, NATIVE_ONLY_EDGES.map((edge) => [treeEdgeName(edge), edge]));
}

/// A card with the edges it states of these crates taken out of the table they stand in: an edge leaves by the crate it
/// names, and one that stands at a stated line leaves only as that line.
function cardEdgesOff(card, text, edges) {
  if (edges.length === 0) return text;
  const lines = treeLines(text);
  const open = lines.findIndex((line) => lineHead(CARD_LINE(line)) === 'dependencies');
  if (open < 0) return text;
  let end = lines.length;
  for (let at = open + 1; at < lines.length; at += 1) {
    if (CARD_SECTION.test(CARD_LINE(lines[at]))) {
      end = at;
      break;
    }
  }
  const named = lines.slice(open + 1, end).filter((line) => {
    const stated = CARD_LINE(line).trim();
    if (stated === '' || stated.startsWith('#')) return false;
    const name = treeEdgeName(stated);
    return edges.some(([edge, whole]) => edge === name && (whole === null || stated === whole));
  });
  if (named.length === 0) return text;
  return lines.filter((line) => !named.includes(line)).join('');
}

/// A card row that states no series of its own is a row the card's root package table answers, and the mirror lays that table as the
/// root card of another package: the row is written with the series the tree states at the member the card stands on, which is the
/// cell that tree's root card writes at that member's path, and a card the tree states no cell of keeps the row it states.
function memberVersionCard(text, series) {
  if (series === null) return text;
  return treeLines(text)
    .map((line) => {
      const stated = CARD_LINE(line).match(/^(\s*)version\.workspace(\s*=\s*)true(\s*)$/);
      const end = stated === null ? '' : line.slice(CARD_LINE(line).length);
      return stated === null ? line : `${stated[1]}version${stated[2]}"${series}"${stated[3]}${end}`;
    })
    .join('');
}

/// A card states a sibling member as an edge carrying that tree's series beside the path, and the path is the whole of what the
/// mirror answers: the edge is written where the mirror lays that member, so it states the path and leaves the series to the member
/// the path names.
function memberEdgeSeries(text) {
  return treeLines(text)
    .map((line) => {
      const stated = CARD_LINE(line).match(/^(\s*[A-Za-z0-9_-]+\s*=\s*\{)([^}]*path\s*=\s*"[^"]+"[^}]*)\}(\s*)$/);
      if (stated === null) return line;
      const kept = stated[2].replace(/(^|,)\s*version\s*=\s*"[^"]+"\s*(?=,|$)/, '$1').replace(/^,|,$/g, '').trim();
      const end = CARD_LINE(line).slice(stated[0].length);
      return `${stated[1]}${kept === '' ? '' : ` ${kept} `}}${end}${(line.match(/\r?\n$/) ?? [''])[0]}`;
    })
    .join('');
}

/// The series a tree states at one of its members: the cell its root card writes at that member's path, and the series its root
/// package table states where that member's path is no cell of it.
function memberSeries(project, where) {
  const directory = where.split('/').slice(0, -1).join('/');
  const table = snapshotSections(project).get(crateCardOf(project));
  if (table === undefined) return null;
  const lines = table.text.split(/\r?\n/);
  const at = lines.findIndex((line) => line.startsWith(`"${directory}"`));
  const row = at < 0 ? lines : [lines[at], lines.slice(at).find((line) => line.trimEnd().endsWith('}')) ?? ''];
  return row.join(' ').match(/version\s*=\s*"([^"]+)"/)?.[1] ?? packageRow(lines).match(/version\s*=\s*"([^"]+)"/)?.[1] ?? null;
}

/// The row a card writes in its root package table, up to the next table head on that card.
function packageRow(lines) {
  const open = lines.findIndex((line) => line.trim() === '[workspace.package]');
  if (open < 0) return '';
  const end = lines.findIndex((line, index) => index > open && line.trim().startsWith('['));
  return lines.slice(open + 1, end < 0 ? lines.length : end).join(' ');
}

function writtenCard(project, where, held, standing) {
  const at = join(mirrorRoot(project), ...where.split('/').filter((part) => part !== '' && part !== '.'));
  const series = memberSeries(project, where);
  return oneSeriesCard(project, where, nativeOnlyCard(project, where, treeCard(held.text, standing === UNLISTED ? null : dirname(at), series)));
}

/// A card is written where it stands and nowhere else: the mirror is the one place a tree is laid, so the card the check
/// reads is the card the mirror carries, and the search is what a card of that name gets written down to.
///
/// A card is written once every tree is read, and it is written back where the line states it: a card of a crate the line
/// states below its workspace card is read where the take lays it, so the line is restated from the card the take carries
/// before the mirror is laid there.
function writeSnapshotCards(frontend) {
  const reading = compiledProjects().filter((project) => snapshotPath(project) !== null && existsSync(snapshotPath(project)));
  for (const project of reading) stateCarriedCards(project);
  const projects = reading;
  const stated = treeCards(projects);
  const carried = new Set(projects.flatMap((project) => carriedCardNames(project)));
  const unread = new Set();
  const unplaced = [];
  for (const { project, where } of stated.values()) {
    if (!existsSync(mirrorRoot(project))) unread.add(mirrorRoot(project));
    if (!carried.has(`${project.id}\u0000${where}`)) unplaced.push(`${project.id}\u0000${where}`);
  }
  if (unread.size !== 0) {
    console.log(
      `[sync-absorbed-members] ${unread.size} tree(s) stand unread (${[...unread].join(', ')}); the mirror carries what the ` +
        'take landed, and a card no mirror carries stands nowhere',
    );
  }
  if (unplaced.length !== 0) {
    throw new Error(
      `[sync-absorbed-members] ${unplaced.length} card(s) the mirror lists stand at no place the take lands them: ` +
        `${unplaced.map((key) => key.split('\u0000')[1]).join(', ')}, and the take is where a tree states every card it carries`,
    );
  }
  let written = 0;
  const listed = [];
  for (const { project, where, text } of stated.values()) {
    const place = join(mirrorRoot(project), ...where.split('/').filter((part) => part !== '' && part !== '.'));
    if (where === TREE_MANIFEST && treeTableKeptOff(project)) {
      rmSync(place, { force: true });
      continue;
    }
    listed.push({ project, where });
    const standing = cardStanding(place, mirrorRoot);
    const there = existsSync(place) ? readFileSync(place, 'utf8') : null;
    const held = writtenCard(project, where, { text, there }, standing);
    if (there === held) continue;
    mkdirSync(dirname(place), { recursive: true });
    writeFileSync(place, held, 'utf8');
    written += 1;
  }
  /// 前端落位不在此步：以 pnpm 闭包声明前端的树由 `frontend` 格落，以 payload 声明前端的树
  /// 由 payload 步组装，两者都不属于 merge 的合成面。
  for (const { project } of stated.values()) pruneVendor(project);
  return { cards: listed.length, written };
}

/// The directories below a tree's `vendor/` the strip leaves where they stand: a directory a `[patch.crates-io]` edge of that tree
/// names is the source a patch edge is read at, and one no edge names speaks for nothing, so it leaves with the sources the strip
/// takes. The rows the root reads are the ones the mirror writes, so the reading here is the one the root resolves.
function pruneVendor(project) {
  const directory = join(mirrorRoot(project), VENDOR_DIRECTORY);
  if (!existsSync(directory)) return;
  const left = stripManifest(project)[EXCLUDED_FROM_VENDOR];
  if (!Array.isArray(left)) {
    throw new Error(
      `[sync-absorbed-members] ${project.stripManifest} carries no \`${EXCLUDED_FROM_VENDOR}\`, so nothing says what a tree's ` +
        'vendor directory leaves by',
    );
  }
  const patched = new Set(patchSources(project));
  for (const name of readdirSync(directory)) {
    if (patched.has(`${VENDOR_DIRECTORY}/${name}`) || !left.some((rule) => rule === name)) continue;
    rmSync(join(directory, name), { recursive: true, force: true });
  }
}

/// Every directory a tree's `[patch.crates-io]` edge names, as the card of that tree writes it, read from the mirror's root card and
/// from the card the tree hands in.
function patchSources(project) {
  const sources = [];
  for (const where of [TREE_MANIFEST, crateCardOf(project)]) {
    const at = join(mirrorRoot(project), ...where.split('/'));
    if (!existsSync(at)) continue;
    for (const row of patchTableRows(readFileSync(at, 'utf8'))) {
      const stated = row.match(/\bpath\s*=\s*"([^"]*)"/);
      if (stated !== null) sources.push(stated[1].replace(/\\/g, '/').replace(/\/+$/, ''));
    }
  }
  return sources;
}

/// The part of a member entry that stands below the root of one tree, and nothing for an entry that belongs to another
/// tree's card: the card of a tree names the tree's own paths below the root the mirror lays it at.
function belowRoot(entry, project) {
  const under = mirrorMember(project, '').split('/').filter((part) => part !== '' && part !== '.');
  const parts = entry.split('/').filter((part) => part !== '' && part !== '.');
  if (under.some((part, at) => parts[at] !== part)) return null;
  return parts.slice(under.length).join('/');
}

/// Every directory the host root lists as a member of a tree is a crate the tree states a card for: the root is written
/// from those cards, so a member the root lists and no card of that tree answers is a member cargo is handed and finds
/// nothing at.
function assertListedCards() {
  const host = readStringArray(readFileSync(HOST_MANIFEST, 'utf8'), 'members', HOST_MANIFEST);
  for (const project of compiledProjects()) {
    for (const entry of host) {
      const at = belowRoot(entry, project);
      if (at === null) continue;
      if (existsSync(join(mirrorRoot(project), ...at.split('/').filter((part) => part !== ''), TREE_MANIFEST))) continue;
      throw new Error(
        `[sync-absorbed-members] ${HOST_MANIFEST} lists ${JSON.stringify(entry)} as a member, and the mirror of ${project.id} ` +
          `carries no ${TREE_MANIFEST} for ${JSON.stringify(at === '' ? '.' : at)}: a member the root lists is a card the tree ` +
          'states there, and a directory entered without one is a member cargo is handed and finds nothing at',
      );
    }
  }
}

export function syncAbsorbedMembers({ quiet = false, frontend } = {}) {
  if (typeof frontend !== 'function') {
    throw new Error(
      '[sync-absorbed-members] no frontend card face is stated, and the cards this pass writes and the frontend cards that stand ' +
        'beside them are one reading: the face is handed in rather than written a second time here',
    );
  }
  const declared = compiledProjects().filter((project) => snapshotPath(project) !== null);
  const withoutCard = declared.filter((project) => !existsSync(snapshotPath(project)));
  if (withoutCard.length > 0) {
    const names = withoutCard.map((project) => `${project.id} (${project.snapshotFile})`).join(', ');
    throw new Error(
      `[sync-absorbed-members] ${names} carry no snapshot card, and the root card is written from it: `
        + 'the snapshot step has no writer yet, so a fresh anchor is settled by writing those cards first',
    );
  }

  const landed = writeSnapshotCards(frontend);
  const stale = [];
  const expected = [];
  let upstreamCount = 0;
  for (const project of declared) {
    const sourceName = project.snapshotFile;
    const settledHere = mirrorRoot(project);
    const written = snapshotMemberText(project);
    const projectStale = staleSnapshotEntries(project, written, sourceName);
    const memberText = prunedSnapshot(written, projectStale, sourceName);
    stale.push(...projectStale);
    const lineWheres = snapshotRunningSections(project);
    const statement = lineWheres.get(snapshotMemberOf(project));
    const lineText = statement === undefined ? memberText : prunedSnapshot(statement.text, projectStale, sourceName);
    if (!existsSync(settledHere) && !quiet) {
      console.log(`[sync-absorbed-members] ${settledHere} stands nowhere; the mirror is where the take lands the tree and the card is read there`);
    }
    const segments = buildExpectedSegments(project, lineText);
    expected.push({ project, segments });
    upstreamCount += segments.upstreamCount;
  }

  const noted = (lines) => (lines ?? []).filter((line) => typeof line === 'string' && !line.startsWith('#')).length;

  const profiles = buildProfileLines(expected.map(({ project, segments }) => ({
    project,
    blocks: segments.profiles ?? [],
  })));

  const data = buildDependencyLines(expected.map(({ project, segments }) => ({
    snapshotName: project.snapshotFile,
    entries: segments.dependencies ?? [],
  })));
  const landedRest = new Map([...new Set(landedEdges().map((edge) => edge.package))]
    .map((packageName) => [packageName, edgeRest({ features: landedFeatureNames(packageName) })]));
  const dataRows = data === null
    ? null
    : [...dataNote(expected.map(({ project }) => project.snapshotFile)), ...renderDependencyRows(data, landedRest)];

  const hostText = readFileSync(HOST_MANIFEST, 'utf8');
  const packageRows = packageDataLines(expected, hostText);
  const once = {
    'seam members': seamMemberLines(),
    'seam excludes': seamExcludeLines(),
    'absorbed excludes': expected[0].segments.excludes,
    'own workspace data': ownDependencyLines(new Set((dataRows ?? []).map((line) => line.match(/^([A-Za-z0-9_-]+)\s*=/)?.[1]).filter((key) => key !== undefined))),
    'absorbed workspace data': dataRows,
    'absorbed package data': packageRows,
    'absorbed profiles': profiles,
  };
  const singleSeries = oneSeriesEdges(expected.map(({ project, segments }) => ({
    snapshotName: project.snapshotFile,
    rows: segments.patches,
  })), hostText);
  const sections = REGIONS.flatMap((region) => (region.holder === 'tree'
    ? expected.map(({ project, segments }) => {
      const answersOneSeries = region.key === 'absorbed patches'
        ? [...singleSeries.values()].some((held) => held.series && held.from === project.snapshotFile)
        : false;
      return {
        region,
        holder: project.root,
        body: answersOneSeries ? null : {
          'absorbed members': segments.members,
          'absorbed patches': segments.patches,
          'absorbed byte fidelity': segments.attributes,
          'patched crate edges': segments.edges,
        }[region.key],
        endsAtTable: region.key === 'absorbed patches',
      };
    })
    : [{
      region,
      holder: '',
      body: region.key === 'absorbed patches'
        ? [...singleSeries.values()].flatMap((held) => held.lines)
        : once[region.key],
      endsAtTable: region.key === 'absorbed patches',
    }]));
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
  const hostAttributesText = readFileSync(HOST_ATTRIBUTES, 'utf8');
  const previous = declared.map((project) => project.root);
  const rows = writeRegions(hostText, hostAttributesText, ordered, previous);
  const updatedText = rows.manifest.join('\n');
  const updatedAttributesText = rows.attributes.join('\n');
  const attributesChanged = updatedAttributesText !== hostAttributesText;

  const changed = updatedText !== hostText || attributesChanged;
  const counts = {
    members: expected.reduce((sum, { segments }) => sum + noted(segments.members), 0),
    excludes: expected.reduce((sum, { segments }) => sum + noted(segments.excludes), 0),
    data: noted(dataRows),
    patches: expected.reduce((sum, { segments }) => sum + noted(segments.patches), 0),
    profiles: noted(profiles),
    packageData: noted(once['absorbed package data']),
    byteRules: expected.reduce((sum, { segments }) => sum + noted(segments.attributes), 0),
  };
  const summary = `${counts.members} members, ${counts.excludes} excludes, `
    + `${counts.data} workspace-data lines, ${counts.packageData} package-data lines, ${counts.patches} patch lines, `
    + `${counts.profiles} profile lines, ${counts.byteRules} byte-fidelity rules `
    + `(from ${upstreamCount} upstream entries of ${expected.length} cargo tree(s))`;

  const cards = landed;
  assertListedCards();
  if (updatedText !== hostText) writeFileSync(HOST_MANIFEST, updatedText, 'utf8');
  if (attributesChanged) writeFileSync(HOST_ATTRIBUTES, updatedAttributesText, 'utf8');
  assertListedCards();
  if (!quiet && !changed) {
    console.log(`[sync-absorbed-members] up to date: ${summary}`);
  }
  if (!quiet && changed) {
    console.log(
      `[sync-absorbed-members] rewrote host manifest: ${summary}; ${cards.cards} member card(s) stand as their trees state them`,
    );
  }
  return { ...counts, upstreamCount, stale, cards };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--help')) {
    const header = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    const block = header.indexOf('/**');
    console.log(block === -1 ? 'sync-absorbed-members: no header block' : header.slice(block, header.indexOf('*/', block) + 2));
  } else {
    syncAbsorbedMembers();
  }
}
