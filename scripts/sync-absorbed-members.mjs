#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentOf, lineTerminator, readStringArray, splitLines, tableEntries } from './toml-lines.mjs';
import { OWN_CRATES, OWN_DEPENDENCIES } from './own-crates.mjs';
import {
  EXCLUDED,
  MEMBER,
  TREE_MANIFEST,
  TREE_PACKAGE_MANIFEST,
  UNLISTED,
  absorbedProjects,
  assertMechanismPairing,
  crateCardOf,
  crateDirectoryPath,
  frontendRoots,
  mechanism,
  mirrorMember,
  packageDirectory,
  productFace,
  settleKeys,
  settleRoot,
  snapshotMemberText,
  snapshotSections,
  strippedAbsence,
} from './absorbed-sources.mjs';
import { cardWithoutTestTables } from './sync-absorbed-frontend.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOST_ROOT = resolve(__dirname, '..');
const HOST_MANIFEST = join(HOST_ROOT, 'Cargo.toml');
const HOST_ATTRIBUTES = join(HOST_ROOT, '.gitattributes');
const LANDED_EDGES = join(__dirname, 'extended-dependencies.json');

const SENTINEL_PREFIX = '# [upstream-sync]';

function patchKey(line) {
  const match = contentOf(line).match(/^\s*([A-Za-z0-9_-]+)\s*=/);
  return match === null ? null : match[1];
}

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

function staleSnapshotEntries(project, snapshotText, sourceName) {
  const stale = [];
  if (!snapshotDeclaresWorkspaceText(snapshotText)) return stale;
  const tree = new Set(settleKeys(project).filter((where) => where.split('/').pop() === TREE_MANIFEST)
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
  return [project.root, crateDirectoryPath(project)].filter((segment) => segment !== '').join('/');
}

function crateMemberEntry(project) {
  return [crateBase(project), ...crateCardOf(project).split('/')].join('/');
}

function entryReachesShell(project) {
  const fronts = frontendRoots(project).map((root) => (root === '.' ? project.root : `${project.root}/${root}`));
  for (const entry of [...crateTargets(project), ...crateWithheldTargets(project)]) {
    for (const front of fronts) {
      if (entry === front || entry.startsWith(`${front}/`)) return true;
    }
  }
  return false;
}

function crateTargets(project) {
  return statedTargets(project, snapshotMemberText(project));
}

function crateWithheldTargets(project) {
  const card = project.sync?.crateCard;
  if (card === undefined) return [];
  const real = snapshotSections(project).get(card);
  return real === undefined ? [] : statedTargets(project, real.text);
}

function statedTargets(project, cardText) {
  const root = project.root;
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

function withContinuation(entry) {
  if (entry.lines.length <= 1) return entry;
  const [first, ...rest] = entry.lines;
  const stated = first.match(/^(\s*)([A-Za-z0-9_-]+)\s*=\s*([\s\S]*)$/);
  const head = stated === null ? entry.value : stated[3].trim();
  const tail = rest.map((line) => contentOf(line).trim()).join('\n');
  const value = `${head}\n${tail}`;
  return { ...entry, value, lines: [`${stated === null ? entry.key : stated[2]} = ${value.replace(/\s*\n\s*/g, ' ')}`] };
}

function ownDependencyEntries(absorbedText, hostOwn, snapshotName) {
  const declared = /^[ \t]*\[workspace\.dependencies\]/m.test(absorbedText)
    ? tableEntries(absorbedText, 'workspace.dependencies').map(withContinuation).filter((entry) => !hostOwn.has(entry.key))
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
      ...reached.map((entry) => ({ ...entry, ...dependencyValue(entry), origin: 'workspace' })),
      ...directDependencyEntries().map((entry) => ({ ...entry, origin: 'card' })),
    ],
    hostOwn,
  };
}

const DEPENDENCY_TABLES = /^\[(dependencies|build-dependencies)\]$/;

