#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entriesOfTables, contentOf, lineTerminator, lineText, readJsonText, splitLines, tableEntries, tableHead, tableLines, textLines } from './toml-lines.mjs';
import { SEAM_CRATES, SEAM_HOST } from './own-crates.mjs';
import { REPOSITORY_ROOT, targetDir } from './target-dir.mjs';
import {
  DECLARATION_PATH,
  EXCLUDED_CRATES,
  EXCLUDED_FROM_VENDOR,
  NATIVE_ONLY_EDGES,
  SERIES_HOME,
  TREE_MANIFEST,
  absorbedProjects,
  assertMechanismPairing,
  cardBase,
  cardPath,
  carriedPatchEdges,
  carriedRootRows,
  crateCardOf,
  crateDirectoryPath,
  crateMemberEntry,
  compiledProjects,
  directoryOf,
  featureNames,
  frontendRoots,
  independentCrateRoots,
  mechanism,
  memberCard,
  mirrorCards,
  mirrorRoot,
  mirrorTomlCards,
  nativeOnlyCards,
  patchedCrateEdges,
  rootCardPath,
  rootDependencyKeys,
  rootEdgeOf,
  seriesHome,
  shellDirectory,
  snapshotMemberOf,
  snapshotSections,
  stripManifest,
  treeFile,
  treeMember,
  workspaceEntry,
  workspaceRow,
} from './absorbed-sources.mjs';

const HOST_ROOT_FILES = ['rust-toolchain.toml', '.npmrc'];

const LANDED_EDGES = join(REPOSITORY_ROOT, 'scripts', 'extended-dependencies.json');

const SNAPSHOT_MARKER = '# >>> lvpa-snapshot';

let memberCache = null;

const ATTRIBUTES_SENTINEL = '# [upstream-sync]';

const COMMENTED = '//lvpa-commented//';

const LEFT_BY_TAKE = 'leaves this take, and the tree states no edge onto it';

const ATTRIBUTES_HOME = '.gitattributes';

const HOST_ATTRIBUTES = join(REPOSITORY_ROOT, ATTRIBUTES_HOME);

const VENDOR_DIRECTORY = 'vendor';

const LANDED_FACES = ['series'];

const DEPENDENCIES_TABLE = 'workspace.dependencies';

const DEMANDED_TABLE = /^(?:target\..+\.)?(?:dev-|build-)?dependencies$/;

const GIT_FIELDS = ['git', 'rev', 'tag', 'branch', 'registry'];

const CARD_HEADER = /^\[{1,2}([A-Za-z0-9_.-]+)\]{1,2}\s*$/;

const CARD_SECTION = /^\s*\[/;

const CARD_TABLE = /^\[{1,2}\s*([^[\]]+?)\s*\]{1,2}$/;const TREE_EDGE = /^([\w-]+)\s*=\s*(.+)$/;

const TREE_EDGE_TABLE = /^(?:target\..+\.)?(?:dev-|build-)?dependencies$/;

const TAKEN_CARD = `${ATTRIBUTES_SENTINEL} tables the root card holds in place of the tree's`;

const CARD_LINE = (line) => line.replace(/\r?\n$/, '');

const PROFILE_ORDER = ['opt-level', 'debug', 'strip', 'debug-assertions', 'overflow-checks', 'lto', 'panic', 'incremental', 'codegen-units', 'rpath'];

const LICENCE_KEYS = new Set(['license', 'license-file']);

function contentLines(text) {
  return splitLines(text).map(contentOf);
}

function readJson(at) {
  try {
    return readJsonText(readFileSync(at, 'utf8'), at);
  } catch (error) {
    throw new Error(`[sync-absorbed-members] ${at} does not read as JSON (${error.message})`);
  }
}

export const CARD_ROW = /^(\s*)((?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)(?:\.(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+))*)\s*=\s*(.*)$/;


const bareKeyOf = (part) => part.match(/^"(.*)"$/)?.[1] ?? part.match(/^'(.*)'$/)?.[1] ?? part;

const uncommented = (line) => {
  let quote = null;
  for (let at = 0; at < line.length; at += 1) {
    const character = line[at];
    if (quote !== null) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === '#') return line.slice(0, at);
  }
  return line;
};

const rowKey = (line) => {
  const assigned = line.match(/^\s*(?:"([^"]*)"|'([^']*)'|([A-Za-z0-9_-]+))\s*=/);
  return assigned === null ? null : assigned[1] ?? assigned[2] ?? assigned[3];
};

const dottedKey = (rowed) => rowed.match(CARD_ROW)[2].split('.').map(bareKeyOf).pop();

const opensSpan = (rowed) => {
  const stated = uncommented(rowed.match(CARD_ROW)[3]);
  return /^\s*[{[(]/u.test(stated) && closingBrace(stated) === -1;
};

function listRows(lines, from) {
  const holds = [];
  let quote = null;
  for (let at = from; at < lines.length; at += 1) {
    const rowed = lines[at];
    const text = uncommented(rowed);
    const stated = at === from ? text.slice(text.search(/[=]/u) + 1) : text;
    for (let to = 0; to < stated.length; to += 1) {
      const character = stated[to];
      if (quote !== null) {
        if (character === quote) quote = null;
        continue;
      }
      if (character === '"' || character === "'") {
        quote = character;
        continue;
      }
      const bracket = bracketAt(character, quote);
      if (bracket === null) continue;
      if (OPENED_BY.has(bracket)) {
        if (closesUnder(holds, bracket)) holds.pop();
      } else {
        holds.push(bracket);
      }
      if (holds.length !== 0) continue;
      const spans = lines.slice(from, at + 1);
      if (at !== from) spans[spans.length - 1] += stated.slice(to + 1);
      return { opening: lines[from], spans, entries: spans.slice(1, -1), after: at + 1 };
    }
  }
  throw new Error(`root card: the value \`${dottedKey(lines[from])}\` states leaves no bracket closing on any line below it`);
}

function statedRows(lines) {
  const held = new Map();
  for (let at = 0; at < lines.length; at += 1) {
    const rowed = lines[at];
    if (!CARD_ROW.test(rowed)) continue;
    const key = dottedKey(rowed);
    const first = held.get(key);
    if (first !== undefined) {
      const duplicate = `root card: \`${key}\` stands in one table twice, in \`${first.rows[0].trim()}\` and \`${rowed.trim()}\`, and this step writes one key once in the table it stands in`;
      throw new Error(duplicate);
    }
    if (!opensSpan(rowed)) {
      held.set(key, { key, form: 'value', rows: [rowed] });
      continue;
    }
    const list = listRows(lines, at);
    held.set(key, rowed.match(CARD_ROW)[3].trim().startsWith('[')
      ? { key, form: 'list', rows: list.entries, opening: list.opening }
      : { key, form: 'value', rows: list.spans, opening: list.opening });
    at = list.after - 1;
  }
  return held;
}

const entriesOf = (held, parts) => [held, ...parts].flatMap((row) => row.rows).filter((entry, at, all) => all.indexOf(entry) === at);

const listRow = (opening, entries) => [opening, ...entries, ']'];

function tableRows(lines, parts) {
  const filled = filledLines(lines, parts);
  const stated = statedRows(filled);
  const written = new Map();
  for (const part of parts) {
    for (const row of statedRows(part).values()) {
      written.set(row.key, [...(written.get(row.key) ?? []), row]);
    }
  }
  const rows = [...stated].flatMap(([key, held]) => {
    const opened = written.get(key) ?? [];
    if (held.form === 'value') return held.rows;
    const kept = entriesOf({ rows: held.rows }, opened);
    return kept.length === 0 ? [held.opening, ']'] : listRow(held.opening, kept);
  });
  for (const [key, opened] of written) {
    if (stated.has(key)) continue;
    rows.push(...(opened.length === 1 && opened[0].form === 'value' ? opened[0].rows : listRow(opened[0].opening, entriesOf({ rows: [] }, opened))));
  }
  let inSpan = false;
  for (const row of filled) {
    if (CARD_ROW.test(row)) {
      inSpan = opensSpan(row);
      continue;
    }
    if (inSpan) {
      inSpan = !/^\s*[\])}]\s*$/u.test(row);
      continue;
    }
    rows.push(row);
  }
  return rows;
}

function filledLines(lines, pieces) {
  const rows = pieces.flatMap((part) => part.rows);
  const filled = [];
  for (const line of lines) {
    const key = line.match(CARD_ROW);
    if (key !== null && rows.some((row) => row.trim() === line.trim())) continue;
    filled.push(line);
  }
  return [...filled, ...rows];
}

export function patchKey(line) {
  const match = contentOf(line).match(/^\s*([A-Za-z0-9_-]+)\s*=/);
  return match === null ? null : match[1];
}

export function patchTableRows(absorbedText, project) {
  const rows = [];
  let under = false;
  for (const line of contentLines(absorbedText)) {
    if (line.trim().startsWith('[')) {
      under = line.trim() === '[patch.crates-io]';
      continue;
    }
    if (!under) continue;
    if (line.startsWith(SNAPSHOT_MARKER)) break;
    rows.push(landedRow(line, project));
  }
  return rows;
}

