import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { REPOSITORY_ROOT, standRun } from './target-dir.mjs';
import { adapterCrates, mirrorRoot, productRoot, readJsonIn, segmentsOf, seriesHome, takeRoot, workPath } from './absorbed-sources.mjs';

const SEAM_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'seams.json');

const WORDINGS_CARD = join(REPOSITORY_ROOT, 'crates', 'wiring', 'openalgo-wordings.json');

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

const TOOLCHAIN_CARD = 'rust-toolchain.toml';

const RUST_VERSION_OWNER = 'src/apps/desktop-nsh/native';

function declaredPath(inside) {
  return join(productRoot(), ...segmentsOf(inside));
}

function landEdgeDependency(edge) {
  return {
    file: CARD,
    table: ['workspace', 'dependencies'],
    key: EDGE_CRATE,
    value: { set: `{ path = ${JSON.stringify(relative(productRoot(), declaredPath(edge.at)).split(sep).join('/'))} }` },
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
      insert: ['  html: string;', '  src?: string;', '  bridgeScript?: string;'],
    },
    {
      file,
      after: '      const html = text(app.compiled_html ?? app.compiledHtml);',
      insert: [
        '      const html = text(app.compiled_html ?? app.compiledHtml);',
        '      const src = text((app.source as Record<string, unknown> | undefined)?.source_url);',
        '      const locale = text(answer?.locale);',
      ],
    },
    {
      file,
      after: '      if (!html.trim()) throw new Error("MiniApp document is empty; rebuild it in OpenBitFun");',
      insert: [
        '      if (!html.trim() && !src.trim()) throw new Error("MiniApp document is empty; rebuild it in OpenBitFun");',
      ],
    },
    {
      file,
      after: '        baseUrl: spaceDocumentBaseUrl(platform.os, html),',
      insert: [
        '        baseUrl: spaceDocumentBaseUrl(platform.os, html),',
        '        src: src || undefined,',
        `        bridgeScript: [text(answer?.bridgeScript), ${JSON.stringify(wordingScript())}].filter(Boolean).join("\\n"),`,
      ],
    },
  ];
}

function wordingScript() {
  const table = readJsonIn(WORDINGS_CARD);
  const written = JSON.stringify(table).replace(/[\u007f-\uffff]/gu, (held) => `\\u${held.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return (
    '(()=>{' +
    'var T=' +
    written +
    ',n=/(?:^|[^A-Za-z0-9])[A-Za-z][A-Za-z0-9]*(?:[ &][A-Za-z][A-Za-z0-9]*)*$/,' +
    'r=/^[A-Za-z][A-Za-z0-9]*(?:[ &][A-Za-z][A-Za-z0-9]*)*/,' +
    'L=(v)=>{var g=String(v||"en-US").replace(/_/g,"-");' +
    'return /^zh/i.test(g)?(/hant|tw|hk|mo/i.test(g)?"zh-TW":"zh-CN"):"en-US"};' +
    'function m(s){var t=s.trim();if(!Object.prototype.hasOwnProperty.call(T,t))return false;' +
    'for(var i=0;i<t.length;i++){var c=t.charAt(i),a=t.charAt(i-1),b=t.charAt(i+1);' +
    'if((a&&/[A-Za-z0-9]/.test(a)||b&&/[A-Za-z0-9]/.test(b))&&/[A-Za-z0-9]/.test(c))return false}return true}' +
    'function f(k,l){var s=T[k];if(!s)return k;' +
    'return Object.prototype.hasOwnProperty.call(s,l)?s[l]:(s["en-US"]===undefined?k:s["en-US"])}' +
    'function s(x,l){var v=x.nodeValue;if(!v||v.length>200)return;' +
    'var q=v.replace(n,function(t){return m(t)?f(t.trim(),l):t});' +
    'q=q.replace(r,function(t){return m(t)?f(t,l):t});' +
    'if(q!==v)x.nodeValue=q}' +
    'var h="";' +
    'function b(v){var l=L(v||h),d=document;h=l;' +
    'var w=d.createTreeWalker(d.body||d.documentElement,NodeFilter.SHOW_TEXT,null),o=[];' +
    'for(var i=w.nextNode();i;i=w.nextNode())o.push(i);' +
    'for(var j=0;j<o.length;j++)s(o[j],l);' +
    'if(d.documentElement.lang!==l)d.documentElement.lang=l;}' +
    'var r=0,bl=0;' +
    'function k(){if(!r&&!h)r=window.setInterval(function(){if(window.app&&typeof window.app.t==="function"){' +
    'clearInterval(r);r=0;' +
    'var u=window.app.t({"zh-CN":"zh-CN","zh-TW":"zh-TW","en-US":"en-US"},"");' +
    'if((u==="zh-CN"||u==="zh-TW"||u==="en-US")&&u!==h)b(u)}},bl<120?bl+=1:bl)}' +
    'if(window.MutationObserver){new MutationObserver(function(a){' +
    'for(var i=0;i<a.length;i++){var c=a[i];' +
    'if(c.type==="characterData"){if(h)s(c.target,h);continue}' +
    'for(var j=0;j<c.addedNodes.length;j++){var x=c.addedNodes[j];' +
    'if(x.nodeType===3){if(h)s(x,h);continue}' +
    'if(x.nodeType!==1)continue;' +
    'var t=document.createTreeWalker(x,NodeFilter.SHOW_TEXT,null);' +
    'for(var y=t.nextNode();y;y=t.nextNode())if(h)s(y,h)}}' +
    '}).observe(document.documentElement,{childList:true,subtree:true,characterData:true})}' +
    'function g(){var v=typeof window.__obfLocale==="string"?window.__obfLocale:"";if(v)b(v);else k()}' +
    'if(window.app&&typeof window.app.onLocaleChange==="function")window.app.onLocaleChange(function(v){b(v)});' +
    'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",g);else g()' +
    '})()'
  ).replace(/\s*\n\s*/gu, '');
}

function landWebViewFrame(file) {
  return [
    {
      file,
      after: 'html={boot().html}',
      insert: ['html={boot().src ? undefined : boot().html}', 'src={boot().src}'],
    },
    {
      file,
      after: 'injectedJavaScriptBeforeContentLoaded={SPACE_FRAME_SHIM}',
      insert: [
        `injectedJavaScriptBeforeContentLoaded={["window.__obfLocale=" + JSON.stringify(boot().locale || ""), SPACE_FRAME_SHIM, boot().bridgeScript].filter(Boolean).join("\\n")}`,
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

function toolchainChannel() {
  const owner = join(productRoot(), ...segmentsOf(RUST_VERSION_OWNER), CARD);
  const said = readFileSync(owner, 'utf8');
  const found = said.match(/^[ \t]*rust-version[ \t]*=[ \t]*["']([^"']+)["']/mu);
  if (found === null) throw new Error(`${owner} states no rust-version`);
  return found[1];
}

function landToolchain(tool) {
  const channel = toolchainChannel();
  for (const at of [tool, productRoot()]) {
    writeFileSync(join(at, TOOLCHAIN_CARD), `[toolchain]\nchannel = "${channel}"\n`, 'utf8');
  }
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

function landDesktopEdgeDependency() {
  return {
    file: `${DESKTOP_MEMBER}/${CARD}`,
    table: ['dependencies'],
    key: EDGE_CRATE,
    value: { set: '{ workspace = true }' },
  };
}

export function applySeams(environment = process.env) {
  const edge = adapterCrates().find((held) => held.name === EDGE_CRATE);
  const tool = carryRewrite();
  landToolchain(tool);
  const rewrite = buildRewrite(tool, environment);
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
}
