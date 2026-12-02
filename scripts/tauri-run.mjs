import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  APP_ROOT,
  REPO_ROOT,
  knownTreeArtifacts,
  rootConfigPath,
  shellCrateDirectory,
  shellCrateRoot,
  tauriCli,
  treeArtifacts,
} from './desktop-config.mjs';
import { absorbedProjects } from './absorbed-sources.mjs';
import { compilerEnvironment, wrapperBinary } from './install-rustc-wrapper.mjs';
import { targetDir } from './target-dir.mjs';

export const ARTIFACTS_BEFORE = knownTreeArtifacts();

const CARGO_JOBS = '4';

export function treeDidNotGrow() {
  return treeArtifacts(ARTIFACTS_BEFORE);
}

export function appRoot() {
  return shellCrateDirectory();
}

export function hostRoot() {
  return resolve(appRoot(), ...new Array(shellCrateRoot(absorbedProjects()[0]).split('/').length).fill('..'));
}

export function tauriEnvironment() {
  return {
    ...compilerEnvironment(),
    CARGO_TARGET_DIR: targetDir(),
    CARGO_BUILD_JOBS: CARGO_JOBS,
    TAURI_APP_PATH: appRoot(),
    TAURI_FRONTEND_PATH: REPO_ROOT,
  };
}

export function shellEnvironment(configPath) {
  return { ...tauriEnvironment(), TAURI_CONFIG: readFileSync(configPath, 'utf8') };
}

export function firstCompilerError(lines) {
  return lines.some((line) => /^error(\[E\d+\])?:/.test(line.trim())) ? lines.join('\n').trim() : null;
}

export function probeCompiler(packageName, carrier, { cwd = REPO_ROOT } = {}) {
  const result = spawnSync('cargo', ['build', '-p', packageName, ...carrier], {
    cwd,
    encoding: 'utf8',
    env: tauriEnvironment(),
    maxBuffer: 1 << 26,
  });
  const lines = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.split(/\r?\n/);
  return firstCompilerError(lines);
}

export function removeRootConfig() {
  rmSync(APP_ROOT, { recursive: true, force: true });
}

export function tauriArgv(command, configPath, carrier) {
  const held = ['--locked', '--jobs', CARGO_JOBS];
  return command === 'dev'
    ? ['dev', '--config', configPath, ...carrier, '--', ...held]
    : ['build', '--config', configPath, '--bundles', 'all', ...carrier, '--', ...held];
}

export function runTauri(command, configPath, carrier) {
  const collected = [];
  const child = spawn(tauriCli(), tauriArgv(command, configPath, carrier), {
    cwd: appRoot(),
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: /\.(cmd|bat)$/i.test(tauriCli()),
    env: shellEnvironment(configPath),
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
    process.exit(130);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  child.on('exit', removeRootConfig);
  return { child, collected, path: configPath };
}

export function runTauriToExit(command, configPath, carrier) {
  const { child, collected } = runTauri(command, configPath, carrier);
  return new Promise((resolve) => {
    let done = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      resolve({ code: code ?? 0, error: firstCompilerError(collected), log: collected.join('\n') });
    };
    child.on('exit', finish);
    child.on('error', (caught) => {
      collected.push(`the launch could not start: ${caught.message}`);
      finish(1);
    });
  });
}
