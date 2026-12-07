#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { entriesOfTables, contentOf, lineTerminator, liveTableEntries, splitLines, tableEntries } from './toml-lines.mjs';
import { OWN_CRATES, OWN_DEPENDENCIES } from './own-crates.mjs';
import { targetPath } from './target-dir.mjs';
import {
  EXCLUDED,
  MEMBER,
  NATIVE_ONLY_EDGES,
  REPO_ROOT,
  TREE_MANIFEST,
  UNLISTED,
  absorbedProjects,
  assertMechanismPairing,
  cardBase,
  cardPath,
  crateCardOf,
  crateDirectoryPath,
  crateMemberEntry,
  compiledProjects,
  featureNames,
  frontendRoots,
  mechanism,
  memberCard,
  mirrorMember,
  mirrorRoot,
  nativeOnlyCards,
  shellDirectory,
  snapshotMemberOf,
  snapshotMemberText,
  snapshotSections,
  settleRoot,
  stripManifest,
  takeCards,
  takeRoot,
  treeMember,
  workspaceEntry,
} from './absorbed-sources.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOST_ROOT = resolve(__dirname, '..');
const ROOT_SEED = join(HOST_ROOT, 'Cargo.toml');
const ROOT_MANIFEST = targetPath('Cargo.toml');
const HOST_ATTRIBUTES = join(HOST_ROOT, '.gitattributes');
const LANDED_EDGES = join(__dirname, 'extended-dependencies.json');

const SENTINEL_PREFIX = '# [upstream-sync]';

const SENTINEL_LINE = new RegExp(`^${SENTINEL_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} (.+)$`);

const SNAPSHOT_MARKER = '# >>> lvpa-snapshot';

const EXCLUDED_CRATES = 'excludedCrates';

const EXCLUDED_FROM_VENDOR = 'excludedFromVendor';

const VENDOR_DIRECTORY = 'vendor';

const SERIES_HOME = 'openbitfun';

const LANDED_FACES = ['series', 'features'];

const DEPENDENCIES_TABLE = 'workspace.dependencies';

const DEPENDENCY_TABLES = /^(target\..*\.)?(dependencies|build-dependencies)$/;

const GIT_FIELDS = ['git', 'rev', 'tag', 'branch', 'registry'];

const CARD_HEADER = /^\[{1,2}([A-Za-z0-9_.-]+)\]{1,2}\s*$/;

const CARD_SECTION = /^\s*\[/;

const CARD_TABLE = /^\[{1,2}\s*([^[\]]+?)\s*\]{1,2}$/;

const TREE_EDGE = /^([\w-]+)\s*=\s*(.+)$/;

const TREE_EDGE_TABLE = /^(?:target\..+\.)?(?:dev-)?dependencies$/;

const CARD_LINE = (line) => line.replace(/\r?\n$/, '');

const PROFILE_ORDER = ['opt-level', 'debug', 'strip', 'debug-assertions', 'overflow-checks', 'lto', 'panic', 'incremental', 'codegen-units', 'rpath'];

const LICENCE_KEYS = new Set(['license', 'license-file']);

const SENTINEL_OPEN = ' (generated; do not edit by hand)';

const SENTINEL_END = ' end';

const SENTINEL_ABSENT = ' absent';

function contentLines(text) {
  return splitLines(text).map(contentOf);
}

function readJson(at) {
  try {
    return JSON.parse(readFileSync(at, 'utf8'));
  } catch (error) {
    throw new Error(`[sync-absorbed-members] ${at} does not read as JSON (${error.message})`);
  }
}

export function patchKey(line) {
  const match = contentOf(line).match(/^\s*([A-Za-z0-9_-]+)\s*=/);
  return match === null ? null : match[1];
}

export function patchTableRows(absorbedText) {
  const rows = [];
  let under = false;
  for (const line of contentLines(absorbedText)) {
    if (line.trim().startsWith('[')) {
      under = line.trim() === '[patch.crates-io]';
      continue;
    }
    if (!under) continue;
    if (line.startsWith(SNAPSHOT_MARKER)) break;
    rows.push(line);
  }
  return rows;
}

function patchGroupsOf(lines, snapshotName) {
  const groups = [];
  const open = [];
  for (const line of lines) {
    if (CARD_TABLE.test(line.trim())) continue;
    const key = patchKey(line);
    if (key !== null) {
      groups.push({ key, lines: [...open, line] });
      open.length = 0;
      continue;
    }
    if (line.trim() === '' || line.trim().startsWith('#')) {
      open.push(line);
      continue;
    }
    open.length = 0;
  }
  const seen = new Set();
  for (const group of groups) {
    if (seen.has(group.key)) {
      throw new Error(
        `host manifest: ${snapshotName} states \`${group.key}\` twice under \`[patch.crates-io]\`, and one key stands once in the ` +
          'mirror: two statements of one key are two instances of one crate, and nothing here lifts a card to one',
      );
    }
    seen.add(group.key);
  }
  return groups;
}

export function patchGroupsOfTable(rows, snapshotName) {
  return rows.length === 0 ? [] : patchGroupsOf(rows, snapshotName);
}

function snapshotDeclaresWorkspaceText(text) {
  return /^[ \t]*\[workspace\]/m.test(text);
}

export function prunedTargets(text) {
  const held = splitLines(text);
  const gone = new Set();
  let lib = false;
  let opened = -1;
  for (let at = 0; at < held.length; at += 1) {
    const header = contentOf(held[at]).trim().match(CARD_HEADER);
    if (header !== null) {
      opened = header[1] === 'lib' && lib ? at : -1;
      if (header[1] === 'lib') lib = true;
    }
    if (opened >= 0) gone.add(at);
  }
  return gone.size === 0 ? text : held.filter((line, at) => !gone.has(at)).join('\n');
}

/// The own segment answers for every key `OWN_DEPENDENCIES` names that the absorbed segment states no row of: the two segments
/// are the two halves of one table this run writes, so the key one of them states is the key the other leaves to it, and a key
/// read off the root card would be a row the run has not written yet when the own segment is asked.
function ownDependencyLines(absorbed) {
  const blocks = [];
  const built = new Map();
  for (const [crate, entries] of OWN_DEPENDENCIES) {
    const fresh = entries.map(([key, value]) => [key, statedValue(value)]).filter(([key]) => !absorbed.has(key));
    if (fresh.length === 0) continue;
    for (const [key, value] of fresh) built.set(key, value);
    blocks.push([`# ${crate}`, ...fresh.map(([key]) => key)]);
  }
  const foot = [
    '# The entries this repository\'s own crates read through `workspace = true`.',
    '# They stand outside every absorbed segment: a key written here is a key no take rewrites.',
  ];
  return { blocks, built, foot };
}

const REGIONS = [
  { key: 'absorbed members', file: 'manifest', holder: 'tree', table: 'workspace', array: 'members', endsAtTable: false },
  { key: 'seam members', file: 'manifest', holder: 'none', table: 'workspace', array: 'members', endsAtTable: false },
  { key: 'seam excludes', file: 'manifest', holder: 'none', table: 'workspace', array: 'exclude', endsAtTable: false },
  { key: 'absorbed excludes', file: 'manifest', holder: 'all', table: 'workspace', array: 'exclude', endsAtTable: false },
  { key: 'own workspace data', file: 'manifest', holder: 'none', table: 'workspace.dependencies', array: null, endsAtTable: false },
  { key: 'absorbed workspace data', file: 'manifest', holder: 'tree', table: 'workspace.dependencies', array: null, endsAtTable: false },
  { key: 'absorbed package data', file: 'manifest', holder: 'all', table: 'workspace.package', array: null, endsAtTable: false },
  { key: 'absorbed patches', file: 'manifest', holder: 'tree', table: 'patch.crates-io', array: null, endsAtTable: true },
  { key: 'absorbed profiles', file: 'manifest', holder: null, table: null, array: null, endsAtTable: false },
  { key: 'absorbed byte fidelity', file: 'attributes', holder: 'tree', table: null, array: null, endsAtTable: false },
];

function regionStem(key, holder) {
  return `${key}${holder === '' ? '' : `: ${holder}`}`;
}

function namesHeld(stem, region, holder) {
  const named = [holder, holder.split('/').filter((part) => part !== '').pop()];
  for (const project of compiledProjects()) {
    if (mirrorMember(project, '') !== holder) continue;
    named.push(project.id, project.root.split('/').filter((part) => part !== '').pop());
  }
  return named.filter((name) => typeof name === 'string' && name !== '').some((name) => stem === `${regionStem(region.key, name)}` || stem === `${region.key} ${name}`);
}

function orderOf(stem, region, treeIds) {
  return Number(treeIds.some((holder) => stem === `${regionStem(region.key, holder)}` || stem === `${region.key} ${holder}`));
}

/// A span is answered by the holder its marker names: the name stands inside the stem the writer writes, so the span is found
/// under the first holder of the region whose own stem is that name, and no region reads a span as any holder but its own.
function sortSpans(spans, region, declared, treeIds) {
  const named = [];
  const unnamed = [];
  const stray = [];
  for (const span of spans) {
    if (span.key !== region.key) {
      if (span.stem.startsWith(`${region.key} `)) stray.push(span);
      continue;
    }
    if (span.stem === region.key || declared.has(span.stem.slice(region.key.length + 2))) named.push(span);
    else unnamed.push(span);
  }
  const ordered = (entries) => entries.sort((left, right) => orderOf(left.stem, region, treeIds) - orderOf(right.stem, region, treeIds) || left.from - right.from);
  return { named: ordered(named), unnamed: ordered(unnamed), stray };
}

/// The one holder a span's marker states: the region and the holder are one stem, so a span answers the holder whose stem it is
/// and no other, whichever of the region's holders the plan below is currently ranking.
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
    if (stem === `${regionStem(region.key, treeId)}` || stem === `${region.key} ${treeId}`) holders.push('');
  }
  return holders;
}

function markers(holder, key) {
  const name = `${SENTINEL_PREFIX} ${regionStem(key, holder)}`;
  return {
    absent: `${name}${SENTINEL_ABSENT}`,
    begin: `${name}${SENTINEL_OPEN}`,
    end: `${name}${SENTINEL_END}`,
  };
}

function sentinelStem(line) {
  const read = line.match(SENTINEL_LINE);
  if (read === null) return null;
  if (read[1].endsWith(SENTINEL_OPEN)) return { stem: read[1].slice(0, -SENTINEL_OPEN.length), sentinel: 'Opened' };
  if (read[1].endsWith(SENTINEL_END)) return { stem: read[1].slice(0, -SENTINEL_END.length), sentinel: 'Closed' };
  if (read[1].endsWith(SENTINEL_ABSENT)) return { stem: read[1].slice(0, -SENTINEL_ABSENT.length), sentinel: 'Absent' };
  return { stem: read[1], sentinel: 'Note' };
}

