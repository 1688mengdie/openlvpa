import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function userConfigRoot(environment = process.env) {
  if (environment.OPENBITFUN_USER_ROOT) return environment.OPENBITFUN_USER_ROOT;
  if (environment.OPENBITFUN_E2E_USER_ROOT) return environment.OPENBITFUN_E2E_USER_ROOT;
  const appdata = environment.APPDATA || process.env.APPDATA;
  return appdata ? join(appdata, 'openbitfun') : null;
}

export function openAlgoMcpEntry(userRoot) {
  const runtime = join(userRoot, 'data', 'miniapps', 'openalgo').replaceAll('\\', '/');
  return {
    name: 'OpenAlgo',
    type: 'local',
    command: `${runtime}/python/python.exe`,
    args: [`${runtime}/app/mcp/mcpserver.py`, '', 'http://127.0.0.1:18741'],
    enabled: false,
    autoStart: false,
  };
}

function isSeedManagedEntry(existing, entry) {
  if (!existing || typeof existing !== 'object' || Array.isArray(existing)) return false;
  const expectedCommand = entry.command.toLowerCase();
  const scriptPath = entry.args[0].toLowerCase();
  const command = typeof existing.command === 'string' ? existing.command.replaceAll('\\', '/').toLowerCase() : '';
  if (command === expectedCommand) return true;
  if ((command.endsWith('/python.exe') || command === 'python.exe') && command.includes('data/miniapps/openalgo')) {
    return true;
  }
  if (Array.isArray(existing.args)) {
    return existing.args.some((arg) => {
      const value = typeof arg === 'string' ? arg.replaceAll('\\', '/') : '';
      return value === entry.args[0] || value.toLowerCase() === scriptPath
        || (value.toLowerCase().endsWith('/app/mcp/mcpserver.py') && value.toLowerCase().includes('data/miniapps/openalgo'));
    });
  }
  return false;
}

function refreshManagedEntry(existing, entry) {
  const current = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {};
  const next = { ...entry, ...current };
  next.name = entry.name;
  next.type = entry.type;
  next.command = entry.command;
  const currentArgs = Array.isArray(current.args) ? current.args : [];
  const key = typeof currentArgs[1] === 'string' && currentArgs[1] ? currentArgs[1] : '';
  next.args = [entry.args[0], key, typeof currentArgs[2] === 'string' && currentArgs[2] ? currentArgs[2] : entry.args[2]];
  next.enabled = key ? Boolean(current.enabled) : false;
  next.autoStart = key ? Boolean(current.autoStart) : false;
  return next;
}

export function mergeOpenAlgoMcpConfig(text, entry) {
  const root = text === null ? {} : JSON.parse(text);
  if (!root || typeof root !== 'object' || Array.isArray(root)) {
    throw new Error('app.json root must be a JSON object');
  }
  const current = root.mcp_servers;
  if (Array.isArray(current)) {
    const index = current.findIndex((item) => item && item.id === 'openalgo');
    if (index === -1) {
      current.push({ id: 'openalgo', ...entry, location: 'user' });
    } else if (isSeedManagedEntry(current[index], entry)) {
      current[index] = { ...refreshManagedEntry(current[index], entry), id: 'openalgo', location: current[index].location || 'user' };
    }
  } else {
    const group = current && typeof current === 'object' ? current : {};
    const servers = group.mcpServers && typeof group.mcpServers === 'object' && !Array.isArray(group.mcpServers)
      ? group.mcpServers
      : {};
    const existing = servers.openalgo;
    if (!Object.prototype.hasOwnProperty.call(servers, 'openalgo')) {
      servers.openalgo = entry;
    } else if (isSeedManagedEntry(existing, entry)) {
      servers.openalgo = refreshManagedEntry(existing, entry);
    }
    group.mcpServers = servers;
    root.mcp_servers = group;
  }
  return `${JSON.stringify(root, null, 2)}\n`;
}

export function configureOpenAlgoMcp(environment = process.env) {
  const root = userConfigRoot(environment);
  if (!root) throw new Error('Cannot resolve OpenBitFun user config root');
  const file = join(root, 'config', 'app.json');
  const before = existsSync(file) ? readFileSync(file, 'utf8') : null;
  const after = mergeOpenAlgoMcpConfig(before, openAlgoMcpEntry(root));
  if (before === after) return file;
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, after, 'utf8');
  renameSync(temp, file);
  return file;
}
