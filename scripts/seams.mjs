import { existsSync, readFileSync, writeFileSync } from 'node:fs';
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

function readSeamConstant(source) {
  const withoutContinuations = source.replace(/\\\r?\n\s*/g, ' ');
  const parts = [...withoutContinuations.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  const value = parts.join('');
  if (!value) throw new Error('empty http.rs constant');
  return value;
}

function materializeMiniAppFramePage() {
  const httpRsPath = join(seamRoot(), 'src/crates/adapters/obp/src/server/http.rs');
  const httpRs = readFileSync(httpRsPath, 'utf8').replace(/\r\n/g, '\n');
  const cspMatch = httpRs.match(/const MINIAPP_FRAME_CSP:\s*&str\s*=\s*([\s\S]*?)"\s*;/);
  const htmlMatch = httpRs.match(/const MINIAPP_FRAME_HTML:\s*&str\s*=\s*r#"([\s\S]*?)"#\s*;/);
  if (!cspMatch || !htmlMatch) throw new Error(`cannot extract MINIAPP_FRAME_CSP/HTML from ${httpRsPath}`);
  const rawCsp = readSeamConstant(`${cspMatch[1]}"`);
  const csp = rawCsp
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith('frame-ancestors'))
    .join('; ');
  const html = htmlMatch[1];
  if (!csp.includes('unsafe-inline') || csp.includes('frame-ancestors') || csp.includes(';;') || csp.endsWith(';') || !html.startsWith('<!doctype html>')) {
    throw new Error('unexpected MINIAPP_FRAME_CSP/HTML shape in http.rs');
  }
  const loaderPath = join(seamRoot(), 'src/nsh-ui/web/ui-loader.js');
  const loader = readFileSync(loaderPath, 'utf8');
  for (const [re, replacement, marker] of [
    [/^  const MINIAPP_FRAME_CSP = .*;$/m, `  const MINIAPP_FRAME_CSP = ${JSON.stringify(csp)};`, '/*LVPA_HTTP_RS_MINIAPP_FRAME_CSP*/'],
    [/^  const MINIAPP_FRAME_HTML = .*;$/m, `  const MINIAPP_FRAME_HTML = ${JSON.stringify(html)};`, '/*LVPA_HTTP_RS_MINIAPP_FRAME_HTML*/'],
  ]) {
    if (loader.split(re).length - 1 !== 1 || !loader.includes(marker)) {
      throw new Error(`ui-loader.js placeholder missing or not unique: ${marker}`);
    }
  }
  const next = loader
    .replace(/^  const MINIAPP_FRAME_CSP = .*;$/m, `  const MINIAPP_FRAME_CSP = ${JSON.stringify(csp)};`)
    .replace(/^  const MINIAPP_FRAME_HTML = .*;$/m, `  const MINIAPP_FRAME_HTML = ${JSON.stringify(html)};`);
  writeFileSync(loaderPath, next, 'utf8');
}

export function applySeams(environment = process.env) {
  const { tool, rewrite } = laidRewrite(environment);
  const changes = seamChanges(seamRows());
  standRun(rewrite, ['apply', seamRoot(), SEAM_CARD, changes], { cwd: tool, environment });
  materializeMiniAppFramePage();
}
