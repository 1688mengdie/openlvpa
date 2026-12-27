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
    args: [`${runtime}/app/mcp/mcpserver.py`],
    enabled: false,
    autoStart: false,
  };
}

export function mergeOpenAlgoMcpConfig(text, entry) {
  const root = text === null ? {} : JSON.parse(text);
  const current = root.mcp_servers;
  if (Array.isArray(current)) {
    if (!current.some((item) => item && item.id === 'openalgo')) {
      current.push({ id: 'openalgo', ...entry });
    }
  } else {
    const group = current && typeof current === 'object' ? current : {};
    const servers = group.mcpServers && typeof group.mcpServers === 'object' && !Array.isArray(group.mcpServers)
      ? group.mcpServers
      : {};
    if (!Object.prototype.hasOwnProperty.call(servers, 'openalgo')) {
      servers.openalgo = entry;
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