/// A marker that names no holder at the shape of a marker that does is the statement of a region that stands with no holder, and
/// the two are one region: the marker states which of the two it is, so a region answers to one name and its absent form stands
/// where its own span would.
function regionKeyOf(stem) {
  const named = stem.endsWith(SENTINEL_ABSENT) ? stem.slice(0, -SENTINEL_ABSENT.length) : stem;
  const whole = REGIONS.map((region) => region.key).filter((key) => named === key);
  if (whole.length !== 0) return whole[0];
  const holder = REGIONS.map((region) => region.key).filter((key) => named.startsWith(`${key}: `));
  return holder.length === 0 ? named : holder[0];
}

/// A region's span is bounded by the marker that opens it and the marker that shuts it, and a marker that stands alone states the
/// region it names over the one line it stands on.
function spansFor(content) {
  const spans = [];
  const shut = new Set();
  for (let index = 0; index < content.length; index += 1) {
    const marker = sentinelStem(content[index]);
    if (marker === null || !['Opened', 'Absent', 'Closed'].includes(marker.sentinel)) continue;
    const key = regionKeyOf(marker.stem);
    if (marker.sentinel === 'Opened') {
      const close = content.findIndex((line, below) => below > index && contentOf(line) === `${SENTINEL_PREFIX} ${marker.stem}${SENTINEL_END}`);
      if (close === -1) throw new Error(`host manifest: end sentinel not found for ${contentOf(content[index])}`);
      spans.push({ from: index, to: close, stem: marker.stem, key });
      shut.add(close);
      index = close;
      continue;
    }
    if (marker.sentinel === 'Closed' && shut.has(index)) continue;
    spans.push({ from: index, to: index, stem: marker.stem, key });
  }
  return spans;
}

function hostStatedText(hostText, regionKey) {
  const held = splitLines(hostText);
  const dropped = new Set(spansFor(held.map(contentOf))
    .filter((span) => span.key === regionKey)
    .flatMap((span) => [...Array(span.to - span.from + 1).keys()].map((offset) => span.from + offset)));
  return held.filter((line, at) => !dropped.has(at)).join('\n');
}

/// A span a region carries answers for the holder it names or it stands in no plan: the sections that write one holder write one
/// span, and a second span under one holder is the marker read twice.
/// The sections the run writes are the regions it plans, so the spans are read under those alone: a region the run answers with a
/// written span is a region whose span the run rewrites, and one it only reads off the card stands where it stands.
/// A region stands in a plan of its own at the span it already holds: the region and the holder are one span, so a region the
/// sections state a holder of rewrites that span and a region they state no holder of stands at the place it belongs. The
/// sections that state a body are the ones written, and a span whose holder no section states is a span the run no longer writes.
function regionPlans(name, file, located, sections, dropped, regions) {
  const plans = [];
  let cursor = 0;
  for (const region of regions.filter((entry) => entry.file === name)) {
    const held = [...(located.get(region.key) ?? [])].sort((left, right) => left.span.from - right.span.from);
    const owned = sections.filter((entry) => entry.key === region.key);
    const live = owned.filter((section) => section.body !== null).length;
    const blocks = owned.filter((section) => section.body !== null).map((section) => ({
      holder: section.holder,
      rows: sectionBlock(section, file.terminator),
    }));
    const holders = new Set(blocks.map((block) => block.holder));
    const standing = held.filter((entry) => holders.has(entry.holder));
    dropped.push(...held.filter((entry) => !holders.has(entry.holder)));
    if (standing.length === 0) {
      const placed = insertionPoint(file.lines, region, cursor);
      const at = placed.inserted;
      const header = region.table === null ? [] : [placed.header];
      plans.push({
        file: name,
        region,
        blocks,
        at,
        span: null,
        live,
        swallowed: [],
        claimedRows: [],
        headers: header,
        again: [],
      });
      cursor = at + header.length;
      continue;
    }
    const content = file.lines.map(contentOf);
    const header = region.table === null ? -1 : content.findIndex((line) => line.trim() === `[${region.table}]`);
    const slots = standing.map((entry) => ({ from: entry.span.from, to: entry.span.to, holder: entry.holder, again: entry.again }));
    const ends = new Map();
    const brackets = new Map();
    const heads = new Map();
    for (const slot of slots) {
      const table = `[${region.table}]`;
      heads.set(slot, region.table === null || content[slot.from].trim() !== table ? [] : [slot.from]);
      const inner = header !== -1 && header > slot.from && header < slot.to
        ? closingOf(content, header, slot.to + 1)
        : -1;
      brackets.set(slot, []);
      if (inner === -1) continue;
      ends.set(slot, inner);
      for (let at = slot.from; at <= inner; at += 1) brackets.get(slot).push(at);
    }
    plans.push({
      file: name,
      region,
      blocks,
      at: slots[0].from,
      span: slots.length === 1
        ? { from: region.endsAtTable && ends.has(slots[0]) ? ends.get(slots[0]) : slots[0].from, to: slots[0].to }
        : null,
      live,
      swallowed: [...located.values()].flat().filter(
        (entry) => entry.region.key !== region.key && slots.some((slot) => entry.span.from > slot.from && entry.span.to <= slot.to),
      ),
      claimedRows: slots.flatMap((slot) => brackets.get(slot)),
      headers: slots.flatMap((slot) => heads.get(slot)),
      again: slots.flatMap((slot) => slot.again),
      slots: slots.map((slot) => ({
        from: slot.from,
        to: slot.to,
        holder: slot.holder,
        at: slot.from,
        span: { from: region.endsAtTable && ends.has(slot) ? ends.get(slot) : slot.from, to: slot.to },
      })),
    });
  }
  return plans;
}

export function writeRegions(manifestText, attributesText, sections, treeIds, regions = REGIONS) {
  const files = new Map([
    ['manifest', { terminator: lineTerminator(manifestText), lines: splitLines(manifestText) }],
    ['attributes', { terminator: lineTerminator(attributesText), lines: splitLines(attributesText) }],
  ]);
  const namesOf = new Map();
  for (const region of regions) {
    if (!files.has(region.file)) {
      throw new Error(`host manifest: ${region.key} names the file ${JSON.stringify(region.file)}, which this step does not write`);
    }
    namesOf.set(region.key, new Set(sections.filter((section) => section.key === region.key).map(({ holder }) => holder)));
  }
  for (const region of regions) {
    const content = files.get(region.file).lines.map(contentOf);
    if (region.table !== null && !content.some((line) => line.trim() === `[${region.table}]`)) {
      throw new Error(`host manifest: ${region.key} stands nowhere and its table [${region.table}] is not in the file`);
    }
    if (region.array !== null) {
      const opened = arrayAnchor(content, region.array, region.table === null ? 0 : content.findIndex((line) => line.trim() === `[${region.table}]`) + 1);
      if (opened === -1) throw new Error(`host manifest: ${region.key} stands nowhere and its array ${region.array} = [ is not in the file`);
      if (closingOf(content, opened, nextHeader(content, opened + 1)) <= opened) {
        throw new Error(`host manifest: ${region.key} names the array ${region.array} closed on the line it opens at ${opened + 1}, and a region stands inside the array it writes`);
      }
    }
  }
  const claimed = new Set();
  const held = new Map();
  const orphans = [];
  const dropped = [];
  const spans = new Map([...files].map(([name, file]) => [name, spansFor(file.lines.map(contentOf))]));
  const placedAt = new Set();
  for (const region of regions) {
    const { named, unnamed, stray } = sortSpans(spans.get(region.file), region, namesOf.get(region.key), treeIds);
    const taken = new Set();
    const take = (span, holder) => {
      const place = `${region.file}\u0000${span.from}`;
      if (placedAt.has(place)) return false;
      placedAt.add(place);
      claimed.add(`${region.file}\u0000${span.stem}\u0000${span.from}`);
      const at = `${region.file}\u0000${regionStem(region.key, holder)}`;
      if (held.has(at)) {
        held.get(at).again.push(span);
        return true;
      }
      held.set(at, { region, span, holder, again: [] });
      return true;
    };
    for (const span of [...named, ...unnamed]) {
      const free = holdersOf(region, span.stem, namesOf.get(region.key), treeIds).find((one) => !taken.has(one));
      if (free === undefined) continue;
      taken.add(free);
      take(span, free);
    }
    for (const span of stray) {
      if (region.holder !== 'tree') continue;
      if (take(span, '')) orphans.push({ file: region.file, span });
    }
  }
  const located = { manifest: new Map(), attributes: new Map() };
  for (const [name, entry] of held) {    const [file] = name.split('\u0000');
    if (!located[file].has(entry.region.key)) located[file].set(entry.region.key, []);
    located[file].get(entry.region.key).push(entry);
  }
  const plans = [...files].flatMap(([name, file]) => regionPlans(name, file, located[name], sections, dropped, regions));
  for (const plan of plans) {
    if (plan.swallowed.length === 0) continue;
    throw new Error(
      `host manifest: ${plan.region.key} would take in ${plan.swallowed.map((entry) => entry.region.key).join(', ')}, ` +
        'which stand under other keys, and one region replaces only its own lines',
    );
  }
  const claim = new Map();
  const gap = plans.filter((plan) => plan.live !== 0 && plan.span === null).flatMap((plan) => [...plan.headers, plan.at]);
  for (const plan of plans) {
    if (plan.live === 0) continue;
    const held = plan.claimedRows.length === 0 ? [...plan.headers, plan.at] : [...plan.claimedRows, ...plan.headers];
    const rows = plan.span === null ? [...held, plan.at] : held;
    for (const at of rows) {
      if (gap.includes(at) && plan.span === null) continue;
      const atHeld = claim.get(`${plan.file}\u0000${at}`);
      if (atHeld === undefined) {
        claim.set(`${plan.file}\u0000${at}`, plan);
        continue;
      }
      if (atHeld === plan) continue;
      if (plan.span !== null) continue;
      throw new Error(
        `host manifest: ${atHeld.region.key} and ${plan.region.key} both write line ${at} in the ${plan.file} file, ` +
          'and one line answers one region',
      );
    }
  }
  const edits = orphans.map((orphan) => ({ file: orphan.file, from: orphan.span.from, to: orphan.span.to, rows: [] }));
  for (const entry of dropped) edits.push({ file: entry.region.file, from: entry.span.from, to: entry.span.to, rows: [''] });
  const fresh = [];
  for (const plan of plans) {
    if (plan.span === null) {
      const rows = plan.blocks.flatMap((block) => block.rows);
      const absentRow = plan.blocks.length === 1 && plan.blocks[0].rows.length === 1 && plan.live === 0;
      if (rows.length > 0 && !absentRow) fresh.push({ file: plan.file, at: plan.at, rows: plan.headers.length === 0 ? rows : [...plan.headers.map((header) => files.get(plan.file).lines[header]), ...rows] });
      if (!absentRow) for (const stale of plan.again) edits.push({ file: plan.file, from: stale.from, to: stale.to, rows: [] });
      continue;
    }
    for (const slot of plan.slots) {
      const rows = plan.blocks.filter((block) => block.holder === slot.holder).flatMap((block) => block.rows);
      edits.push({ file: plan.file, from: plan.span.from, to: plan.span.to, rows });
    }
    for (const stale of plan.again) edits.push({ file: plan.file, from: stale.from, to: stale.to, rows: [] });
  }
  for (const edit of edits.sort((left, right) => right.from - left.from)) {
    files.get(edit.file).lines.splice(edit.from, edit.to - edit.from + 1, ...edit.rows);
  }
  for (const write of fresh.sort((left, right) => right.at - left.at)) {
    files.get(write.file).lines.splice(write.at + 1, 0, ...write.rows);
  }
  return { manifest: files.get('manifest').lines, attributes: files.get('attributes').lines };
}

