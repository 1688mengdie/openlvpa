import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT, standRun } from './target-dir.mjs';
import { adapterCrates, mirrorRoot, productRoot, readJsonIn, segmentsOf, seriesHome, takeRoot, workPath } from './absorbed-sources.mjs';

const SEAM_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams.json');

const REWRITE_CRATE = 'crates/seams/rewrite';

const EDGE_CRATE = 'lvpa_edge';

const EDGE_MEMBER = 'crates/seams/edge';

const CARD = 'Cargo.toml';

const AGENT_SDK = 'third_party/agent-sdk';

const AGENT_SDK_CARD = `${AGENT_SDK}/${CARD}`;

const BINARY = process.platform === 'win32' ? 'lvpa-rewrite.exe' : 'lvpa-rewrite';

function pathDependency(card, member) {
  return `{ path = ${JSON.stringify(relative(dirname(card), member).split(sep).join('/'))} }`;
}

const WORKSPACE_DEPENDENCIES = Object.freeze([
  [CARD, 'wasmi', '"0.31.2"'],
  [CARD, 'getrandom', '"0.2"'],
  [CARD, EDGE_CRATE, pathDependency(CARD, EDGE_MEMBER)],
  [AGENT_SDK_CARD, EDGE_CRATE, pathDependency(AGENT_SDK_CARD, EDGE_MEMBER)],
]);

const PROVIDERS_MEMBER = 'third_party/agent-sdk/src/crates/providers';

const PACKAGE_SCRIPT = 'scripts/desktop-nsh-package-common.mjs';

const MINIAPP_BUNDLE = 'miniapps/openalgo';

function landEdgeDependency() {
  return [
    {
      file: `${PROVIDERS_MEMBER}/${CARD}`,
      table: ['dependencies'],
      key: EDGE_CRATE,
      value: { set: '{ workspace = true }' },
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
  return WORKSPACE_DEPENDENCIES.map(([file, key, value]) => ({
    file,
    table: ['workspace', 'dependencies'],
    key,
    value: { set: value },
  }));
}

function trimmed(text) {
  return text.replace(/\s+/gu, '');
}

function landResources(bundle) {
  return [
    {
      file: PACKAGE_SCRIPT,
      after: `    [join(root, "THIRD_PARTY_NOTICES.md"), "THIRD_PARTY_NOTICES.md"],`,
      insert: [`    [join(root, "resources/${bundle}"), "resources/${bundle}"],`],
    },
  ];
}

function standingLines(at) {
  return new Set(readFileSync(at, 'utf8').split(/\r?\n/u).map((line) => line.trim()));
}

function carriedResources() {
  return landResources(MINIAPP_BUNDLE).every((row) => {
    const at = join(productRoot(), ...segmentsOf(row.file));
    return existsSync(at) && row.insert.every((line) => standingLines(at).has(line.trim()));
  });
}

function statementText(statement) {
  return statement.after === undefined ? statement.replacement : (statement.insert ?? []).join('');
}

function landed() {
  const statements = readJsonIn(SEAM_CARD).crates.flatMap((entry) =>
    entry.statements.map((statement) => ({
      at: join(seamRoot(), ...segmentsOf(entry.crate), ...segmentsOf(statement.file)),
      text: statementText(statement),
    })),
  );
  if (statements.length === 0 || !carriedResources()) return false;
  return statements.every(
    (statement) =>
      existsSync(statement.at) && trimmed(readFileSync(statement.at, 'utf8')).includes(trimmed(statement.text)),
  );
}

function syncCargoLocks(environment) {
  for (const root of [seamRoot(), join(seamRoot(), ...segmentsOf(AGENT_SDK))]) {
    if (!existsSync(join(root, 'Cargo.lock'))) continue;
    standRun('cargo', ['update', '--workspace'], { cwd: root, environment });
  }
}

export function applySeams(environment = process.env) {
  if (landed()) return;
  const tool = carryRewrite();
  const rewrite = buildRewrite(tool, environment);
  const rows = [
    ...landEdgeDependency(),
    ...landWorkspaceDependencies(),
    ...landMembersCard(rewrite, environment),
    ...landResources(MINIAPP_BUNDLE),
  ];
  const changes = workPath('changes.json');
  writeFileSync(changes, `${JSON.stringify({ changes: rows })}\n`, 'utf8');
  standRun(rewrite, ['apply', seamRoot(), SEAM_CARD, changes], { cwd: tool, environment });
  syncCargoLocks(environment);
}
