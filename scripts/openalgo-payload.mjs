#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { frontendProduct, frontendRoot, mirrorRoot, seriesHome, segmentsOf } from './absorbed-sources.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';
import { attributesOf } from './word-css.mjs';

const UV_RELEASE = 'https://github.com/astral-sh/uv/releases/download/0.9.9';
const PYTHON = /^cpython-3\.(\d+)\.(\d+)-([a-z0-9_]+)-([a-z0-9_]+)-([a-z0-9_]+)$/u;
const TARGETS = {
  'win32-x64': { uv: 'x86_64-pc-windows-msvc.zip', os: 'windows', arch: 'x86_64', libc: 'none' },
  'win32-arm64': { uv: 'aarch64-pc-windows-msvc.zip', os: 'windows', arch: 'aarch64', libc: 'none' },
  'win32-ia32': { uv: 'i686-pc-windows-msvc.zip', os: 'windows', arch: 'x86', libc: 'none' },
  'linux-x64': { uv: 'x86_64-unknown-linux-gnu.tar.gz', os: 'linux', arch: 'x86_64', libc: 'gnu' },
  'linux-arm64': { uv: 'aarch64-unknown-linux-gnu.tar.gz', os: 'linux', arch: 'aarch64', libc: 'gnu' },
  'linux-ia32': { uv: 'i686-unknown-linux-gnu.tar.gz', os: 'linux', arch: 'x86', libc: 'gnu' },
  'linux-arm': { uv: 'armv7-unknown-linux-gnueabihf.tar.gz', os: 'linux', arch: 'arm', libc: 'gnueabihf' },
  'darwin-x64': { uv: 'x86_64-apple-darwin.tar.gz', os: 'macos', arch: 'x86_64', libc: 'none' },
  'darwin-arm64': { uv: 'aarch64-apple-darwin.tar.gz', os: 'macos', arch: 'aarch64', libc: 'none' },
};
const UV_SHA256 = {
  'x86_64-pc-windows-msvc.zip': 'b1c5d78c5cb6804e556e07eeafbcdea7378107c2bd5c342dea0cdc05a607d8e5',
  'aarch64-pc-windows-msvc.zip': '517a34f4e609f1ae4920f3a31280427244927d713e0451e21ceb102eb59450d2',
  'i686-pc-windows-msvc.zip': '724c82034a49f7e859de83382d18b38ec830730446996ccc92ddf65d8d1073e7',
  'x86_64-unknown-linux-gnu.tar.gz': '9ec303873e00deed44d1b2b52b85ab7aa55d849588d7242298748390eaea07ef',
  'aarch64-unknown-linux-gnu.tar.gz': '35cbad89f226a06cd8b295f946e7083e15cd6fa058e09c2e02bb388be39a8fe4',
  'i686-unknown-linux-gnu.tar.gz': '892e4fd9ee89a1e04ec3608a341e635f4ff5fc6278d0e0be817d1a8df2b29683',
  'armv7-unknown-linux-gnueabihf.tar.gz': '0390a683afc68c10c3cef45d80678015c6d097260a612ab6bca006ec68f75918',
  'x86_64-apple-darwin.tar.gz': '8a755971dbf0b394cb61607c3d21e81affd62a22cfd306351eb518be7a3f0a89',
  'aarch64-apple-darwin.tar.gz': '737e1c2c4f97577aa7764141846e27de915eebb3b2a0f467451089a64824d2f7',
};
const UV_ENVIRONMENT = ['SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'PATH', 'PATHEXT', 'LANG', 'TZ', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'ALL_PROXY'];

const PAYLOAD_PLACE = ['src', 'apps', 'desktop', 'resources', 'openalgo-payload'];

const PYTHON_ROOT = ['python', 'current'];

const INTERPRETER_CARD = 'interpreter.json';

const RUNTIME = join('crates', 'seams', 'openalgo-backend', 'runtime.py');

const SEAL = join('crates', 'seams', 'openalgo-backend', 'seal_payload.py');

const WORDS = 'crates/seams/openalgo-words/words.ts';

const TITLE = 'OpenAlgo';

const LOCALE = 'zh-CN';
const SAMPLE = '.sample.env';

const ENVIRONMENT_FILE = '.env';

const SECRET = 'OPENALGO_PLACEHOLDER_';

const RESOURCE_CARD = ['scripts', 'desktop-nsh-package-common.mjs'];

const RESOURCE_ROW = '    [join(desktop, "resources/worker_host.js"), "resources/worker_host.js"],\n';

const RESOURCE_ADDITION = '    [join(desktop, "resources/openalgo-payload"), "resources/openalgo-payload"],\n';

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

const SEED_CARD = ['src', 'crates', 'assembly', 'core', 'src', 'miniapp', 'builtin', 'mod.rs'];

const SEED_IMPORTS = 'use std::path::Path;\n';

const SEED_IMPORTS_ADDITION =
  'use openbitfun_product_domains::miniapp::builtin::build_builtin_package_json;\n' +
  'use openbitfun_product_domains::miniapp::storage::{\n' +
  '    EMPTY_STORAGE_JSON, PACKAGE_JSON, STORAGE_JSON,\n' +
  '};\n' +
  'use std::path::Path;\n';

const SEED_ANCHOR = [
  '    for report in seed_builtin_miniapps_with_host(&host).await {\n',
  '        log_builtin_seed_report(report);\n',
  '    }\n',
  '    Ok(())\n',
].join('');

const SEED_ADDITION = [
  '    for report in seed_builtin_miniapps_with_host(&host).await {\n',
  '        log_builtin_seed_report(report);\n',
  '    }\n',
  '    seed_carried_app(manager).await;\n',
  '    Ok(())\n',
].join('');

const CARRIED = JSON.stringify('builtin-openalgo');

const BUNDLE_CARD = 'meta.json';

const SEED_FUNCTION = [
  '',
  'async fn seed_carried_app(manager: &Arc<MiniAppManager>) -> OpenBitFunResult<()> {',
  `    let app_dir = manager.path_manager().miniapp_dir(${CARRIED});`,
  '    let source_dir = app_dir.join("source");',
  '    let Ok(said) = tokio::fs::read_to_string(app_dir.join(' + JSON.stringify(BUNDLE_CARD) + ')).await else {',
  '        log::warn!("the app this product carries stands in no folder the host seeds its apps from");',
  '        return Ok(());',
  '    };',
  '    let meta: super::types::MiniAppMeta = serde_json::from_str(&said)?;',
  '    let read = |name: &str| {',
  '        let file = source_dir.join(name);',
  '        async move { tokio::fs::read_to_string(file).await.unwrap_or_default() }',
  '    };',
  '    let source = super::types::MiniAppSource {',
  '        html: read("index.html").await,',
  '        css: read("style.css").await,',
  '        ui_js: read("ui.js").await,',
  '        esm_dependencies: Vec::new(),',
  '        worker_js: read("worker.js").await,',
  '        npm_dependencies: Vec::new(),',
  '    };',
  `    let compiled_html = manager.compile_source(${CARRIED}, &source, &meta.permissions, "dark", None)?;`,
  '    tokio::fs::write(app_dir.join("compiled.html"), &compiled_html).await?;',
  `    let package = serde_json::to_string_pretty(&build_builtin_package_json(${CARRIED}))?;`,
  '    tokio::fs::write(app_dir.join(PACKAGE_JSON), package).await?;',
  '    let storage = app_dir.join(STORAGE_JSON);',
  '    if !storage.exists() {',
  '        tokio::fs::write(&storage, EMPTY_STORAGE_JSON).await?;',
  '    }',
  '    Ok(())',
  '}',
  '',
].join('\n');

function substitute(text, anchor, replacement, where) {
  const at = text.indexOf(anchor);
  if (at < 0) throw new Error(`[openalgo-payload] ${where} states no ${JSON.stringify(anchor)}`);
  return text.slice(0, at) + replacement + text.slice(at + anchor.length);
}

function rewrite(at, change) {
  const text = readFileSync(at, 'utf8');
  writeFileSync(at, change(text));
}

function nativeTarget() {
  const architecture = { x64: 'x64', arm64: 'arm64', ia32: 'ia32', arm: 'arm' }[process.arch];
  if (process.platform === 'linux') {
    if (architecture === undefined) throw new Error(`[openalgo-payload] unsupported host architecture ${process.arch}`);
    const libc = linuxLibc();
    if (libc === 'musl') throw new Error(`[openalgo-payload] the pinned publisher assets do not cover Linux musl/${architecture}`);
    return TARGETS[`linux-${architecture}`];
  }
  const target = TARGETS[`${process.platform}-${architecture}`];
  if (target === undefined) throw new Error(`[openalgo-payload] unsupported native target ${process.platform}/${process.arch}`);
  return target;
}

function linuxLibc() {
  for (const file of ['/bin/sh', '/usr/bin/env', '/bin/dash', '/bin/ls']) {
    if (!existsSync(file)) continue;
    if (existsSync('/lib/ld-musl-x86_64.so.1') || existsSync('/lib/ld-musl-aarch64.so.1')) return 'musl';
    const binary = readFileSync(realpathSync(file));
    const interpreter = binary.subarray(0, binary.indexOf(0)).toString('utf8');
    if (/ld-musl-/u.test(interpreter)) return 'musl';
    if (/ld-linux-/u.test(interpreter)) return 'gnu';
  }
  throw new Error('[openalgo-payload] the host Linux libc cannot be determined');
}

function environmentOf(environment, work) {
  const isolated = {};
  for (const name of UV_ENVIRONMENT) {
    const value = environment[name] ?? environment[name.toUpperCase()] ?? environment[name.toLowerCase()];
    if (value !== undefined) isolated[name] = value;
  }
  return { ...isolated, UV_CACHE_DIR: join(work, 'cache'), UV_PYTHON_INSTALL_DIR: join(work, 'python'), UV_PYTHON_BIN_DIR: join(work, 'bin'), UV_PYTHON_DOWNLOADS: 'manual', UV_PYTHON_INSTALL_BIN: '0', UV_PYTHON_INSTALL_REGISTRY: '0', PYTHONNOUSERSITE: '1' };
}

function command(file, args, work, environment) {
  const result = spawnSync(file, args, { cwd: work, env: environment, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, windowsHide: true });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`[openalgo-payload] ${file} failed: ${result.stderr}`);
  return result.stdout;
}

