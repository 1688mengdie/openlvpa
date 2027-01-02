#!/usr/bin/env node

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  REPOSITORY_ROOT,
  layDeclaredPackageManager,
  speakRun,
} from './target-dir.mjs';
import {
  landAdapters,
  landTreeCards,
  productRoot,
  takeRoot,
  workPath,
} from './absorbed-sources.mjs';
import { buildOpenAlgoRuntime, installOpenAlgoDependencies, inlineOpenAlgoMiniAppBundle } from './openalgo-payload.mjs';
import { applySeams } from './seams.mjs';

const PAYLOAD_ID = 'openalgo';

const MIRROR_PREFIXES = ['https://gh-proxy.com/', 'https://ghproxy.net/'];

const GIT_NET_ARGS = ['-c', 'http.version=HTTP/1.1', '-c', 'http.lowSpeedLimit=1024', '-c', 'http.lowSpeedTime=45'];

const ATTEMPTS_PER_CANDIDATE = 2;

const SHA_PATTERN = /^[0-9a-f]{40}$/iu;

function dropDir(at) {
  rmSync(at, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

function runGit(args, { cwd = REPOSITORY_ROOT, environment = process.env, timeoutMs = 30_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, {
      cwd,
      env: { ...environment, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: process.platform !== 'win32',
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout = (stdout + chunk).slice(-32768); });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-32768); });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      } else {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
      }
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0 && !timedOut) resolve(stdout.trim());
      else reject(new Error(`git ${args.join(' ')} ${timedOut ? `timed out after ${timeoutMs}ms` : `exited ${code ?? signal}`}: ${stderr.trim() || stdout.trim()}`));
    });
  });
}

function parseLsRemote(text, ref) {
  for (const line of text.split(/\r?\n/u)) {
    const [sha, name] = line.trim().split(/\s+/u);
    if (name === ref && SHA_PATTERN.test(sha ?? '')) return sha.toLowerCase();
  }
  return null;
}

async function githubApiHead(project, environment) {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/iu.exec(project.url);
  if (match === null) return null;
  const url = `https://api.github.com/repos/${match[1]}/${match[2]}/commits/${encodeURIComponent(project.branch)}`;
  const response = await fetch(url, {
    headers: { 'User-Agent': 'openlvpa-seed', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`GitHub commits API ${url} answers ${response.status}`);
  const sha = (await response.json()).sha;
  return typeof sha === 'string' && SHA_PATTERN.test(sha) ? sha.toLowerCase() : null;
}

export async function authoritativeCommit(project, environment = process.env) {
  if (project.commit !== undefined) {
    if (!SHA_PATTERN.test(project.commit)) throw new Error(`invalid pinned commit ${project.commit}`);
    return project.commit.toLowerCase();
  }
  if (typeof project.branch !== 'string' || project.branch === '') {
    throw new Error(`${project.url} declares neither commit pin nor branch`);
  }
  const ref = `refs/heads/${project.branch}`;
  const errors = [];
  for (let attempt = 1; attempt <= ATTEMPTS_PER_CANDIDATE; attempt++) {
    try {
      const out = await runGit([...GIT_NET_ARGS, 'ls-remote', project.url, ref], { environment, timeoutMs: 20_000 });
      const sha = parseLsRemote(out, ref);
      if (sha !== null) return sha;
      throw new Error(`official ls-remote returned no ${ref}`);
    } catch (error) {
      errors.push(error.message);
    }
  }
  try {
    const sha = await githubApiHead(project, environment);
    if (sha !== null) return sha;
  } catch (error) {
    errors.push(error.message);
  }
  throw new Error(`cannot resolve authoritative ${ref} for ${project.url}: ${errors.join('; ')}`);
}

function candidateUrls(url) {
  return /^https:\/\/github\.com\//iu.test(url)
    ? [url, ...MIRROR_PREFIXES.map((prefix) => `${prefix}${url}`)]
    : [url];
}

async function checkedHead(at, environment) {
  return (await runGit(['rev-parse', 'HEAD'], { cwd: at, environment, timeoutMs: 20_000 })).toLowerCase();
}

export async function cloneSource(project, at, environment = process.env) {
  const expected = await authoritativeCommit(project, environment);
  const errors = [];
  for (const url of candidateUrls(project.url)) {
    for (let attempt = 1; attempt <= ATTEMPTS_PER_CANDIDATE; attempt++) {
      if (existsSync(at)) dropDir(at);
      mkdirSync(dirname(at), { recursive: true });
      try {
        await runGit([
          ...GIT_NET_ARGS, 'clone', '--depth', '1', '--single-branch',
          ...(project.branch ? ['--branch', project.branch] : []), url, at,
        ], { environment, timeoutMs: 900_000 });
        if (await checkedHead(at, environment) !== expected) {
          await runGit([
            ...GIT_NET_ARGS, '-C', at, 'fetch', '--depth', '1', url, expected,
          ], { environment, timeoutMs: 600_000 });
          await runGit(['-C', at, 'checkout', '--detach', expected], { environment, timeoutMs: 30_000 });
        }
        const head = await checkedHead(at, environment);
        if (head !== expected) throw new Error(`checked out HEAD ${head} != expected ${expected}`);
        return { at, head, url };
      } catch (error) {
        errors.push(`${url} (${attempt}/${ATTEMPTS_PER_CANDIDATE}): ${error.message}`);
        if (existsSync(at)) dropDir(at);
      }
    }
  }
  throw new Error(`failed to clone ${project.url} at ${expected}:\n${errors.join('\n')}`);
}

async function take(projects, environment) {
  mkdirSync(workPath(), { recursive: true });
  for (const project of projects) {
    await cloneSource(project, takeRoot(project), environment);
  }
}

async function ensureTrees(projects, environment) {
  const absent = projects.filter((project) => !existsSync(takeRoot(project)));
  if (absent.length > 0) await take(absent, environment);
}

function landPayload(payload, environment) {
  installOpenAlgoDependencies(payload, environment);
  buildOpenAlgoRuntime(payload, environment);
}

function landSeams(environment) {
  landAdapters();
  applySeams(environment);
  inlineOpenAlgoMiniAppBundle();
}

async function expand(projects, environment, payload) {
  await ensureTrees(projects, environment);
  rmSync(productRoot(), { recursive: true, force: true });
  landTreeCards();
  landPayload(payload, environment);
  landSeams(environment);
}

async function installProductDependencies(environment) {
  const cwd = productRoot();
  await speakRun('pnpm', ['install', '--frozen-lockfile'], {
    cwd,
    environment,
    stdio: 'inherit',
    windowsHide: true,
  });
  await speakRun('pnpm', ['run', 'desktop-nsh:web'], {
    cwd,
    environment,
    stdio: 'inherit',
    windowsHide: true,
  });
}

function sweepWork() {
  rmSync(workPath(), { recursive: true, force: true, maxRetries: 5 });
}

export async function compose(projects, environment) {
  const payload = projects.find((project) => project.id === PAYLOAD_ID);
  try {
    await expand(projects, environment, payload);
    await layDeclaredPackageManager(environment);
    await installProductDependencies(environment);
    return payload.id;
  } finally {
    sweepWork();
  }
}
