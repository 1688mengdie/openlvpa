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

const WORKSPACE_DEPENDENCIES = Object.freeze([
  ['wasmi', '"0.31.2"'],
  ['getrandom', '"0.2"'],
  ['reqwest', '{ version = "0.13.4", default-features = false, features = ["rustls-no-provider"] }'],
  ['rustls', '{ version = "0.23", default-features = false, features = ["ring", "std", "tls12"] }'],
]);

const DESKTOP_MEMBER = 'src/apps/desktop';

function seamCard() {
  if (!existsSync(SEAM_CARD)) throw new Error(`[seams] ${SEAM_CARD} stands nowhere, and it is the one statement of the statements this product takes over`);
  return readJsonIn(SEAM_CARD).crates.map((crate) => segmentsOf(crate?.crate).join('/'));
}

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

function landSpaceFrame() {
  const file = 'src/nsh-ui/src/spaceFrame.ts';
  return [
    {
      file,
      after: '  html: string;',
      insert: ['  html: string;', '  url?: string;', '  bridgeScript?: string;', '  uiScript?: string;'],
    },
    {
      file,
      after: '      const html = text(app.compiled_html ?? app.compiledHtml);',
      insert: [
        '      const html = text(app.compiled_html ?? app.compiledHtml);',
        '      const url = text(app.url);',
        '      const uiScript = text((app.source as Record<string, unknown> | undefined)?.ui_js);',
      ],
    },
    {
      file,
      after: '      if (!html.trim()) throw new Error("MiniApp document is empty; rebuild it in OpenBitFun");',
      insert: ['      if (!html.trim() && !url) throw new Error("MiniApp document is empty; rebuild it in OpenBitFun");'],
    },
    {
      file,
      after: '        html,',
      insert: ['        html: url ? "" : html,', '        url: url || undefined,'],
    },
    {
      file,
      after: '        baseUrl: spaceDocumentBaseUrl(platform.os, html),',
      insert: [
        '        baseUrl: spaceDocumentBaseUrl(platform.os, html),',
        '        bridgeScript: text(answer?.bridgeScript) || undefined,',
        '        uiScript: uiScript || undefined,',
      ],
    },
  ];
}

function landWebViewFrame(file) {
  return [
    {
      file,
      after: 'html={boot().html}',
      insert: [
        'html={boot().url ? undefined : boot().html}',
        'src={boot().url}',
        'baseUrl={boot().url ? undefined : boot().baseUrl}',
      ],
    },
    {
      file,
      after: 'baseUrl={boot().baseUrl}',
    },
    {
      file,
      after: 'injectedJavaScriptBeforeContentLoaded={SPACE_FRAME_SHIM}',
      insert: [
        `injectedJavaScriptBeforeContentLoaded={[SPACE_FRAME_SHIM, boot().bridgeScript, boot().uiScript].filter(Boolean).join("\\n")}`,
      ],
    },
  ];
}

function landNshUi() {
  return [
    ...landSpaceFrame(),
    ...landWebViewFrame('src/nsh-ui/src/ui/miniAppFrame.tsx'),
    ...landWebViewFrame('src/nsh-ui/src/miniAppWindows.tsx'),
  ];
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
    key: EDGE_CRATE,
    value: { set: '{ workspace = true }' },
  };
}

const TOOLCHAIN_CARD = join(REPOSITORY_ROOT, 'crates', 'seams', 'rewrite', 'rust-toolchain.toml');

function landSeamProductRoot() {
  cpSync(TOOLCHAIN_CARD, join(productRoot(), 'rust-toolchain.toml'));
}

export function applySeams(environment = process.env) {
  const crates = seamCard();
  const edge = adapterCrates().find((held) => held.name === EDGE_CRATE);
  if (edge === undefined) throw new Error(`[seams] ${ADAPTER_CARD} names no ${EDGE_CRATE}, and every crate of ${SEAM_CARD} stands stated to read it`);
  const tool = carryRewrite();
  const rewrite = buildRewrite(tool, environment);
  landSeamProductRoot();
  const rows = [
    landEdgeDependency(edge),
    ...landWorkspaceDependencies(),
    landDesktopEdgeDependency(),
    ...landMembersCard(rewrite, environment),
    {
      file: 'scripts/desktop-nsh-package-common.mjs',
      after: '[join(root, "src/apps/extension-host/dist/extension-host.js"), "resources/ext-host/extension-host.js"],',
      insert: [
        '[join(root, "src/apps/extension-host/dist/extension-host.js"), "resources/ext-host/extension-host.js"],',
        '[join(root, "resources/miniapps/openalgo"), "resources/miniapps/openalgo"],',
      ],
    },
    ...landNshUi(),
  ];
  const changes = workPath('changes.json');
  writeFileSync(changes, `${JSON.stringify({ changes: rows })}\n`, 'utf8');
  standRun(rewrite, ['apply', seamRoot(), SEAM_CARD, changes], { cwd: tool, environment });
  return { crates };
}
