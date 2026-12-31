#!/usr/bin/env node

import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOSITORY_ROOT = process.env.OPENLVPA_REPO_ROOT
  ? resolve(process.env.OPENLVPA_REPO_ROOT)
  : dirname(dirname(fileURLToPath(import.meta.url)));

const DECLARATION_PATH = join(REPOSITORY_ROOT, 'scripts', 'absorbed-sources.json');

const SERIES_MECHANISM = 'cargo-workspace';

const PAYLOAD_MECHANISM = 'python-payload';

const SHAPE_PATH = join(REPOSITORY_ROOT, 'crates', 'wiring', 'shape', 'chain.json');

const SEAMS_PLACE = join(REPOSITORY_ROOT, 'crates', 'seams');

const BUILTIN_ASSETS_PLACE = [
  'src',
  'crates',
  'contracts',
  'product-domains',
  'src',
  'miniapp',
  'builtin',
  'assets',
];

const SEED_BUILTIN_ASSETS = ['crates', 'seams', 'edge', 'assets', 'openalgo'];

const PRODUCT_PLACE = '成品仓';

const WORK_PLACE = '中间区';

export const CARRIED_DIRECTORIES = ['.git', '.github', 'node_modules', '__pycache__', '.venv'];

export function readJsonIn(at) {
  const text = readFileSync(at, 'utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${at} is not readable as JSON (${error.message})`);
  }
}

function declaration() {
  return readJsonIn(DECLARATION_PATH);
}

export function absorbedProjects() {
  return declaration()?.projects;
}

export function mechanism(project) {
  return project?.product === '.' ? SERIES_MECHANISM : PAYLOAD_MECHANISM;
}

export function compiledProjects() {
  return absorbedProjects().filter((project) => mechanism(project) === SERIES_MECHANISM);
}

export function payloadProject(projects, id) {
  const project = projects.find((held) => held.id === id);
  if (project === undefined) throw new Error(`no payload project \`${id}\` stands in the declaration`);
  return project;
}

export function seriesHome() {
  return absorbedProjects().find((project) => project.product === '.');
}

function crateCard(dir) {
  const at = join(SEAMS_PLACE, dir, 'Cargo.toml');
  const lines = readFileSync(at, 'utf8').split(/\r?\n/u);
  let section = '';
  let name;
  for (const line of lines) {
    const header = /^\[([^\]]+)\]/u.exec(line.trim());
    if (header !== null) {
      section = header[1].trim();
      if (section === 'workspace') return null;
      continue;
    }
    const declared = /^name\s*=\s*"([^"]+)"/u.exec(line.trim());
    if (section === 'package' && declared !== null) name = declared[1];
  }
  return name === undefined ? null : { name, at: `crates/seams/${dir}` };
}

export function adapterCrates() {
  return readdirSync(SEAMS_PLACE, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => crateCard(entry.name))
    .filter((crate) => crate !== null);
}

export function landAdapters() {
  const held = [];
  for (const crate of adapterCrates()) {
    const from = join(REPOSITORY_ROOT, ...segmentsOf(crate.at));
    const to = join(productRoot(), ...segmentsOf(crate.at));
    layFresh(from, to, {
      verbatimSymlinks: true,
      filter: (at) => {
        const rel = relative(from, at).replace(/\\/gu, '/');
        return !hiddenFromWalk(rel) && !rel.startsWith('assets/openalgo') && !rel.startsWith('assets/builtin_skills');
      },
    });
    held.push(`${crate.at}:${crate.name}`);
  }
  layFresh(join(REPOSITORY_ROOT, ...SEED_BUILTIN_ASSETS), join(productRoot(), ...BUILTIN_ASSETS_PLACE, 'openalgo'));
  held.push(`${BUILTIN_ASSETS_PLACE.join('/')}/openalgo`);
  const skillsFrom = join(SEAMS_PLACE, 'edge', 'assets', 'builtin_skills');
  const skillsTo = join(productRoot(), 'src', 'crates', 'assembly', 'core', 'builtin_skills');
  mkdirSync(skillsTo, { recursive: true });
  for (const entry of readdirSync(skillsFrom)) {
    cpSync(join(skillsFrom, entry), join(skillsTo, entry), { recursive: true });
  }
  return held;
}

function shape() {
  const card = readJsonIn(SHAPE_PATH);
  return [...(card?.products ?? []), ...(card?.work ?? [])];
}

function placeAt(name) {
  const place = shape().find((held) => held.name === name);
  if (place === undefined) throw new Error(`no place \`${name}\` stands in the chain card`);
  return place.at;
}

export function statedPlace(name) {
  return join(REPOSITORY_ROOT, ...segmentsOf(placeAt(name)));
}

export function productRoot() {
  return statedPlace(PRODUCT_PLACE);
}

export function workPath(...segments) {
  return join(statedPlace(WORK_PLACE), ...segments);
}

export function takeRoot(project) {
  return workPath(project.id);
}

export function mirrorRoot(project) {
  return join(productRoot(), ...segmentsOf(project.product));
}

export function segmentsOf(place) {
  return String(place ?? '').replace(/\\/gu, '/').split('/').filter((part) => part !== '' && part !== '.');
}

export function seamRoot() {
  return mirrorRoot(seriesHome());
}

function hiddenFromWalk(where) {
  const parts = segmentsOf(where);
  return parts.some((part) => CARRIED_DIRECTORIES.includes(part));
}

export function layFresh(from, to, options) {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, {
    recursive: true,
    filter: (at) => at === from || !hiddenFromWalk(relative(from, at)),
    ...options,
  });
}

export function miniappBundlePlace(id) {
  return join(productRoot(), 'resources', 'miniapps', id);
}

