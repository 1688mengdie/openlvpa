#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { backend, landPayload, payloadPlace, segmentsOf, takeRoot } from './absorbed-sources.mjs';
import { run } from './target-dir.mjs';

const APP_DIR = 'backend';

const RUNTIME_DIR = ['python', 'current'];

const ENVIRONMENT_FILE = '.env';

const SAMPLE = '.sample.env';

const SKIPPED = ['.git', 'node_modules', '__pycache__', '.venv'];

const REWRITTEN = [
  ['CSP_FRAME_SRC', `"http://127.0.0.1:5000"`],
];

function carried(where) {
  return !where.split(sep).some((part) => SKIPPED.includes(part));
}

function environmentOf(served) {
  const sample = join(served, SAMPLE);
  const stated = existsSync(sample) ? readFileSync(sample, 'utf8') : '';
  const keys = stated
    .split(/\r?\n/u)
    .filter((line) => /^[A-Za-z_][A-Za-z0-9_]*\s*=/u.test(line))
    .map((line) => line.split('=')[0].trim());
  return `${keys
    .map((key) => {
      const rewritten = REWRITTEN.find(([held]) => held === key);
      if (rewritten !== undefined) return `${key} = ${rewritten[1]}`;
      return `${key} = ${JSON.stringify(`OPENALGO_PLACEHOLDER_${key}`)}`;
    })
    .join('\n')}\n`;
}

export function buildOpenAlgoPayload(project, environment) {
  const source = takeRoot(project);
  const stated = backend(project);
  const served = join(source, ...segmentsOf(stated.served));
  const requirements = join(source, ...segmentsOf(stated.requirements));
  const payload = payloadPlace();
  rmSync(payload, { recursive: true, force: true });
  mkdirSync(payload, { recursive: true });
  const app = join(payload, APP_DIR);
  cpSync(served, app, { recursive: true, dereference: true, filter: carried });
  cpSync(requirements, join(payload, 'requirements.txt'));
  const runtime = join(payload, ...RUNTIME_DIR);
  run('python', ['-m', 'venv', '--copies', runtime], payload, environment);
  const interpreter = join(
    runtime,
    process.platform === 'win32' ? 'Scripts' : 'bin',
    process.platform === 'win32' ? 'python.exe' : 'python3',
  );
  run(interpreter, ['-m', 'pip', 'install', '--no-warn-script-location', '-r', join(payload, 'requirements.txt')], payload, environment);
  const text = environmentOf(served);
  for (const name of [SAMPLE, ENVIRONMENT_FILE]) writeFileSync(join(app, name), text, 'utf8');
  landPayload(payload, project);
  rmSync(payload, { recursive: true, force: true });
}
