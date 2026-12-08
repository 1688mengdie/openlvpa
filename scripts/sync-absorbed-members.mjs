#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { entriesOfTables, contentOf, lineTerminator, readJsonText, splitLines, tableEntries } from './toml-lines.mjs';
import { OWN_DEPENDENCIES, SEAM_CRATES } from './own-crates.mjs';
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
  featureNames,
  frontendRoots,
  mechanism,
  memberCard,
  memberLanding,
  mirrorRoot,
  mirrorTomlCards,
  mirrorWorkspaceRoot,
  nativeOnlyCards,
  patchedCrateEdges,
  rootCardPath,
  rootDependencyKeys,
  shellDirectory,
  snapshotMemberOf,
  snapshotMemberText,
  snapshotSections,
  stripManifest,
  treeFile,
  workspaceEntry,
  workspaceRow,
} from './absorbed-sources.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOST_ROOT = resolve(__dirname, '..');
const ROOT_SEED = join(HOST_ROOT, 'Cargo.toml');
const HOST_ATTRIBUTES = join(HOST_ROOT, '.gitattributes');

const HOST_ROOT_FILES = ['rust-toolchain.toml', '.npmrc'];

const LANDED_EDGES = join(__dirname, 'extended-dependencies.json');

const SNAPSHOT_MARKER = '# >>> lvpa-snapshot';

const VENDOR_DIRECTORY = 'vendor';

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

const TABLE_KEY = /^(\s*)((?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)(?:\.(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+))*)\s*=\s*(.*)$/;

const bareKey = (part) => part.match(/^"(.*)"$/)?.[1] ?? part.match(/^'(.*)'$/)?.[1] ?? part;

function rowsOf(lines) {
  const held = new Map();
  for (const line of lines) {
    const assigned = line.trim().match(TABLE_KEY);
    if (assigned === null) continue;
    const key = assigned[2].split('.').map(bareKey).pop();
    if (!held.has(key)) held.set(key, []);
    held.get(key).push(line.trim());
  }
  return held;
}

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

function tableRowsStated(lines) {
  const held = [];
  for (let at = 0; at < lines.length; at += 1) {
    const rowed = lines[at];
    const assigned = rowed.match(CARD_ROW);
    if (assigned === null) {
      if (uncommented(rowed).trim() !== '') held.push(rowed);
      continue;
    }
    held.push(rowed);
    if (opensSpan(rowed)) at = listRows(lines, at).after - 1;
  }
  return held;
}

function statedInTable(rows) {
  const held = new Map();
  for (const row of rows) {
    const assigned = row.match(CARD_ROW);
    const key = assigned === null ? null : dottedKey(row);
    if (!held.has(key)) held.set(key, []);
    held.get(key).push(row);
  }
  return held;
}

const rowInTable = (row) => {
  const assigned = row.match(CARD_ROW);
  if (assigned === null) return null;
  const names = assigned[2].split('.').map(bareKeyOf);
  return names.length === 1 ? names[0] : names.slice(0, -1).join('.');
};

function segmentRows(rows, card) {
  const carded = new Set(card.map(rowInTable).filter((key) => key !== null));
  const stated = statedInTable(rows);
  for (const [key, held] of stated) {
    if (key !== null && !carded.has(key) && held.filter((row) => row.match(CARD_ROW) !== null).length > 1) {
      const twice = `root card: \`${key}\` stands twice in one table across the segments this step writes, and one key stands once in the table it stands in`;
      throw new Error(twice);
    }
  }
  const listed = new Set([...statedRows(rows)].filter(([, held]) => held.form === 'list').map(([key]) => key));
  return rows.filter((row) => {
    const key = row.match(CARD_ROW) === null ? null : dottedKey(row);
    return key === null || !carded.has(key) || listed.has(key);
  });
}

