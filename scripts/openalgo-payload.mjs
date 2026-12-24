#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { CARRIED_DIRECTORIES, layFresh, miniappBundlePlace, productRoot, takeRoot, workPath } from './absorbed-sources.mjs';
import { NODE_HOME, run } from './target-dir.mjs';

const FRONTEND_DIR = 'frontend';
const FRONTEND_DIST = 'dist';
const BACKEND_EXCLUDES = ['.claude', '.work', 'docs', 'evals', 'frontend', 'test', 'tests'];

function pythonBinary(root) {
  const wanted = process.platform === 'win32' ? 'python.exe' : join('bin', 'python3');
  const queue = [[root, 0]];
  while (queue.length > 0) {
    const [dir, depth] = queue.shift();
    const at = join(dir, wanted);
    if (existsSync(at)) return at;
    if (depth >= 3 || !existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) queue.push([join(dir, entry.name), depth + 1]);
    }
  }
  throw new Error(`[openalgo] no python interpreter under ${root}`);
}

function carriedBackend(from, target) {
  const parts = relative(from, target).split(/[\\/]/u).filter(Boolean);
  if (parts.some((part) => CARRIED_DIRECTORIES.includes(part) || part === '__pycache__')) return false;
  return parts[0] === undefined || !BACKEND_EXCLUDES.includes(parts[0]);
}

export function installOpenAlgoDependencies(project, environment) {
  const source = takeRoot(project);
  const staging = workPath('python-runtime');
  run('uv', ['python', 'install', '3.12', '--install-dir', staging], source, environment);
  const interpreter = pythonBinary(staging);
  run('uv', ['pip', 'install', '--python', interpreter, '-r', join(source, 'requirements.txt')], source, environment);
  const binDir = dirname(interpreter);
  const interpreterRoot = basename(binDir) === 'bin' ? dirname(binDir) : binDir;
  layFresh(interpreterRoot, join(miniappBundlePlace(project.id), 'runtime'));
}

export function buildOpenAlgoRuntime(project, environment) {
  const source = takeRoot(project);
  const bundle = miniappBundlePlace(project.id);
  const landed = join(bundle, 'backend');
  layFresh(source, landed, {
    dereference: true,
    filter: (target) => target === source || carriedBackend(source, target),
  });
  const frontend = join(source, FRONTEND_DIR);
  run('npm', ['ci'], frontend, environment);
  run('npm', ['run', 'build'], frontend, environment);
  layFresh(join(frontend, FRONTEND_DIST), join(landed, FRONTEND_DIR, FRONTEND_DIST));

  const sharedRuntime = join(productRoot(), 'resources', 'miniapps', 'runtime');
  const binaryName = process.platform === 'win32' ? 'node.exe' : 'node';
  mkdirSync(sharedRuntime, { recursive: true });
  cpSync(
    process.platform === 'win32' ? join(NODE_HOME, 'node.exe') : join(NODE_HOME, 'bin', 'node'),
    join(sharedRuntime, binaryName),
  );
}
