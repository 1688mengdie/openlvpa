import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { APP_ROOT, rootConfigPath, shellCrateDirectory, shellCrateRoot, tauriCli } from './desktop-config.mjs';
import { absorbedProjects } from './absorbed-sources.mjs';
import { compilerEnvironment } from './install-rustc-wrapper.mjs';
import { targetDir } from './target-dir.mjs';

const CARGO_JOBS = '4';

const TAIL_LINES = 20;

export function appRoot() {
  return shellCrateDirectory();
}

export function hostRoot() {
  return resolve(appRoot(), ...new Array(shellCrateRoot(absorbedProjects()[0]).split('/').length).fill('..'));
}

export function tauriEnvironment() {
  return {
    ...compilerEnvironment(),
    CARGO_LOG: 'warn',
    CARGO_TARGET_DIR: targetDir(),
    CARGO_BUILD_JOBS: CARGO_JOBS,
    TAURI_APP_PATH: appRoot(),
    TAURI_FRONTEND_PATH: dirname(APP_ROOT),
  };
}

export function shellEnvironment(configPath) {
  return { ...tauriEnvironment(), TAURI_CONFIG: readFileSync(configPath, 'utf8') };
}

export function removeRootConfig() {
  rmSync(rootConfigPath(), { force: true });
}

export function runTauri(command, configPath, carrier) {
  const collected = [];
  const held = ['--locked', '--jobs', CARGO_JOBS];
  const argv = command === 'dev'
    ? ['dev', '--config', configPath, ...carrier, '--', ...held]
    : ['build', '--config', configPath, ...carrier, '--', ...held];
  const child = spawn(tauriCli(), argv, {
    cwd: appRoot(),
    env: shellEnvironment(configPath),
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });
  const keep = (chunk) => {
    const text = chunk.toString('utf8');
    process.stderr.write(text);
    for (const line of text.split(/\r?\n/)) collected.push(line);
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  child.on('error', (caught) => {
    process.stderr.write(`${caught.message}\n`);
  });
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    if (child.pid) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', shell: true });
    }
    removeRootConfig();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  child.on('exit', removeRootConfig);
  return { child, collected, path: configPath };
}

/// A tauri that ends on a status other than zero ends the chain with that status, and the tail of what it wrote is handed
/// over with it: a launch that stands nowhere reads as no launch at all until the process that saw it says so.
export function runTauriToExit(command, configPath, carrier) {
  const { child, collected } = runTauri(command, configPath, carrier);
  return new Promise((settled) => {
    let done = false;
    const finish = (code, signal) => {
      if (done) return;
      done = true;
      if (code === 0 && signal === null) {
        settled();
        return;
      }
      const tail = collected.filter((line) => line !== '').slice(-TAIL_LINES);
      process.stderr.write(`${tail.map((line) => `${line}\n`).join('')}`);
      process.exitCode = typeof code === 'number' && code !== 0 ? code : 1;
      settled();
    };
    child.on('exit', finish);
    child.on('error', () => finish(null, 'error'));
  });
}
