#!/usr/bin/env node

import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { productRoot, takeRoot } from './absorbed-sources.mjs';
import { run } from './target-dir.mjs';

export function installOpenAlgoDependencies(project, environment) {
  const source = takeRoot(project);
  const root = join(productRoot(), 'resources', 'miniapps', 'openalgo');
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const pythonDir = join(root, 'python');
  run('uv', ['python', 'install', '3.12', '--install-dir', pythonDir, '--no-bin'], source, environment);
  const home = readdirSync(pythonDir).find((name) => name.startsWith('cpython-'));
  const pyExe = join(pythonDir, home, 'python.exe');
  run('uv', ['pip', 'install', '--python', pyExe, '--break-system-packages', '.'], source, environment);
  writeFileSync(join(root, 'python-path.txt'), join('python', home, 'python.exe'), 'utf8');
}

export function buildOpenAlgoRuntime(project, environment) {
  const source = takeRoot(project);
  const root = join(productRoot(), 'resources', 'miniapps', 'openalgo');
  const app = join(root, 'app');
  cpSync(source, app, {
    recursive: true,
    filter: (from) => !/(^|[\\/])(\.git|\.github|\.venv|node_modules|__pycache__|\.env)([\\/]|$)/.test(from),
  });
  const frontend = join(app, 'frontend');
  const env = { ...environment, OPENUI_TELEMETRY_DISABLED: '1' };
  run('npm', ['ci'], frontend, env);
  run('npm', ['run', 'build'], frontend, env);
  rmSync(join(frontend, 'node_modules'), { recursive: true, force: true });
}