function download(url, file, sha256) {
  const result = spawnSync('curl', ['--fail', '--silent', '--show-error', '--location', '--retry', '3', '--output', file, url], { encoding: 'utf8', windowsHide: true });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`[openalgo-payload] ${url} failed: ${result.stderr}`);
  if (sha256 !== undefined && createHash('sha256').update(readFileSync(file)).digest('hex') !== sha256) throw new Error(`[openalgo-payload] publisher SHA-256 mismatch for ${url}`);
}

function extract(file, root) {
  mkdirSync(root, { recursive: true });
  const said = spawnSync('tar', ['-xf', file, '-C', root], { encoding: 'utf8', windowsHide: true });
  if (said.error !== undefined) throw said.error;
  if (said.status !== 0) throw new Error(`[openalgo-payload] ${file} unpacks to nothing: ${said.stderr}`);
}

function copyTree(source, target, carried = () => true) {
  cpSync(source, target, { recursive: true, dereference: true, filter: (at) => at === source || carried(at) });
  const pending = [source];
  for (let index = 0; index < pending.length; index += 1) {
    for (const member of readdirSync(pending[index], { withFileTypes: true })) {
      const from = join(pending[index], member.name);
      if (!carried(from)) continue;
      const to = join(target, relative(source, from));
      if (member.isDirectory()) pending.push(from);
      else chmodSync(to, statSync(from).mode);
    }
  }
}

