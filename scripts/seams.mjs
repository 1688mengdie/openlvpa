import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT, standRun } from './target-dir.mjs';
import { adapterCrates, mirrorRoot, productRoot, readJsonIn, segmentsOf, seriesHome, takeRoot, workPath } from './absorbed-sources.mjs';

const ADAPTER_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'adapters.json');

const SEAM_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams.json');

const REWRITE_CRATE = 'crates/seams/rewrite';

const EDGE_CRATE = 'lvpa_edge';

const CARD = 'Cargo.toml';

const BINARY = process.platform === 'win32' ? 'lvpa-rewrite.exe' : 'lvpa-rewrite';

const SOURCE = /^src\//u;

const PAYLOAD_RESOURCES = ['resources', 'miniapps'];

const PACKAGE_COMMON = ['scripts', 'desktop-nsh-package-common.mjs'];

const BACKEND_RESOURCES_KEY = 'dshProfile';

const WORKSPACE_DEPENDENCIES = Object.freeze([
  ['wasmi', '"0.31.2"'],
  ['getrandom', '"0.2"'],
  ['rustls', '{ version = "0.23", default-features = false, features = ["ring"] }'],
]);

const DESKTOP_MEMBER = 'src/apps/desktop';

const DESKTOP_EDGE_DEPENDENCY = 'lvpa-edge';

function landEdgeDependency(edge) {
  const card = join(productRoot(), CARD);
  if (!existsSync(card)) throw new Error(`[seams] ${card} stands nowhere, and the one dependency statement of this product stands in it`);
  const path = relative(productRoot(), join(productRoot(), ...segmentsOf(edge.at))).split(sep).join('/');
  return {
    file: CARD,
    table: ['workspace', 'dependencies'],
    key: EDGE_CRATE,
    value: { set: `{ path = ${JSON.stringify(path)} }` },
  };
}

function seamRoot() {
  return mirrorRoot(seriesHome());
}

export function seamSites() {
  if (!existsSync(SEAM_CARD)) throw new Error(`[seams] ${SEAM_CARD} stands nowhere, and it is the one statement of the statements this product takes over`);
  const tree = seamRoot();
  const crates = readJsonIn(SEAM_CARD)?.crates;
  if (!Array.isArray(crates) || crates.length === 0) throw new Error(`[seams] ${SEAM_CARD} names no crate, and a statement is taken over inside one`);
  return crates.map((crate) => {
    const at = segmentsOf(crate?.crate).join('/');
    const card = join(tree, ...segmentsOf(at), CARD);
    if (at === '' || !existsSync(card)) throw new Error(`[seams] ${SEAM_CARD} names ${JSON.stringify(crate?.crate)}, and ${card} states no package`);
    const statements = crate.statements ?? [];
    if (statements.length === 0) throw new Error(`[seams] ${SEAM_CARD} takes over no statement of ${at}`);
    return {
      crate: at,
      statements: statements.map((row) => {
        const file = segmentsOf(row?.file).join('/');
        if (!SOURCE.test(file)) {
          throw new Error(`[seams] ${at} states ${JSON.stringify(row?.file)}, and a statement of it stands in a file below the crate's own src`);
        }
        if (typeof row.function !== 'string' || row.function === '' || typeof row.head !== 'string' || row.head === '' || typeof row.replacement !== 'string' || row.replacement === '') {
          throw new Error(`[seams] ${at} states ${JSON.stringify(row)}, and a statement is a function, the words it opens on and the text written in its place`);
        }
        if (!existsSync(join(tree, ...segmentsOf(at), ...segmentsOf(file)))) {
          throw new Error(`[seams] ${at} states ${file}, and the product holds no such file`);
        }
        return { file, function: row.function, head: row.head, replacement: row.replacement };
      }),
    };
  });
}

function carryRewrite() {
  const from = join(REPOSITORY_ROOT, ...segmentsOf(REWRITE_CRATE));
  const to = workPath('tools', 'rewrite');
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, {
    recursive: true,
    filter: (at) => !relative(from, at).split(sep).includes('target'),
  });
  return to;
}