function landedRow(line, project) {
  const stated = PATH_ROW.exec(line);
  if (stated === null || project === undefined) return line;
  return line.replace(stated[0], `path = ${JSON.stringify(landedPlace(project, stated[1]))}`);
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

export function dependencyLines(absorbed) {
  return oneSeries([
    ...dataNote(),
    ...absorbed,
  ]);
}

function unmatchedKeys(rows, keys) {
  const stated = new Set(rows.flatMap((row) => {
    const named = row.match(CARD_ROW);
    return named === null ? [] : [bareKeyOf(named[2].split('.').pop())];
  }));
  return keys.filter((key) => !stated.has(key));
}

function rootSeries(project, key) {
  const stated = readFileSync(join(mirrorRoot(project), TREE_MANIFEST), 'utf8').split(/\r?\n/u)
    .map((line) => line.match(new RegExp(`^\\s*${key}\\s*=\\s*(?:\\{\\s*)?version\\s*=\\s*"([^"]*)"`, 'u')))
    .find((held) => held !== null);
  if (stated === undefined) {
    throw new Error(
      `[sync-absorbed-members] ${key} is read off the table of ${project.id} by a member card, and that table states no series of it: ` +
        'a key here stands as the series the tree publishes, and a member reading it off a table that names none resolves nothing',
    );
  }
  return stated[1];
}

const SERIES = /^[~^]?(\d+)/u;

const EXACT_SERIES = /^=\s*(\d+)(?:\.|$)/u;

const RANGE = /^>=?\s*\d+(?:\.\d+)*\s*,\s*<=?\s*\d+(?:\.\d+)*\s*$/u;

function seriesOf(stated) {
  const carried = RANGE.test(stated) ? null : (SERIES.exec(stated) ?? EXACT_SERIES.exec(stated));
  return carried === null ? null : Number(carried[1]);
}

function statedVersion(row) {
  const at = row.indexOf('=');
  if (at === -1) return null;
  const held = tomlValue(row.slice(at + 1));
  return held.at === 'table' ? (held.fields.get('version') ?? null) : held;
}

function statedKey(row) {
  const at = row.indexOf('=');
  return at === -1 ? null : row.slice(0, at).trim();
}

function widened(stated, series, key) {
  const named = seriesOf(stated);
  if (named === null || named === series) return stated;
  throw new Error(
    `[sync-absorbed-members] \`${key}\` states ${JSON.stringify(stated)} in one tree and a series of ${series} in another, and one key is one ` +
      'series every inheriting crate reads',
  );
}

function seriesOfKeys(rows) {
  const gathered = new Map();
  for (const row of rows) {
    const version = statedVersion(row);
    const named = version === null || version.at !== 'string' ? null : seriesOf(version.text);
    if (named === null) continue;
    const key = statedKey(row);
    gathered.set(key, [...(gathered.get(key) ?? []), { row, stated: version.text, named }]);
  }
  const raised = new Map();
  for (const [key, entries] of gathered) {
    const series = entries.map(({ named }) => named).sort((one, other) => other - one)[0];
    for (const { row, stated } of entries) {
      const held = widened(stated, series, key);
      if (held !== stated) raised.set(row, `${key} = ${renderDependencyValue(produceTable([['version', produceString(held)]]))}`);
    }
  }
  return raised;
}

function oneSeries(rows) {
  const raised = seriesOfKeys(rows);
  const rank = (row) => {
    const stated = statedVersion(row);
    return raised.has(row) ? Number.MAX_SAFE_INTEGER : stated === null || stated.at !== 'string' ? -1 : (seriesOf(stated.text) ?? -1);
  };
  const first = new Map();
  for (const row of rows) {
    const key = statedKey(row);
    const held = first.get(key);
    if (key !== null && (held === undefined || rank(row) > rank(held))) first.set(key, row);
  }
  return rows.flatMap((row) => {
    const key = statedKey(row);
    return key !== null && first.get(key) !== row ? [] : [raised.get(row) ?? row];
  });
}

function memberLines(absorbed) {
  return [
    '# The members below stand here as one list: the trees list their own and this repository lists the crates it keeps beside them.',
    'members = [',
    ...new Set(absorbed),
    ']',
  ];
}

function patchLines(absorbed, edges) {
  const stated = new Set();
  const unique = absorbed.filter((row) => {
    const key = patchKey(row);
    if (key === null || stated.has(key)) return false;
    stated.add(key);
    return true;
  });
  return [...unique, ...edges.filter((row) => !stated.has(patchKey(row)))];
}

function workspaceExcludesOf(project, entries) {
  return entries.filter((entry) => entry !== '.').map((entry) => `"${workspaceEntry(project, entry)}",`);
}

const EXCLUDE_ROW = /^\s*"([^"]*)"\s*,?\s*$/u;

function statedExcludeRows(text, written) {
  const lines = textLines(text);
  const open = lines.findIndex((line) => /^\s*exclude\s*=\s*\[/u.test(line));
  if (open === -1) return written;
  const rows = [];
  for (const line of lines.slice(open + 1)) {
    if (/^\s*\]/u.test(line)) break;
    const named = EXCLUDE_ROW.exec(line);
    if (named === null) {
      rows.push(line);
      continue;
    }
    const held = written.find((row) => relocatesTo(row, named[1]));
    if (held === undefined) {
      throw new Error(
        `[sync-absorbed-members] the tree card excludes ${JSON.stringify(named[1])}, and no row of the root card states where that ` +
          'path stands under this repository: an exclude row the root card keeps unrooted names a directory the workspace does not hold',
      );
    }
    rows.push(held);
  }
  return rows;
}

function relocatesTo(row, entry) {
  const stated = EXCLUDE_ROW.exec(row);
  if (stated === null) return false;
  const named = stated[1].split('/').filter((part) => part !== '' && part !== '.');
  const wanted = entry.split('/').filter((part) => part !== '' && part !== '.');
  return wanted.length <= named.length && named.slice(named.length - wanted.length).join('/') === wanted.join('/');
}

function workspaceExcludes(expected) {
  const rows = expected.flatMap(({ segments }) => segments.excludes ?? []);
  if (rows.length === 0) return [];
  const members = new Set();
  const kept = [];
  for (const row of rows) {
    if (row.trim() === '' || row.trim().startsWith('#')) {
      kept.push(row);
      continue;
    }
    if (members.has(row)) continue;
    members.add(row);
    kept.push(row);
  }
  return ['exclude = [', ...kept, ']'];
}

function profileParts(profiles) {
  const parts = [];
  for (const line of profiles ?? []) {
    if (CARD_SECTION.test(line)) parts.push({ at: lineHead(line), rows: [] });
    else if (parts.length !== 0) parts[parts.length - 1].rows.push(line);
  }
  return parts;
}

function cardLiteral(stated) {
  return stated.match(/^(\s*)((?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)(?:\.(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+))*)\s*=\s*(.*)$/);
}

function sectionTag(stated) {
  const assigned = cardLiteral(stated);
  if (assigned === null) return null;
  const named = assigned[2].split('.').slice(0, -1).map((part) => part.match(/^"(.*)"$/)?.[1] ?? part.match(/^'(.*)'$/)?.[1] ?? part).join('.');
  return named === '' ? null : named;
}

function cardLine(line, head) {
  const stated = CARD_LINE(line).replace(/\r/g, '');
  if (CARD_TABLE.test(stated)) return { head: lineHead(stated), stated };
  const tagged = stated.trim().startsWith('#') ? null : sectionTag(stated);
  return { head: tagged ?? head, stated };
}

function cardSections(lines) {
  const sections = new Map([['', []]]);
  let head = '';
  for (const line of lines) {
    const read = cardLine(line, head);
    if (!sections.has(read.head)) sections.set(read.head, []);
    sections.get(read.head).push(read.stated);
    head = read.head;
  }
  return sections;
}

const TAKEN_DECLARATION = /^[ \t]*\[(?:workspace\.|profile[.\]]|patch[.\]])/;

function takenDeclaration(line) {
  return TAKEN_DECLARATION.test(line);
}

function takenSwap(hostText, blocks) {
  const held = textLines(hostText);
  const segments = [];
  for (const block of blocks) {
    const seated = segments.find((part) => part.at === block.at);
    if (seated === undefined) segments.push({ at: block.at, rows: [...block.rows] });
    else seated.rows.push(...block.rows);
  }
  const sections = cardSections(held);
  for (const block of segments) {
    if (sections.has(block.at)) continue;
    sections.set(block.at, [`[${block.at}]`]);
  }
  const rows = tableRows(sections.get('') ?? [], []);
  const seams = segments.some((part) => part.at === DEPENDENCIES_TABLE)
    ? []
    : [`${ATTRIBUTES_SENTINEL} tables the root card holds in place of the tree's`];
  let seated = false;
  for (const [head, lines] of sections) {
    if (head === '') continue;
    const opening = lines.find((row) => CARD_TABLE.test(row)) ?? `[${head}]`;
    const body = lines.filter((row) => row !== opening);
    const seatedRows = segments.find((part) => part.at === head)?.rows ?? [];
    const own = (row) => row.trim().startsWith('#') || row.trim() === '';
    const inside = takenDeclaration(opening)
      ? [...body.filter(own), ...seatedRows]
      : filledLines(body.filter(own), [{ rows: seatedRows }]);
    rows.push(opening, ...inside, '');
    if (head !== DEPENDENCIES_TABLE) continue;
    rows.push(...seams);
    seated = true;
  }
  if (!seated) rows.push(`[${DEPENDENCIES_TABLE}]`, ...seams, '');
  return rows;
}

const ATTRIBUTES_GENERATED = ' (generated; do not edit by hand)';

function byteFidelityRegion(project) {
  const at = cardBase(mirrorRoot(project));
  return {
    begin: `${ATTRIBUTES_SENTINEL} absorbed byte fidelity: ${at}${ATTRIBUTES_GENERATED}`,
    end: `${ATTRIBUTES_SENTINEL} absorbed byte fidelity: ${at} end`,
    rows: [`${at}/** -text`],
  };
}

