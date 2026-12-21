import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import {
  REPOSITORY_ROOT,
  adapterCrates,
  layFresh,
  productRoot,
  readJsonIn,
  seamRoot,
  segmentsOf,
  seriesHome,
  takeRoot,
  workPath,
} from './absorbed-sources.mjs';
import { planLanded, standRun, treeFingerprint } from './target-dir.mjs';

const SEAM_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams.json');

const REWRITE_CRATE = 'crates/seams/rewrite';

const SEAMS_SOURCE = 'crates/seams';

const EDGE_CRATE = 'lvpa_edge';

const EDGE_MEMBER = 'crates/seams/edge';

const QODER_CRATE = 'lvpa-qoder-adapter';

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
  ];
}

function carryRewrite() {
  const to = workPath('tools', 'rewrite');
  layFresh(join(REPOSITORY_ROOT, ...segmentsOf(REWRITE_CRATE)), to);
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
  const said = standRun(rewrite, ['members', join(seamRoot(), CARD)], {
    cwd: workPath('tools', 'rewrite'),
    environment,
    encoding: 'utf8',
  });
  const prefix = relative(seamRoot(), productRoot()).split(sep).join('/');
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
  const unsettled = [];
  for (const root of [seamRoot(), join(seamRoot(), ...segmentsOf(AGENT_SDK))]) {
    if (!existsSync(join(root, 'Cargo.lock'))) continue;
    try {
      standRun('cargo', ['update', '--workspace'], { cwd: root, environment });
    } catch (error) {
      unsettled.push(error.message);
    }
  }
  if (unsettled.length > 0) throw new Error(unsettled.join('\n'));
}

function seamRows(rewrite, environment) {
  return [
    ...landEdgeDependency(),
    ...landWorkspaceDependencies(),
    ...landMembersCard(rewrite, environment),
  ];
}

function seamChanges(rows) {
  const changes = workPath('changes.json');
  writeFileSync(changes, `${JSON.stringify({ changes: rows })}\n`, 'utf8');
  return changes;
}

function seamsStand(rewrite, tool, environment) {
  try {
    standRun(rewrite, ['seams', seamRoot(), SEAM_CARD], {
      cwd: tool,
      environment,
      encoding: 'utf8',
    });
    return true;
  } catch {
    return false;
  }
}

function relaidSeamFiles() {
  const from = takeRoot(seriesHome());
  const to = seamRoot();
  const seen = new Set();
  for (const entry of readJsonIn(SEAM_CARD).crates) {
    for (const row of entry.statements) {
      const at = join(...segmentsOf(entry.crate), ...segmentsOf(row.file));
      if (seen.has(at)) continue;
      seen.add(at);
      const source = join(from, ...segmentsOf(at));
      if (!existsSync(source)) continue;
      writeFileSync(join(to, ...segmentsOf(at)), readFileSync(source));
    }
  }
}

export function seamParts(mirror = []) {
  return [
    ['members', treeFingerprint(join(REPOSITORY_ROOT, ...segmentsOf(SEAMS_SOURCE)))],
    ['card', treeFingerprint(SEAM_CARD)],
    ...mirror.map(([name, value]) => [`mirror:${name}`, value]),
  ];
}

export function seamsLaid(parts, seamStamp, environment) {
  const plan = planLanded({
    at: seamRoot(),
    parts,
    stamp: seamStamp,
    outputExists: () => existsSync(join(seamRoot(), CARD)),
  });
  return !plan.shouldBuild;
}

export function applySeams(environment = process.env) {
  const { tool, rewrite } = laidRewrite(environment);
  const changes = seamChanges(seamRows(rewrite, environment));
  relaidSeamFiles();
  standRun(rewrite, ['apply', seamRoot(), SEAM_CARD, changes], { cwd: tool, environment });
  if (!seamsStand(rewrite, tool, environment)) {
    throw new Error('[seams] rows applied onto the product still stand unread as laid');
  }
  try {
    syncCargoLocks(environment);
  } catch (error) {
    throw new Error(`[seams] rows laid, locks not updated: ${error.message}`);
  }
}