function buildRewrite(tool, environment) {
  const target = join(tool, 'target');
  standRun('cargo', ['build', '--manifest-path', join(tool, CARD)], {
    cwd: tool,
    environment: { ...environment, CARGO_TARGET_DIR: target },
  });
  const held = join(target, 'debug', BINARY);
  if (!existsSync(held)) throw new Error(`[seams] ${held} stands nowhere after the rewrite tool stands built, and the statements of this product are written by it`);
  return held;
}

function membersOf(rewrite, environment) {
  const said = standRun(rewrite, ['members', takeRoot(seriesHome())], {
    cwd: workPath('tools', 'rewrite'),
    environment,
    encoding: 'utf8',
  });
  const prefix = relative(mirrorRoot(seriesHome()), productRoot()).split(sep).join('/');
  return said.read
    .split(/\r?\n/u)
    .filter((line) => line !== '')
    .map((member) => (prefix === '' ? member : `${prefix}/${member}`));
}

function landMembersCard(rewrite, environment) {
  const rows = [...new Set([...membersOf(rewrite, environment), ...adapterCrates().map((crate) => crate.at)])];
  return rows.map((member) => ({
    file: CARD,
    table: ['workspace'],
    key: 'members',
    value: { append: JSON.stringify(member) },
  }));
}

function landWorkspaceDependencies() {
  const card = join(productRoot(), CARD);
  if (!existsSync(card)) throw new Error(`[seams] ${card} stands nowhere, and every member reads its inherited keys off it`);
  const held = readFileSync(card, 'utf8');
  if (!/^\[workspace\.dependencies\][^\n]*$/mu.test(held)) {
    throw new Error(`[seams] ${card} states no workspace dependency table, and the keys its members inherit stand read there`);
  }
  return WORKSPACE_DEPENDENCIES.map(([key, value]) => ({
    file: CARD,
    table: ['workspace', 'dependencies'],
    key,
    value: { set: value },
  }));
}

function landDesktopEdgeDependency() {
  const card = join(productRoot(), ...segmentsOf(DESKTOP_MEMBER), CARD);
  if (!existsSync(card)) throw new Error(`[seams] ${card} stands nowhere, and the desktop member reads the edge crate off it`);
  return {
    file: `${DESKTOP_MEMBER}/${CARD}`,
    table: ['dependencies'],
    key: DESKTOP_EDGE_DEPENDENCY,
    value: { set: '{ workspace = true }' },
  };
}

function landPayloadResources() {
  const card = join(productRoot(), ...PACKAGE_COMMON);
  if (!existsSync(card)) throw new Error(`[seams] ${card} stands nowhere, and every platform packaging script reads its resource list off it`);
  const held = readFileSync(card, 'utf8');
  if (!/export function backendResources\(/u.test(held)) {
    throw new Error(`[seams] ${card} states no backendResources, and the resources a package ships stand stated in it`);
  }
  const placed = PAYLOAD_RESOURCES.join('/');
  return {
    file: PACKAGE_COMMON.join('/'),
    opening: '{',
    key: BACKEND_RESOURCES_KEY,
    replacement: `${BACKEND_RESOURCES_KEY}: [join(root, ${JSON.stringify(placed)}), ${JSON.stringify(placed)}],`,
  };
}

export function applySeams(environment = process.env) {
  const crates = seamSites();
  const edge = adapterCrates().find((held) => held.name === EDGE_CRATE);
  if (edge === undefined) throw new Error(`[seams] ${ADAPTER_CARD} names no ${EDGE_CRATE}, and every crate of ${SEAM_CARD} stands stated to read it`);
  const tool = carryRewrite();
  const rewrite = buildRewrite(tool, environment);
  const rows = [
    landEdgeDependency(edge),
    ...landWorkspaceDependencies(),
    landDesktopEdgeDependency(),
    ...landMembersCard(rewrite, environment),
  ];
  const changes = workPath('changes.json');
  writeFileSync(changes, `${JSON.stringify({ changes: rows })}\n`, 'utf8');
  const scripts = workPath('scripts.json');
  writeFileSync(scripts, `${JSON.stringify({ scripts: [landPayloadResources()] })}\n`, 'utf8');
  standRun(rewrite, ['apply', seamRoot(), SEAM_CARD, changes], { cwd: tool, environment });
  standRun(rewrite, ['apply-script', productRoot(), scripts], { cwd: tool, environment });
  return { crates: crates.map((crate) => crate.crate) };
}