function recordsEnd(stated, begin) {
  return stated === `${begin.slice(0, -ATTRIBUTES_GENERATED.length).trimEnd()} end`;
}

function attributeText(attributesText, regionList) {
  const replaced = new Map(regionList.map((region) => [region.begin, [region.begin, ...region.rows, region.end]]));
  const written = new Set();
  const held = [];
  let opened = null;
  for (const line of textLines(attributesText)) {
    const at = line.replace(/\r$/, '');
    if (opened === null) {
      if (!replaced.has(at) || written.has(at)) {
        held.push(line);
        continue;
      }
      opened = at;
      written.add(at);
      held.push(...replaced.get(at));
      continue;
    }
    if (recordsEnd(at, opened)) opened = null;
  }
  held.push(...regionList.filter((region) => !written.has(region.begin)).flatMap((region) => [region.begin, ...region.rows, region.end]));
  return held.join(lineTerminator(attributesText));
}

function writeAttributes(text) {
  if (readFileSync(HOST_ATTRIBUTES, 'utf8') === text) return;
  writeFileSync(HOST_ATTRIBUTES, text, 'utf8');
}

function writeRootCard(manifestText, attributesText, parts) {
  const terminator = lineTerminator(manifestText);
  const blocks = parts.filter((part) => part.at !== undefined);
  const stated = lineText(takenSwap(manifestText, blocks), terminator);
  const regions = parts.flatMap((part) => part.attributes ?? []);
  const manifest = lineText([...textLines(patchedRootCard(stated)), TAKEN_CARD], terminator);
  const attributes = attributeText(attributesText, regions);
  return { manifest, attributes };
}

function nextHeader(content, from) {
  for (let i = from; i < content.length; i += 1) {
    if (content[i].trim().startsWith('[')) return i;
  }
  return content.length;
}

function dataNote() {
  return [
    '# Dependency entries the absorbed crates resolve through `workspace = true`.',
    '# Only keys the host root does not already define are listed, and one key stands once:',
    '# where two trees both name it, the entry below stands only when one range admits both,',
    `# and a note above the entry says which trees it came from (${SERIES_HOME} at the absorbed root).`,
  ];
}

