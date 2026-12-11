const own = (() => {
  const at = new URL(document.baseURI);
  return at.protocol === 'blob:' || at.protocol === 'data:' ? at : null;
})();

if (own !== null) {
  const kept = { state: null };
  const said = (url) => (url === undefined || url === null ? '/' : String(url));
  const under = () => (location.hash.startsWith('#') ? location.hash.slice(1) : '/');
  const record = (state, url) => {
    kept.state = state ?? null;
    const text = said(url);
    return text.startsWith('/') ? `${own.origin}${text}` : text;
  };
  const from = { pushState: history.pushState, replaceState: history.replaceState };
  history.pushState = function pushState(state, unused, url) {
    const target = record(state, url);
    return from.pushState.call(history, state, '', target);
  };
  history.replaceState = function replaceState(state, unused, url) {
    const target = record(state, url);
    return from.replaceState.call(history, state, '', target);
  };
  const view = (name, read) => Object.defineProperty(location, name, { configurable: true, get: read });
  Object.defineProperty(history, 'state', { configurable: true, get: () => kept.state });
  view('origin', () => own.origin);
  view('pathname', under);
  view('search', () => '');
  view('href', () => `${own.origin}${under()}`);
}
