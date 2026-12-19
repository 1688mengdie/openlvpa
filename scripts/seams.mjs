import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, sep } from 'node:path';
import {
  REPOSITORY_ROOT,
  adapterCrates,
  mirrorRoot,
  productRoot,
  segmentsOf,
  seriesHome,
  takeRoot,
  workPath,
} from './absorbed-sources.mjs';
import { standRun, treeFingerprint } from './target-dir.mjs';

const SEAM_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams.json');

const REWRITE_CRATE = 'crates/seams/rewrite';

const EDGE_CRATE = 'lvpa_edge';

const EDGE_MEMBER = 'crates/seams/edge';

const QODER_CRATE = 'lvpa-qoder-adapter';

const CARD = 'Cargo.toml';

const AGENT_SDK = 'third_party/agent-sdk';

const AGENT_SDK_CARD = `${AGENT_SDK}/${CARD}`;

const BINARY = process.platform === 'win32' ? 'lvpa-rewrite.exe' : 'lvpa-rewrite';

const SEAM_STAMP = '.lvpa-seams-stamp.json';

const SEAMS_PLACE = join(REPOSITORY_ROOT, 'crates', 'seams');

function pathDependency(card, member) {
  return `{ path = ${JSON.stringify(relative(dirname(card), member).split(sep).join('/'))} }`;
}

const WORKSPACE_DEPENDENCIES = Object.freeze([
  [CARD, 'wasmi', '"0.31.2"'],
  [CARD, 'getrandom', '"0.2"'],
  [CARD, EDGE_CRATE, pathDependency(CARD, EDGE_MEMBER)],
  [AGENT_SDK_CARD, EDGE_CRATE, pathDependency(AGENT_SDK_CARD, EDGE_MEMBER)],
  [AGENT_SDK_CARD, QODER_CRATE, pathDependency(AGENT_SDK_CARD, 'crates/seams/qoder-adapter')],
]);

const PROVIDERS_MEMBER = 'third_party/agent-sdk/src/crates/providers';

function landEdgeDependency() {
  return [
    {
      file: `${PROVIDERS_MEMBER}/${CARD}`,
      table: ['dependencies'],
      key: EDGE_CRATE,
      value: { set: '{ workspace = true }' },
    },
    {
      file: `${PROVIDERS_MEMBER}/${CARD}`,
      table: ['dependencies'],
      key: QODER_CRATE,
      value: { set: '{ workspace = true }' },
    },
    {
      file: 'src/crates/assembly/core/Cargo.toml',
      table: ['dependencies'],
      key: EDGE_CRATE,
      value: { set: '{ workspace = true }' },
    },
    {
      file: 'src/crates/services/services-integrations/Cargo.toml',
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

let laidTool = null;

function laidRewrite(environment) {
  if (laidTool === null || !existsSync(laidTool.tool)) {
    const tool = carryRewrite();
    laidTool = { tool, rewrite: buildRewrite(tool, environment) };
  }
  return laidTool;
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

function syncCargoLocks(environment) {
  for (const root of [seamRoot(), join(seamRoot(), ...segmentsOf(AGENT_SDK))]) {
    if (!existsSync(join(root, 'Cargo.lock'))) continue;
    standRun('cargo', ['update', '--workspace'], { cwd: root, environment });
  }
}

function seamStamp() {
  return join(seamRoot(), SEAM_STAMP);
}

function seamParts() {
  return [
    ['seams', treeFingerprint(SEAMS_PLACE)],
    ['wiring', treeFingerprint(SEAM_CARD)],
  ];
}

function seamFingerprint(parts) {
  const hash = createHash('sha256');
  hash.update('schema:1\n');
  for (const [name, value] of parts) hash.update(`${name}:${value}\n`);
  return hash.digest('hex');
}

export function seamsLaid(environment) {
  const card = join(seamRoot(), CARD);
  if (!existsSync(card)) return false;
  const stamp = seamStamp();
  if (!existsSync(stamp)) return false;
  let held;
  try {
    held = JSON.parse(readFileSync(stamp, 'utf8'));
  } catch {
    return false;
  }
  if (held?.schema !== 1 || held?.fingerprint !== seamFingerprint(seamParts())) return false;
  const { rewrite } = laidRewrite(environment);
  const said = standRun(rewrite, ['members', card], {
    cwd: workPath('tools', 'rewrite'),
    environment,
    encoding: 'utf8',
  });
  return said.read.split(/\r?\n/u).filter((one) => one !== '').includes(EDGE_MEMBER);
}

export function applySeams(environment = process.env) {
  if (seamsLaid(environment)) return;
  const { tool, rewrite } = laidRewrite(environment);
  const rows = [
    ...landEdgeDependency(),
    ...landWorkspaceDependencies(),
    ...landMembersCard(rewrite, environment),
  ];
  const changes = workPath('changes.json');
  writeFileSync(changes, `${JSON.stringify({ changes: rows })}\n`, 'utf8');
  standRun(rewrite, ['apply', seamRoot(), SEAM_CARD, changes], { cwd: tool, environment });
  syncCargoLocks(environment);
  writeFileSync(seamStamp(), `${JSON.stringify({ schema: 1, fingerprint: seamFingerprint(seamParts()) })}\n`);
}
