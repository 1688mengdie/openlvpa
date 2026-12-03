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

export function removeRootConfig() {
  rmSync(APP_ROOT, { recursive: true, force: true });
}

export function tauriArgv(command, configPath, carrier) {
  const held = ['--locked', '--jobs', CARGO_JOBS];
  return command === 'dev'
    ? ['dev', '--config', configPath, ...carrier, '--', ...held]
    : ['build', '--config', configPath, ...carrier, '--', ...held];
}

export function tauriLauncher(command, configPath, carrier) {
  return {
    argv: [tauriCli(), ...tauriArgv(command, configPath, carrier)],
    shell: process.platform === 'win32',
  };
}

export function runTauri(command, configPath, carrier) {
  const collected = [];
  const { argv, shell } = tauriLauncher(command, configPath, carrier);
  const [program, ...args] = argv;
  const child = spawn(program, args, {
    cwd: appRoot(),
    env: shellEnvironment(configPath),
    stdio: ['inherit', 'pipe', 'pipe'],
    shell,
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
  return new Promise((settled) => {
    let done = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      settled({ code: code ?? 0, error: firstCompilerError(collected), log: collected.join('\n') });
    };
    child.on('exit', finish);
    child.on('error', (caught) => {
      collected.push(`the launch could not start: ${caught.message}`);
      finish(1);
    });
  });
}
