import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import {
  REPOSITORY_ROOT,
  adapterCrates,
  layFresh,
  seamRoot,
  segmentsOf,
  workPath,
} from './absorbed-sources.mjs';
import { standRun } from './target-dir.mjs';

const SEAM_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams.json');

const REWRITE_CRATE = 'crates/seams/rewrite';

const EDGE_CRATE = 'lvpa_edge';

const EDGE_MEMBER = 'crates/seams/edge';

const QODER_CRATE = 'lvpa-qoder-adapter';

const CODEBUDDY_CRATE = 'lvpa-codebuddy-adapter';

const CODEBUDDY_MEMBER = 'crates/seams/codebuddy-adapter';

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
  [AGENT_SDK_CARD, 'wasmi', '"0.31.2"'],
  [AGENT_SDK_CARD, 'getrandom', '"0.2"'],
  [AGENT_SDK_CARD, EDGE_CRATE, pathDependency(AGENT_SDK_CARD, EDGE_MEMBER)],
  [AGENT_SDK_CARD, QODER_CRATE, pathDependency(AGENT_SDK_CARD, 'crates/seams/qoder-adapter')],
  [AGENT_SDK_CARD, CODEBUDDY_CRATE, pathDependency(AGENT_SDK_CARD, CODEBUDDY_MEMBER)],
]);

const PROVIDERS_MEMBER = 'third_party/agent-sdk/src/crates/providers';

function landEdgeDependency() {
  return [
    ...[
      PROVIDERS_MEMBER,
      'src/crates/services/services-integrations',
      'src/crates/assembly/core',
      'src/apps/desktop',
    ].map((member) => ({
      file: `${member}/${CARD}`,
      table: ['dependencies'],
      key: EDGE_CRATE,
      value: { set: '{ workspace = true }' },
    })),
    {
      file: `${PROVIDERS_MEMBER}/${CARD}`,
      table: ['dependencies'],
      key: QODER_CRATE,
      value: { set: '{ workspace = true }' },
    },
    {
      file: `${PROVIDERS_MEMBER}/${CARD}`,
      table: ['dependencies'],
      key: CODEBUDDY_CRATE,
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

function landMembersCard() {
  return adapterCrates().map((crate) => ({
    file: CARD,
    table: ['workspace'],
    key: 'members',
    value: { append: JSON.stringify(crate.at) },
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

function seamRows() {
  return [
    ...landEdgeDependency(),
    ...landWorkspaceDependencies(),
    ...landMembersCard(),
  ];
}

function seamChanges(rows) {
  const changes = workPath('changes.json');
  writeFileSync(changes, `${JSON.stringify({ changes: rows })}\n`, 'utf8');
  return changes;
}

export function applySeams(environment = process.env) {
  const { tool, rewrite } = laidRewrite(environment);
  const changes = seamChanges(seamRows());
  standRun(rewrite, ['apply', seamRoot(), SEAM_CARD, changes], { cwd: tool, environment });
}