function directDependencyEntries() {
  const entries = [];
  for (const project of absorbedProjects()) {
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
          under = header !== null && DEPENDENCY_TABLES.test(`[${header[1].trim()}]`);
          continue;
        }
        if (!under) continue;
        const stated = line.match(/^(\s*)([A-Za-z0-9_-]+)\s*=\s*(.*)$/);
        if (stated === null) continue;
        const key = stated[2];
        const raw = stated[3].trim();
        if (/^\{[^}]*\bworkspace\s*=\s*true/.test(raw)) continue;
        if (/\boptional\s*=\s*true/.test(raw)) continue;
        const declared = dependencyValue({ value: raw });
        const landed = /\bgit\s*=/.test(declared.rest) ? landedGitEntry(key, declared, gitLanded.get(key), snapshotName) : declared;        if (landed.version === null) continue;
        if (standing === EXCLUDED && landedSeries(key) === null) continue;
        entries.push({
          key,
          indent: stated[1],
          value: raw,
          version: landed.version,
          rest: landed.rest,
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
  return { kind: 'opaque', version: null, rest: value };
}

function renderDependency(key, merged) {
  const { kind, version, rest, lines, rewritten } = merged;
  if (!rewritten) return lines;
  if (kind === 'bare') return [`${key} = "${version}"`];
  const parts = [`version = "${version}"`];
  if (rest !== '') parts.push(rest);
  return [`${key} = { ${parts.join(', ')} }`];
}

function renderDependencyRows(merged, yielded) {
  if (merged === null) return null;
  for (const [key, entry] of merged) {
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
  const table = JSON.parse(readFileSync(LANDED_EDGES, 'utf8'));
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
        rest: entry.rest,
        from: entry.from ?? snapshotName,
        standingNote: entry.standingNote ?? null,
        lines: entry.lines,
      };
      if (entry.origin === 'card') {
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
          ...(one === null ? {} : { version: one, rewritten: true }),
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

function statedMember(members, excludes) {
  const held = [...members].sort((one, other) => (one === '.' ? 1 : other === '.' ? -1 : 0));
  const excluded = new Set(excludes);
  return held.filter((entry) => !excluded.has(entry));
}

function outsideShell(project, entries) {
  const fronts = frontendRoots(project).map((root) => (root === '.' ? project.root : `${project.root}/${root}`));
  return entries.filter((entry) => {
    const at = `${project.root}/${entry === '.' ? '' : entry}`.replace(/\/+$/, '');
    return !fronts.some((front) => front === `${at}/src-tauri` || front.startsWith(`${at}/src-tauri/`));
  });
}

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
    const carried = outsideShell(project, statedMember(members, upstreamExcludes));
    const note = generatedNote(snapshotName);
    return {
      members: [...note, ...carried.map((entry) => `"${mirrorMember(project, entry)}",`)],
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
  const crateDirectory = crateDirectoryPath(project);
  const withheld = project.sync?.crateCard;
  const crateCardText = withheld === undefined
    ? memberText
    : snapshotSections(project).get(withheld)?.text;
  if (crateCardText === undefined) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} names \`sync.crateCard\` as ${JSON.stringify(withheld)}, and the snapshot states ` +
        `no segment for it: the member the mirror carries is read off that card`,
    );
  }
  const crateRoot = crateBase(project);
  const crateRole = 'This entry is the backend crate the extension mechanism hands in, never the shell the deshell step takes off: ';
  const crateName = project.sync?.backendPackage;
  const stripped = productFace(project).kind === 'none' ? null : project.sync?.crateCard;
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
        `reads, and the crate card at ${JSON.stringify(stripped)} still reaches the frontend at ` +
        `${JSON.stringify(project.root)}. ` +
        crateRole +
        'a card that reads the frontend once the shell has left is a card the deshell face does not cover',
    );
  }
  if (nameOf(crateCardText) !== crateName) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} declares \`sync.backendPackage\` as ${JSON.stringify(crateName)}, and the card ` +
        `this step reads it from is the one at ${JSON.stringify(withheld)}, which names itself ${JSON.stringify(nameOf(crateCardText))}: ` +
        'the member the mirror carries is not the crate the extension mechanism hands in',
    );
  }
  const note = generatedNote(snapshotName);
  return {
    members: [...note, `"${mirrorMember(project, crateMemberEntry(project).slice(project.root.length + 1))}",`],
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

function dependencyFields(text) {
  const fields = [];
  for (const part of splitFields(text)) {
    const stated = part.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*([\s\S]*)$/);
    if (stated !== null) fields.push([stated[1], stated[2].trim()]);
  }
  return fields;
}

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
  const features = packageName === null ? [] : landedFeatureNames(packageName);
  const series = packageName === null ? null : landedSeries(packageName);
  if (features.length === 0 && series === null) return null;
  const overlay = features.length === 0
    ? null
    : `features = [${features.map((name) => JSON.stringify(name)).join(', ')}]`;
  const kept = fields.filter(([field]) => field !== 'version' && field !== 'package' && field !== 'workspace');
  const beside = overlay === null
    ? kept
    : [...kept.filter(([field]) => field !== 'features'), ['features', overlay.slice('features = '.length)]];
  if (pinned === true) {
    const own = series ?? fields.find(([field]) => field === 'version')?.[1];
    return own === undefined ? null : `${indent}${key}${assign}{ ${[['version', own], ...beside].map(([field, held]) => `${field} = ${held}`).join(', ')} }`;
  }
  return `${indent}${key}${assign}{ workspace = true${beside.length === 0 ? '' : `, ${beside.map(([field, stated]) => `${field} = ${stated}`).join(', ')}` } }`;
}

