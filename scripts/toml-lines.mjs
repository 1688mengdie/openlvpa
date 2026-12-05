export function contentOf(line) {
  return line.endsWith('\r') ? line.slice(0, -1) : line;
}

export function lineTerminator(text) {
  return text.includes('\r\n') ? '\r' : '';
}

export function splitLines(text) {
  return text.split('\n');
}

export function tableLines(text, table, sourceName) {
  const lines = splitLines(text).map(contentOf);
  const header = `[${table}]`;
  const start = lines.findIndex((line) => line.trim() === header);
  if (start === -1) {
    throw new Error(`${sourceName}: no ${header} table found`);
  }
  const body = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\s*\[/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return body;
}

const TABLE_KEY = /^(\s*)((?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)(?:\.(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+))*)\s*=\s*(.*)$/;

const bareKey = (part) => {
  const quoted = part.match(/^"(.*)"$/) ?? part.match(/^'(.*)'$/);
  return quoted === null ? part : quoted[1];
};

/// The keys one line states, read off TOML's own key grammar: `a.b = v` states the key `b` inside the table `a`, the same
/// table `[a]` opens one level down from the one being read, so a dotted key and a header name one entry the same way.
export function tableEntries(text, table, sourceName) {
  const body = tableLines(text, table, sourceName);
  const entries = [];
  for (const line of body) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const match = line.match(TABLE_KEY);
    if (!match) {
      if (entries.length === 0) {
        throw new Error(`${sourceName}: ${table} starts with a line this reader cannot place: ${line}`);
      }
      entries[entries.length - 1].lines.push(line);
      continue;
    }
    const stated = match[2].replace(/\.\s+/g, '.').split('.').map(bareKey);
    const key = stated[0];
    const value = stated.length === 1
      ? match[3].trim()
      : `{ ${stated.slice(1).join('.')} = ${match[3].trim()} }`;
    entries.push({
      key,
      indent: match[1],
      value,
      lines: [line],
    });
  }
  return entries;
}

/// Every entry the tables whose name the caller names carry, read by the one key grammar this file states: a card states
/// `a.b = v` and `[a] b = v` as one entry, so a reader that walks tables asks this rather than matching keys of its own.
export function entriesOfTables(text, named, sourceName) {
  const entries = [];
  for (const line of splitLines(text).map(contentOf)) {
    const header = line.match(/^\s*\[([^\]]+)\]\s*$/);
    if (header === null || !named.test(header[1].trim())) continue;
    entries.push(...tableEntries(text, header[1].trim(), sourceName));
  }
  return entries;
}

export function readStringArray(text, key, sourceName) {
  const lines = splitLines(text);
  const open = new RegExp(`^\\s*${key}\\s*=\\s*\\[`);
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (open.test(lines[i])) {
      start = i + 1;
      break;
    }
  }
  if (start === -1) {
    throw new Error(`${sourceName}: no "${key} = [" array found`);
  }
  const entries = [];
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*\]/.test(line)) {
      return entries;
    }
    const trimmed = contentOf(line).trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    const match = trimmed.match(/^"([^"]+)"\s*,?$/);
    if (!match) {
      throw new Error(`${sourceName}:${i + 1}: expected a quoted path, found: ${trimmed}`);
    }
    entries.push(match[1]);
  }
  throw new Error(`${sourceName}: "${key}" array is not closed`);
}
