const own = (() => {
  const at = new URL(document.baseURI);
  return at.protocol === 'blob:' || at.protocol === 'data:' ? at : null;
})();

const shown = (url) => (url === undefined || url === null ? '/' : String(url));

const under = () => (location.hash.startsWith('#/') ? location.hash.slice(1) : '/');

/**
 * The page the host serves carries no address of its own: one document, and the path the page stands at is the one it keeps for
 * itself. A navigation stays in the document and the address the page reads back is the server's own, where the calls it makes
 * and the files it names stand.
 */
if (own !== null) {
  const kept = { state: null };
  const record = (state, url) => {
    kept.state = state ?? null;
    const text = shown(url);
    return text.startsWith('/') ? `#${text}` : text;
  };
  const from = { pushState: history.pushState, replaceState: history.replaceState };
  history.pushState = function pushState(state, unused, url) {
    return from.pushState.call(history, state, '', record(state, url));
  };
  history.replaceState = function replaceState(state, unused, url) {
    return from.replaceState.call(history, state, '', record(state, url));
  };
  const view = (name, read) => Object.defineProperty(location, name, { configurable: true, get: read });
  Object.defineProperty(history, 'state', { configurable: true, get: () => kept.state });
  view('origin', () => own.origin);
  view('pathname', under);
  view('search', () => '');
  view('href', () => `${own.origin}${under()}`);
}