const MEMBERS_ROW = /^\s*members\s*=\s*\[/;

function resolveMemberEntry(where, entry) {
  const under = directoryOf(where);
  const parts = under === '' ? [] : under.split('/');
  for (const segment of entry.replace(/\\/g, '/').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length === 0) return null;
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return parts.join('/');
}

function rootCardSections(project) {
  const where = crateCardOf(project);
  const card = snapshotSections(project).get(where)?.text ?? '';
  if (!MEMBERS_ROW.test(card)) return new Set();
  const exclude = /^\s*exclude\s*=\s*\[/m.test(card) ? new Set(readStringArray(card, 'exclude', where)) : new Set();
  const fronts = frontendRoots(project).map((root) => (root === '.' ? '' : root));
  const held = readStringArray(card, 'members', where)
    .map((entry) => resolveMemberEntry(where, entry))
    .filter((entry) => entry !== null)
    .map((one) => (one === '' ? TREE_MANIFEST : `${one}/${TREE_MANIFEST}`));
  return new Set(held.filter((at) => {
    if (exclude.has(at.slice(0, -(TREE_MANIFEST.length + 1))) || !snapshotSections(project).has(at)) return false;
    const directory = directoryOf(at);
    return !fronts.some((front) => front === directory || front.startsWith(`${directory}/`));
  }));
}

function crateCardsBelow(project) {
  return [...snapshotSections(project).keys()].filter((at) => at.split('/').pop() === TREE_MANIFEST && !rootCardSections(project).has(at));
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

function entryReachesShell(project, memberText) {
  const root = crateMemberEntry(project);
  return statedTargets(project, memberText).some((entry) => entry === root || entry.startsWith(`${root}/`));
}

function statedTargets(project, cardText) {
  const root = crateMemberEntry(project);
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
    if (root === '') {
      entries.push(at);
      continue;
    }
    if (at === root) entries.push('');
    else if (at.startsWith(`${root}/`)) entries.push(at.slice(root.length + 1));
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

function buildPatchLines(edgesText) {
  const rows = patchTableRows(edgesText).filter((line) => line.trim() !== '');
  return rows.length === 0 ? null : rows;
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

function rowStatedPath(row) {
  return foldAside(pathStated(row.slice(row.indexOf('=') + 1).trim().replace(/,\s*$/u, ''))) ?? '';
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
      for (const line of block.slice(1).filter((one) => !/^\s*#/.test(one) && one.trim() !== '')) {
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

function statedDependencyKeys(absorbedText, snapshotName) {
  if (!/^[ \t]*\[workspace\.dependencies\]/m.test(absorbedText)) return [];
  const entries = tableEntries(absorbedText, 'workspace.dependencies', snapshotName);
  for (const entry of entries) {
    const stated = entry.lines.join(' ').replace(/^\s*[A-Za-z0-9_-]+\s*=\s*/u, '');
    if (statedValue(stated).form === 'Inherited') {
      throw new Error(
        `[sync-absorbed-members] ${snapshotName} states \`${entry.key}\` under \`[workspace.dependencies]\` as a row inherited ` +
          'from a table above it, and the root table is the one table above every member: a key the root states is stated there once',
      );
    }
  }
  return entries.map((entry) => entry.key);
}

function isPathValue(held) {
  return /^[a-zA-Z]:\//u.test(held) || held.startsWith('/');
}

function landedGitEdges(project) {
  const declared = project.sync?.gitEdges;
  if (declared === null || typeof declared !== 'object') return new Map();
  return new Map(Object.entries(declared).map(([key, row]) => [key, { version: row.version, features: Array.isArray(row.features) ? row.features : [] }]));
}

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

function fieldsOf(stated) {
  if (typeof stated !== 'string') {
    throw new Error(`workspace data: a row is read off the card that states it, and ${JSON.stringify(stated)} is no stated row`);
  }
  const stated_ = stated.replace(/\s*\n\s*/gu, ' ').trim();
  const close = stated_.startsWith('{') ? closingBrace(stated_) : -1;
  const value = close === -1 ? stated_ : stated_.slice(0, close + 1);
  const tail = close === -1 ? '' : stated_.slice(close + 1).replace(/\s+/gu, ' ');
  const parsed = /^["']/u.test(value) ? new Map([['version', value]]) : cardFields(value);
  const fields = new Map([...parsed].filter(([field]) => !FEATURE_FIELDS.includes(field)));
  const row = rowOf(fields);
  return parsed.has('path') ? { ...row, trail: tail } : row;
}

function rowOf(fields) {
  if (fields.has('path') && fields.has('version')) return { form: 'Table', fields: withoutPath(fields), path: null, stated: fields.get('version') };
  if (fields.has('path')) return { form: 'Path', fields: withoutPath(fields), path: pathStated(fields.get('path')), stated: null };
  if (fields.has('version')) return { form: 'Table', fields, path: null, stated: fields.get('version') };
  if ([...fields.keys()].some((field) => field === 'git' || field.endsWith('.workspace'))) return { form: 'Inherited', fields, path: null, stated: null };
  return { form: 'Table', fields, path: null, stated: null };
}

function withoutPath(fields) {
  return new Map([...fields].filter(([field]) => field !== 'path'));
}

const NOTED_FIRST = ['version', 'path', 'package', 'git', 'rev', 'tag', 'branch', 'registry', 'features', 'default-features', 'optional'];

const PRODUCED_SHAPES = new Map([
  ['path', 'string'],
  ['package', 'string'],
  ['registry', 'string'],
  ['git', 'string'],
  ['rev', 'string'],
  ['tag', 'string'],
  ['branch', 'string'],
  ['default-features', 'boolean'],
  ['optional', 'boolean'],
  ['features', 'array'],
]);

const NUMBER = /^[+-]?(?:inf|nan|\d(?:_?\d)*(?:\.\d(?:_?\d)*(?:[eE][+-]?\d(?:_?\d)*)?)?)$/u;

const produceString = (text) => ({ at: 'string', text });
const produceBoolean = (on) => ({ at: 'boolean', on });
const produceNumber = (text) => ({ at: 'number', text });
const produceArray = (items) => ({ at: 'array', items });
const produceTable = (fields) => ({ at: 'table', fields: new Map(fields) });

function producedText(text) {
  if (NUMBER.test(text)) return produceNumber(text);
  if (text === 'true' || text === 'false') return produceBoolean(text === 'true');
  return produceString(unquoted(text));
}

function unquoted(stated) {
  const literal = stated.match(/^"((?:[^"\\]|\\.)*)"$/u);
  if (literal === null) {
    const plain = stated.match(/^'([^']*)'$/u);
    return plain === null ? stated : plain[1];
  }
  try {
    return JSON.parse(`"${literal[1]}"`);
  } catch {
    return stated.slice(1, -1);
  }
}

function tomlString(text) {
  const escaped = [...text].map((character) => {
    if (character === '\\') return '\\\\';
    if (character === '"') return '\\"';
    if (character === '\n') return '\\n';
    if (character === '\t') return '\\t';
    const point = character.codePointAt(0);
    return point < 0x20 || point === 0x7f ? `\\u${point.toString(16).padStart(4, '0')}` : character;
  });
  return `"${escaped.join('')}"`;
}

function conformingShape(field, held) {
  const shape = PRODUCED_SHAPES.get(field);
  if (shape === undefined || held.at === shape) return held;
  throw new Error(
    `[sync-absorbed-members] \`${field}\` stands as ${renderDependencyValue(held)}, and a row states it as ${shape}: ` +
      'the entry is carried with the shape the tree states it in and no other',
  );
}

function renderDependencyValue(held) {
  if (held.at === 'string') return isStated(held.quoted) ? held.quoted : tomlString(held.text);
  if (held.at === 'boolean') return held.on ? 'true' : 'false';
  if (held.at === 'number') return held.text;
  if (held.at === 'array') return `[${held.items.map((item) => renderDependencyValue(withoutShellFeature(item))).join(', ')}]`;
  return `{ ${rowFields(new Map([...held.fields].map(([field, value]) => [field, conformingShape(field, value)])))} }`;
}

function withoutShellFeature(held) {
  return held.at === 'string' && held.text === '*' ? producedText('') : held;
}

function rowFields(fields) {
  const rank = (field) => (NOTED_FIRST.includes(field) ? NOTED_FIRST.indexOf(field) : NOTED_FIRST.length);
  return [...fields]
    .filter(([field, held]) => field !== 'features' || held.items.length !== 0)
    .sort(([one], [other]) => rank(one) - rank(other))
    .map(([field, held]) => `${field} = ${renderDependencyValue(held)}`)
    .join(', ');
}

function isStated(text) {
  return text !== undefined && text !== '' && (text[0] === '"' || text[0] === "'") && text[text.length - 1] === text[0];
}

function tomlValue(text) {
  const opening = text[0];
  if (opening === '"' || opening === "'") return produceString(statedString(text));
  if (!CLOSED_BY.has(opening) || valueEnds(text, 0) !== text.length) return producedText(text);
  const items = splitFields(text.slice(1, -1)).filter((part) => part.trim() !== '');
  return opening === '['
    ? produceArray(items.map((part) => tomlValue(part.trim())))
    : produceTable(items.map((part) => asField(part.trim())));
}

function statedString(text) {
  const literal = text.match(/^"((?:[^"\\]|\\.)*)"$/u);
  if (literal === null) return unquoted(text);
  try {
    return JSON.parse(`"${literal[1]}"`);
  } catch {
    return unquoted(text);
  }
}

function asField(text) {
  const at = text.indexOf('=');
  if (at === -1) throw new Error(`[sync-absorbed-members] ${JSON.stringify(text.trim())} states no key of an inline table`);
  return [text.slice(0, at).trim(), tomlValue(uncommented(text.slice(at + 1)).trim())];
}

function valueEnds(text, from) {
  const close = closingBrace(text.slice(from));
  return close === -1 ? -1 : from + close + 1;
}

const CLOSED_BY = new Map([['{', '}'], ['[', ']'], ['(', ')']]);

const OPENED_BY = new Map([...CLOSED_BY].map(([opens, closes]) => [closes, opens]));

const bracketAt = (character, quote) => (quote !== null || !(CLOSED_BY.has(character) || OPENED_BY.has(character)) ? null : character);

const closesUnder = (holds, bracket) => holds.length !== 0 && OPENED_BY.get(bracket) === holds[holds.length - 1];

function closingAt(stated, holds) {
  let quote = null;
  for (let at = 0; at < stated.length; at += 1) {
    const character = stated[at];
    if (quote !== null) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    const bracket = bracketAt(character, quote);
    if (bracket === null) continue;
    if (OPENED_BY.has(bracket)) {
      if (closesUnder(holds, bracket)) holds.pop();
    } else {
      holds.push(bracket);
    }
    if (holds.length === 0) return at;
  }
  return -1;
}

function closingBrace(text) {
  const opened = text.search(/[{[(]/u);
  if (opened === -1) return -1;
  const close = closingAt(text.slice(opened), []);
  return close === -1 ? -1 : opened + close;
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

const FEATURE_FIELDS = ['features'];

function statedValue(stated) {
  return fieldsOf(toTomlText(tomlValue(stated)));
}

function toTomlText(held) {
  if (held.at === 'string') return JSON.stringify(held.text);
  if (held.at === 'table') return `{ ${[...held.fields].map(([field, value]) => `${field} = ${toTomlText(value)}`).join(', ')} }`;
  if (held.at === 'array') return `[${held.items.map(toTomlText).join(', ')}]`;
  return held.at === 'boolean' ? (held.on ? 'true' : 'false') : held.text;
}

function dependencyValue(entry, edge) {
  const read = statedValue(entry.value);
  return GIT_FIELDS.some((field) => read.fields.has(field)) ? landedGitEdge(entry.key, read, edge) : read;
}

function treeRowsResolved(project, text) {
  const lines = contentLines(text);
  let under = false;
  const kept = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) under = CARD_HEADER.test(trimmed);
    const found = under ? PATH_ROW.exec(line) : null;
    if (found === null) {
      kept.push(line);
      continue;
    }
    const at = foldAside(found[1]);
    if (at === null || isPathValue(at)) {
      kept.push(line);
      continue;
    }
    kept.push(line.replace(found[0], `path = ${JSON.stringify(at)}`));
  }
  return kept.join(lineTerminator(text));
}

function foldAside(stated) {
  const parts = [];
  for (const part of stated.replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.')) {
    if (part !== '..') {
      parts.push(part);
      continue;
    }
    if (parts.length === 0) return null;
    parts.pop();
  }
  return parts.join('/');
}

const PATH_ROW = /\bpath\s*=\s*"([^"]*)"/u;

function landedGitEdge(key, read, edge) {
  const landed = landedGitEdges(edge.project).get(key);
  if (landed === undefined) {
    throw new Error(
      `[sync-absorbed-members] ${edge.snapshotName} states \`${key}\` as ${renderDependencyValue(produceTable([...read.fields]))}, and no ` +
        '`sync.gitEdges` entry in scripts/absorbed-sources.json states the series the tree means: an edge re-written off a commit ' +
        'names the series the crate publishes, and a take names no other',
    );
  }
  return rowOf(new Map([['version', landed.version], ['features', landed.features]]));
}

function landedGitRow(key, read, project) {
  const landed = dependencyValue({ key, value: toTomlText(produceTable(read)) }, { project, snapshotName: project.id });
  const series = landed.fields.get('version');
  const features = (landed.fields.get('features') ?? []).map(produceString);
  const fields = series === undefined ? [['features', produceArray(features)]] : [['version', produceString(series)], ['features', produceArray(features)]];
  return `${key} = ${renderDependencyValue(produceTable(fields))}`;
}

function landedTable() {
  const at = LANDED_EDGES.split(/[\\/]/).pop();
  if (!existsSync(LANDED_EDGES)) {
    throw new Error(
      `[sync-absorbed-members] ${at} stands nowhere, and every row the mirror settles is read off that table: the series nothing ` +
        'there resolves stands landed nowhere',
    );
  }
  const table = readJson(LANDED_EDGES);
  for (const name of Object.keys(table)) {
    if (name.startsWith('_')) continue;
    if (!LANDED_FACES.includes(name)) {
      throw new Error(
        `[sync-absorbed-members] ${at} carries \`${name}\`, and that table settles crates on ` +
          `\`${LANDED_FACES.join('` and `')}\` alone: \`series\` states the one series the mirror resolves, and a feature the mirror ` +
          'adds to a series is written there beside the row the tree states',
      );
    }
  }
  return table;
}

function landedFace(name) {
  const at = LANDED_EDGES.split(/[\\/]/).pop();
  const face = landedTable()[name];
  if (face === undefined) return new Map();
  if (face === null || typeof face !== 'object' || Array.isArray(face)) {
    throw new Error(
      `[sync-absorbed-members] ${at} carries \`${name}\` as ${JSON.stringify(face)}, and the ${name} face of that table is an ` +
        'object keyed by the group each row settles',
    );
  }
  const held = new Map();
  const seen = new Set();
  for (const [group, rows] of Object.entries(face)) {
    if (group.startsWith('_')) continue;
    if (!Array.isArray(rows)) {
      throw new Error(`[sync-absorbed-members] ${at} carries \`${name}.${group}\` as ${JSON.stringify(rows)}, and a group of that table is a list of the rows it settles`);
    }
    for (const row of rows) {
      if (typeof row?.package !== 'string' || row.package === '') {
        throw new Error(`[sync-absorbed-members] ${at} carries a row of \`${name}.${group}\` naming no package, and every row of that table settles one`);
      }
      const source = row.source;
      if (typeof source !== 'object' || source === null || Array.isArray(source)) {
        throw new Error(
          `[sync-absorbed-members] ${at} carries a row of \`${name}.${group}\` for \`${row.package}\` stating no \`source\`, and a ` +
            'row names the card, the table and the key it is read off',
        );
      }
      const stated = ['crate', 'table', 'key'].filter((field) => typeof source[field] !== 'string' || source[field] === '');
      if (stated.length > 0) {
        throw new Error(
          `[sync-absorbed-members] ${at} carries a row of \`${name}.${group}\` for \`${row.package}\` stating no \`${stated.join('`, `')}\`, ` +
            'and a row names the card, the table and the key it is read off',
        );
      }
      if (name === 'series' && (group === 'graph') !== (row.crate === undefined)) {
        throw new Error(
          `[sync-absorbed-members] ${at} carries a row of \`${name}.${group}\` for \`${row.package}\` stating crate = ` +
            `${JSON.stringify(row.crate)}, and a row stands on one crate or stands on the mirror`,
        );
      }
      const rowAt = `${row.crate ?? ''}\u0000${row.package}\u0000${source.crate}\u0000${source.table}.${source.key}`;
      if (seen.has(rowAt)) {
        throw new Error(`[sync-absorbed-members] ${at} carries \`${row.package}\` twice on the \`${name}.${group}\` face, and one reading states that row once`);
      }
      seen.add(rowAt);
      if (!held.has(rowAt)) held.set(rowAt, []);
      held.get(rowAt).push({ ...row, group, at: source.crate === '.' ? '' : source.crate });
    }
  }
  return held;
}

function readOff(stated) {
  const table = stated.table;
  const card = treeFile(absorbedProjects().find((one) => one.id === stated.tree), 'seed', `${stated.crate}/Cargo.toml`);
  const line = tableLines(readFileSync(card, 'utf8'), table, `${stated.crate}/Cargo.toml`)
    .map(contentOf)
    .find((one) => one.trim().startsWith(`${stated.key} `) || one.trim().startsWith(`${stated.key}=`));
  if (line === undefined) {
    throw new Error(
      `[sync-absorbed-members] ${stated.crate}/Cargo.toml states no \`${stated.key}\` under [${table}], and ` +
        `${LANDED_EDGES.split(/[\\/]/).pop()} names that key as the one the row is read off`,
    );
  }
  const version = /version\s*=\s*"([^"]*)"/u.exec(line) ?? /^\s*[A-Za-z0-9_-]+\s*=\s*"([^"]*)"\s*(?:#.*)?$/u.exec(line);
  if (version === null) {
    throw new Error(`[sync-absorbed-members] \`${stated.key}\` of ${stated.crate}/Cargo.toml states no version, and every row of ${LANDED_EDGES.split(/[\\/]/).pop()} lands a series the card states`);
  }
  return version[1];
}

function takeDependencyRows(project) {
  const card = treeRowsResolved(project, readFileSync(treeFile(project, 'seed', crateCardOf(project)), 'utf8'));
  const rows = dependencyRows(card, DEPENDENCIES_TABLE, project.id)
    .filter(({ key }) => key !== null)
    .map(({ key, value, trail }) => carryDependencyRow(key, value, trail, project));
  return rows;
}

export function memberDirectories() {
  if (memberCache !== null) return memberCache;
  let held = [];
  try {
    held = expectedSegments().map(({ project, segments }) => treeMemberDirectories(project, segments.members ?? []));
  } finally {
    memberCache = held.length === 0 ? null : held;
  }
  return memberCache;
}

function treeMemberDirectories(project, rows) {
  const base = cardBase(mirrorRoot(project));
  const fronts = frontendRoots(project).map((one) => joinAside(base, one));
  const held = new Set();
  for (const row of rows) {
    const at = rowStatedPath(row);
    const under = fronts.filter((front) => at === front || at.startsWith(`${front}/`)).length;
    if (under === 0) held.add(asideOf(at, base));
  }
  return held;
}

function asideOf(at, base) {
  if (base === '') return at;
  if (at === base) return '';
  return at.startsWith(`${base}/`) ? at.slice(base.length + 1) : at;
}

function memberBelow(stated) {
  return stated !== null && memberDirectories().some((directories) => directories.has(stated));
}

const NO_SERIES = null;

function oneSeriesRow(row) {
  const stated = row.match(CARD_ROW);
  if (stated === null) return row;
  const held = tomlValue(stated[3]);
  if (held.at !== 'table') return row;
  const version = held.fields.get('version');
  if (version === undefined || version.at !== 'string') return row;
  return `${stated[1]}${stated[2]} = ${renderDependencyValue({ ...held, fields: [...held.fields].map(([field, value]) => (field === 'version' ? [field, producedText(value.text)] : [field, value])) })}`;
}

function carryDependencyRow(key, value, trail, project) {
  const held = tomlValue(value);
  if (held.at === 'array') throw new Error(`[sync-absorbed-members] \`${key}\` states ${renderDependencyValue(held)}, and a dependency row states a series or a table`);
  const fields = held.at === 'table' ? [...held.fields].map(([field, value]) => [field, conformingShape(field, value)]) : [];
  if (fields.some(([named]) => GIT_FIELDS.includes(named))) return landedGitRow(key, new Map(fields), project);
  return oneSeriesRow(`${key} = ${renderDependencyValue(landedPath(held, project))}${trail}`);
}

function landedPath(held, project) {
  if (held.at !== 'table') return held;
  const place = held.fields.get('path');
  if (place === undefined || place.at !== 'string') return held;
  const at = landedPlace(project, place.text);
  if (held.fields.has('version') && memberBelow(at)) {
    return { ...held, fields: [...held.fields].filter(([field]) => field !== 'path' && field !== 'version') };
  }
  return { ...held, fields: [...held.fields].map(([field, value]) => (field === 'path' ? [field, producedText(at)] : [field, value])) };
}

function landedPlace(project, stated) {
  const base = cardBase(mirrorRoot(project));
  const at = foldAside(cardPath(stated, base));
  if (at === null || (base !== '' && at !== base && !at.startsWith(`${base}/`))) {
    throw new Error(
      `[sync-absorbed-members] a row of ${project.id} states ${JSON.stringify(stated)}, which climbs above ${mirrorRoot(project)}, ` +
        'and a path row of a tree card stands inside the tree that states it',
    );
  }
  return at;
}

function dependencyRows(text, table, sourceName) {
  const lines = tableLines(text, table, sourceName).map(contentOf);
  const rows = [];
  let open = [];
  let at = 0;
  while (at < lines.length) {
    const trimmed = lines[at].trim();
    if (trimmed === '') {
      open = [];
      at += 1;
      continue;
    }
    if (trimmed.startsWith('#')) {
      open.push(trimmed);
      at += 1;
      continue;
    }
    const assigned = trimmed.match(CARD_ROW);
    if (assigned === null) {
      rows.push(...open.splice(0), trimmed);
      at += 1;
      continue;
    }
    let value = assigned[3].trim();
    if (/^[{[]/u.test(value)) {
      while (at < lines.length - 1 && depth(value) > 0) {
        at += 1;
        value += ` ${lines[at].trim()}`;
      }
    }
    rows.push(...open.splice(0), `${assigned[2]} = ${value}`);
    at += 1;
  }
  return rows.map((row) => {
    const stated = row.slice(row.indexOf('=') + 1);
    const value = uncommented(stated);
    return {
      key: patchKey(row),
      value: value.trim(),
      trail: value === stated ? '' : stated.slice(value.length).replace(/\s+/gu, ' '),
    };
  });
}

function depth(value) {
  const opens = (value.match(/[{[]/gu) ?? []).length;
  const closes = (value.match(/[}\]]/gu) ?? []).length;
  return opens - closes;
}

function buildDependencyLines(stated) {
  return stated.flatMap((rows) => rows);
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
  if (!Array.isArray(face)) throw new Error(`[sync-absorbed-members] ${DECLARATION_PATH} carries ${EXCLUDED_CRATES} as no array`);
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
  return kept.join(lineTerminator(cardText));
}

function outsideShell(project, entries) {
  if (mechanism(project) !== 'single-crate') return entries;
  const directory = shellDirectory(project);
  if (directory === '') return entries;
  return entries.filter((entry) => (entry === '.' ? '' : entry).replace(/\/+$/, '') !== directory);
}

function packageDataLines() {
  const rows = [];
  const carried = new Map();
  const seed = seedPackageData();
  const taken = expectedSegments().flatMap(({ project, segments }) => (segments.package ?? []).map(([key, value]) => ({ key, value, from: project.id })));
  for (const [key, value] of seed) carried.set(key, { value, from: 'the seed card' });
  const trees = new Map();
  for (const { key, value, from } of taken) {
    const held = trees.get(key);
    if (held !== undefined && !sameValue(held.value, value)) {
      throw new Error(
        `[sync-absorbed-members] ${from} states \`${key}\` as ${value} under \`[workspace.package]\`, and ` +
          `${held.from} states it as ${held.value}: one key is one value every inheriting crate reads`,
      );
    }
    if (held !== undefined) continue;
    trees.set(key, { value, from });
    if (!carried.has(key)) carried.set(key, { value, from });
  }
  for (const [key, { value, from: tree }] of carried) {
    if (tree !== 'the seed card') rows.push(`# [upstream-sync] carried by ${tree}, whose cards read it from the root`);
    rows.push(`${key} = ${value}`);
  }
  return rows;
}

function seedPackageData() {
  const card = join(REPOSITORY_ROOT, TREE_MANIFEST);
  const lines = textLines(readFileSync(card, 'utf8'));
  return tableEntries(lineText(lines), 'workspace.package', card)
    .map((entry) => [entry.key, entry.value.trim()]);
}

const LEAVING_ROW = /^\s*"([^"]+)"\s*,?\s*(?:#.*)?$/u;

function excludedCratePaths(project) {
  return new Set(excludedCratesOf(project).map((entry) => entry.split('/').filter((part) => part !== '' && part !== '.').join('/')));
}

function droppedByExclusion(project, memberText) {
  const marks = new Map();
  const left = excludedCratePaths(project);
  let under = false;
  let excluding = false;
  for (const line of contentLines(memberText)) {
    const stated = line.trim();
    if (CARD_SECTION.test(stated)) {
      under = CARD_HEADER.test(stated);
      excluding = false;
      continue;
    }
    if (!under) continue;
    if (!excluding && /^exclude\s*=\s*\[/u.test(stated)) {
      excluding = true;
      continue;
    }
    if (!excluding) continue;
    if (/^\s*\]/u.test(stated)) {
      excluding = false;
      under = false;
      continue;
    }
    const named = stated.match(LEAVING_ROW);
    if (named !== null && left.has(named[1].split('/').filter((part) => part !== '' && part !== '.').join('/'))) {
      marks.set(contentOf(line), line.replace(named[0], `${named[0]} ${COMMENTED} ${named[1]} ${LEFT_BY_TAKE}`));
    }
  }
  return marks;
}

function treeCardWithoutLeftovers(project, text, belowCard) {
  const marks = droppedByExclusion(project, text);
  return treeCard(splitLines(text).map((line) => marks.get(contentOf(line)) ?? line).join('\n'), belowCard);
}

function lintsParts() {
  const held = new Map();
  for (const project of compiledProjects()) {
    for (const [table, rows] of statedLints(readFileSync(treeFile(project, 'seed', crateCardOf(project)), 'utf8'))) {
      const seated = held.get(table);
      if (seated === undefined) {
        held.set(table, new Map(rows.map(([key, value]) => [key, { value, from: project.id }])));
        continue;
      }
      for (const [key, value] of rows) {
        const other = seated.get(key);
        if (other !== undefined && other.value !== value) {
          throw new Error(
            `[sync-absorbed-members] ${project.id} states \`${key}\` as ${value} under \`[${table}]\`, and ${other.from} states it as ` +
              `${other.value}: one key is one value every inheriting crate reads`,
          );
        }
        if (other === undefined) seated.set(key, { value, from: project.id });
      }
    }
  }
  return [...held].map(([table, rows]) => ({
    at: table,
    rows: [...rows].flatMap(([key, { value, from: tree }]) => [`# [upstream-sync] carried by ${tree}, whose cards read it from the root`, `${key} = ${value}`]),
  }));
}

function statedLints(text) {
  const tables = [];
  let current = null;
  for (const line of textLines(text)) {
    const head = cardHeadOf(line);
    if (head !== null) {
      current = /^\[\[?workspace\.lints\.[^.[\]]+\]\]?$/u.test(head.key) ? { head: head.key.slice(1, -1), rows: [] } : null;
      if (current !== null) tables.push(current);
      continue;
    }
    if (current === null) continue;
    const row = line.match(/^(\s*)([A-Za-z0-9_-]+|-?[A-Za-z0-9_-]+)\s*=\s*(.+)$/u);
    if (row === null) continue;
    current.rows.push([row[2], row[3].trim()]);
  }
  return tables.map((table) => [table.head, table.rows]);
}

function sameValue(one, other) {
  const read = tomlValue(one);
  const held = tomlValue(other);
  return renderDependencyValue(read) === renderDependencyValue(held);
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
  const crateCard = treeRowsResolved(project, readFileSync(treeFile(project, 'seed', crateCardOf(project)), 'utf8'));
  const edgesText = memberEdgesText(project, commands, memberText, crateCard);
  const edge = { project, snapshotName };
  const packageName = commands ? nameInTable(memberText, 'workspace.package') : null;
  const packageRows = commands
    ? entriesOfTables(memberText, /^workspace\.package$/, snapshotName)
      .filter((entry) => !(entry.key === 'name' && packageName !== null) && !LICENCE_KEYS.has(entry.key))
      .map((entry) => [entry.key, entry.value.trim()])
    : [];
  const depended = statedDependencyKeys(edgesText, snapshotName);
  const patchLines = buildPatchLines(edgesText);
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
      members: outsideShell(project, statedMember(members, upstreamExcludes)).map((entry) => `"${workspaceRow(project, entry)}",`),
      excludes: [
        ...statedExcludeRows(memberText, workspaceExcludesOf(project, upstreamExcludes)),
        ...excludedCratesOf(project).map((entry) => `"${workspaceEntry(project, entry)}",`),
      ],
      data: null,
      dependencies: depended,
      patches: patched,
      profiles: profileTables(memberText),
      package: packageRows,
    };
  }

  assertMechanismPairing(project);
  const memberDirectory = crateMemberEntry(project);
  const crateName = nameOf(crateCard);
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
  if (entryReachesShell(project, memberText)) {
    throw new Error(
      `[sync-absorbed-members] the crate ${project.id} hands in as ${JSON.stringify(crateName)} stands at ` +
        `${JSON.stringify(memberDirectory)}, and one of its own crate targets reads the frontend the host chain starts that tree ` +
        `from at ${JSON.stringify(shellDirectory(project))}, so the member the mirror carries would carry the tree's shell as well. ` +
        crateRole +
        'that tree is the shell a tree gives up, and its frontend enters by the MiniApp landing',
    );
  }
  return {
    members: [`"${workspaceRow(project, memberDirectory)}",`],
    excludes: [],
    data: null,
    dependencies: depended,
    patches: patched,
    profiles: profileTables(memberText),
    package: packageRows,
  };
}
function treeTablesResolved(project, where, text) {
  if (where !== crateCardOf(project)) return text;
  const lines = treeLines(text).map(CARD_LINE);
  return treeWithout(lines, treeTableHeads(lines).filter((table) => TREE_EDGE_TABLE.test(table.head)).map((table) => table.at)).join(lineTerminator(text));
}

function memberEdgesText(project, commands, memberText, crateCard) {
  const where = crateCardOf(project);
  if (commands) return treeRowsResolved(project, treeTablesResolved(project, where, treeCardWithoutLeftovers(project, memberText, where)));
  if (!/^[ \t]*\[patch\.crates-io\]/m.test(memberText)) return treeRowsResolved(project, treeTablesResolved(project, where, crateCard));
  if (!/^[ \t]*\[patch\.crates-io\]/m.test(crateCard)) {
    throw new Error(
      `[sync-absorbed-members] ${project.id} writes \`[patch.crates-io]\` on the card at its root and the crate its member stands ` +
        `on at ${JSON.stringify(crateCardOf(project))} writes none, so the edges stand on a card the root does not adopt`,
    );
  }
  return treeRowsResolved(project, treeTablesResolved(project, where, memberText));
}

function treeCards(projects) {
  const cards = new Map();
  for (const project of projects) {
    for (const [where, section] of snapshotSections(project)) {
      if (where.split('/').pop() !== TREE_MANIFEST) continue;
      cards.set(`${project.id}\u0000${where}`, { project, where, text: section.text });
    }
  }
  return cards;
}

function treeLines(text) {
  if ((text.match(/\n/g) ?? []).length < (text.match(/\r/g) ?? []).length) return text.split(/(?<=\r)/);
  return text.split(/(?<=\n)/);
}

function unquotedTree(text) {
  return text.split('\n').map((line) => {
    const header = /^\s*\[\s*"([A-Za-z0-9_.-]+)"\s*\]\s*$/u.exec(line);
    if (header !== null) return `[${header[1]}]`;
    const row = /^(\s*)"([A-Za-z0-9_-]+)"(\s*=\s*)(.*)$/u.exec(line);
    return row === null ? line : `${row[1]}${row[2]}${row[3]}${row[4]}`;
  }).join('\n');
}

function treeCard(text, belowCard) {
  return treeRowsOfHeads(treeCardRows(text, belowCard)).join('');
}

function treeCardRows(text, belowCard) {
  const held = treeLines(unquotedTree(text)).filter((line) => !LICENCE_KEYS.has(rowKey(CARD_LINE(line))));
  return treeLines(pathRequestsOff(held.join('')));
}

function cardHeadOf(line) {
  const named = line.trim().match(CARD_TABLE);
  return named === null ? null : { key: named[0].replace(/\s+/gu, ''), stated: line };
}

function treeRowsOfHeads(lines) {
  const heads = [];
  const runs = new Map();
  const counts = new Map();
  let current = '';
  let depth = 0;
  let holding = null;
  for (const line of lines) {
    const head = cardHeadOf(line);
    if (head !== null) {
      current = head.key;
      holding = null;
      const seen = counts.get(current) ?? 0;
      counts.set(current, seen + 1);
      if (!runs.has(current)) {
        heads.push({ key: current, stated: head.stated });
        runs.set(current, []);
      }
      if (seen !== 0) runs.get(current).push(head.stated);
      continue;
    }
    const run = runs.get(current);
    if (run === undefined) continue;
    if (holding !== null) {
      holding.push(line);
      depth = statementDepth(holding);
      if (depth === 0) {
        run.push(holding.join(''));
        holding = null;
      }
      continue;
    }
    if (!/^\s*[A-Za-z0-9_-]+\s*=/u.test(line)) {
      run.push(line);
      continue;
    }
    depth = statementDepth([line]);
    if (depth === 0) {
      run.push(line);
      continue;
    }
    holding = [line];
  }
  return heads.flatMap((head) => [
    ...(head.stated === null ? [] : [head.stated, ...(/^[a-z-]+$/u.test(head.key) ? [''] : [])]),
    ...runs.get(head.key),
  ]);
}

const STATEMENT_OPENS = new Set(['{', '[', '(']);

const STATEMENT_CLOSES = new Map([['}', '{'], [']', '['], [')', '(']]);

function statementDepth(rows) {
  const opens = [];
  let quote = null;
  for (const row of rows) {
    for (const character of row) {
      if (quote !== null) {
        if (character === quote) quote = null;
        continue;
      }
      if (character === '"' || character === "'") quote = character;
      else if (STATEMENT_OPENS.has(character)) opens.push(character);
      else if (opens.length !== 0 && STATEMENT_CLOSES.get(character) === opens[opens.length - 1]) opens.pop();
    }
  }
  return opens.length;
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

function treeEdgeName(stated) {
  const edge = stated.match(TREE_EDGE);
  if (edge === null) return null;
  const named = edge[2].match(/\bpackage\s*=\s*"([^"]*)"/);
  return named === null ? edge[1] : named[1];
}

function oneSeriesCard(where, text) {
  if (where === null) return text;
  const below = where.split('/').filter((part) => part !== '' && part !== '.');
  return cardEdgesOff(text, withheldEdges(below.slice(0, -1).join('/')));
}

function withheldEdges(crate) {
  return [...landedFace('series').entries()]
    .flatMap(([name, rows]) => rows.map((row) => ({ edge: name, on: row.at })))
    .filter((row) => row.on === crate)
    .map((row) => [row.edge, 'workspace']);
}

function cardEdgesOff(text, edges) {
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

const PATH_FIELD = /^path\s*=/u;

const VERSION_FIELD = /^version\s*=/u;

const REQUEST_FIELDS = [PATH_FIELD, VERSION_FIELD];

const WORKSPACE_FIELD = /^workspace\s*=/u;

function splitDeclarations(body) {
  const fields = [];
  let depth = 0;
  let quote = null;
  let field = '';
  for (const character of body) {
    if (quote !== null) {
      field += character;
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") quote = character;
    else if (STATEMENT_OPENS.has(character)) depth += 1;
    else if (STATEMENT_CLOSES.has(character)) depth -= 1;
    if (character === ',' && depth === 0) {
      fields.push(field);
      field = '';
      continue;
    }
    field += character;
  }
  if (field.trim() !== '') fields.push(field);
  return fields.map((held) => held.trim()).filter((held) => held !== '');
}

function rowKeyOf(stated) {
  const assigned = stated.match(/^\s*((?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)(?:\.(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+))*)\s*=\s*([\s\S]*)$/u);
  return assigned === null ? null : { key: assigned[1], value: assigned[2] };
}

function joinAside(below, stated) {
  const parts = below === '' ? [] : below.split('/');
  return foldAside([...parts, ...stated.replace(/\\/gu, '/').split('/')].join('/'));
}

function memberTable(head) {
  return DEMANDED_TABLE.test(head);
}

function pathField(stated) {
  const held = stated.match(/^\s*\{\s*([\s\S]*?)\s*\}\s*$/u);
  if (held === null) return null;
  const fields = splitDeclarations(held[1]);
  const field = fields.find((one) => PATH_FIELD.test(one));
  if (field === undefined) return null;
  return { fields, text: pathStated(field.slice(field.indexOf('=') + 1).trim()) };
}

function requestEdge(stated) {
  const assigned = rowKeyOf(stated);
  if (assigned === null) return null;
  const path = pathField(assigned.value);
  if (path === null) return null;
  return { key: assigned.key, value: assigned.value, path };
}

function requestFieldsOff({ value, path }) {
  if (value === undefined) return value;
  if (!path.fields.some((field) => VERSION_FIELD.test(field))) return value;
  if (path.fields.some((field) => WORKSPACE_FIELD.test(field))) return value;
  const kept = path.fields.filter((field) => !REQUEST_FIELDS.some((pattern) => pattern.test(field)));
  return `{ ${['workspace = true', ...kept].join(', ')} }`;
}

function memberRequestKeys(project) {
  const text = pathRequestsOff(readFileSync(treeFile(project, 'seed', 'Cargo.toml'), 'utf8'));
  return new Set(tableEntries(text, 'workspace.dependencies', `${project.id}/Cargo.toml`).map((entry) => entry.key));
}

export function pathRequestsOff(text) {
  let head = '';
  return treeLines(text)
    .map((line) => {
      const stated = CARD_LINE(line);
      if (CARD_SECTION.test(stated)) {
        head = lineHead(stated);
        return line;
      }
      if (!memberTable(head)) return line;
      const edge = requestEdge(stated);
      return `${edge === null ? stated : `${edge.key} = ${requestFieldsOff(edge)}`}${line.slice(stated.length)}`;
    })
    .join('');
}

function cardFieldsWithoutLicenceFile(text) {
  return text.split(/(?<=\n)/u).filter((line) => !/^\s*license-file(?:\.workspace)?\s*=/u.test(line)).join('');
}

function rootTablesCard(project) {
  const card = treeRowsResolved(project, readFileSync(treeFile(project, 'seed', crateCardOf(project)), 'utf8'));
  const stated = rootDependencyKeys(card);
  const facets = treeCard(treeTablesResolved(project, crateCardOf(project), pathRequestsOff(card)), crateCardOf(project));
  const tables = splitLines(facets).map(contentOf);
  const open = tables.findIndex((line) => line.trim() === `[${DEPENDENCIES_TABLE}]`);
  const close = open === -1 ? -1 : nextHeader(tables, open + 1);
  const edges = patchTableRows(memberEdgesText(project, true, '', card));
  const fresh = patchLines(edges, []).filter((line) => {
    const key = patchKey(line);
    return key !== null && !stated.has(key);
  });
  if (open === -1) return `${facets}\n[${DEPENDENCIES_TABLE}]\n${fresh.join('')}`;
  if (fresh.length === 0) return facets;
  return `${cardHead(facets, open)}${fresh.join('')}${cardHead(facets, close)}`;
}

function cardHead(text, at) {
  if (at < 0) return '';
  const held = splitLines(text);
  const run = text.includes('\r\n') ? '\r\n' : '\n';
  return held.slice(0, at).length === 0 ? '' : `${held.slice(0, at).join(run)}${run}`;
}

function writtenCard(project, where, text, crates) {
  if (where === crateCardOf(project)) return patchedReach(rootTablesCard(project), crates, project);
  const at = join(mirrorRoot(project), ...where.split('/').filter((part) => part !== '' && part !== '.'));
  const stated = treeCard(text, where);
  const card = cardFieldsWithoutLicenceFile(stated);
  const drawn = oneSeriesCard(
    where,
    at.split(/[\\/]/).join('/').endsWith(nativeOnlyCards()[0])
      ? cardEdgesOff(card, NATIVE_ONLY_EDGES.map((edge) => [treeEdgeName(edge), edge]))
      : card,
  );
  return where.split('/').pop() === TREE_MANIFEST ? treeRowsResolved(project, drawn) : drawn;
}

function treeRootText(project) {
  const card = treeRowsResolved(project, readFileSync(treeFile(project, 'seed', crateCardOf(project)), 'utf8'));
  return `${treeCard(treeTablesResolved(project, crateCardOf(project), card), crateCardOf(project))}\n`;
}

function writeMemberCards() {
  const projects = compiledProjects();
  const stated = treeCards(projects);
  let written = 0;
  const backend = backendDirectories(projects);
  const reach = patchedCrates(projects);
  const writtenWheres = new Set();
  for (const { project, where, text } of stated.values()) {
    const held = writtenCard(project, where, text, reach);
    const place = join(mirrorRoot(project), ...where.split('/').filter((part) => part !== '' && part !== '.'));
    const backendDirectory = backend.get(where);
    if (existsSync(place)) {
      writtenWheres.add(`${project.id}\u0000${where}`);
      if (readFileSync(place, 'utf8') !== held) {
        writeFileSync(place, held, 'utf8');
        written += 1;
      }
    }
    if (backendDirectory === undefined) continue;
    const at = join(dirname(place), backendDirectory, TREE_MANIFEST);
    if (!existsSync(at) || readFileSync(at, 'utf8') !== held) {
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, held, 'utf8');
      written += 1;
    }
  }
  for (const project of projects) written += writeTreeCards(project, writtenWheres);
  for (const project of projects) written += settleCards(project);
  for (const { project } of stated.values()) pruneVendor(project);
  return { cards: stated.size, written };
}

function settleCards(project) {
  const root = mirrorRoot(project);
  const walked = [];
  const walk = (dir, where) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const named = where === '' ? entry.name : `${where}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules') walk(join(dir, entry.name), named);
        continue;
      }
      if (entry.name === TREE_MANIFEST) walked.push(named);
    }
  };
  if (existsSync(root)) walk(root, '');
  const treeRoots = independentCrateRoots(project, new Map([...mirrorCards(project)].map(([where, card]) => [where, card.text])));
  let written = 0;
  for (const where of walked) {
    const place = join(root, ...where.split('/'));
    const seeded = readFileSync(treeFile(project, 'seed', where), 'utf8');
    const read = where === crateCardOf(project) ? treeRootText(project) : readFileSync(place, 'utf8');
    const held = treeRowsResolved(project, workspaceCardsResolved(where, seeded, read, treeRoots.has(where)));
    if (readFileSync(place, 'utf8') === held) continue;
    writeFileSync(place, held, 'utf8');
    written += 1;
  }
  return written;
}

const PACKAGE_TABLE = '[workspace.package]';

function headAt(lines, from) {
  for (let at = from; at < lines.length; at += 1) {
    if (CARD_SECTION.test(contentOf(lines[at]))) return at;
  }
  return lines.length;
}

function statedPackageRows(text) {
  const lines = splitLines(text);
  const head = lines.findIndex((line) => contentOf(line) === PACKAGE_TABLE);
  if (head === -1) return null;
  return tableEntries(lineText(lines), 'workspace.package', PACKAGE_TABLE);
}

function seedWins(where, key, held, also) {
  if (held === also) return;
  throw new Error(
    `[sync-absorbed-members] ${where} states \`${key}\` in \`${PACKAGE_TABLE}\` as ${held} and the seed card states it as ` +
      `${also}: the card a tree root stands written as keeps the keys the seed card states, and a tree states its own only where ` +
      'the seed card states none',
  );
}

function workspaceCardsResolved(where, seeded, read, independent) {
  const stated = statedPackageRows(seeded);
  if (stated === null) return read;
  const seededRows = new Map(stated.map((entry) => [entry.key, entry.value]));
  const seated = statedPackageRows(read);
  if (seated !== null) {
    for (const entry of seated) {
      const also = seededRows.get(entry.key);
      if (also !== undefined) seedWins(where, entry.key, entry.value, also);
    }
    return read;
  }
  if (independent) return read;
  const seededLines = splitLines(seeded);
  const head = seededLines.findIndex((line) => contentOf(line) === PACKAGE_TABLE);
  const end = headAt(seededLines, head + 1);
  const block = seededLines.slice(head, end);
  if (contentOf(seededLines[end]) === '') block.push(seededLines[end]);
  const lines = splitLines(read);
  lines.splice(headAt(lines, 0), 0, ...block);
  return lines.join(lineTerminator(read));
}

function writeTreeCards(project, writtenWheres) {
  const sections = snapshotSections(project);
  let written = 0;
  for (const [where, section] of sections) {
    if (where.split('/').pop() !== TREE_MANIFEST) continue;
    if (writtenWheres.has(`${project.id}\u0000${where}`)) continue;
    const place = join(mirrorRoot(project), ...where.split('/'));
    if (existsSync(place)) continue;
    const held = treeRowsResolved(project, section.text);
    mkdirSync(dirname(place), { recursive: true });
    writeFileSync(place, held, 'utf8');
    written += 1;
  }
  return written;
}

function seriesEdges(project, crates) {
  const stated = rowFeatures(readFileSync(treeFile(project, 'seed', crateCardOf(project)), 'utf8'));
  for (const crate of crates) {
    if (!stated.has(crate.key)) {
      throw new Error(
        `[sync-absorbed-members] patches/ requires \`${crate.key}\` of ${project.id}, and the card at ${crateCardOf(project)} states no row of ` +
          'it: a feature the mirror adds to a series is a feature of the row the tree states, so the tree states the row',
      );
    }
  }
  return crates.map((crate) => {
    const features = crate.features.filter((name) => !(stated.get(crate.key)?.has(name) ?? false));
    return features.length === 0 ? crate : { ...crate, features };
  });
}

function rowFeatures(text) {
  const held = new Map();
  for (const table of dependencyNames(text)) {
    for (const entry of tableEntries(text, table, TREE_MANIFEST)) {
      if (!held.has(entry.key)) held.set(entry.key, new Set());
      const stated = entry.value.match(/features\s*=\s*\[([^\]]*)\]/u);
      if (stated === null) continue;
      for (const name of featureNames(`[${stated[1]}]`)) held.get(entry.key).add(name);
    }
  }
  return held;
}

function dependencyNames(text) {
  return [...new Set(contentLines(text)
    .map((line) => line.trim().match(/^\[([^[\]]+)\]$/u)?.[1].trim() ?? '')
    .filter((head) => DEMANDED_TABLE.test(head)))];
}

function patchedCrates(projects) {
  return projects.flatMap((project) => seriesEdges(project, patchedCrateEdges(project)));
}

function patchedReach(text, crates, project) {
  return carriedPatchEdges(project, TREE_MANIFEST, text, crates);
}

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
      `[sync-absorbed-members] ${DECLARATION_PATH} carries no \`${EXCLUDED_FROM_VENDOR}\`, so nothing says what a tree's ` +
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
  const cards = mirrorTomlCards(project);
  const sources = [];
  for (const where of new Set([TREE_MANIFEST, crateCardOf(project)])) {
    const held = cards.get(where)?.text;
    if (held === undefined) continue;
    for (const row of patchTableRows(held)) {
      const stated = row.match(/\bpath\s*=\s*"([^"]*)"/);
      if (stated !== null) sources.push(stated[1].replace(/\\/g, '/').replace(/\/+$/, ''));
    }
  }
  return sources;
}