function tableRows(lines, parts) {
  const stated = statedRows(lines);
  const written = new Map();
  for (const part of parts) {
    for (const row of statedRows(part).values()) {
      written.set(row.key, [...(written.get(row.key) ?? []), row]);
    }
  }
  const rows = [];
  for (const [key, held] of stated) {
    const opened = written.get(key) ?? [];
    if (held.form === 'value') {
      rows.push(...held.rows);
      continue;
    }
    const kept = entriesOf({ rows: held.rows }, opened);
    rows.push(...(kept.length === 0 ? [held.opening, ']'] : listRow(held.opening, kept)));
  }  for (const [key, opened] of written) {
    if (stated.has(key)) continue;
    rows.push(...(opened.length === 1 && opened[0].form === 'value' ? opened[0].rows : listRow(opened[0].opening, entriesOf({ rows: [] }, opened))));
  }
  return rows;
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

function ownDependencyLines(absorbed) {
  const gathered = new Map();
  for (const [crate, entries] of OWN_DEPENDENCIES) {
    for (const [key, value] of entries) {
      if (absorbed.built.has(key)) continue;
      const held = gathered.get(key);
      if (held === undefined) {
        gathered.set(key, { value: statedValue(value), crates: [crate] });
        continue;
      }
      held.crates.push(crate);
    }
  }
  const built = new Map([...gathered].map(([key, { value }]) => [key, value]));
  const blocks = [...gathered].flatMap(([key, { crates }]) => [`# ${key} is read by ${crates.join(' and ')}`, renderDependency(key, built.get(key))[0]]);
  const foot = [
    '# The entries this repository\'s own crates read through `workspace = true`.',
    '# They are stated here beside the rows the take writes: a key stands in this table once.',
  ];
  return { blocks, built, foot };
}

function dependencyLines(absorbed, own) {
  const rows = new Map(absorbed.built);
  for (const [key, value] of own.built) if (!rows.has(key)) rows.set(key, value);
  return [
    ...dataNote(),
    ...renderDependencyRows(new Map([...rows].filter(([key]) => !own.built.has(key)))),
    ...own.blocks,
    ...own.foot,
  ];
}

function memberLines(absorbed, own) {
  return [
    '# The members below stand here as one list: the trees list their own and this repository lists the crates it keeps beside them.',
    'members = [',
    ...[...new Set(absorbed)],
    ...own,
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

function workspaceExcludes(expected) {
  const excludes = [...new Set(expected.flatMap(({ segments }) => segments.excludes ?? []))];
  return excludes.length === 0 ? [] : ['exclude = [', ...excludes, ']'];
}

function profileParts(profiles) {
  const parts = [];
  for (const line of profiles ?? []) {
    if (CARD_SECTION.test(line)) parts.push({ at: lineHead(line), rows: [] });
    else if (parts.length !== 0) parts[parts.length - 1].rows.push(line);
  }
  return parts;
}

function cardLine(line, head) {
  const stated = CARD_LINE(line).replace(/\r/g, '');
  if (!stated.trim().startsWith('#') && CARD_SECTION.test(stated)) return { head: lineHead(stated), stated };
  const assigned = stated.match(TABLE_KEY);
  const opened = assigned === null ? head : assigned[2].split('.').slice(0, -1).map(bareKey).join('.');
  return { head: opened === '' ? head : opened, stated };
}

function cardSections(lines) {
  const sections = new Map([['', []]]);
  let head = '';
  for (const line of lines) {
    const read = cardLine(line, head);
    head = read.head;
    if (!sections.has(head)) sections.set(head, []);
    const opens = CARD_SECTION.test(read.stated) && !read.stated.trim().startsWith('#');
    if (!opens) sections.get(head).push(read.stated);
  }
  return sections;
}

function mergedCard(hostText, blocks) {
  const sections = cardSections(splitLines(hostText).map(CARD_LINE));
  const card = new Map([...sections].map(([head, lines]) => [head, tableRowsStated(lines)]));
  const parts = new Map();
  for (const block of blocks) {
    const stated = segmentRows(block.rows, card.get(block.at) ?? []);
    parts.set(block.at, [...(parts.get(block.at) ?? []), stated]);
    if (!sections.has(block.at)) sections.set(block.at, []);
  }
  const root = tableRows(sections.get('') ?? [], parts.get('') ?? []);
  const rows = root.length === 0 ? [] : [...root, ''];
  for (const [head, lines] of sections) {
    if (head === '') continue;
    rows.push(`[${head}]`, ...tableRows(lines, parts.get(head) ?? []), '');
  }
  return rows;
}

function writeRootCard(manifestText, attributesText, parts) {
  const terminator = lineTerminator(manifestText);
  const manifest = mergedCard(manifestText, parts.filter((part) => part.at !== undefined));
  const attributes = [...attributesText.split(/\r?\n/).filter((line) => line !== ''), ...parts.flatMap((part) => part.attributes ?? [])];
  return { manifest: manifest.map((line) => line + terminator), attributes };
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
  const landing = cardBase(mirrorRoot(project));
  return [`${landing === '' ? '' : `${landing}/`}** -text`];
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
  if (rooted.length === 1) return `${open}${workspaceRow(rooted[0], relative(mirrorRoot(rooted[0]), resolve(mirrorRoot(rooted[0]), normalized)))}${close}`;
  if (below.length !== 0) return `${open}${workspaceRow(below[0], normalized)}${close}`;
  return `${open}${localPath(normalized, line, project)}${close}`;
}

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
  return compiledProjects().filter((project) => {
    const root = memberLanding(project, '').split('/').filter((part) => part !== '');
    return root.every((segment, at) => base[at] === segment);
  });
}

function treeNamedIn(line) {
  const normalized = line.replace(/\\/g, '/');
  const named = compiledProjects().filter((project) => normalized.includes(project.id));
  if (named.length > 1) {
    throw new Error(
      `[sync-absorbed-members] ${JSON.stringify(line.trim())} names ${named.map((one) => one.id).join(' and ')}, and one ` +
        'line of a card stands on one tree',
    );
  }
  return named;
}

function entryReachesShell(project) {
  const root = crateMemberEntry(project);
  return statedTargets(project, snapshotMemberText(project)).some((entry) => entry === root || entry.startsWith(`${root}/`));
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
        ? { ...value, path: cardPath(value.path, cardBase(mirrorRoot(home))) }
        : value;
      return { key: entry.key, form: placed.form, fields: placed.fields, path: placed.path, stated: placed.stated, trail: entry.trail ?? '' };
    }),
    ...directDependencyEntries(),
  ];
}