export function landTreeCards() {
  for (const project of compiledProjects()) {
    const from = takeRoot(project);
    const to = mirrorRoot(project);
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from, { withFileTypes: true })) {
      if (hiddenFromWalk(entry.name)) continue;
      layFresh(join(from, entry.name), join(to, entry.name), { verbatimSymlinks: true });
    }
  }
  for (const name of [...PRODUCT_DOCS, 'scripts/absorbed-sources.json', 'scripts/release-notes/0.0.1.md']) {
    const from = join(REPOSITORY_ROOT, name);
    const to = join(productRoot(), name);
    if (existsSync(from)) {
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to);
    }
  }
  const docsFrom = join(REPOSITORY_ROOT, 'docs');
  if (existsSync(docsFrom)) cpSync(docsFrom, join(productRoot(), 'docs'), { recursive: true });
  applyReleaseMetadata();
}

const RELEASE_VERSION = '0.0.1';

const PRODUCT_DOCS = [
  'README.md',
  'README.zh-CN.md',
  'README.en.md',
  'INSTALL.md',
  'CONTRIBUTING.md',
  'CONTRIBUTING_CN.md',
  'CODE_OF_CONDUCT.md',
  'SECURITY.md',
  'SECURITY_CN.md',
  'DISCLAIMER.md',
  'CHANGELOG.md',
  'LICENSE',
  'LICENSE-MIT',
  'LICENSE-AGPL-3.0',
  'NOTICE',
];

export function applyReleaseMetadata() {
  const root = productRoot();
  for (const rel of ['package.json', 'src/apps/desktop-nsh/nsh.json', 'src/miniapp-market-web/package.json']) {
    const at = join(root, rel);
    const json = JSON.parse(readFileSync(at, 'utf8'));
    json.version = RELEASE_VERSION;
    writeFileSync(at, JSON.stringify(json, null, 2) + '\n', 'utf8');
  }
  const manifestAt = join(root, '.release-please-manifest.json');
  const manifest = JSON.parse(readFileSync(manifestAt, 'utf8'));
  manifest['.'] = RELEASE_VERSION;
  writeFileSync(manifestAt, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const replaceVersion = (rel, pattern, text) => {
    const at = join(root, rel);
    const raw = readFileSync(at, 'utf8');
    if (!pattern.test(raw)) throw new Error(`release version anchor missing in ${rel}`);
    writeFileSync(at, raw.replace(pattern, text), 'utf8');
  };
  replaceVersion('Cargo.toml', /^version = "[^"]+" # x-release-please-version$/m, `version = "${RELEASE_VERSION}" # x-release-please-version`);
  replaceVersion('src/apps/relay-server/Cargo.toml', /^version = "[^"]+" # x-release-please-version$/m, `version = "${RELEASE_VERSION}" # x-release-please-version`);
  replaceVersion('src/crates/services/relay-service/Cargo.toml', /^version = "[^"]+"/m, `version = "${RELEASE_VERSION}"`);
  replaceVersion('src/crates/services/page-function-runtime/Cargo.toml', /^version = "[^"]+"/m, `version = "${RELEASE_VERSION}"`);
  const lockAt = join(root, 'Cargo.lock');
  writeFileSync(
    lockAt,
    readFileSync(lockAt, 'utf8').replace(
      /(\[\[package\]\]\r?\nname = "[^"]+"\r?\nversion = )"2\.0\.0"(?=\r?\n(?!source = ))/g,
      `$1"${RELEASE_VERSION}"`,
    ),
    'utf8',
  );
  const syncPathDeps = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (['target', 'node_modules', '.git'].includes(entry.name)) continue;
      const at = join(dir, entry.name);
      if (entry.isDirectory()) {
        syncPathDeps(at);
        continue;
      }
      if (entry.name !== 'Cargo.toml') continue;
      const raw = readFileSync(at, 'utf8');
      const next = raw.replace(/(\w[\w-]*\s*=\s*\{\s*version\s*=\s*")2\.0\.0("\s*,\s*path\s*=)/g, `$1${RELEASE_VERSION}$2`);
      if (next !== raw) writeFileSync(at, next, 'utf8');
    }
  };
  syncPathDeps(root);
  const pkgScriptAt = join(root, 'scripts', 'package-desktop-nsh-windows.mjs');
  let pkgScript = readFileSync(pkgScriptAt, 'utf8').replace(/\r\n/g, '\n');
  const anchor = '  const installer = buildWindowsInstaller({\n    sourceDir: app,\n    outputDir: outDir,\n    identity,\n';
  if (pkgScript.split(anchor).length !== 2) throw new Error('installer identity anchor not unique');
  pkgScript = pkgScript.replace(anchor, anchor.replace('    identity,\n', "    identity: { ...identity, fileStem: 'OpenLVPA', displayName: 'OpenLVPA' },\n"));
  const seams = [
    [
      'import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";',
      'import { createHash } from "node:crypto";\nimport { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";',
    ],
    ['import { join } from "node:path";', 'import { basename, join } from "node:path";'],
    [
      '  requireFiles([installer.outputPath]);\n',
      '  requireFiles([installer.outputPath]);\n'
        + '  writeFileSync(\n'
        + "    join(outDir, 'SHA256SUMS'),\n"
        + '    `${createHash("sha256").update(readFileSync(installer.outputPath)).digest("hex")}  ${basename(installer.outputPath)}\\n`,\n'
        + "    'utf8',\n"
        + '  );\n',
    ],
  ];
  for (const [from, to] of seams) {
    if (pkgScript.split(from).length !== 2) throw new Error(`installer seam anchor not unique: ${from}`);
    pkgScript = pkgScript.replace(from, to);
  }
  writeFileSync(pkgScriptAt, pkgScript, 'utf8');
}

