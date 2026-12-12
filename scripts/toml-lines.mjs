export function readJsonText(text, sourceName) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${sourceName} is not readable as JSON (${error.message})`);
  }
}

export function tableHead(stated) {
  const single = /^\[([^[\]]*)\]$/u.exec(stated);
  if (single !== null) return single[1].trim();
  const array = /^\[\[([^[\]]*)\]\]$/u.exec(stated);
  return array === null ? null : array[1].trim();
}

export function readStringArray(text, key, sourceName) {
  const lines = text.split('\n');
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
    const trimmed = (line.endsWith('\r') ? line.slice(0, -1) : line).trim();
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