const INHERITED_PACKAGE_ROW = /^\s*([A-Za-z0-9_-]+)\.workspace\s*=\s*true\s*(?:#.*)?$/u;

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

function rootCardKeys() {
  return new Set(['version', ...packageKeysOf(readFileSync(ROOT_SEED, 'utf8'))]);
}

function packageKeysItLeaves(memberText) {
  const keys = rootCardKeys();
  return packageKeysOf(memberText).filter((key) => !keys.has(key));
}

function spanned(lines, from, opened) {
  const folded = [opened];
  for (let at = from + 1; at < lines.length; at += 1) {
    folded.push(lines[at].trim());
    if (closingBrace(folded.join(' ')) !== -1) break;
  }
  return folded.join(' ');
}

function directDependencyEntries() {
  const entries = [];
  for (const project of compiledProjects()) {
    const snapshotName = `${project.id}/${crateCardOf(project)}`;
    const edge = { project, snapshotName };
    for (const { where, text } of memberTexts(project)) {
      const directory = where.split('/').slice(0, -1).join('/').replace(/^\.\//, '');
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
        const value = dependencyValue({ key, value: strip }, edge);
        if (value.form !== 'Path') continue;
        const landed = landedSeries()[key] ?? null;
        const read = landed === null ? value : mergedRow(value, landed);
        if (read.form !== 'Path') continue;
        const placed = cardPath(read.path, cardBase(join(mirrorRoot(project), directory)));
        entries.push({ key, ...read, path: placed, trail, origin: 'card', from: snapshotName });
      }
    }
  }
  return entries;
}

function renamedPackage(value) {
  const named = value.match(/package\s*=\s*"([^"]*)"/);
  return named === null ? '' : named[1];
}