function uvBinary(work, target) {
  const file = join(work, target.uv);
  download(`${UV_RELEASE}/${target.uv}`, file, UV_SHA256[target.uv]);
  const root = join(work, 'uv');
  extract(file, root);
  const binary = process.platform === 'win32' ? join(root, 'uv.exe') : join(root, 'uv');
  if (!existsSync(binary)) throw new Error('[openalgo-payload] pinned uv archive carries no executable');
  chmodSync(binary, 0o755);
  return binary;
}

function selectPython(uv, work, target, environment) {
  const listed = JSON.parse(command(uv, ['--no-config', 'python', 'list', '--all-versions', '--only-downloads', '--output-format', 'json', 'cpython>=3.12'], work, environment));
  const candidates = [];
  for (const entry of listed) {
    const match = PYTHON.exec(entry.key);
    if (match === null || match[3] !== target.os || match[4] !== target.arch || match[5] !== target.libc) continue;
    candidates.push({ key: entry.key, version: [3, Number(match[1]), Number(match[2])] });
  }
  candidates.sort((left, right) => right.version[1] - left.version[1] || right.version[2] - left.version[2]);
  if (candidates.length === 0) throw new Error(`[openalgo-payload] no stable host CPython matches ${target.os}/${target.arch}/${target.libc}`);
  return candidates[0].key;
}