const CARD_DEPENDENCY_TABLES = /^(dependencies|build-dependencies|dev-dependencies)$/;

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
  const landed = packageName === null ? null : landedSeries(packageName);
  if (landed === null) return null;
  const kept = fields.filter(([field]) => field !== 'version');
  return `${indent}${key}${assign}{ ${[['version', `"${landed}"`], ...kept].map(([field, held]) => `${field} = ${held}`).join(', ')} }`;
}

function cardStanding(at, root) {
  const project = absorbedProjects().find((entry) => at.startsWith(root(entry)));
  if (project === undefined) return MEMBER;
  const held = root(project);
  const sections = snapshotSections(project);
  const card = sections.get(TREE_MANIFEST);
  if (card === undefined) return MEMBER;
  const text = card.text;
  const directory = at.slice(held.length).split(/[\\/]/).slice(0, -1).join('/');
  const holds = (list) => list.some((entry) => directory === entry || directory.startsWith(`${entry}/`));
  if (holds(readStringArray(text, 'exclude', project.snapshotFile))) return EXCLUDED;
  return holds(readStringArray(text, 'members', project.snapshotFile)) ? MEMBER : UNLISTED;
}

function treeCards(projects, root) {
  const cards = new Map();
  for (const project of projects) {
    const keep = new Set(settleKeys(project));
    for (const [where, section] of snapshotSections(project)) {
      const name = where.split('/').pop();
      if (name !== TREE_PACKAGE_MANIFEST && name !== TREE_MANIFEST) continue;
      if (!keep.has(where)) continue;
      cards.set(join(root(project), ...where.split('/')), section.text);
    }
  }
  return cards;
}

function writeSnapshotCards({ check }, frontend) {
  const stated = treeCards(absorbedProjects(), settleRoot);
  const missing = new Map();
  for (const [at] of stated) {
    const root = absorbedProjects().map((project) => settleRoot(project)).find((held) => at.startsWith(held));
    if (root !== undefined && !existsSync(root)) missing.set(root, at);
  }
  if (missing.size !== 0 && !check) {
    console.log(
      `[sync-absorbed-members] ${missing.size} tree(s) stand unread (${[...missing.keys()].join(', ')}); the merge reads the ` +
        'snapshot the settle step wrote, and a card no snapshot carries stands nowhere',
    );
  }
  const differing = [];
  let written = 0;
  for (const [at, text] of stated) {
    const landed = landedCardText(text, cardStanding(at, settleRoot));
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

  const stale = [];
  const expected = [];
  let upstreamCount = 0;
  for (const project of declared) {
    const sourceName = project.snapshotFile;
    const settledHere = settleRoot(project);
    const written = snapshotMemberText(project);
    const projectStale = staleSnapshotEntries(project, written, sourceName);
    const memberText = prunedSnapshot(written, projectStale, sourceName);
    stale.push(...projectStale);
    if (!existsSync(settledHere) && !quiet) {
      console.log(`[sync-absorbed-members] ${settledHere} stands nowhere; the merge reads the snapshot the settle step writes`);
    }
    const segments = buildExpectedSegments(project, memberText);
    expected.push({ project, segments });
    upstreamCount += segments.upstreamCount;
  }

  const noted = (lines) => (lines ?? []).filter((line) => typeof line === 'string' && !line.startsWith('#')).length;

  const profiles = buildProfileLines(expected.map(({ project, segments }) => ({
    snapshotName: project.snapshotFile,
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
  const hostAttributesText = readFileSync(HOST_ATTRIBUTES, 'utf8');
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
