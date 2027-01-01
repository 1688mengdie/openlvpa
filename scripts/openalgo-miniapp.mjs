import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './target-dir.mjs';

const I18N_VIRTUAL_ID = 'virtual:openalgo-i18n';
const I18N_RESOLVED_ID = '\0openalgo-i18n';
const I18N_AMBIGUOUS_SKIP = new Set(['Open', 'Close', 'Day', 'Week', 'Month', 'Year', 'High', 'Low', 'Change', 'Exit']);
const NATIVE_DISPLAY_ATTRS = new Set(['title', 'placeholder', 'aria-label', 'alt', 'label']);
const CUSTOM_LABEL_TAGS = new Set([
  'KV', 'Pair', 'Fig', 'SideRow', 'SortableHead', 'RowField', 'ClientFact', 'Row', 'TipRow', 'Choice',
  'ValueRow', 'TimeField', 'ErrorFact', 'Segmented', 'SwitchField', 'MetricCell', 'StripCell', 'SettingField',
  'ToggleRow', 'KeyFigure', 'SpeedBand', 'RevealList', 'SignalPayload', 'Caret', 'Action', 'Count', 'RowPnl',
  'InlineText', 'CardSection', 'ToolGroup', 'ActionButton', 'PageRow', 'DepthSide', 'SliderRow', 'TabButton',
  'QuoteSide', 'SettingRow', 'JsonPane', 'RejectLine', 'LegendToggle',
]);
const CUSTOM_PLACEHOLDER_TAGS = new Set(['Input', 'SelectValue', 'Textarea', 'CommandInput', 'StrikeSelect']);
const AST_IGNORE_KEYS = new Set(['loc', 'start', 'end', 'range', 'extra', 'leadingComments', 'trailingComments', 'innerComments', 'comments', 'tokens']);

function loadFrontendParser(frontend) {
  const req = createRequire(join(frontend, 'package.json'));
  return req('@babel/parser');
}

function isUpperName(value) {
  return typeof value === 'string' && /^[A-Z]/.test(value);
}

function isComponentFunction(node, parent) {
  if (!node) return false;
  if (node.type === 'FunctionDeclaration') {
    return Boolean(node.id && isUpperName(node.id.name)) || parent?.type === 'ExportDefaultDeclaration';
  }
  if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
    if (parent?.type === 'VariableDeclarator' && isUpperName(parent.id?.name)) return true;
    if (parent?.type === 'ExportDefaultDeclaration') return true;
    if (parent?.type === 'CallExpression') {
      const callee = parent.callee;
      const name = callee?.type === 'Identifier' ? callee.name : (callee?.type === 'MemberExpression' && !callee.computed ? callee.property?.name : '');
      if (name === 'memo' || name === 'forwardRef') return true;
    }
  }
  return false;
}

function ownerComponent(stack) {
  for (let i = stack.length - 1; i >= 0; i--) {
    const { node, parent } = stack[i];
    if (node.type === 'ClassBody' || node.type === 'ClassMethod' || node.type === 'ObjectMethod' || node.type === 'ClassProperty') return null;
    if (node.type === 'FunctionDeclaration' || node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
      if (isComponentFunction(node, parent)) return node;
    }
  }
  return null;
}

