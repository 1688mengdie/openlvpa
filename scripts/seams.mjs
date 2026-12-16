import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT, standRun } from './target-dir.mjs';
import { adapterCrates, mirrorRoot, productRoot, segmentsOf, seriesHome, takeRoot, workPath } from './absorbed-sources.mjs';

const SEAM_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams.json');

const REWRITE_CRATE = 'crates/seams/rewrite';

const EDGE_CRATE = 'lvpa_edge';

const CARD = 'Cargo.toml';

const BINARY = process.platform === 'win32' ? 'lvpa-rewrite.exe' : 'lvpa-rewrite';

const WORKSPACE_DEPENDENCIES = Object.freeze([
  ['wasmi', '"0.31.2"'],
  ['getrandom', '"0.2"'],
  ['reqwest', '{ version = "0.13.4", default-features = false, features = ["rustls-no-provider"] }'],
  ['rustls', '{ version = "0.23", default-features = false, features = ["ring", "std", "tls12"] }'],
]);

const PROVIDERS_MEMBER = 'third_party/agent-sdk/src/crates/providers';

function declaredPath(inside) {
  return join(productRoot(), ...segmentsOf(inside));
}

function landEdgeDependency(edge) {
  return [
    {
      file: `${PROVIDERS_MEMBER}/${CARD}`,
      table: ['dependencies'],
      key: EDGE_CRATE,
      value: { set: `{ path = ${JSON.stringify(relative(declaredPath(PROVIDERS_MEMBER), declaredPath(edge.at)).split(sep).join('/'))} }` },
    },
  ];
}

function seamRoot() {
  return mirrorRoot(seriesHome());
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
  return join(target, 'debug', BINARY);
}

function membersOf(rewrite, environment) {
  const said = standRun(rewrite, ['members', join(takeRoot(seriesHome()), CARD)], {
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
  const rows = new Set([...membersOf(rewrite, environment), ...adapterCrates().map((crate) => crate.at)]);
  return [...rows].map((member) => ({
    file: CARD,
    table: ['workspace'],
    key: 'members',
    value: { append: JSON.stringify(member) },
  }));
}

function landWorkspaceDependencies() {
  return WORKSPACE_DEPENDENCIES.map(([key, value]) => ({
    file: CARD,
    table: ['workspace', 'dependencies'],
    key,
    value: { set: value },
  }));
}

function landResources(bundle) {
  return [
    {
      file: 'scripts/desktop-nsh-package-common.mjs',
      after: 'export function backendResources({ webSite, dshProfile = null }) {',
      insert: ['const present = join(root, "target", "desktop-dev");'],
    },
    {
      file: 'scripts/desktop-nsh-package-common.mjs',
      after: '[join(desktop, "resources/worker_host.js"), "resources/worker_host.js"],',
      insert: [
        `[join(present, "backend"), "resources/${bundle}/backend"],`,
        `[join(present, "python"), "resources/${bundle}/python"],`,
      ],
    },
  ];
}

export function applySeams(environment = process.env) {
  const edge = adapterCrates().find((held) => held.name === EDGE_CRATE);
  const tool = carryRewrite();
  const rewrite = buildRewrite(tool, environment);
  const rows = [
    ...landEdgeDependency(edge),
    ...landWorkspaceDependencies(),
    ...landMembersCard(rewrite, environment),
    ...landResources('miniapps/openalgo'),
  ];
  const changes = workPath('changes.json');
  writeFileSync(changes, `${JSON.stringify({ changes: rows })}\n`, 'utf8');
  standRun(rewrite, ['apply', seamRoot(), SEAM_CARD, changes], { cwd: tool, environment });
  rmSync(workPath(), { recursive: true, force: true });
}
