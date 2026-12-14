import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGE = 'index.html';

const HARNESS = ['backend.js', 'words.js', 'host.js'];

const PAGE_ROOT = '/';

/** The page the build wrote, opened in the locale and by the name its card states; its own links stay the ones it wrote. */
export function pageOf(product, card) {
  const at = join(product, PAGE);
  const held = readFileSync(at, 'utf8');
  const stated = (shape, name) => {
    const found = shape.exec(held);
    if (found === null) throw new Error(`${at} states no ${name}, and the app this seed carries states one`);
    return found[0];
  };
  const title = stated(/<title\b[^>]*>[\s\S]*?<\/title>/iu, 'title');
  const description = stated(/<meta\b[^>]*\bname\s*=\s*["']description["'][^>]*>/iu, 'description');
  return held
    .replace(/\blang\s*=\s*["']en["']/iu, `lang="${card.locale}"`)
    .replace(title, `<title>${card.name}</title>`)
    .replace(description, `<meta name="description" content="${card.description}">`);
}

const STATE = ['pushState', 'replaceState'];

/**
 * The files the page runs before its own. The page runs where no address of its own stands, so this states the one origin
 * the server of the app stands at, sends every request the page makes for it there, and keeps the addresses the app writes
 * in its favourites bar, which a document without an origin cannot keep on its own.
 */
export function bridgeOf(here, address) {
  return [
    '(() => {',
    `const origin = ${JSON.stringify(address)};`,
    `const state = ${JSON.stringify(STATE)};`,
    'const base = window.fetch.bind(window);',
    'const sending = (url, init) => base(url, { ...init, credentials: "include", mode: "cors" });',
    'window.fetch = (input, init) => {',
    '  const target = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : String(input.url), origin + "/");',
    '  return target.origin === new URL(origin).origin ? sending(target.href, init) : base(input, init);',
    '};',
    'if (typeof XMLHttpRequest === "function") {',
    '  const open = XMLHttpRequest.prototype.open;',
    '  const setHeader = XMLHttpRequest.prototype.setRequestHeader;',
    '  XMLHttpRequest.prototype.open = function open_ocw(method, url, ...rest) {',
    '    const target = String(url);',
    '    return open.call(this, method, /^[a-z][a-z0-9+.-]*:/i.test(target) ? target : origin + (target.startsWith("/") ? target : `/${target}`), ...rest);',
    '  };',
    '  XMLHttpRequest.prototype.setRequestHeader = function setRequestHeader_ocw(name, value) {',
    '    return String(name).toLowerCase() === "cookie" ? undefined : setHeader.call(this, name, value);',
    '  };',
    '}',
    'const kept = { state: null, path: "/" };',
    'const under = () => (loose() ? kept.path : location.pathname);',
    'const loose = () => {',
    '  try {',
    '    return location.origin === "null" || location.protocol === "about:";',
    '  } catch (e) {',
    '    return true;',
    '  }',
    '};',
    'for (const name of state) {',
    '  const own = history[name];',
    '  history[name] = function keep_ocw(held, unused, url) {',
    '    if (!loose()) return own.call(history, held, unused, url);',
    '    kept.state = held ?? null;',
    '    kept.path = url === undefined || url === null ? "/" : String(url);',
    '    return own.call(history, held, "", location.href.replace(/[?#].*$/, ""));',
    '  };',
    '}',
    'if (loose()) {',
    '  Object.defineProperty(history, "state", { configurable: true, get: () => kept.state });',
    '  Object.defineProperty(location, "pathname", { configurable: true, get: under });',
    '  Object.defineProperty(location, "href", { configurable: true, get: () => `${origin}${under()}${location.hash}` });',
    '}',
    'window.open = (url) => {',
    '  const target = url === undefined || url === null ? "" : String(url);',
    '  if (/^(https?:|mailto:)/i.test(target)) setTimeout(() => window.app.openExternal(target), 0);',
    '  return null;',
    '};',
    'document.addEventListener("click", (event) => {',
    '  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;',
    '  if (link === null || event.defaultPrevented || event.button !== 0 || link.target !== "_blank") return;',
    '  event.preventDefault();',
    '  window.open(link.href);',
    '}, true);',
    'document.addEventListener("submit", (event) => {',
    '  const written = event.target;',
    '  const action = written && written.getAttribute ? written.getAttribute("action") : null;',
    '  if (!action) return;',
    '  event.preventDefault();',
    '  const method = String(written.getAttribute("method") || "GET").toUpperCase();',
    '  sending(new URL(action, origin + "/").href, method === "GET" ? { method: "GET" } : { method, body: new FormData(written) }).then((answer) => (location.href = answer.url));',
    '}, true);',
    ...HARNESS.map((name) => readFileSync(join(here, name), 'utf8')),
  ].join('\n');
}

/** The words the app is said in: one table, keyed by the words the page itself says. */
export function harnessOf(here, words) {
  return [`globalThis.__openalgoWords = Object.freeze(${JSON.stringify(words)});`];
}