function reRootedRow(row, where, project) {
  const found = /\bpath\s*=\s*"([^"]*)"/u.exec(row);
  if (found === null) return row;
  const stated = found[1].replace(/\\/gu, '/');
  if (/^[A-Za-z]:\//.test(stated) || stated.startsWith('/')) return row;
  const parts = cardBase(mirrorRoot(project)).split('/').filter((part) => part !== '' && part !== '.');
  const at = where.split('/').filter((part) => part !== '' && part !== '.').slice(0, -1);
  parts.push(...at);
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

function inheritedRow(stated) {
  return /(?:^|[{,])\s*(?:[A-Za-z0-9_-]+\.)?workspace\s*=\s*true\b/.test(stated.replace(/\s*\n\s*/g, ' '));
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

function statedValue(stated) {
  return fieldsOf(stated);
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

function renderDependency(key, value) {
  const { fields } = value;
  const row = fields.size === 1 && fields.has('version') ? fields.get('version') : `{ ${fieldRow(fields)} }`;
  return [`${key} = ${row}${value.trail ?? ''}`];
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
    if (named[3] !== lands || named[1] !== packageName) continue;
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

function hostStatedKeys(project) {
  const at = treeFile(project, 'take', crateCardOf(project));
  const lines = splitLines(readFileSync(at, 'utf8'));
  const head = lines.findIndex((line) => contentOf(line).trim() === `[${DEPENDENCIES_TABLE}]`);
  if (head === -1) {
    throw new Error(
      `[sync-absorbed-members] ${at} carries no [${DEPENDENCIES_TABLE}], and the keys the tree root answers for itself stand ` +
        'in that table',
    );
  }
  return new Set(lines.map((line, at) => (at > head ? patchKey(contentOf(line)) : null)).filter((key) => key !== null));
}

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
  return { blocks: [], built: new Map([...merged].sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0))), foot: [] };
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
  return kept.join('\n');
}

function outsideShell(project, entries) {
  if (mechanism(project) !== 'single-crate') return entries;
  const directory = shellDirectory(project);
  if (directory === '') return entries;
  return entries.filter((entry) => (entry === '.' ? '' : entry).replace(/\/+$/, '') !== directory);
}

function packageDataLines(expected) {
  const rows = [];
  const carried = new Map();
  for (const { project, segments } of expected) {
    for (const [key, value] of segments.package ?? []) {
      if (LICENCE_KEYS.has(key)) continue;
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
  const crateCard = snapshotSections(project).get(crateCardOf(project))?.text ?? '';
  const edgesText = memberEdgesText(project, commands, memberText, crateCard);
  const edge = { project, snapshotName };
  const packageName = commands ? nameInTable(memberText, 'workspace.package') : null;
  const packageRows = commands
    ? entriesOfTables(memberText, /^workspace\.package$/, snapshotName)
      .filter((entry) => !(entry.key === 'name' && packageName !== null) && !LICENCE_KEYS.has(entry.key))
      .map((entry) => [entry.key, entry.value.trim()])
    : [];
  const packageKeys = packageKeysItLeaves(memberText);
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
      members: outsideShell(project, statedMember(members, upstreamExcludes)).map((entry) => `"${workspaceEntry(project, entry)}",`),
      excludes: [
        ...upstreamExcludes.filter((entry) => entry !== '.').map((entry) => `"${workspaceEntry(project, entry)}",`),
        ...excludedCratesOf(project).map((entry) => `"${workspaceEntry(project, entry)}",`),
      ],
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
    packageKeys,
    attributes: byteFidelityRows(project),
  };
}

function treeTableKeptOff(project) {
  return mechanism(project) === 'cargo-workspace';
}

function treeTablesResolved(text) {
  const lines = treeLines(text).map(CARD_LINE);
  return treeWithout(lines, treeTableHeads(lines).filter((table) => TREE_EDGE_TABLE.test(table.head)).map((table) => table.at)).join('\n');
}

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
  return cardEdgesOff(text, withheldEdges(below.slice(0, -1).join('/')));
}

function withheldEdges(crate) {
  return [...landedFace('series').entries()]
    .flatMap(([name, rows]) => rows.map((row) => ({ edge: name, on: row.at })))
    .filter((row) => row.on === crate)
    .map((row) => [row.edge, null]);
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

function memberSeries(project, where, series) {
  if (!series.has(crateCardOf(project))) return null;
  const held = snapshotSections(project).get(crateCardOf(project))?.text ?? '';
  if (held === '') return null;
  const listed = JSON.stringify(where.split('/').slice(0, -1).join('/'));
  const named = splitLines(held).map(contentOf).find((line) => line.trim() === `${listed},`);
  if (named !== undefined) return named.match(/\bversion\s*=\s*"([^"]+)"/)?.[1] ?? null;
  return packageRow(splitLines(held).map(contentOf)).match(/\bversion\s*=\s*"([^"]+)"/)?.[1] ?? null;
}

function packageRow(lines) {
  const open = lines.findIndex((line) => line.trim() === '[workspace.package]');
  if (open < 0) return '';
  const end = lines.findIndex((line, index) => index > open && line.trim().startsWith('['));
  return lines.slice(open + 1, end < 0 ? lines.length : end).join(' ');
}

function cardFieldsWithoutLicenceFile(text) {
  return text.split(/(?<=\n)/u).filter((line) => !/^\s*license-file(?:\.workspace)?\s*=/u.test(line)).join('');
}

function rootTablesCard(project) {
  const card = readFileSync(treeFile(project, 'take', crateCardOf(project)), 'utf8');
  const stated = rootDependencyKeys(card);
  const facets = treeCard(treeRowsResolved(project, treeTablesResolved(card)));
  const tables = splitLines(facets).map(contentOf);
  const open = tables.findIndex((line) => line.trim() === `[${DEPENDENCIES_TABLE}]`);
  const close = open === -1 ? -1 : nextHeader(tables, open + 1);
  const edges = patchTableRows(memberEdgesText(project, true, snapshotMemberText(project), card));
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
  const at = join(mirrorRoot(project), ...where.split('/').filter((part) => part !== '' && part !== '.'));
  if (where === TREE_MANIFEST && treeTableKeptOff(project)) {
    return patchedReach(rootTablesCard(project), crates, project);
  }
  const statements = snapshotSections(project);
  const stated = treeCard(text, memberSeries(project, where, new Set(statements.keys())));
  const card = cardFieldsWithoutLicenceFile(stated);
  const drawn = oneSeriesCard(
    where,
    at.split(/[\\/]/).join('/').endsWith(nativeOnlyCards()[0])
      ? cardEdgesOff(card, NATIVE_ONLY_EDGES.map((edge) => [treeEdgeName(edge), edge]))
      : card,
  );
  return drawn;
}

function treeRootText(project) {
  const card = snapshotSections(project).get(crateCardOf(project))?.text ?? '';
  return `${treeCard(treeRowsResolved(project, treeTablesResolved(card)))}\n`;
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
  for (const { project } of stated.values()) pruneVendor(project);
  return { cards: stated.size, written };
}

function writeTreeCards(project, writtenWheres) {
  const sections = snapshotSections(project);
  const series = new Set(sections.keys());
  let written = 0;
  for (const [where, section] of sections) {
    if (where.split('/').pop() !== TREE_MANIFEST) continue;
    if (writtenWheres.has(`${project.id}\u0000${where}`)) continue;
    const place = join(mirrorRoot(project), ...where.split('/'));
    if (existsSync(place)) continue;
    const held = memberVersionCard(section.text, memberSeries(project, where, series));
    mkdirSync(dirname(place), { recursive: true });
    writeFileSync(place, held, 'utf8');
    written += 1;
  }
  return written;
}

function patchedCrates(projects) {
  return projects.flatMap((project) => patchedCrateEdges(project));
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

function rootCardText() {
  return readFileSync(ROOT_SEED, 'utf8');
}

function writeRootText(text) {
  writeFileSync(rootCardPath(), text, 'utf8');
}

function buildRoot() {
  const at = mirrorWorkspaceRoot();
  mkdirSync(at, { recursive: true });
  for (const name of HOST_ROOT_FILES) cpSync(join(HOST_ROOT, name), join(at, name));
  return at;
}

function landSeamSources() {
  for (const crate of SEAM_CRATES) {
    cpSync(join(HOST_ROOT, ...crate.split('/')), join(mirrorWorkspaceRoot(), ...crate.split('/')), { recursive: true });
  }
}

function ownCrateMembers() {
  return SEAM_CRATES.map((crate) => `"${crate}",`);
}

export function rootCard() {
  const expected = expectedSegments();
  const profiles = buildProfileLines(expected.map(({ project, segments }) => ({
    project,
    blocks: segments.profiles ?? [],
  })));
  const data = buildDependencyLines(expected.map(({ project, segments }) => ({
    snapshotName: `${project.id}/${crateCardOf(project)}`,
    entries: segments.dependencies ?? [],
  })), hostStatedKeys(expected.find(({ project }) => project.id === SERIES_HOME).project));
  const owned = ownDependencyLines(data);
  const hostText = rootCardText();
  const singleSeries = oneSeriesEdges(expected.map(({ project, segments }) => ({
    snapshotName: `${project.id}/${crateCardOf(project)}`,
    rows: segments.patches,
  })), hostText);
  const members = memberLines(
    expected.flatMap(({ segments }) => segments.members ?? []),
    ownCrateMembers(),
  );
  const parts = [
    { at: 'workspace', rows: [...members, ...workspaceExcludes(expected)] },
    { at: DEPENDENCIES_TABLE, rows: dependencyLines(data, owned) },
    { at: 'workspace.package', rows: packageDataLines(expected) },
    { at: 'patch.crates-io', rows: patchLines(expected.flatMap(({ segments }) => segments.patches ?? []), [...singleSeries.values()].flatMap((held) => held.lines)) },
    ...profileParts(profiles),
    { attributes: expected.flatMap(({ segments }) => segments.attributes ?? []) },
  ];
  const hostAttributes = readFileSync(HOST_ATTRIBUTES, 'utf8');
  const rows = writeRootCard(hostText, hostAttributes, parts);
  const attributes = rows.attributes.join('\n');
  if (attributes !== hostAttributes) writeFileSync(HOST_ATTRIBUTES, attributes, 'utf8');
  return patchedRootCard(rows.manifest.join('\n'));
}

function expectedSegments() {
  const expected = [];
  for (const project of compiledProjects()) {
    const sourceName = `${project.id}/${snapshotMemberOf(project)}`;
    const written = readFileSync(treeFile(project, 'take', crateCardOf(project)), 'utf8');
    const memberText = prunedSnapshot(written, staleSnapshotEntries(project, written, sourceName), sourceName);
    expected.push({ project, segments: buildExpectedSegments(project, memberText) });
  }
  return expected;
}

export function syncAbsorbedMembers({ quiet = false } = {}) {
  const landed = writeMemberCards();
  const stale = compiledProjects().flatMap((project) => {
    const written = readFileSync(treeFile(project, 'take', crateCardOf(project)), 'utf8');
    return staleSnapshotEntries(project, written, `${project.id}/${snapshotMemberOf(project)}`);
  });
  buildRoot();
  landSeamSources();
  writeRootText(rootCard());
  if (!quiet) {
    console.log(`[sync-absorbed-members] wrote the mirror card; ${landed.cards} member card(s) stand as their trees state them`);
  }
  return { cards: landed, stale };
}

function patchedRootCard(text) {
  const tree = absorbedProjects().find((entry) => entry.id === SERIES_HOME);
  const crates = patchedCrates(compiledProjects());
  const keyed = new Set();
  const fresh = crates.filter((crate) => (keyed.has(crate.key) ? false : keyed.add(crate.key)));
  return carriedRootRows(tree, text, fresh);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--help')) {
    const header = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    const block = header.indexOf('/**');
    console.log(block === -1 ? 'sync-absorbed-members: no header block' : header.slice(block, header.indexOf('*/', block) + 2));
  } else {
    const face = join(__dirname, 'sync-absorbed-frontend.mjs');
    import(pathToFileURL(face).href)
      .then((held) => {
        syncAbsorbedMembers();
        held.writeFrontendCard();
      })
      .catch((error) => {
        process.stderr.write(`[sync-absorbed-members] ${error.message}\n`);
        process.exit(1);
      });
  }
}
