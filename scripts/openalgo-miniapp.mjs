import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './target-dir.mjs';

const norm = (s) => s.replace(/\s+/g, ' ').trim();

const TAILWIND_TOKEN = /(?:^|\s)(?:flex|grid|block|inline-flex|hidden|relative|absolute|fixed|sticky|inset-\d|top-\d|left-\d|right-\d|bottom-\d|z-\d|order-\d|col-span-\d|row-span-\d|items-(?:center|start|end|stretch|baseline)|justify-(?:center|between|start|end|around|evenly)|self-(?:center|start|end)|text-(?:left|center|right|xs|sm|base|lg|\d|\[)|font-(?:bold|medium|semibold|normal|mono|sans|extrabold)|leading-\S+|tracking-\S+|bg-(?:white|black|transparent|gray|surface|canvas|\[)|from-\S+|via-\S+|to-\S+|rounded(?:-|$)|border(?:-|$)|ring(?:-|$)|shadow(?:-|$)|outline-(?:none|\d)|p[trblxy]?-\d|m[trblxy]?-(?:\d|auto)|space-[xy]-\d|gap-\d|w-(?:\d|full|screen|auto|\[)|h-(?:\d|full|screen|auto|\[)|min-[wh]-\S+|max-[wh]-\S+|size-\d|overflow-(?:hidden|auto|scroll|x|y)|cursor-\S+|hover:\S+|focus\S*:\S+|sm:\S+|md:\S+|lg:\S+|xl:\S+|2xl:\S+|dark:\S+)(?=\s|$)/g;

function isDisplayText(raw) {
  const key = norm(raw);
  if (key.length < 2 || key.length > 2000) return false;
  if (!/[A-Za-z]/.test(key)) return false;
  if (/https?:\/\/|www\.|\/\/[a-z0-9-]+\.[a-z]{2,}/i.test(key)) return false;
  if (/^(?:\/|\.\/|\.\.\/|~\/|@\/)/.test(key) || /^[a-zA-Z]:[\\/]/.test(key)) return false;
  if (/[{}]/.test(key) || /var\(--|calc\(/.test(key)) return false;
  const tokens = key.split(' ');
  if (tokens.length >= 2 && tokens.filter((t) => t.includes('-') || t.includes(':')).length / tokens.length >= 0.7) return false;
  if (/monospace|sans-serif/.test(key) || /^\(.*:\s*\d/.test(key) || /^\d+px/.test(key)) return false;
  const twHits = (key.match(TAILWIND_TOKEN) || []).length;
  if (twHits >= 2) return false;
  if (twHits >= 1 && tokens.every((t) => /^[\w:[\]/%.-]+$/.test(t))) return false;
  if (tokens.length >= 2 && tokens.filter((t) => t.includes('-')).length / tokens.length >= 0.6
    && tokens.some((t) => /-\d/.test(t))) return false;
  if (!key.includes(' ')) {
    if (/^[a-z0-9]+(?:[-_.:/][a-z0-9]+)+$/.test(key)) return false;
    if (/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(key) || /^[a-z][a-z0-9_]*$/.test(key)) return false;
    if (/^[A-Z][A-Z0-9_]*$/.test(key)) return false;
    if (/^#[0-9a-fA-F]{3,8}$/.test(key) || /^=/.test(key) || /^\d{1,2}[A-Z]{3}\d{2}$/.test(key)) return false;
  }
  return true;
}

const JSX_KEYS = ['placeholder', 'title', 'label', 'aria-label', 'alt', 'meta', 'caption', 'subtitle', 'heading', 'confirmLabel', 'okText', 'cancelText', 'description', 'subtext', 'content', 'text', 'hint', 'helpText', 'tooltip', 'tooltipText', 'summary', 'detail', 'details', 'emptyText', 'emptyMessage', 'errorMessage', 'successMessage'];
const OBJ_KEYS = ['title', 'label', 'headerName', 'placeholder', 'text', 'description', 'message', 'help', 'subtitle', 'caption', 'question', 'answer', 'category', 'content', 'body', 'detail', 'details', 'summary', 'desc', 'heading', 'hint', 'warning', 'kicker', 'lede', 'platform', 'group'];
const STR_ARRAY_KEYS = ['items', 'notes', 'requirements', 'installSteps', 'tags'];
const CONST_MAP_SKIP = new Set(['name', 'value', 'id', 'key', 'type', 'path', 'url', 'href', 'src', 'to', 'pattern', 'step', 'mode', 'variant', 'size', 'status', 'method', 'headers']);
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
  const staticTpl = (n) => n?.type === 'TemplateLiteral' && n.expressions.length === 0 && n.quasis.length === 1
    ? (n.quasis[0].value.cooked ?? n.quasis[0].value.raw)
    : null;
  const literalText = (n) => n?.type === 'StringLiteral' ? n.value : staticTpl(n);
  const hasDisplay = (n) => literalText(n) !== null
    ? isDisplayText(literalText(n))
    : n?.type === 'ConditionalExpression'
      ? (hasDisplay(n.consequent) || hasDisplay(n.alternate))
      : n?.type === 'LogicalExpression' && hasDisplay(n.right);
  const exprCode = (n) => literalText(n) !== null
    ? wrap(literalText(n))
    : n.type === 'ConditionalExpression'
      ? `(${src(n.test)}) ? ${exprCode(n.consequent)} : ${exprCode(n.alternate)}`
      : n.type === 'LogicalExpression'
        ? `(${src(n.left)}) ${n.operator} ${exprCode(n.right)}`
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
    if (node.type === 'JSXAttribute' && (node.name?.type === 'Identifier' || node.name?.type === 'JSXIdentifier') && JSX_KEYS.includes(node.name.name)) {
      const name = node.name.name;
      const v = node.value;
      if (literalText(v) !== null && isDisplayText(literalText(v))) {
        edits.push({ start: node.start, end: node.end, text: `${name}={${wrap(literalText(v))}}` });
      } else if (v?.type === 'JSXExpressionContainer' && hasDisplay(v.expression)) {
        edits.push({ start: node.start, end: node.end, text: `${name}={${exprCode(v.expression)}}` });
      }
      return;
    }
    if (node.type === 'ObjectProperty' && !node.computed && node.key?.type === 'Identifier' && STR_ARRAY_KEYS.includes(node.key.name) && node.value?.type === 'ArrayExpression') {
      for (const el of node.value.elements || []) {
        if (literalText(el) !== null && isDisplayText(literalText(el))) {
          edits.push({ start: el.start, end: el.end, text: wrap(literalText(el)) });
        }
      }
      return;
    }
    if (node.type === 'VariableDeclarator' && node.id?.type === 'Identifier' && /^[A-Z][A-Z0-9_]*$/.test(node.id.name)) {
      if (literalText(node.init) !== null && literalText(node.init).includes(' ') && isDisplayText(literalText(node.init))) {
        edits.push({ start: node.init.start, end: node.init.end, text: wrap(literalText(node.init)) });
      } else if (node.init?.type === 'ObjectExpression') {
        for (const p of node.init.properties || []) {
          if (p.type === 'ObjectProperty' && p.key?.type === 'Identifier' && !CONST_MAP_SKIP.has(p.key.name)
            && literalText(p.value) !== null && literalText(p.value).includes(' ') && isDisplayText(literalText(p.value))) {
            edits.push({ start: p.value.start, end: p.value.end, text: wrap(literalText(p.value)) });
          }
        }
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
        || (callee?.type === 'Identifier' && (TOAST_CALLEES.includes(callee.name) || DIRECT_CALLEES.includes(callee.name)
          || ['setError', 'setMessage', 'setSuccess', 'setInfo'].includes(callee.name)));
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