function makeKeyNormalizer(ROWS) {
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const eligible = (raw) => {
    const key = norm(raw);
    if (key.length < 2 || key.length > 120 || !/[A-Za-z]/.test(key)) return null;
    if (I18N_AMBIGUOUS_SKIP.has(key) || !Object.prototype.hasOwnProperty.call(ROWS, key)) return null;
    if (/^(https?:\/\/|mailto:|www\.)/i.test(key)) return null;
    if (/^[#@\\]/.test(key) || /^\.[a-z]/i.test(key) || /^\/(?! )/.test(key)) return null;
    if (/^[a-z][a-z0-9]*$/.test(key) || /^[a-z0-9]+([_-][a-z0-9]+)+$/.test(key)) return null;
    if (/\{\{/.test(key)) return null;
    if (/\.(tsx?|jsx?|py|js|json|csv|exe|toml|md|env|zip|sh|bat|ps1|mjs|cjs|yml|yaml|sql|db|log|css|html|xml)(?:\b|$)/i.test(key)) return null;
    return key;
  };
  return { norm, eligible };
}

function displayI18nReplacements(code, ROWS, parser) {
  const ast = parser.parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'], errorRecovery: false });
  const { eligible } = makeKeyNormalizer(ROWS);
  const identNames = new Set();
  const visitIds = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'Identifier' || node.type === 'JSXIdentifier') identNames.add(node.name);
    for (const k of Object.keys(node)) {
      if (AST_IGNORE_KEYS.has(k)) continue;
      const v = node[k];
      if (Array.isArray(v)) for (const item of v) visitIds(item);
      else if (v && typeof v.type === 'string') visitIds(v);
    }
  };
  visitIds(ast.program);

  const uniqueName = (base) => {
    let name = base;
    while (identNames.has(name)) name += '_';
    identNames.add(name);
    return name;
  };
  const tAlias = uniqueName('__oaT');
  const useTAlias = uniqueName('__oaUseT');

  const edits = [];
  const components = new Set();
  const stats = { jsxText: 0, nativeAttr: 0, customAttr: 0, toast: 0, skippedAmbiguous: {} };
  const usedKeys = new Set();
  let lastImportEnd = 0;
  for (const stmt of ast.program.body) if (stmt.type === 'ImportDeclaration') lastImportEnd = stmt.end;

  const pushEdit = (start, end, text) => {
    if (edits.some((e) => e.start < end && start < e.end)) return false;
    edits.push({ start, end, text });
    return true;
  };

  const attrString = (attr) => {
    const v = attr.value;
    if (!v) return null;
    if (v.type === 'StringLiteral') return { value: v.value, start: v.start, end: v.end, wrap: true };
    if (v.type === 'JSXExpressionContainer' && v.expression?.type === 'StringLiteral') {
      return { value: v.expression.value, start: v.expression.start, end: v.expression.end, wrap: false };
    }
    return null;
  };

  const walk = (node, parent, stack) => {
    if (!node || typeof node.type !== 'string') return;
    const nextStack = [...stack, { node, parent }];
    if (node.type === 'JSXText') {
      const normText = node.value.replace(/\s+/g, ' ').trim();
      if (I18N_AMBIGUOUS_SKIP.has(normText)) stats.skippedAmbiguous[normText] = (stats.skippedAmbiguous[normText] || 0) + 1;
      const key = eligible(node.value);
      if (key) {
        const comp = ownerComponent(nextStack);
        if (comp) {
          const raw = code.slice(node.start, node.end);
          const lead = /^[ \t]+/.test(raw) ? ' ' : '';
          const tail = /[ \t]$/.test(raw) ? ' ' : '';
          if (pushEdit(node.start, node.end, `${lead}{${tAlias}(${JSON.stringify(key)})}${tail}`)) {
            components.add(comp);
            usedKeys.add(key);
            stats.jsxText++;
          }
        }
      }
    } else if (node.type === 'JSXOpeningElement' && node.name?.type === 'JSXIdentifier') {
      const tag = node.name.name;
      const isNative = /^[a-z]/.test(tag) && !tag.includes('-');
      const hasValueAttr = node.attributes.some((a) => a.type === 'JSXAttribute' && a.name?.name === 'value');
      for (const attr of node.attributes) {
        if (attr.type !== 'JSXAttribute' || attr.name?.type !== 'JSXIdentifier') continue;
        const an = attr.name.name;
        let kind = null;
        if (isNative && NATIVE_DISPLAY_ATTRS.has(an)) kind = 'nativeAttr';
        else if (!isNative && an === 'label' && CUSTOM_LABEL_TAGS.has(tag)) kind = 'customAttr';
        else if (!isNative && an === 'placeholder' && CUSTOM_PLACEHOLDER_TAGS.has(tag)) kind = 'customAttr';
        if (!kind || (tag === 'option' && !hasValueAttr)) continue;
        const rawAttr = attrString(attr);
        if (!rawAttr) continue;
        const normText = rawAttr.value.replace(/\s+/g, ' ').trim();
        if (I18N_AMBIGUOUS_SKIP.has(normText)) stats.skippedAmbiguous[normText] = (stats.skippedAmbiguous[normText] || 0) + 1;
        const key = eligible(rawAttr.value);
        if (!key) continue;
        const comp = ownerComponent(nextStack);
        if (!comp) continue;
        const expr = `${tAlias}(${JSON.stringify(key)})`;
        if (pushEdit(rawAttr.start, rawAttr.end, rawAttr.wrap ? `{${expr}}` : expr)) {
          components.add(comp);
          usedKeys.add(key);
          stats[kind]++;
        }
      }
    } else if (node.type === 'CallExpression' && node.arguments[0]?.type === 'StringLiteral') {
      const c = node.callee;
      let isToast = false;
      if (c?.type === 'MemberExpression' && !c.computed && c.object?.type === 'Identifier' && c.object.name === 'toast' && ['success', 'error', 'info', 'warning'].includes(c.property?.name)) isToast = true;
      if (c?.type === 'Identifier' && c.name === 'alert') isToast = true;
      if (c?.type === 'MemberExpression' && !c.computed && c.object?.name === 'window' && c.property?.name === 'alert') isToast = true;
      if (isToast) {
        const arg = node.arguments[0];
        const key = eligible(arg.value);
        if (key && pushEdit(arg.start, arg.end, `${tAlias}(${JSON.stringify(key)})`)) {
          const comp = ownerComponent(nextStack);
          if (comp) components.add(comp);
          usedKeys.add(key);
          stats.toast++;
        }
      }
    }
    for (const k of Object.keys(node)) {
      if (AST_IGNORE_KEYS.has(k)) continue;
      const v = node[k];
      if (Array.isArray(v)) for (const item of v) walk(item, node, nextStack);
      else if (v && typeof v.type === 'string') walk(v, node, nextStack);
    }
  };
  walk(ast.program, null, []);

  if (!edits.length) return { code, changed: false, stats: { jsxText: 0, nativeAttr: 0, customAttr: 0, toast: 0, skippedAmbiguous: stats.skippedAmbiguous }, usedKeys, tAlias };

  for (const comp of components) {
    if (comp.body.type === 'BlockStatement') {
      edits.push({ start: comp.body.start + 1, end: comp.body.start + 1, text: `const ${tAlias} = ${useTAlias}();` });
    } else {
      edits.push({ start: comp.body.start, end: comp.body.start, text: `{ const ${tAlias} = ${useTAlias}(); return ` });
      edits.push({ start: comp.body.end, end: comp.body.end, text: `; }` });
    }
  }
  const importText = `\nimport { t as ${tAlias}, useT as ${useTAlias} } from ${JSON.stringify(I18N_VIRTUAL_ID)};\n`;
  edits.push({ start: lastImportEnd, end: lastImportEnd, text: importText });

  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = code;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return { code: out, changed: true, stats, usedKeys, tAlias, componentCount: components.size };
}

export function miniappI18nPlugin(frontendDir, i18nDataPath, onFileTransform) {
  const frontend = resolve(frontendDir);
  const srcPrefix = (join(frontend, 'src') + '/').replace(/\\/g, '/');
  const localesPath = fileURLToPath(new URL('../crates/seams/edge/assets/openalgo/locales.json', import.meta.url));
  const ROWS = JSON.parse(readFileSync(localesPath, 'utf8'));
  const parser = loadFrontendParser(frontend);
  const localesImportPath = resolve(i18nDataPath).replace(/\\/g, '/');
  return {
    name: 'openalgo-display-i18n',
    enforce: 'pre',
    resolveId(source) {
      if (source === I18N_VIRTUAL_ID || source === I18N_RESOLVED_ID) return I18N_RESOLVED_ID;
      return null;
    },
    load(id) {
      if (id !== I18N_RESOLVED_ID) return null;
      return [
        "import { createContext, useContext } from 'react';",
        `import ROWS from ${JSON.stringify(localesImportPath)};`,
        "export const LocaleContext = createContext(globalThis.app?.locale || '');",
        "export const t = (key) => (globalThis.app?.t ? globalThis.app.t(ROWS[key], key) : key);",
        'export const useT = () => { useContext(LocaleContext); return t; };',
      ].join('\n');
    },
    transform(code, id) {
      const clean = id.split('?')[0].replace(/\\/g, '/');
      if (!clean.startsWith(srcPrefix) || !clean.endsWith('.tsx') || /\.(test|spec|bench)\.tsx$/.test(clean)) return null;
      const result = displayI18nReplacements(code, ROWS, parser);
      if (!result.changed) return null;
      onFileTransform?.(clean, result);
      return result.code;
    },
  };
}

const locationRewrites = {
  '/src/api/admin.ts': [
    ['window.location.href = `/admin/api/system/report?format=${fmt}`', 'globalThis.__openalgoNavigate(`/admin/api/system/report?format=${fmt}`)'],
  ],
  '/src/api/client.ts': [
    ["window.location.href = '/login'", "globalThis.__openalgoNavigate('/login')"],
  ],
  '/src/components/auth/BrokerAuthSignOut.tsx': [
    ["window.location.href = '/auth/logout'", "globalThis.__openalgoNavigate('/auth/logout')"],
  ],
  '/src/components/sandbox/ChargesReport.tsx': [
    ['window.location.href = costReportExportUrl(range.from, range.to)', 'globalThis.__openalgoNavigate(costReportExportUrl(range.from, range.to))'],
  ],
  '/src/pages/Analyzer.tsx': [
    ['window.location.href = url', 'globalThis.__openalgoNavigate(url)'],
  ],
  '/src/pages/BrokerSelect.tsx': [
    ['window.location.href = started.url', 'globalThis.__openalgoBrokerLoginUrl(started.url)'],
    ["window.location.href = '/dashboard'", "globalThis.__openalgoNavigate('/dashboard')"],
  ],
  '/src/pages/Historify.tsx': [
    ["window.location.href = '/historify/api/export/bulk/download'", "globalThis.__openalgoNavigate('/historify/api/export/bulk/download')"],
    ['window.location.href = `/historify/charts/${item.symbol}?exchange=${item.exchange}&interval=${int.interval}`', 'globalThis.__openalgoNavigate(`/historify/charts/${item.symbol}?exchange=${item.exchange}&interval=${int.interval}`)'],
  ],
  '/src/pages/RateLimited.tsx': [
    ['window.location.href = referrer', 'globalThis.__openalgoNavigate(referrer)'],
    ["window.location.href = '/dashboard'", "globalThis.__openalgoNavigate('/dashboard')"],
  ],
  '/src/pages/ResetPassword.tsx': [
    ["window.location.href = '/login'", "globalThis.__openalgoNavigate('/login')"],
  ],
  '/src/pages/SandboxPnL.tsx': [
    ['window.location.href = `/sandbox/mypnl/export/${type}`', 'globalThis.__openalgoNavigate(`/sandbox/mypnl/export/${type}`)'],
  ],
  '/src/pages/ServerError.tsx': [
    ["window.location.href = '/login'", "globalThis.__openalgoNavigate('/login')"],
  ],
};

const navBridgeCode = String.raw`function OpenAlgoNavBridge() {
  const nav = useNavigate();
  useEffect(() => {
    globalThis.__openalgoBrokerLoginUrl = (u) => globalThis.__openalgoOpenBrokerLogin?.(u, nav);
    globalThis.__openalgoNavigate = (t, download = false) => {
      const raw = String(t || '/');
      const u = new URL(raw, 'http://127.0.0.1/');
      const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
      const internal = (raw.startsWith('/') && !raw.startsWith('//')) || loopback || u.origin === location.origin;
      if (!internal) {
        if (globalThis.__openalgoOpenExternal) globalThis.__openalgoOpenExternal(u.href);
        else window.open(u.href, '_blank', 'noopener,noreferrer');
        return;
      }
      const p = u.pathname + u.search;
      const pn = u.pathname;
      if (download || /^\/(?:admin\/api\/system\/report|analyzer\/export|historify\/api\/(?:export|sample)|sandbox\/commissions\/export|sandbox\/mypnl\/export\/)/.test(pn)) {
        fetch(p).then((r) => r.blob()).then((b) => {
          const a = document.createElement('a');
          const bu = URL.createObjectURL(b);
          a.href = bu;
          a.download = pn.split('/').filter(Boolean).pop() || 'export';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(bu), 60000);
        });
        return;
      }
      if (pn === '/auth/logout') {
        fetch(p, { credentials: 'include' }).finally(() => nav('/login'));
        return;
      }
      const isCallback = pn.endsWith('/callback') && pn.length > 10 && pn.slice(1, -9).indexOf('/') < 0;
      if (pn.startsWith('/auth/') || pn === '/dhan/initiate-oauth' || isCallback) {
        globalThis.__openalgoBrokerLoginUrl(p);
        return;
      }
      nav(p);
    };
    return () => { delete globalThis.__openalgoNavigate; delete globalThis.__openalgoBrokerLoginUrl; };
  }, [nav]);
  return null;
}
export default App`;

function openAlgoRouterPlugin(rewrites, bridgeCode) {
  const applyPairs = (code, pairs) => {
    let out = code;
    for (const [from, to] of pairs) {
      if (!out.includes(from)) throw new Error('router rewrite anchor missing: ' + from);
      out = out.split(from).join(to);
    }
    return out;
  };
  return {
    name: 'openalgo-memory-router',
    enforce: 'pre',
    transform(code, id) {
      const clean = id.split('?')[0].replace(/\\/g, '/');
      const hit = Object.keys(rewrites).find((suffix) => clean.endsWith(suffix));
      if (hit) return applyPairs(code, rewrites[hit]);
      if (!clean.endsWith('/src/App.tsx')) return null;
      return applyPairs(code, [
        ["import { lazy, Suspense } from 'react'", "import { lazy, Suspense, useEffect } from 'react'"],
        ['import { BrowserRouter,', 'import { MemoryRouter, useNavigate,'],
        ['<BrowserRouter>', '<MemoryRouter><OpenAlgoNavBridge />'],
        ['</BrowserRouter>', '</MemoryRouter>'],
        ['export default App', bridgeCode],
      ]);
    },
  };
}

export function buildOpenAlgoMiniAppBundle(frontendDir, environment) {
  const frontend = resolve(frontendDir);
  const req = createRequire(join(frontend, 'package.json'));
  const entryPath = join(frontend, '.miniapp-entry.tsx');
  const i18nDataPath = join(frontend, '.miniapp-locales-data.ts');
  const cfgPath = join(frontend, '.miniapp.vite.config.mjs');
  const selfPath = fileURLToPath(import.meta.url);
  const ciExpr = "pending = limited(() => globalThis.__oaLoadCustomModule(urlOf(mod)))";
  const cfgSource = [
    "import path from 'node:path';",
    "import { loadConfigFromFile, mergeConfig } from 'vite';",
    `import { miniappI18nPlugin } from ${JSON.stringify(pathToFileURL(selfPath).href)};`,
    `const openAlgoRouterPlugin = ${openAlgoRouterPlugin.toString()};`,
    'export default async () => {',
    "  const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, path.resolve('vite.config.ts'));",
    '  const base = loaded.config;',
    `  const routerPlugin = openAlgoRouterPlugin(${JSON.stringify(locationRewrites)}, ${JSON.stringify(navBridgeCode)});`,
    "  // Upstream frontend/src/lib/trading/customIndicators.ts:383 uses HTTP import(url), which cannot",
    "  // reach 127.0.0.1 from the MiniApp virtual origin and cannot run under CSP without blob:/data:.",
    "  const customIndicatorPlugin = {",
    "    name: 'openalgo-custom-indicator-bridge',",
    "    enforce: 'pre',",
    "    transform(code, id) {",
    "      const clean = id.split('?')[0].replace(/\\\\/g, '/');",
    "      if (!clean.endsWith('/src/lib/trading/customIndicators.ts')) return null;",
    `      const from = "pending = limited(() => import(/* @vite-ignore */ urlOf(mod)))";`,
    `      const to = ${JSON.stringify(ciExpr)};`,
    "      if (!code.includes(from)) throw new Error('customIndicators import anchor missing');",
    "      return code.replace(from, () => to);",
    "    },",
    "  };",
    "  const cfg = mergeConfig(base, {",
    "    base: './',",
    "    define: { global: 'globalThis', 'process.env': '{}', 'process.env.NODE_ENV': '\"production\"', 'import.meta.url': 'document.baseURI', 'import.meta.resolve': 'undefined' },",
    "    build: {",
    "      outDir: 'miniapp-dist',",
    "      emptyOutDir: true,",
    "      minify: true,",
    "      sourcemap: false,",
    "      cssCodeSplit: false,",
    "      assetsInlineLimit: 4096,",
    "      chunkSizeWarningLimit: 20000,",
    "      modulePreload: false,",
    "      lib: { entry: path.resolve('.miniapp-entry.tsx'), formats: ['es'], fileName: () => 'ui.js', cssFileName: 'app' },",
    "      rolldownOptions: { output: { format: 'es', inlineDynamicImports: true, entryFileNames: 'ui.js' } },",
    "    },",
    "  });",
    "  delete cfg.build.rollupOptions;",
    "  delete cfg.build.rolldownOptions.codeSplitting;",
    "  delete cfg.build.rolldownOptions.manualChunks;",
    "  cfg.build.rolldownOptions.output = { format: 'es', inlineDynamicImports: true, entryFileNames: 'ui.js' };",
    "  cfg.root = path.resolve('.');",
    "  const stripFontAssetsPlugin = {",
    '    name: "openalgo-strip-font-assets",',
    '    enforce: "post",',
    '    generateBundle(_opts, bundle) {',
    '      for (const item of Object.values(bundle)) {',
    '        if (item.type === "asset" && String(item.fileName).endsWith(".css") && typeof item.source === "string") {',
    '          item.source = item.source.replace(/@font-face\\s*\\{[^}]*\\}/g, "");',
    '        }',
    '      }',
    '    },',
    '  };',
    `  const i18nPlugin = miniappI18nPlugin(${JSON.stringify(frontend)}, ${JSON.stringify(i18nDataPath)});`,
    '  cfg.plugins = [...(base.plugins || []), routerPlugin, i18nPlugin, customIndicatorPlugin, stripFontAssetsPlugin];',
    '  return cfg;',
    '};',
  ].join('\n');
  const locales = JSON.parse(readFileSync(new URL('../crates/seams/edge/assets/openalgo/locales.json', import.meta.url), 'utf8'));
  writeFileSync(i18nDataPath, 'export default ' + JSON.stringify(locales).replace(/</g, '\\u003c') + ';\n', 'utf8');
  writeFileSync(entryPath, readFileSync(new URL('./openalgo-miniapp-entry.tsx', import.meta.url), 'utf8'), 'utf8');
  writeFileSync(cfgPath, cfgSource, 'utf8');
  try {
    const viteBin = join(dirname(req.resolve('vite/package.json')), 'bin', 'vite.js');
    run(process.execPath, [viteBin, 'build', '--config', cfgPath], frontend, environment);
  } finally {
    rmSync(entryPath, { force: true });
    rmSync(i18nDataPath, { force: true });
    rmSync(cfgPath, { force: true });
  }
}
