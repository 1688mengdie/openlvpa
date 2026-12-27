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
  if (/^(?:https?:\/\/|www\.)\S+$/i.test(key) || /\/\/[a-z0-9-]+\.[a-z]{2,}/i.test(key) && !key.includes(' ')) return false;
  if (/^(?:\/|\.\/|\.\.\/|~\/|@\/)/.test(key) || /^[a-zA-Z]:[\\/]/.test(key)) return false;
  const bare = key.replace(/\{\d+\}/g, '');
  if (/[{}]/.test(bare) || /var\(--|calc\(/i.test(key)) return false;
  if (/^(?:Ctrl|Cmd|Alt|Shift|Meta|Control)\s*\+/i.test(key)) return false;
  if (key.split(' ').every((t) => /^(?:Ctrl|Cmd|Alt|Shift|Meta|Control)(?:\+\w+)*$/i.test(t))) return false;
  if (/<\/?[a-zA-Z][^>]*>/.test(key) || /<\/?(?:div|span|p|strong|br|ul|ol|li|table|svg|path)\b/i.test(key)) return false;
  if (/^[\[{][\s\S]*[\]}]$/.test(bare) && /["']/.test(key)) return false;
  if (/(?:^|\s|[?&])[A-Za-z_]\w*=[^\s]+/.test(key) && !/[A-Za-z]\s+[A-Za-z]/.test(key.replace(/(?:^|\s|[?&])[A-Za-z_]\w*=[^\s]+/g, ''))) return false;
  if (key.split(' ').length >= 1 && key.split(' ').every((t) => /^[\w.]+=[^\s]+$/.test(t))) return false;
  if (/\/[gimsuy]+$/.test(key) || /(?:\\[dwsWSD]|\[\^?[A-Za-z0-9-]+\])/.test(key)) return false;
  if (/^[Mm][MLHVCSQTAZmlhvcsqtaz0-9.,\s-]*\d[MLHVCSQTAZmlhvcsqtaz0-9.,\s-]*$/.test(key)) return false;
  if (/solid\b|rgb\(|rgba\(|hsl\(|oklab/i.test(key) || /\d\s*(?:px|rem|em|fr)\b/i.test(key)) return false;
  if (/^#[0-9a-fA-F]{3,8}\b/.test(key) || key.split(' ').every((t) => /^-?\d+(?:\.\d+)?%$/.test(t))) return false;
  if (/^(?:import|from|export|const|let|var|return)\b/.test(key) || /=>|===|!==|;(?=\S)/.test(key)) return false;
  if (/^=|^<|gradient\(/i.test(key) || /\b[a-z_]{2,}\.[a-z_]{2,}\s*\(|\bapi_key\s*=|\w+="\S|^get_[a-z_]+\(/i.test(key)) return false;
  if (/:\s*(?:true|false)\b/.test(key) || /\bSymbol,Exchange\b/.test(key) || /^[A-Z0-9-]+,NSE\b/.test(key) || /\bxattr\s+-/.test(key)) return false;
  const tokens = key.split(' ');
  if (tokens.length >= 2 && tokens.filter((t) => t.includes('-') || t.includes(':')).length / tokens.length >= 0.7) return false;
  if (/monospace|sans-serif/.test(key) || /^\(.*:\s*\d/.test(key) || /^\d+px/.test(key)) return false;
  const twHits = (key.match(TAILWIND_TOKEN) || []).length;
  if (twHits >= 2) return false;
  if (/\s@[a-z0-9]+:/.test(key)) return false;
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

const JSX_KEYS = ['placeholder', 'title', 'label', 'aria-label', 'ariaLabel', 'alt', 'meta', 'caption', 'subtitle', 'heading', 'confirmLabel', 'okText', 'cancelText', 'description', 'subtext', 'content', 'text', 'hint', 'helpText', 'tooltip', 'tooltipText', 'summary', 'detail', 'details', 'emptyText', 'emptyMessage', 'errorMessage', 'successMessage', 'accessibleLabel', 'action', 'allLabel', 'amountLabel', 'clearLabel', 'data-label', 'empty', 'expired', 'footnote', 'idleText', 'lede', 'message', 'note', 'percentLabel', 'sublabel'];
const OBJ_KEYS = ['title', 'label', 'headerName', 'placeholder', 'text', 'description', 'message', 'help', 'subtitle', 'caption', 'question', 'answer', 'category', 'content', 'body', 'detail', 'details', 'summary', 'desc', 'heading', 'hint', 'warning', 'kicker', 'lede', 'platform', 'group'];
const STR_ARRAY_KEYS = ['items', 'notes', 'requirements', 'installSteps', 'tags'];
const NON_DISPLAY_KEYS = new Set(['name', 'value', 'id', 'key', 'type', 'path', 'url', 'href', 'src', 'to', 'pattern', 'step', 'mode', 'variant', 'size', 'status', 'method', 'headers', 'className', 'bodyClassName', 'inputClassName', 'd', 'viewBox', 'fill', 'stroke', 'points', 'role', 'htmlFor', 'target', 'rel', 'accept', 'autoComplete', 'inputMode', 'aria-keyshortcuts', 'width', 'height', 'style', 'color', 'background', 'border', 'margin', 'padding', 'display', 'position', 'top', 'left', 'right', 'bottom', 'transform', 'transition', 'opacity', 'flex', 'gridTemplateColumns', 'gridTemplateRows', 'icon', 'cols', 'columns', 'rows', 'span', 'colSpan', 'rowSpan', 'borderTop', 'borderBottom', 'borderLeft', 'borderRight', 'borderRadius', 'borderColor', 'borderWidth', 'borderStyle', 'outline', 'outlineColor', 'boxShadow', 'fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'letterSpacing', 'textAlign', 'justifyContent', 'alignItems', 'alignSelf', 'flexDirection', 'flexWrap', 'gap', 'rowGap', 'columnGap', 'zIndex', 'overflow', 'overflowX', 'overflowY', 'visibility', 'cursor', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'backgroundColor', 'backgroundImage', 'objectFit', 'aspectRatio', 'whiteSpace', 'textOverflow', 'pointerEvents', 'userSelect', 'filter', 'backdropFilter', 'gridColumn', 'gridRow', 'gridArea', 'inset', 'command', 'cmd', 'symbol', 'exchange', 'segment', 'broker', 'pricetype']);
const CONST_MAP_SKIP = NON_DISPLAY_KEYS;
const NON_VAR_NAME = /(?:Class|Style|Icon|Url|URL|Path|Href|Src|Key|Id|Color|Mode|Type|Status|Variant|Code|Query|Route|Token|Size)$|^(?:class|style|icon|url|path|href|src|key|id|color|bg|border|type|mode|status|variant|code|query|route|endpoint|cmd|command|symbol|exchange|segment|broker|pricetype)(?:_|$)/i;
const isProse = (raw) => norm(raw).includes(' ') && isDisplayText(raw);
const badDynamicSkeleton = (key, first) => {
  if (/^(?:\.\/|\.\.\/|\/|~\/|https?:\/\/|www\.)/i.test(first.trim())) return true;
  if (/\[?&?\{0\}[?&]|[?&][A-Za-z_]\w*=|\?\{0\}/.test(key) || /\.\s*\{0\}\s*\.(?:js|ts|py|json|css|svg|png|csv)\b/.test(key)) return true;
  if (/import\s*\(?\s*['"`]?\{0\}/.test(key)) return true;
  if (/^translate\(/i.test(key.trim())) return true;
  return false;
};
const ARRAY_KEY_SKIP = new Set(['class', 'classes', 'classname', 'classnames', 'style', 'styles', 'icon', 'icons', 'path', 'paths', 'url', 'urls', 'href', 'hrefs', 'options', 'values', 'keys', 'ids', 'fields', 'columns', 'cols', 'types', 'modes', 'statuses', 'names', 'commands', 'routes', 'endpoints', 'params', 'extensions', 'mimes', 'headers', 'tokens', 'symbols', 'brokers', 'exchanges']);

function isPropCopy(raw) {
  const key = norm(raw);
  if (!key.includes(' ') || !isDisplayText(key)) return false;
  return /^[A-Z]/.test(key) || /\b(?:the|to|and|for|your|you|with|this|that)\b/i.test(key);
}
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
  const dynInfo = (n) => {
    if (n?.type === 'TemplateLiteral' && n.expressions.length > 0) {
      const first = n.quasis[0].value.cooked ?? n.quasis[0].value.raw;
      let skeleton = '';
      for (let i = 0; i < n.quasis.length; i++) {
        if (i > 0) skeleton += '{' + (i - 1) + '}';
        skeleton += n.quasis[i].value.cooked ?? n.quasis[i].value.raw;
      }
      const key = norm(skeleton);
      if (!key.includes(' ') || !isDisplayText(skeleton) || badDynamicSkeleton(key, first)) return null;
      const exprs = n.expressions;
      const text = wrap(skeleton) + exprs.map((e, i) => '.split(' + JSON.stringify('{' + i + '}') + ').join(String((' + src(e) + ')))').join('');
      return { key, text };
    }
    if (n?.type === 'BinaryExpression' && n.operator === '+') {
      const terms = [];
      const rec = (x) => {
        if (x?.type === 'BinaryExpression' && x.operator === '+') { rec(x.left); rec(x.right); }
        else terms.push(x);
      };
      rec(n);
      const chunks = [];
      const exprs = [];
      let buf = '';
      let hasLit = false;
      for (const t of terms) {
        const lt = literalText(t);
        if (lt !== null) { buf += lt; hasLit = true; }
        else if (t?.type === 'TemplateLiteral' && t.expressions.length) {
          hasLit = true;
          for (let i = 0; i < t.quasis.length; i++) {
            if (i > 0) { chunks.push(buf); buf = ''; exprs.push(t.expressions[i - 1]); }
            buf += t.quasis[i].value.cooked ?? t.quasis[i].value.raw;
          }
        } else { chunks.push(buf); buf = ''; exprs.push(t); }
      }
      chunks.push(buf);
      if (!hasLit) return null;
      const skeleton = chunks.map((c, i) => i < exprs.length ? c + '{' + i + '}' : c).join('');
      const key = norm(skeleton);
      if (!key.includes(' ') || !isDisplayText(skeleton) || badDynamicSkeleton(key, chunks[0] || skeleton)) return null;
      const text = exprs.length === 0
        ? wrap(skeleton)
        : wrap(skeleton) + exprs.map((e, i) => '.split(' + JSON.stringify('{' + i + '}') + ').join(String((' + src(e) + ')))').join('');
      return { key, text };
    }
    return null;
  };
  const hasDisplay = (n) => literalText(n) !== null
    ? isDisplayText(literalText(n))
    : dynInfo(n) !== null
      ? true
      : n?.type === 'ConditionalExpression'
        ? (hasDisplay(n.consequent) || hasDisplay(n.alternate))
        : n?.type === 'LogicalExpression' && hasDisplay(n.right);
  const exprCode = (n) => literalText(n) !== null
    ? wrap(literalText(n))
    : dynInfo(n) !== null
      ? dynInfo(n).text
      : n.type === 'ConditionalExpression'
        ? '(' + src(n.test) + ') ? ' + exprCode(n.consequent) + ' : ' + exprCode(n.alternate)
        : n.type === 'LogicalExpression'
          ? '(' + src(n.left) + ') ' + n.operator + ' ' + exprCode(n.right)
          : src(n);
  const proseExpr = (n) => literalText(n) !== null
    ? (isProse(literalText(n)) ? wrap(literalText(n)) : null)
    : n?.type === 'ConditionalExpression'
      ? (proseExpr(n.consequent) || proseExpr(n.alternate) ? '(' + src(n.test) + ') ? ' + (proseExpr(n.consequent) || src(n.consequent)) + ' : ' + (proseExpr(n.alternate) || src(n.alternate)) : null)
      : n?.type === 'LogicalExpression'
        ? (proseExpr(n.right) ? '(' + src(n.left) + ') ' + n.operator + ' ' + proseExpr(n.right) : null)
        : dynInfo(n)?.text || null;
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
    if (node.type === 'VariableDeclarator' && node.init?.type === 'ArrayExpression' && node.id?.type === 'Identifier') {
      const arrKey = node.id.name.toLowerCase();
      if (!ARRAY_KEY_SKIP.has(arrKey)) {
        for (const el of node.init.elements || []) {
          if (literalText(el) !== null && isDisplayText(literalText(el))) {
            edits.push({ start: el.start, end: el.end, text: wrap(literalText(el)) });
          }
        }
      }
      return;
    }
    if (node.type === 'VariableDeclarator' && node.id?.type === 'Identifier' && node.init) {
      const vn = node.id.name;
      if (!NON_DISPLAY_KEYS.has(vn) && !NON_DISPLAY_KEYS.has(vn.toLowerCase()) && !NON_VAR_NAME.test(vn) && !/^[A-Z][A-Z0-9_]*$/.test(vn)) {
        const text = proseExpr(node.init);
        if (text) edits.push({ start: node.init.start, end: node.init.end, text });
      }
      return;
    }
    if (node.type === 'ReturnStatement' && node.argument) {
      const text = proseExpr(node.argument);
      if (text) edits.push({ start: node.argument.start, end: node.argument.end, text });
      if (node.argument.type === 'CallExpression' && node.argument.callee?.type === 'Identifier'
        && ['line', 'fail', 'agentErrorMessage', 'refused'].includes(node.argument.callee.name)) {
        for (const a of node.argument.arguments) {
          const t = proseExpr(a);
          if (t) edits.push({ start: a.start, end: a.end, text: t });
        }
      }
      return;
    }
    if (node.type === 'ArrowFunctionExpression' && node.body && node.body.type !== 'BlockStatement') {
      const text = proseExpr(node.body);
      if (text) edits.push({ start: node.body.start, end: node.body.end, text });
      return;
    }
    if (node.type === 'ObjectProperty' && !node.computed) {
      if (node.value?.type === 'ArrayExpression') {
        for (const el of node.value.elements || []) {
          if (el?.type !== 'ObjectExpression') continue;
          for (const p of el.properties || []) {
            if (p.type !== 'ObjectProperty' || p.computed) continue;
            const pk = p.key?.type === 'Identifier' || p.key?.type === 'StringLiteral' ? p.key.name || p.key.value : null;
            const pv = literalText(p.value);
            if (pk && pv !== null && isDisplayText(pv) && (OBJ_KEYS.includes(pk) || (!NON_DISPLAY_KEYS.has(pk) && isPropCopy(pv)))) {
              edits.push({ start: p.value.start, end: p.value.end, text: wrap(pv) });
            }
          }
        }
        return;
      }
      const keyName = node.key?.type === 'Identifier' ? node.key.name : node.key?.type === 'StringLiteral' ? node.key.value : null;
      if (!keyName || NON_DISPLAY_KEYS.has(keyName)) return;
      const v = node.value;
      const inObjKeys = OBJ_KEYS.includes(keyName);
      const pv = literalText(v);
      if (!inObjKeys && !(pv !== null && isPropCopy(pv))) return;
      if (inObjKeys ? hasDisplay(v) : pv !== null && isDisplayText(pv)) {
        if (inFn) {
          edits.push({ start: v.start, end: v.end, text: exprCode(v) });
        } else {
          edits.push({ start: node.start, end: node.end, text: `get ${src(node.key)}() { return ${exprCode(v)}; }` });
        }
      }
      return;
    }
    if (node.type === 'CallExpression') {
      const callee = node.callee;
      const isPushNotes = callee?.type === 'MemberExpression' && !callee.computed && callee.property?.name === 'push'
        && ((callee.object?.type === 'Identifier' && ['problems', 'notes'].includes(callee.object.name))
          || (callee.object?.type === 'MemberExpression' && !callee.object.computed && ['problems', 'notes'].includes(callee.object.property?.name)));
      const matched = isPushNotes || (callee?.type === 'MemberExpression' && !callee.computed
        && ((callee.object?.type === 'Identifier' && TOAST_CALLEES.includes(callee.object.name))
          || (callee.object?.type === 'ThisExpression' && callee.property?.name === 'toast')
          || (callee.property?.name === 'notify' && (callee.object?.name === 'options' || callee.object?.type === 'Identifier' || callee.object?.type === 'ThisExpression'))))
        || (callee?.type === 'Identifier' && (TOAST_CALLEES.includes(callee.name) || DIRECT_CALLEES.includes(callee.name)
          || ['setError', 'setMessage', 'setSuccess', 'setInfo'].includes(callee.name) || /^set[A-Z]\w*(?:Error|Message|Notice|Toast|Alert)$/.test(callee.name)));
      const arg = node.arguments?.[0];
      const isError = callee?.type === 'Identifier' && callee.name === 'Error';
      if (matched && hasDisplay(arg)) {
        edits.push({ start: arg.start, end: arg.end, text: exprCode(arg) });
      } else if (isError && literalText(arg) !== null && isDisplayText(literalText(arg))) {
        edits.push({ start: arg.start, end: arg.end, text: wrap(literalText(arg)) });
      } else if (isError && arg && dynInfo(arg)) {
        edits.push({ start: arg.start, end: arg.end, text: dynInfo(arg).text });
      }
      return;
    }
    if (node.type === 'NewExpression') {
      const arg = node.arguments?.[0];
      if (node.callee?.type === 'Identifier' && node.callee.name === 'Error' && arg) {
        const text = literalText(arg) !== null
          ? (isDisplayText(literalText(arg)) ? wrap(literalText(arg)) : null)
          : dynInfo(arg)?.text || null;
        if (text) edits.push({ start: arg.start, end: arg.end, text });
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