function buildRoot() {
  const at = targetDir();
  mkdirSync(at, { recursive: true });
  for (const name of HOST_ROOT_FILES) cpSync(join(REPOSITORY_ROOT, name), join(at, name));
  return at;
}

function landSeamSources() {
  for (const crate of SEAM_CRATES) {
    cpSync(join(REPOSITORY_ROOT, ...crate.split('/')), join(targetDir(), ...crate.split('/')), { recursive: true });
  }
}

function ownCrateMembers() {
  const base = dirname(rootCardPath());
  return SEAM_CRATES.map((crate) => {
    const placed = join(targetDir(), ...crate.split('/'));
    return `"${relative(base, placed).split(sep).join('/')}",`;
  });
}

function seedCard(text) {
  mkdirSync(dirname(rootCardPath()), { recursive: true });
  writeFileSync(rootCardPath(), text, 'utf8');
  return text;
}

export function rootCard() {
  const hostText = readFileSync(join(mirrorRoot(seriesHome()), TREE_MANIFEST), 'utf8');
  const expected = expectedSegments();
  const requests = expected.map(({ project }) => ({ project, keys: memberRequestKeys(project) }));
  const profiles = buildProfileLines(expected.map(({ project, segments }) => ({
    project,
    blocks: segments.profiles ?? [],
  })));
  const data = buildDependencyLines(expected.map(({ project }) => takeDependencyRows(project)));
  const singleSeries = oneSeriesEdges(expected.map(({ project, segments }) => ({
    snapshotName: `${project.id}/${crateCardOf(project)}`,
    rows: segments.patches,
  })), hostText);
  const members = memberLines([
    ...expected.flatMap(({ segments }) => segments.members ?? []),
    ...ownCrateMembers(),
  ]);
  const parts = [
    { at: 'workspace.package', rows: packageDataLines() },
    { at: 'workspace', rows: [...members, ...workspaceExcludes(expected)] },
    ...lintsParts(),
    { at: DEPENDENCIES_TABLE, rows: dependencyLines(data, requests) },
    { at: 'patch.crates-io', rows: patchLines(expected.flatMap(({ project, segments }) => (segments.patches ?? []).map((row) => landedRow(row, project))), [...singleSeries.values()].flatMap((held) => held.lines)) },
    ...profileParts(profiles),
    { attributes: absorbedProjects().map((project) => byteFidelityRegion(project)) },
  ];
  const card = writeRootCard(hostText, readFileSync(HOST_ATTRIBUTES, 'utf8'), parts);
  writeAttributes(card.attributes);
  return seedCard(card.manifest);
}

