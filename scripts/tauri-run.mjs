import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { REPO_ROOT, knownTreeArtifacts, rootConfigPath, tauriCli, treeArtifacts } from './desktop-config.mjs';
import { wrapperEnvironment } from './install-rustc-wrapper.mjs';
import { targetDir } from './target-dir.mjs';

export const ARTIFACTS_BEFORE = knownTreeArtifacts();

export function treeDidNotGrow() {
  return treeArtifacts(ARTIFACTS_BEFORE);
}

/// The one place this chain says where tauri's application stands: it is the directory the card it
/// is handed stands in, so a run that hands tauri one path and starts it at another cannot exist.
export function appRoot() {
  return dirname(rootConfigPath());
}

export function tauriEnvironment() {
  return {
    ...wrapperEnvironment(),
    CARGO_TARGET_DIR: targetDir(),
    TAURI_APP_PATH: appRoot(),
    TAURI_FRONTEND_PATH: REPO_ROOT,
  };
}
/// The compiler's own words, read as it wrote them: a run that fails is reported by the run that failed,
/// so what is handed back here is the whole of what it said and nothing this chain selected out of it.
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
  rmSync(appRoot(), { recursive: true, force: true });
}

export function tauriArgv(command, configPath, carrier) {
  return command === 'dev'
    ? [tauriCli(), 'dev', '--config', configPath, ...carrier, '--', '--jobs', '4']
    : [tauriCli(), 'build', '--config', configPath, ...carrier];
}

export function runTauri(command, configPath, carrier) {
  const collected = [];
  const child = spawn(process.execPath, tauriArgv(command, configPath, carrier), {
    cwd: REPO_ROOT,
    stdio: ['inherit', 'pipe', 'pipe'],
    env: tauriEnvironment(),
  });
  const keep = (chunk) => {
    const text = chunk.toString('utf8');
    process.stderr.write(text);
    for (const line of text.split(/\r?\n/)) collected.push(line);
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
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
    child.on('exit', (code) => {
      resolve({ code: code ?? 0, error: firstCompilerError(collected), log: collected.join('\n') });
    });
  });
}