function insertionPoint(lines, region, cursor) {
  const content = lines.map(contentOf);
  const header = region.table === null ? 0 : content.findIndex((line) => line.trim() === `[${region.table}]`) + 1;
  if (region.table !== null && header === 0) {
    throw new Error(`host manifest: ${region.key} stands nowhere and its table [${region.table}] is not in the file`);
  }
  const opened = region.array === null ? -1 : arrayAnchor(content, region.array, header);
  const limit = nextHeader(content, header);
  if (opened === -1) return { inserted: Math.min(Math.max(cursor, header), limit - 1), header };
  return { inserted: Math.min(Math.max(closingOf(content, opened, nextHeader(content, opened + 1)), cursor + 1), limit - 1), header };
}

function nextHeader(content, from) {
  for (let i = from; i < content.length; i += 1) {
    if (content[i].trim().startsWith('[')) return i;
  }
  return content.length;
}

function generatedNote() {
  return [
    '# The host workspace root adopts these entries verbatim. Do not edit by hand:',
    '# the next take regenerates the segment and any edit here is lost.',
  ];
}

function segmentRows(rows) {
  return rows.length === 0 ? null : [...generatedNote(), ...rows];
}

function dataNote() {
  return [
    '# Dependency entries the absorbed crates resolve through `workspace = true`.',
    '# Only keys the host root does not already define are listed, and one key stands once:',
    '# where two trees both name it, the entry below stands only when one range admits both,',
    `# and a note above the entry says which trees it came from (${SERIES_HOME} at the absorbed root).`,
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

/// The line a bracket opened at closes on: a `[` a string or a comment carries opens nothing and a `]` those carry closes nothing.
function closingOf(lines, from, limit) {
  let depth = 0;
  for (let at = from; at < limit; at += 1) {
    const opened = [...lines[at]].filter((character) => character === '[').length;
    const shut = [...lines[at]].filter((character) => character === ']').length;
    depth += opened - shut;
    if (depth === 0) return at;
  }
  throw new Error(`host manifest: the array opening at line ${from + 1} stands unterminated`);
}

function sectionBlock(section, terminator) {
  const { marker, body } = section;
  const rows = body === null ? [marker.absent] : [marker.begin, ...body.flatMap((line) => line.split('\n')), marker.end];
  return rows.map((line) => line + terminator);
}

function crateCardsBelow(project) {
  const fronts = frontendRoots(project).map((root) => (root === '.' ? '' : root));
  return [...snapshotSections(project).keys()].filter((where) => {
    if (where.split('/').pop() !== TREE_MANIFEST) return false;
    const directory = where.split('/').slice(0, -1).join('/');
    return !fronts.some((front) => front === directory || front.startsWith(`${directory}/`));
  });
}

function readStringArray(text, key, sourceName) {
  const lines = splitLines(text);
  const opened = lines.findIndex((line) => new RegExp(`^\\s*${key}\\s*=\\s*\\[`).test(line));
  if (opened === -1) throw new Error(`${sourceName}: no "${key} = [" array found`);
  const closed = lines.findIndex((line, at) => at > opened && /^\s*\]/.test(line));
  if (closed === -1) throw new Error(`${sourceName}: "${key}" array is not closed`);
  const entries = [];
  for (let at = opened + 1; at < closed; at += 1) {
    const trimmed = contentOf(lines[at]).trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^"([^"]+)"\s*,?$/);
    if (!match) throw new Error(`${sourceName}:${at + 1}: expected a quoted path, found: ${trimmed}`);
    entries.push(match[1]);
  }
  return entries;
}

function staleSnapshotEntries(project, snapshotText, sourceName) {
  if (!snapshotDeclaresWorkspaceText(snapshotText)) return [];
  const tree = new Set(crateCardsBelow(project).map((where) => where.split('/').slice(0, -1).join('/') || '.'));
  const stale = [];
  for (const array of ['members', 'exclude']) {
    for (const entry of readStringArray(snapshotText, array, sourceName)) {
      if ([...tree].some((card) => entry === card || (array === 'members' && card.startsWith(`${entry}/`)))) continue;
      stale.push({ array, entry });
    }
  }
  return stale;
}

function prunedSnapshot(snapshotText, stale, sourceName) {
  const gone = new Set(stale.map(({ array, entry }) => `${array}\u0000${entry}`));
  const out = [];
  let array = null;
  for (const line of splitLines(snapshotText)) {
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
    const quoted = array === null ? null : contentOf(line).trim().match(/^"([^"]+)"\s*,?$/);
    if (quoted !== null && gone.has(`${array}\u0000${quoted[1]}`)) continue;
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

function byteFidelityRows(project) {
  return [`${mirrorMember(project, '')}/** -text`];
}

function rewritePathValues(line, project) {
  return line.replace(/("|')([^"']+)("|')/g, (match, open, target, close) => reRootPathValue(open, target, close, line, project));
}

function reRootPathValue(open, target, close, line, project) {
  const normalized = target.replace(/\\/g, '/');
  if (!isFilePath(line) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized) || normalized.startsWith('$')) {
    return `${open}${normalized}${close}`;
  }
  const rooted = underTrees(normalized);
  const below = treeNamedIn(line);
  if (rooted.length > 1) {
    throw new Error(
      `[sync-absorbed-members] ${JSON.stringify(normalized)} stands under ${rooted.map((one) => one.id).join(' and ')}, and ` +
        'a path the mirror states stands under one tree',
    );
  }
  if (rooted.length === 1) return `${open}${cardPath(normalized, cardBase(mirrorRoot(rooted[0])))}${close}`;
  if (below.length !== 0) return `${open}${cardPath(normalized, cardBase(mirrorRoot(below[0])))}${close}`;
  return `${open}${localPath(normalized, line, project)}${close}`;
}

/// A `path` a tree states on a member card is read from the directory that card stands at, and the mirror lays the tree at
/// the place the root reads it: every row the card states is re-rooted against the tree's own root, which is the directory the
/// mirror hands the workspace in.
function localPath(normalized, line, project) {
  if (!isPathValue(line)) return normalized;
  return normalized.startsWith('/') ? normalized : cardPath(normalized, cardBase(mirrorRoot(project)));
}

function isFilePath(line) {
  return /^\s*(path|members|exclude|default-members)\s*=/.test(line) || /(?:^|[{,])\s*(path|members|exclude|default-members)\s*=/.test(line);
}

function isPathValue(line) {
  return /path\s*=/.test(line.slice(line.indexOf('=') + 1));
}

function underTrees(stated) {
  const base = stated.split('/').filter((part) => part !== '');
  return absorbedProjects().filter((project) => {
    const root = mirrorMember(project, '').split('/').filter((part) => part !== '');
    return root.every((segment, at) => base[at] === segment);
  });
}

function treeNamedIn(line) {
  const normalized = line.replace(/\\/g, '/');
  const named = absorbedProjects().filter((project) => normalized.includes(project.root));
  if (named.length > 1) {
    throw new Error(
      `[sync-absorbed-members] ${JSON.stringify(line.trim())} names ${named.map((one) => one.id).join(' and ')}, and one ` +
        'line of a card stands on one tree',
    );
  }
  return named;
}

function entryReachesShell(project) {
  const root = `${project.root}/${crateMemberEntry(project)}`.replace(/\/+$/, '');
  return statedTargets(project, snapshotMemberText(project)).some((entry) => entry === root || entry.startsWith(`${root}/`));
}

function statedTargets(project, cardText) {
  const root = `${project.root}/${crateMemberEntry(project)}`.replace(/\/+$/, '');
  const entries = [];
  let holdsTargets = false;
  for (const line of contentLines(cardText)) {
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
    if (at.startsWith(`${root}/`)) entries.push(at.slice(root.length + 1));
  }
  return entries;
}

function oneSeriesEdges(collected, hostText) {
  const root = contentLines(hostText);
  const opened = root.findIndex((line) => line.trim() === '[patch.crates-io]');
  const closed = opened === -1 ? opened : nextHeader(root, opened + 1);
  const landed = new Map();
  for (let at = opened + 1; opened !== -1 && at < closed; at += 1) {
    const key = contentOf(root[at]).match(/^\s*([A-Za-z0-9_-]+)\s*=/);
    if (key !== null) landed.set(key[1], contentOf(root[at]));
  }
  const held = new Map();
  for (const { snapshotName, rows } of collected) {
    for (const row of rows ?? []) {
      const key = patchKey(row);
      if (key === null) continue;
      const first = held.get(key);
      if (first === undefined) {
        held.set(key, { key, from: snapshotName, lines: [row] });
        continue;
      }
      if (first.from === snapshotName) continue;
      if (!landed.has(key)) {
        throw new Error(
          `host manifest: ${snapshotName} and ${first.from} both state \`${key}\` under \`[patch.crates-io]\`, and the root table ` +
            'states no series of that crate for the second edge to answer to',
        );
      }
      first.lines = [landed.get(key)];
    }
  }
  return held;
}

function buildPatchLines(edgesText, project) {
  const rerooted = [];
  const open = [];
  for (const line of patchTableRows(edgesText)) {
    if (line.trim() === '') continue;
    if (line.trim().startsWith('#')) {
      open.push(line);
      continue;
    }
    if (patchKey(line) === null) {
      rerooted.push(...open.splice(0), line);
      continue;
    }
    rerooted.push(...open.splice(0), rewritePathValues(line, project));
  }
  return rerooted.length === 0 ? null : rerooted;
}

function profileTables(absorbedText) {
  const tables = [];
  let current = null;
  for (const line of contentLines(absorbedText)) {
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
  const quoted = text.match(/^"((?:[^"\\]|\\.)*)"$/) ?? text.match(/^'([^']*)'$/);
  if (quoted === null) return text;
  return quoted[0].startsWith('"') ? JSON.parse(quoted[0]) : quoted[1];
}

function pathStated(value) {
  return bare(value);
}

function profileHeader(line) {
  const header = line.trim().match(/^\[(profile\..+)\]$/);
  if (header === null) throw new Error(`profile: ${JSON.stringify(line)} is not a profile table header this step can carry`);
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
      if (segment.trim() !== '') throw new Error(`profile: ${JSON.stringify(line)} opens a quote inside a segment, which this step cannot carry`);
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
  if (quote !== null) throw new Error(`profile: ${JSON.stringify(line)} leaves a quote unclosed`);
  segments.push(segment);
  return `[${segments.map((entry) => {
    const name = entry.trim();
    if (name === '') throw new Error(`profile: ${JSON.stringify(line)} carries an empty segment, which names no table`);
    return /^[A-Za-z0-9_-]+$/.test(name) ? name : JSON.stringify(name);
  }).join('.')}]`;
}

