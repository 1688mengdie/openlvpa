import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { run } from './target-dir.mjs';

const norm = (s) => s.replace(/\s+/g, ' ').trim();

const TAILWIND_TOKEN = /(?:^|\s)(?:flex|grid|block|inline-flex|hidden|relative|absolute|fixed|sticky|inset-\d|top-\d|left-\d|right-\d|bottom-\d|z-\d|order-\d|col-span-\d|row-span-\d|items-(?:center|start|end|stretch|baseline)|justify-(?:center|between|start|end|around|evenly)|self-(?:center|start|end)|text-(?:left|center|right|xs|sm|base|lg|\d|\[)|font-(?:bold|medium|semibold|normal|mono|sans|extrabold)|leading-\S+|tracking-\S+|bg-(?:white|black|transparent|gray|surface|canvas|\[)|from-\S+|via-\S+|to-\S+|rounded(?:-|$)|border(?:-|$)|ring(?:-|$)|shadow(?:-|$)|outline-(?:none|\d)|p[trblxy]?-\d|m[trblxy]?-(?:\d|auto)|space-[xy]-\d|gap-\d|w-(?:\d|full|screen|auto|\[)|h-(?:\d|full|screen|auto|\[)|min-[wh]-\S+|max-[wh]-\S+|size-\d|overflow-(?:hidden|auto|scroll|x|y)|cursor-\S+|hover:\S+|focus\S*:\S+|sm:\S+|md:\S+|lg:\S+|xl:\S+|2xl:\S+|dark:\S+)(?=\s|$)/g;

function isDisplayText(raw) {
  const key = norm(raw);
  if (key.length < 2 || key.length > 2000) return false;
  if (!/[A-Za-z]/.test(key)) return false;
  if (/[\\/]/.test(key.replace(/\{\d+\}/g, '').replace(/[{}][^}]*[}]/g, '')) && !/[A-Za-z]\s+[A-Za-z]+\s*\/\s*[A-Za-z]/.test(key) || /(?:^|\s)[\w.-]+\.(?:py|md|js|ts|tsx|json|toml|csv|ya?ml|sh)(?=\s|$|[),;:])/i.test(key) && !/\b(?:file|path|extension|format|named|ends with|saved as)\b/i.test(key)) return false;
  if (/^(?:https?|wss?):\/\/\S+$/i.test(key) || /^(?:https?|wss?):\/\/|www\./i.test(key) || /\/\/[a-z0-9-]+\.[a-z]{2,}/i.test(key) && !key.includes(' ')) return false;
  if (/^(?:\/|\.\/|\.\.\/|~\/|@\/)/.test(key) || /^[a-zA-Z]:[\\/]/.test(key)) return false;
  const bare = key.replace(/\{\d+\}|\{[A-Za-z_]\w*\}/g, '');
  if (/[{}]/.test(bare) || /var\(--|calc\(/i.test(key)) return false;
  if (/^(?:Ctrl|Cmd|Alt|Shift|Meta|Control|\{0\})\s*\+/i.test(key)) return false;
  if (key.split(' ').every((t) => /^(?:Ctrl|Cmd|Alt|Shift|Meta|Control)(?:\+\w+)*$/i.test(t))) return false;
  if (/<\/?[a-zA-Z][^>]*>/.test(key) || /<\/?(?:div|span|p|strong|br|ul|ol|li|table|svg|path)\b/i.test(key)) return false;
  if (/^[\[{][\s\S]*[\]}]$/.test(bare) && /["']/.test(key)) return false;
  if (/(?:^|\s|[?&])[A-Za-z_]\w*=[^\s]+/.test(key) && !/[A-Za-z]\s+[A-Za-z]/.test(key.replace(/(?:^|\s|[?&])[A-Za-z_]\w*=[^\s]+/g, ''))) return false;
  if (key.split(' ').length >= 1 && key.split(' ').every((t) => /^[\w.]+=[^\s]+$/.test(t))) return false;
  if (/\b(?:describe|bench)\b/.test(key) && /target: well inside/.test(key)) return false;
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
  const twUtility = /^(?:-?[a-z0-9]+:)*(?:-?m[trblxy]?-\S+|p[trblxy]?-\S+|flex|grid|block|contents|inline-flex|hidden|relative|absolute|fixed|sticky|items-\S+|justify-\S+|self-\S+|text-(?:xs|sm|base|lg|xl|\dxl|left|center|right)|font-\S+|leading-\S+|tracking-\S+|bg-\S+|from-\S+|via-\S+|to-\S+|rounded(?:-\S+)?|border(?:-\S+)?|ring(?:-\S+)?|shadow(?:-\S+)?|space-[xy]-\S+|gap-\S+|w-\S+|h-\S+|min-[wh]-\S+|max-[wh]-\S+|overflow-\S+|z-\d+|top-\S+|inset-\S+|order-\d+|col-span-\S+|cursor-pointer|truncate)$/i;
    const proseSentence = /[.!?]$/.test(key) || /(?:^|\s)(?:the|a|an|is|are|was|were|has|have|must|can|will|to|of|and|for|with|before|after|when|while|not)(?:\s|[.,!?]|$)/i.test(key);
  const twCount = tokens.filter((t) => twUtility.test(t)).length;
  if (twCount >= 2 && !proseSentence) return false;
  if (twHits >= 2 && twCount >= 1 && !proseSentence) return false;
  if (/\s@[a-z0-9]+:/.test(key)) return false;
  if (twCount >= 1 && tokens.every((t) => /^-?[a-z0-9:[\]/%.-]+$/.test(t)) && !proseSentence) return false;
  if (tokens.length >= 2 && tokens.filter((t) => t.includes('-')).length / tokens.length >= 0.6
    && tokens.some((t) => /-\d/.test(t))) return false;
  if (/^@?[a-z]+(?:\s+(?:[a-z0-9:[\]-]+:)?[a-z0-9[\]-]+)+$/i.test(key) && /[:[\]@]/.test(key) && tokens.every((t) => !/[A-Z]/.test(t) || /^[A-Z0-9]+$/.test(t)) && !/\b(?:the|a|an|is|to|of|and|for|with|grid|block|fixed|relative)\b/.test(key) && twCount >= 1 && !proseSentence) return false;
  if (/^\([^)]*:\s*[^)]*\)$/.test(key) || /^@container\b/.test(key)) return false;
  if (!key.includes(' ')) {
    if (/^[A-Z][a-z]+-[a-z]+$/.test(key)) return true;
    if (/^\d+(?:\.\d+)?(?:m|h|d|w|mo|s|ms|x|px|rem|em)$/i.test(key) || /^(?:ITM|OTM|ATM)$/i.test(key)) return false;
    if (/^[a-z0-9]+(?:[-_.:/][a-z0-9]+)+$/.test(key)) return false;
    if (/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(key) || /^[a-z][a-z0-9_]*$/.test(bare)) return false;
    if (/^[A-Z][A-Z0-9_]*$/.test(key)) return false;
    if (/^#[0-9a-fA-F]{3,8}$/.test(key) || /^=/.test(key) || /^\d{1,2}[A-Z]{3}\d{2}$/.test(key)) return false;
  }
  return true;
}

const JSX_KEYS = [...new Set(['placeholder', 'title', 'label', 'aria-label', 'ariaLabel', 'alt', 'meta', 'caption', 'subtitle', 'heading', 'confirmLabel', 'okText', 'cancelText', 'description', 'subtext', 'sub', 'content', 'text', 'hint', 'helpText', 'tooltip', 'tooltipText', 'summary', 'detail', 'details', 'emptyText', 'emptyMessage', 'errorMessage', 'successMessage', 'accessibleLabel', 'action', 'allLabel', 'amountLabel', 'clearLabel', 'data-label', 'empty', 'expired', 'footnote', 'idleText', 'lede', 'message', 'note', 'percentLabel', 'sublabel', 'headerName', 'fullLabel', 'cancelWord', 'okWord', 'noun', 'loadingText', 'emptyLabel'])];
const OBJ_KEYS = [...new Set(['title', 'label', 'headerName', 'placeholder', 'text', 'description', 'message', 'help', 'subtitle', 'caption', 'question', 'answer', 'category', 'content', 'body', 'detail', 'details', 'summary', 'desc', 'heading', 'hint', 'warning', 'kicker', 'lede', 'platform', 'group', 'sub', 'rating', 'badge', 'says', 'stops', 'action', 'thinking', 'undo', 'trader', 'denied', 'settings', 'instructions', 'tools', 'connectors', 'commands', 'skills', 'history', 'offer', 'fullLabel', 'noun', 'problem'])];
const TRADE_ENUMS = new Set(['BUY', 'SELL', 'HOLD', 'CALL', 'PUT', 'CE', 'PE']);
const isPromptGuideFile = (p) => /lib\/agent\/(openuiViews|dashboardViews)\.tsx?$/.test(String(p).replace(/\\/g, '/'));
const INLINE_TEXT_TAGS = new Set(['span', 'strong', 'em', 'b', 'i', 'code', 'small', 'sub', 'sup', 'kbd', 'samp']);
const LABEL_WORD_EXCLUDE = new Set(['Index', 'Cash', 'Equity', 'Commodity', 'Currency', 'Crypto', 'Quote', 'Depth', 'LTP', 'OpenAlgo']);
const labelWord = (raw) => {
  const key = norm(raw);
  if (key.length < 2 || key.length > 60) return false;
  if (TRADE_ENUMS.has(key) || /^(?:Buy|Sell|Hold|Call|Put)$/i.test(key) || LABEL_WORD_EXCLUDE.has(key)) return false;
  if (!/^[A-Z][a-z]+(?:[.!?…]+|[ -][A-Za-z0-9'’.!?…]+){0,5}[.!?…]*$/.test(key)) return false;
  return isDisplayText(key);
};
const INLINE_EXCLUDE = new Set(['CRYPTO', 'EQUITY', 'FNO', 'MCX', 'NSE', 'BSE', 'NFO', 'BFO', 'CDS', 'NIFTY', 'BANKNIFTY', 'SENSEX', 'LTP']);
const isInlineDisplayText = (raw) => {
  const key = norm(raw);
  if (!isDisplayText(key) || INLINE_EXCLUDE.has(key) || TRADE_ENUMS.has(key)) return false;
  if (/^\S+\(\)$/.test(key) || /\b(?:Ctrl|Cmd|Alt|Shift|Meta)\+/i.test(key) || /^(?:var|let|const|type|async|await|true|false|null)$/i.test(key)) return false;
  return true;
};
const LABEL_ARG_CALLEES = new Set(['withAccount', 'railRow', 'statusChip', 'modeButton', 'sortableHeader', 'settle', 'line', 'fail', 'refused', 'numberProblem', 'heading']);
const DEFAULT_LABEL_PARAMS = new Set(['label', 'placeholder', 'title', 'description', 'subtitle', 'caption', 'confirmLabel', 'cancelLabel', 'benchmarkLabel', 'ownerLabel', 'terminalLabel', 'hint', 'helpText']);
const G4_LABEL_CONST_NAMES = new Set(['CONTEXT_TITLE', 'COMPACTING', 'COMPACT_CONTEXT', 'START_FRESH', 'STARTING_FRESH', 'UNDO_FRESH_START', 'FRESH_START_TITLE', 'COMPACTION_TITLE', 'ENGINE_COMPACTION_TITLE', 'ALL_BOTS', 'UNNAMED_BOT', 'UNLISTED_BOT', 'APPROVED', 'REJECTED', 'EXPIRED', 'SEARCH_LABEL', 'DIRECT_FETCH_LABEL', 'BACKUP_MODEL_TITLE', 'FOLLOW_UP_DEFAULT_TITLE', 'MEMORY_NOTICE_TITLE', 'QUICK_MODEL_TITLE', 'SHOW_TOOL_CALLS_TITLE', 'SHOW_USAGE_TITLE', 'SPEND_LIMIT_TITLE', 'MESSAGE']);
const JSX_GROUP_BREAK_TAGS = new Set(['pre', 'script', 'style', 'textarea']);
const STR_ARRAY_KEYS = ['items', 'notes', 'requirements', 'installSteps', 'tags'];
const NON_DISPLAY_KEYS = new Set(['name', 'value', 'id', 'key', 'type', 'path', 'url', 'href', 'src', 'to', 'pattern', 'step', 'mode', 'variant', 'size', 'status', 'method', 'headers', 'class', 'classes', 'className', 'bodyClassName', 'inputClassName', 'd', 'viewBox', 'fill', 'stroke', 'points', 'role', 'htmlFor', 'target', 'rel', 'accept', 'autoComplete', 'inputMode', 'aria-keyshortcuts', 'width', 'height', 'style', 'color', 'background', 'border', 'margin', 'padding', 'display', 'position', 'top', 'left', 'right', 'bottom', 'transform', 'transition', 'opacity', 'flex', 'gridTemplateColumns', 'gridTemplateRows', 'icon', 'cols', 'columns', 'rows', 'span', 'colSpan', 'rowSpan', 'borderTop', 'borderBottom', 'borderLeft', 'borderRight', 'borderRadius', 'borderColor', 'borderWidth', 'borderStyle', 'outline', 'outlineColor', 'boxShadow', 'fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'letterSpacing', 'textAlign', 'justifyContent', 'alignItems', 'alignSelf', 'flexDirection', 'flexWrap', 'gap', 'rowGap', 'columnGap', 'zIndex', 'overflow', 'overflowX', 'overflowY', 'visibility', 'cursor', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'backgroundColor', 'backgroundImage', 'objectFit', 'aspectRatio', 'whiteSpace', 'textOverflow', 'pointerEvents', 'userSelect', 'filter', 'backdropFilter', 'gridColumn', 'gridRow', 'gridArea', 'inset', 'command', 'cmd', 'symbol', 'exchange', 'segment', 'broker', 'pricetype']);
const CONST_MAP_SKIP = NON_DISPLAY_KEYS;
const ARRAY_EXTRA_SKIP = new Set(['launchers', 'intervals', 'timeframes', 'products', 'sides', 'directions', 'time_frames']);
const BACKEND_DISPLAY_PROPS = new Set(['title', 'description', 'label', 'applies_to', 'message', 'banner', 'hint']);
const NON_VAR_NAME = /(?:Class|Style|Icon|Url|URL|Path|Href|Src|Key|Id|Color|Mode|Type|Status|Variant|Code|Query|Route|Token|Size)$|^(?:class|style|icon|url|path|href|src|key|id|color|bg|border|type|mode|status|variant|code|query|route|endpoint|cmd|command|symbol|exchange|segment|broker|pricetype)(?:_|$)/i;
const isProse = (raw) => norm(raw).includes(' ') && isDisplayText(raw);
const badDynamicSkeleton = (key, first) => {
  if (/^(?:\.\/|\.\.\/|\/|~\/|https?:\/\/|www\.)/i.test(first.trim())) return true;
  if (/^\{0\}(?:rem|px|em|%)$|^(?:cell|polled|tick)\{0\}$/.test(key)) return true;
  if (/^\{0\}[A-Z][a-z]+/.test(key) || /^color-mix\(/i.test(key) || /^root\s*=\s*\{0\}$/.test(key)) return true;
  if (/\[?&?\{0\}[?&]|[?&][A-Za-z_]\w*=|\?\{0\}/.test(key) || /\.\s*\{0\}\s*\.(?:js|ts|py|json|css|svg|png|csv)\b/.test(key)) return true;
  if (/import\s*\(?\s*['"`]?\{0\}/.test(key)) return true;
  if (/^translate\(/i.test(key.trim())) return true;
  return false;
};
const ARRAY_KEY_SKIP = new Set(['launchers', 'intervals', 'timeframes', 'products', 'sides', 'directions', 'class', 'classes', 'classname', 'classnames', 'style', 'styles', 'icon', 'icons', 'path', 'paths', 'url', 'urls', 'href', 'hrefs', 'options', 'values', 'keys', 'ids', 'fields', 'columns', 'cols', 'types', 'modes', 'statuses', 'names', 'commands', 'routes', 'endpoints', 'params', 'extensions', 'mimes', 'headers', 'tokens', 'symbols', 'brokers', 'exchanges']);

function isPropCopy(raw) {
  const key = norm(raw);
  if (!key.includes(' ') || !isDisplayText(key)) return false;
  return /^[A-Z]/.test(key) || /\b(?:the|to|and|for|your|you|with|this|that)\b/i.test(key);
}
const isRatingText = (raw) => {
  const key = norm(raw);
  return /^[A-Z][A-Za-z]+(?:-[a-z]+)?$/.test(key) || (key.includes(' ') && isDisplayText(key));
};
const isBadgeText = (raw) => {
  const key = norm(raw);
  if (TRADE_ENUMS.has(key)) return false;
  return /^[A-Z][A-Z0-9]{1,24}$/.test(key) || isPropCopy(key) || (key.includes(' ') && isDisplayText(key));
};
const isStopText = (raw) => {
  const key = norm(raw);
  if (!/[A-Za-z]{2,}/.test(key)) return false;
  return isDisplayText(key) || /^[a-z]+(?:[- ][a-z]+)*$/.test(key);
};
const isTableCellText = (raw) => {
  const key = norm(raw);
  if (!isDisplayText(key)) return false;
  if (/^\d+(?:\.\d+)?[a-zA-Z%]*$/.test(key) || /^[a-z]+[A-Z]/.test(key)) return false;
  return key.includes(' ') || /^[A-Z][A-Za-z]{1,24}$/.test(key) || /[A-Z]/.test(key);
};
const isPathLike = (s) => {
  const t = String(s);
  const noPh = t.replace(/\{[^}]+\}/g, '');
  return /[\\/]/.test(noPh) || /\.(?:py|md|js|ts|json|toml|csv|ya?ml|sh)(?:\b|$)/i.test(noPh) || /https?:\/\//i.test(t);
};
const isSafeSkeleton = (key, first) => {
  if (!/[A-Za-z]{2,}/.test(key) || isPathLike(key) || /\r|\n/.test(key) || /[()]/.test(key)) return false;
  if (/^(?:https?|wss?):\/\//i.test(key) || /[A-Za-z]\.[A-Za-z]{2,}\//.test(key)) return false;
  return true;
};
const isSkeletonDisplay = (key, first) => {
  if (badDynamicSkeleton(key, first) || !isDisplayText(key) || !isSafeSkeleton(key, first)) return false;
  return key.includes(' ') || /\{0\}\s*[A-Za-z]{3,}|[A-Za-z]{3,}\s*\{0\}/.test(key);
};
const CALL_ARG_SKIP = /^(?:cn|clsx|twMerge|cva|cx|classNames|Set|Map|fetch|axios|request|url|href|import|require|open|push|t|__openalgoT|json|post|put|patch|delete|get|set|emit|on|off|addEventListener|removeEventListener|log|warn|info|debug|error|write|read|exec|spawn|execFile|parse|stringify|match|matches|closest|test|replace|replaceAll|split|join|includes|startsWith|endsWith|indexOf|querySelector|querySelectorAll|getElementById|setAttribute|add|remove|toggle|contains|navigate|redirect|assign|openWindow|toast|alert|confirm|setError|setMessage|setSuccess|setInfo|Error)$/;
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

const FN_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod']);
const bindPattern = (pat, into) => {
  if (!pat) return;
  if (pat.type === 'Identifier') into.add(pat.name);
  else if (pat.type === 'ObjectPattern') for (const p of pat.properties) bindPattern(p.type === 'RestElement' ? p.argument : p.value, into);
  else if (pat.type === 'ArrayPattern') for (const e of pat.elements) bindPattern(e, into);
  else if (pat.type === 'AssignmentPattern') bindPattern(pat.left, into);
  else if (pat.type === 'RestElement') bindPattern(pat.argument, into);
  else if (pat.type === 'TSParameterProperty') bindPattern(pat.parameter, into);
};
const collectScopeBinds = (v, into) => {
  if (!v || typeof v !== 'object') return;
  if (Array.isArray(v)) { for (const x of v) collectScopeBinds(x, into); return; }
  if (FN_TYPES.has(v.type)) { bindPattern(v.id, into); return; }
  if (v.type === 'VariableDeclarator') bindPattern(v.id, into);
  if (v.type === 'ImportSpecifier' || v.type === 'ImportDefaultSpecifier' || v.type === 'ImportNamespaceSpecifier') into.add(v.local.name);
  for (const [k, c] of Object.entries(v)) if (!SKIP_KEYS.has(k)) collectScopeBinds(c, into);
};
const isReadRef = (node, parent, key) => {
  if (!parent) return false;
  if ((parent.type === 'MemberExpression' || parent.type === 'OptionalMemberExpression') && key === 'property' && !parent.computed) return false;
  if (parent.type === 'ObjectProperty' && key === 'key' && !parent.computed) return false;
  if (parent.type === 'JSXAttribute' && key === 'name') return false;
  if (parent.type === 'VariableDeclarator' && key === 'id') return false;
  if (parent.type === 'FunctionDeclaration' && key === 'id') return false;
  if (parent.type === 'ClassDeclaration' && key === 'id') return false;
  if (parent.type === 'AssignmentExpression' && key === 'left') return false;
  if (parent.type === 'UpdateExpression' || parent.type === 'MetaProperty' || parent.type === 'LabeledStatement') return false;
  if (parent.type === 'BreakStatement' || parent.type === 'ContinueStatement') return false;
  if (/^(?:Import|Export)(?:Specifier|DefaultSpecifier|NamespaceSpecifier)$/.test(parent.type)) return false;
  if (parent.type.startsWith('TS') && (key === 'typeName' || key === 'id')) return false;
  if (parent.type === 'TSLiteralType' || (parent.type === 'TSEnumMember' && key === 'id')) return false;
  return true;
};

function collectEdits(code, ast, importedG4 = new Map(), importedLabelFns = new Map()) {
  const edits = [];
  const wrap = (s) => norm(s) ? `globalThis.__openalgoT(${JSON.stringify(norm(s))})` : `""`;
  const src = (n) => code.slice(n.start, n.end);
  const staticTpl = (n) => n?.type === 'TemplateLiteral' && n.expressions.length === 0 && n.quasis.length === 1
    ? (n.quasis[0].value.cooked ?? n.quasis[0].value.raw)
    : null;
  const unwrapTs = (n) => n && ['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TypeCastExpression'].includes(n.type)
    ? unwrapTs(n.expression)
    : n;
  const literalText = (raw) => {
    const n = unwrapTs(raw);
    return n?.type === 'StringLiteral' ? n.value : staticTpl(n);
  };
  const skeletonOk = (skeleton, first) => isSkeletonDisplay(norm(skeleton), first);
  let argSrc = (e) => src(e);
  const dynInfo = (raw) => {
    const n = unwrapTs(raw);
    if (n?.type === 'TemplateLiteral' && n.expressions.length > 0) {
      const first = n.quasis[0].value.cooked ?? n.quasis[0].value.raw;
      let skeleton = '';
      for (let i = 0; i < n.quasis.length; i++) {
        if (i > 0) skeleton += '{' + (i - 1) + '}';
        skeleton += n.quasis[i].value.cooked ?? n.quasis[i].value.raw;
      }
      const key = norm(skeleton);
      if (!skeletonOk(skeleton, first)) return null;
      const exprs = n.expressions;
      const text = wrap(skeleton) + exprs.map((e, i) => '.split(' + JSON.stringify('{' + i + '}') + ').join(String((' + argSrc(e) + ')))').join('');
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
      if (!skeletonOk(skeleton, chunks[0] || skeleton)) return null;
      const text = exprs.length === 0
        ? wrap(skeleton)
        : wrap(skeleton) + exprs.map((e, i) => '.split(' + JSON.stringify('{' + i + '}') + ').join(String((' + argSrc(e) + ')))').join('');
      return { key, text };
    }
    return null;
  };
  const isBackendMember = (raw) => {
    const u = unwrapTs(raw);
    if (!u || (u.type !== 'MemberExpression' && u.type !== 'OptionalMemberExpression') || u.computed) return false;
    const pn = u.property?.name;
    return BACKEND_DISPLAY_PROPS.has(pn) || pn === 'group' || (pn === 'name' && u.object?.type === 'Identifier' && u.object.name === 'group');
  };
  const wrapMember = (n) => 'globalThis.__openalgoT(' + src(n) + ')';
  const hasJsxNode = (n) => {
    const u = unwrapTs(n);
    if (!u || typeof u !== 'object') return false;
    if (u.type === 'JSXElement' || u.type === 'JSXFragment') return true;
    if (u.type === 'ConditionalExpression') return hasJsxNode(u.consequent) || hasJsxNode(u.alternate);
    return false;
  };
  const hasDisplay = (n) => literalText(n) !== null
    ? isDisplayText(literalText(n))
    : dynInfo(n) !== null
      ? true
      : isBackendMember(n)
        ? true
        : n?.type === 'Identifier' && g4Locals.has(n.name)
        ? true
        : n?.type === 'ConditionalExpression'
          ? (hasDisplay(n.consequent) || hasDisplay(n.alternate))
          : n?.type === 'LogicalExpression' && hasDisplay(n.right);
  const exprCode = (n) => literalText(n) !== null
    ? wrap(literalText(n))
    : n?.type === 'Identifier' && g4Locals.has(n.name)
      ? wrap(g4Locals.get(n.name).key)
      : isBackendMember(n)
        ? wrapMember(n)
        : literalText(n) === ''
          ? src(n)
          : dynInfo(n) !== null
      ? dynInfo(n).text
      : n.type === 'ConditionalExpression'
        ? '(' + src(n.test) + ') ? ' + exprCode(n.consequent) + ' : ' + exprCode(n.alternate)
        : n.type === 'LogicalExpression'
          ? '(' + src(n.left) + ') ' + n.operator + ' ' + exprCode(n.right)
          : argSrc(n);
  const shortStatus = (raw) => {
    const key = norm(raw);
    if (!/^[A-Z][A-Za-z]+(?:[ -][A-Za-z0-9'’]+){1,7}[.!?]?$/.test(key) || !isDisplayText(key)) return false;
    return !/^(?:Strong|Weak|Good|Fair|Excellent|Neutral|Normal|Typical|Modest|Calm|Bumpy|Wild|Aggressive|Defensive|Comfortable|Painful|Severe|Negative|Positive|Buy|Sell|Hold|Bullish|Bearish)$/.test(key);
  };
  const labelSingle = (raw) => labelWord(raw) && norm(raw).length >= 3;
  const isInDisplayAttr = (node) => {
    let cur = node;
    while (cur && parentMap.has(cur)) {
      cur = parentMap.get(cur);
      if (cur.type === 'JSXAttribute' && JSX_KEYS.includes(cur.name?.name)) return true;
      if (cur.type === 'ObjectProperty' && OBJ_KEYS.includes(cur.key?.name ?? cur.key?.value)) return true;
    }
    return false;
  };
  const inDisplayContainer = (start, end, node) => {
    if (!node || !parentMap.has(node)) walkParent(ast, () => {});
    let p = node ? parentMap.get(node) : null;
    if (p?.type === 'JSXExpressionContainer') p = parentMap.get(p);
    if (p && (p.type === 'JSXElement' || p.type === 'JSXFragment')) {
      for (const [s, e] of skipJsxRanges) if (start >= s && end <= e) return false;
      return true;
    }
    return false;
  };
  const tplWordExpr = (n) => {
    const inner = (e) => {
      const u = unwrapTs(e);
      const lt = literalText(u);
      if (lt !== null) return labelWord(lt) ? wrap(lt) : JSON.stringify(lt);
      if (u?.type === 'ConditionalExpression' && labelWord(literalText(u.consequent) ?? '') && labelWord(literalText(u.alternate) ?? '')) {
        return `(${src(u.test)} ? ${wrap(literalText(u.consequent))} : ${wrap(literalText(u.alternate))})`;
      }
      return null;
    };
    let text = '`';
    for (let i = 0; i < n.expressions.length; i++) {
      const part = inner(n.expressions[i]);
      if (part === null || part.startsWith('"')) return null;
      const q0 = n.quasis[i].value.cooked ?? n.quasis[i].value.raw;
      text += q0 + '${' + part + '}';
    }
    text += n.quasis[n.quasis.length - 1].value.cooked ?? n.quasis[n.quasis.length - 1].value.raw;
    text += '`';
    return text;
  };
  const proseExpr = (n, allowSingle = true) => literalText(n) !== null
    ? (isProse(literalText(n)) || shortStatus(literalText(n)) || (allowSingle && labelWord(literalText(n))) || (inDisplayContainer(n.start, n.end, n) && isDisplayText(literalText(n))) ? wrap(literalText(n)) : null)
    : (n = unwrapTs(n), n?.type === 'Identifier' && g4Locals.has(n.name))
      ? wrap(g4Locals.get(n.name).key)
      : n?.type === 'TemplateLiteral' && n.expressions.length === 0
        ? null
      : n?.type === 'ConditionalExpression'
      ? (() => {
          const allowSingle = inDisplayContainer(n.start, n.end, n);
          const litB = (b) => { const lt = literalText(b); return lt !== null && (isDisplayText(lt) || (allowSingle && labelWord(lt))) ? wrap(lt) : (proseExpr(b, false) || (lt !== null && labelWord(lt) && isInDisplayAttr(b) ? wrap(lt) : null)); };
          const c = litB(n.consequent), a = litB(n.alternate);
          return (c || a) ? '(' + src(n.test) + ') ? ' + (c || src(n.consequent)) + ' : ' + (a || src(n.alternate)) : null;
        })()
      : n?.type === 'LogicalExpression'
        ? (() => {
            const r = literalText(n.right) !== null && (isDisplayText(literalText(n.right)) || labelWord(literalText(n.right))) ? wrap(literalText(n.right)) : proseExpr(n.right);
            return r ? '(' + src(n.left) + ') ' + n.operator + ' ' + r : null;
          })()
        : n?.type === 'TemplateLiteral' && n.expressions.length > 0 && n.expressions.every((e) => e.type !== 'JSXElement' && e.type !== 'JSXFragment')
          ? (tplWordExpr(n) || dynInfo(n)?.text || null)
        : dynInfo(n)?.text || null;

  const SKIP_WALK = new Set(['loc', 'start', 'end', 'leadingComments', 'trailingComments', 'innerComments', 'extra']);
  const parentMap = new Map();
  const walkParent = (value, visit, parent = null) => {
    if (Array.isArray(value)) { for (const item of value) walkParent(item, visit, parent); return; }
    if (!value || typeof value !== 'object') return;
    if (typeof value.type === 'string') { parentMap.set(value, parent); visit(value, parent); }
    for (const [k, child] of Object.entries(value)) if (!SKIP_WALK.has(k)) walkParent(child, visit, value);
  };
  const tagName = (el) => {
    const n = el?.openingElement?.name;
    return n?.type === 'JSXIdentifier' ? n.name : null;
  };
  const isNavInlineTag = (el) => {
    const tag = tagName(el);
    return (tag === 'Link' || tag === 'a') && (el?.openingElement?.attributes || []).some((a) => a.type === 'JSXAttribute' && (a.name?.name === 'to' || a.name?.name === 'href'));
  };
  const simpleInlineText = (el) => {
    if (!INLINE_TEXT_TAGS.has(tagName(el)) && !isNavInlineTag(el)) return null;
    let ok = true;
    let text = '';
    const rec = (n) => {
      if (!ok) return;
      if (n.type === 'JSXText') { text += n.value; return; }
      if (n.type === 'JSXElement') {
        if (tagName(n) && INLINE_TEXT_TAGS.has(tagName(n))) { for (const c of n.children || []) rec(c); return; }
        ok = false;
      }
    };
    for (const c of el.children || []) rec(c);
    return ok && norm(text).length > 0 ? text : null;
  };
  const simpleInlineOk = (el) => {
    const simple = simpleInlineText(el);
    if (simple === null || !isInlineDisplayText(simple)) return false;
    return !(['code', 'kbd', 'samp'].includes(tagName(el)) && !norm(simple).includes(' ') && /[(){}[\]=<>/\\]/.test(norm(simple)));
  };
  const skipJsxRanges = [];
  walkParent(ast, (node) => {
    if (node.type !== 'JSXElement' && node.type !== 'JSXFragment') return;
    let run = [];
    const flush = () => {
      if (run.length >= 2) {
        const clean = (s) => s.replace(/\s+/g, ' ').replace(/\s+([.,!?;:])/g, '$1').trim();
        const parts = [];
        const elems = [];
        let hasText = false;
        for (const child of run) {
          if (child.type === 'JSXText') {
            parts.push(child.value);
            if (norm(child.value)) hasText = true;
          } else if (child.type === 'JSXExpressionContainer') {
            parts.push(literalText(child.expression) ?? ' ');
          } else {
            parts.push(literalText(child.expression) ?? '{' + elems.length + '}');
            if (literalText(child.expression) === null) elems.push(child);
          }
        }
        const combined = clean(parts.join(''));
        const skeletonKey = clean(parts.join('')).replace(/\{(\d+)\}/g, '{$1}');
        const rawTextAll = run.map((c) => c.type === 'JSXText' ? c.value : '').join('');
        if (hasText && isDisplayText(combined) && isSafeSkeleton(combined, '') && !/\{\d+\}/.test(rawTextAll)) {
          const first = run[0];
          const last = run[run.length - 1];
          const elemSrc = elems.map((el, idx) => {
            const withKey = (openSrc) => el.type === 'JSXElement' && !el.openingElement.attributes.some((a) => a.type === 'JSXAttribute' && a.name?.name === 'key')
              ? (openSrc.endsWith('/>') ? openSrc.slice(0, -2).replace(/\s+$/, '') + ` key="g5-${idx}" />` : openSrc.replace(/>$/, ` key="g5-${idx}">`))
              : openSrc;
            if (simpleInlineText(el) !== null) {
              const wrapChild = !['code', 'kbd', 'samp'].includes(tagName(el)) || simpleInlineOk(el);
              const innerCode = el.children.map((c) => c.type === 'JSXText' && norm(c.value) && wrapChild ? `{${wrap(c.value)}}` : src(c)).join('');
              return withKey(src(el.openingElement)) + innerCode + src(el.closingElement || el.openingElement);
            }
            return el.type === 'JSXElement'
              ? withKey(src(el.openingElement)) + code.slice(el.openingElement.end, el.closingElement ? el.closingElement.start : el.end) + src(el.closingElement || el.openingElement)
              : src(el);
          });
          const text = elems.length === 0
            ? `{${wrap(combined)}}`
            : `{globalThis.__openalgoT(${JSON.stringify(skeletonKey)}).split(/(\\{\\d+\\})/).map((p) => /^\\{\\d+\\}$/.test(p) && Number(p.slice(1, -1)) < ${elems.length} ? [${elemSrc.join(',')}][Number(p.slice(1, -1))] : p)}`;
          edits.push({ start: first.start, end: last.end, text });
          skipJsxRanges.push([first.start, last.end]);
        }
      }
      run = [];
    };
    for (const child of node.children || []) {
      if (child.type === 'JSXText') { run.push(child); continue; }
      if (child.type === 'JSXExpressionContainer' && literalText(child.expression) !== null) { run.push(child); continue; }
      if (child.type === 'JSXElement' && simpleInlineText(child) !== null) { run.push(child); continue; }
      flush();
    }
    flush();
  });
  const inSkippedJsx = (node) => skipJsxRanges.some(([s, e]) => node.start >= s && node.end <= e);

  const g4DeclStarts = new Set();
  const g4Locals = new Map();
  for (const stmt of ast.program.body) {
    const declNode = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt;
    if (!declNode || declNode.type !== 'VariableDeclaration') continue;
    const isExported = stmt.type === 'ExportNamedDeclaration';
    for (const d of declNode.declarations) {
      if (d.id?.type !== 'Identifier' || !d.init || d.init.type !== 'StringLiteral') continue;
      const key = norm(d.init.value);
      const isLabelConst = G4_LABEL_CONST_NAMES.has(d.id.name);
      if (isLabelConst ? (!isDisplayText(key) || !labelWord(key)) : (!key.includes(' ') || !isDisplayText(key))) continue;
      const entry = { name: d.id.name, key, exported: isExported, fnRefs: [], topCount: 0, lazyRef: isLabelConst };
      g4Locals.set(d.id.name, entry);
      g4DeclStarts.add(d.start);
    }
  }
  for (const [local, item] of importedG4) {
    g4Locals.set(local, { ...item, imported: true });
  }
  if (g4Locals.size > 0) {
    const scopes = [];
    const visitG4 = (v, inFn, shadowed, parent = null, key = null) => {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) { for (const x of v) visitG4(x, inFn, shadowed, parent, key); return; }
      if (typeof v.type !== 'string') return;
      if (v.type === 'Identifier' && g4Locals.has(v.name) && !shadowed.has(v.name) && isReadRef(v, parent, key)) {
        const entry = g4Locals.get(v.name);
        if (entry.imported || inFn) entry.fnRefs.push([v.start, v.end]);
        else entry.topCount++;
      }
      let nextShadow = shadowed;
      if (FN_TYPES.has(v.type)) {
        nextShadow = new Set(shadowed);
        bindPattern(v.id, nextShadow);
        for (const p of v.params || []) bindPattern(p, nextShadow);
        for (const st of (Array.isArray(v.body?.body) ? v.body.body : [])) {
          const dn = st.type === 'ExportNamedDeclaration' ? st.declaration : st;
          if (dn?.type === 'VariableDeclaration') for (const d of dn.declarations) bindPattern(d.id, nextShadow);
          if (dn?.type === 'FunctionDeclaration' && dn.id) nextShadow.add(dn.id.name);
        }
        for (const [k, child] of Object.entries(v)) if (!SKIP_WALK.has(k)) visitG4(child, true, nextShadow, v, k);
        return;
      }
      if (v.type === 'BlockStatement' || v.type === 'ForStatement' || v.type === 'ForOfStatement' || v.type === 'ForInStatement' || v.type === 'CatchClause') {
        nextShadow = new Set(shadowed);
        bindPattern(v.param, nextShadow);
        const stmts = Array.isArray(v.body) ? v.body : v.body?.type === 'BlockStatement' ? v.body.body : v.body ? [v.body] : [];
        for (const st of stmts) {
          if (st?.type === 'VariableDeclaration') for (const d of st.declarations) bindPattern(d.id, nextShadow);
          if (st?.type === 'FunctionDeclaration' && st.id) nextShadow.add(st.id.name);
        }
        for (const [k, child] of Object.entries(v)) if (!SKIP_WALK.has(k)) visitG4(child, inFn, nextShadow, v, k);
        return;
      }
      if (v.type === 'ClassDeclaration' || v.type === 'ClassExpression') {
        for (const method of v.body?.body || []) if (method.type === 'ClassMethod' || method.type === 'ClassPrivateMethod') visitG4(method, true, nextShadow, v, null);
        return;
      }
      for (const [k, child] of Object.entries(v)) if (!SKIP_WALK.has(k)) visitG4(child, inFn, nextShadow, v, k);
    };
    visitG4(ast, false, new Set());
    for (const entry of g4Locals.values()) {
      if (entry.lazyRef) { for (const [s, e] of entry.fnRefs) edits.push({ start: s, end: e, text: wrap(entry.key) }); continue; }
      if (entry.topCount > 0 || entry.fnRefs.length === 0) continue;
      for (const [s, e] of entry.fnRefs) edits.push({ start: s, end: e, text: wrap(entry.key) });
    }
  }
  argSrc = (e) => {
    const u = unwrapTs(e);
    if (u?.type === 'Identifier' && g4Locals.has(u.name)) return wrap(g4Locals.get(u.name).key);
    return src(e);
  };

  const lazyArrays = new Map();
  const lazyArrNodes = new Set();
  const isArrayDisplayEl = (v) => v !== null && isDisplayText(v) && !TRADE_ENUMS.has(v) && (labelWord(v) || isPropCopy(v));
  for (const stmt of ast.program.body) {
    const declNode = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt;
    if (declNode?.type !== 'VariableDeclaration') continue;
    for (const d of declNode.declarations) {
      if (d.id?.type !== 'Identifier') continue;
      const vn = d.id.name;
      const init = unwrapTs(d.init);
      if (init?.type !== 'ArrayExpression' || init.elements.length < 2 || init.elements.length > 80) continue;
      if (ARRAY_KEY_SKIP.has(vn.toLowerCase()) || ARRAY_EXTRA_SKIP.has(vn.toLowerCase()) || NON_VAR_NAME.test(vn) || /(?:CLASS|STYLE|COLOR|ICON|PATH|URL|ROUTE|EXCHANGE|SYMBOL|BROKER|TOKEN|INTERVAL|TIMEFRAME|COMMAND|LAUNCHER|EXTENSION|MIME|CODE|ID)S?$/.test(vn)) continue;
      const vals = init.elements.map((el) => literalText(el));
      if (vals.some((v) => !isArrayDisplayEl(v))) continue;
      lazyArrays.set(vn, vals.map((v) => wrap(v)).join(', '));
      lazyArrNodes.add(init);
    }
  }
  if (lazyArrays.size > 0) {
    const lazyRefs = [];
    const visitLazy = (v, inFn, shadowed, parent = null, key = null) => {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) { for (const x of v) visitLazy(x, inFn, shadowed, parent, key); return; }
      if (typeof v.type !== 'string') return;
      if (v.type === 'Identifier' && lazyArrays.has(v.name) && !shadowed.has(v.name) && isReadRef(v, parent, key)) {
        const badLookup = (parent?.type === 'MemberExpression' || parent?.type === 'OptionalMemberExpression') && parent.object === v && ['find', 'findIndex', 'includes', 'indexOf', 'some'].includes(parent.property?.name);
        if (inFn && !badLookup) lazyRefs.push([v.start, v.end, lazyArrays.get(v.name)]);
      }
      let nextShadow = shadowed;
      if (FN_TYPES.has(v.type)) {
        nextShadow = new Set(shadowed);
        bindPattern(v.id, nextShadow);
        for (const p of v.params || []) bindPattern(p, nextShadow);
      }
      for (const [k, child] of Object.entries(v)) if (!SKIP_WALK.has(k)) visitLazy(child, inFn || FN_TYPES.has(v.type), nextShadow, v, k);
    };
    visitLazy(ast, false, new Set());
    for (const [s, e, arrSrc] of lazyRefs) edits.push({ start: s, end: e, text: '[' + arrSrc + ']' });
  }

  const setterKeysBySetter = new Map();
  const stateKeysByVar = new Map();
  const objTranslatedKeys = new Set();
  walk(ast, (node) => {
    if (node.type === 'CallExpression') {
      const cn = node.callee?.type === 'MemberExpression' ? node.callee.property?.name : node.callee?.name;
      const arg = node.arguments?.[0];
      const lv = literalText(arg);
      if (cn && /^set[A-Z]/.test(cn || '') && lv !== null && isDisplayText(lv)) {
        if (!setterKeysBySetter.has(cn)) setterKeysBySetter.set(cn, new Set());
        setterKeysBySetter.get(cn).add(norm(lv));
      }
    }
    if (node.type === 'ObjectProperty' && !node.computed) {
      const pk = node.key?.type === 'Identifier' || node.key?.type === 'StringLiteral' ? node.key.name ?? node.key.value : null;
      const pv = literalText(node.value);
      if (pk && OBJ_KEYS.includes(pk) && pv !== null && isDisplayText(pv)) objTranslatedKeys.add(norm(pv));
    }
  });
  const fnReturnInfo = (fnNode) => {
    const keys = new Set();
    let translated = false;
    const visitRet = (v, nested) => {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) { for (const x of v) visitRet(x, nested); return; }
      if (typeof v.type !== 'string') return;
      if (FN_TYPES.has(v.type) && v !== fnNode) return;
      if (v.type === 'ReturnStatement' && v.argument) {
        const collectLit = (x) => {
          x = unwrapTs(x);
          const l = literalText(x);
          if (l !== null && (isProse(l) || shortStatus(l) || labelSingle(l))) { keys.add(norm(l)); translated = true; return; }
          if (x?.type === 'ConditionalExpression') { collectLit(x.consequent); collectLit(x.alternate); }
        };
        collectLit(v.argument);
        return;
      }
      for (const [k, c] of Object.entries(v)) if (!SKIP_WALK.has(k)) visitRet(c, false);
    };
    visitRet(fnNode.body, false);
    return translated ? keys : null;
  };
  const allFnsInFile = new Map(importedLabelFns);
  walk(ast, (n) => {
    if (!FN_TYPES.has(n.type)) return;
    const name = n.id?.name;
    if (name && !allFnsInFile.has(name)) { const r = fnReturnInfo(n); if (r) allFnsInFile.set(name, r); }
  });
  walk(ast, (n) => {
    if (n.type === 'VariableDeclarator' && n.id?.type === 'Identifier' && FN_TYPES.has(unwrapTs(n.init)?.type || '')) {
      const r = fnReturnInfo(unwrapTs(n.init));
      if (r && !allFnsInFile.has(n.id.name)) allFnsInFile.set(n.id.name, r);
    }
  });
  walk(ast, (n) => {
    if (n.type === 'VariableDeclarator' && n.id?.type === 'ArrayPattern' && n.init?.type === 'CallExpression' && n.init.callee?.name === 'useState') {
      const [valPat, setPat] = n.id.elements;
      const iv = literalText(n.init.arguments?.[0]);
      if (valPat?.type === 'Identifier' && setPat?.type === 'Identifier' && iv !== null && labelWord(iv)) {
        if (!setterKeysBySetter.has(setPat.name)) setterKeysBySetter.set(setPat.name, new Set([norm(iv)]));
        else setterKeysBySetter.get(setPat.name).add(norm(iv));
      }
    }
  });
  walk(ast, (v) => {
    if (v.type === 'VariableDeclarator' && v.id?.type === 'ArrayPattern' && v.init?.type === 'CallExpression' && v.init.callee?.name === 'useState') {
      const [valPat, setPat] = v.id.elements;
      if (valPat?.type === 'Identifier' && setPat?.type === 'Identifier' && setterKeysBySetter.has(setPat.name)) {
        stateKeysByVar.set(valPat.name, setterKeysBySetter.get(setPat.name));
      }
    }
  });

  walk(ast, (fn) => {
    const fname = fn.id?.name;
    if (!fname || fname !== 'formatConfigLabel') return;
    walk(fn.body, (n) => {
      if (n.type === 'ReturnStatement' && n.argument && literalText(n.argument) === null) {
        edits.push({ start: n.argument.start, end: n.argument.end, text: wrapMember(n.argument) });
      }
    });
  });
  walkParent(ast, (node) => {
    if (node.type === 'BinaryExpression' && ['===', '!==', '==', '!='].includes(node.operator)) {
      const wrapSide = (translatedNode, litNode) => {
        if (!litNode || literalText(litNode) === null) return;
        const key = norm(literalText(litNode));
        if (!isDisplayText(key) || TRADE_ENUMS.has(key) || key === 'OpenAlgo' || /^[A-Z][A-Z0-9_]*$/.test(key)) return;
        let keySet = null;
        const tn = unwrapTs(translatedNode);
        if (tn?.type === 'Identifier') keySet = stateKeysByVar.get(tn.name) || null;
        // Scope-aware lookup: search enclosing variable declarators for tn
        if (!keySet) {
          let found = null;
          walk(ast, (vd) => {
            if (found || vd.type !== 'VariableDeclarator' || vd.id?.type !== 'Identifier' || vd.id.name !== tn?.name) return;
            const init = unwrapTs(vd.init);
            if (init?.type === 'CallExpression' && init.callee?.type === 'Identifier' && allFnsInFile.has(init.callee.name)) found = allFnsInFile.get(init.callee.name);
          });
          keySet = found;
        }
        if (keySet && keySet.has(key)) {
          edits.push({ start: litNode.start, end: litNode.end, text: wrap(key) });
        }
      };
      wrapSide(node.left, node.right);
      wrapSide(node.right, node.left);
    }
    if (node.type === 'SwitchStatement') {
      const disc = unwrapTs(node.discriminant);
      if (disc?.type === 'MemberExpression' && !disc.computed && disc.property?.name && OBJ_KEYS.includes(disc.property.name)) {
        for (const cs of node.cases || []) {
          if (!cs.test) continue;
          const lv = literalText(cs.test);
          if (lv !== null && objTranslatedKeys.has(norm(lv)) && isDisplayText(lv) && !/^[A-Z][A-Z0-9_]*$/.test(norm(lv))) {
            edits.push({ start: cs.test.start, end: cs.test.end, text: wrap(lv) });
          }
        }
      }
    }
  });

  const lazyJsxVars = new Set();
  const lazyJsxInits = [];
  for (const stmt of ast.program.body) {
    const declNode = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt;
    if (declNode?.type !== 'VariableDeclaration') continue;
    for (const d of declNode.declarations) {
      const init = unwrapTs(d.init);
      if (d.id?.type !== 'Identifier' || init?.type !== 'JSXElement') continue;
      let hasText = false;
      walk(init, (n) => {
        if (n.type === 'JSXText' && isDisplayText(n.value)) hasText = true;
      });
      if (hasText) {
        lazyJsxVars.add(d.id.name);
        lazyJsxInits.push({ id: d.id.name, node: init });
      }
    }
  }
  walk(ast, (node, inFn) => {
    if (node.type === 'JSXText') {
      if (inSkippedJsx(node)) return;
      const inCodeTag = (() => {
        let cur = parentMap.get(node);
        while (cur && cur.type !== 'Program') {
          if (cur.type === 'JSXElement' && ['code', 'kbd', 'samp', 'pre'].includes(tagName(cur))) return true;
          cur = parentMap.get(cur);
        }
        return false;
      })();
      if (isDisplayText(node.value) && !inCodeTag && (!/^(?:[a-z]+[-_])*[a-z]+\/$/.test(norm(node.value)) && !/\.(?:py|md|js|ts|json)$/i.test(norm(node.value)))) {
        edits.push({ start: node.start, end: node.end, text: `${/^\s/.test(node.value) ? ' ' : ''}{${wrap(node.value)}}` });
      } else if (norm(node.value) === 'to') edits.push({ start: node.start, end: node.end, text: `{${wrap('to')}}` });
      return;
    }
    if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
      const kids = node.children || [];
      for (let i = 0; i + 3 < kids.length; i++) {
        const [a, sep, b, tail] = kids.slice(i, i + 4);
        if (a.type === 'JSXExpressionContainer' && b.type === 'JSXExpressionContainer'
          && sep.type === 'JSXText' && tail.type === 'JSXText'
          && /^\s+of\s+$/.test(sep.value) && /^\s*tokens\b/.test(tail.value)) {
          const sk = '{0} of {1} tokens';
          const exprText = `${wrap(sk)}.split("{0}").join(String(${src(a.expression)})).split("{1}").join(String(${src(b.expression)}))`;
          const rangeStart = a.start;
          const rangeEnd = tail.end;
          edits.push({ start: rangeStart, end: rangeEnd, text: '{' + exprText + '}' });
          skipJsxRanges.push([rangeStart, rangeEnd]);
          i += 3;
        }
      }
      for (let i = 0; i + 2 < node.children.length; i++) {
        const [a, sep, b] = node.children.slice(i, i + 3);
        const bu = b.type === 'JSXExpressionContainer' ? unwrapTs(b.expression) : null;
        if (a.type === 'JSXExpressionContainer' && sep.type === 'JSXText' && /^\s+$/.test(sep.value)
          && bu?.type === 'ConditionalExpression' && literalText(bu.consequent) !== null && literalText(bu.alternate) === literalText(bu.consequent) + 's') {
          const sk = `{0} ${literalText(bu.consequent)}{s}`;
          const text = `{${wrap(sk)}.split('{s}').join(${src(bu.test)} ? '' : 's').split('{0}').join(String(${src(a.expression)}))}`;
          edits.push({ start: a.start, end: b.end, text });
          skipJsxRanges.push([a.start, b.end]);
          i += 2;
        }
      }
      for (const child of node.children || []) {
        if (inSkippedJsx(child)) continue;
        if (child.type === 'JSXExpressionContainer' && child.expression?.type === 'Identifier' && lazyJsxVars.has(child.expression.name)) {
          edits.push({ start: child.expression.start, end: child.expression.end, text: `${child.expression.name}()` });
        } else if (child.type === 'JSXExpressionContainer' && hasJsxNode(child.expression)) {
          for (const branch of [child.expression.consequent, child.expression.alternate]) {
            if (branch && branch.type !== 'JSXElement' && branch.type !== 'JSXFragment' && literalText(branch) === null) {
              const t = proseExpr(branch);
              if (t) edits.push({ start: branch.start, end: branch.end, text: t });
            } else if (branch && literalText(branch) !== null && (isDisplayText(literalText(branch)) || labelWord(literalText(branch)))) {
              edits.push({ start: branch.start, end: branch.end, text: wrap(literalText(branch)) });
            }
          }
        } else if (child.type === 'JSXExpressionContainer' && (hasDisplay(child.expression) || labelWord(literalText(child.expression) ?? '') || proseExpr(child.expression))) {
          edits.push({ start: child.expression.start, end: child.expression.end, text: proseExpr(child.expression) || exprCode(child.expression) });
        } else if (child.type === 'JSXExpressionContainer' && child.expression?.type === 'Identifier' && ['title', 'label', 'description'].includes(child.expression.name)) {
          edits.push({ start: child.expression.start, end: child.expression.end, text: wrapMember(child.expression) });
        }
      }
      return;
    }
    if (node.type === 'JSXAttribute' && (node.name?.type === 'Identifier' || node.name?.type === 'JSXIdentifier') && (JSX_KEYS.includes(node.name.name) || node.name.name === 'emptyMessage')) {
      const name = node.name.name;
      const v = node.value;
      if (literalText(v) !== null && (isDisplayText(literalText(v)) || labelWord(literalText(v)))) {
        edits.push({ start: node.start, end: node.end, text: `${name}={${wrap(literalText(v))}}` });
      } else if (v?.type === 'JSXExpressionContainer' && (hasDisplay(v.expression) || dynInfo(v.expression) || isBackendMember(v.expression) || proseExpr(v.expression))) {
        edits.push({ start: node.start, end: node.end, text: `${name}={${proseExpr(v.expression) || exprCode(v.expression)}}` });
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
    if (node.type === 'CallExpression' && node.callee?.name === 'useState') {
      const iv = literalText(node.arguments?.[0]);
      if (iv !== null && labelWord(iv) && node.arguments[0].type === 'StringLiteral') {
        edits.push({ start: node.arguments[0].start, end: node.arguments[0].end, text: wrap(iv) });
      }
      return;
    }
    if (node.type === 'AssignmentPattern') {
      const pk = node.left?.type === 'Identifier' ? node.left.name : null;
      const rv = literalText(node.right);
      if (pk && rv !== null && !NON_DISPLAY_KEYS.has(pk) && isDisplayText(rv)) {
        if (DEFAULT_LABEL_PARAMS.has(pk) || labelWord(rv) || isProse(rv)) {
          edits.push({ start: node.right.start, end: node.right.end, text: wrap(rv) });
        }
      }
      return;
    }
    if (node.type === 'VariableDeclarator' && g4DeclStarts.has(node.start)) return;

    if (node.type === 'VariableDeclarator' && node.id?.type === 'Identifier' && /^[A-Z][A-Z0-9_]*$/.test(node.id.name)) {
      if (g4DeclStarts.has(node.start)) return;
      if (['PAGE_PARENTS', 'PHONE_TITLES'].includes(node.id.name)) {
        for (const p of node.init.properties || []) {
          if (p.type !== 'ObjectProperty') continue;
          const vals = unwrapTs(p.value)?.type === 'ArrayExpression' ? p.value.elements : [p.value];
          for (const el of vals) {
            const lv = literalText(el);
            if (lv !== null && (labelWord(lv) || isPropCopy(lv))) edits.push({ start: el.start, end: el.end, text: wrap(lv) });
          }
        }
        return;
      }
      if (literalText(node.init) !== null && literalText(node.init).includes(' ') && isDisplayText(literalText(node.init))) {
        edits.push({ start: node.init.start, end: node.init.end, text: wrap(literalText(node.init)) });
      } else if (node.init?.type === 'ObjectExpression') {
        for (const p of node.init.properties || []) {
          if (p.type === 'ObjectProperty' && p.key?.type === 'Identifier' && !CONST_MAP_SKIP.has(p.key.name)
            && literalText(p.value) !== null && literalText(p.value).includes(' ') && isDisplayText(literalText(p.value))) {
            const pv = literalText(p.value);
            edits.push({ start: p.value.start, end: p.value.end, text: wrap(pv) });
          }
        }
      }
      return;
    }
    if (node.type === 'ArrayExpression') {
      const isRowTable = node.elements.some((el) => unwrapTs(el)?.type === 'ArrayExpression');
      if (!isRowTable) {
        if (inFn && node.elements.length >= 1 && node.elements.length <= 80 && !lazyArrNodes.has(node)) {
          const vals = node.elements.map((el) => literalText(el));
          if (vals.every((v) => isArrayDisplayEl(v))) {
            for (const el of node.elements) edits.push({ start: el.start, end: el.end, text: wrap(literalText(el)) });
          }
        }
        return;
      }
      for (const row of node.elements || []) {
        const inner = unwrapTs(row);
        if (inner?.type !== 'ArrayExpression') continue;
        if (inner.elements.some((el) => unwrapTs(el)?.type === 'RegExpLiteral')) continue;
        for (const el of inner.elements || []) {
          if (unwrapTs(el)?.type === 'ArrayExpression') continue;
          const lv = literalText(el);
          if (lv !== null && isTableCellText(lv)) edits.push({ start: el.start, end: el.end, text: wrap(lv) });
        }
      }
      return;
    }
    if (node.type === 'AssignmentExpression' && node.operator === '=' && node.left) {
      const left = src(node.left);
      if (left === 'window.location.href' || left === 'location.href') {
        edits.push({ start: node.start, end: node.end, text: `globalThis.__openalgoNavigate(${src(node.right)})` });
        return;
      }
      if (node.left?.type === 'MemberExpression' && !node.left.computed && node.left.property?.name === 'innerHTML') {
        const rv = unwrapTs(node.right);
        if (rv?.type === 'TemplateLiteral' && rv.expressions.length > 0) {
          const tsrc = src(rv);
          const replaced = tsrc.replace(/>([^<>$]+)</g, (m, t) => {
            const clean = t.replace(/&amp;/g, '&').trim();
            return clean && isDisplayText(clean) ? '>${' + wrap(clean) + '}<' : m;
          });
          if (replaced !== tsrc) edits.push({ start: rv.start, end: rv.end, text: replaced });
        }
        return;
      }
      const lv = literalText(node.right);
      if (lv !== null && isProse(lv) && isDisplayText(lv)) edits.push({ start: node.right.start, end: node.right.end, text: wrap(lv) });
      return;
    }
    if (node.type === 'VariableDeclarator' && g4DeclStarts.has(node.start)) return;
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
      const propKey = node.key?.type === 'Identifier' || node.key?.type === 'StringLiteral' ? node.key.name ?? node.key.value : null;
      if (propKey === 'stops' && unwrapTs(node.value)?.type === 'ArrayExpression') {
        for (const el of node.value.elements || []) {
          const sv = literalText(el);
          if (sv !== null && isStopText(sv)) edits.push({ start: el.start, end: el.end, text: wrap(sv) });
        }
        return;
      }
      if (unwrapTs(node.value)?.type === 'ArrayExpression') {
        for (const el of node.value.elements || []) {
          if (el?.type !== 'ObjectExpression') continue;
          for (const p of el.properties || []) {
            if (p.type !== 'ObjectProperty' || p.computed) continue;
            const pk = p.key?.type === 'Identifier' || p.key?.type === 'StringLiteral' ? p.key.name || p.key.value : null;
            const pv = literalText(p.value);
            if (!pk || pv === null) continue;
            if (pk === 'badge' ? isBadgeText(pv) : pk === 'rating' ? isRatingText(pv) : pk === 'stops' ? isStopText(pv) : isDisplayText(pv) && (OBJ_KEYS.includes(pk) || (!NON_DISPLAY_KEYS.has(pk) && isPropCopy(pv)))) {
              edits.push({ start: p.value.start, end: p.value.end, text: wrap(pv) });
            }
          }
        }
        return;
      }
      const keyName = propKey;
      const nameCopy = keyName === 'name' && literalText(node.value) !== null && (isPropCopy(literalText(node.value)) || labelSingle(literalText(node.value)));
      if (!keyName || (NON_DISPLAY_KEYS.has(keyName) && !nameCopy)) return;
      const v = node.value;
      const pv = literalText(v);
      if (keyName === 'badge') {
        if (pv !== null && isBadgeText(pv)) edits.push({ start: v.start, end: v.end, text: wrap(pv) });
        return;
      }
      if (keyName === 'rating') {
        if (pv !== null && isRatingText(pv)) {
          if (inFn) edits.push({ start: v.start, end: v.end, text: wrap(pv) });
          else edits.push({ start: node.start, end: node.end, text: `get ${src(node.key)}() { return ${wrap(pv)}; }` });
        }
        return;
      }
      const inObjKeys = OBJ_KEYS.includes(keyName) || (nameCopy || /(?:label|title|text|message|description|caption|heading)$/i.test(keyName));
      const dyn = dynInfo(v);
      if (dyn && (inObjKeys || isSkeletonDisplay(dyn.key, '')) && (keyName !== 'stops' || pv !== null)) {
        if (inFn) edits.push({ start: v.start, end: v.end, text: dyn.text });
        else edits.push({ start: node.start, end: node.end, text: `get ${src(node.key)}() { return ${dyn.text}; }` });
        return;
      }
      if (!inObjKeys && !(pv !== null && isPropCopy(pv))) return;
      if (keyName === 'stops' ? (pv !== null && isStopText(pv)) : inObjKeys ? hasDisplay(v) : pv !== null && isDisplayText(pv)) {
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
        && ((callee.object?.type === 'Identifier' && ['problems', 'notes', 'parts'].includes(callee.object.name))
          || (callee.object?.type === 'MemberExpression' && !callee.object.computed && ['problems', 'notes', 'parts'].includes(callee.object.property?.name)));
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
      } else {
        const calleeSrc = src(callee || node);
        const baseName = callee?.type === 'MemberExpression' ? callee.property?.name || '' : callee?.name || '';
        if (!CALL_ARG_SKIP.test(baseName) && !CALL_ARG_SKIP.test(calleeSrc) && !TRADE_ENUMS.has(calleeSrc)) {
          for (const a of node.arguments || []) {
            if (!a || a.type === 'SpreadElement' || a.type === 'JSXNamespacedName') continue;
            const al = literalText(a);
            if (al !== null && !isProse(al) && !shortStatus(al)) {
              if (labelWord(al)) edits.push({ start: a.start, end: a.end, text: wrap(al) });
              continue;
            }
            const t = proseExpr(a);
            if (t) {
              const branches = a.type === 'ConditionalExpression' ? [a.consequent, a.alternate] : a.type === 'LogicalExpression' ? [a.right] : [a];
              if (branches.some((b) => {
                const lt = literalText(b);
                if (lt === null) return false;
                const nk = norm(lt);
                if (!isProse(lt) && !shortStatus(lt)) return true;
                if (/^(?:[A-Z]{1,4}|[a-z0-9]+)$/.test(lt)) return true;
                if (/^[a-z]+(?:-[a-z0-9]+)+$/.test(nk) || /^[a-z0-9]+(?:,[a-z0-9]+)+$/.test(nk) || /\)\s*["']?\s*[,)\]]/.test(nk) || /^\{/.test(nk) || /^\d+(?:rem|px|em)$/.test(nk) || /^[a-z]+\+\s*[A-Z]$/.test(nk) || nk.endsWith(':')) return true;
                return false;
              })) continue;
              edits.push({ start: a.start, end: a.end, text: t });
            }
          }
        }
      }
      return;
    }
    if (node.type === 'NewExpression') {
      const arg = node.arguments?.[0];
      if (node.callee?.type === 'Identifier' && /Error$/.test(node.callee.name) && arg) {
        const text = literalText(arg) !== null
          ? (isDisplayText(literalText(arg)) ? wrap(literalText(arg)) : null)
          : dynInfo(arg)?.text || proseExpr(arg) || null;
        if (text) edits.push({ start: arg.start, end: arg.end, text });
      }
      return;
    }

  });
  // Render text of a range using given edits without mutating them
  const renderWith = (list, start, end) => {
    const sub = list.filter((it) => it.start >= start && it.end <= end).sort((a, b) => (a.start - b.start) || (b.end - a.end));
    const keptSub = [];
    let me = start;
    for (const it of sub) { if (it.start < me) continue; keptSub.push(it); me = it.end; }
    let out = code.slice(start, end);
    for (const it of keptSub.sort((a, b) => b.start - a.start)) {
      out = out.slice(0, it.start - start) + it.text + out.slice(it.end - start);
    }
    return out;
  };

  // Promote module-top-level properties whose values were wrapped inline into lazy getters
  const promoted = [];
  const covered = (node) => promoted.some((p) => node.start >= p.start && node.end <= p.end);
  const isTopModuleNode = (node) => {
    let cur = node;
    // module top-level means no enclosing function; we tracked via walk below
    return true;
  };
  const topProps = [];
  walk(ast, (node, inFn) => {
    if (!inFn && node.type === 'ObjectProperty' && !node.computed && !node.method && node.key) topProps.push(node);
  });
  // process inner-most properties first so nested objects get their own getters before outer ones render
  topProps.sort((a, b) => a.start - b.start || b.end - a.end);
  for (const p of topProps) {
    if (covered(p)) continue;
    const keySrc = src(p.key);
    const uVal = unwrapTs(p.value);
    const pv = literalText(p.value);
    const pk = p.key?.type === 'Identifier' || p.key?.type === 'StringLiteral' ? p.key.name ?? p.key.value : null;
    const alreadyGetter = edits.some((it) => it.start === p.start && it.end === p.end);
    if (alreadyGetter) continue;
    let innerEdits = edits.filter((it) => it.start >= p.value.start && it.end <= p.value.end);
    // identifier ref to G4 string constant in a display-key property
    if (innerEdits.length === 0 && uVal?.type === 'Identifier' && g4Locals.has(uVal.name) && pk && OBJ_KEYS.includes(pk) && !NON_DISPLAY_KEYS.has(pk)) {
      innerEdits = [{ start: uVal.start, end: uVal.end, text: wrap(g4Locals.get(uVal.name).key) }];
    }
    if (innerEdits.length === 0 && pk && pk === 'label' && uVal?.type === 'ObjectExpression') {
      // handled by nested properties
    }
    if (innerEdits.length === 0) continue;
    // only promote properties that have inline translated display strings (or G4 identifier)
    const bodyText = renderWith(innerEdits, p.value.start, p.value.end);
    // build getter edit and remove inner edits inside p.value (they are replaced by this edit)
    promoted.push({ start: p.start, end: p.end, text: 'get ' + keySrc + '() { return ' + bodyText + '; }' });
    for (let i = edits.length - 1; i >= 0; i--) {
      const it = edits[i];
      if (it.start >= p.start && it.end <= p.end && !(it.start === p.start && it.end === p.end)) edits.splice(i, 1);
    }
    edits.push(promoted[promoted.length - 1]);
  }

  // Top-level JSX constants -> arrow functions called at JSX sites
  for (const item of lazyJsxInits) {
    const innerCode = renderWith(edits, item.node.start, item.node.end);
    edits.push({ start: item.node.start, end: item.node.end, text: '() => (' + innerCode + ')' });
    for (let i = edits.length - 1; i >= 0; i--) {
      const it = edits[i];
      if (it.start >= item.node.start && it.end < item.node.end) edits.splice(i, 1);
    }
  }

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
  'g.__OPENALGO_DICT = {};',
  "if (!g.__openalgoT) g.__openalgoT = (en) => (g.__OPENALGO_DICT && g.__OPENALGO_DICT[en]) || en;",
].join('\n');

function scanG4Exports(rootDir, parser) {
  const srcRoot = join(rootDir, 'src');
  const isSrcDir = existsSync(srcRoot);
  const baseDir = isSrcDir ? srcRoot : rootDir;
  if (!existsSync(baseDir)) return new Map();
  const files = [];
  const listDir = (dir) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'test', 'tests', 'evals', '__fixtures__', 'dist', 'build', '.git'].includes(ent.name)) continue;
      const p = join(dir, ent.name);
      if (ent.isDirectory()) listDir(p);
      else if (/\.tsx?$/.test(ent.name) && !/\.(test|spec)\.tsx?$/.test(ent.name) && !/\.d\.ts$/.test(ent.name)) files.push(p);
    }
  };
  try { listDir(baseDir); } catch { return new Map(); }
  const exportedByFile = new Map();
  const labelFnsByFile = new Map();
  const allFilesSet = new Set(files);
  for (const file of files) {
    if (isPromptGuideFile(file)) continue;
    let ast;
    try {
      ast = parser.parse(readFileSync(file, 'utf8'), {
        sourceType: 'module',
        plugins: [...(/\.tsx$/i.test(file) ? ['jsx'] : []), 'typescript'],
        errorRecovery: true,
      });
    } catch { continue; }
    const map = new Map();
    const recordDecl = (decl) => {
      if (decl?.type !== 'VariableDeclaration') return;
      for (const d of decl.declarations) {
        if (d.id?.type !== 'Identifier' || d.init?.type !== 'StringLiteral') continue;
        const key = norm(d.init.value);
        if (key.includes(' ') && isDisplayText(key) && !G4_LABEL_CONST_NAMES.has(d.id.name)) map.set(d.id.name, key);
      }
    };
    for (const stmt of ast.program.body) {
      if (stmt.type === 'VariableDeclaration') recordDecl(stmt);
      else if (stmt.type === 'ExportNamedDeclaration') {
        if (stmt.declaration) recordDecl(stmt.declaration);
        for (const sp of stmt.specifiers || []) {
          if (sp.type === 'ExportSpecifier') {
            const localName = sp.local.name || sp.local.value;
            for (const inner of ast.program.body) {
              const dn = inner.type === 'VariableDeclaration' ? inner : inner.declaration;
              if (dn?.type === 'VariableDeclaration') {
                for (const d of dn.declarations) if (d.id?.name === localName && d.init?.type === 'StringLiteral' && map.has(localName)) map.set(sp.exported.name || sp.exported.value, map.get(localName));
              }
            }
          }
        }
      }
    }
    if (map.size) exportedByFile.set(file, map);

    // Collect functions returning translated display strings (top-level and exported functions)
    const localFnRet = new Map();
    const exportedNames = new Set();
    for (const st of ast.program.body) {
      if (st.type === 'FunctionDeclaration' && st.id) {
        exportedNames.add(st.id.name);
        const ks = fnLabelKeys(st);
        if (ks) localFnRet.set(st.id.name, ks);
      } else if (st.type === 'ExportNamedDeclaration') {
        if (st.declaration?.type === 'FunctionDeclaration' && st.declaration.id) {
          const ks = fnLabelKeys(st.declaration);
          if (ks) localFnRet.set(st.declaration.id.name, ks);
        } else if (st.declaration?.type === 'VariableDeclaration') {
          for (const d of st.declaration.declarations) {
            if (d.id?.type === 'Identifier' && FN_TYPES.has(d.init?.type)) {
              const ks = fnLabelKeys(d.init);
              if (ks) localFnRet.set(d.id.name, ks);
            }
          }
        }
      } else if (st.type === 'VariableDeclaration') {
        for (const d of st.declarations) {
          if (d.id?.type === 'Identifier' && FN_TYPES.has(d.init?.type)) {
            const ks = fnLabelKeys(d.init);
            if (ks) localFnRet.set(d.id.name, ks);
          }
        }
      }
    }
    if (localFnRet.size) labelFnsByFile.set(file, localFnRet);
  }
  return { exportedByFile, labelFnsByFile, allFilesSet };
}

function fnLabelKeys(fnNode) {
  const keys = new Set();
  let translated = false;
  const visitRet = (v) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { for (const x of v) visitRet(x); return; }
    if (typeof v.type !== 'string') return;
    if (FN_TYPES.has(v.type) && v !== fnNode) return;
    if (v.type === 'ReturnStatement' && v.argument) {
      const collectLit = (x) => {
        while (x && ['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TypeCastExpression'].includes(x.type)) x = x.expression;
        const l = x?.type === 'StringLiteral' ? x.value : (x?.type === 'TemplateLiteral' && x.expressions.length === 0 ? x.quasis[0].value.cooked : null);
        if (l !== null && (isProse(l) || labelWord(l) || (norm(l).includes(' ') && isDisplayText(l) && /^[A-Z][A-Za-z]+(?:[ -][A-Za-z0-9'’]+){1,7}[.!?]?$/.test(norm(l))))) {
          keys.add(norm(l)); translated = true; return;
        }
        if (x?.type === 'ConditionalExpression') { collectLit(x.consequent); collectLit(x.alternate); }
      };
      collectLit(v.argument);
      return;
    }
    for (const [k, c] of Object.entries(v)) if (!SKIP_KEYS.has(k)) visitRet(c);
  };
  visitRet(fnNode.body);
  return translated ? keys : null;
}

export function miniappI18nPlugin(frontendDir) {
  const rootDir = resolve(frontendDir);
  const parser = createRequire(join(rootDir, 'package.json'))('@babel/parser');
  const { exportedByFile, labelFnsByFile, allFilesSet } = scanG4Exports(rootDir, parser);
  const resolveAnyImport = (fromFile, source) => {
    let base;
    if (source.startsWith('.')) base = resolve(dirname(fromFile), source);
    else if (source.startsWith('@/')) base = resolve(rootDir, 'src', source.slice(2));
    else return null;
    for (const cand of [base, base + '.ts', base + '.tsx', base + '.js', join(base, 'index.ts'), join(base, 'index.tsx')]) {
      if (allFilesSet.has(cand)) return cand;
    }
    return null;
  };
  const resolveImport = (fromFile, source) => {
    let base;
    if (source.startsWith('.')) base = resolve(dirname(fromFile), source);
    else if (source.startsWith('@/')) base = resolve(rootDir, 'src', source.slice(2));
    else return null;
    for (const cand of [base, base + '.ts', base + '.tsx', base + '.js', join(base, 'index.ts'), join(base, 'index.tsx')]) {
      if (exportedByFile.has(cand)) return cand;
    }
    return null;
  };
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
      const clean = id.split('?')[0];
      if (clean.endsWith('.miniapp-entry.tsx')) return null;
      const file = resolve(clean);
      const rel = relative(rootDir, file);
      if (file.includes('node_modules') || rel.startsWith('..') || isAbsolute(rel)) return null;
      if (!/\.tsx?$/i.test(file) || /\.(test|spec|bench)\.(ts|tsx)$/i.test(file) || /\.d\.ts$/i.test(file) || isPromptGuideFile(file)) return null;
      const isTsx = /\.tsx$/i.test(file);
      const ast = parser.parse(code, {
        sourceType: 'module',
        plugins: [...(isTsx ? ['jsx'] : []), 'typescript'],
        errorRecovery: true,
      });
      const importedG4 = new Map();
      for (const stmt of ast.program.body) {
        if (stmt.type !== 'ImportDeclaration' || stmt.importKind === 'type') continue;
        const target = resolveImport(file, stmt.source.value);
        if (!target) continue;
        for (const sp of stmt.specifiers) {
          if (sp.type === 'ImportSpecifier' && sp.importKind !== 'type') {
            const expName = sp.imported.name || sp.imported.value;
            if (exportedByFile.get(target).has(expName)) importedG4.set(sp.local.name, { key: exportedByFile.get(target).get(expName), fnRefs: [], topCount: 0 });
          }
        }
      }
      const importedLabelFns = new Map();
      for (const stmt of ast.program.body) {
        if (stmt.type !== 'ImportDeclaration' || stmt.importKind === 'type') continue;
        const target = resolveAnyImport(file, stmt.source.value);
        const fmap = target ? labelFnsByFile.get(target) : null;
        if (!fmap) continue;
        for (const sp of stmt.specifiers) {
          if (sp.type === 'ImportSpecifier' && sp.importKind !== 'type') {
            const expName = sp.imported.name || sp.imported.value;
            if (fmap.has(expName)) importedLabelFns.set(sp.local.name, fmap.get(expName));
          }
        }
      }
      const kept = collectEdits(code, ast, importedG4, importedLabelFns);
      let out = code;
      for (const item of kept.sort((a, b) => b.start - a.start)) {
        out = out.slice(0, item.start) + item.text + out.slice(item.end);
      }
      return kept.length > 0 ? { code: out, map: null } : null;
    },
  };
}

function collectJsFiles(dir, root = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const at = join(dir, name);
    if (statSync(at).isDirectory()) out.push(...collectJsFiles(at, root));
    else if (name.endsWith('.js')) out.push(posix.normalize(relative(root, at).split('\\').join('/')));
  }
  return out;
}

function packOpenAlgoChunks(distDir) {
  const files = new Set(collectJsFiles(distDir));
  if (!files.has('entry.js')) throw new Error('miniapp-dist entry.js missing');
  const codes = new Map();
  const depsMap = new Map();
  const toImport = /\bimport\(\s*(['"])(\.[^'"]*)\1\s*\)/g;
  const reqRe = /\brequire\(\s*(['"])(\.[^'"]*)\1\s*\)/g;
  for (const id of files) {
    const raw = readFileSync(join(distDir, id), 'utf8');
    if (/^[ \t]*import[\s{*"']/m.test(raw)) throw new Error(`static ESM import in CJS chunk: ${id}`);
    const text = raw.replace(toImport, '__import($1$2$1)');
    if (/\bimport\s*\(/.test(text) || /\bimport\.meta\b/.test(text)) {
      throw new Error(`unsupported dynamic import or import.meta in CJS chunk: ${id}`);
    }
    new vm.Script('(function(module,exports,require,__import){\n' + text + '\n})', { filename: id });
    codes.set(id, text);
    const deps = [];
    for (const m of text.matchAll(reqRe)) {
      let target = posix.normalize(posix.join(posix.dirname(id), m[2]));
      if (!files.has(target) && files.has(target + '.js')) target += '.js';
      if (!files.has(target)) throw new Error(`missing static require target ${m[2]} in ${id}`);
      if (!deps.includes(target)) deps.push(target);
    }
    depsMap.set(id, deps);
  }
  const entrySet = { 'entry.js': 1 };
  const queue = ['entry.js'];
  for (let qi = 0; qi < queue.length; qi++) {
    for (const dep of depsMap.get(queue[qi]) || []) {
      if (!entrySet[dep]) { entrySet[dep] = 1; queue.push(dep); }
    }
  }
  const registry = [];
  for (const id of queue) registry.push(JSON.stringify(id) + ':function(module,exports,require,__import){\n' + codes.get(id) + '\n}');
  const depsOut = {};
  for (const [id, deps] of depsMap) {
    const rest = deps.filter((d) => !entrySet[d]);
    if (rest.length) depsOut[id] = rest;
    if (id !== 'entry.js') writeFileSync(join(distDir, id), codes.get(id), 'utf8');
  }
  const runtime = [
    'var __defs=Object.assign(Object.create(null),{' + registry.join(',\n') + '});',
    'var __deps=' + JSON.stringify(depsOut) + ',__mods=Object.create(null),__loading=Object.create(null),__entrySet=' + JSON.stringify(entrySet) + ';',
    'window.__oaDefs=__defs;',
    'function __resolve(base,spec){var i=base.lastIndexOf("/"),dir=i<0?"":base.slice(0,i),parts=(dir?dir.split("/"):[]).concat(String(spec).split("/")),out=[];for(var k=0;k<parts.length;k++){var p=parts[k];if(!p||p===".")continue;if(p===".."){if(out.length)out.pop();}else out.push(p);}return out.join("/");}',
    'function __exec(id){if(__mods[id])return __mods[id].exports;if(!__defs[id])throw new Error("chunk factory missing: "+id);var m={exports:{}};__mods[id]=m;try{__defs[id].call(m.exports,m,m.exports,function(s){return __exec(__resolve(id,s));},function(s){return __loadAsync(__resolve(id,s));});}catch(e){delete __mods[id];throw e;}return m.exports;}',
    'function __inject(id,code){var s=document.createElement("script");try{s.textContent="window.__oaDefs["+JSON.stringify(id)+"] = function(module,exports,require,__import){\\n"+code+"\\n};";document.body.appendChild(s);}finally{s.remove();}if(!__defs[id])throw new Error("chunk register failed: "+id);}',
    'function __ensure(id){if(__defs[id])return Promise.resolve();return window.app.call("chunkText",{name:id}).then(function(r){var code=r&&typeof r==="object"?r.code:String(r);if(typeof code!=="string"||!code)throw new Error("empty chunk: "+id);__inject(id,code);});}',
    'function __loadAsync(id){if(__mods[id])return Promise.resolve(__mods[id].exports);if(__loading[id])return __loading[id];var p=__ensure(id).then(function(){return Promise.all((__deps[id]||[]).map(function(d){return __entrySet[d]?Promise.resolve(__exec(d)):__loadAsync(d);}));}).then(function(){var ex=__exec(id);delete __loading[id];return ex;},function(e){delete __loading[id];throw e;});__loading[id]=p;return p;}',
    'try{__exec("entry.js");}catch(e){console.error("OpenAlgo bundle bootstrap failed",e);throw e;}',
  ];
  const bundled = ';(function(){\n' + runtime.join('\n') + '\n})();\n';
  new vm.Script(bundled, { filename: 'entry.bundle.js' });
  writeFileSync(join(distDir, 'entry.js'), bundled, 'utf8');
  return { inlineBytes: Buffer.byteLength(bundled, 'utf8'), closureCount: queue.length, totalJsFiles: files.size };
}

export function buildOpenAlgoMiniAppBundle(frontendDir, environment) {
  const frontend = resolve(frontendDir);
  const req = createRequire(join(frontend, 'package.json'));
  const entryPath = join(frontend, '.miniapp-entry.tsx');
  const cfgPath = join(frontend, '.miniapp.vite.config.mjs');
  const selfPath = fileURLToPath(import.meta.url);
  const ciExpr = "pending = limited(async () => {const r = await fetch(urlOf(mod), { credentials: \"same-origin\" });if (!r.ok) throw new Error(\"indicator http \" + r.status);let src = await r.text();src = src.replace(/(\\n|^)\\s*export\\s+default\\s+/, \"$1globalThis.__oaCiDefault = \");if (!src.includes(\"globalThis.__oaCiDefault =\")) throw new Error(\"indicator export default missing\");globalThis.__oaCiErr = \"\";globalThis.__oaCiDefault = undefined;const s = document.createElement(\"script\");try {s.textContent = \"(function(){try{\\n\" + src + \"\\n}catch(e){globalThis.__oaCiErr=String(e&&e.stack||e);}}).call(globalThis);\";document.body.appendChild(s);} finally { s.remove(); }if (globalThis.__oaCiErr) { const err = globalThis.__oaCiErr; delete globalThis.__oaCiErr; throw new Error(err); }const fn = globalThis.__oaCiDefault;delete globalThis.__oaCiDefault;if (typeof fn !== \"function\") throw new Error(\"indicator did not export default function\");return { default: fn };})";
  new vm.Script('async function __t(){ const limited=(x)=>x(); let pending; ' + ciExpr + '; }', { filename: 'ci-check.js' });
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
  "  const customIndicatorPlugin = {",
  "    name: 'openalgo-custom-indicator-bridge',",
  "    enforce: 'pre',",
  "    transform(code, id) {",
  "      const clean = id.split('?')[0].replace(/\\\\/g, '/');",
  "      if (!clean.endsWith('/src/lib/trading/customIndicators.ts')) return null;",
  "      const from = \"pending = limited(() => import(/* @vite-ignore */ urlOf(mod)))\";",
  "      const to = \"pending = limited(async () => {const r = await fetch(urlOf(mod), { credentials: \\\"same-origin\\\" });if (!r.ok) throw new Error(\\\"indicator http \\\" + r.status);let src = await r.text();src = src.replace(/(\\\\n|^)\\\\s*export\\\\s+default\\\\s+/, \\\"$1globalThis.__oaCiDefault = \\\");if (!src.includes(\\\"globalThis.__oaCiDefault =\\\")) throw new Error(\\\"indicator export default missing\\\");globalThis.__oaCiErr = \\\"\\\";globalThis.__oaCiDefault = undefined;const s = document.createElement(\\\"script\\\");try {s.textContent = \\\"(function(){try{\\\\n\\\" + src + \\\"\\\\n}catch(e){globalThis.__oaCiErr=String(e&&e.stack||e);}}).call(globalThis);\\\";document.body.appendChild(s);} finally { s.remove(); }if (globalThis.__oaCiErr) { const err = globalThis.__oaCiErr; delete globalThis.__oaCiErr; throw new Error(err); }const fn = globalThis.__oaCiDefault;delete globalThis.__oaCiDefault;if (typeof fn !== \\\"function\\\") throw new Error(\\\"indicator did not export default function\\\");return { default: fn };})\";",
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
  "      lib: { entry: path.resolve('.miniapp-entry.tsx'), formats: ['cjs'], fileName: () => 'entry.js', cssFileName: 'app' },",
  "      rolldownOptions: { output: { format: 'cjs', entryFileNames: 'entry.js', chunkFileNames: 'chunks/[name]-[hash].js', exports: 'named', dynamicImportInCjs: true } },",
  "    },",
  "  });",
  "  const baseOut = (base.build && base.build.rollupOptions && base.build.rollupOptions.output) || (base.build && base.build.rolldownOptions && base.build.rolldownOptions.output) || {};",
  "  const groups = baseOut.codeSplitting && typeof baseOut.codeSplitting === 'object' ? baseOut.codeSplitting : null;",
  "  delete cfg.build.rollupOptions;",
  "  delete cfg.build.rolldownOptions.output.inlineDynamicImports;",
  "  delete cfg.build.rolldownOptions.output.manualChunks;",
  "  Object.assign(cfg.build.rolldownOptions.output, { format: \"cjs\", entryFileNames: \"entry.js\", chunkFileNames: \"chunks/[name]-[hash].js\", exports: \"named\", dynamicImportInCjs: true });",
  "  if (groups && typeof groups === \"object\") cfg.build.rolldownOptions.output.codeSplitting = groups;",
  "  cfg.root = path.resolve('.');",
    '  const stripFontAssetsPlugin = {',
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
  writeFileSync(entryPath, readFileSync(new URL('./openalgo-miniapp-entry.tsx', import.meta.url), 'utf8'), 'utf8');
  writeFileSync(cfgPath, cfgSource, 'utf8');
  const distDir = join(frontend, 'miniapp-dist');
  try {
    const viteBin = join(dirname(req.resolve('vite/package.json')), 'bin', 'vite.js');
    run(process.execPath, [viteBin, 'build', '--config', cfgPath], frontend, environment);
  } finally {
    rmSync(entryPath, { force: true });
    rmSync(cfgPath, { force: true });
  }
  packOpenAlgoChunks(distDir);
}
