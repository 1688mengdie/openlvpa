import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './target-dir.mjs';

export function miniappI18nPlugin(frontendDir, parserOverride, i18nModulePath) {
  const rootDir = resolve(frontendDir);
  const loadParser = () => {
    for (const base of [join(rootDir, 'package.json'), join(dirname(rootDir), 'package.json'), import.meta.url]) {
      try { return createRequire(base)('@babel/parser'); } catch {}
    }
    throw new Error('Cannot resolve @babel/parser for miniapp i18n plugin');
  };
  const parser = parserOverride || loadParser();
  const localesPath = fileURLToPath(new URL('../crates/seams/edge/assets/openalgo/locales.json', import.meta.url));
  const keys = new Set(Object.keys(JSON.parse(readFileSync(localesPath, 'utf8'))).filter((k) => k !== 'en-US'));
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const textAttrs = ['placeholder', 'title', 'aria-label', 'alt', 'label'];

  return {
    name: 'openalgo-miniapp-i18n',
    enforce: 'pre',
    transform(code, id) {
      const clean = id.split('?')[0];
      if (clean.endsWith('.miniapp-entry.tsx')) return null;
      const file = resolve(clean);
      const rel = relative(rootDir, file);
      if (file.includes('node_modules') || rel.startsWith('..') || isAbsolute(rel)) return null;
      if (!/\.tsx$/i.test(file) || /\.(test|spec|bench)\.tsx$/i.test(file)) return null;
      const ast = parser.parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'], errorRecovery: true });
      const usedNames = new Set();
      for (const st of ast.program.body) {
        if (st.type === 'ImportDeclaration') for (const sp of st.specifiers || []) usedNames.add(sp.local?.name);
        const decl = st.type === 'ExportNamedDeclaration' ? st.declaration : st;
        if (decl?.id?.name) usedNames.add(decl.id.name);
        if (decl?.type === 'VariableDeclaration') for (const d of decl.declarations) if (d.id?.type === 'Identifier') usedNames.add(d.id.name);
      }
      let tName = 't';
      while (usedNames.has(tName)) tName = '_' + tName;
      const tc = (k, vars) => vars ? `${tName}(${JSON.stringify(k)}, [${vars.join(', ')}])` : `${tName}(${JSON.stringify(k)})`;
      const edits = [];
      const visit = (node, stack = [], parentKey = '') => {
        if (!node || typeof node.type !== 'string') return;
        const parent = stack.length ? stack[stack.length - 1] : null;
        const stackTypes = new Set(stack.map((s) => s.type));
        let skipAttrExpr = false;
        for (let i = stack.length - 1; i >= 0; i--) {
          if (stack[i].type === 'JSXAttribute') {
            skipAttrExpr = !textAttrs.includes(stack[i].name?.name);
            break;
          }
        }
        if (node.type === 'JSXText') {
          const key = norm(node.value);
          if (key.length >= 2 && key.length <= 200 && /[A-Za-z]/.test(key) && keys.has(key)) {
            const lead = node.value.match(/^\s*/)[0];
            const tail = node.value.match(/\s*$/)[0];
            edits.push({ start: node.start, end: node.end, text: `${lead}{${tc(key)}}${tail}` });
          }
        } else if (node.type === 'StringLiteral') {
          const key = norm(node.value);
          let ok = key.length >= 2 && key.length <= 200 && /[A-Za-z]/.test(key) && keys.has(key)
            && !key.startsWith('/') && !/^http/i.test(key) && !key.startsWith('#') && !/\.(?:css|svg|png)(?:$|[?#])/i.test(key);
          if (ok && (stackTypes.has('ImportDeclaration') || stackTypes.has('ExportNamedDeclaration') || stackTypes.has('ExportAllDeclaration') || stackTypes.has('TSImportType') || stackTypes.has('Directive'))) ok = false;
          if (ok && ((parent?.type === 'CallExpression' && parent.callee?.type === 'Import') || parent?.type === 'ImportExpression')) ok = false;
          if (ok && parent) {
            if ((parent.type === 'MemberExpression' || parent.type === 'OptionalMemberExpression') && parentKey === 'property' && !parent.computed) ok = false;
            if ((parent.type === 'Property' || parent.type === 'ObjectProperty' || parent.type === 'ObjectMethod') && parentKey === 'key' && !parent.computed) ok = false;
            if ((parent.type === 'ClassMethod' || parent.type === 'ClassProperty' || parent.type === 'PropertyDefinition') && parentKey === 'key') ok = false;
            if (parent.type === 'AssignmentExpression' && parentKey === 'left') ok = false;
            if (parent.type === 'VariableDeclarator' && parentKey === 'id') ok = false;
            if (parent.type === 'SwitchCase' && parentKey === 'test') ok = false;
            if (parent.type === 'BinaryExpression' && ['===', '!==', '==', '!='].includes(parent.operator)) ok = false;
            if (parent.type === 'TSTypeLiteral' || parent.type === 'TSLiteralType') ok = false;
          }
          for (const s of stack) {
            if (s.type.startsWith('TS') || s.type === 'TypeAnnotation') { ok = false; break; }
          }
          let inTextAttr = false;
          for (let i = stack.length - 1; i >= 0; i--) {
            if (stack[i].type === 'JSXAttribute') {
              inTextAttr = textAttrs.includes(stack[i].name?.name);
              break;
            }
          }
          if (!inTextAttr && stack.some((s) => s.type === 'JSXAttribute')) ok = false;
          if (ok && (skipAttrExpr || (parent?.type === 'JSXAttribute' && !textAttrs.includes(parent.name?.name)))) ok = false;
          if (ok) {
            const directAttr = parent?.type === 'JSXAttribute';
            edits.push({ start: node.start, end: node.end, text: directAttr ? `{${tc(key)}}` : tc(key) });
          }
          return;
        } else if (node.type === 'TemplateLiteral' && parent?.type !== 'TemplateLiteral' && parent?.type === 'JSXExpressionContainer' && !skipAttrExpr) {
          let key = '';
          node.quasis.forEach((q, i) => { key += q.value.cooked + (i < node.expressions.length ? `{${i}}` : ''); });
          key = norm(key);
          if (key.length <= 200 && /[A-Za-z]/.test(key) && keys.has(key)) {
            const vars = node.expressions.map((e) => code.slice(e.start, e.end));
            edits.push({ start: node.start, end: node.end, text: tc(key, vars) });
          }
        }
        for (const key of Object.keys(node)) {
          if (key === 'loc' || key === 'tokens' || key === 'comments') continue;
          const val = node[key];
          const nextStack = [...stack, node];
          if (Array.isArray(val)) {
            for (const child of val) visit(child, nextStack, key);
          } else visit(val, nextStack, key);
        }
      };
      visit(ast.program);
      edits.sort((a, b) => a.start - b.start);
      const cleanEdits = [];
      let lastEnd = -1;
      for (const e of edits) {
        if (e.start >= lastEnd) { cleanEdits.push(e); lastEnd = e.end; }
      }
      if (!cleanEdits.length) return null;
      let out = code;
      for (const op of [...cleanEdits].reverse()) out = out.slice(0, op.start) + op.text + out.slice(op.end);
      const importTarget = relative(dirname(file), i18nModulePath).replace(/\\/g, '/').replace(/\.ts$/, '');
      const specifier = importTarget.startsWith('.') ? importTarget : './' + importTarget;
      const importSpec = tName === 't' ? 't' : `t as ${tName}`;
      return { code: `import { ${importSpec} } from ${JSON.stringify(specifier)};\n` + out, map: null };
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
        ["import { AuthSync } from '@/components/auth/AuthSync'", "import { AuthSync, syncBrokerSession } from '@/components/auth/AuthSync'"],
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
  const i18nModulePath = join(frontend, '.miniapp-i18n.ts');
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
    `  const plugin = miniappI18nPlugin(${JSON.stringify(frontend)}, undefined, ${JSON.stringify(i18nModulePath)});`,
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
    '  cfg.plugins = [...(base.plugins || []), plugin, routerPlugin, customIndicatorPlugin, stripFontAssetsPlugin];',
    '  return cfg;',
    '};',
  ].join('\n');
  const locales = JSON.parse(readFileSync(new URL('../crates/seams/edge/assets/openalgo/locales.json', import.meta.url), 'utf8'));
  writeFileSync(i18nModulePath, readFileSync(new URL('../crates/seams/edge/assets/openalgo/miniapp-i18n.ts', import.meta.url), 'utf8'), 'utf8');
  writeFileSync(i18nDataPath, 'export default ' + JSON.stringify(locales).replace(/</g, '\\u003c') + ';\n', 'utf8');
  writeFileSync(entryPath, readFileSync(new URL('./openalgo-miniapp-entry.tsx', import.meta.url), 'utf8'), 'utf8');
  writeFileSync(cfgPath, cfgSource, 'utf8');
  try {
    const viteBin = join(dirname(req.resolve('vite/package.json')), 'bin', 'vite.js');
    run(process.execPath, [viteBin, 'build', '--config', cfgPath], frontend, environment);
  } finally {
    rmSync(entryPath, { force: true });
    rmSync(i18nModulePath, { force: true });
    rmSync(i18nDataPath, { force: true });
    rmSync(cfgPath, { force: true });
  }
}
