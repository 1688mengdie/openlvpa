import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { APP_ROOT, REPO_ROOT, knownTreeArtifacts, rootConfigPath, shellCrateDirectory, shellCrateRoot, tauriCli, treeArtifacts } from './desktop-config.mjs';
import { absorbedProjects } from './absorbed-sources.mjs';
import { compilerEnvironment, wrapperBinary } from './install-rustc-wrapper.mjs';
import { targetDir } from './target-dir.mjs';

export const ARTIFACTS_BEFORE = knownTreeArtifacts();

export function treeDidNotGrow() {
  return treeArtifacts(ARTIFACTS_BEFORE);
}

/// The one place this chain starts tauri: the host the install laid, at the place the shell crate stands inside it.
/// tauri requires the card it starts from, that crate's card, `build.rs` and `src/` to stand in one directory, and the
/// host is the one copy of the tree that carries all four once the install has laid it; the bench root is no host, so a
/// run started there watches a crate card no file stands at.
export function appRoot() {
  return shellCrateDirectory();
}

/// The workspace root the shell crate stands under: the crate directory answers `cargo` with the workspace above it,
/// and a lock belongs to that workspace rather than to the crate. A host whose lock stands at any other place is a host
/// whose graph is resolved again at the crate's own root, so the pass that resolves the lock and the pass that reads it
/// name that root here and nowhere else.
export function hostRoot() {
  return resolve(appRoot(), ...new Array(shellCrateRoot(absorbedProjects()[0]).split('/').length).fill('..'));
}

export function tauriEnvironment() {
  return {
    ...compilerEnvironment(),
    CARGO_TARGET_DIR: targetDir(),
    /// A wrapper pass rewrites a source before the compiler it spawns reads it and puts the source back after
    /// that compiler leaves: two passes over one crate at once rewrite and restore each other's bytes, and the
    /// compiler of one of them reads a tree the other already put back. One crate at a time is the only reading
    /// in which a pass sees the tree it rewrote.
    CARGO_BUILD_JOBS: '1',
    TAURI_APP_PATH: appRoot(),
    TAURI_FRONTEND_PATH: REPO_ROOT,
  };
}

/// The card this chain hands tauri, carried in the environment as the whole of the file it wrote: `tauri build`
/// answers `--config` by merging that file over the card standing beside the shell crate, and `tauri-build` reads
/// the merge out of this variable alone. The shell crate's own `build.rs` names no card of its own, so without
/// this the pass hands the shell the tree's card and every path this chain restates stands unread.
export function shellEnvironment(configPath) {
  return { ...tauriEnvironment(), TAURI_CONFIG: readFileSync(configPath, 'utf8') };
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
  rmSync(APP_ROOT, { recursive: true, force: true });
}

/// The arguments this chain hands tauri, and the `--` after them is tauri's own: a card path is never a pass-through
/// and never follows that separator, so the run's own argument stands immediately before it.
export function tauriArgv(command, configPath, carrier) {
  return command === 'dev'
    ? [tauriCli(), 'dev', '--config', configPath, ...carrier, '--', '--locked', '--jobs', '4']
    : [tauriCli(), 'build', '--config', configPath, '--', '--locked'];
}

export function runTauri(command, configPath, carrier) {
  const collected = [];
  const child = spawn(process.execPath, tauriArgv(command, configPath, carrier), {
    cwd: appRoot(),
    stdio: ['inherit', 'pipe', 'pipe'],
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
    /// A pass that cannot start still ends as a pass: the launch reports the failure on `error` and no exit arrives, so
    /// the caller would wait on a child that never ran.
    child.on('exit', finish);
    child.on('error', (caught) => {
      collected.push(`the launch could not start: ${caught.message}`);
      finish(1);
    });
  });
}