function optRank(value) {
  const plain = bare(value);
  const named = { z: -1, s: 0, 0: 1, 1: 2, 2: 3, 3: 4 };
  if (Object.prototype.hasOwnProperty.call(named, plain)) return named[plain];
  return Number.isNaN(Number(plain)) ? undefined : Number(plain) + 1;
}

const PROFILE_STRICTER = {
  'opt-level': ({ left, right }) => {
    const one = optRank(left);
    const other = optRank(right);
    if (one === undefined || other === undefined) {
      throw new Error(`profile: \`opt-level\` is ${JSON.stringify(left)} in one tree and ${JSON.stringify(right)} in the other, and this step knows no order between them`);
    }
    return one >= other ? left : right;
  },
  lto: ({ left, right }) => {
    const rank = { false: 0, off: 0, thin: 1, fat: 2, true: 2, on: 2 };
    const one = rank[bare(left)];
    const other = rank[bare(right)];
    if (one === undefined || other === undefined) {
      throw new Error(`profile: \`lto\` is ${JSON.stringify(left)} in one tree and ${JSON.stringify(right)} in the other, and neither is stricter than the other`);
    }
    return one >= other ? left : right;
  },
  inherits: ({ left, right }) => {
    if (bare(left) !== bare(right)) {
      throw new Error(`profile: the two trees inherit this profile from ${JSON.stringify(left)} and ${JSON.stringify(right)}, and two parents are not one profile`);
    }
    return left;
  },
  'codegen-units': ({ left, right }) => {
    const one = Number(bare(left));
    const other = Number(bare(right));
    if (Number.isNaN(one) || Number.isNaN(other)) {
      throw new Error(`profile: \`codegen-units\` is ${JSON.stringify(left)} in one tree and ${JSON.stringify(right)} in the other, and this step knows no order between them`);
    }
    return one <= other ? left : right;
  },
  debug: ({ left, right }) => {
    const rank = { false: 0, off: 0, 0: 0, 'line-tables-only': 1, limited: 2, true: 3, full: 4, 2: 4 };
    const one = rank[bare(left)];
    const other = rank[bare(right)];
    if (one === undefined || other === undefined) {
      throw new Error(`profile: \`debug\` is ${JSON.stringify(left)} in one tree and ${JSON.stringify(right)} in the other, and neither is stricter than the other`);
    }
    return one >= other ? left : right;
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
  if (parseBoolean(left) !== null && parseBoolean(right) !== null) return parseBoolean(left) ? left : right;
  if (key === 'incremental') return parseBoolean(left) === false ? left : right;
  throw new Error(`profile: \`${key}\` is ${JSON.stringify(left)} in one tree and ${JSON.stringify(right)} in the other, and this step knows no order between them`);
}

function mergeProfileTables(collected) {
  const merged = new Map();
  for (const { project, blocks } of collected) {
    for (const block of blocks) {
      const header = profileHeader(block[0]);
      if (!merged.has(header)) merged.set(header, { trees: [project.id], entries: new Map() });
      const table = merged.get(header);
      if (!table.trees.includes(project.id)) table.trees.push(project.id);
      for (const line of block.slice(1).map((one) => rewritePathValues(one, project)).filter((one) => !/^\s*#/.test(one) && one.trim() !== '')) {
        const at = line.indexOf('=');
        const key = bare(line.slice(0, at).trim());
        const value = line.slice(at + 1).trim();
        const held = table.entries.get(key);
        if (held === undefined) {
          table.entries.set(key, { value, from: project.id });
          continue;
        }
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
  const rows = [];
  for (const [header, table] of merged) {
    const keys = [...table.entries.keys()].sort((one, other) => {
      const at = PROFILE_ORDER.indexOf(one);
      const under = PROFILE_ORDER.indexOf(other);
      return (at === -1 ? PROFILE_ORDER.length : at) - (under === -1 ? PROFILE_ORDER.length : under);
    });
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
  return [
    '# Profiles the absorbed crates declare: a profile is a workspace-wide setting, so',
    '# a crate root cargo would ignore carries each one here instead, and two trees that',
    '# declare the same profile become one table rather than two answers to one setting.',
    ...mergeProfileTables(withBlocks),
  ];
}

function withContinuation(entry) {
  const stated = entry.lines.join(' ').replace(/^\s*[A-Za-z0-9_-]+\s*=\s*/, '');
  const read = statedValue(stated);
  return { ...read, key: entry.key, text: stated, trail: read.trail };
}

function ownDependencyEntries(absorbedText, snapshotName, edge) {
  const directory = snapshotName.split('/')[0];
  const declared = /^[ \t]*\[workspace\.dependencies\]/m.test(absorbedText)
    ? tableEntries(absorbedText, 'workspace.dependencies', snapshotName).map(withContinuation)
    : [];
  const home = absorbedProjects().find((project) => project.id === directory);
  const demanded = workspaceTrueDemands();
  const reached = declared.filter((entry) => demanded.has(entry.key) || demanded.has(renamedPackage(entry.text)));
  for (const entry of declared) {
    if (reached.includes(entry)) continue;
    console.log(
      `[sync-absorbed-members] ${snapshotName}: [workspace.dependencies] \`${entry.key}\` stands reached by no member of any ` +
        'absorbed tree as `workspace = true`, so the mirror generates no entry for it and the key stays in the manifest that ' +
        'declares it',
    );
  }
  return [
    ...reached.map((entry) => {
      const value = dependencyValue({ ...entry, value: entry.text }, edge);
      if (value.form !== 'Table' && value.form !== 'Path') {
        throw new Error(
          `[sync-absorbed-members] ${snapshotName} states \`${entry.key}\` under \`[workspace.dependencies]\` as a row inherited ` +
            'from a table above it, and the root table is the one table above every member: a key the root states is stated there once',
        );
      }
      const placed = value.form === 'Path' && home !== undefined
        ? { ...value, path: relative(REPO_ROOT, resolve(mirrorRoot(home), value.path)).split(sep).join('/') }
        : value;
      return { key: entry.key, form: placed.form, fields: placed.fields, path: placed.path, stated: placed.stated, trail: entry.trail ?? '' };
    }),
    ...directDependencyEntries(),
  ];
}

/// The `[workspace.package]` key one row of a member card names, where the row stands under `[package]` and reads the root.
const INHERITED_PACKAGE_ROW = /^\s*([A-Za-z0-9_-]+)\.workspace\s*=\s*true\s*(?:#.*)?$/u;

/// The keys one card reads off the `[workspace.package]` table above it: the rows it states under its own `[package]` table, which
/// is the one table the root answers. A row of any other table inherits from that table's parent and names no package key.
function packageKeysOf(text) {
  const keys = [];
  let under = false;
  for (const line of contentLines(text)) {
    const header = line.trim().match(CARD_HEADER);
    if (header !== null) {
      under = header[1] === 'package';
      continue;
    }
    const row = under ? line.match(INHERITED_PACKAGE_ROW) : null;
    if (row !== null) keys.push(row[1]);
  }
  return keys;
}

/// The keys every member card of the root card reads off its `[workspace.package]`: the rows this step writes for the crates of
/// this repository stand as a `version` row, and a key the root card's own members state is a key they read from it.
const ROOT_CARD_KEYS = new Set(['version', ...packageKeysOf(readFileSync(ROOT_SEED, 'utf8'))]);

/// The keys one tree's `[workspace.package]` states and no member of the root card reads. The root card hands a key down to a member
/// by a row the member reads, so a key the root writes for no read of it stands in the table above no crate of this repository.
function packageKeysItLeaves(project, memberText) {
  return packageKeysOf(memberText).filter((key) => !ROOT_CARD_KEYS.has(key));
}

/// The value of a row whose list runs past the line it opens on: the lines the row is written over are folded into the one
/// value the card states, so a dependency stated across several lines reads as the row it is rather than as its first line.
function spanned(lines, from, opened) {
  const folded = [opened];
  for (let at = from + 1; at < lines.length; at += 1) {
    folded.push(lines[at].trim());
    if (closingBrace(folded.join(' ')) !== -1) break;
  }
  return folded.join(' ');
}

/// The place one `path` row of a member card stands at, counted from the card rather than from the root: a row that climbs above the
/// root of the tree states no place there, and the entry it belongs to leaves with it.
function treeRelative(path, where) {
  const stated = String(path).replace(/\\/gu, '/');
  if (isAbsolute(stated) || stated.startsWith('/')) return stated;
  const parts = [];
  for (let at = 0; at < where.split('/').filter((part) => part !== '').length - 1; at += 1) parts.push('');
  for (const part of stated.split('/').filter((piece) => piece !== '' && piece !== '.')) {
    if (part !== '..') {
      parts.push(part);
      continue;
    }
    if (parts.length === 0) return null;
    parts.pop();
  }
  return parts.join('/');
}

/// The card one tree's `members` rows are counted from, as the place it stands at below the repository: the tree's own root, which
/// is the place the root card lists the tree at, or the tree root itself where nothing states that place.
function treeRootBase(project) {
  return project.root === '' ? '' : `${mirrorMember(project, '')}/${project.root}`.replace(/\/+$/, '');
}

/// The place one `path` row of a card of one tree stands at below the repository: a row of the tree's own root card is counted from
/// the card the root lists the tree at, and a row of a card below that root is counted from the directory that card stands at.
function treePlacePath(project, where) {
  return `${treeRootBase(project)}/${where.split('/').slice(0, -1).join('/')}`.replace(/\/+$/, '');
}

function directDependencyEntries() {
  const entries = [];
  for (const project of compiledProjects()) {
    const snapshotName = `${project.id}/${crateCardOf(project)}`;
    const edge = { project, snapshotName };
    const cards = memberTexts(project);
    const below = rootBelow(project);
    const listed = below === '' ? [] : arrayRows(below, 'members').map(quotedRow).filter((entry) => entry !== null);
    const excludes = below === '' ? [] : arrayRows(below, 'exclude').map(quotedRow).filter((entry) => entry !== null);
    for (const { where, text } of cards) {
      const directory = where.split('/').slice(0, -1).join('/').replace(/^\.\//, '');
      const standing = directory === ''
        ? MEMBER
        : excludes.some((entry) => directory === entry || directory.startsWith(`${entry}/`))
          ? EXCLUDED
          : listed.some((entry) => directory === entry || directory.startsWith(`${entry}/`))
            ? MEMBER
            : UNLISTED;
      let under = false;
      const lines = contentLines(text);
      for (let at = 0; at < lines.length; at += 1) {
        const line = lines[at];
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
        const whole = raw.startsWith('{') && closingBrace(raw) === -1 ? spanned(lines, at, raw) : raw;
        const trail = whole.match(/(\s+#[^\n"]*)$/)?.[1] ?? '';
        const strip = whole.slice(0, whole.length - trail.length).trim();
        if (/\boptional\s*=\s*true/.test(strip)) continue;
        const landed = landedSeries()[key] ?? null;
        const value = dependencyValue({ key, value: strip }, edge);
        if (value.form === 'Inherited') {
          entries.push({ key, ...value, trail, origin: 'workspace', from: snapshotName });
          continue;
        }
        if (value.form !== 'Path') continue;
        const read = landed === null ? value : mergedRow(value, landed);
        if (standing === EXCLUDED && landed === null) continue;
        if (read.form !== 'Path') continue;
        const placed = treeRelative(read.path, where);
        if (placed === null) continue;
        entries.push({
          key,
          ...read,
          path: `${treePlacePath(project, where)}/${placed}`.replace(/\/+$/, ''),
          trail,
          origin: 'card',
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

/// The place one `path` row a card of a tree states stands at below the repository, written from the root: the row is counted
/// from the directory its card states it on, and the card of a tree stands at the place the tree stands at below the mirror. A
/// row that climbs above the repository states no place there and leaves with the entry it belongs to.
function reRootedRow(row, where, project) {
  const found = /\bpath\s*=\s*"([^"]*)"/u.exec(row);
  if (found === null) return row;
  const stated = found[1].replace(/\\/gu, '/');
  if (/^[A-Za-z]:\//.test(stated) || stated.startsWith('/')) return row;
  const parts = cardBase(mirrorRoot(project)).split('/').filter((part) => part !== '' && part !== '.');
  if (treeMember(where) !== TREE_MANIFEST) {
    parts.push(...project.root.split('/').filter((part) => part !== '' && part !== '.'));
    parts.push(...where.split('/').filter((part) => part !== '' && part !== '.').slice(0, -1));
  }
  for (const part of stated.split('/').filter((part) => part !== '' && part !== '.')) {
    if (part !== '..') {
      parts.push(part);
      continue;
    }
    if (parts.length === 0) return null;
    parts.pop();
  }
  return row.replace(found[0], `path = ${JSON.stringify(parts.join('/'))}`);
}

function memberTexts(project) {
  const texts = [];
  for (const [where, section] of snapshotSections(project)) {
    if (where.split('/').pop() !== TREE_MANIFEST) continue;
    texts.push({ where, text: section.text });
  }
  return texts;
}

function workspaceTrueDemands() {
  const demanded = new Set();
  for (const project of compiledProjects()) {
    for (const { text } of memberTexts(project)) {
      for (const entry of entriesOfTables(text, DEPENDENCY_TABLES, `${project.id}/${crateCardOf(project)}`)) {
        if (demanded.has(entry.key)) continue;
        if (inheritedRow(entry.lines.join(' ').replace(/^\s*[A-Za-z0-9_-]+\s*=\s*/, ''))) demanded.add(entry.key);
      }
    }
  }
  return demanded;
}

/// Whether a row of a member card reads the table above it: the one question this reads a row for is that, and a row's own
/// reading of the entry is the fields it states beside `workspace`.
function inheritedRow(stated) {
  return /(?:^|[{,])\s*(?:[A-Za-z0-9_-]+\.)?workspace\s*=\s*true\b/.test(stated.replace(/\s*\n\s*/g, ' '));
}

function landedGitEdges(project) {
  const declared = project.sync?.gitEdges;
  if (declared === null || typeof declared !== 'object') return new Map();
  return new Map(Object.entries(declared).map(([key, row]) => [key, { version: row.version, features: Array.isArray(row.features) ? row.features : [] }]));
}

/// One row of a card as the fields it states: the first field is read from the row's own opening brace to the comma that
/// closes it at depth zero, so a field list stated over several lines stands as one field rather than as a line of its own,
/// and every field after it carries the value the card gave it.
function cardFields(body) {
  const held = new Map();
  let from = 0;
  for (const part of splitFields(body)) {
    const at = part.indexOf('=');
    if (at === -1) continue;
    const named = part.slice(0, at).trim();
    if (named === '') continue;
    const value = part.slice(at + 1).trim();
    const overLines = value.startsWith('{') && closingBrace(value) !== value.length - 1;
    held.set(named, overLines ? body.slice(body.indexOf('=', from) + 1).trim() : value);
    from += part.length;
    if (overLines) break;
  }
  return held;
}

/// The fields one row states: a value whose list runs past the line it opens on is folded back into the one row, so a field
/// list stated over several lines stands as one field of the row it belongs to.
function fieldsOf(stated) {
  if (typeof stated !== 'string') {
    throw new Error(`workspace data: a row is read off the card that states it, and ${JSON.stringify(stated)} is no stated row`);
  }
  const value = stated.replace(/\s*\n\s*/g, ' ').trim();
  const close = value.startsWith('{') ? closingBrace(value) : -1;
  const row = close === -1 ? value : value.slice(0, close + 1);
  const tail = close === -1 ? '' : value.slice(close + 1).replace(/\s+/g, ' ');
  const read = /^["']/.test(row) ? new Map([['version', row]]) : cardFields(row);
  const placed = new Map([...read].filter(([field, held]) => field !== 'features').map(([field, held]) => [field, bare(held)]));
  if (placed.has('path') && placed.has('version')) return rowOf(placed);
  const fields = new Map([...placed, ['features', featureNames(read.get('features') ?? '')]]);
  return { ...rowOf(fields), trail: tail };
}

/// A row that states `workspace = true` is inherited from the table above it whatever else it adds: `features`, `optional`
/// and `default-features` beside it are the row's own reading of that one entry, not a second form of it.
function rowOf(fields) {
  if (fields.has('path') && fields.has('version')) return { form: 'Table', fields, path: null, stated: fields.get('version') };
  if (fields.has('path')) return { form: 'Path', fields, path: pathStated(fields.get('path')), stated: null };
  if (fields.has('version')) return { form: 'Table', fields, path: null, stated: fields.get('version') };
  if ([...fields].some(([field, held]) => (field === 'workspace' || field.endsWith('.workspace')) && parseBoolean(held) === true)) {
    return { form: 'Inherited', fields, path: null, stated: null };
  }
  throw new Error(`workspace data: an entry states \`${[...fields.keys()].join(' and ') || 'no field'}\`, and a row stands as a series, as a path, or inherited from the table above it, and no fourth row stands`);
}

function throwForm(placed) {
  throw new Error(
    `workspace data: an entry states \`${[...placed.keys()].join(' and ') || 'no field'}\`, and a row stands as a series or as a ` +
      'path: `version` states one and `path` states the other, and neither stands beside the other',
  );
}

const FIELD_FORMS = new Map([
  ['version', (held) => JSON.stringify(held)],
  ['path', (held) => JSON.stringify(held)],
  ['package', (held) => JSON.stringify(held)],
  ['features', (held) => `[${held.map((name) => JSON.stringify(name)).join(', ')}]`],
]);

const FIELD_FORM = (held) => held;

function fieldRow(fields) {
  return [...fields]
    .filter(([field, held]) => field !== 'features' || held.length !== 0)
    .map(([field, held]) => `${field} = ${(FIELD_FORMS.get(field) ?? FIELD_FORM)(held)}`)
    .join(', ');
}

/// The position the `{` a row opens at closes at: the doubled lines of a row are folded before this runs, so the brace is
/// counted with the quotes of the row in hand and a `}` a version string carries closes nothing.
function closingBrace(text) {
  let depth = 0;
  let quote = null;
  for (let at = 0; at < text.length; at += 1) {
    const character = text[at];
    if (quote !== null) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === '{' || character === '[' || character === '(') depth += 1;
    if (character === '}' || character === ']' || character === ')') {
      depth -= 1;
      if (depth === 0) return at;
    }
  }
  return -1;
}

export function splitFields(body) {
  const inner = body.trim();
  const close = inner.startsWith('{') ? closingBrace(inner) : -1;
  const text = close === -1 ? inner : inner.slice(1, close);
  const out = [];
  let depth = 0;
  let quote = null;
  let field = '';
  for (const character of text) {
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

function statedValue(stated) {
  return fieldsOf(stated);
}

function dependencyValue(entry, edge) {
  const read = statedValue(entry.value);
  return GIT_FIELDS.some((field) => read.fields.has(field)) ? landedGitEdge(entry.key, read, edge) : read;
}

/// Every row a tree's own card states at one place, written at the place that row resolves to from the root: the tree's card is
/// the one card every member of that tree reads a `path` row against, and the root states the place each row names below itself.
/// A row that names the tree's own crate names no place a member reaches it at, and a row that climbs above the repository leaves.
function treeRowsResolved(project, text) {
  const lines = contentLines(text);
  let under = false;
  const kept = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) under = CARD_HEADER.test(trimmed);
    if (!under || !/\bpath\s*=\s*"/.test(line)) {
      kept.push(line);
      continue;
    }
    const row = reRootedRow(line, TREE_MANIFEST, project);
    if (row !== null) kept.push(row);
  }
  return kept.join('\n');
}

function landedGitEdge(key, read, edge) {
  const landed = landedGitEdges(edge.project).get(key);
  if (landed === undefined) {
    throw new Error(
      `[sync-absorbed-members] ${edge.snapshotName} states \`${key}\` as { ${fieldRow(read.fields)} }, and no \`sync.gitEdges\` entry in ` +
        'scripts/absorbed-sources.json states the series the tree means: an edge re-written off a commit names the series the ' +
        'crate publishes, and a take names no other',
    );
  }
  return rowOf(new Map([['version', landed.version], ['features', landed.features]]));
}

const PATH_FIRST = (fields, path) => new Map([['path', path], ...[...fields].filter(([field]) => field !== 'path')]);

const RENDERED_FORMS = {
  Table: ({ fields }) => fieldRow(fields),
  Path: ({ fields, path }) => fieldRow(PATH_FIRST(fields, path)),
  Inherited: () => 'workspace = true',
};

function renderDependency(key, value) {
  const { form } = value;
  const stated = RENDERED_FORMS[form];
  if (stated === undefined) {
    throw new Error(`workspace data: \`${key}\` stands in the mirror as a ${form} entry, and a row the root states has one of ${Object.keys(RENDERED_FORMS).join(', ')}`);
  }
  return [`${key} = { ${stated(value)} }${value.trail ?? ''}`];
}

function renderDependencyRows(merged) {
  return [...merged].flatMap(([key, entry]) => {
    const note = `# [upstream-sync] ${key} is named by ${entry.trees.join(' and ')}: the entry below states ${bare(entry.fields.get('version') ?? '')}`;
    return [
      ...(entry.trees.length === 1 ? [] : [note]),
      ...renderDependency(key, entry),
    ];
  });
}

export function caretRange(version) {
  const match = String(version).trim().match(/^(\^|=|~)?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/);
  if (match === null) return null;
  const [major, minor, patch] = [match[2], match[3], match[4]].map((part) => (part === undefined ? null : Number(part)));
  const op = match[1] ?? '';
  if (op === '=') return { op, low: [major, minor, patch], high: [major, minor, patch] };
  if (op === '~') return { op, low: [major, minor, patch], high: [major, minor === null ? null : minor + 1, null] };
  if (major !== 0) return { op, low: [major, minor, patch], high: [major + 1, null, null] };
  if (minor === null) return { op, low: [0, null, null], high: [1, null, null] };
  if (minor !== 0) return { op, low: [0, minor, patch], high: [0, minor + 1, null] };
  if (patch === null) return { op, low: [0, 0, null], high: [0, 1, null] };
  return { op, low: [0, 0, patch], high: [0, 0, patch + 1] };
}

export function caretAllows(range, version) {
  const other = caretRange(version);
  if (other === null) return false;
  if (!caretReaches(range.low, other.low)) return false;
  return range.high === null || !caretReaches(range.high, other.low);
}

function caretReaches(bound, low) {
  if (bound === null) return true;
  for (let at = 0; at < bound.length; at += 1) {
    if (bound[at] === null) return true;
    if (low[at] === null) return false;
    if (bound[at] !== low[at]) return bound[at] < low[at];
  }
  return true;
}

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
  const seen = new Set();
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
      const crate = typeof row.crate === 'string' ? row.crate : row.crate === undefined ? null : undefined;
      if (crate === undefined) {
        throw new Error(
          `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries a row of \`${name}.${at}\` for \`${row.package}\` ` +
            `stating crate = ${JSON.stringify(row.crate)}, and a row stands on one crate or stands on the mirror`,
        );
      }
      const lands = row.lands === undefined && at === 'graph' ? null : row.lands;
      if (lands !== null && (typeof lands !== 'string' || lands === '')) {
        throw new Error(
          `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries a row of \`${name}.${at}\` for \`${row.package}\` ` +
            `stating lands = ${JSON.stringify(row.lands)}, and a row of that face names the entry of the root table it lands on`,
        );
      }
      const rowAt = `${crate ?? ''}\u0000${row.package}\u0000${typeof row.scope === 'string' ? row.scope : ''}\u0000${lands ?? ''}`;
      if (seen.has(rowAt)) {
        throw new Error(
          `[sync-absorbed-members] ${LANDED_EDGES.split(/[\\/]/).pop()} carries \`${row.package}\` twice on the \`${name}.${at}\` ` +
            'face, and one reading states that row once',
        );
      }
      seen.add(rowAt);
      if (!held.has(rowAt)) held.set(rowAt, []);
      held.get(rowAt).push({ ...row, at });
    }
  }
  return held;
}

function landedSeries() {
  const held = {};
  for (const [row] of landedFace('series').values()) {
    const series = row.at === 'graph' && typeof row.version === 'string' ? row.version : null;
    const features = ownedFeatures(row.at === 'graph' ? 'one-series' : row.lands, row.package);
    if (series === null && features.length === 0) continue;
    held[row.package] = rowOf(new Map(series === null ? [['features', features]] : [['version', series], ['features', features]]));
  }
  return held;
}

function ownedFeatures(lands, packageName) {
  const names = new Set();
  for (const [held, rows] of landedFace('features')) {
    const named = held.split('\u0000');
    if (named[1] !== packageName) continue;
    for (const row of rows) {
      for (const name of Array.isArray(row.features) ? row.features : []) names.add(name);
    }
  }
  return [...names];
}

function landedGraph() {
  const held = new Map();
  for (const [packageName, { stated }] of Object.entries(landedSeries())) {
    if (stated !== null) held.set(packageName, stated);
  }
  return held;
}

function rangeOf(stated) {
  const range = caretRange(bare(stated));
  if (range === null) {
    throw new Error(
      `workspace data: \`${stated}\` is a version this step reads no caret range in, so two cards naming the same crate cannot be ` +
        'compared and one shared entry cannot be written',
    );
  }
  return range;
}

/// The one series two rows of one key stand over: a row that names no series answers as that same absence on both sides.
function settledSeries(key, left, right, base, incoming) {
  if (left === null || right === null) {
    if (left !== right) {
      throw new Error(
        `workspace data: \`${key}\` is ${left} in ${base.from} and ${right} in ` +
          `${incoming.from}, and neither states a caret range this step can compare, so one shared entry cannot be written`,
      );
    }
    return left;
  }
  if (caretAllows(rangeOf(left), bare(right))) return left;
  if (caretAllows(rangeOf(right), bare(left))) return right;
  throw new Error(
    `workspace data: no single range satisfies both trees for \`${key}\`: ${base.from} names ${bare(left)} ` +
      `and ${incoming.from} names ${bare(right)}, and neither range accepts the other's version. ` +
      'The two trees cannot share one graph through one entry, and a version written here would be one tree\'s declaration ' +
      'standing over the other\'s, which is the difference this repository does not paper over. Settle it in the tree that is ' +
      'wrong, or name the crate as one whose instance a path holds.',
  );
}

function mergedRow(one, other) {
  const features = [...new Set([...(one.fields.get('features') ?? []), ...(other.fields.get('features') ?? [])])];
  const fields = new Map([...one.fields, ...other.fields].filter(([field]) => field !== 'version' && field !== 'features'));
  if (fields.has('path')) return { form: 'Path', fields: new Map([...fields, ['features', features]]), path: pathStated(fields.get('path')), stated: null };
  const version = fields.has('version') ? fields : new Map([...fields, ['version', bare(other.stated ?? one.stated ?? '')]]);
  return rowOf(new Map([...version, ['features', features]]));
}

function mergeDependency(key, base, incoming) {
  const features = [...new Set([...(base.fields.get('features') ?? []), ...(incoming.fields.get('features') ?? [])])];
  const series = settledSeries(key, base.fields.get('version') ?? null, incoming.fields.get('version') ?? null, base, incoming);
  const fields = new Map([...base.fields, ...incoming.fields].filter(([field]) => field !== 'version' && field !== 'features'));
  if (fields.has('path')) return { form: 'Path', fields: new Map([...fields, ['features', features]]), path: pathStated(fields.get('path')), stated: null, from: base.from };
  return { ...rowOf(new Map([['version', bare(series ?? base.stated ?? incoming.stated ?? '')], ...fields, ['features', features]])), from: base.from };
}

/// The keys the rows outside every marker region state: a row outside every region is one no take writes, so it is the host root
/// answering for that key whatever the row states, and no absorbed segment states it again.
function hostStatedKeys(hostText) {
  const lines = splitLines(hostText);
  const head = lines.findIndex((line) => contentOf(line).trim() === `[${DEPENDENCIES_TABLE}]`);
  if (head === -1) {
    throw new Error(
      `[sync-absorbed-members] ${ROOT_MANIFEST} carries no [${DEPENDENCIES_TABLE}], and the keys the host root answers for ` +
        'itself stand in that table',
    );
  }
  const covered = new Set(spansFor(lines.map(contentOf)).flatMap((span) => [...Array(span.to - span.from + 1).keys()].map((offset) => span.from + offset)));
  return new Set(lines.map((line, at) => (at > head && !covered.has(at) ? patchKey(line) : null)).filter((key) => key !== null));
}

/// A row stands once in the root table, so a key the host root states for itself is a key no tree's take enters: the rows the
/// declaration states are the rows the root answers with, and the absorbed tables reach no key of them.
function buildDependencyLines(collected, taken) {
  const landed = landedSeries();
  const reached = new Set(collected.flatMap(({ entries }) => entries.map((entry) => entry.key)));
  const merged = new Map([...landedGraph().keys()]
    .filter((packageName) => !taken.has(packageName) && !reached.has(packageName))
    .map((packageName) => [packageName, { ...landed[packageName], trail: '', trees: [SERIES_HOME], from: SERIES_HOME }]));
  for (const { snapshotName, entries } of collected) {
    for (const entry of entries) {
      if (taken.has(entry.key)) continue;
      const series = landed[entry.key] ?? null;
      const read = series === null ? entry : mergedRow(entry, series);
      if (read.form === 'Inherited') continue;
      const base = merged.get(entry.key);
      if (base !== undefined && base.form === 'Table' && entry.form === 'Path') continue;
      const trees = [...new Set([...(base?.trees ?? []), snapshotName])];
      const incoming = { ...entry, ...read, from: snapshotName };
      if (incoming.form === 'Path' && isAbsolute(String(incoming.path))) continue;
      merged.set(entry.key, {
        ...(base === undefined ? incoming : mergeDependency(entry.key, base, incoming)),
        trail: base === undefined ? incoming.trail : base.trail || (base.form === 'Table' ? incoming.trail : base.trail),
        from: base?.from ?? snapshotName,
        trees,
      });
    }
  }
  return new Map([...merged].sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0)));
}

function nameInTable(text, table) {
  const lines = contentLines(text);
  const start = lines.findIndex((line) => line.trim() === `[${table}]`);
  for (let at = start + 1; start !== -1 && at < lines.length; at += 1) {
    if (CARD_SECTION.test(lines[at])) break;
    const quoted = lines[at].match(/^\s*name\s*=\s*"([^"]+)"\s*$/);
    if (quoted !== null) return quoted[1];
  }
  return null;
}

function nameOf(text) {
  return nameInTable(text, 'package');
}

function statedMember(members, excludes) {
  const excluded = new Set(excludes);
  return [...members].sort((one, other) => (one === '.' ? 1 : other === '.' ? -1 : 0)).filter((entry) => !excluded.has(entry));
}

function excludedCratesOf(project) {
  const face = stripManifest(project)[EXCLUDED_CRATES];
  if (face === undefined) return [];
  if (!Array.isArray(face)) throw new Error(`[sync-absorbed-members] ${project.stripManifest} carries ${EXCLUDED_CRATES} as no array`);
  return face;
}

function leftCratesOff(project, cardText) {
  const left = excludedCratesOf(project).map((entry) => entry.split('/').filter((part) => part !== '').join('/'));
  if (left.length === 0) return cardText;
  const keeps = (value) => !left.includes(value.split('/').filter((part) => part !== '').join('/'));
  const kept = [];
  let inArray = false;
  for (const line of contentLines(cardText)) {
    if (inArray) {
      const entry = line.match(/^\s*"([^"]+)"\s*,?\s*(?:\])?\s*$/);
      if (entry !== null && !keeps(entry[1])) continue;
      if (/\]/.test(line)) inArray = false;
      kept.push(line);
      continue;
    }
    const opening = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*\[(.*)$/);
    if (opening !== null && !opening[2].includes(']')) {
      inArray = true;
      kept.push(line);
      continue;
    }
    const row = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*"?([^"{]*?)"?\s*$/);
    if (row !== null && row[2] !== undefined && row[2] !== '' && !keeps(row[2])) continue;
    const edge = line.match(/^\s*[A-Za-z0-9_-]+\s*=\s*\{\s*path\s*=\s*"([^"]+)"/);
    if (edge !== null && !keeps(edge[1])) continue;
    kept.push(line);
  }
  return kept.join('\n');
}

function outsideShell(project, entries) {
  if (mechanism(project) !== 'single-crate') return entries;
  const directory = shellDirectory(project);
  if (directory === '') return entries;
  return entries.filter((entry) => `${project.root}/${entry === '.' ? '' : entry}`.replace(/\/+$/, '') !== `${project.root}/${directory}`);
}

/// The rows the root card states under `[workspace.package]` for the absorbed trees: a key a tree states and no member of the root
/// reads stands in the table above no crate of this repository, so it leaves with the tree that wrote it.
function packageDataLines(expected, hostText) {
  const rows = [];
  const from = new Set(liveTableEntries(hostStatedText(hostText, 'absorbed package data'), 'workspace.package', ROOT_MANIFEST)
    .map((entry) => entry.key));
  const carried = new Map();
  for (const { project, segments } of expected) {
    for (const [key, value] of segments.package ?? []) {
      if (from.has(key) || LICENCE_KEYS.has(key) || segments.packageKeys.includes(key)) continue;
      const other = carried.get(key);
      if (other !== undefined && other.value !== value) {
        throw new Error(
          `[sync-absorbed-members] ${project.id} states \`${key}\` as ${value} under \`[workspace.package]\`, and ` +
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

function buildExpectedSegments(project, snapshotMemberTextValue) {
  if (mechanism(project) === 'python-payload') {
    throw new Error(
      `[sync-absorbed-members] ${project.id} is landed as a payload, so it states no crate card and no segment of the root card, ` +
        'and a payload read as a crate is the root card written from a tree it carries nothing of',
    );
  }
  const snapshotName = `${project.id}/${crateCardOf(project)}`;
  const memberText = leftCratesOff(project, snapshotMemberTextValue);
  const commands = mechanism(project) === 'cargo-workspace';
  const crateCard = liveCardText(project);
  const edgesText = memberEdgesText(project, commands, memberText, crateCard);
  const edge = { project, snapshotName };
  const packageName = commands ? nameInTable(memberText, 'workspace.package') : null;
  const packageRows = commands
    ? entriesOfTables(memberText, /^workspace\.package$/, snapshotName)
      .filter((entry) => !(entry.key === 'name' && packageName !== null) && !LICENCE_KEYS.has(entry.key))
      .map((entry) => [entry.key, entry.value.trim()])
    : [];
  const packageKeys = packageKeysItLeaves(project, memberText);
  const depended = ownDependencyEntries(edgesText, snapshotName, edge);
  const patchLines = buildPatchLines(edgesText, project);
  const patched = patchLines === null ? [] : patchGroupsOfTable(patchLines, snapshotName).flatMap((group) => group.lines);

  if (commands) {
    if (!snapshotDeclaresWorkspaceText(memberText)) {
      throw new Error(
        `${snapshotName}: ${project.id} is read as a cargo-workspace tree, and its snapshot declares no [workspace], ` +
          'so the members the mirror carries stand written nowhere',
      );
    }
    const members = readStringArray(memberText, 'members', snapshotName);
    if (members.length === 0) throw new Error(`${snapshotName}: members array is empty`);
    const upstreamExcludes = readStringArray(memberText, 'exclude', snapshotName);
    return {
      members: segmentRows(outsideShell(project, statedMember(members, upstreamExcludes)).map((entry) => `"${workspaceEntry(project, entry)}",`)),
      excludes: segmentRows([
        ...upstreamExcludes.filter((entry) => entry !== '.').map((entry) => `"${workspaceEntry(project, entry)}",`),
        ...excludedCratesOf(project).map((entry) => `"${workspaceEntry(project, entry)}",`),
      ]),
      data: null,
      dependencies: depended,
      patches: patched,
      profiles: profileTables(memberText),
      package: packageRows,
      attributes: byteFidelityRows(project),
    };
  }

  assertMechanismPairing(project);
  const memberDirectory = crateMemberEntry(project);
  const crateName = nameOf(crateCard ?? snapshotMemberText(project));
  const crateRole = 'This entry is the backend crate the extension mechanism hands in, never the shell a tree gives up: ';
  if (crateName === null) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} names no crate in the card the mirror carries at ${JSON.stringify(memberCard(project))}, ` +
        `so the member the mirror carries for it stands at ${JSON.stringify(memberDirectory)} and answers to no name the tree states. ` +
        crateRole +
        'a member the mirror cannot name is the shell as readily as it is the crate',
    );
  }
  const directory = shellDirectory(project);
  if (directory !== '' && (directory === memberDirectory || memberDirectory.startsWith(`${directory}/`))) {
    throw new Error(
      `[sync-absorbed-members] the crate ${project.id} hands in stands at ${JSON.stringify(memberDirectory)}, and the directory ` +
        `${JSON.stringify(directory)} the tree gives its shell up with stands there too, so the member the mirror carries ` +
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
  return {
    members: segmentRows([`"${mirrorMember(project, memberDirectory)}",`]),
    excludes: segmentRows([]),
    data: null,
    dependencies: depended,
    patches: patched,
    profiles: profileTables(memberText),
    package: packageRows,
    packageKeys,
    attributes: byteFidelityRows(project),
  };
}

function liveCardText(project) {
  const where = crateCardOf(project);
  const held = snapshotSections(project).get(where)?.text ?? '';
  if (held === '') {
    throw new Error(
      `[sync-absorbed-members] ${settleRoot(project)} carries no ${where}, so the crate the member stands on ` +
        'states neither its dependencies nor the edges it patches',
    );
  }
  return held;
}

/// The tables a tree's own card keeps for the workspace that card heads: a dependency table of that card is read by every member
/// of that workspace, and the root these members are laid in is the root card, whose one table every member reaches through
/// `workspace = true`. A table a cargo-workspace tree states on its own card therefore leaves with the workspace the root
/// resolves, and the rows of it the root does not state are the rows the root states for the crates standing under that tree.
function treeTableKeptOff(project) {
  return mechanism(project) === 'cargo-workspace';
}

/// The card of a tree with the tables the root resolves standing off it: the member cards of that tree read one table of the root
/// through `workspace = true`, so every dependency table of the tree's own card leaves with the one table the root resolves, and
/// the rows of it the root does not state are the rows the root states for the crates that tree stands alone in.
function treeTablesResolved(text) {
  const lines = treeLines(text).map(CARD_LINE);
  return treeWithout(lines, treeTableHeads(lines).filter((table) => TREE_EDGE_TABLE.test(table.head)).map((table) => table.at)).join('\n');
}

/// The card of a tree with every `path` row its own card states written at the place that row resolves to from the root: the
/// tree states those rows against the card it stands at, and every member of that tree reads a row against it, so a row written
/// there and a row written from the root name one place.
function memberEdgesText(project, commands, memberText, crateCard) {
  if (commands) return treeRowsResolved(project, treeTablesResolved(memberText));
  if (!/^[ \t]*\[patch\.crates-io\]/m.test(memberText)) return treeRowsResolved(project, treeTablesResolved(crateCard));
  if (!/^[ \t]*\[patch\.crates-io\]/m.test(crateCard)) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} writes \`[patch.crates-io]\` on the card at its root and the crate its member stands ` +
        `on at ${JSON.stringify(crateCardOf(project))} writes none, so the edges stand on a card the root does not adopt`,
    );
  }
  return treeRowsResolved(project, treeTablesResolved(memberText));
}

function treeCards(projects) {
  const cards = new Map();
  for (const project of projects) {
    for (const [where, section] of snapshotSections(project)) {
      if (!['package.json', TREE_MANIFEST].includes(where.split('/').pop())) continue;
      cards.set(`${project.id}\u0000${where}`, { project, where, text: section.text });
    }
  }
  return cards;
}

function treeLines(text) {
  if ((text.match(/\n/g) ?? []).length < (text.match(/\r/g) ?? []).length) return text.split(/(?<=\r)/);
  return text.split(/(?<=\n)/);
}

/// A card a tree hands the mirror is the card that tree states, and a table header or a key of it is read by TOML the same
/// whether it is bracketed in quotes or bare: a bare header a key of this workspace reads stands unquoted, and a key a tree
/// writes between quotes is written as the bare key it is. A feature name is a string a list holds and no key, so it keeps its
/// quotes.
function unquotedTree(text) {
  return text.split('\n').map((line) => {
    const header = /^\s*\[\s*"([A-Za-z0-9_.-]+)"\s*\]\s*$/u.exec(line);
    if (header !== null) return `[${header[1]}]`;
    const row = /^(\s*)"([A-Za-z0-9_-]+)"(\s*=\s*)(.*)$/u.exec(line);
    return row === null ? line : `${row[1]}${row[2]}${row[3]}${row[4]}`;
  }).join('\n');
}

function treeCard(text, series = null) {
  const held = treeLines(unquotedTree(series === null ? text : memberVersionCard(text, series)))
    .filter((line) => !LICENCE_KEYS.has(rowKey(CARD_LINE(line))));
  const reached = treeReached(held);
  const idle = treeTableHeads(held)
    .filter((table) => TREE_EDGE_TABLE.test(table.head) && treeNothingReached(table, reached))
    .map((table) => table.at);
  return treeWithout(held, idle).join('');
}

function rowKey(stated) {
  const assigned = stated.match(/^\s*(?:"([^"]*)"|'([^']*)'|([A-Za-z0-9_-]+))\s*=/);
  return assigned === null ? null : assigned[1] ?? assigned[2] ?? assigned[3];
}

function treeRows(lines, at) {
  const rows = [];
  for (let below = at + 1; below < lines.length && !CARD_SECTION.test(CARD_LINE(lines[below])); below += 1) {
    rows.push(CARD_LINE(lines[below]));
  }
  return rows;
}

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

function treeTableHeads(lines) {
  const tables = [];
  for (let at = 0; at < lines.length; at += 1) {
    const stated = CARD_LINE(lines[at]).trim();
    if (!CARD_SECTION.test(stated)) continue;
    tables.push({ head: lineHead(stated), at, rows: treeRows(lines, at) });
  }
  return tables;
}

function lineHead(stated) {
  const named = CARD_TABLE.exec(stated);
  return (named === null ? stated : named[1]).trim();
}

/// The card a tree states its members in, where the tree stands below the card the workspace is resolved on: that card is the place
/// a member row and a `path` row of the tree are both counted from, and a tree whose root declares no `[workspace]` stands below no
/// root and counts from its own card.
function rootBelow(project) {
  const root = snapshotSections(project).get(TREE_MANIFEST);
  return treeMember(project.root) !== '' && root !== undefined && snapshotDeclaresWorkspaceText(root.text) ? root.text : '';
}

/// The rows of one `members` or `exclude` array a card states, read as TOML reads them: a row stands between the bracket the array
/// opens on and the one it closes on, and the one it closes on is the one the bracket opened there closes on, since a marker a
/// segment carries states brackets of its own and a line a card writes as its whole body is the line the two brackets stand on.
function arrayRows(text, key) {
  const lines = contentLines(text);
  const open = lines.findIndex((line) => new RegExp(`^\\s*${key}\\s*=\\s*\\[`, 'u').test(line));
  if (open < 0) return [];
  const opened = lines[open].indexOf('[');
  const shut = closingOf([lines[open].slice(opened), ...lines.slice(open + 1)], 0, lines.length);
  return lines.slice(open + 1, open + shut + 1).map((line) => line.split(']')[0]);
}

/// The place one quoted row of a member list names, and `null` for a row that names none.
function quotedRow(row) {
  return row.trim().match(/^"([^"]+)"\s*,?$/u)?.[1] ?? null;
}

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

function oneSeriesCard(where, text) {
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
  return named.length === 0 ? text : lines.filter((line) => !named.includes(line)).join('');
}

function memberVersionCard(text, series) {
  if (series === null) return text;
  return treeLines(text)
    .map((line) => {
      const held = CARD_LINE(line);
      const stated = held.match(/^(\s*)version\.workspace\s*=\s*true(\s*)$/);
      if (stated === null) return line;
      return `${stated[1]}${fieldRow(new Map([['version', series]]))}${stated[2]}${line.slice(held.length)}`;
    })
    .join('');
}

function memberSeries(project, where) {
  const directory = where.split('/').slice(0, -1).join('/');
  const table = snapshotSections(project).get(crateCardOf(project));
  if (table === undefined) return null;
  const lines = table.text.split(/\r?\n/);
  const at = lines.findIndex((line) => line.startsWith(`"${directory}"`));
  const row = at < 0 ? lines : [lines[at], lines.slice(at).find((line) => line.trimEnd().endsWith('}')) ?? ''];
  return row.join(' ').match(/version\s*=\s*"([^"]+)"/)?.[1] ?? packageRow(lines).match(/version\s*=\s*"([^"]+)"/)?.[1] ?? null;
}

function packageRow(lines) {
  const open = lines.findIndex((line) => line.trim() === '[workspace.package]');
  if (open < 0) return '';
  const end = lines.findIndex((line, index) => index > open && line.trim().startsWith('['));
  return lines.slice(open + 1, end < 0 ? lines.length : end).join(' ');
}

/// A card row that states `license-file` is a file below the tree the row stands in rather than a value the root carries, and
/// `license-file` stands beside `license` in no table: the row leaves the card and the file itself is not a root declaration,
/// so the `license` the root states is the one every member reads.
function cardFieldsWithoutLicenceFile(text) {
  return text.split(/(?<=\n)/u).filter((line) => !/^\s*license-file(?:\.workspace)?\s*=/u.test(line)).join('');
}

function writtenCard(project, where, held) {
  const at = join(mirrorRoot(project), ...where.split('/').filter((part) => part !== '' && part !== '.'));
  if (where === TREE_MANIFEST && treeTableKeptOff(project)) return writeTreeRoot(project, at);
  const stated = treeCard(held.text, memberSeries(project, where));
  const card = cardFieldsWithoutLicenceFile(stated);
  return oneSeriesCard(
    where,
    at.split(/[\\/]/).join('/').endsWith(nativeOnlyCards()[0])
      ? cardEdgesOff(at, card, NATIVE_ONLY_EDGES.map((edge) => [treeEdgeName(edge), edge]))
      : card,
  );
}

/// The card of a tree's root with every `path` row of it written at the place that row resolves to from the root. The card the
/// mirror settled this round stands where the strip laid it, and this reads that one: the root card leaves with the tables the
/// root resolves, so its own reading stands beside no row it already wrote.
function writeTreeRoot(project, at) {
  const settled = join(settleRoot(project), TREE_MANIFEST);
  if (!existsSync(settled)) {
    throw new Error(`[sync-absorbed-members] ${settled} stands nowhere, and the card the tree hands the mirror is read from it`);
  }
  const text = leftCratesOff(project, readFileSync(settled, 'utf8'));
  writeFileSync(at, `${treeCard(treeRowsResolved(project, treeTablesResolved(text)))}\n`, 'utf8');
  return at;
}

function writeSnapshotCards() {
  const projects = compiledProjects();
  const unplaced = [];
  for (const { project, where } of treeCards(projects).values()) {
    if (!takeCards(project).has(where)) unplaced.push(`${project.id}\u0000${where}`);
  }
  if (unplaced.length !== 0) {
    throw new Error(
      `[sync-absorbed-members] ${unplaced.length} card(s) the mirror lists stand at no place the take lands them: ` +
        `${unplaced.map((key) => key.split('\u0000')[1]).join(', ')}, and the take is where a tree states every card it carries`,
    );
  }
  const stated = treeCards(projects);
  let written = 0;
  const backend = backendDirectories(projects);
  for (const { project, where, text } of stated.values()) {
    const place = join(mirrorRoot(project), ...where.split('/').filter((part) => part !== '' && part !== '.'));
    const there = existsSync(place) ? readFileSync(place, 'utf8') : null;
    const held = writtenCard(project, where, { text, there });
    if (there !== held && existsSync(place)) {
      mkdirSync(dirname(place), { recursive: true });
      writeFileSync(place, held, 'utf8');
      written += 1;
    }
    const backendDirectory = backend.get(where);
    if (backendDirectory !== undefined) {
      const at = join(dirname(place), backendDirectory, TREE_MANIFEST);
      if (!existsSync(at) || readFileSync(at, 'utf8') !== held) {
        mkdirSync(dirname(at), { recursive: true });
        writeFileSync(at, held, 'utf8');
        written += 1;
      }
    }
  }
  for (const { project } of stated.values()) pruneVendor(project);
  assertListedCards(ROOT_MANIFEST);
  return { cards: stated.size, written };
}

/// The directory one member card states its sources at, keyed by the place that card stands at: a member the root lists is a
/// card at the place the workspace reads it, and a crate whose sources the tree keeps one directory below hands the same card
/// in there, so that card stands at both places and the crate is read at the directory its sources stand in.
function backendDirectories(projects) {
  const held = new Map();
  for (const project of projects) {
    const directory = crateDirectoryPath(project);
    if (directory === '') continue;
    const where = `${project.id}/${snapshotMemberOf(project)}`;
    if (crateCardOf(project) !== TREE_MANIFEST) continue;
    held.set(where, directory);
  }
  return held;
}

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

/// Every member the card cargo resolves this workspace from lists answers a card of the mirror it stands at: the rows are read
/// off the card the merge writes, which is the one card a later step reads the members from, so a member no such card answers is
/// caught by the card cargo is handed rather than by a copy of it written somewhere else.
function assertListedCards(cardPath) {
  const host = readStringArray(readFileSync(cardPath, 'utf8'), 'members', cardPath);
  for (const project of compiledProjects()) {
    const under = mirrorMember(project, '').split('/').filter((part) => part !== '' && part !== '.');
    for (const entry of host) {
      const parts = entry.split('/').filter((part) => part !== '' && part !== '.');
      if (under.some((part, at) => parts[at] !== part)) continue;
      const at = parts.slice(under.length).join('/');
      if (existsSync(join(mirrorRoot(project), ...at.split('/').filter((part) => part !== ''), TREE_MANIFEST))) continue;
      throw new Error(
        `[sync-absorbed-members] ${cardPath} lists ${JSON.stringify(entry)} as a member, and the mirror of ${project.id} ` +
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
  const declared = compiledProjects();
  const landed = writeSnapshotCards();
  const stale = [];
  const expected = [];
  for (const project of declared) {
    const sourceName = `${project.id}/${snapshotMemberOf(project)}`;
    const settledHere = mirrorRoot(project);
    const written = snapshotMemberText(project);
    const projectStale = staleSnapshotEntries(project, written, sourceName);
    const memberText = prunedSnapshot(written, projectStale, sourceName);
    stale.push(...projectStale);
    if (!existsSync(settledHere) && !quiet) {
      console.log(`[sync-absorbed-members] ${settledHere} stands nowhere; the mirror is where the take lands the tree and the card is read there`);
    }
    expected.push({ project, segments: buildExpectedSegments(project, memberText) });
  }

  const profiles = buildProfileLines(expected.map(({ project, segments }) => ({
    project,
    blocks: segments.profiles ?? [],
  })));

  const hostText = readFileSync(ROOT_SEED, 'utf8');
  const data = buildDependencyLines(expected.map(({ project, segments }) => ({
    snapshotName: `${project.id}/${crateCardOf(project)}`,
    entries: segments.dependencies ?? [],
  })), hostStatedKeys(hostText));
  const packageRows = packageDataLines(expected, hostText);
  const owned = ownDependencyLines(data);
  const held = expected.map(({ segments }) => segments);
  const once = {
    'seam members': [
      '# This repository\'s own seam crates. They take in no absorbed tree, so they are',
      '# written once here and named after no tree.',
      ...OWN_CRATES.map((entry) => `"${entry}",`),
    ],
    'seam excludes': null,
    'own workspace data': owned.blocks.length === 0
      ? null
      : [...owned.blocks.flatMap(([comment, ...keys]) => [comment, ...keys.map((key) => renderDependency(key, owned.built.get(key))[0])]), ...owned.foot],
    'absorbed excludes': held.flatMap((segments) => segments.excludes ?? []),
    'absorbed package data': packageRows,
    'absorbed profiles': profiles,
  };
  const singleSeries = oneSeriesEdges(expected.map(({ project, segments }) => ({
    snapshotName: `${project.id}/${crateCardOf(project)}`,
    rows: segments.patches,
  })), hostText);
  const hostAttributes = readFileSync(HOST_ATTRIBUTES, 'utf8');
  const written = new Map();
  for (const { region, holder, body } of REGIONS.flatMap((region) => (region.holder === 'tree'
    ? expected.map(({ project, segments }) => {
      const answersOneSeries = region.key === 'absorbed patches'
        && [...singleSeries.values()].some((held) => held.from === `${project.id}/${crateCardOf(project)}`);
      return {
        region,
        holder: mirrorMember(project, ''),
        body: answersOneSeries ? null : {
          'absorbed members': segments.members,
          'absorbed excludes': segments.excludes,
          'absorbed workspace data': [...dataNote(), ...renderDependencyRows(data)],
          'absorbed patches': segments.patches,
          'absorbed byte fidelity': segments.attributes,
        }[region.key],
      };
    })
    : [{
      region,
      holder: '',
      body: region.key === 'absorbed patches'
        ? [...singleSeries.values()].flatMap((held) => held.lines)
        : once[region.key],
    }]))) {
    const at = `${region.key}\u0000${holder}`;
    if (written.has(at)) {
      throw new Error(`host manifest: ${region.key} under ${JSON.stringify(holder)} is written twice, and one region writes once`);
    }
    written.set(at, {
      key: region.key,
      file: region.file,
      table: region.table,
      array: region.array,
      holder,
      marker: markers(holder, region.key),
      body: Array.isArray(body) ? body : null,
      endsAtTable: region.endsAtTable,
    });
  }
  const roots = declared.map((project) => mirrorMember(project, ''));
  const rows = writeRegions(hostText, hostAttributes, [...written.values()], roots);
  const attributes = rows.attributes.join('\n');
  if (attributes !== hostAttributes) writeFileSync(HOST_ATTRIBUTES, attributes, 'utf8');
  writeFileSync(ROOT_MANIFEST, rows.manifest.join('\n'), 'utf8');
  if (!quiet) {
    console.log(`[sync-absorbed-members] wrote the mirror card; ${landed.cards} member card(s) stand as their trees state them`);
  }
  return { cards: landed, stale };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--help')) {
    const header = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    const block = header.indexOf('/**');
    console.log(block === -1 ? 'sync-absorbed-members: no header block' : header.slice(block, header.indexOf('*/', block) + 2));
  } else {
    const face = join(__dirname, 'sync-absorbed-frontend.mjs');
    import(pathToFileURL(face).href)
      .then((held) => syncAbsorbedMembers({ frontend: held.syncAbsorbedFrontend }))
      .catch((error) => {
        process.stderr.write(`[sync-absorbed-members] ${error.message}\n`);
        process.exit(1);
      });
  }
}
