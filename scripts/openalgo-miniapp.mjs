import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './target-dir.mjs';

const I18N_VIRTUAL_ID = 'virtual:openalgo-i18n';
const I18N_RESOLVED_ID = '\0openalgo-i18n';
const I18N_DISPLAY_ATTRS = new Set([
  'label', 'title', 'aria-label', 'placeholder', 'description', 'hint', 'note', 'meta',
  'caption', 'heading', 'alt', 'text', 'noun', 'footnote', 'sub',
]);
const I18N_OBJECT_LABEL_KEYS = new Set([
  'label', 'title', 'subtitle', 'caption', 'heading',
  'hint', 'placeholder', 'sub', 'tooltip', 'footnote',
]);
const I18N_BUSINESS_TEXT = new Set(['BUY', 'SELL', 'LIMIT', 'MARKET', 'NRML', 'MIS', 'CNC', 'BO', 'CO', 'CE', 'PE']);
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
      const name = callee?.type === 'Identifier'
        ? callee.name
        : (callee?.type === 'MemberExpression' && !callee.computed ? callee.property?.name : '');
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

function isInsideClassBody(stack) {
  for (let i = stack.length - 1; i >= 0; i--) {
    const t = stack[i].node.type;
    if (t === 'ClassBody' || t === 'ClassMethod' || t === 'ClassProperty') return true;
  }
  return false;
}