function interpreterOf(root, runtime) {
  const exe = ['python.exe', 'bin/python3'].find((name) => existsSync(join(root, name)));
  if (exe === undefined) throw new Error(`[openalgo-payload] the interpreter states no executable below ${root}`);
  return join(runtime, exe);
}

function installPython(uv, work, runtime, target, environment) {
  const key = selectPython(uv, work, target, environment);
  const staging = join(work, 'python');
  command(uv, ['--no-config', 'python', 'install', '--install-dir', staging, '--no-bin', '--no-registry', '--reinstall', key], work, environment);
  const installed = join(staging, key);
  const root = existsSync(join(installed, 'install')) ? join(installed, 'install') : installed;
  copyTree(root, runtime);
  const interpreter = interpreterOf(root, runtime);
  writeFileSync(join(runtime, INTERPRETER_CARD), `${JSON.stringify(relative(runtime, interpreter).split(sep).join('/'))}\n`, 'utf8');
  return interpreter;
}

/** The page of this app, said in the locale of this product and drawn under the frame the host runs it in: the shell is written in the locale, titled in the words of the one table this repository states, and every path the page addresses is answered by a route the app states in Python. */
function seal(interpreter, tool, served, payload, artifact, work, environment) {
  const rules = JSON.parse(command(interpreter, [tool, '--part', 'routes', '--root', served], work, environment));
  const answered = rules.map((rule) => rule.replace(/\/+$/u, '') || '/');
  const frontend = join(payload, 'app', artifact);
  const assets = join(frontend, 'assets');
  const sources = [join(frontend, 'index.html'), ...(existsSync(assets) ? readdirSync(assets).filter((name) => name.endsWith('.js')).map((name) => join(assets, name)) : [])];
  const drawn = new Set();
  for (const file of sources) {
    for (const piece of readFileSync(file, 'utf8').split(/["'`]/u)) {
      if (!piece.startsWith('/') || piece.startsWith('//') || /\s/u.test(piece)) continue;
      if (piece.length > 1) drawn.add(piece.replace(/\/+$/u, '') || '/');
    }
  }
  const lost = [...drawn].filter(
    (path) => !path.split('/').some((part) => part.startsWith(':')) && !answered.some((rule) => rule === path || (rule.endsWith('/*') && path.startsWith(rule.slice(0, -1)))),
  );
  if (lost.length > 0) throw new Error(`[openalgo-payload] the page of this app addresses paths no route of it answers: ${lost.slice(0, 8).join(', ')}`);
  command(interpreter, [tool, '--part', 'framing', '--payload', payload], work, environment);
  const words = new Map(attributesOf(readFileSync(join(REPOSITORY_ROOT, ...segmentsOf(WORDS)), 'utf8')));
  rewrite(join(frontend, 'index.html'), (text) => {
    const open = text.indexOf('<html');
    const language = text.indexOf('lang=', open);
    if (language < 0) throw new Error('[openalgo-payload] the page of this app states no language of its own');
    const quote = text[language + 'lang='.length];
    const rest = text.indexOf(quote, language + 'lang='.length + 1);
    if (rest < 0) throw new Error('[openalgo-payload] the page of this app opens no language value');
    const said = `${text.slice(0, language)}lang=${quote}${LOCALE}${text.slice(rest)}`;
    const start = said.indexOf('<title>');
    const end = said.indexOf('</title>');
    if (start < 0 || end < 0) throw new Error('[openalgo-payload] the page of this app states no title');
    return `${said.slice(0, start)}<title>${words.get(TITLE) ?? TITLE}</title>${said.slice(end + '</title>'.length)}`;
  });
}
export function buildOpenAlgoPayload(project, environment) {
  const product = mirrorRoot(seriesHome());
  const payload = join(product, ...PAYLOAD_PLACE);
  const source = mirrorRoot(project);
  const backend = project.sync.backend;
  for (const key of ['entry', 'requirements', 'served']) {
    if (typeof backend?.[key] !== 'string' || backend[key].length === 0) throw new Error(`[openalgo-payload] project.sync.backend.${key} is required`);
  }
  const served = join(source, ...segmentsOf(backend.served));
  const frontend = frontendProduct(project);
  const requirements = join(source, ...segmentsOf(backend.requirements));
  const entry = join(source, ...segmentsOf(backend.entry));
  if (!existsSync(entry)) throw new Error(`[openalgo-payload] ${entry} is absent from the served root`);
  const frontendTarget = segmentsOf(project.sync.frontend.artifact).join('/');
  rmSync(payload, { recursive: true, force: true });
  mkdirSync(payload, { recursive: true });
  copyTree(served, join(payload, 'app'), (at) => relative(served, at).split(sep)[0] !== segmentsOf(frontendTarget)[0]);
  const servedFrontend = join(payload, 'app', frontendTarget);
  mkdirSync(servedFrontend, { recursive: true });
  cpSync(frontend.artifact, servedFrontend, { recursive: true, dereference: true });
  copyFileSync(join(REPOSITORY_ROOT, RUNTIME), join(payload, 'runtime.py'));
  copyFileSync(requirements, join(payload, 'requirements.txt'));
  const runtime = join(payload, ...PYTHON_ROOT);
  rmSync(runtime, { recursive: true, force: true });
  const work = mkdtempSync(join(tmpdir(), 'openalgo-payload-'));
  let interpreter;
  try {
    const target = nativeTarget();
    const uv = uvBinary(work, target);
    const uvEnvironment = environmentOf(environment, work);
    interpreter = installPython(uv, work, runtime, target, uvEnvironment);
    command(uv, ['--no-config', '--no-python-downloads', 'pip', 'install', '--system', '--python', interpreter, '--link-mode', 'copy', '-r', requirements], work, uvEnvironment);
    const tool = join(REPOSITORY_ROOT, ...segmentsOf(SEAL));
    const sample = join(served, SAMPLE);
    const stated = JSON.parse(command(interpreter, [tool, '--part', 'install', '--root', join(payload, 'app'), '--sample', sample], work, uvEnvironment));
    const minted = Object.fromEntries(Object.entries(stated.secrets).map(([name, size]) => [name, randomBytes(size).toString('hex')]));
    const rows = stated.rows.map(([key, value]) => {
      if (Object.hasOwn(stated.values, key)) return [key, stated.values[key]];
      if (Object.hasOwn(minted, key)) return [key, minted[key]];
      if (value.includes(SECRET) && !Object.hasOwn(stated.secrets, key)) throw new Error(`[openalgo-payload] ${SAMPLE} of this app states a placeholder it mints no value for on ${key}`);
      return [key, value];
    });
    const text = rows.map(([key, value]) => `${key} = ${JSON.stringify(value)}`).join('\n');
    for (const name of [SAMPLE, ENVIRONMENT_FILE]) writeFileSync(join(payload, 'app', name), `${text}\n`, 'utf8');
    seal(interpreter, tool, served, payload, frontendTarget, work, uvEnvironment);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  rewrite(join(product, ...RESOURCE_CARD), (text) => substitute(text, RESOURCE_ROW, RESOURCE_ROW + RESOURCE_ADDITION, 'the product resource card'));
  rewrite(join(product, ...WORKER_CARD), (text) => {
    let card = substitute(text, WORKER_IMPORTS, WORKER_IMPORTS_ADDITION, 'the product worker');
    card = substitute(card, WORKER_SPAWN, WORKER_SPAWN_ADDITION, 'the product worker');
    for (const [anchor, replacement] of WORKER_FIELDS) card = substitute(card, anchor, replacement, 'the product worker');
    return substitute(card, WORKER_KILL, WORKER_KILL_ADDITION, 'the product worker');
  });
  rewrite(join(product, ...SEED_CARD), (text) => {
    const card = substitute(text, SEED_IMPORTS, SEED_IMPORTS_ADDITION, 'the product seed');
    const seeded = substitute(card, SEED_ANCHOR, SEED_ADDITION, 'the product seed');
    return `${seeded}${SEED_FUNCTION}`;
  });
  return { payload, interpreter };
}
