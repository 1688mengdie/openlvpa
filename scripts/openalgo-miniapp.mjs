import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './target-dir.mjs';

const norm = (s) => s.replace(/\s+/g, ' ').trim();

function isDisplayText(raw) {
  const key = norm(raw);
  if (key.length < 2 || key.length > 120) return false;
  if (!/[A-Za-z]/.test(key)) return false;
  if (/https?:\/\/|www\./i.test(key) || key.startsWith('/') || key.startsWith('./')) return false;
  if (/[{}]/.test(key)) return false;
  if (/^[a-z0-9]+(?:[-_.:][a-z0-9]+)+$/.test(key)) return false;
  return !/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(key);
}

const JSX_KEYS = ['placeholder', 'title', 'label', 'aria-label', 'alt', 'meta', 'caption', 'subtitle', 'heading', 'confirmLabel', 'okText', 'cancelText'];
const OBJ_KEYS = ['title', 'label', 'headerName', 'placeholder', 'text', 'description', 'message', 'help', 'subtitle', 'caption'];
const TOAST_CALLEES = ['toast', 'message', 'notification', 'showToast'];
const DIRECT_CALLEES = ['alert', 'confirm'];
const SKIP_KEYS = new Set(['loc', 'start', 'end', 'leadingComments', 'trailingComments', 'innerComments', 'extra']);

function walk(value, visit, inFn = false) {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit, inFn);
    return;
  }
  if (!value || typeof value !== 'object') return;
  const nextInFn = inFn || value.type === 'FunctionDeclaration' || value.type === 'FunctionExpression'
    || value.type === 'ArrowFunctionExpression' || value.type === 'ObjectMethod' || value.type === 'ClassMethod';
  if (typeof value.type === 'string') visit(value, inFn);
  for (const [key, child] of Object.entries(value)) {
    if (!SKIP_KEYS.has(key)) walk(child, visit, nextInFn);
  }
}

function collectEdits(code, ast) {
  const edits = [];
  const wrap = (s) => `globalThis.__openalgoT(${JSON.stringify(norm(s))})`;
  const src = (n) => code.slice(n.start, n.end);
  const hasDisplay = (n) => n?.type === 'StringLiteral'
    ? isDisplayText(n.value)
    : n?.type === 'ConditionalExpression' && (hasDisplay(n.consequent) || hasDisplay(n.alternate));
  const exprCode = (n) => n.type === 'StringLiteral'
    ? wrap(n.value)
    : n.type === 'ConditionalExpression'
      ? `(${src(n.test)}) ? ${exprCode(n.consequent)} : ${exprCode(n.alternate)}`
      : src(n);
  walk(ast, (node, inFn) => {
    if (node.type === 'JSXText' && isDisplayText(node.value)) {
      edits.push({ start: node.start, end: node.end, text: `{${wrap(node.value)}}` });
      return;
    }
    if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
      for (const child of node.children || []) {
        if (child.type === 'JSXExpressionContainer' && hasDisplay(child.expression)) {
          edits.push({ start: child.expression.start, end: child.expression.end, text: exprCode(child.expression) });
        }
      }
      return;
    }
    if (node.type === 'JSXAttribute' && node.name?.type === 'Identifier' && JSX_KEYS.includes(node.name.name)) {
      const name = node.name.name;
      const v = node.value;
      if (v?.type === 'StringLiteral' && isDisplayText(v.value)) {
        edits.push({ start: node.start, end: node.end, text: `${name}={${wrap(v.value)}}` });
      } else if (v?.type === 'JSXExpressionContainer' && hasDisplay(v.expression)) {
        edits.push({ start: node.start, end: node.end, text: `${name}={${exprCode(v.expression)}}` });
      }
      return;
    }
    if (node.type === 'ObjectProperty' && !node.computed && node.key?.type === 'Identifier' && OBJ_KEYS.includes(node.key.name)) {
      const v = node.value;
      if (hasDisplay(v)) {
        if (inFn) {
          edits.push({ start: v.start, end: v.end, text: exprCode(v) });
        } else {
          edits.push({ start: node.start, end: node.end, text: `get ${node.key.name}() { return ${exprCode(v)}; }` });
        }
      }
      return;
    }
    if (node.type === 'CallExpression') {
      const callee = node.callee;
      const matched = (callee?.type === 'MemberExpression' && !callee.computed
        && ((callee.object?.type === 'Identifier' && TOAST_CALLEES.includes(callee.object.name))
          || (callee.object?.type === 'ThisExpression' && callee.property?.name === 'toast')))
        || (callee?.type === 'Identifier' && (TOAST_CALLEES.includes(callee.name) || DIRECT_CALLEES.includes(callee.name)));
      const arg = node.arguments?.[0];
      if (matched && hasDisplay(arg)) {
        edits.push({ start: arg.start, end: arg.end, text: exprCode(arg) });
      }
      return;
    }
    if (node.type === 'AssignmentExpression' && node.operator === '=' && node.left) {
      const left = code.slice(node.left.start, node.left.end);
      if (left === 'window.location.href' || left === 'location.href') {
        edits.push({ start: node.start, end: node.end, text: `globalThis.__openalgoNavigate(${code.slice(node.right.start, node.right.end)})` });
      }
    }
  });
  edits.sort((a, b) => (a.start - b.start) || (b.end - a.end));
  const kept = [];
  let maxEnd = -1;
  for (const item of edits) {
    if (item.start < maxEnd) continue;
    kept.push(item);
    maxEnd = item.end;
  }
  return kept;
}

