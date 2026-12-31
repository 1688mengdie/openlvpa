import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './target-dir.mjs';

const norm = (s) => s.replace(/\s+/g, ' ').trim();

const isPromptGuideFile = (file) => /[\\/]lib[\\/]agent[\\/](openuiViews|dashboardViews)\.ts$/.test(file);
const isOwnComponent = (name) => typeof name === 'string' && /^[A-Z]/.test(name);

function functionBodyOf(node, parent) {
  if (node.type === 'FunctionDeclaration') return isOwnComponent(node.id?.name) ? node.body : null;
  if ((node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') && node.body?.type === 'BlockStatement' && parent) {
    if (parent.type === 'VariableDeclarator' && isOwnComponent(parent.id?.name)) return node.body;
    if (parent.type === 'ExportDefaultDeclaration') return node.body;
  }
  return null;
}

export function miniappI18nPlugin(frontendDir, parserOverride) {
  const rootDir = resolve(frontendDir);
  const parser = parserOverride || createRequire(join(rootDir, 'package.json'))('@babel/parser');
  const localesPath = fileURLToPath(new URL('../crates/seams/edge/assets/openalgo/locales.json', import.meta.url));
  const locales = JSON.parse(readFileSync(localesPath, 'utf8'));
  const rowOf = (key) => {
    const row = locales[key];
    if (!row || key === 'en-US' || !/[A-Za-z]/.test(key)) return null;
    const out = { 'en-US': row['en-US'] || key, 'zh-CN': row['zh-CN'] || key, 'zh-TW': row['zh-TW'] || row['zh-CN'] || key };
    return JSON.stringify(out).replace(/</g, '\\u003c');
  };

  return {
    name: 'openalgo-miniapp-i18n',
    enforce: 'pre',
    transform(code, id) {
      const clean = id.split('?')[0];
      if (clean.endsWith('.miniapp-entry.tsx')) return null;
      const file = resolve(clean);
      const rel = relative(rootDir, file);
      if (file.includes('node_modules') || rel.startsWith('..') || isAbsolute(rel)) return null;
      if (!/\.tsx$/i.test(file) || /\.(test|spec|bench)\.tsx$/i.test(file) || isPromptGuideFile(file)) return null;
      const ast = parser.parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'], errorRecovery: true });

      const rowDecls = new Map();
      const tCall = (key) => {
        if (!rowDecls.has(key)) {
          const rows = rowOf(key);
          if (!rows) return null;
          const name = `__oaRow${rowDecls.size}`;
          rowDecls.set(key, { name, decl: `const ${name} = ${rows};` });
        }
        return `window.app.t(${rowDecls.get(key).name}, ${JSON.stringify(key)})`;
      };
      const edits = [];
      const usedBodies = new Set();
      const addEdit = (start, end, text, owner) => {
        edits.push({ start, end, text });
        if (owner) usedBodies.add(owner);
      };
      const visit = (node, parent = null, owner = null, jsxCtx = null, inAttrValue = false) => {
        if (!node || typeof node.type !== 'string') return;
        const nextOwner = functionBodyOf(node, parent) || owner;
        let nextJsxCtx = jsxCtx;
        if (node.type === 'JSXExpressionContainer') nextJsxCtx = inAttrValue ? 'skip-attr' : node;
        else if (node.type === 'JSXAttribute') nextJsxCtx = ['placeholder', 'title', 'aria-label'].includes(node.name?.name) ? node : 'skip-attr';
        else if (node.type === 'JSXElement' || node.type === 'JSXFragment') nextJsxCtx = null;
        if (node.type === 'JSXText') {
          const key = norm(node.value);
          if (key.length >= 2 && key.length <= 200 && /[A-Za-z]/.test(key)) {
            if (rowOf(key)) {
              const lead = node.value.match(/^\s*/)[0];
              const tail = node.value.match(/\s*$/)[0];
              addEdit(node.start, node.end, lead + `{${tCall(key)}}` + tail, nextOwner);
            }
          }
        } else if (node.type === 'TemplateLiteral' && parent?.type !== 'TemplateLiteral') {
          const tpl = node;
          let key = '';
          tpl.quasis.forEach((q, i) => { key += q.value.cooked + (i < tpl.expressions.length ? `{${i}}` : ''); });
          key = norm(key);
          const exprText = rowOf(key) && nextJsxCtx?.type === 'JSXExpressionContainer' ? tCall(key) : null;
          if (exprText) {
            let expr = exprText;
            tpl.expressions.forEach((e, i) => { expr += `.replace(${JSON.stringify(`{${i}}`)}, String(${code.slice(e.start, e.end)}))`; });
            addEdit(node.start, node.end, expr, nextOwner);
          }
        } else if (node.type === 'JSXAttribute' && ['placeholder', 'title', 'aria-label'].includes(node.name?.name) && node.value?.type === 'StringLiteral') {
          const exprText = tCall(node.value.value);
          if (exprText) addEdit(node.value.start, node.value.end, `{${exprText}}`, nextOwner);
        }
        for (const key of Object.keys(node)) {
          if (key === 'loc' || key === 'tokens' || key === 'comments') continue;
          const val = node[key];
          const childAttr = node.type === 'JSXAttribute' && key === 'value';
          if (Array.isArray(val)) {
            for (const child of val) {
              if (child && typeof child.type === 'string') visit(child, node, nextOwner, nextJsxCtx, childAttr);
            }
          } else if (val && typeof val.type === 'string') {
            visit(val, node, nextOwner, nextJsxCtx, childAttr);
          }
        }
      };
      visit(ast.program);

      const bodies = [...usedBodies].sort((a, b) => a.start - b.start);
      for (let i = bodies.length - 1; i >= 0; i--) {
        if (bodies.some((other, j) => j < i && bodies[i].start >= other.start && bodies[i].end <= other.end)) bodies.splice(i, 1);
      }
      edits.sort((a, b) => a.start - b.start);
      const cleanEdits = [];
      let lastEnd = -1;
      for (const e of edits) {
        if (e.start >= lastEnd) { cleanEdits.push(e); lastEnd = e.end; }
      }
      if (!cleanEdits.length) return null;
      const ops = cleanEdits.map((e) => ({ start: e.start, end: e.end, text: e.text }));
      for (const body of bodies) ops.push({ start: body.start + 1, end: body.start + 1, text: '\n__oaUseLocale(__oaLocaleSub, __oaGetLocale);' });
      ops.sort((a, b) => b.start - a.start || b.end - a.end);
      let out = code;
      for (const op of ops) out = out.slice(0, op.start) + op.text + out.slice(op.end);
      const header = "import { useSyncExternalStore as __oaUseLocale } from 'react';\nconst __oaLocaleListeners = new Set();\nwindow.app.onLocaleChange(() => __oaLocaleListeners.forEach((cb) => cb()));\nconst __oaLocaleSub = (cb) => { __oaLocaleListeners.add(cb); return () => __oaLocaleListeners.delete(cb); };\nconst __oaGetLocale = () => window.app.locale || 'en-US';\n";
      const decls = [...rowDecls.values()].map((r) => r.decl).join('\n');
      return { code: header + decls + '\n' + out, map: null };
    },
  };
}

export function buildOpenAlgoMiniAppBundle(frontendDir, environment) {
  const frontend = resolve(frontendDir);
  const req = createRequire(join(frontend, 'package.json'));
  const entryPath = join(frontend, '.miniapp-entry.tsx');
  const cfgPath = join(frontend, '.miniapp.vite.config.mjs');
  const selfPath = fileURLToPath(import.meta.url);
  const ciExpr = "pending = limited(() => globalThis.__oaLoadCustomModule(urlOf(mod)))";
  const cfgSource = [
    "import path from 'node:path';",
    "import { loadConfigFromFile, mergeConfig } from 'vite';",
    `import { miniappI18nPlugin } from ${JSON.stringify(pathToFileURL(selfPath).href)};`,
    'export default async () => {',
    "  const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, path.resolve('vite.config.ts'));",
    '  const base = loaded.config;',
    `  const plugin = miniappI18nPlugin(${JSON.stringify(frontend)});`,
    "  const routerPlugin = {",
    "    name: 'openalgo-memory-router',",
    "    enforce: 'pre',",
    "    transform(code, id) {",
    "      const clean = id.split('?')[0].replace(/\\\\/g, '/');",
    "      if (!clean.endsWith('/src/App.tsx')) return null;",
    "      return code",
    "        .replace(\"import { AuthSync } from '@/components/auth/AuthSync'\", \"import { AuthSync, syncBrokerSession } from '@/components/auth/AuthSync'\")",
    "        .replace(\"import { lazy, Suspense } from 'react'\", \"import { lazy, Suspense, useEffect } from 'react'\")",
    "        .replace('import { BrowserRouter,', 'import { MemoryRouter, useNavigate,')",
    "        .replace('<BrowserRouter>', '<MemoryRouter><OpenAlgoNavBridge />')",
    "        .replace('</BrowserRouter>', '</MemoryRouter>')",
    "        .replace('export default App', \"function OpenAlgoNavBridge(){const nav=useNavigate();useEffect(()=>{globalThis.__openalgoNavigate=(t)=>{const raw=String(t||'/');const u=new URL(raw,'http://127.0.0.1/');if(!raw.startsWith('/')&&!/^https?:\\\\/\\\\/(127\\\\.0\\\\.0\\\\.1|localhost)(:\\\\d+)?\\\\//i.test(raw)){if(globalThis.__openalgoOpenExternal){globalThis.__openalgoOpenExternal(u.href);}else if(globalThis.open){globalThis.open(u.href,'_blank','noopener,noreferrer');}return;}const p=u.pathname+u.search;if(u.pathname==='/auth/logout'){fetch(p).finally(()=>nav('/login'));return;}if(/^\\\\/(?:admin\\\\/api\\\\/system\\\\/report|analyzer\\\\/export|historify\\\\/api\\\\/export\\\\b|sandbox\\\\/commissions\\\\/export|sandbox\\\\/mypnl\\\\/export\\\\/)/.test(u.pathname)){fetch(p).then(r=>r.blob()).then(b=>{const a=document.createElement('a');const bu=URL.createObjectURL(b);a.href=bu;a.download=u.pathname.split('/').filter(Boolean).pop()||'export';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(bu),60000);});return;}const pn=u.pathname;if(pn.startsWith('/auth/')||(pn.endsWith('/callback')&&pn.length>10&&pn.slice(1,-9).indexOf('/')<0)){fetch(p,{credentials:'include'}).then(async r=>{const h=r.headers&&r.headers.get?r.headers.get.bind(r.headers):()=>'';const loc=h('location');const fp=h('x-openalgo-final-path')||'';if(loc&&!/^(?:https?:)?\\\\/\\\\/(?:127\\\\.0\\\\.0\\\\.1|localhost)(?::\\\\d+)?(?:\\\\/|$)/i.test(loc)&&!loc.startsWith('/')){globalThis.__openalgoNavigate(loc);return;}const path=fp.split('?')[0];if(path!=='/login')await syncBrokerSession();nav(path&&path!='/login'&&!path.endsWith('/callback')?fp:'/broker');}).catch(()=>nav('/broker'));return;}nav(p);};return()=>{delete globalThis.__openalgoNavigate;};},[nav]);return null;}\\nexport default App\");",
    "    },",
    "  };",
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
  const shellKeys = ['Getting started', 'Agent and MCP', 'Strategy and indicators', 'Disclaimer and licenses', 'Remote access and operations', 'User guide and documentation', 'Close documentation', 'Open documentation', 'Disclaimer', 'Failed to load document', 'Loading...', 'Retry'];
  const localesEntryPath = join(frontend, '.miniapp-locales.json');
  writeFileSync(localesEntryPath, JSON.stringify(Object.fromEntries(shellKeys.map((k) => [k, locales[k]]))), 'utf8');
  writeFileSync(entryPath, readFileSync(new URL('./openalgo-miniapp-entry.tsx', import.meta.url), 'utf8'), 'utf8');
  writeFileSync(cfgPath, cfgSource, 'utf8');
  try {
    const viteBin = join(dirname(req.resolve('vite/package.json')), 'bin', 'vite.js');
    run(process.execPath, [viteBin, 'build', '--config', cfgPath], frontend, environment);
  } finally {
    rmSync(entryPath, { force: true });
    rmSync(cfgPath, { force: true });
    rmSync(localesEntryPath, { force: true });
  }
}