function makeKeyNormalizer(ROWS) {
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const cleanShape = (key) => {
    if (key.length < 2 || key.length > 300 || !/[A-Za-z]/.test(key)) return false;
    if (!Object.prototype.hasOwnProperty.call(ROWS, key)) return false;
    if (I18N_BUSINESS_TEXT.has(key)) return false;
    if (/^(https?:\/\/|mailto:|www\.)/i.test(key)) return false;
    if (/^[#@\\]/.test(key) || /^\.[a-z]/i.test(key) || /^\/(?! )/.test(key)) return false;
    if (/^[a-z][a-z0-9]*$/.test(key) || /^[a-z0-9]+([_-][a-z0-9]+)+$/.test(key)) return false;
    if (key.includes('{{')) return false;
    if (/\.(tsx?|jsx?|py|js|json|csv|exe|toml|md|env|zip|sh|bat|ps1|mjs|cjs|yml|yaml|sql|db|log|css|html|xml)(?:\b|$)/i.test(key)) return false;
    return true;
  };
  const referencesMember = (node, name) => {
    let found = false;
    const visit = (n) => {
      if (!n || typeof n.type !== 'string' || found) return;
      if (n.type === 'Identifier' && n.name === name) { found = true; return; }
      if (n.type === 'MemberExpression' && !n.computed && n.property?.name === name) { found = true; return; }
      for (const k of Object.keys(n)) {
        if (AST_IGNORE_KEYS.has(k)) continue;
        const v = n[k];
        if (Array.isArray(v)) for (const item of v) visit(item);
        else if (v && typeof v.type === 'string') visit(v);
      }
    };
    visit(node);
    return found;
  };
  const isOhlcPeriodValue = (v) => v === 'D' || v === 'W' || v === 'M' || v === 'Y';
  const allowedByContext = (key, ctx = {}) => {
    const fieldLabel = (ctx.kind === 'attr' || ctx.kind === 'object') && ctx.name === 'label';
    const ohlcLabel = (prop) => Boolean(
      (ctx.siblingValue && referencesMember(ctx.siblingValue, prop))
      || (ctx.siblingGet && referencesMember(ctx.siblingGet, prop))
      || ctx.siblingId === prop
    );
    if (key === 'Open') {
      if (fieldLabel) return ohlcLabel('open');
      if (ctx.kind === 'jsx' && ctx.tag === 'SelectItem') {
        return (ctx.groupValues || []).some((v) => v === 'high' || v === 'low' || v === 'ltp');
      }
      return false;
    }
    if (key === 'Close') return fieldLabel && ohlcLabel('close');
    if (key === 'Low' || key === 'High') {
      const lv = key.toLowerCase();
      if (ctx.kind === 'object' && ctx.name === 'label') {
        const v = ctx.siblingValue?.type === 'StringLiteral' ? ctx.siblingValue.value : null;
        if (ctx.objHasHint || v === 'low' || v === 'medium' || v === 'high' || v === lv) return false;
      }
      if (ctx.kind === 'attr' && ctx.name === 'label' && (ctx.attrValue === 'low' || ctx.attrValue === 'medium' || ctx.attrValue === 'high')) return false;
      return true;
    }
    if (key === 'Day' || key === 'Week' || key === 'Month' || key === 'Year') {
      if (ctx.kind === 'object' && ctx.name === 'label') {
        return ctx.siblingValue?.type === 'StringLiteral' && isOhlcPeriodValue(ctx.siblingValue.value);
      }
      if (ctx.kind === 'jsx' && ctx.tag === 'SelectItem') return isOhlcPeriodValue(ctx.jsxValueAttr);
      return false;
    }
    if (key.startsWith('Close ') && key.includes('{')) return fieldLabel;
    if (key === 'Change' && ctx.kind === 'jsx') return !['button', 'Button', 'a', 'Link'].includes(ctx.tag || '');
    return true;
  };
  const eligible = (raw, ctx) => {
    const key = norm(raw);
    return cleanShape(key) && allowedByContext(key, ctx) ? key : null;
  };
  const templateKey = (node) => {
    let key = '';
    node.quasis.forEach((q, i) => {
      key += q.value.cooked;
      if (i < node.expressions.length) key += `{${i}}`;
    });
    return norm(key);
  };
  return { norm, cleanShape, allowedByContext, eligible, templateKey };
}

export function displayI18nReplacements(code, ROWS, parser, isTSX = true, filePath = '') {
  const normalizedPath = String(filePath).replace(/\\/g, '/');
  const objectDescExcluded = normalizedPath.includes('/src/lib/agent/') || normalizedPath.includes('/src/components/agent/viz/');
  const ast = parser.parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'], errorRecovery: false });
  const { norm, cleanShape, allowedByContext, eligible, templateKey } = makeKeyNormalizer(ROWS);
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

  const comparedLiterals = new Set();
  const collectCompared = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'BinaryExpression' && ['===', '!==', '==', '!='].includes(node.operator)) {
      for (const side of [node.left, node.right]) if (side?.type === 'StringLiteral') comparedLiterals.add(norm(side.value));
    }
    for (const k of Object.keys(node)) {
      if (AST_IGNORE_KEYS.has(k)) continue;
      const v = node[k];
      if (Array.isArray(v)) for (const item of v) collectCompared(item);
      else if (v && typeof v.type === 'string') collectCompared(v);
    }
  };
  collectCompared(ast.program);

  const uniqueName = (base) => {
    let name = base;
    while (identNames.has(name)) name += '_';
    identNames.add(name);
    return name;
  };
  const tAlias = uniqueName('__oaT');
  const useTAlias = uniqueName('__oaUseT');
  const plainTAlias = uniqueName('__oaPlainT');

  const edits = [];
  const components = new Set();
  let usesPlainT = false;
  const stats = { jsxText: 0, attr: 0, objectProp: 0, template: 0, jsxExpr: 0, toast: 0, ambiguousKept: 0 };
  const usedKeys = new Set();
  let lastImportEnd = 0;
  for (const stmt of ast.program.body) if (stmt.type === 'ImportDeclaration') lastImportEnd = stmt.end;

  const pushEdit = (start, end, text) => {
    if (edits.some((e) => e.start < end && start < e.end)) return false;
    edits.push({ start, end, text });
    return true;
  };

  const slice = (n) => code.slice(n.start, n.end);

  const renderExpr = (node, ctx, fnName) => {
    if (!node) return null;
    if (node.type === 'StringLiteral') {
      if (ctx.kind === 'object' && comparedLiterals.has(norm(node.value))) return null;
      const key = eligible(node.value, ctx);
      if (!key) return null;
      return { text: `${fnName}(${JSON.stringify(key)})`, keys: [key], templates: 0 };
    }
    if (node.type === 'TemplateLiteral' && node.expressions.length > 0) {
      const key = templateKey(node);
      if (!cleanShape(key) || !allowedByContext(key, ctx)) return null;
      if (ctx.kind === 'object' && comparedLiterals.has(key)) return null;
      const args = node.expressions.map((e) => {
        const raw = slice(e);
        return /^[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*$/.test(raw) ? raw : `(${raw})`;
      }).join(', ');
      return { text: `${fnName}(${JSON.stringify(key)}, [${args}])`, keys: [key], templates: 1 };
    }
    if (node.type === 'ConditionalExpression') {
      const cons = renderExpr(node.consequent, ctx, fnName);
      const alt = renderExpr(node.alternate, ctx, fnName);
      if (!cons && !alt) return null;
      const consText = cons ? `(${cons.text})` : `(${slice(node.consequent)})`;
      const altText = alt ? `(${alt.text})` : `(${slice(node.alternate)})`;
      return {
        text: `(${slice(node.test)}) ? ${consText} : ${altText}`,
        keys: [...(cons?.keys || []), ...(alt?.keys || [])],
        templates: (cons?.templates || 0) + (alt?.templates || 0),
      };
    }
    if (node.type === 'LogicalExpression' && ['||', '??', '&&'].includes(node.operator)) {
      const right = renderExpr(node.right, ctx, fnName);
      if (!right) return null;
      return {
        text: `((${slice(node.left)}) ${node.operator} (${right.text}))`,
        keys: right.keys,
        templates: right.templates,
      };
    }
    return null;
  };

  const recordResult = (res, comp) => {
    for (const key of res.keys) usedKeys.add(key);
    if (comp) components.add(comp);
    else usesPlainT = true;
    stats.template += res.templates;
  };

  const jsxAttrValue = (openingEl, name) => {
    const attr = openingEl.attributes.find((a) => a.type === 'JSXAttribute' && a.name?.name === name);
    if (!attr) return { present: false, str: undefined, expr: undefined };
    if (attr.value?.type === 'StringLiteral') return { present: true, str: attr.value.value, expr: attr.value };
    if (attr.value?.type === 'JSXExpressionContainer') return { present: true, str: undefined, expr: attr.value.expression };
    return { present: true, str: undefined, expr: undefined };
  };

  const jsxContext = (stack) => {
    const parent = stack[stack.length - 1]?.node;
    const el = parent?.type === 'JSXElement' ? parent : null;
    const tag = el?.openingElement.name?.type === 'JSXIdentifier' ? el.openingElement.name.name : '';
    const vAttr = el ? jsxAttrValue(el.openingElement, 'value') : { str: undefined };
    const ctx = { kind: 'jsx', tag, jsxValueAttr: vAttr.str };
    if (tag === 'SelectItem') {
      let scope = el;
      for (let i = stack.length - 2; i >= 0; i--) {
        const n = stack[i].node;
        if (n.type === 'JSXElement' && n.openingElement.name?.name === 'Select') { scope = n; break; }
      }
      const values = [];
      if (scope) {
        const visit = (n) => {
          if (!n || typeof n.type !== 'string') return;
          if (n !== scope && n.type === 'JSXElement' && n.openingElement.name?.name === 'SelectItem') {
            const v = jsxAttrValue(n.openingElement, 'value');
            if (v.str !== undefined) values.push(v.str);
            return;
          }
          for (const k of Object.keys(n)) {
            if (AST_IGNORE_KEYS.has(k)) continue;
            const c = n[k];
            if (Array.isArray(c)) for (const item of c) visit(item);
            else if (c && typeof c.type === 'string') visit(c);
          }
        };
        visit(scope);
      }
      ctx.groupValues = values;
    }
    return ctx;
  };

  const walk = (node, parent, stack) => {
    if (!node || typeof node.type !== 'string') return;
    const nextStack = [...stack, { node, parent }];

    if (isTSX && node.type === 'JSXText') {
      const comp = ownerComponent(nextStack);
      const ctx = jsxContext(stack);
      const key = comp && !isInsideClassBody(nextStack) ? eligible(node.value, ctx) : null;
      if (!key) {
        const nt = norm(node.value);
        if (['Open', 'Close', 'Change'].includes(nt)) stats.ambiguousKept++;
      } else {
        const raw = slice(node);
        const lead = /^[ \t]+/.test(raw) ? ' ' : '';
        const tail = /[ \t]$/.test(raw) ? ' ' : '';
        if (pushEdit(node.start, node.end, `${lead}{${tAlias}(${JSON.stringify(key)})}${tail}`)) {
          recordResult({ keys: [key], templates: 0 }, comp);
          stats.jsxText++;
        }
      }
    } else if (isTSX && node.type === 'JSXOpeningElement') {
      const tagNode = node.name;
      const tag = tagNode?.type === 'JSXIdentifier' ? tagNode.name : '';
      const hasValueAttr = node.attributes.some((a) => a.type === 'JSXAttribute' && a.name?.name === 'value');
      const comp = ownerComponent(nextStack);
      if (comp && !(tag === 'option' && !hasValueAttr) && !isInsideClassBody(nextStack)) {
        const valueAttr = jsxAttrValue(node, 'value');
        for (const attr of node.attributes) {
          if (attr.type !== 'JSXAttribute' || attr.name?.type !== 'JSXIdentifier') continue;
          const an = attr.name.name;
          if (!I18N_DISPLAY_ATTRS.has(an) || !attr.value) continue;
          const ctx = { kind: 'attr', name: an, tag, attrValue: valueAttr.str, siblingValue: valueAttr.expr, siblingId: jsxAttrValue(node, 'id').str };
          if (attr.value.type === 'StringLiteral') {
            const key = eligible(attr.value.value, ctx);
            if (key && pushEdit(attr.value.start, attr.value.end, `{${tAlias}(${JSON.stringify(key)})}`)) {
              recordResult({ keys: [key], templates: 0 }, comp);
              stats.attr++;
            }
          } else if (attr.value.type === 'JSXExpressionContainer' && attr.value.expression.type !== 'JSXEmptyExpression') {
            const expr = attr.value.expression;
            const res = renderExpr(expr, ctx, tAlias);
            if (res && pushEdit(expr.start, expr.end, res.text)) {
              recordResult(res, comp);
              stats.attr++;
            }
          }
        }
      }
    } else if (isTSX && node.type === 'JSXExpressionContainer' && parent?.type !== 'JSXAttribute' && node.expression.type !== 'JSXEmptyExpression' && !isInsideClassBody(nextStack)) {
      const comp = ownerComponent(nextStack);
      if (comp) {
        const res = renderExpr(node.expression, jsxContext(stack), tAlias);
        if (res && pushEdit(node.expression.start, node.expression.end, res.text)) {
          recordResult(res, comp);
          stats.jsxExpr++;
        }
      }
    } else if (isTSX && node.type === 'JSXElement' && !isInsideClassBody(nextStack)) {
      const comp = ownerComponent(nextStack);
      if (comp) {
        const tag = node.openingElement.name?.type === 'JSXIdentifier' ? node.openingElement.name.name : '';
        const ctx = { kind: 'jsx', tag };
        const kids = [];
        for (const child of node.children) {
          if (child.type === 'JSXText' && !child.value.trim()) {
            if (/\r?\n/.test(child.value)) { kids.length = 0; break; }
            kids.push(child);
            continue;
          }
          kids.push(child);
        }
        const textOk = (v) => /[A-Za-z]/.test(v) && !/^\s*[a-z][a-z0-9]*$/.test(norm(v));
        let ok = kids.length >= 5 && kids.length % 2 === 1 && kids[0].type === 'JSXText' && textOk(kids[0].value);
        if (ok) {
          for (let i = 0; i < kids.length; i++) {
            const item = kids[i];
            if (i % 2 === 0) {
              if (item.type !== 'JSXText' || !item.value.trim()) { ok = false; break; }
            } else {
              const expr = item.type === 'JSXExpressionContainer' ? item.expression : null;
              if (!expr || !['Identifier', 'MemberExpression'].includes(expr.type)) { ok = false; break; }
            }
          }
        }
        if (ok) {
          let key = '';
          const args = [];
          kids.forEach((item, i) => {
            if (i % 2 === 0) key += item.value;
            else { key += `{${args.length}}`; args.push(slice(item.expression)); }
          });
          key = norm(key);
          if (cleanShape(key) && allowedByContext(key, ctx)) {
            const text = `{${tAlias}(${JSON.stringify(key)}, [${args.join(', ')}])}`;
            if (pushEdit(node.openingElement.end, node.closingElement.start, text)) {
              recordResult({ keys: [key], templates: 1 }, comp);
              stats.jsxExpr++;
              return;
            }
          }
        }
      }
    } else if (node.type === 'ObjectProperty' && parent?.type === 'ObjectExpression' && !node.computed) {
      const prop = node.key?.type === 'Identifier' ? node.key.name : (node.key?.type === 'StringLiteral' ? node.key.value : null);
      const propOf = (name) => parent.properties.find((p) => p.type === 'ObjectProperty' && !p.computed && (p.key?.name || p.key?.value) === name);
      const descOk = prop === 'description' && !objectDescExcluded && Boolean(propOf('label'))
        && !['params', 'properties', 'schema', 'name'].some((k) => propOf(k));
      if (I18N_OBJECT_LABEL_KEYS.has(prop) || descOk) {
        const valueProp = propOf('value');
        const getProp = propOf('get');
        const idValue = propOf('id')?.value;
        const objHasHint = propOf('hint') !== undefined;
        const res = renderExpr(node.value, {
          kind: 'object',
          name: prop,
          siblingValue: valueProp?.value,
          siblingGet: getProp?.value,
          siblingId: idValue?.type === 'StringLiteral' ? idValue.value : undefined,
          objHasHint,
        }, plainTAlias);
        if (res) {
          const getter = `get ${slice(node.key)}() { return ${res.text}; }`;
          if (pushEdit(node.start, node.end, getter)) {
            recordResult(res, null);
            stats.objectProp++;
          }
        }
      }
    } else if (node.type === 'CallExpression' && node.arguments[0]?.type === 'StringLiteral') {
      const c = node.callee;
      const isToast = (c?.type === 'MemberExpression' && !c.computed && c.object?.type === 'Identifier' && c.object.name === 'toast' && ['success', 'error', 'info', 'warning'].includes(c.property?.name))
        || (c?.type === 'Identifier' && c.name === 'alert')
        || (c?.type === 'MemberExpression' && !c.computed && c.object?.type === 'Identifier' && c.object.name === 'window' && c.property?.name === 'alert');
      if (isToast) {
        const arg = node.arguments[0];
        const key = eligible(arg.value, { kind: 'toast' });
        if (key && pushEdit(arg.start, arg.end, `${plainTAlias}(${JSON.stringify(key)})`)) {
          recordResult({ keys: [key], templates: 0 }, null);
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

  if (!edits.length) {
    return { code, changed: false, stats, usedKeys, tAlias: plainTAlias, componentCount: 0 };
  }

  for (const comp of components) {
    if (comp.body.type === 'BlockStatement') {
      pushEdit(comp.body.start + 1, comp.body.start + 1, `\nconst ${tAlias} = ${useTAlias}();`);
    } else {
      const opaque = [];
      const collectOpaque = (n) => {
        if (!n || typeof n.type !== 'string') return;
        if (n.type === 'StringLiteral' || n.type === 'JSXText' || n.type === 'TemplateElement' || n.type.startsWith('TS')) {
          if (n.type !== 'TSTypeLiteral' && n.type !== 'TSAsExpression' && n.type !== 'TSSatisfiesExpression' && n.type !== 'TSTypeAnnotation') opaque.push([n.start, n.end]);
        }
        for (const k of Object.keys(n)) {
          if (AST_IGNORE_KEYS.has(k)) continue;
          const v = n[k];
          if (Array.isArray(v)) for (const item of v) collectOpaque(item);
          else if (v && typeof v.type === 'string') collectOpaque(v);
        }
      };
      collectOpaque(comp.body);
      let s = comp.body.start;
      let e = comp.body.end;
      for (;;) {
        let i = s - 1;
        while (i >= 0 && /\s/.test(code[i])) i--;
        let j = e;
        while (j < code.length && /\s/.test(code[j])) j++;
        if (i < 0 || code[i] !== '(' || code[j] !== ')') break;
        let depth = 0;
        let close = -1;
        for (let k = i; k <= j; k++) {
          const hit = opaque.find(([os, oe]) => os <= k && k < oe);
          if (hit) { k = hit[1] - 1; continue; }
          if (code[k] === '(') depth++;
          else if (code[k] === ')') { depth--; if (depth === 0) { close = k; break; } }
        }
        if (close !== j) break;
        s = i;
        e = j + 1;
      }
      pushEdit(s, comp.body.start, `{ const ${tAlias} = ${useTAlias}(); return (`);
      pushEdit(comp.body.end, e, `); }`);
    }
  }
  const importNames = [
    ...(usesPlainT || !components.size ? [`t as ${plainTAlias}`] : []),
    ...(components.size ? [`useT as ${useTAlias}`] : []),
  ].join(', ');
  pushEdit(lastImportEnd, lastImportEnd, `\nimport { ${importNames} } from ${JSON.stringify(I18N_VIRTUAL_ID)};\n`);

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
        "export const t = (key, values) => {",
        "  const table = ROWS[key];",
        "  if (!table) return String(key);",
        "  let out = globalThis.app?.t ? globalThis.app.t(table, key) : (table?.['en-US'] ?? key);",
        '  if (values) out = out.replace(/\\{(\\d+)\\}/g, (m, d) => { const i = Number(d); return i < values.length ? String(values[i]) : m; });',
        "  return out;",
        "};",
        'export const useT = () => { useContext(LocaleContext); return t; };',
      ].join('\n');
    },
    transform(code, id) {
      const clean = id.split('?')[0].replace(/\\/g, '/');
      if (!clean.startsWith(srcPrefix) || !/\.tsx?$/.test(clean) || /\.(test|spec|bench)\.tsx?$/.test(clean)) return null;
      const result = displayI18nReplacements(code, ROWS, parser, clean.endsWith('.tsx'), clean);
      if (!result.changed) return null;
      onFileTransform?.(clean, result);
      return result.code;
    },
  };
}

export const locationRewrites = {
  '/src/hooks/usePageTitle.ts': [
    ["import { useEffect } from 'react'", "import { useEffect, useState } from 'react'"],
    ['  const { pathname } = useLocation()', "  const { pathname } = useLocation()\r\n  const [locale, setLocale] = useState((globalThis as any).app?.locale || '')\r\n  useEffect(() => {\r\n    const app = (globalThis as any).app\r\n    const handlers = app?._lifecycleHandlers?.localeChange\r\n    const cb = (next?: string) => setLocale(next || app?.locale || '')\r\n    app?.onLocaleChange?.(cb)\r\n    return () => { if (Array.isArray(handlers)) { const i = handlers.indexOf(cb); if (i >= 0) handlers.splice(i, 1) } }\r\n  }, [])"],
    [
      "    document.title = title === 'OpenAlgo' ? 'OpenAlgo' : `${title} | OpenAlgo`\r\n  }, [pathname])",
      "    document.title = title === 'OpenAlgo' ? 'OpenAlgo' : `${(globalThis as any).__openalgoT ? (globalThis as any).__openalgoT(title) : title} | OpenAlgo`\r\n  }, [pathname, locale])",
    ],
  ],
  '/src/components/layout/navPlace.ts': [
    ["import { navGroups, navSection } from '@/config/navigation'", "import { navGroups, navSection } from '@/config/navigation'\r\nconst trTitle = (s: string) => ((globalThis as any).__openalgoT ? (globalThis as any).__openalgoT(s) : s)"],
    ['  if (listed) return { title, phoneTitle, parents: listed }', '  if (listed) return { title: trTitle(title), phoneTitle: phoneTitle ? trTitle(phoneTitle) : phoneTitle, parents: listed.map(trTitle) }'],
    ['  return { title, phoneTitle, parents: parent ? [parent] : [] }', '  return { title: trTitle(title), phoneTitle: phoneTitle ? trTitle(phoneTitle) : phoneTitle, parents: parent ? [trTitle(parent)] : [] }'],
  ],
  '/src/components/layout/PageHeading.tsx': [
    ["import { Fragment } from 'react'", "import { Fragment, useEffect, useState } from 'react'"],
    [
      'export function PageHeading({ className }: { className?: string }) {\r\n  const { pathname } = useLocation()',
      "export function PageHeading({ className }: { className?: string }) {\r\n  const { pathname } = useLocation()\r\n  const [locale, setLocale] = useState((globalThis as any).app?.locale || '')\r\n  useEffect(() => {\r\n    const app = (globalThis as any).app\r\n    const handlers = app?._lifecycleHandlers?.localeChange\r\n    const cb = (next?: string) => setLocale(next || app?.locale || '')\r\n    app?.onLocaleChange?.(cb)\r\n    return () => { if (Array.isArray(handlers)) { const i = handlers.indexOf(cb); if (i >= 0) handlers.splice(i, 1) } }\r\n  }, [])",
    ],
  ],
  '/src/components/agent/bot-panel/BotSidePanel.tsx': [
    ['title={PAGE_TITLES[page]}', 'title={(globalThis as any).__openalgoT(PAGE_TITLES[page])}'],
    ["const backLabel = stack.length > 1 ? PAGE_TITLES[stack[stack.length - 2]] : 'Details'", "const backLabel = (globalThis as any).__openalgoT(stack.length > 1 ? PAGE_TITLES[stack[stack.length - 2]] : 'Details')"],
    ['          {entry.label}', '          {(globalThis as any).__openalgoT(entry.label)}'],
  ],
  '/src/types/option-chain.ts': [
    ['    label: col.label,', '    get label() { return col.label; },'],
  ],
  '/src/components/option-chain/ColumnConfigDropdown.tsx': [
    ['key={col.label}', "key={col.keys.join(',')}"],
  ],
  '/src/components/trading/OptionChainPanel.tsx': [
    ["m.symbol === m.label ? '' : m.symbol", "m.id === 'ltp' || m.id === 'oi' ? '' : m.symbol"],
  ],
  '/src/components/trading/WatchlistPanel.tsx': [
    ["    label: 'Last',", "    label: 'Last Price',"],
    ["column.label === 'Chg%'", "column.id === 'changePercent'"],
    ["column.label === 'Chg'", "column.id === 'change'"],
    ["column.label === 'Vol'", "column.id === 'volume'"],
  ],
  '/src/components/ErrorBoundary.tsx': [
    ['>Loading new version…</h1>', ">{globalThis.__openalgoT('Loading new version…')}</h1>"],
    ['>A fresh build is available.</p>', ">{globalThis.__openalgoT('A fresh build is available.')}</p>"],
    ['>Something went wrong</h1>', ">{globalThis.__openalgoT('Something went wrong')}</h1>"],
    ["The error has been logged. You can reload the page or visit{' '}", "{globalThis.__openalgoT('The error has been logged. You can reload the page or visit')}{' '}"],
    ['              Diagnostics\r\n', "              {globalThis.__openalgoT('Diagnostics')}\r\n"],
    ['to view recent errors.', "{globalThis.__openalgoT('to view recent errors.')}"],
    ['\r\n            Reload\r\n', "\r\n            {globalThis.__openalgoT('Reload')}\r\n"],
  ],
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
    '    define: { global: \'globalThis\', \'process.env\': \'{}\', \'process.env.NODE_ENV\': \'"production"\', \'import.meta.url\': \'(location.protocol === "about:" ? "http://127.0.0.1/" : document.baseURI)\', \'import.meta.resolve\': \'undefined\' },',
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
