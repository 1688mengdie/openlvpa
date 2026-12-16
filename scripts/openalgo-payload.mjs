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

const PLACEHOLDERS = ['API_KEY_PEPPER', 'APP_KEY', 'FERNET_SALT'];

function carried(where) {
  return !where.split(sep).some((part) => SKIPPED.includes(part));
}

function environmentOf(served) {
  const sample = join(served, SAMPLE);
  const stated = existsSync(sample) ? readFileSync(sample, 'utf8') : '';
  return `${stated
    .replace(/\r\n/gu, '\n')
    .split('\n')
    .map((line) => {
      const key = /^([A-Za-z_][A-Za-z0-9_]*)\s*=/u.exec(line);
      if (key === null || !PLACEHOLDERS.includes(key[1])) return line;
      return `${key[1]} = 'OPENALGO_PLACEHOLDER_${key[1]}_REGENERATE_BEFORE_USE'`;
    })
    .filter((line) => line !== '')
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
