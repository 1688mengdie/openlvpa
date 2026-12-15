#!/usr/bin/env node

import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { mirrorRoot, segmentsOf, seriesHome } from './absorbed-sources.mjs';
import { payloadBundleOf, payloadDeclaration } from './miniapp-entry.mjs';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';

const PYTHON_ROOT = ['python', 'current'];

const INTERPRETER_CARD = 'interpreter.json';

const RUNTIME = join('crates', 'seams', 'openalgo-backend', 'runtime.py');

const ENVIRONMENT_FILE = '.env';

const SAMPLE = '.sample.env';

const WORKER_CARD = ['src', 'crates', 'services', 'services-integrations', 'src', 'miniapp', 'worker.rs'];

const WORKER_IMPORTS = 'use tokio::process::{Child, ChildStdin};\n';

const WORKER_IMPORTS_ADDITION = 'use openbitfun_services_core::process_tree::ProcessTreeChild;\nuse tokio::process::ChildStdin;\n';

const WORKER_SPAWN = [
  '        let mut child = openbitfun_services_core::process_manager::create_tokio_command(&*exe)\n',
  '            .arg(&*host)\n',
  '            .arg(policy_json)\n',
  '            .current_dir(app_dir)\n',
  '            .stdin(std::process::Stdio::piped())\n',
  '            .stdout(std::process::Stdio::piped())\n',
  '            .stderr(std::process::Stdio::piped())\n',
  '            .kill_on_drop(true)\n',
  '            .spawn()\n',
  '            .map_err(|e| format!("Failed to spawn JS Worker: {}", e))?;\n',
].join('');

const WORKER_SPAWN_ADDITION = [
  '        let mut command = openbitfun_services_core::process_manager::create_tokio_command(&*exe);\n',
  '        command\n',
  '            .arg(&*host)\n',
  '            .arg(policy_json)\n',
  '            .current_dir(app_dir)\n',
  '            .stdin(std::process::Stdio::piped())\n',
  '            .stdout(std::process::Stdio::piped())\n',
  '            .stderr(std::process::Stdio::piped());\n',
  '        let mut child = ProcessTreeChild::spawn(&mut command)\n',
  '            .await\n',
  '            .map_err(|e| format!("Failed to spawn JS Worker: {}", e))?;\n',
].join('');

const WORKER_FIELDS = [
  ['child.stdin.take()', 'child.take_stdin()'],
  ['child.stderr.take()', 'child.take_stderr()'],
  ['child.stdout.take()', 'child.take_stdout()'],
];

const WORKER_KILL = [
  '        let _ = self._child.start_kill();\n',
  '        let _ = tokio::time::timeout(Duration::from_secs(2), self._child.wait()).await;\n',
].join('');

const WORKER_KILL_ADDITION = '        let _ = self._child.terminate(Duration::from_secs(2)).await;\n';

function substitute(text, anchor, replacement, where) {
  const at = text.indexOf(anchor);
  if (at < 0) throw new Error(`[openalgo-payload] ${where} states no ${JSON.stringify(anchor)}`);
  return text.slice(0, at) + replacement + text.slice(at + anchor.length);
}

function rewrite(at, change) {
  const text = readFileSync(at, 'utf8');
  writeFileSync(at, change(text));
}

function copyTree(source, target) {
  cpSync(source, target, { recursive: true, dereference: true });
}

function environmentOf(served) {
  const sample = join(served, SAMPLE);
  const stated = existsSync(sample) ? readFileSync(sample, 'utf8') : '';
  const keys = stated
    .split(/\r?\n/u)
    .filter((line) => /^[A-Za-z_][A-Za-z0-9_]*\s*=/u.test(line))
    .map((line) => line.split('=')[0].trim());
  return keys.map((key) => [key, `OPENALGO_PLACEHOLDER_${key}`]).map(([key, value]) => `${key} = ${JSON.stringify(value)}`).join('\n');
}

export function buildOpenAlgoPayload(project, environment) {
  const payload = payloadBundleOf(payloadDeclaration(), environment);
  const source = mirrorRoot(project);
  const backend = project.sync.backend;
  for (const key of ['entry', 'requirements', 'served']) {
    if (typeof backend?.[key] !== 'string' || backend[key].length === 0) throw new Error(`[openalgo-payload] project.sync.backend.${key} is required`);
  }
  const served = join(source, ...segmentsOf(backend.served));
  const requirements = join(source, ...segmentsOf(backend.requirements));
  const entry = join(source, ...segmentsOf(backend.entry));
  if (!existsSync(entry)) throw new Error(`[openalgo-payload] ${entry} is absent from the served root`);
  rmSync(payload, { recursive: true, force: true });
  mkdirSync(join(payload, 'app'), { recursive: true });
  copyTree(served, join(payload, 'app'));
  copyFileSync(join(REPOSITORY_ROOT, RUNTIME), join(payload, 'runtime.py'));
  copyFileSync(requirements, join(payload, 'requirements.txt'));
  const runtime = join(payload, ...PYTHON_ROOT);
  rmSync(runtime, { recursive: true, force: true });
  run('python', ['-m', 'venv', '--copies', runtime], payload, environment);
  const interpreter = join(runtime, process.platform === 'win32' ? 'Scripts' : 'bin', process.platform === 'win32' ? 'python.exe' : 'python3');
  if (!existsSync(interpreter)) throw new Error(`[openalgo-payload] the interpreter the payload carries stands nowhere at ${interpreter}`);
  writeFileSync(join(runtime, INTERPRETER_CARD), `${JSON.stringify(relative(runtime, interpreter).split(sep).join('/'))}\n`, 'utf8');
  run(interpreter, ['-m', 'pip', 'install', '--no-warn-script-location', '-r', requirements], payload, environment);
  const text = environmentOf(served);
  for (const name of [SAMPLE, ENVIRONMENT_FILE]) writeFileSync(join(payload, 'app', name), `${text}\n`, 'utf8');
  const product = mirrorRoot(seriesHome());
  rewrite(join(product, ...WORKER_CARD), (text) => {
    let card = substitute(text, WORKER_IMPORTS, WORKER_IMPORTS_ADDITION, 'the product worker');
    card = substitute(card, WORKER_SPAWN, WORKER_SPAWN_ADDITION, 'the product worker');
    for (const [anchor, replacement] of WORKER_FIELDS) card = substitute(card, anchor, replacement, 'the product worker');
    return substitute(card, WORKER_KILL, WORKER_KILL_ADDITION, 'the product worker');
  });
  return { payload, interpreter };
}
