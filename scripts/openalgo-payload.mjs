#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, lstatSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { productRoot, takeRoot } from './absorbed-sources.mjs';
import { run } from './target-dir.mjs';
import { buildOpenAlgoMiniAppBundle } from './openalgo-miniapp.mjs';

function stripPythonCaches(dir) {
  for (const name of readdirSync(dir)) {
    const at = join(dir, name);
    const st = lstatSync(at);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) {
      if (name === '__pycache__') {
        rmSync(at, { recursive: true, force: true });
      } else {
        stripPythonCaches(at);
      }
    } else if (name.endsWith('.pyc')) {
      rmSync(at, { force: true });
    }
  }
}

export function installOpenAlgoDependencies(project, environment) {
  const source = takeRoot(project);
  const root = join(productRoot(), 'resources', 'miniapps', 'openalgo');
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const pythonDir = join(root, 'python');
  run('uv', ['python', 'install', '3.12', '--install-dir', pythonDir, '--no-bin'], source, environment);
  const home = readdirSync(pythonDir).find((name) => {
    const st = lstatSync(join(pythonDir, name));
    return name.startsWith('cpython-') && st.isDirectory() && !st.isSymbolicLink();
  });
  const pyExe = join(pythonDir, home, 'python.exe');
  run('uv', ['pip', 'install', '--python', pyExe, '--break-system-packages', '.'], source, environment);
  for (const name of readdirSync(pythonDir)) {
    const at = join(pythonDir, name);
    if (lstatSync(at).isSymbolicLink()) {
      try { unlinkSync(at); } catch { rmdirSync(at); }
    }
  }
  for (const name of readdirSync(join(pythonDir, home))) {
    renameSync(join(pythonDir, home, name), join(pythonDir, name));
  }
  rmdirSync(join(pythonDir, home));
  stripPythonCaches(pythonDir);
  for (const extra of ['test', 'idlelib', 'turtledemo', 'ensurepip']) {
    rmSync(join(pythonDir, 'Lib', extra), { recursive: true, force: true });
  }
  writeFileSync(join(root, 'python-path.txt'), 'python/python.exe', 'utf8');
}

export function buildOpenAlgoRuntime(project, environment) {
  const source = takeRoot(project);
  const root = join(productRoot(), 'resources', 'miniapps', 'openalgo');
  const app = join(root, 'app');
  cpSync(source, app, {
    recursive: true,
    filter: (from) => !/(^|[\\/])(\.git|\.github|\.venv|node_modules|__pycache__|\.env)([\\/]|$)/.test(from) && !lstatSync(from).isSymbolicLink(),
  });
  const frontend = join(app, 'frontend');
  const env = { ...environment, OPENUI_TELEMETRY_DISABLED: '1' };
  run('npm', ['ci'], frontend, env);
  run('npm', ['run', 'build'], frontend, env);
  buildOpenAlgoMiniAppBundle(frontend, env);
  rmSync(join(frontend, 'node_modules'), { recursive: true, force: true });
}

export function stampOpenAlgoBundleHash() {
  const dist = join(productRoot(), 'resources', 'miniapps', 'openalgo', 'app', 'frontend', 'miniapp-dist');
  const hasher = createHash('sha256');
  for (const name of ['entry.js', 'app.css']) {
    const at = join(dist, name);
    if (existsSync(at)) hasher.update(readFileSync(at));
  }
  const chunks = join(dist, 'chunks');
  if (existsSync(chunks)) {
    for (const name of readdirSync(chunks).filter((n) => n.endsWith('.js')).sort()) {
      hasher.update(readFileSync(join(chunks, name)));
    }
  }
  const uiPath = join(productRoot(), 'src', 'crates', 'contracts', 'product-domains', 'src', 'miniapp', 'builtin', 'assets', 'openalgo', 'ui.js');
  const ui = readFileSync(uiPath, 'utf8').replace(/__OPENALGO_PAYLOAD_HASH__/g, hasher.digest('hex'));
  writeFileSync(uiPath, ui, 'utf8');
}
