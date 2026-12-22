#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  backend,
  dropJudgedPackages,
  layFresh,
  landPayload,
  miniappBundlePlace,
  payloadLanding,
  pruneJudged,
  segmentsOf,
  takeRoot,
} from './absorbed-sources.mjs';
import { run } from './target-dir.mjs';

const RUNTIME_DIR = ['python', 'current'];

const SYNC_ARGS = ['sync'];

const FRONTEND_DIR = 'frontend';

const FRONTEND_DIST = 'dist';

const FRONTEND_INSTALL = ['ci'];

const FRONTEND_BUILD = ['run', 'build'];

function seated(project) {
  const source = takeRoot(project);
  const stated = backend(project);
  return {
    source,
    served: join(source, ...segmentsOf(stated.served)),
    landed: payloadLanding(project),
    runtime: join(miniappBundlePlace(project.id), ...RUNTIME_DIR),
  };
}

export function installOpenAlgoDependencies(project, environment) {
  const held = seated(project);
  stripPytestSection(held.source);
  mkdirSync(dirname(held.runtime), { recursive: true });
  run('uv', [...SYNC_ARGS, '--project', held.source], held.source, {
    ...environment,
    UV_PROJECT_ENVIRONMENT: held.runtime,
  });
}

function stripJudgment(...places) {
  for (const place of places) {
    pruneJudged(place);
  }
}

const PYTEST_SECTION = '[tool.pytest.ini_options]';

function cutPytestSection(text) {
  const lines = text.split('\n');
  const head = lines.findIndex((line) => line.trim() === PYTEST_SECTION);
  if (head < 0) return text;
  let end = head + 1;
  while (end < lines.length && !lines[end].startsWith('[')) end += 1;
  let start = head;
  while (start > 0 && lines[start - 1].startsWith('#')) start -= 1;
  lines.splice(start, end - start);
  return lines.join('\n');
}

const PYTEST_NAMES = '(pytest|pytest-timeout|pytest-asyncio)';

const PYTEST_DEPENDENCY = new RegExp(`^\\s*"${PYTEST_NAMES}(\\[[^\\]]*\\])?(==|>=|~=|<=|>|<|!=)`);

const PYTEST_LOCK_ENTRY = new RegExp(`^\\s*\\{ name = "${PYTEST_NAMES}"[^}]*\\},$`);

const PYTEST_LOCK_BLOCK = new RegExp(`^name = "${PYTEST_NAMES}"$`);

function cutPytestDependencies(text) {
  const lines = text.split('\n');
  return lines.filter((line) => !PYTEST_DEPENDENCY.test(line)).join('\n');
}

function cutPytestGroups(text) {
  const lines = text.split('\n');
  const held = [];
  let dropping = false;
  for (const line of lines) {
    if (dropping) {
      if (line === ']') {
        dropping = false;
        continue;
      }
      if (!PYTEST_DEPENDENCY.test(line)) held.push(line);
      continue;
    }
    held.push(line);
    if (/^[A-Za-z0-9_-]+ = \[$/u.test(line)) dropping = true;
  }
  return held.join('\n');
}

function cutLockEntries(text) {
  const lines = text.split('\n');
  const held = [];
  let dropping = false;
  for (const line of lines) {
    if (dropping) {
      if (line === ']') {
        dropping = false;
        held.push(line);
      }
      continue;
    }
    if (/^[A-Za-z0-9_-]+ = \[$/u.test(line)) {
      dropping = true;
      held.push(line);
      continue;
    }
    if (PYTEST_LOCK_ENTRY.test(line)) continue;
    held.push(line);
  }
  return held.join('\n');
}

function cutLockBlocks(text) {
  const lines = text.split('\n');
  const kept = [];
  let block = [];
  let dropping = false;
  const flush = () => {
    if (block.length === 0) return;
    kept.push(...block);
    block = [];
  };
  for (const line of lines) {
    if (dropping) {
      if (line === '') dropping = false;
      continue;
    }
    if (line === '[[package]]') {
      flush();
      block.push(line);
      continue;
    }
    if (block.length === 0) {
      kept.push(line);
      continue;
    }
    if (line === '') {
      flush();
      kept.push(line);
      continue;
    }
    block.push(line);
    if (PYTEST_LOCK_BLOCK.test(line)) dropping = true;
  }
  flush();
  return kept.join('\n');
}

function cutLock(text) {
  return cutLockBlocks(cutLockEntries(text));
}

function stripPytestSection(...places) {
  for (const place of places) {
    for (const file of ['pyproject.toml', 'uv.lock']) {
      const at = join(place, file);
      if (!existsSync(at)) continue;
      const text = readFileSync(at, 'utf8');
      const cut = file === 'pyproject.toml'
        ? cutPytestGroups(cutPytestDependencies(cutPytestSection(text)))
        : cutLock(text);
      if (cut !== text) writeFileSync(at, cut, 'utf8');
    }
  }
}

export function buildOpenAlgoRuntime(project, environment) {
  const held = seated(project);
  stripJudgment(held.served, held.landed, held.runtime);
  dropJudgedPackages(held.served, held.runtime);
  stripPytestSection(held.served);
  landPayload(held.served, project);
  stripJudgment(held.landed);
  dropJudgedPackages(held.landed);
  return buildOpenAlgoFrontend(held, environment);
}

function buildOpenAlgoFrontend(held, environment) {
  const frontend = join(held.source, FRONTEND_DIR);
  run('npm', FRONTEND_INSTALL, frontend, environment);
  run('npm', FRONTEND_BUILD, frontend, environment);
  const at = join(held.landed, FRONTEND_DIR, FRONTEND_DIST);
  layFresh(join(frontend, FRONTEND_DIST), at);
  return at;
}