function expectedSegments() {
  const expected = [];
  for (const project of compiledProjects()) {
    const sourceName = `${project.id}/${snapshotMemberOf(project)}`;
    const written = readFileSync(treeFile(project, 'seed', crateCardOf(project)), 'utf8');
    const memberText = prunedSnapshot(written, staleSnapshotEntries(project, written, sourceName), sourceName);
    expected.push({ project, segments: buildExpectedSegments(project, memberText) });
  }
  return expected;
}

const INHERITED_FIELD = /^("?)([A-Za-z0-9_-]+)\1\.workspace\s*=\s*true\s*(?:#.*)?$/u;

function inheritedFields(text) {
  const fields = new Map();
  let head = '';
  for (const line of textLines(text)) {
    const stated = tableHead(line.trim());
    if (stated !== null) {
      head = stated;
      continue;
    }
    const field = head === 'package' ? line.trim().match(INHERITED_FIELD) : null;
    if (field === null) continue;
    if (fields.has(field[2])) {
      throw new Error(`[sync-absorbed-members] \`${field[2]}\` inherits twice in \`[package]\`, and one key stands once in the table it stands in`);
    }
    fields.set(field[2], true);
  }
  return fields;
}

function inDirectory(at, root) {
  return root !== '' && (at === root || at.startsWith(`${root}/`));
}

export function inheritedPackageFields(project, where, workspaceRoot) {
  const card = crateCardOf(project);
  const root = directoryOf(card);
  const at = directoryOf(where);
  if (at !== root && !inDirectory(at, root)) return new Map();
  const holder = workspaceRoot === root ? card : `${workspaceRoot}/${TREE_MANIFEST}`;
  const sourceName = `${project.id}/${holder}`;
  const written = readFileSync(treeFile(project, 'seed', holder), 'utf8');
  const memberText = prunedSnapshot(written, staleSnapshotEntries(project, written, sourceName), sourceName);
  const answers = new Map([...seedPackageData()]);
  for (const [key, held] of buildExpectedSegments(project, memberText).package ?? []) if (!answers.has(key)) answers.set(key, held);
  const fields = new Map();
  for (const field of inheritedFields(readFileSync(treeFile(project, 'seed', where), 'utf8')).keys()) {
    const held = answers.get(field);
    if (held === undefined) {
      throw new Error(
        `[sync-absorbed-members] ${where} of ${project.id} inherits \`${field}\` from the workspace card above it, and ${holder} states no ` +
          `\`${field}\` in \`[workspace.package]\`: a field a card inherits stands stated once, in the card that workspace root is`,
      );
    }
    fields.set(field, held);
  }
  return fields;
}

export function syncAbsorbedMembers({ quiet = false } = {}) {
  const landed = writeMemberCards();
  const stale = compiledProjects().flatMap((project) => {
    const written = readFileSync(treeFile(project, 'seed', crateCardOf(project)), 'utf8');
    return staleSnapshotEntries(project, written, `${project.id}/${snapshotMemberOf(project)}`);
  });
  buildRoot();
  landSeamSources();
  memberCache = null;
  rootCard();
  if (!quiet) {
    console.log(`[sync-absorbed-members] wrote the mirror card; ${landed.cards} member card(s) stand as their trees state them`);
  }
  return { cards: landed, stale };
}

function patchedRootCard(card) {
  const tree = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  const crates = patchedCrates(compiledProjects());
  const keyed = new Set();
  const fresh = crates.filter((crate) => (keyed.has(crate.key) ? false : keyed.add(crate.key)));
  return carriedRootRows(tree, card, fresh);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncAbsorbedMembers();
}