const T_INIT_ID = 'openalgo-t-init';
const T_INIT_RESOLVED = '\0openalgo-t-init';
const T_INIT_CODE = [
  'const g = globalThis;',
  'g.__OPENALGO_DICT = g.__OPENALGO_DICT || {};',
  "if (!g.__openalgoT) g.__openalgoT = (en) => g.app.t(g.__OPENALGO_DICT[en] || { 'en-US': en }, en);",
].join('\n');

export function miniappI18nPlugin(frontendDir) {
  const rootDir = resolve(frontendDir);
  const parser = createRequire(join(rootDir, 'package.json'))('@babel/parser');
  return {
    name: 'openalgo-miniapp-i18n',
    enforce: 'pre',
    resolveId(source) {
      if (source === T_INIT_ID) return T_INIT_RESOLVED;
      return null;
    },
    load(id) {
      if (id === T_INIT_RESOLVED) return T_INIT_CODE;
      return null;
    },
    transform(code, id) {
      const file = resolve(id.split('?')[0]);
      const rel = relative(rootDir, file);
      if (file.includes('node_modules') || rel.startsWith('..') || isAbsolute(rel)) return null;
      if (!/\.tsx?$/i.test(file) || /\.(test|spec)\.(ts|tsx)$/i.test(file) || /\.d\.ts$/i.test(file)) return null;
      const isTsx = /\.tsx$/i.test(file);
      const ast = parser.parse(code, {
        sourceType: 'module',
        plugins: [...(isTsx ? ['jsx'] : []), 'typescript'],
        errorRecovery: true,
      });
      const kept = collectEdits(code, ast);
      let out = code;
      for (const item of kept.sort((a, b) => b.start - a.start)) {
        out = out.slice(0, item.start) + item.text + out.slice(item.end);
      }
      return kept.length > 0 ? { code: out, map: null } : null;
    },
  };
}

export function buildOpenAlgoMiniAppBundle(frontendDir, environment) {
  const frontend = resolve(frontendDir);
  const req = createRequire(join(frontend, 'package.json'));
  const entryPath = join(frontend, '.miniapp-entry.tsx');
  const cfgPath = join(frontend, '.miniapp.vite.config.mjs');
  const selfPath = fileURLToPath(import.meta.url);
  const cfgSource = [
    "import path from 'node:path';",
    "import { loadConfigFromFile, mergeConfig } from 'vite';",
    `import { miniappI18nPlugin } from ${JSON.stringify(pathToFileURL(selfPath).href)};`,
    'export default async () => {',
    "  const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, path.resolve('vite.config.ts'));",
    '  const base = loaded.config;',
    `  const plugin = miniappI18nPlugin(${JSON.stringify(frontend)});`,
    '  const cfg = mergeConfig(base, {',
    "    base: '/__miniapp__/',",
    "    define: { global: 'globalThis', 'process.env': '{}', 'process.env.NODE_ENV': '\"production\"' },",
    "    worker: { format: 'es' },",
    '    build: {',
    "      outDir: 'miniapp-dist',",
    '      emptyOutDir: true,',
    '      sourcemap: false,',
    '      cssCodeSplit: false,',
    '      assetsInlineLimit: 100000000,',
    '      chunkSizeWarningLimit: 20000,',
    "      lib: { entry: path.resolve('.miniapp-entry.tsx'), formats: ['es'], fileName: () => 'entry.js', cssFileName: 'app' },",
    '      rollupOptions: { output: { inlineDynamicImports: true } }',
    '    }',
    '  });',
    '  if (cfg.build && cfg.build.rollupOptions && cfg.build.rollupOptions.output) {',
    '    delete cfg.build.rollupOptions.output.codeSplitting;',
    '    delete cfg.build.rollupOptions.output.manualChunks;',
    '  }',
    "  cfg.root = path.resolve('.');",
    '  cfg.plugins = [...(base.plugins || []), plugin];',
    '  return cfg;',
    '};',
  ].join('\n');
  writeFileSync(entryPath, readFileSync(new URL('./openalgo-miniapp-entry.tsx', import.meta.url), 'utf8'), 'utf8');
  writeFileSync(cfgPath, cfgSource, 'utf8');
  try {
    const viteBin = join(dirname(req.resolve('vite/package.json')), 'bin', 'vite.js');
    run(process.execPath, [viteBin, 'build', '--config', cfgPath], frontend, environment);
  } finally {
    rmSync(entryPath, { force: true });
    rmSync(cfgPath, { force: true });
  }
}
